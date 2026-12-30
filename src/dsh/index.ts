/**
 * dsh-tweaks — dsh plugin entry (Cordis bundle plugin), the node half.
 *
 * Exports the `Config` schema (the write gate for this entry's `config:`
 * block, every field `.volatile()` so a card save commits in place without
 * a re-apply) and registers the tweaks in `apply`.
 *
 * Tweak #1 — the turn-end alert: `apply` sits on the durable
 * `session/event` feed with `{ global: true }` — the scope filter that
 * keeps a listener inside its own agent's sessions must not apply, or a
 * long turn in ANOTHER session would go unheard. Every `turn/end` whose
 * kind is in the live `turnEndReasons` raises a desktop notification
 * (plus system sound) through the platform backend in notify.ts.
 * Subagent sessions (delegated children) stay silent — their turns end
 * constantly inside one parent turn. A card save flips the switches in
 * place (volatile refs, no re-apply).
 *
 * The dedup, debounce, and focus state is module-level ON PURPOSE: some
 * host builds run `apply` once per session fiber, so several fibers alive
 * at once would each register their own GLOBAL listener and every one of
 * them would see every session's events (other builds run it once per
 * process). The `(session, seq)` dedup key keeps one toast per turn-end
 * and the route guards keep one registration each, in either regime.
 *
 * Tweak #3 — the launcher bookmark (the dsh-open incorporation): the
 * `/dsh-open` route (path and switch configurable), a 303 to this boot's
 * tokenized GUI URL, so one permanent bookmark works across restarts on
 * local and reverse-proxied deployments alike. Node-only; the registration
 * lives in ensureOpenRoute below, in a webServer-dependent fiber, and the
 * launch token rides the host's `webserver/entry-url` feed (since
 * 0.2.2-rc.2 the Connection no longer exposes `authenticatedUrl`).
 */

import type { Context } from "@deepseek-ai/cordis";
// The module merge that puts `session/event` on the cordis Events map
// (type-only; the runtime event is dispatched by the session store after
// each committed append).
import type { Session, SessionEvent, SessionLogOffset } from "@deepseek-ai/dsh-session";
// The loader's volatile-commit event (type-only; the loader dispatches it
// after every committed volatile-only config save).
declare module "@deepseek-ai/cordis" {
  interface Events {
    "loader/volatile-update"(paths: readonly (readonly string[])[]): void;
  }
}
// The route the client half pushes its focus state to (type-only shapes;
// the runtime service is the host's own web server, reached through a
// webServer-dependent fiber — see ensureFocusRoute).
import type { IncomingMessage, ServerResponse } from "node:http";
import { sendNotification, type NotifyTone } from "./notify.js";
import { FOCUS_BODY_MAX, FOCUS_PATH, FOCUS_STALE_MS, isSessionFocused, parseFocusUpdate, type FocusState } from "./focus.js";
import {
  composeReminder,
  isSubagentHeader,
  isRecord,
  lastAssistantText,
  readReason,
  readTurn,
  sessionLabel,
  turnStartMs,
} from "./turnend.js";
import { playSound } from "./notify.js";
import { composeQuestionReminder, readQuestionCall } from "./question.js";
import { hostSoundScan, resolveSoundChoice } from "./sounds.js";
import { LAUNCH_BASE, isLauncherPath, launchQueryFromEntries } from "./launcher.js";
import { TweakSettingsSchema } from "./settings.js";
import { DEFAULT_TURN_END_REASONS, OPEN_PATH, SOUNDS_PATH, SOUNDS_TEST_PATH, TURN_END_KINDS, type TurnEndKind } from "../types.js";

const name = "dsh-tweaks";
const Config = TweakSettingsSchema;
const inject: string[] = [];

/**
 * Unwrap one schema-resolved config value: `.volatile()` fields arrive as
 * cosmokit live refs ({ get }) — the 0.1.7 hot-path shape the loader hands
 * to `apply`; an ordinary field (or a pre-0.1.7 host) arrives as the plain
 * value.
 */
function liveRead(value: unknown): unknown {
  return value !== null && typeof value === "object" && typeof (value as { get?: unknown }).get === "function"
    ? (value as { get: () => unknown }).get()
    : value;
}

/** Read one live boolean field, falling back to the default. */
function liveBool(value: unknown, fallback: boolean): boolean {
  const read = liveRead(value);
  return typeof read === "boolean" ? read : fallback;
}

/** Read one live string field, falling back to the default. */
function liveString(value: unknown, fallback: string): string {
  const read = liveRead(value);
  return typeof read === "string" ? read : fallback;
}

/** Read one live non-negative integer field, falling back to the default. */
function liveNatural(value: unknown, fallback: number, max: number): number {
  const read = liveRead(value);
  return typeof read === "number" && Number.isInteger(read) && read >= 0 && read <= max ? read : fallback;
}

/** Read one live reasons list, falling back to the defaults. */
function liveReasons(value: unknown): Set<TurnEndKind> {
  const read = liveRead(value);
  if (!Array.isArray(read)) return new Set<TurnEndKind>(DEFAULT_TURN_END_REASONS);
  const kinds = new Set<TurnEndKind>();
  for (const entry of read) {
    if (typeof entry === "string" && (TURN_END_KINDS as readonly string[]).includes(entry)) {
      kinds.add(entry as TurnEndKind);
    }
  }
  return kinds;
}

/* ------------------------------------------------------------------ *
 * Tweak #1 — the turn-end alert: module-level delivery state, shared
 * by every session fiber's listener registration in this process.
 * ------------------------------------------------------------------ */

/** The last 4000 events cover every realistic turn (a turn is one user message in, one response out). */
const TURN_SCAN_LIMIT = 4_000;
/** Keep the dedup keys of the last few hundred turn ends, then forget the oldest. */
const DELIVERED_CAP = 512;
/** The per-session debounce map stays bounded the same way. */
const DEBOUNCE_CAP = 128;

/** Turn ends already delivered, keyed `sessionId#turn#seq` (a seq is unique per session). */
const delivered = new Set<string>();
/** The last alert time per session key (the debounce window). */
const lastSentBySession = new Map<string, number>();

/**
 * The newest focus-state update from the browser (the client half's
 * heartbeat), stamped with the node clock at receipt. Undefined until the
 * first update arrives — and then it goes STALE after the heartbeat
 * lapses, so a closed page can never keep suppressing.
 */
let focusState: FocusState | undefined;

/** The host's web server, the minimal face this plugin needs (type-only). */
interface FocusRouteRegistrar {
  register(route: {
    kind: "exact";
    path: string;
    handler: (req: IncomingMessage, res: ServerResponse) => void | Promise<void>;
  }): unknown;
}



/**
 * The focus-route handler: validate, stamp, store. A GET is a liveness
 * probe that reads the stored state back (the loopback-only surface the
 * plugin owns — useful for exactly the debugging this feature needs);
 * anything but a valid POST update is refused; a fault never escapes
 * (the socket may already be gone).
 */
function handleFocusUpdate(req: IncomingMessage, res: ServerResponse): void {
  let settled = false;
  const reply = (code: number, body: string): void => {
    if (settled) return;
    settled = true;
    try {
      res.statusCode = code;
      res.end(body);
    } catch {
      /* the socket may already be gone */
    }
  };
  if (req.method === "GET") {
    const now = Date.now();
    reply(
      200,
      focusState === undefined
        ? JSON.stringify({ absent: true })
        : JSON.stringify({ ...focusState, fresh: now - focusState.at <= FOCUS_STALE_MS }),
    );
    return;
  }
  if (req.method !== "POST") {
    reply(405, "method");
    return;
  }
  let body = "";
  let overflow = false;
  req.on("data", (chunk: unknown) => {
    body += String(chunk);
    if (body.length > FOCUS_BODY_MAX) overflow = true;
  });
  req.on("end", () => {
    if (overflow) {
      reply(413, "too large");
      return;
    }
    let parsed: unknown;
    try {
      parsed = body.length > 0 ? JSON.parse(body) : undefined;
    } catch {
      parsed = undefined;
    }
    const update = parseFocusUpdate(parsed);
    if (update === undefined) {
      reply(400, "bad update");
      return;
    }
    // The node clock, not the client's: no skew to reason about.
    focusState = { ...update, at: Date.now() };
    reply(200, "ok");
  });
  req.on("error", () => reply(400, "bad request"));
}

/**
 * The sounds-route handler: serve the host's sound list to the card (the
 * enumeration lives on the HOST — the machine the alert plays on — not in
 * the browser, which may be remote). A GET returns the list; anything
 * else is refused. A fault never escapes (the socket may already be gone).
 */
function handleSoundsQuery(req: IncomingMessage, res: ServerResponse): void {
  let settled = false;
  const reply = (code: number, body: string): void => {
    if (settled) return;
    settled = true;
    try {
      res.statusCode = code;
      res.end(body);
    } catch {
      /* the socket may already be gone */
    }
  };
  if (req.method !== "GET") {
    reply(405, "method");
    return;
  }
  try {
    const scan = hostSoundScan();
    reply(200, JSON.stringify({ platform: scan.platform, sounds: scan.names, default: scan.default }));
  } catch {
    // Enumeration failed (an unreadable theme dir): the card shows only
    // <None> + the saved value — the alert itself is unaffected.
    reply(500, JSON.stringify({ platform: process.platform, sounds: [], default: "" }));
  }
}

/** The body ceiling for one test request (a sound id is at most a few dozen characters). */
const SOUND_TEST_BODY_MAX = 1_024;

/**
 * The sound-test route handler: play the choice the user is looking at
 * (the NODE half owns the host's audio — the browser may be remote, and
 * the sound files live in the host's theme dirs). `none` and unsupported
 * platforms answer without playing; the choice is validated to the same
 * bounds the card's spec stages, and the playback is the toast's own
 * path (a fixed argv, no shell). A fault never escapes (the socket may
 * already be gone).
 */
function handleSoundTest(req: IncomingMessage, res: ServerResponse): void {
  let settled = false;
  const reply = (code: number, body: string): void => {
    if (settled) return;
    settled = true;
    try {
      res.statusCode = code;
      res.end(body);
    } catch {
      /* the socket may already be gone */
    }
  };
  if (req.method !== "POST") {
    reply(405, "method");
    return;
  }
  let body = "";
  let overflow = false;
  req.on("data", (chunk: unknown) => {
    body += String(chunk);
    if (body.length > SOUND_TEST_BODY_MAX) overflow = true;
  });
  req.on("end", () => {
    if (overflow) {
      reply(413, "too large");
      return;
    }
    let choice: unknown;
    try {
      const parsed: unknown = body.length > 0 ? JSON.parse(body) : undefined;
      choice = parsed !== null && typeof parsed === "object" ? (parsed as { choice?: unknown }).choice : undefined;
    } catch {
      reply(400, "bad request");
      return;
    }
    if (typeof choice !== "string" || choice.length > 64) {
      reply(400, "bad choice");
      return;
    }
    const sound = resolveSoundChoice(choice, process.platform);
    if (!sound.play) {
      reply(200, JSON.stringify({ played: false }));
      return;
    }
    void playSound({ name: sound.name, file: hostSoundScan().files.get(sound.name) }).then((played) => {
      reply(200, JSON.stringify({ played }));
    });
  });
  req.on("error", () => reply(400, "bad request"));
}

// The routes are registered once per process. The webServer service is
// provided by the host's web server AFTER this plugin's own apply runs
// (it lives in the web app's fiber, a sibling of this one — a plain
// property read from here can never see it), so registration happens in
// a dependent fiber: `ctx.inject(["webServer"], …)` starts a fiber that
// waits for the service and runs the callback when it appears — the same
// pattern dsh-api-gateway uses for webServer + connection. In a profile
// with no web server the fiber stays pending and the features are inert
// (every alert is delivered, the card's sound list is unavailable). A
// duplicate path throws at the web server, so the guard keeps it to one
// registration per process.
let webRoutesInstalled = false;

/** Start the webServer-dependent fiber that registers the routes once. */
function ensureWebRoutes(ctx: Context): void {
  if (webRoutesInstalled) return;
  try {
    (ctx as unknown as {
      inject: (names: string[], cb: (webCtx: Context) => void) => unknown;
    }).inject(["webServer"], (webCtx: Context) => {
      try {
        const web = (webCtx as unknown as { webServer?: FocusRouteRegistrar }).webServer;
        if (typeof web?.register !== "function") {
          webCtx.logger?.warn?.("[dsh-tweaks] webServer present but has no register()");
          return;
        }
        web.register({ kind: "exact", path: FOCUS_PATH, handler: handleFocusUpdate });
        web.register({ kind: "exact", path: SOUNDS_PATH, handler: handleSoundsQuery });
        web.register({ kind: "exact", path: SOUNDS_TEST_PATH, handler: handleSoundTest });
        webRoutesInstalled = true;
        webCtx.logger?.debug?.("[dsh-tweaks] focus + sounds routes registered");
      } catch (error) {
        // A path collision or a refused registration: the features stay inert.
        webCtx.logger?.warn?.(`[dsh-tweaks] route registration failed: ${String(error)}`);
      }
    });
  } catch {
    // A host without the registry mixin (pre-0.2.0): the features stay
    // inert, every alert is delivered.
  }
}

/**
 * The launcher route (Tweak #3, the dsh-open incorporation): GET <path>
 * (default /dsh-open) 303-redirects to `/?token=<this boot's launch
 * token>`, so one permanent bookmark works on any device across restarts.
 * Since host 0.2.2-rc.2 the Connection no longer exposes the launch token
 * (`authenticatedUrl` was removed when the token moved into the host's
 * authentication-token plugin); the token rides the `webserver/entry-url`
 * feed instead — the same feed the host's own URL printer and the
 * remote-connection login page collect it from — so the route needs only
 * the webServer (a webServer-dependent fiber, the same pattern
 * dsh-api-gateway uses) and reads the feed fresh on every hit.
 *
 * The route is configurable (launcherEnabled + launcherPath, both
 * volatile): the module-level reconciler below mounts, moves, or disposes
 * the one registration to match the live config, and every committed
 * volatile save re-syncs it (`loader/volatile-update`) — no restart. It
 * registers `auth: "anonymous"`: a credential-free browser is exactly who
 * the bookmark serves, and the route's exposure is the web origin itself
 * (keep the bind loopback; the proxy's auth is the gate).
 */

/** The web faces the launcher reconciler needs (type-only, duck-typed). */
interface OpenRouteHost {
  /** The host's web server: registers the exact route, returns its disposer. */
  web: {
    register(route: {
      kind: "exact";
      path: string;
      auth?: string;
      handler: (req: IncomingMessage, res: ServerResponse) => void;
    }): unknown;
  };
  /** The cordis emit (the event bus mixed into every context). */
  emit: (target: unknown, name: string, ...args: unknown[]) => void;
  /** The fiber's logger (debug/warn lines). */
  log: { debug?: (message: string) => void; warn?: (message: string) => void };
}

/** The webServer-dependent fiber's host faces, once they have appeared. */
let openRouteHost: OpenRouteHost | undefined;
/** The one active registration's disposer (undefined while none is mounted). */
let openRouteDisposer: (() => void) | undefined;
/** The path the active registration mounted (undefined while none is mounted). */
let openRoutePath: string | undefined;

/**
 * The route's handler: answer GET/HEAD with the 303, refuse anything else.
 * The launch token is read fresh on every hit out of the
 * `webserver/entry-url` feed (a throwaway base in, the query back out), so
 * a token minted after the route mounted is still served; a feed with no
 * token entry (no authentication plugin in this composition) answers 503.
 */
function openRouteHandler(host: OpenRouteHost): (req: IncomingMessage, res: ServerResponse) => void {
  return (req, res): void => {
    let settled = false;
    const reply = (code: number, headers: Record<string, string>, body: string): void => {
      if (settled) return;
      settled = true;
      try {
        res.writeHead(code, headers);
        res.end(body);
      } catch {
        /* the socket may already be gone */
      }
    };
    const method = req.method ?? "GET";
    if (method !== "GET" && method !== "HEAD") {
      reply(405, { allow: "GET, HEAD", "cache-control": "no-store" }, "method not allowed");
      return;
    }
    const entries: { url: string }[] = [];
    try {
      host.emit(host.web, "webserver/entry-url", LAUNCH_BASE, entries);
    } catch {
      // A listener fault is isolated by the host's bus; an empty feed
      // degrades to the 503 below, never to a dropped connection.
    }
    const query = launchQueryFromEntries(entries);
    if (query === undefined) {
      reply(503, { "cache-control": "no-store" }, "dsh-tweaks: no launch token on this host");
      return;
    }
    reply(303, { "cache-control": "no-store", "referrer-policy": "no-referrer", location: `/?${query}` }, "");
  };
}

/**
 * Reconcile the one module-level registration with the live config: mount
 * at the configured path, move it when the path changed, dispose it when
 * the switch went off (or the path went invalid). Idempotent — every
 * volatile save and every later apply's fiber can call it.
 */
function syncOpenRoute(config: Record<string, unknown>): void {
  const host = openRouteHost;
  if (host === undefined) return;
  const path = liveString(config.launcherPath, OPEN_PATH);
  const enabled = liveBool(config.launcherEnabled, true);
  const desired = enabled && isLauncherPath(path) ? path : undefined;
  if (desired === openRoutePath) return;
  try {
    openRouteDisposer?.();
  } catch {
    // A disposer fault must not block the new state below.
  }
  openRouteDisposer = undefined;
  openRoutePath = undefined;
  if (desired === undefined) {
    if (enabled) {
      // An invalid path (a hand-edited patch): worth a warn — the route
      // the config asks for is not up.
      host.log.warn?.(`[dsh-tweaks] launcher route unmounted: invalid path ${JSON.stringify(path)}`);
    } else {
      host.log.debug?.("[dsh-tweaks] launcher route unmounted (switch off)");
    }
    return;
  }
  try {
    const disposer = host.web.register({
      kind: "exact",
      path: desired,
      // Anonymous on purpose: the bookmark serves credential-free browsers
      // (first boot, wiped cookies); the exposure is the web origin itself.
      auth: "anonymous",
      handler: openRouteHandler(host),
    });
    openRouteDisposer = typeof disposer === "function" ? (disposer as () => void) : undefined;
    openRoutePath = desired;
    host.log.debug?.(`[dsh-tweaks] ${desired} launcher route mounted`);
  } catch (error) {
    // A path collision (the host throws on a duplicate): the route stays
    // unmounted; the rest of the plugin is unaffected.
    host.log.warn?.(`[dsh-tweaks] launcher route registration failed at ${desired}: ${String(error)}`);
  }
}

/** Start (or join) the webServer-dependent fiber that owns the launcher route. */
function ensureOpenRoute(ctx: Context, config: Record<string, unknown>): void {
  // Every committed volatile save re-syncs the route (the loader commits
  // the values before dispatching, so the refs already hold the new ones).
  // The listener lives on the entry's own context — the loader's event is
  // fiber-filtered, so it must be registered where apply ran.
  const watch = (): void => {
    try {
      ctx.on("loader/volatile-update", () => syncOpenRoute(config));
    } catch {
      // A host without the event: the route stays as last mounted.
    }
  };
  if (openRouteHost !== undefined) {
    // The web faces already appeared (a later apply — another session
    // fiber): keep watching, do not inject a second fiber.
    watch();
    return;
  }
  try {
    (ctx as unknown as {
      inject: (names: string[], cb: (webCtx: Context) => void) => unknown;
    }).inject(["webServer"], (webCtx: Context) => {
      try {
        const web = (webCtx as unknown as { webServer?: OpenRouteHost["web"] }).webServer;
        const emit = (webCtx as unknown as { emit?: OpenRouteHost["emit"] }).emit;
        const log = (webCtx as unknown as { logger?: OpenRouteHost["log"] }).logger ?? {};
        if (typeof web?.register !== "function" || typeof emit !== "function") {
          log.warn?.("[dsh-tweaks] webServer present but incomplete; launcher route skipped");
          return;
        }
        openRouteHost = { web, emit, log };
        watch();
        syncOpenRoute(config);
      } catch (error) {
        webCtx.logger?.warn?.(`[dsh-tweaks] launcher route setup failed: ${String(error)}`);
      }
    });
  } catch {
    // A host without the registry mixin: the bookmark is inert.
  }
}

/**
 * Remember one delivered turn end; true when the key was new.
 */
function firstDelivery(key: string): boolean {
  if (delivered.has(key)) return false;
  delivered.add(key);
  if (delivered.size > DELIVERED_CAP) {
    // A Set iterates in insertion order — drop the oldest past the cap.
    for (const old of delivered) {
      delivered.delete(old);
      if (delivered.size <= DELIVERED_CAP) break;
    }
  }
  return true;
}

/**
 * Fire one reminder toast: the user's sound choice resolved for this
 * platform (`""` = the default tone, `"none"` = silent, else an
 * enumerated id — its theme file rides along as the direct-playback
 * fallback) and the tone the reminder carries (failures keep their
 * distinct system tone). Shared by the turn-end and question alerts.
 */
function deliver(
  ctx: Context,
  config: Record<string, unknown>,
  reminder: { title: string; body: string; tone: NotifyTone },
  tag: string,
): void {
  const sound = resolveSoundChoice(liveString(config.turnEndSoundChoice, ""), process.platform);
  void sendNotification(
    { title: reminder.title, body: reminder.body },
    {
      sound: sound.play,
      tone: reminder.tone,
      soundName: sound.play ? sound.name : undefined,
      soundFile: sound.play ? hostSoundScan().files.get(sound.name) : undefined,
    },
  )
    .then((result) => {
      if (!result.ok) {
        ctx.logger?.warn?.(`[dsh-tweaks] ${tag} alert not delivered via ${result.backend}: ${result.error ?? "unknown error"}`);
      }
    })
    .catch((error) => {
      ctx.logger?.warn?.(`[dsh-tweaks] ${tag} alert not delivered: ${String(error)}`);
    });
}

/**
 * Apply the per-session debounce window; true when an alert may go out.
 */
function debounced(sessionKey: string, now: number, windowMs: number): boolean {
  if (windowMs <= 0) return true;
  const previous = lastSentBySession.get(sessionKey);
  lastSentBySession.delete(sessionKey);
  lastSentBySession.set(sessionKey, now);
  if (lastSentBySession.size > DEBOUNCE_CAP) {
    const oldest = lastSentBySession.keys().next().value;
    if (oldest !== undefined) lastSentBySession.delete(oldest);
  }
  return previous === undefined || now - previous >= windowMs;
}

/**
 * @param ctx - the plugin's Cordis context.
 * @param config - the schema-RESOLVED entry `config:` (0.1.7): defaults
 *   materialized, the `.volatile()` fields as live refs that commit in
 *   place on every save.
 */
export function apply(ctx: Context, config: Record<string, unknown> = {}): void {
  // Tweak #1 — the focus-state route + the sound list route (once per
  // process, soft): the client half heartbeats "which session is selected,
  // is the window focused" to the focus route (the turn-end listener below
  // consults the newest update) and queries the sound list for its picker.
  // Tweak #3 rides the same web origin: the launcher bookmark route
  // (configurable path + switch; the reconciler keeps the one registration
  // in sync with the live config on every volatile save).
  try {
    ensureWebRoutes(ctx);
    ensureOpenRoute(ctx, config);
  } catch {
    /* the routes are conveniences — their absence fails open to alerts */
  }

  // Tweak #1b — the question alert: a turn that pauses on an
  // `ask_user_question` tool call never emits a `turn/end` (it is
  // suspended until the user answers), so the turn-end alert alone stays
  // silent exactly when the agent needs the user. The open question is
  // the `tool/call` event itself — one toast per callId, the same focus
  // gate, debounce, and delivery as the turn-end alerts.
  const handleQuestionCall = (session: Session, event: SessionEvent): void => {
    if (!liveBool(config.alertOnUserQuestion, true)) return;
    const call = readQuestionCall(event.data);
    if (call === undefined) return;
    const header = isRecord(session) && isRecord((session as unknown as { header?: unknown }).header)
      ? ((session as unknown as { header: Record<string, unknown> }).header)
      : undefined;
    // Subagent sessions cannot open human interactions (the host's
    // user-questions service rejects them) — mirror the turn-end skip.
    if (isSubagentHeader(header)) return;
    const sessionId = header !== undefined && typeof header.id === "string" ? header.id : undefined;
    if (
      sessionId !== undefined &&
      !liveBool(config.alertOnFocusedSession, false) &&
      isSessionFocused(focusState, sessionId, Date.now())
    ) {
      ctx.logger?.debug?.(`[dsh-tweaks] question suppressed: session ${sessionId} is focused`);
      return;
    }
    // One toast per question: the callId is unique within a session, and
    // the "question" marker keeps the key off the turn-end key space.
    const dedupKey = `${sessionId ?? "?"}#question#${call.callId}`;
    if (!firstDelivery(dedupKey)) return;
    if (!debounced(sessionId ?? sessionLabel(header?.cwd, sessionId), Date.now(), liveNatural(config.turnEndDebounceMs, 800, 60_000))) {
      return;
    }
    const reminder = composeQuestionReminder({ label: sessionLabel(header?.cwd, sessionId), question: call.question });
    ctx.logger?.debug?.(`[dsh-tweaks] question alert: ${reminder.title} — ${reminder.body}`);
    deliver(ctx, config, reminder, "question");
  };

  // Tweak #1 — the turn-end alert: the durable session feed, scope
  // filters off (global), so a turn that ends in any session of this
  // profile raises the reminder. The whole body is contained: a fault
  // here must never reach the loop that emitted the event.
  const onSessionEvent = (session: Session, event: SessionEvent): void => {
    try {
      if (event.type === "tool/call") {
        handleQuestionCall(session, event);
        return;
      }
      if (event.type !== "turn/end") return;
      if (!liveBool(config.turnEndAlert, true)) return;
      const reason = readReason(event.data.reason);
      if (reason === undefined) return;
      if (!liveReasons(config.turnEndReasons).has(reason.kind)) return;

      const header = isRecord(session) && isRecord((session as unknown as { header?: unknown }).header)
        ? ((session as unknown as { header: Record<string, unknown> }).header)
        : undefined;
      // Delegated children end turns constantly inside one parent turn —
      // one long parent turn must stay one alert.
      if (isSubagentHeader(header)) return;

      const sessionId = header !== undefined && typeof header.id === "string" ? header.id : undefined;
      // Focus suppression: while the user is literally watching this
      // session — it is selected in the GUI, the window is focused, and a
      // heartbeat is fresh — the alert stays silent, unless the
      // `alertOnFocusedSession` switch says to alert anyway. A missing or
      // stale focus state never suppresses (fail-open: the alert goes out).
      if (
        sessionId !== undefined &&
        !liveBool(config.alertOnFocusedSession, false) &&
        isSessionFocused(focusState, sessionId, Date.now())
      ) {
        ctx.logger?.debug?.(`[dsh-tweaks] turn-end suppressed (${reason.kind}): session ${sessionId} is focused`);
        return;
      }
      const turn = readTurn(event.data.turn);
      // The dedup key: a seq is unique within a session, so one turn end
      // is delivered exactly once no matter how many listeners are mounted.
      const dedupKey = `${sessionId ?? "?"}#${turn ?? "?"}#${Number.isInteger(event.seq) ? event.seq : "?"}`;
      if (!firstDelivery(dedupKey)) return;
      if (!debounced(sessionId ?? sessionLabel(header?.cwd, sessionId), Date.now(), liveNatural(config.turnEndDebounceMs, 800, 60_000))) {
        return;
      }

      // The turn's facts come from the session's own history (a bounded
      // tail): the duration from its `turn/start`, the summary from its
      // last assistant message. Both degrade to absent, not to a failure.
      let events: readonly unknown[] = [];
      try {
        if (typeof session.snapshotEvents === "function") {
          // The offset is a branded number at the type level (a plain
          // integer at runtime) — the arithmetic below is the value.
          const from = (typeof session.seq === "number" ? Math.max(0, session.seq - TURN_SCAN_LIMIT) : 0) as SessionLogOffset;
          events = session.snapshotEvents(from) ?? [];
        }
      } catch {
        events = [];
      }
      let durationMs: number | undefined;
      if (turn !== undefined) {
        const start = turnStartMs(events, turn);
        if (start !== undefined) durationMs = Math.max(0, Date.now() - start);
      }
      if (durationMs !== undefined && durationMs < liveNatural(config.turnEndMinDurationMs, 0, Number.MAX_SAFE_INTEGER)) {
        return;
      }

      const reminder = composeReminder({
        reason,
        label: sessionLabel(header?.cwd, sessionId),
        durationMs,
        assistantText: turn !== undefined ? lastAssistantText(events, turn) : "",
        includeSummary: liveBool(config.turnEndSummary, true),
        summaryLength: liveNatural(config.turnEndSummaryLength, 80, 400),
      });
      ctx.logger?.debug?.(`[dsh-tweaks] turn-end alert (${reason.kind}): ${reminder.title} — ${reminder.body}`);
      deliver(ctx, config, reminder, "turn-end");
    } catch (error) {
      ctx.logger?.warn?.(`[dsh-tweaks] alert listener failed: ${String(error)}`);
    }
  };
  ctx.on("session/event", onSessionEvent, { global: true });
}

export { Config, inject, name };
