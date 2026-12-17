# Redirect to Local

[![Version](https://img.shields.io/github/v/release/itsberkelium/redirect-to-local?label=version)](https://github.com/itsberkelium/redirect-to-local/releases/latest)
[![Tests](https://github.com/itsberkelium/redirect-to-local/actions/workflows/tests.yml/badge.svg?branch=master)](https://github.com/itsberkelium/redirect-to-local/actions/workflows/tests.yml)

<img src="icons/redirect.svg" alt="Redirect to Local icon" width="80" height="80">

A Firefox and Chrome extension that saves a website URL and a localhost port (or a Target URL). When you visit that website, it checks your local server and redirects only if it responds.

**[Install from Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/redirect-to-local/)**

<img src="docs/popup.png" alt="Popup with localhost port 3000, an optional target URL, example.com, the carry over options and the pause redirects control" width="360">

For example, with URL `https://example.com` and port `3000`:

```text
https://example.com/test?a=b → http://localhost:3000/test?a=b
```

## Install

Install [Redirect to Local from Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/redirect-to-local/), then open the extension from Firefox's extensions menu. Enter your localhost port and website URL, and click **Save settings**.

## Load locally for development

### Chrome

1. Run `npm run build:chrome` (Node.js 18+ and the `zip` command required).
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select this project's `dist/chrome` folder.
4. Open the extension popup and save your website URL and localhost port.

Chrome 109 or later is required. The Chrome Web Store upload package is `dist/redirect-to-local-chrome-0.2.0.zip`. Chrome support is not yet published to the Chrome Web Store.

Chrome Manifest V3 does not allow ordinary extensions to block requests while checking localhost. The Chrome build observes top-level GET requests, checks localhost, and then navigates the tab. The original website may begin loading or briefly appear during the check. It abandons the redirect if settings change or the tab navigates away. In-page navigations that change the address (`history.pushState` or `replaceState`) trigger a new check.

### Firefox

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…** and select this project's `manifest.json`.
3. Open **Redirect to Local** from Firefox's extensions menu.
4. Enter your localhost port and website URL, then click **Save settings**.
5. Start your local HTTP server and visit the configured website.

Temporary add-ons are removed when Firefox restarts. Permanent installation in standard Firefox requires Mozilla signing, including for privately distributed add-ons. Firefox 142 or later is required.

## Behavior

- The settings are stored locally in the browser. Clear settings to turn redirects off.
- Use **Pause redirects** to temporarily stop redirects without clearing your settings, then **Resume redirects** to enable them again. Pause status is saved across browser restarts. Saving or clearing settings does not change pause status. Pausing affects future navigations, not pages already open.
- URLs without a scheme are accepted. Saving a URL with a path keeps its origin; matching applies to every path on that host.
- Matches the exact hostname and explicit non-default port, across HTTP and HTTPS. `example.com` does not match `www.example.com` or other subdomains.
- Preserves the requested path, URL encoding, and query string. Redirect destinations use `http://localhost:PORT`, or the **Target URL** if you set one.
- **Target URL (optional)** sends redirects to another address, such as a tunnel (`https://my-tunnel.example.com`), for example when your browser runs on a remote machine. Only the origin is kept; the port field is then not used. The target must have a different host from the website. The availability check is the same `HEAD` request, but a Target URL is treated as a tunnel: answers 502, 503 and 504 mean the dev server behind it is down, so navigation stays unchanged. With localhost, any HTTP answer still counts as up.
- Checks the local root URL with a `HEAD` request before each matching navigation. Any HTTP response, including 404, 405, or 500, means the server is reachable. No response within 1.5 seconds, or a connection failure, leaves navigation unchanged.
- Redirects ordinary top-level GET navigations only. Form POSTs, embedded frames, and background requests are not redirected.
- Optionally carries **cookies**, **localStorage** and **sessionStorage** from the website to localhost. You choose which ones in the popup; all are off by default. Values from the website overwrite matching cookies and keys on localhost. Other localhost values stay.
- Cookies are copied before the redirect, including HttpOnly cookies. They apply to the target host on every port. For `localhost` (HTTP), `Secure` and `SameSite=None` cannot apply, so the copy drops them. An HTTPS Target URL keeps them. The browser may refuse some cookies, such as `__Host-` cookies. The extension skips those.
- If the tab already shows the website (for example an in-page navigation), localStorage and sessionStorage come from that tab. Otherwise the extension opens an inactive tab at `/robots.txt` on the website, reads localStorage, and closes the tab. That tab is never redirected. A new tab has no sessionStorage, so sessionStorage is carried only from a tab that is already on the website.
- Storage is written right after the target page commits. An inline script at the very top of a page can read storage before that write. The values are there once the page has loaded.
- **Ask me every time before carrying data over** opens a small popup window before each redirect. The tab stays on the website until you answer: **Redirect and carry data**, **Redirect without data** or **Stay on the website**. This setting is on by default when you first set up carrying, and it has no effect when no option is selected.
- Localhost cannot be used as the source, preventing redirect loops. The localhost option uses HTTP only; for an HTTPS address, use a Target URL.
- Availability is checked before redirecting; a server that stops immediately afterward can still result in a connection error.

## Permissions and privacy

HTTP/HTTPS host access allows matching the website you configure and checking localhost. Firefox may ask you to grant website access; redirects require that access. The extension inspects top-level navigation URLs, stores its settings and pause status, and sends a HEAD request to localhost, or to your Target URL, while enabled. The `cookies` and `scripting` permissions are used only when you select an option to carry data over: they read the website's cookies and storage and write them to localhost. Nothing is sent to any other server. It has no analytics or external service.

The Firefox background uses the [asynchronous blocking webRequest API](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/webRequest/onBeforeRequest). Chrome uses a service worker with a [non-blocking request observer](https://developer.chrome.com/docs/extensions/reference/api/webRequest), the webNavigation API for in-page navigations and the tabs API. Both builds share settings and availability-check code; saved preferences are local to each browser.

## Verify

Run `npm test` (Node.js 18+; no dependencies). Tests cover URL matching and preservation, validation, failed and timed-out probes, settings changes, and simultaneous navigations.

GitHub Actions runs the tests on Node.js 22 and 24 for pushes and pull requests. You can also run the workflow manually from the Actions tab.

For a browser smoke test, start `python3 -m http.server 3000`, save `example.com` and `3000`, and visit `https://example.com/test?a=b`. The address should become `http://localhost:3000/test?a=b` (a local 404 is expected unless `/test` exists). Stop the server and visit the remote URL again; it should stay remote.

Build separate packages with an explicit list of extension files:

```sh
npm run build:chrome
npm run build:firefox
npx web-ext lint --source-dir dist/firefox
```
