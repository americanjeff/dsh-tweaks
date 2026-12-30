/**
 * dsh-tweaks — the settings card's field specs (pure, framework-neutral).
 *
 * The card's staging model is the stock one (the host's
 * `SettingsFormModel`, `@deepseek-ai/dsh-client-ui-primitives`): a card
 * STAGES what the user types and writes it only when they save, one
 * revision-fenced mutation per save. This module supplies the model's
 * field SPECS — how each stored value renders as control text and how
 * control text parses back to a write.
 *
 * The spec shapes are STRUCTURALLY the host's `SettingsFieldSpec` /
 * `SettingsFieldWrite`, so FIELD_SPECS feeds the stock model directly
 * without a type import dragging a host package into this pure module.
 */

import { DEFAULT_IMAGE_SETTINGS, OPEN_PATH, SOUND_NONE } from "../types.js";
import { isLauncherPath } from "./launcher.js";

/** The fields the card edits. */
export const FIELD_NAMES = [
  "turnEndAlert",
  "alertOnUserQuestion",
  "turnEndSoundChoice",
  "turnEndSummary",
  "alertOnFocusedSession",
  "imageAutoOpen",
  "imageMaxWidth",
  "imageMaxHeight",
  "imageShowEnvelope",
  "launcherEnabled",
  "launcherPath",
] as const;
export type CardField = (typeof FIELD_NAMES)[number];

/** The fields the card edits as a boolean switch (the rest render their own control). */
export const BOOL_FIELDS: readonly CardField[] = [
  "turnEndAlert",
  "alertOnUserQuestion",
  "turnEndSummary",
  "alertOnFocusedSession",
  "imageAutoOpen",
  "imageShowEnvelope",
  "launcherEnabled",
];

/**
 * The px-cap fields the card edits (the read_image view's width/height
 * caps) — rendered as the stock numeric `SettingsValueField` rows.
 */
export const PX_FIELDS = ["imageMaxWidth", "imageMaxHeight"] as const;
export type PxField = (typeof PX_FIELDS)[number];

/**
 * The text fields the card edits (the launcher route's path) — rendered as
 * the stock `SettingsValueField` row in its text form (no `numeric`).
 */
export const TEXT_FIELDS = ["launcherPath"] as const;
export type TextField = (typeof TEXT_FIELDS)[number];

/** The write one field's staged text performs when the card is saved. */
export type FieldWrite = { kind: "set"; value: boolean | string | number | null } | { kind: "clear" };

/** How one section field converts between its stored value and its draft text. */
export interface FieldSpec {
  /** Field name inside the namespace section. */
  field: CardField;
  /** Render a stored value as draft text. */
  format: (value: unknown) => string;
  /** The write this draft text stages, or undefined when the text is not a value this field accepts. */
  parse: (text: string) => FieldWrite | undefined;
}

/**
 * A px-cap spec (the read_image view's width/height caps): the empty draft
 * is the explicit no-cap value `null` (distinct from a CLEAR, which removes
 * the user-layer entry so the field re-inherits the composition base — whose
 * maxHeight IS capped at 600); a positive whole number is that many pixels;
 * anything else is not a value the field accepts (undefined — the save is
 * blocked rather than the draft discarded or rewritten). Deliberately NOT
 * the stock `settingsNumberField`: that spec's empty draft CLEARS, which
 * would make an empty height box mean "back to the 600px default", not
 * "no cap".
 *
 * `format` renders the field's EFFECTIVE value, mirroring the lenient read
 * ({@link imageSectionOf}, toolview.ts): the served section is the
 * schema-resolved entry config, and the px fields carry NO schema default
 * (a default on the nullable union would swallow an explicit no-cap `null`),
 * so an ABSENT key renders the plugin's own default
 * ({@link DEFAULT_IMAGE_SETTINGS} — the 600px height cap) while a stored
 * `null` renders the empty "no cap" draft.
 */
export function pxSpec(field: PxField): FieldSpec {
  // The effective default for an absent stored value, under the view's
  // unprefixed name (DEFAULT_IMAGE_SETTINGS carries it).
  const viewField = field === "imageMaxWidth" ? "maxWidth" : "maxHeight";
  const effectiveDefault = DEFAULT_IMAGE_SETTINGS[viewField];
  return {
    field,
    // Absent (undefined) renders the effective default; a stored `null` is
    // the explicit no-cap and renders the empty draft.
    format: (value) => {
      if (typeof value === "number") return String(value);
      if (value === null) return "";
      const effective = value === undefined ? effectiveDefault : null;
      return typeof effective === "number" ? String(effective) : "";
    },
    parse: (text) => {
      const trimmed = text.trim();
      if (trimmed === "") return { kind: "set", value: null };
      if (!/^[0-9]+$/.test(trimmed)) return undefined;
      const value = Number(trimmed);
      return Number.isInteger(value) && value > 0 ? { kind: "set", value } : undefined;
    },
  };
}

/** A boolean spec: the "true" / "false" strings a switch stages. */
export function boolSpec(field: CardField): FieldSpec {
  return {
    field,
    format: (value) => (value === true ? "true" : "false"),
    parse: (text) =>
      text === "true" ? { kind: "set", value: true } : text === "false" ? { kind: "set", value: false } : undefined,
  };
}

/**
 * The sound-choice spec: the stored string IS the draft text ("" = the
 * platform default, `SOUND_NONE` = silent, else a sound id). A select can
 * only stage what its list offers, so parse accepts the two sentinels and
 * any plausible id — bounded, one word, no whitespace or separators the
 * theme scan would never produce.
 */
export function soundSpec(field: CardField): FieldSpec {
  return {
    field,
    format: (value) => (typeof value === "string" ? value : ""),
    parse: (text) => {
      if (text === "" || text === SOUND_NONE) return { kind: "set", value: text };
      return text.length >= 1 && text.length <= 64 && /^[A-Za-z0-9._-]+$/.test(text) ? { kind: "set", value: text } : undefined;
    },
  };
}

/**
 * The launcher-path spec: the stored string IS the draft text (the route's
 * absolute path). Parse gates to the one shape the web server's exact-route
 * contract accepts ({@link isLauncherPath} — absolute, no trailing slash,
 * no query/fragment/whitespace); anything else is not a value the field
 * accepts (undefined — the save is blocked rather than the draft discarded
 * or rewritten). An absent key renders the default path (the schema always
 * serves one, so the fallback is the drift guard).
 */
export function pathSpec(field: TextField): FieldSpec {
  return {
    field,
    format: (value) => (typeof value === "string" && value !== "" ? value : OPEN_PATH),
    parse: (text) => {
      const trimmed = text.trim();
      return isLauncherPath(trimmed) ? { kind: "set", value: trimmed } : undefined;
    },
  };
}

/**
 * The card's section groups, in render order: the notification alerts
 * ("Notifications") first, then the read_image view's display ("Images" —
 * the dsh-image-settings incorporation), and finally the launcher bookmark
 * ("Launcher" — the dsh-open incorporation). The
 * group key is the locale-key stem (`${group}Title`); the row order within
 * a group is the turn-end master, the question alert, sound, summary,
 * focused-session / the image booleans around the two px caps / the
 * launcher switch before its path.
 */
export const FIELD_GROUPS = [
  {
    group: "notifications",
    fields: ["turnEndAlert", "alertOnUserQuestion", "turnEndSoundChoice", "turnEndSummary", "alertOnFocusedSession"] as const,
  },
  {
    group: "images",
    fields: ["imageAutoOpen", "imageMaxWidth", "imageMaxHeight", "imageShowEnvelope"] as const,
  },
  {
    group: "launcher",
    fields: ["launcherEnabled", "launcherPath"] as const,
  },
] as const;
export type FieldGroup = (typeof FIELD_GROUPS)[number]["group"];

/** Every field the card renders, flattened in card order (groups × rows). */
export const CARD_FIELDS: readonly CardField[] = FIELD_GROUPS.flatMap((g) => [...g.fields]);

/**
 * The spec for one field: the sound picker stages strings, the px caps
 * stage the no-cap/number drafts, the launcher path stages the route
 * string, the rest booleans.
 */
function specFor(field: CardField): FieldSpec {
  if (field === "turnEndSoundChoice") return soundSpec(field);
  if ((PX_FIELDS as readonly string[]).includes(field)) return pxSpec(field as PxField);
  if ((TEXT_FIELDS as readonly string[]).includes(field)) return pathSpec(field as TextField);
  return boolSpec(field);
}

/**
 * The card's field specs, in the order the card renders its rows (the
 * flattened group order). The list doubles as the model's field list.
 */
export const FIELD_SPECS: readonly FieldSpec[] = CARD_FIELDS.map(specFor);

/** The host's sound list as the `/dsh-tweaks/sounds` route serves it. */
export interface HostSoundList {
  /** The platform the list was enumerated on. */
  platform: string;
  /** The enumerated sound ids (sorted). */
  sounds: string[];
  /** The platform's default sound id (what a `""` choice plays). */
  default: string;
}

/** The shape guard for one parsed route body. */
export function isSoundList(body: unknown): body is HostSoundList {
  if (typeof body !== "object" || body === null) return false;
  const candidate = body as Record<string, unknown>;
  return (
    typeof candidate.platform === "string" &&
    Array.isArray(candidate.sounds) &&
    candidate.sounds.every((entry) => typeof entry === "string") &&
    typeof candidate.default === "string"
  );
}

/** One option the sound picker's select offers. */
export interface SoundSelectOption {
  /** The staged text the option stages ("" = the platform default). */
  value: string;
  /** The option's visible label. */
  label: string;
  /** A value shown but not choosable (kept visible while the list is absent). */
  disabled?: boolean;
}

/**
 * Pure: build the sound picker's options. <None> always leads; the
 * platform default (the `""` choice) follows it; then the enumerated ids
 * (the default's id is not repeated — the default row covers it). The
 * staged value always ends up in the list — as a disabled entry when the
 * list is unavailable — so the select never displays a value it does not
 * actually hold.
 *
 * @param args - the loaded list (if any), whether the fetch settled, the staged value, and the label copy.
 * @returns the options, in select order.
 */
export function soundSelectOptions(args: {
  list: HostSoundList | undefined;
  settled: boolean;
  staged: string;
  noneLabel: string;
  defaultLabel: (id: string) => string;
}): SoundSelectOption[] {
  const { list, settled, staged, noneLabel, defaultLabel } = args;
  if (!settled) {
    // Loading: the staged value alone, kept visible until the list arrives.
    return [{ value: staged, label: staged === "" ? defaultLabel("") : staged, disabled: true }];
  }
  const options: SoundSelectOption[] = [{ value: SOUND_NONE, label: noneLabel }];
  if (list !== undefined) {
    if (list.default !== "") options.push({ value: "", label: defaultLabel(list.default) });
    for (const id of list.sounds) {
      if (id !== list.default) options.push({ value: id, label: id });
    }
  }
  if (!options.some((option) => option.value === staged)) {
    options.push({ value: staged, label: staged === "" ? defaultLabel("") : staged, disabled: list === undefined });
  }
  return options;
}
