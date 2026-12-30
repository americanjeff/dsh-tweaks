/**
 * The plugin's settings `Config` (0.1.7: exported from the node half,
 * validated by the loader against the entry's `config:` block; the client
 * half's card edits it through `configForms`).
 *
 * The tweaks:
 *   turnEndAlert: bool         system notification when a turn ends (default true)
 *   alertOnUserQuestion: bool  system notification when a turn pauses on an
 *                              ask_user_question call — the turn has not
 *                              ended, so the turn-end alert would miss it
 *                              (default true)
 *   turnEndSoundChoice: str    the toast's sound: "" = platform default tone,
 *                              "none" = silent, else a host sound id (default "")
 *   turnEndSummary: bool       append the last assistant text to the toast (default true)
 *   turnEndReasons: kinds      which turn-end kinds alert (default: success + failures)
 *   turnEndDebounceMs: int     per-session debounce window, 0–60000 (default 800)
 *   turnEndMinDurationMs: int  skip turns shorter than this (default 0)
 *   turnEndSummaryLength: int  summary character budget, 1–400 (default 80)
 *   alertOnFocusedSession: bool  also alert while the user is looking at
 *                                the ending session (default false: silent
 *                                when the session is selected + focused)
 *   imageAutoOpen: bool        the read_image view renders images unrolled
 *                              with no expand step (default true)
 *   imageMaxWidth: px|null     the view's image width cap, null = row width
 *   imageMaxHeight: px|null    the view's image height cap (default 600)
 *   imageShowEnvelope: bool    show the read_image result's text envelope
 *                              (default true)
 *   launcherEnabled: bool      the /dsh-open launcher bookmark route mounts
 *                              (default true)
 *   launcherPath: str          the launcher route's path, absolute, no
 *                              trailing slash (default "/dsh-open")
 *
 * Every field is `.volatile()`: a card save commits in place into the
 * running fiber's refs and emits `loader/volatile-update` — the
 * turn-end listener reads the live ref on every event and the launcher
 * reconciler re-syncs on every save, so every switch takes effect
 * immediately, no re-apply.
 */

import z from "@deepseek-ai/schemastery";
import { DEFAULT_IMAGE_SETTINGS, DEFAULT_TWEAK_SETTINGS, LAUNCHER_PATH_PATTERN, TURN_END_KINDS } from "../types.js";

/**
 * A positive integer pixel measure, or an explicit `null` (no cap) — the
 * read_image view's px-cap fields. Deliberately WITHOUT a schema
 * `.default()`: schemastery's nullable path consults a field default BEFORE
 * the union's `const(null)` arm, so a default here would swallow an
 * explicit `null` (the "no cap" state) back into the default cap. Absent
 * fields instead fall back to the composition base layer — the standard
 * layering: an absent key reverts to the base, an explicit value (including
 * `null`) stands.
 */
const pxOrNull = z.union([z.number().step(1).min(1), z.const(null)]);

/** The write gate for the plugin's `Config` (0.1.7: the schema the loader
 * validates the entry's `config:` against; every field is `.volatile()`,
 * so a client save commits in place into the running fiber's refs — no
 * re-apply). Every field carries its {@link DEFAULT_TWEAK_SETTINGS}
 * default (an absent field resolves to the default). */
export const TweakSettingsSchema = z.object({
  turnEndAlert: z.boolean().default(DEFAULT_TWEAK_SETTINGS.turnEndAlert).volatile(),
  alertOnUserQuestion: z.boolean().default(DEFAULT_TWEAK_SETTINGS.alertOnUserQuestion).volatile(),
  turnEndSoundChoice: z.string().default(DEFAULT_TWEAK_SETTINGS.turnEndSoundChoice).volatile(),
  turnEndSummary: z.boolean().default(DEFAULT_TWEAK_SETTINGS.turnEndSummary).volatile(),
  turnEndReasons: z
    .array(z.union(TURN_END_KINDS.map((kind) => z.const(kind))))
    .default(DEFAULT_TWEAK_SETTINGS.turnEndReasons)
    .volatile(),
  turnEndDebounceMs: z.natural().max(60_000).default(DEFAULT_TWEAK_SETTINGS.turnEndDebounceMs).volatile(),
  turnEndMinDurationMs: z.natural().default(DEFAULT_TWEAK_SETTINGS.turnEndMinDurationMs).volatile(),
  turnEndSummaryLength: z
    .natural()
    .min(1)
    .max(400)
    .default(DEFAULT_TWEAK_SETTINGS.turnEndSummaryLength)
    .volatile(),
  alertOnFocusedSession: z.boolean().default(DEFAULT_TWEAK_SETTINGS.alertOnFocusedSession).volatile(),
  imageAutoOpen: z.boolean().default(DEFAULT_IMAGE_SETTINGS.autoOpen).volatile(),
  imageMaxWidth: pxOrNull.volatile(),
  imageMaxHeight: pxOrNull.volatile(),
  imageShowEnvelope: z.boolean().default(DEFAULT_IMAGE_SETTINGS.showEnvelope).volatile(),
  launcherEnabled: z.boolean().default(DEFAULT_TWEAK_SETTINGS.launcherEnabled).volatile(),
  // The shape gate mirrors isLauncherPath (launcher.ts) and the card's
  // parse: an absolute path, no trailing slash, no query/fragment/whitespace.
  launcherPath: z
    .string()
    .max(200)
    .pattern(LAUNCHER_PATH_PATTERN)
    .default(DEFAULT_TWEAK_SETTINGS.launcherPath)
    .volatile(),
});

/** The schema-resolved section shape (every field present). */
export type TweakSettingsSchemaOutput = ReturnType<typeof TweakSettingsSchema>;
