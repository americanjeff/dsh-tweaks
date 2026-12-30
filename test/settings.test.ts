import { describe, expect, it } from "vitest";
import { TweakSettingsSchema } from "../src/dsh/settings.js";
import { DEFAULT_TWEAK_SETTINGS } from "../src/types.js";

/**
 * Unwrap a resolved value: `.volatile()` fields come back from the schema
 * as cosmokit live refs ({ get, [write] }) — the 0.1.7 hot-path shape the
 * loader hands to `apply`. The write gate itself (refusal below) is
 * unaffected: invalid values still throw where they are written.
 */
const plain = (value: unknown): unknown =>
  value !== null && typeof value === "object" && typeof (value as { get?: unknown }).get === "function"
    ? (value as { get: () => unknown }).get()
    : value;

describe("TweakSettingsSchema (the write gate)", () => {
  it("resolves an absent section to the defaults (alert on)", () => {
    const section = TweakSettingsSchema();
    expect(plain(section.turnEndAlert)).toBe(true);
    expect(plain(section.alertOnUserQuestion)).toBe(true);
    expect(plain(section.turnEndSoundChoice)).toBe("");
    expect(plain(section.turnEndSummary)).toBe(true);
    expect(plain(section.turnEndReasons)).toEqual(["completed", "error", "blocked", "max-tokens"]);
    expect(plain(section.turnEndDebounceMs)).toBe(800);
    expect(plain(section.turnEndMinDurationMs)).toBe(0);
    expect(plain(section.turnEndSummaryLength)).toBe(80);
    expect(plain(section.alertOnFocusedSession)).toBe(false);
    expect(plain(section.imageAutoOpen)).toBe(true);
    // the px fields carry no schema default: absent stays absent
    expect(plain(section.imageMaxWidth)).toBeUndefined();
    expect(plain(section.imageMaxHeight)).toBeUndefined();
    expect(plain(section.imageShowEnvelope)).toBe(true);
    expect(plain(section.launcherEnabled)).toBe(true);
    expect(plain(section.launcherPath)).toBe("/dsh-open");
  });

  it("resolves the focused-session override", () => {
    const section = TweakSettingsSchema({ alertOnFocusedSession: true });
    expect(plain(section.alertOnFocusedSession)).toBe(true);
  });

  it("resolves the question-alert switch", () => {
    expect(plain(TweakSettingsSchema().alertOnUserQuestion)).toBe(true);
    expect(plain(TweakSettingsSchema({ alertOnUserQuestion: false }).alertOnUserQuestion)).toBe(false);
  });

  it("resolves a user layer over the defaults", () => {
    const section = TweakSettingsSchema({ turnEndAlert: false, turnEndReasons: ["error"] });
    expect(plain(section.turnEndAlert)).toBe(false);
    expect(plain(section.turnEndReasons)).toEqual(["error"]);
  });

  it("resolves the sound choice (default, none, and an enumerated id)", () => {
    expect(plain(TweakSettingsSchema().turnEndSoundChoice)).toBe("");
    expect(plain(TweakSettingsSchema({ turnEndSoundChoice: "none" }).turnEndSoundChoice)).toBe("none");
    expect(plain(TweakSettingsSchema({ turnEndSoundChoice: "bell" }).turnEndSoundChoice)).toBe("bell");
  });

  it("refuses wrong-typed fields where they are written", () => {
    expect(() => TweakSettingsSchema({ turnEndAlert: "yes" })).toThrow();
    expect(() => TweakSettingsSchema({ turnEndSoundChoice: 42 })).toThrow();
    expect(() => TweakSettingsSchema({ turnEndReasons: ["nope"] })).toThrow();
    expect(() => TweakSettingsSchema({ turnEndReasons: "completed" })).toThrow();
    expect(() => TweakSettingsSchema({ turnEndDebounceMs: -1 })).toThrow();
    expect(() => TweakSettingsSchema({ turnEndDebounceMs: 1.5 })).toThrow();
    expect(() => TweakSettingsSchema({ turnEndDebounceMs: 61_000 })).toThrow();
    expect(() => TweakSettingsSchema({ turnEndMinDurationMs: -5 })).toThrow();
    expect(() => TweakSettingsSchema({ turnEndSummaryLength: 0 })).toThrow();
    expect(() => TweakSettingsSchema({ turnEndSummaryLength: 401 })).toThrow();
    expect(() => TweakSettingsSchema({ alertOnFocusedSession: "yes" })).toThrow();
    expect(() => TweakSettingsSchema({ alertOnUserQuestion: "yes" })).toThrow();
  });

  it("accepts every known turn-end kind and the bounds", () => {
    const section = TweakSettingsSchema({
      turnEndReasons: ["completed", "aborted", "blocked", "error", "interrupted", "max-tokens", "forked"],
      turnEndDebounceMs: 60_000,
      turnEndSummaryLength: 1,
      turnEndMinDurationMs: 0,
    });
    expect(plain(section.turnEndReasons)).toHaveLength(7);
    expect(plain(section.turnEndDebounceMs)).toBe(60_000);
    expect(plain(section.turnEndSummaryLength)).toBe(1);
  });

  it("resolves the image-display fields", () => {
    const section = TweakSettingsSchema({
      imageAutoOpen: false,
      imageMaxWidth: 800,
      imageMaxHeight: null,
      imageShowEnvelope: false,
    });
    expect(plain(section.imageAutoOpen)).toBe(false);
    expect(plain(section.imageMaxWidth)).toBe(800);
    expect(plain(section.imageMaxHeight)).toBeNull();
    expect(plain(section.imageShowEnvelope)).toBe(false);
  });

  it("resolves the launcher fields", () => {
    expect(plain(TweakSettingsSchema({ launcherEnabled: false }).launcherEnabled)).toBe(false);
    expect(plain(TweakSettingsSchema({ launcherPath: "/open" }).launcherPath)).toBe("/open");
  });

  it("refuses launcher paths outside the route contract", () => {
    expect(() => TweakSettingsSchema({ launcherEnabled: "yes" })).toThrow();
    expect(() => TweakSettingsSchema({ launcherPath: "" })).toThrow();
    expect(() => TweakSettingsSchema({ launcherPath: "relative" })).toThrow();
    expect(() => TweakSettingsSchema({ launcherPath: "/open/" })).toThrow();
    expect(() => TweakSettingsSchema({ launcherPath: "/x?token=1" })).toThrow();
    expect(() => TweakSettingsSchema({ launcherPath: 42 })).toThrow();
    expect(() => TweakSettingsSchema({ launcherPath: "/ok/path" })).not.toThrow();
  });

  it("keeps the px fields layering-correct: absent stays absent, explicit values stand", () => {
    // The px fields carry NO schema default (a default on the nullable union
    // would swallow an explicit no-cap `null`), so an ABSENT key resolves to
    // undefined — the lenient read (imageSectionOf) fills the effective
    // defaults client-side; the booleans carry their schema defaults.
    const section = TweakSettingsSchema({ imageAutoOpen: true });
    expect(plain(section.imageMaxWidth)).toBeUndefined();
    expect(plain(section.imageMaxHeight)).toBeUndefined();
    const overridden = TweakSettingsSchema({ imageMaxWidth: 800, imageMaxHeight: null });
    expect(plain(overridden.imageMaxWidth)).toBe(800);
    expect(plain(overridden.imageMaxHeight)).toBeNull();
  });

  it("refuses wrong-typed image fields where they are written", () => {
    expect(() => TweakSettingsSchema({ imageAutoOpen: "yes" })).toThrow();
    expect(() => TweakSettingsSchema({ imageShowEnvelope: "no" })).toThrow();
    expect(() => TweakSettingsSchema({ imageMaxWidth: 0 })).toThrow();
    expect(() => TweakSettingsSchema({ imageMaxWidth: -5 })).toThrow();
    expect(() => TweakSettingsSchema({ imageMaxWidth: 1.5 })).toThrow();
    expect(() => TweakSettingsSchema({ imageMaxWidth: "600" })).toThrow();
    expect(() => TweakSettingsSchema({ imageMaxHeight: 0 })).toThrow();
    expect(() => TweakSettingsSchema({ imageMaxHeight: 1.5 })).toThrow();
  });
});
