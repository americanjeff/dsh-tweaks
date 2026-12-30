/**
 * dsh-tweaks — the plugin's settings card (browser bundle).
 *
 * One entry registered into the host's `plugins.bundle.config` slot under
 * this bundle's package name (the plugin-manager's bundle detail page
 * renders it in its own configuration section; registration is gated
 * through `configForms.whileServed` on this plugin's entry id, so the
 * card shows wherever the section serves this deployment and leaves no
 * trace elsewhere).
 *
 * The card carries NO card chrome of its own: the bundle's page draws the
 * title, the package name, and the one-liner itself, so the entry renders
 * straight into the page's configuration section as the stock settings
 * form — the host's `SettingsForm` frame (read-only notice, the controls,
 * the save) over its rows in three labeled sections ("Notifications" — the
 * turn-end alert cluster, "Images" — the read_image view's display, the
 * dsh-image-settings incorporation, and "Launcher" — the /dsh-open bookmark
 * route's switch and path), the same
 * shape the host's own Shell settings page renders. The frame is the stock
 * component itself (`@deepseek-ai/dsh-client-ui-primitives` is a baseline
 * module-table row this bundle may require); boolean and select rows have
 * no stock field primitive, so the card re-declares the stock row markup
 * under `.dis_*` classes (card-css.ts, the stock rules re-prefixed) around
 * the stock `Switch`, `Tag`, and a native `<select>`; the px-cap rows and
 * the launcher path row ARE stock (`SettingsValueField`, numeric for the
 * caps, plain text for the path). The sound picker's list is the HOST's
 * enumeration (the card fetches it from the node half's
 * `/dsh-tweaks/sounds` route once per page load). Copy rides this plugin's
 * own locale namespace (card-locale.ts): the entry's `locale:` option puts
 * the framework-synthesized `t` seat on the card's props, typed to the
 * dictionary keys.
 *
 * The write path is the stock `SettingsFormModel`'s: edits STAGE locally
 * (the controls render exactly what a save would store) and one save
 * performs them as a single revision-fenced mutation, so a document that
 * moved underneath the draft is refused rather than overwritten. A
 * per-field Reset stages a clear — on save the field re-inherits the
 * composition layer (the schema defaults) — and a draft a field does not
 * accept blocks the save instead of being dropped. Only a save writes:
 * leaving the page discards the staged edits (the form's own unmount
 * behavior, no discard control of its own).
 *
 * The card renders nothing while its namespace is not ready: `loading`
 * answers once the first accepted section lands, and a profile without
 * the settings service keeps the whole surface absent. The card has no
 * enable switch of its own — turning the PLUGIN on or off is the host's
 * built-in plugin management's job; each row is a tweak's own on/off.
 */

import { cloneElement, type ReactElement, useEffect, useState } from "react";
import {
  type SettingsFieldState,
  type SettingsFormActions,
  type SettingsFormShell,
  SettingsForm,
  SettingsFormModel,
  SettingsValueField,
  Switch,
  Tag,
} from "@deepseek-ai/dsh-client-ui-primitives";
import type { InjectFace, PropsLocale, PropsRuntime } from "@deepseek-ai/dsh-client-ui-slots";
import type { ConfigForm } from "@deepseek-ai/dsh-client-ui-settings/client";
import type { SnapshotStore } from "@deepseek-ai/dsh-client-store";
// The `plugins.bundle.config` SlotMap declaration (keyed on the bundle's
// package name) — type-only; the runtime slot is declared by the host's
// plugin-manager page.
import type {} from "@deepseek-ai/dsh-client-ui-plugin-manager/client";
// The LocaleNamespaceMap merge that puts `dsh-tweaks` on the map (types
// the `t` seat) — the module's augmentation applies as soon as it is in the
// program, so the empty type import is deliberate.
import type {} from "./card-locale.js";
import {
  type CardField,
  type FieldSpec,
  type HostSoundList,
  FIELD_GROUPS,
  FIELD_SPECS,
  isSoundList,
  PX_FIELDS,
  soundSelectOptions,
  TEXT_FIELDS,
} from "./card-state.js";
import { OPEN_PATH, SOUNDS_PATH, SOUNDS_TEST_PATH, type TweakSettingsSection } from "../types.js";

/** What the dsh-tweaks card renders: the stock form shell + one control state per field. */
export interface DshTweaksCardState extends SettingsFormShell {
  turnEndAlert: SettingsFieldState;
  alertOnUserQuestion: SettingsFieldState;
  turnEndSoundChoice: SettingsFieldState;
  turnEndSummary: SettingsFieldState;
  alertOnFocusedSession: SettingsFieldState;
  imageAutoOpen: SettingsFieldState;
  imageMaxWidth: SettingsFieldState;
  imageMaxHeight: SettingsFieldState;
  imageShowEnvelope: SettingsFieldState;
  launcherEnabled: SettingsFieldState;
  launcherPath: SettingsFieldState;
}

/** The registration-side face the card's slot entry injects: the stock form actions + the snapshot seat. */
export interface DshTweaksCardFace extends SettingsFormActions {
  hooks: {
    /** Card snapshot bound by the renderer as `useDshTweaksCard`. */
    dshTweaksCard: SnapshotStore<DshTweaksCardState>;
  };
}

/** Props the renderer binds for the dsh-tweaks card (the stock card props pattern). */
export type DshTweaksCardProps =
  PropsRuntime<"plugins.bundle.config"> &
    PropsLocale<"dsh-tweaks"> &
    InjectFace<DshTweaksCardFace>;

/**
 * Bridges the `dsh-tweaks` scope onto the stock staged form — the same
 * `SettingsFormModel` the host's own settings pages run (staging, override
 * marking, the revision-fenced save, and the discard-on-unmount all live
 * there). This class only supplies the plugin's field specs and the
 * projection the card reads through its bound selector.
 */
export class CardController {
  private readonly form: SettingsFormModel<TweakSettingsSection>;
  private readonly store: SnapshotStore<DshTweaksCardState>;

  constructor(scope: ConfigForm<TweakSettingsSection>, specs: readonly FieldSpec[] = FIELD_SPECS) {
    this.form = new SettingsFormModel(scope, [...specs]);
    this.store = this.form.bind(() => this.projection());
  }

  /** The card's snapshot: the shared shell flags + one control state per field. */
  private projection(): DshTweaksCardState {
    return {
      ...this.form.shell(),
      turnEndAlert: this.form.field("turnEndAlert"),
      alertOnUserQuestion: this.form.field("alertOnUserQuestion"),
      turnEndSoundChoice: this.form.field("turnEndSoundChoice"),
      turnEndSummary: this.form.field("turnEndSummary"),
      alertOnFocusedSession: this.form.field("alertOnFocusedSession"),
      imageAutoOpen: this.form.field("imageAutoOpen"),
      imageMaxWidth: this.form.field("imageMaxWidth"),
      imageMaxHeight: this.form.field("imageMaxHeight"),
      imageShowEnvelope: this.form.field("imageShowEnvelope"),
      launcherEnabled: this.form.field("launcherEnabled"),
      launcherPath: this.form.field("launcherPath"),
    };
  }

  /** The face the card's slot registration injects. */
  inject(): DshTweaksCardFace {
    return {
      hooks: { dshTweaksCard: this.store },
      ...this.form.actions(),
    };
  }

  /** Release the form's scope subscription (the client entry disposes on unmount). */
  dispose(): void {
    this.form.dispose();
  }
}

/**
 * A staged boolean field: the stock row head (label, the overridden badge +
 * the reset it earns) with the stock `Switch` at the row's end — the row
 * markup the stock form has no primitive for, re-declared under `.dis_*`.
 */
function SwitchRow(props: {
  label: string;
  hint?: string;
  checked: boolean;
  overridden: boolean;
  disabled: boolean;
  overriddenLabel: string;
  resetLabel: string;
  onToggle: (value: boolean) => void;
  onReset: () => void;
}): ReactElement {
  return (
    <div className="dis_field">
      <div className="dis_head">
        <span className="dis_label">{props.label}</span>
        {props.overridden ? (
          <span className="dis_badges">
            <Tag tone="neutral">{props.overriddenLabel}</Tag>
            <button type="button" className="dis_reset" disabled={props.disabled} onClick={props.onReset}>
              {props.resetLabel}
            </button>
          </span>
        ) : null}
        <Switch checked={props.checked} label={props.label} disabled={props.disabled} onChange={props.onToggle} />
      </div>
      {props.hint !== undefined ? <p className="dis_hint">{props.hint}</p> : null}
    </div>
  );
}

/**
 * A staged select field: the stock row head (label, the overridden badge +
 * the reset it earns) with a native `<select>` at the row's end — the row
 * markup the stock form has no primitive for, re-declared under `.dis_*`.
 * The options ALWAYS contain the staged value (a disabled entry when the
 * list is absent), so the control never displays a value it does not hold.
 */
function SelectRow(props: {
  label: string;
  hint?: string;
  value: string;
  options: Array<{ value: string; label: string; disabled?: boolean }>;
  disabled: boolean;
  overridden: boolean;
  overriddenLabel: string;
  resetLabel: string;
  testLabel: string;
  testPending: boolean;
  onTest: () => void;
  onChange: (value: string) => void;
  onReset: () => void;
}): ReactElement {
  return (
    <div className="dis_field">
      <div className="dis_head">
        <span className="dis_label">{props.label}</span>
        {props.overridden ? (
          <span className="dis_badges">
            <Tag tone="neutral">{props.overriddenLabel}</Tag>
            <button type="button" className="dis_reset" disabled={props.disabled} onClick={props.onReset}>
              {props.resetLabel}
            </button>
          </span>
        ) : null}
        <button
          type="button"
          className="dis_iconBtn"
          disabled={props.disabled || props.testPending}
          aria-label={props.testLabel}
          title={props.testLabel}
          onClick={props.onTest}
        >
          {/* the stock volume icon (lucide volume-2), inline: no icon library in the bundle */}
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M11 5 6 9H2v6h4l5 4V5Z" />
            <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
            <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
          </svg>
        </button>
        <select
          className="dis_select"
          value={props.value}
          disabled={props.disabled}
          aria-label={props.label}
          onChange={(event) => props.onChange(event.currentTarget.value)}
        >
          {props.options.map((option) => (
            <option key={option.value === "" ? "default" : option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
      {props.hint !== undefined ? <p className="dis_hint">{props.hint}</p> : null}
    </div>
  );
}

/**
 * Render the dsh-tweaks card: the stock settings form over this plugin's
 * switch rows in two labeled sections — the same shape the host's Shell
 * settings page renders. The section grouping is data (FIELD_GROUPS); the
 * controller rides the inject face; the page draws the plugin's title and
 * one-liner, so the card is only the controls and their save.
 *
 * @param props - locale copy, the card snapshot (via the bound selector), and the form actions.
 * @returns the form, or the unavailable line while the namespace is not served.
 */
export function DshTweaksCard(props: DshTweaksCardProps): ReactElement {
  const { t } = props;
  const state = props.useDshTweaksCard((snapshot) => snapshot);
  const disabled = !state.writable;
  // The host's sound list, fetched once per page load. Sound availability
  // is a property of the HOST (the machine the alert plays on), not the
  // browser — the node half enumerates and serves it at SOUNDS_PATH. A
  // failed fetch degrades to <None> + the saved value; the alert itself
  // is unaffected either way.
  const [picker, setPicker] = useState<{ list: HostSoundList | undefined; settled: boolean }>({
    list: undefined,
    settled: false,
  });
  useEffect(() => {
    let cancelled = false;
    fetch(SOUNDS_PATH, { headers: { accept: "application/json" } })
      .then((res) => (res.ok ? (res.json() as Promise<unknown>) : undefined))
      .then((body) => {
        if (cancelled) return;
        setPicker({ list: isSoundList(body) ? body : undefined, settled: true });
      })
      .catch(() => {
        if (!cancelled) setPicker({ list: undefined, settled: true });
      });
    return () => {
      cancelled = true;
    };
  }, []);
  // The test button: play the STAGED choice on the host (the node half owns
  // the audio; the browser may be remote). The request is fire-and-forget
  // with a pending state — a failed playback just answers { played: false }.
  const [testPending, setTestPending] = useState(false);
  const testSound = (choice: string): void => {
    if (testPending) return;
    setTestPending(true);
    fetch(SOUNDS_TEST_PATH, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ choice }),
    })
      .catch(() => undefined)
      .finally(() => setTestPending(false));
  };
  /** The row's control kind: the re-declared rows (switch/select) versus the stock fields (px, text). */
  const rowKind = (field: CardField): "select" | "px" | "text" | "switch" => {
    if (field === "turnEndSoundChoice") return "select";
    if ((PX_FIELDS as readonly string[]).includes(field)) return "px";
    if ((TEXT_FIELDS as readonly string[]).includes(field)) return "text";
    return "switch";
  };
  const row = (field: CardField): ReactElement => {
    const fieldState = state[field];
    if (field === "turnEndSoundChoice") {
      const listMissing = picker.settled && picker.list === undefined;
      return (
        <SelectRow
          label={t(field)}
          hint={listMissing ? t("soundLoadFailed") : t(`${field}Hint`)}
          value={fieldState.text}
          options={soundSelectOptions({
            list: picker.list,
            settled: picker.settled,
            staged: fieldState.text,
            noneLabel: t("soundNone"),
            defaultLabel: (id) => (id === "" ? t("soundDefault") : `${t("soundDefault")} (${id})`),
          })}
          disabled={disabled}
          overridden={fieldState.overridden}
          overriddenLabel={t("overridden")}
          resetLabel={t("reset")}
          testLabel={t("soundTest")}
          testPending={testPending}
          onTest={() => testSound(fieldState.text)}
          onChange={(value) => props.edit(field, value)}
          onReset={() => props.resetField(field)}
        />
      );
    }
    if (rowKind(field) === "text") {
      const fieldId = `dsh-tweaks-${field}`;
      return (
        <SettingsValueField
          id={fieldId}
          label={t(field)}
          hint={t(`${field}Hint`)}
          overriddenLabel={t("overridden")}
          resetLabel={t("reset")}
          invalidLabel={t("invalidPath")}
          disabled={disabled}
          placeholder={OPEN_PATH}
          {...fieldState}
          onEdit={(text) => props.edit(field, text)}
          onReset={() => props.resetField(field)}
        />
      );
    }
    if (rowKind(field) === "px") {
      const fieldId = `dsh-tweaks-${field}`;
      return (
        <SettingsValueField
          id={fieldId}
          label={t(field)}
          overriddenLabel={t("overridden")}
          resetLabel={t("reset")}
          invalidLabel={t("invalidPx")}
          numeric
          disabled={disabled}
          placeholder={t("noCap")}
          {...fieldState}
          onEdit={(text) => props.edit(field, text)}
          onReset={() => props.resetField(field)}
        />
      );
    }
    return (
      <SwitchRow
        label={t(field)}
        hint={t(`${field}Hint`)}
        checked={fieldState.text === "true"}
        overridden={fieldState.overridden}
        disabled={disabled}
        overriddenLabel={t("overridden")}
        resetLabel={t("reset")}
        onToggle={(value) => props.edit(field, value ? "true" : "false")}
        onReset={() => props.resetField(field)}
      />
    );
  };
  return (
    <SettingsForm
      labels={{
        unavailable: t("unavailable"),
        readOnly: t("readOnly"),
        saveFailed: t("saveFailed"),
        save: t("save"),
        saving: t("saving"),
      }}
      state={state}
      onSave={props.save}
      onDiscard={props.discard}
    >
      {FIELD_GROUPS.map((group) => (
        <div className="dis_group" key={group.group}>
          <div className="dis_groupTitle">{t(`${group.group}Title`)}</div>
          {group.fields.map((field, index) => {
            const rendered = row(field);
            // The stock `.field+.field` hairline only spans stock field
            // siblings, and a re-declared row (switch/select) carries no
            // seam of its own — so a stock row (px cap or the launcher
            // path) that FOLLOWS a re-declared row rides the `.dis_sep`
            // wrapper (the same seam the image-settings card drew). A
            // stock row after another stock row is a plain stock sibling
            // and needs nothing.
            const isStockKind = (kind: "select" | "px" | "text" | "switch"): boolean => kind === "px" || kind === "text";
            const needsSeam =
              isStockKind(rowKind(field)) && index > 0 && !isStockKind(rowKind(group.fields[index - 1]!));
            return needsSeam ? (
              <div className="dis_sep" key={field}>
                {rendered}
              </div>
            ) : (
              cloneElement(rendered, { key: field })
            );
          })}
        </div>
      ))}
    </SettingsForm>
  );
}
