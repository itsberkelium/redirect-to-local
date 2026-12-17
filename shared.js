/* Shared by the background page and settings UI. */
globalThis.RedirectLocal = (() => {
  const CARRY_KEYS = ["cookies", "localStorage", "sessionStorage"];
  // The extension adds this to its own temporary tab so that tab is never redirected.
  const CARRY_PARAM = "__redirect_to_local_carry";

  function parseSettings(input) {
    const portText = String(input?.port ?? "").trim();
    const targetText = String(input?.target ?? "").trim();
    if (portText || !targetText) {
      if (!/^\d+$/.test(portText) || Number(portText) < 1 || Number(portText) > 65535) {
        throw new Error("Enter a localhost port between 1 and 65535.");
      }
    }
    const value = String(input?.url ?? "").trim();
    if (!value) throw new Error("Enter the website URL to redirect.");
    let source;
    try {
      source = new URL(value.includes("://") ? value : `https://${value}`);
    } catch {
      throw new Error("Enter a valid website URL, such as https://example.com.");
    }
    if (!["http:", "https:"].includes(source.protocol) || source.username || source.password) {
      throw new Error("Use an HTTP or HTTPS URL without a username or password.");
    }
    if (["localhost", "127.0.0.1", "[::1]"].includes(source.hostname) || source.hostname.endsWith(".localhost")) {
      throw new Error("Enter a remote website, not localhost.");
    }
    let target = "";
    if (targetText) {
      let destination;
      try {
        destination = new URL(targetText.includes("://") ? targetText : `https://${targetText}`);
      } catch {
        throw new Error("Enter a valid target URL, such as https://my-tunnel.example.com.");
      }
      if (!["http:", "https:"].includes(destination.protocol) || destination.username || destination.password) {
        throw new Error("Use an HTTP or HTTPS target URL without a username or password.");
      }
      if (destination.host === source.host) {
        throw new Error("The target URL must differ from the website URL.");
      }
      target = destination.origin;
    }
    const carry = {};
    for (const key of CARRY_KEYS) carry[key] = input?.carry?.[key] === true;
    return { port: portText ? Number(portText) : null, url: source.origin, target, carry, warn: input?.warn === true };
  }

  // Where redirects go: the saved Target URL, or localhost on the saved port.
  function localOrigin(settings) {
    return settings.target || `http://localhost:${settings.port}`;
  }

  function redirectTarget(requestUrl, settings) {
    if (!settings) return null;
    const request = new URL(requestUrl);
    const source = new URL(settings.url);
    if (!["http:", "https:"].includes(request.protocol) || request.host !== source.host) return null;
    if (request.searchParams.has(CARRY_PARAM)) return null;
    return `${localOrigin(settings)}${request.pathname}${request.search}${request.hash}`;
  }

  function hasCarry(carry) {
    return CARRY_KEYS.some((key) => carry?.[key] === true);
  }

  // Cookies become host-only cookies on the target. Secure and SameSite=None need an HTTPS target.
  function toTargetCookie(cookie, origin) {
    const https = origin.startsWith("https:");
    const details = {
      url: `${origin}/`,
      name: cookie.name,
      value: cookie.value,
      path: cookie.path || "/",
      httpOnly: cookie.httpOnly === true
    };
    if (https && cookie.secure === true) details.secure = true;
    if (cookie.sameSite === "lax" || cookie.sameSite === "strict") details.sameSite = cookie.sameSite;
    if (cookie.sameSite === "no_restriction" && details.secure) details.sameSite = "no_restriction";
    if (!cookie.session && cookie.expirationDate) details.expirationDate = cookie.expirationDate;
    return details;
  }

  return { CARRY_KEYS, CARRY_PARAM, parseSettings, localOrigin, redirectTarget, hasCarry, toTargetCookie };
})();
