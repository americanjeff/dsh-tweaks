// Node-level wiring check: import the BUILT node half, call apply() with a
// stub context, drive the session/event turn-end listener with synthetic
// envelopes, and verify the behavior end to end — without touching the
// desktop (the turn-end drives use configs that filter every delivery out,
// so no toast is ever sent from the harness).
import { strict as assert } from "node:assert";
import { EventEmitter } from "node:events";

const plugin = await import("../dist/dsh/index.js");

assert.equal(plugin.name, "dsh-tweaks");
assert.equal(typeof plugin.apply, "function");
assert.equal(typeof plugin.Config, "function");

const listeners = new Map();
const ctx = {
  on(name, fn, options) {
    listeners.set(name, { fn, options });
  },
};

// 1. apply registers the session listener (global) and no tool interceptor.
plugin.apply(ctx, {});
assert.equal(listeners.has("tools/execute"), false, "apply registers no tools/execute interceptor");
assert.equal(listeners.has("session/event"), true, "apply registers the session/event listener");
assert.deepEqual(listeners.get("session/event").options, { global: true }, "the turn-end listener is global");

// 2. The Config schema resolves and gates (the served-surface declaration).
const section = plugin.Config();
assert.equal(typeof section.turnEndAlert.get, "function", "the field is served as a live ref (volatile)");
assert.equal(section.turnEndAlert.get(), true, "the default is ON");
assert.equal("bashDescriptionFix" in section, false, "the removed bash description fix is not served");
assert.throws(() => plugin.Config({ turnEndAlert: "nope" }), "the write gate refuses a string");

// 3. The turn-end listener with an EMPTY reasons set delivers nothing and
//    logs nothing, for every payload shape it must stay silent on:
//    a finishing turn, an unknown reason, a subagent session, and junk.
//    (A separate apply: this config filters every reason out, so the drive
//    below can never raise a real toast. The silence assertion below uses
//    this apply's own logger.)
const silentLogs = [];
const silentListeners = new Map();
plugin.apply(
  {
    on: (n, fn, o) => silentListeners.set(n, { fn, options: o }),
    logger: { debug: (...a) => silentLogs.push(["debug", ...a]), info: () => {}, warn: (...a) => silentLogs.push(["warn", ...a]) },
  },
  { turnEndReasons: [] },
);
const silentOnSessionEvent = silentListeners.get("session/event").fn;
const session = {
  header: { id: "session-abc123", cwd: "/home/me/proj" },
  seq: 8,
  snapshotEvents(from) {
    assert.equal(typeof from, "number");
    return [
      { type: "turn/start", seq: 4, time: Date.now() - 12_000, data: { turn: 2 } },
      {
        type: "assistant/message",
        seq: 6,
        time: Date.now() - 1_000,
        data: { turn: 2, step: 2, message: { role: "assistant", content: [{ type: "text", text: "done" }] } },
      },
    ];
  },
};
const turnEnd = (overrides = {}) => ({
  type: "turn/end",
  seq: 7,
  time: Date.now(),
  data: { turn: 2, reason: { kind: "completed" } },
  ...overrides,
});
// A `tool/call` envelope the tool pipeline logs (`{ turn, step, callId,
// name, arguments }` — arguments recorded as a JSON string).
const toolCall = (name, callId, overrides = {}) => ({
  type: "tool/call",
  seq: 30,
  time: Date.now(),
  data: { turn: 2, step: 3, callId, name, arguments: "{}" },
  ...overrides,
});
const QUESTION_ARGS = JSON.stringify({ questions: [{ id: "q1", question: "Pick one" }] });
silentOnSessionEvent(session, turnEnd());
silentOnSessionEvent(session, turnEnd({ data: { turn: 2, reason: { kind: "exploded" } } }));
silentOnSessionEvent(session, turnEnd({ data: "not-an-object" }));
silentOnSessionEvent({ header: { id: "session-child", delegationDepth: 1 }, seq: 1, snapshotEvents() { return []; } }, turnEnd());
silentOnSessionEvent(session, { type: "assistant/message", seq: 8, time: Date.now(), data: {} });
silentOnSessionEvent(session, toolCall("bash", "call_b")); // a non-question tool/call is invisible
silentOnSessionEvent(undefined, undefined); // the listener must contain the junk, not throw
await new Promise((resolve) => setTimeout(resolve, 50)); // let any stray async delivery settle
// The only log is the contained-fault warn for the junk drive; no toast,
// no delivery, no crash.
assert.equal(silentLogs.length, 1, "only the contained-fault warn is logged");
assert.equal(silentLogs[0][0], "warn");
assert.ok(silentLogs[0][1].includes("alert listener failed"), `unexpected log: ${silentLogs[0][1]}`);

// 4. A fresh apply with the alert DISABLED is also inert for the same
//    payload (a card save flipping the master switch off, live).
const logs2 = [];
const listeners3 = new Map();
plugin.apply(
  {
    on: (n, fn, o) => listeners3.set(n, { fn, options: o }),
    logger: { debug: (...a) => logs2.push(["debug", ...a]), info: () => {}, warn: (...a) => logs2.push(["warn", ...a]) },
  },
  { turnEndAlert: false },
);
listeners3.get("session/event").fn(session, turnEnd());
await new Promise((resolve) => setTimeout(resolve, 50));
assert.equal(logs2.length, 0, "the master switch off stays inert");

// 4b. A fresh apply with the QUESTION alert disabled is also inert for an
//     open ask_user_question (the turn-end master stays ON there, so only
//     the question switch explains the silence).
const qlogs = [];
const qlisteners = new Map();
plugin.apply(
  {
    on: (n, fn, o) => qlisteners.set(n, { fn, options: o }),
    logger: { debug: (...a) => qlogs.push(["debug", ...a]), info: () => {}, warn: (...a) => qlogs.push(["warn", ...a]) },
  },
  { turnEndAlert: true, alertOnUserQuestion: false },
);
qlisteners.get("session/event").fn(session, toolCall("ask_user_question", "call_q0", { data: { turn: 2, step: 3, callId: "call_q0", name: "ask_user_question", arguments: QUESTION_ARGS } }));
await new Promise((resolve) => setTimeout(resolve, 50));
assert.equal(qlogs.length, 0, "the question switch off stays inert");

// 5. The focus route and the focus suppression gate, plus the launcher
//    route (/dsh-open, the dsh-open incorporation).
//
// A fresh apply against a ctx whose FAKE `inject` delivers the webServer
// service (plus the cordis emit and the host's entry-url feed) to the
// dependent fibers (the cordis pattern the node half uses — the real
// services live in the host's web app fiber, a sibling). The turn-end
// drives below can never raise a real
// toast: `turnEndMinDurationMs` is set beyond any turn's duration, so
// every delivery is filtered AFTER the focus gate — the only observable
// is the "turn-end suppressed" debug line, which proves the gate fired.
const routes = new Map();
const routeLogs = [];
const routeListeners = new Map();
// The host's `webserver/entry-url` feed: the fake authentication plugin
// contributes this boot's tokenized entry (the real contribution rides
// @deepseek-ai/dsh-host-authentication-token's listener on the same bus).
const entryProviders = [];
// The launcher's own logs (its fiber's logger — kept apart from
// `routeLogs` so the suppression-count assertions below stay exact).
const launcherLogs = [];
// The launcher config as live refs (the 0.1.7 hot-path shape): a card
// save flips them in place, and `loader/volatile-update` re-syncs the
// route — no re-apply.
const launcherEnabledRef = { get: () => true };
const launcherPathRef = { get: () => "/dsh-open" };
// The `alertOnFocusedSession` switch as a live ref (the 0.1.7 hot-path
// shape): a card save flips it in place, no re-apply.
const focusAlertRef = { get: () => false };
const tick = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));
function fakeRes() {
  return { statusCode: 0, end(body) { this.ended = body; }, headers: null, writeHead(code, headers) { this.statusCode = code; this.headers = headers; } };
}
function fakeReq(method, body) {
  const req = new EventEmitter();
  req.method = method;
  setTimeout(() => {
    if (body !== undefined) req.emit("data", Buffer.from(body));
    req.emit("end");
  }, 0);
  return req;
}
const routeCtx = {
  on: (n, fn, o) => routeListeners.set(n, { fn, options: o }),
  logger: { debug: (...a) => routeLogs.push(["debug", ...a]), info: () => {}, warn: (...a) => routeLogs.push(["warn", ...a]) },
  emit: (target, name, ...args) => {
    for (const provider of entryProviders) {
      if (provider.name === name) provider.fn(...args);
    }
  },
  inject: (names, cb) => {
    assert.ok(
      names.length === 1 && names[0] === "webServer",
      `the web fibers wait for the host's webServer (got: ${names.join(",")})`,
    );
    cb({
      webServer: {
        register(route) {
          assert.equal(routes.has(route.path), false, "the route path is registered once");
          routes.set(route.path, route);
          return () => { routes.delete(route.path); };
        },
      },
      // The launcher reads the token off the entry-url feed (the cordis
      // bus is shared: the emit below reaches the fake auth provider).
      emit: routeCtx.emit,
      logger: {
        debug: (...a) => launcherLogs.push(["debug", ...a]),
        info: () => {},
        warn: (...a) => launcherLogs.push(["warn", ...a]),
      },
    });
  },
};
plugin.apply(
  routeCtx,
  {
    turnEndAlert: true,
    turnEndSoundChoice: "none", // mute: no sound process may ever spawn here
    turnEndReasons: ["completed"],
    turnEndMinDurationMs: 10 ** 12, // every delivery dies AFTER the focus gate
    alertOnFocusedSession: focusAlertRef,
    launcherEnabled: launcherEnabledRef,
    launcherPath: launcherPathRef,
  },
);
const focusRoute = routes.get("/dsh-tweaks/focus");
assert.ok(focusRoute, "apply registers the focus route on the web server");
const soundsRoute = routes.get("/dsh-tweaks/sounds");
assert.ok(soundsRoute, "apply registers the sounds route on the web server");
const soundsTestRoute = routes.get("/dsh-tweaks/sounds/test");
assert.ok(soundsTestRoute, "apply registers the sound-test route on the web server");
const openRoute = routes.get("/dsh-open");
assert.ok(openRoute, "apply registers the /dsh-open launcher route on the web server");
const routeOnSessionEvent = routeListeners.get("session/event").fn;

// 5a. The routes are installed once per process: a later apply (another
//     session fiber) must not register a second time.
let secondRegister = false;
plugin.apply(
  {
    on: () => {},
    logger: { debug: () => {}, info: () => {}, warn: () => {} },
    inject: (names, cb) => {
      if (names.includes("webServer")) cb({ webServer: { register() { secondRegister = true; } } });
    },
  },
  {},
);
assert.equal(secondRegister, false, "the routes are not re-registered by a later apply");

// 5b. Route behavior: GET liveness, method refusal, body validation.
{
  const res = fakeRes();
  focusRoute.handler(fakeReq("GET"), res);
  await tick();
  assert.equal(res.statusCode, 200, "GET is a liveness probe");
  assert.equal(res.ended, JSON.stringify({ absent: true }), "GET reads the absent state back before any push");
}
const readFocusState = async () => {
  const res = fakeRes();
  focusRoute.handler(fakeReq("GET"), res);
  await tick();
  assert.equal(res.statusCode, 200);
  return JSON.parse(res.ended);
};
{
  const res = fakeRes();
  focusRoute.handler(fakeReq("PUT", "{}"), res);
  await tick();
  assert.equal(res.statusCode, 405, "anything but GET/POST is refused");
}
{
  const res = fakeRes();
  focusRoute.handler(fakeReq("POST", "not json"), res);
  await tick();
  assert.equal(res.statusCode, 400, "a malformed body is refused");
}
{
  const res = fakeRes();
  focusRoute.handler(fakeReq("POST", JSON.stringify({ selected: 42, focused: true })), res);
  await tick();
  assert.equal(res.statusCode, 400, "a malformed update is refused");
}

// 5b2. The sounds route: a GET serves the host's sound list (the structural
//      assertions only — the actual list depends on the machine's themes),
//      anything else is refused.
{
  const res = fakeRes();
  soundsRoute.handler(fakeReq("GET"), res);
  await tick();
  assert.equal(res.statusCode, 200, "the sounds GET is accepted");
  const body = JSON.parse(res.ended);
  assert.equal(body.platform, process.platform, "the body carries the platform");
  assert.ok(Array.isArray(body.sounds) && body.sounds.every((s) => typeof s === "string"), "sounds is a string list");
  assert.ok(typeof body.default === "string", "the body carries the default id");
}
{
  const res = fakeRes();
  soundsRoute.handler(fakeReq("POST", "{}"), res);
  await tick();
  assert.equal(res.statusCode, 405, "anything but a sounds GET is refused");
}

// 5b3. The sound-test route: method refusal, body validation, and "none"
//      answering without playing. Only "none" is driven here — any other
//      choice would really play a sound on the test machine.
{
  const res = fakeRes();
  soundsTestRoute.handler(fakeReq("GET"), res);
  await tick();
  assert.equal(res.statusCode, 405, "anything but a sound-test POST is refused");
}
{
  const res = fakeRes();
  soundsTestRoute.handler(fakeReq("POST", "not json"), res);
  await tick();
  assert.equal(res.statusCode, 400, "a malformed test body is refused");
}
{
  const res = fakeRes();
  soundsTestRoute.handler(fakeReq("POST", JSON.stringify({ choice: 42 })), res);
  await tick();
  assert.equal(res.statusCode, 400, "a non-string choice is refused");
}
{
  const res = fakeRes();
  soundsTestRoute.handler(fakeReq("POST", JSON.stringify({ choice: "none" })), res);
  await tick();
  assert.equal(res.statusCode, 200, "none is accepted");
  assert.equal(res.ended, JSON.stringify({ played: false }), "none plays nothing");
}

// 5b4. The launcher route (/dsh-open): a GET (or HEAD) answers 303 with the
//      RELATIVE redirect target built from the entry-url feed (the query
//      taken back out of a throwaway base); anything else is refused with
//      405; a feed without the token answers 503. The route registers
//      anonymous — the bookmark serves credential-free browsers.
assert.equal(openRoute.auth, "anonymous", "the launcher route is reachable without credentials");
entryProviders.push({
  name: "webserver/entry-url",
  fn: (base, entries) => { entries.push({ label: "dsh web", url: `${base}?token=tok-abc123`, open: true }); },
});
{
  const res = fakeRes();
  openRoute.handler(fakeReq("GET"), res);
  await tick();
  assert.equal(res.statusCode, 303, "a GET answers 303");
  assert.equal(res.headers.location, "/?token=tok-abc123", "the redirect is relative and carries this boot's token");
  assert.equal(res.headers["cache-control"], "no-store", "the redirect is not cached");
  assert.equal(res.headers["referrer-policy"], "no-referrer", "the token never leaks through a referrer");
  assert.equal(res.ended, "", "a 303 carries no body");
}
{
  const res = fakeRes();
  openRoute.handler(fakeReq("HEAD"), res);
  await tick();
  assert.equal(res.statusCode, 303, "a HEAD is answered like a GET");
}
{
  const res = fakeRes();
  openRoute.handler(fakeReq("PUT"), res);
  await tick();
  assert.equal(res.statusCode, 405, "anything but GET/HEAD is refused");
  assert.equal(res.headers.allow, "GET, HEAD", "the refusal advertises the allowed methods");
}
{
  // No authentication plugin on the feed: the route stays up and answers
  // 503 (an empty feed never drops the connection).
  const saved = entryProviders.splice(0, entryProviders.length);
  const res = fakeRes();
  openRoute.handler(fakeReq("GET"), res);
  await tick();
  assert.equal(res.statusCode, 503, "a feed without the token answers 503");
  entryProviders.push(...saved);
}

// 5b5. The launcher config is live: a committed volatile save re-syncs the
//      route through `loader/volatile-update` — a path move re-registers,
//      the switch off (or an invalid path) disposes — with no re-apply.
const volatileSync = routeListeners.get("loader/volatile-update").fn;
assert.equal(typeof volatileSync, "function", "apply watches loader/volatile-update for the launcher config");
{
  launcherPathRef.get = () => "/open";
  volatileSync([["launcherPath"]]);
  assert.equal(routes.has("/dsh-open"), false, "a path save moves the route off the old path");
  const moved = routes.get("/open");
  assert.ok(moved, "a path save re-registers the route at the new path");
  assert.equal(moved.auth, "anonymous", "the moved route stays anonymous");
  const res = fakeRes();
  moved.handler(fakeReq("GET"), res);
  await tick();
  assert.equal(res.statusCode, 303, "the moved route answers like the original");
  assert.equal(res.headers.location, "/?token=tok-abc123", "the moved route redirects the same way");
  // Move it back for the drives below.
  launcherPathRef.get = () => "/dsh-open";
  volatileSync([["launcherPath"]]);
  assert.ok(routes.has("/dsh-open"), "the route is back at its default path");
}
{
  launcherEnabledRef.get = () => false;
  volatileSync([["launcherEnabled"]]);
  assert.equal(routes.has("/dsh-open"), false, "the switch off disposes the route");
  launcherEnabledRef.get = () => true;
  volatileSync([["launcherEnabled"]]);
  assert.ok(routes.has("/dsh-open"), "the switch back on re-mounts it");
}
{
  // An invalid path (a hand-edited patch): the route disposes with a warn,
  // never a crash; a valid save restores it.
  launcherPathRef.get = () => "/open/";
  volatileSync([["launcherPath"]]);
  assert.equal(routes.has("/dsh-open"), false, "an invalid path disposes the route");
  assert.ok(
    launcherLogs.some((l) => l[0] === "warn" && l[1].includes("launcher route unmounted")),
    "the invalid path warns",
  );
  launcherPathRef.get = () => "/dsh-open";
  volatileSync([["launcherPath"]]);
  assert.ok(routes.has("/dsh-open"), "a valid path re-mounts the route");
}
const pushFocus = async (selected, focused) => {
  const res = fakeRes();
  focusRoute.handler(fakeReq("POST", JSON.stringify({ selected, focused })), res);
  await tick();
  assert.equal(res.statusCode, 200, "a well-shaped update is accepted");
};

// 5c. Suppression: the ending session is the selected one and the page is
//     focused (a fresh push) → the alert is suppressed, nothing else.
await pushFocus("session-abc123", true);
{
  const state = await readFocusState();
  assert.equal(state.selected, "session-abc123", "GET reads the pushed session back");
  assert.equal(state.focused, true, "GET reads the pushed focused flag back");
  assert.equal(state.fresh, true, "a just-pushed state is fresh");
}
routeOnSessionEvent(session, turnEnd({ seq: 9, data: { turn: 2, reason: { kind: "completed" } } }));
await tick();
assert.equal(routeLogs.length, 1, "exactly one log for a suppressed turn end");
assert.equal(routeLogs[0][0], "debug");
assert.ok(
  routeLogs[0][1].includes("turn-end suppressed (completed)") && routeLogs[0][1].includes("session-abc123"),
  `unexpected log: ${routeLogs[0][1]}`,
);

// 5d. The gate fails open in every other direction (no suppression log,
//     no delivery, no fault): unfocused page, a different selected
//     session, and the alert-on-focused-session switch flipped on.
await pushFocus("session-abc123", false);
routeOnSessionEvent(session, turnEnd({ seq: 10, data: { turn: 2, reason: { kind: "completed" } } }));
await tick();
await pushFocus("other-session", true);
routeOnSessionEvent(session, turnEnd({ seq: 11, data: { turn: 2, reason: { kind: "completed" } } }));
await tick();
assert.equal(routeLogs.length, 1, "unfocused and mismatched sessions are not suppressed");

// 5e. The switch: a card save flips `alertOnFocusedSession` on (live ref,
//     no re-apply) → even the focused, selected session is not suppressed.
focusAlertRef.get = () => true;
await pushFocus("session-abc123", true);
routeOnSessionEvent(session, turnEnd({ seq: 12, data: { turn: 2, reason: { kind: "completed" } } }));
await tick();
assert.equal(routeLogs.length, 1, "the switch ON suppresses nothing, even while focused");

// 5f. The question alert takes the same gates: a non-question tool/call
//     is invisible, and an open question on the focused, selected session
//     is suppressed at the focus gate (the suppressed-line is the only
//     observable here — a question that passed the gate would deliver,
//     and the harness must never raise a real toast).
routeOnSessionEvent(session, toolCall("bash", "call_b9"));
await tick();
assert.equal(routeLogs.length, 1, "a non-question tool/call is invisible");
focusAlertRef.get = () => false;
await pushFocus("session-abc123", true);
routeOnSessionEvent(
  session,
  toolCall("ask_user_question", "call_q9", { data: { turn: 2, step: 3, callId: "call_q9", name: "ask_user_question", arguments: QUESTION_ARGS } }),
);
await tick();
assert.equal(routeLogs.length, 2, "exactly one log for a suppressed question");
assert.equal(routeLogs[1][0], "debug");
assert.ok(
  routeLogs[1][1].includes("question suppressed") && routeLogs[1][1].includes("session-abc123"),
  `unexpected log: ${routeLogs[1][1]}`,
);

console.log("wiring check: all assertions passed");
