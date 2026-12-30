# dsh-tweaks

Misc tweaks for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) — small, opinionated quality-of-life fixes that live behind their own switches: a desktop turn-end alert, a larger auto-unrolled `read_image` tool view (the [dsh-image-settings](https://www.npmjs.com/package/dsh-image-settings) incorporation), and a `/dsh-open` launcher bookmark route (the [dsh-open](https://www.npmjs.com/package/dsh-open) incorporation).

Changelog: [CHANGELOG.md](CHANGELOG.md) · [Releases](https://github.com/americanjeff/dsh-tweaks/releases)

## Tweak #1 — turn-end alert

Long turns mean staring at a spinner (or a terminal) until the agent stops. This tweak raises a **native desktop notification** — `notify-send` on Linux, `osascript` on macOS — whenever a turn ends, with a system sound: the completion tone is your choice (the host's sound themes, or none), while failure, blocked, or truncated always keep their distinct tone.

It sits on the durable `session/event` feed with `{ global: true }` — the scope filter that keeps a listener inside its own agent's sessions must not apply, or a long turn in another session goes unheard. For each `turn/end` whose kind is in `turnEndReasons` (default: `completed`, `error`, `blocked`, `max-tokens`) it composes the toast:

```
Turn complete · dsh-tweaks
Finished · 42.0s · Turn-end alert wiring verified: toast and sound both delivered.
```

- **The summary** is the turn's last assistant text, taken from the session's own history (`snapshotEvents` over a bounded 4000-event tail) and capped at `turnEndSummaryLength` characters — switch it off (`turnEndSummary: false`) if you do not want session content in a toast.
- **Silent while you're watching**: if the ending session is the one selected in the GUI *and* the browser window has focus, the alert stays silent (off by default behavior — flip the **Alert on the session you're watching** switch to alert anyway). The client half heartbeats its state (selected session id + window focus, ~2 s cadence) to a plugin-owned route on the Web origin (`/dsh-tweaks/focus`); the node half only trusts a *fresh* (< 5 s) snapshot, so a closed or backgrounded page goes stale and alerts resume — a stale snapshot can never suppress forever. Multiple tabs are last-write-wins with a ≤ 2 s race window (a missed suppression notifies; it never hides an alert longer).
- **Subagent sessions stay silent**: delegated children end turns constantly inside one parent turn, so one long parent turn stays one alert.
- **Debounce**: a second alert for the same session within `turnEndDebounceMs` (default 800 ms) is dropped, so a burst of consecutive turn ends is one toast.
- **Fail-soft**: every payload field is validated, every fault is contained (a listener error is logged and swallowed — the agent loop that emitted the event is never blocked), and a missing toast service degrades to a `warn` log, not a failed turn.

**The question alert** (`alertOnUserQuestion`, on by default): a turn that pauses on an `ask_user_question` call never emits a `turn/end` — it is suspended until the user answers — so the turn-end alert alone stays silent exactly when the agent needs the user. The same global listener watches the feed's `tool/call` events (the tool pipeline logs every dispatch, `arguments` recorded as a JSON string); an `ask_user_question` call raises its own toast — `Question · <session>`, the first question's text as the body (a neutral "done" tone, so your sound choice applies) — one per `callId`, with the same focus suppression, debounce, and subagent skip. Subagent sessions can't open human interactions at all (the host's user-questions service rejects them), so they stay silent by construction.

Two known limits, by design: the listener mounts when the plugin is applied — **conversations created before the plugin (re)loads keep running without it, so start a new conversation** after install; and on host builds where the plugin is applied once per session fiber, several live sessions each mount their own global listener, which is why delivery is deduped by `(session, seq)` at module level — one toast per turn end regardless of how many listeners are mounted. (The focus heartbeat lives in the client bundle, so it starts on the next **page load** — a tab opened before an update keeps alerting until refreshed, which is the safe direction.)

The switches are live (volatile refs re-read on every event): flip them from the card or a patch-file `config:` edit and the next turn end honors them, no restart.

## Tweak #2 — inline image display

`read_image` results render through the host's stock attachment gallery: a 240px single image (or 64px tiles) inside a collapsed-by-default card, which is a poor fit for screenshots you asked the agent to look at. This tweak claims the `read_image` tool view — the keyed `tool.call.toolview` slot, registered one priority below the host's built-in row so it shadows it deterministically — and re-renders the result's images at the row's available width, **auto-unrolled** (no expand step), with the display tunable live from the card:

- **Auto-open images** (`imageAutoOpen`, on by default): render unrolled; off, the image sits behind a *Show image* control.
- **Max width** (`imageMaxWidth`, default: none — the row's available width, natural size when small, never upscaled).
- **Max height** (`imageMaxHeight`, default 600px; empty means no cap).
- **Show text envelope** (`imageShowEnvelope`, on by default): the result's metadata text (path, size, type) beside the image.

The images are content-addressed attachment references (`sha256:…`), loaded through the session-authorized `loadImage` loader the tool-view owner already carries — no extra round trips, and the host owns the URL lifecycle. Every size is read live from the entry's config: a card save (or an out-of-band patch edit) re-renders rows without a page reload. The view has no on/off switch of its own — disabling the plugin hands the call back to the host's own `read_image` row.

## Tweak #3 — the `/dsh-open` launcher bookmark

dsh mints a fresh launch token on every boot and delivers it once, as a journal line. In a service deployment (systemd --user behind a reverse-proxied public site) that makes the working URL undiscoverable from a remote client after each restart. This tweak mounts one exact route, `GET /dsh-open` (the path is configurable), that 303-redirects to `/?token=<this boot's launch token>`; the browser follows the redirect, the stock token exchange mints (or refreshes) the persistent browser cookie, and the user lands on a clean `/`. A permanent bookmark (`https://<public-host>/dsh-open`) then works on any device at any time — first boot, wiped browser, expired cookie — with the token never carried manually.

The route is as safe as the origin it is mounted on: it hands out the launch token to anyone who can reach it — it registers `auth: "anonymous"`, because a credential-free browser is exactly who the bookmark serves. Keep the web server's bind loopback and let the proxy's own auth remain the gate; if the server is ever bound to a non-loopback address, this route becomes a token dispenser for that address's callers. The redirect target is RELATIVE (`/?token=…`), so one route serves both the loopback host and the reverse-proxied public host without any scheme/host guessing. Node-only: in a profile without a web runtime the route simply never mounts.

The launch token rides the host's `webserver/entry-url` feed (since host 0.2.2-rc.2 the Connection no longer exposes `authenticatedUrl` — the token moved into the host's authentication-token plugin, and that feed is how the host's own URL printer and the remote-connection login page collect it); the route reads the feed fresh on every hit. The switch (**Open launcher route**, on by default) and the **Launcher path** field are live: a card save re-mounts, moves, or disposes the route in place via `loader/volatile-update` — no restart.

## Settings

Plugin Manager → **Tweaks** → the bundle's detail page draws the stock settings form: the rows in three labeled sections — **Notifications** (**Alert when a turn ends**, on by default; **Alert when the agent asks a question**, on by default: the turn is still running while the agent waits, so this raises its own toast with the question; **Sound**, a drop-down of the host's enumerated sounds with *System default* preselected and *None* available, plus an icon button that plays the current selection on the host to test it, on by default; **Include the last reply**, on by default; and **Alert on the session you're watching**, off by default: the alert stays silent while you're looking at the session that ends), **Images** (**Auto-open images**, on by default; **Max width** — leave empty for the row's width; **Max height** — default 600px, empty for no cap; **Show text envelope**, on by default) and **Launcher** (**Open launcher route**, on by default: the `/dsh-open` bookmark route; **Launcher path** — absolute, no trailing slash, default `/dsh-open`; saving moves the route in place) — each with a per-field *Reset to default*. The sound list is enumerated on the **host** (the machine the alert plays on, not the browser) and served to the card from the plugin-owned `/dsh-tweaks/sounds` route. The write path is the host's staged `SettingsFormModel` — edits stage locally and one revision-fenced save performs them; leaving the page discards an unsaved draft. The finer knobs (`turnEndReasons`, `turnEndDebounceMs`, `turnEndMinDurationMs`, `turnEndSummaryLength`) are schema-only: edit them in the entry's `config:` in the profile's `cordis.patch.yml`.

## Layout

Dual-face package, one Cordis row:

- `dist/dsh/index.js` — the node half: the `Config` write-gate schema (schemastery, every field volatile), the global `session/event` listener (the turn-end alert + the `tool/call` question alert), and the webServer-dependent routes (`/dsh-tweaks/focus` + `/dsh-tweaks/sounds` + `/dsh-tweaks/sounds/test`, and the launcher bookmark route — configurable path + switch, registered `auth: "anonymous"`, its token read from the `webserver/entry-url` feed) in `apply`. The host's Web server lives in a sibling fiber (a plain property read never sees it), so the routes are registered from **service-dependent fibers** (`ctx.inject(["webServer"], …)` — the same pattern `dsh-api-gateway` uses): the fibers wait for the service and register, and in a profile without a Web runtime they simply stay pending and the features are inert. The launcher reconciler keeps its one registration in sync with the live config on every `loader/volatile-update`.
- `dist/dsh/client.js` — the browser half: the settings card registered into the plugin manager's `plugins.bundle.config` slot under the package name (gated on `configForms.whileServed`), the always-on focus-state heartbeat (selected session id + window focus → the focus route), itself running in a **uiSession-dependent fiber** for the same reason, and the claimed `read_image` tool view (`tool.call.toolview`, keyed, one priority below the host's built-in row so it shadows it deterministically).
- `src/dsh/turnend.ts` — the alert logic (reason/label/duration/summary extraction, toast composition) as a pure, dsh-import-free module (unit-tested).
- `src/dsh/question.ts` — the question-alert logic: validating a `tool/call` payload as an open `ask_user_question` (arguments as the host logs them — a JSON string), extracting the first question's text, composing the toast — pure and unit-tested.
- `src/dsh/focus.ts` — the focus-state wire contract (payload shape, body validation, the freshness rule) shared by both faces — pure and unit-tested.
- `src/dsh/sounds.ts` — the host's sound enumeration (the freedesktop theme scan on Linux, the system-sound dir on macOS) + the choice semantics (`""` = platform default tone, `none` = silent, else a sound id) — pure helpers, unit-tested.
- `src/dsh/notify.ts` — the desktop backends (`notify-send`/`canberra` on Linux, `osascript`/`afplay` on macOS) + the shared `playSound` the toasts and the sound-test route both use: shell-less, bounded, fail-soft.
- `src/dsh/toolview.ts` — the read_image view's pure helpers (extracting image attachment refs and the text envelope from a settled result, the caption, the path chip, the lenient section fill-in) — dsh-import-free, unit-tested.
- `src/dsh/launcher.ts` — the launcher route's pure helpers: `isLauncherPath` (the route-path shape both faces gate on) and `launchQueryFromEntries` (the token query out of the `webserver/entry-url` feed, so the Location stays relative) — pure and unit-tested.

## Install

```sh
# from this checkout (dual-face: node half + web client half)
dsh plugin --profile web add link:$PWD
```

or install from a packed tarball / npm once published. The row mounts enabled by default; every tweak is on by default — disable any from the card (or set the matching field to `false` on the entry's `config:`) to pass things through untouched. The `/dsh-open` route has its own switch and path field (**Launcher** section of the card): it is pure HTTP, mounts while enabled, and its only exposure is the web origin itself.

## Development

```sh
pnpm install
pnpm test           # vitest over the pure halves (turn-end, notify, sounds, toolview, launcher, schema, field specs)
node test/wiring-check.mjs   # drives the BUILT node half: the listener and every route, no desktop
pnpm build          # tsc (node) + tsc (client typecheck) + tsdown (browser bundle)
```
