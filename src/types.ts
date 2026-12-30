/**
 * dsh-tweaks — shared section type (zero imports).
 *
 * This module is imported by BOTH package faces: the host half
 * (src/dsh/settings.ts, whose schemastery schema resolves to it) and the
 * client bundle (via src/dsh/card-state.ts, which tsdown inlines into
 * dist/dsh/client.js). The client bundle may only carry what it inlines —
 * a host-only dependency (schemastery) inlined into the browser bundle is
 * exactly what the tsdown external table exists to prevent — so this file,
 * and every module the client face touches, stays import-light: this file
 * imports nothing.
 */

/**
 * The turn-end kinds the host emits — the key set of `TurnEndReasonMap` in
 * `@deepseek-ai/dsh-session`. Duplicated here (not imported) because this
 * file must stay import-free for the client face; the host half validates
 * against the same literals.
 */
export const TURN_END_KINDS = [
  "completed",
  "aborted",
  "blocked",
  "error",
  "interrupted",
  "max-tokens",
  "forked",
] as const;
export type TurnEndKind = (typeof TURN_END_KINDS)[number];

/**
 * The kinds that raise a turn-end alert by default: the success plus the
 * failure modes worth surfacing. The cancellation-family kinds (aborted,
 * interrupted, forked) stay off by default — they are deliberate or
 * bookkeeping endings, not things to interrupt the user for.
 */
export const DEFAULT_TURN_END_REASONS: readonly TurnEndKind[] = [
  "completed",
  "error",
  "blocked",
  "max-tokens",
];

/**
 * The plugin's locale namespace (the card dictionary registers under it and
 * the card's slot entry carries it as `locale:`). The 0.1.7 settings keys
 * (`configForms.get` / `whileServed`) are the profile ENTRY id — the
 * plugin's package name here (`dsh-tweaks`), not this string.
 */
export const NAMESPACE = "dsh-tweaks";

/**
 * The stored sound choice that mutes the toast's sound (both faces use it:
 * the node half resolves it, the card half renders its <None> row).
 */
export const SOUND_NONE = "none";

/**
 * The platform's default sound id — the tone alerts played before the
 * picker existed, and what a `""` choice resolves to (both faces use it:
 * the node half resolves it, the card half marks its default row).
 */
export const DEFAULT_SOUND: Record<string, string> = { linux: "complete", darwin: "Glass" };

/** The route the card queries for the host's sound list (both faces use it). */
export const SOUNDS_PATH = "/dsh-tweaks/sounds";

/** The route the card's test button posts the staged choice to (both faces use it). */
export const SOUNDS_TEST_PATH = "/dsh-tweaks/sounds/test";

/**
 * The launcher route's default path (Tweak #3, the dsh-open incorporation):
 * the permanent-bookmark surface's home. The card's placeholder and the
 * schema default both read it; the node half mounts the route at the
 * configured `launcherPath` (this value when the field is absent).
 */
export const OPEN_PATH = "/dsh-open";

/**
 * The route-path shape both faces gate on (the web server's exact-route
 * contract): an absolute pathname of at most 200 characters, no trailing
 * slash (which the host refuses and which would shadow the GUI root at
 * "/"), no query or fragment separators, no whitespace or control
 * characters. The schema pattern, the card's parse, and the node half's
 * {@link isLauncherPath} all enforce this one shape.
 */
export const LAUNCHER_PATH_PATTERN = /^\/[^?\s#\u0000-\u001f]*[^/?\s#\u0000-\u001f]$/;

/**
 * The image-display fields the read_image view reads (Tweak #2, the
 * dsh-image-settings incorporation). The config section stores them FLAT
 * under these prefixed keys (the settings form edits top-level fields —
 * one mutate path per field); this interface is the VIEW's shape, the four
 * values regrouped under their display names (imageSectionOf in
 * src/dsh/toolview.ts does the mapping on both faces).
 */
export interface ImageSettingsSection {
  /**
   * Auto-unroll: when true the image and its envelope render with no expand
   * step; when false the row starts collapsed behind an expand control.
   */
  autoOpen: boolean;
  /**
   * Image max width in px. `null` = no explicit cap — the image fills the
   * row's available width (natural size when small, never upscaled).
   */
  maxWidth: number | null;
  /**
   * Image max height in px. `null` = no cap.
   */
  maxHeight: number | null;
  /**
   * Render the settled tool result's text envelope (path, size, metadata)
   * beside the image.
   */
  showEnvelope: boolean;
}

/** The image-display defaults — what a cleared field re-inherits. */
export const DEFAULT_IMAGE_SETTINGS: ImageSettingsSection = {
  autoOpen: true,
  maxWidth: null,
  maxHeight: 600,
  showEnvelope: true,
};

/**
 * The resolved `dsh-tweaks:` entry `config:` block — every field present
 * after the schema fills its defaults.
 */
export interface TweakSettingsSection {
  /**
   * The turn-end alert: when true, a system notification (plus sound) is
   * raised whenever a turn ends with a kind in `turnEndReasons`.
   */
  turnEndAlert: boolean;
  /**
   * The sound played together with the turn-end toast: `""` plays the
   * platform default tone (the `freedesktop` theme's `complete` on Linux,
   * `Glass` on macOS), `"none"` stays silent, and any other value is a
   * sound id from the host enumeration (served at `/dsh-tweaks/sounds`).
   * The failure tone is always the system's distinct alert tone.
   */
  turnEndSoundChoice: string;
  /**
   * The question alert: when true, a system notification (plus sound) is
   * raised when a session pauses mid-turn on an `ask_user_question` tool
   * call — a turn waiting for an answer never emits a `turn/end`, so the
   * turn-end alert alone would stay silent exactly when the agent needs
   * the user. The toast carries the first question's text.
   */
  alertOnUserQuestion: boolean;
  /**
   * Append the last assistant text of the turn to the toast body, so the
   * notification shows what finished without opening the session.
   */
  turnEndSummary: boolean;
  /**
   * The turn-end kinds that raise an alert — a subset of {@link TURN_END_KINDS}.
   */
  turnEndReasons: TurnEndKind[];
  /**
   * Ignore a second alert for the same session within this window, in
   * milliseconds (a burst of consecutive turn ends stays one toast).
   */
  turnEndDebounceMs: number;
  /**
   * Skip alerts for turns shorter than this, in milliseconds — sub-second
   * turns are usually not worth an interruption.
   */
  turnEndMinDurationMs: number;
  /**
   * The character budget for the appended assistant-text summary.
   */
  turnEndSummaryLength: number;
  /**
   * Alert even when the ending session is the one the user is looking at
   * (selected in the GUI with window focus). Off by default: while the
   * user is watching that session, the alert stays silent — a page that is
   * stale or closed always alerts (the focus state fails open).
   */
  alertOnFocusedSession: boolean;
  /**
   * Tweak #2 (the dsh-image-settings incorporation), stored flat: render
   * the `read_image` tool result's images auto-unrolled at the row's width
   * instead of the host's collapsed 240px gallery. The view's shape is
   * {@link ImageSettingsSection}; the same four values under their
   * config-section names.
   */
  imageAutoOpen: boolean;
  /**
   * The read_image view's width cap in px; `null` = the row's available
   * width (never upscaled past natural size).
   */
  imageMaxWidth: number | null;
  /**
   * The read_image view's height cap in px; `null` = no cap.
   */
  imageMaxHeight: number | null;
  /**
   * Render the read_image result's text envelope (path, size, metadata).
   */
  imageShowEnvelope: boolean;
  /**
   * The /dsh-open launcher bookmark route (Tweak #3): when true the route
   * mounts — a 303 to this boot's tokenized GUI URL, so one permanent
   * bookmark works across restarts on any device — and when false it stays
   * unmounted (a save re-mounts or disposes it in place, no restart).
   */
  launcherEnabled: boolean;
  /**
   * The launcher route's path: an absolute pathname, no trailing slash
   * ({@link LAUNCHER_PATH_PATTERN}); the default is {@link OPEN_PATH}. A
   * save moves the route to the new path in place.
   */
  launcherPath: string;
}

/** The schema defaults — what a field reverts to once cleared. */
export const DEFAULT_TWEAK_SETTINGS: TweakSettingsSection = {
  turnEndAlert: true,
  alertOnUserQuestion: true,
  turnEndSoundChoice: "",
  turnEndSummary: true,
  turnEndReasons: [...DEFAULT_TURN_END_REASONS],
  turnEndDebounceMs: 800,
  turnEndMinDurationMs: 0,
  turnEndSummaryLength: 80,
  alertOnFocusedSession: false,
  imageAutoOpen: DEFAULT_IMAGE_SETTINGS.autoOpen,
  imageMaxWidth: DEFAULT_IMAGE_SETTINGS.maxWidth,
  imageMaxHeight: DEFAULT_IMAGE_SETTINGS.maxHeight,
  imageShowEnvelope: DEFAULT_IMAGE_SETTINGS.showEnvelope,
  launcherEnabled: true,
  launcherPath: OPEN_PATH,
};
