/**
 * dsh-tweaks — the launcher route (the dsh-open tweak), node half.
 *
 * dsh mints a fresh launch token on every boot and delivers it once, as a
 * journal line. In a service deployment (systemd --user behind a
 * reverse-proxied public site) that makes the working URL undiscoverable
 * from a remote client after each restart.
 *
 * This tweak mounts one exact route at the configured path (default
 * GET /dsh-open) that 303-redirects to `/?token=<this boot's launch
 * token>`. The browser follows the redirect, the stock token exchange mints
 * (or refreshes) the persistent browser cookie, and the user lands on a
 * clean `/`. A permanent bookmark (`https://<public-host>/dsh-open`) then
 * works on any device at any time — first boot, wiped browser, expired
 * cookie — with the token never carried manually.
 *
 * The route is as safe as the origin it is mounted on: it hands out the
 * launch token to anyone who can reach it (it registers `auth:
 * "anonymous"` — a credential-free browser is exactly who it serves). Keep
 * the web server's bind loopback and let the proxy's own auth remain the
 * gate; if the server is ever bound to a non-loopback address, this route
 * becomes a token dispenser for that address's callers.
 *
 * The redirect target is RELATIVE (`/?token=…`), so one route serves both
 * the loopback host and the reverse-proxied public host without any
 * scheme/host guessing. The token itself rides the host's
 * `webserver/entry-url` feed: since 0.2.2-rc.2 the Connection no longer
 * exposes `authenticatedUrl` (the launch token moved into the host's
 * authentication-token plugin), and that feed is how the host's own URL
 * printer and the remote-connection login page collect it — this module
 * emits the feed with a throwaway base and takes the query back out.
 */

import { LAUNCHER_PATH_PATTERN } from "../types.js";

/**
 * The throwaway base fed to the `webserver/entry-url` feed: the listeners
 * append the token query to whatever base they are given, and the query is
 * all this route needs — the Location stays RELATIVE, so the feed's base
 * never leaks into the redirect.
 */
export const LAUNCH_BASE = "http://dsh.invalid/";

/**
 * True when `value` is a route path the web server's exact-route contract
 * accepts: absolute, no trailing slash, no query/fragment separators, no
 * whitespace or control characters, at most 200 characters
 * ({@link LAUNCHER_PATH_PATTERN}). The route mounts only on a path that
 * passes; anything else warns and leaves the route unmounted.
 */
export function isLauncherPath(value: unknown): value is string {
  return typeof value === "string" && value.length <= 200 && LAUNCHER_PATH_PATTERN.test(value);
}

/**
 * Pick this boot's launch-token query out of a `webserver/entry-url` feed
 * (the entries the feed's listeners collected). The selection mirrors the
 * host's own login-page collector: the first entry whose URL carries
 * EXACTLY ONE non-empty `token` query parameter. The return is everything
 * after the first `?` (the query string), which the route re-emits as the
 * relative Location `/?<query>`; undefined when no entry carries the token
 * (no authentication plugin mounted, or a feed that answered nothing).
 */
export function launchQueryFromEntries(entries: readonly { readonly url: string }[] | undefined): string | undefined {
  if (!Array.isArray(entries)) return undefined;
  for (const entry of entries) {
    if (entry === null || typeof entry !== "object" || typeof entry.url !== "string") continue;
    try {
      const url = new URL(entry.url);
      const tokens = url.searchParams.getAll("token");
      if (tokens.length === 1 && tokens[0] !== "") return url.search.slice(1);
    } catch {
      // An entry that is not a URL cannot carry the token.
    }
  }
  return undefined;
}