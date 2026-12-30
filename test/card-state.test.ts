import { describe, expect, it } from "vitest";
import {
  CARD_FIELDS,
  FIELD_GROUPS,
  FIELD_NAMES,
  FIELD_SPECS,
  boolSpec,
  isSoundList,
  pxSpec,
  pathSpec,
  soundSelectOptions,
  soundSpec,
} from "../src/dsh/card-state.js";
import { DEFAULT_IMAGE_SETTINGS, OPEN_PATH, SOUND_NONE } from "../src/types.js";

describe("card field specs", () => {
  it("lists every field exactly once, in card order", () => {
    expect([...CARD_FIELDS].sort()).toEqual([...FIELD_NAMES].sort());
    expect(new Set(CARD_FIELDS).size).toBe(CARD_FIELDS.length);
  });

  it("groups the rows: Notifications (the alert cluster), Images, then Launcher", () => {
    expect(FIELD_GROUPS.map((g) => g.group)).toEqual(["notifications", "images", "launcher"]);
    expect(FIELD_GROUPS[0]?.fields).toEqual([
      "turnEndAlert",
      "alertOnUserQuestion",
      "turnEndSoundChoice",
      "turnEndSummary",
      "alertOnFocusedSession",
    ]);
    expect(FIELD_GROUPS[1]?.fields).toEqual(["imageAutoOpen", "imageMaxWidth", "imageMaxHeight", "imageShowEnvelope"]);
    expect(FIELD_GROUPS[2]?.fields).toEqual(["launcherEnabled", "launcherPath"]);
  });

  it("the spec order is the flattened group order", () => {
    expect(FIELD_SPECS.map((s) => s.field)).toEqual([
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
    ]);
  });

  it("the boolean spec formats and parses the switch strings", () => {
    const spec = boolSpec("turnEndAlert");
    expect(spec.format(true)).toBe("true");
    expect(spec.format(false)).toBe("false");
    expect(spec.format(undefined)).toBe("false");
    expect(spec.parse("true")).toEqual({ kind: "set", value: true });
    expect(spec.parse("false")).toEqual({ kind: "set", value: false });
    expect(spec.parse("yes")).toBeUndefined();
    expect(spec.parse("")).toBeUndefined();
  });

  it("the sound spec passes the stored string through and gates the ids", () => {
    const spec = soundSpec("turnEndSoundChoice");
    expect(spec.format("bell")).toBe("bell");
    expect(spec.format("")).toBe("");
    expect(spec.format(undefined)).toBe("");
    expect(spec.format(42)).toBe("");
    expect(spec.parse("")).toEqual({ kind: "set", value: "" });
    expect(spec.parse(SOUND_NONE)).toEqual({ kind: "set", value: SOUND_NONE });
    expect(spec.parse("bell")).toEqual({ kind: "set", value: "bell" });
    expect(spec.parse("my-sound.v2")).toEqual({ kind: "set", value: "my-sound.v2" });
    expect(spec.parse("has space")).toBeUndefined();
    expect(spec.parse("a/b")).toBeUndefined();
    expect(spec.parse("x".repeat(65))).toBeUndefined();
  });

  it("the px spec renders an absent key as its effective default and null as the no-cap draft", () => {
    const width = pxSpec("imageMaxWidth");
    const height = pxSpec("imageMaxHeight");
    // absent → the effective default (width: no cap → empty; height: 600)
    expect(width.format(undefined)).toBe("");
    expect(height.format(undefined)).toBe(String(DEFAULT_IMAGE_SETTINGS.maxHeight));
    // explicit null → the empty no-cap draft
    expect(width.format(null)).toBe("");
    expect(height.format(null)).toBe("");
    // a stored number renders as-is
    expect(width.format(800)).toBe("800");
    // unrelated junk → empty (nothing to stage)
    expect(width.format("junk")).toBe("");
  });

  it("the px spec parses the empty draft as an explicit no-cap and whole px numbers", () => {
    const height = pxSpec("imageMaxHeight");
    expect(height.parse("")).toEqual({ kind: "set", value: null });
    expect(height.parse("  ")).toEqual({ kind: "set", value: null });
    expect(height.parse("600")).toEqual({ kind: "set", value: 600 });
    expect(height.parse("0")).toBeUndefined();
    expect(height.parse("-5")).toBeUndefined();
    expect(height.parse("1.5")).toBeUndefined();
    expect(height.parse("12px")).toBeUndefined();
    expect(height.parse("abc")).toBeUndefined();
  });

  it("the path spec renders the stored path and gates it to the route contract", () => {
    const spec = pathSpec("launcherPath");
    expect(spec.format("/dsh-open")).toBe("/dsh-open");
    expect(spec.format("/open/dsh")).toBe("/open/dsh");
    // An absent (or empty) key renders the default path — the drift guard.
    expect(spec.format(undefined)).toBe(OPEN_PATH);
    expect(spec.format("")).toBe(OPEN_PATH);
    expect(spec.format(42)).toBe(OPEN_PATH);
    expect(spec.parse("/open")).toEqual({ kind: "set", value: "/open" });
    expect(spec.parse("  /open  ")).toEqual({ kind: "set", value: "/open" });
    expect(spec.parse("")).toBeUndefined();
    expect(spec.parse("/")).toBeUndefined();
    expect(spec.parse("/open/")).toBeUndefined();
    expect(spec.parse("relative")).toBeUndefined();
    expect(spec.parse("/x?token=1")).toBeUndefined();
    expect(spec.parse("/x y")).toBeUndefined();
  });
});

describe("the sound picker's list shape", () => {
  it("accepts the route body and refuses anything else", () => {
    expect(isSoundList({ platform: "linux", sounds: ["a", "b"], default: "a" })).toBe(true);
    expect(isSoundList({ platform: "linux", sounds: [], default: "" })).toBe(true);
    expect(isSoundList({ platform: "linux", sounds: ["a"], default: 1 })).toBe(false);
    expect(isSoundList({ platform: "linux", sounds: "a", default: "a" })).toBe(false);
    expect(isSoundList({ sounds: ["a"], default: "a" })).toBe(false);
    expect(isSoundList(null)).toBe(false);
    expect(isSoundList("str")).toBe(false);
  });
});

describe("the sound picker's options", () => {
  const labels = {
    noneLabel: "None",
    defaultLabel: (id: string) => (id === "" ? "System default" : `System default (${id})`),
  };
  const list = { platform: "linux", sounds: ["bell", "complete", "frog"], default: "complete" };

  it("orders None, the default, then the rest (the default id is not repeated)", () => {
    const options = soundSelectOptions({ list, settled: true, staged: "", ...labels });
    expect(options.map((o) => o.value)).toEqual(["none", "", "bell", "frog"]);
    expect(options.map((o) => o.label)).toEqual(["None", "System default (complete)", "bell", "frog"]);
    expect(options.every((o) => o.disabled === undefined)).toBe(true);
  });

  it("keeps a staged value that the list does not contain", () => {
    const options = soundSelectOptions({ list, settled: true, staged: "custom-tone", ...labels });
    expect(options.map((o) => o.value)).toContain("custom-tone");
    const extra = options.find((o) => o.value === "custom-tone");
    expect(extra?.disabled).toBe(false);
  });

  it("while loading shows only the staged value, disabled", () => {
    const options = soundSelectOptions({ list: undefined, settled: false, staged: "bell", ...labels });
    expect(options).toEqual([{ value: "bell", label: "bell", disabled: true }]);
    const optionsDefault = soundSelectOptions({ list: undefined, settled: false, staged: "", ...labels });
    expect(optionsDefault).toEqual([{ value: "", label: "System default", disabled: true }]);
  });

  it("when the fetch failed, keeps the saved value visible and disabled", () => {
    const options = soundSelectOptions({ list: undefined, settled: true, staged: "bell", ...labels });
    expect(options).toEqual([
      { value: "none", label: "None" },
      { value: "bell", label: "bell", disabled: true },
    ]);
    const optionsDefault = soundSelectOptions({ list: undefined, settled: true, staged: "", ...labels });
    expect(optionsDefault).toEqual([
      { value: "none", label: "None" },
      { value: "", label: "System default", disabled: true },
    ]);
  });
});
