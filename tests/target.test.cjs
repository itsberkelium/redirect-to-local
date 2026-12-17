const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const TUNNEL = "https://my-tunnel.example.dev";

function setup({ stored, status = 200, cookies = [], fetchImpl } = {}) {
  let listener, committed;
  const requests = [], cookieSets = [], scripts = [];
  const context = vm.createContext({
    URL, AbortController, setTimeout, clearTimeout, crypto,
    fetch: (...args) => { requests.push(args); return fetchImpl ? fetchImpl(...args) : Promise.resolve({ status }); },
    browser: {
      storage: { local: { get: async () => ({ settings: stored, paused: false }) }, onChanged: { addListener: () => {} } },
      runtime: { id: "me", getURL: (file) => `moz-extension://me/${file}`, onMessage: { addListener: () => {} } },
      webNavigation: { onCommitted: { addListener: (fn) => { committed = fn; } } },
      cookies: { getAll: async () => cookies, set: async (details) => { cookieSets.push(details); } },
      scripting: { executeScript: async (options) => { scripts.push(options); return [{ result: undefined }]; } },
      tabs: { onRemoved: { addListener: () => {} } },
      webRequest: { onBeforeRequest: { addListener: (fn) => { listener = fn; } } }
    }
  });
  for (const file of ["shared.js", "background-core.js", "background.js"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..", file), "utf8"), context);
  }
  return {
    core: context.RedirectLocal, context, requests, cookieSets, scripts,
    request: (url = "https://example.com/test?a=b") => listener({ url, method: "GET", tabId: -1 }),
    commit: (details) => committed({ frameId: 0, tabId: 1, ...details })
  };
}
const plain = (value) => JSON.parse(JSON.stringify(value));

test("a Target URL replaces the port and keeps only its origin", () => {
  const { core } = setup();
  const settings = core.parseSettings({ port: "", url: "example.com", target: "my-tunnel.example.dev/ignored?x=1" });
  assert.equal(settings.target, TUNNEL);
  assert.equal(settings.port, null);
  assert.equal(core.localOrigin(settings), TUNNEL);
  assert.equal(core.localOrigin({ port: 3000, target: "" }), "http://localhost:3000");
});

test("settings need a port or a Target URL, and reject bad targets", () => {
  const { core } = setup();
  assert.throws(() => core.parseSettings({ port: "", url: "example.com" }));
  assert.throws(() => core.parseSettings({ port: "70000", url: "example.com", target: TUNNEL }));
  for (const target of ["ftp://tunnel.test", "https://user:pass@tunnel.test", "bad host", "https://example.com", "http://example.com"]) {
    assert.throws(() => core.parseSettings({ port: 3000, url: "https://example.com", target }), undefined, target);
  }
  assert.equal(core.parseSettings({ port: 3000, url: "example.com", target: "http://localhost:4000" }).target, "http://localhost:4000");
});

test("redirects go to the Target URL, keeping path, query and fragment", async () => {
  const app = setup({ stored: { url: "https://example.com", target: TUNNEL, port: null } });
  const result = await app.request("https://example.com/a%2Fb/c?x=1&x=2#part");
  assert.equal(result.redirectUrl, `${TUNNEL}/a%2Fb/c?x=1&x=2#part`);
  assert.equal(app.requests[0][0], `${TUNNEL}/`);
  assert.equal(app.requests[0][1].method, "HEAD");
});

test("a tunnel answering 502, 503 or 504 counts as down; other answers count as up", async () => {
  for (const [status, redirects] of [[502, false], [503, false], [504, false], [404, true], [500, true], [200, true]]) {
    const app = setup({ stored: { url: "https://example.com", target: TUNNEL }, status });
    assert.equal(Boolean((await app.request()).redirectUrl), redirects, `status ${status}`);
  }
});

test("localhost keeps treating any HTTP answer as up", async () => {
  const app = setup({ stored: { url: "https://example.com", port: 3000 }, status: 502 });
  assert.equal((await app.request()).redirectUrl, "http://localhost:3000/test?a=b");
});

test("a failed probe of the tunnel leaves navigation alone", async () => {
  const app = setup({ stored: { url: "https://example.com", target: TUNNEL }, fetchImpl: async () => { throw new Error("offline"); } });
  assert.equal((await app.request()).redirectUrl, undefined);
});

test("cookies keep Secure and SameSite=None only for an HTTPS target", () => {
  const { core } = setup();
  const cookie = { name: "sid", value: "x", path: "/", secure: true, httpOnly: true, sameSite: "no_restriction", session: true };
  assert.deepEqual(plain(core.toTargetCookie(cookie, TUNNEL)),
    { url: `${TUNNEL}/`, name: "sid", value: "x", path: "/", httpOnly: true, secure: true, sameSite: "no_restriction" });
  assert.deepEqual(plain(core.toTargetCookie(cookie, "http://localhost:3000")),
    { url: "http://localhost:3000/", name: "sid", value: "x", path: "/", httpOnly: true });
  assert.equal(core.toTargetCookie({ ...cookie, secure: false }, TUNNEL).sameSite, undefined);
});

test("cookies are copied to the Target URL and storage is written when it commits", async () => {
  const app = setup({ cookies: [{ name: "sid", value: "abc", path: "/", secure: true }] });
  const settings = { url: "https://example.com", target: TUNNEL, port: null, carry: { cookies: true } };
  await app.context.collectCarry(-1, settings);
  assert.equal(app.cookieSets.length, 0, "no tab, no carry");
  await app.context.copyCookies(settings);
  assert.equal(app.cookieSets[0].url, `${TUNNEL}/`);
  assert.equal(app.cookieSets[0].secure, true);

  app.context.queueCarry(1, TUNNEL, { localStorage: { a: "1" }, sessionStorage: {} });
  app.commit({ url: "http://localhost:3000/" });
  assert.equal(app.scripts.length, 0);
  app.commit({ url: `${TUNNEL}/page` });
  assert.equal(app.scripts.length, 1);
});
