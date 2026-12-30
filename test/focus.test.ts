import { describe, expect, it } from "vitest";
import {
  FOCUS_BODY_MAX,
  FOCUS_ID_MAX,
  FOCUS_STALE_MS,
  focusPayload,
  isSessionFocused,
  parseFocusUpdate,
  type FocusState,
} from "../src/dsh/focus.js";

describe("focusPayload (the client composer)", () => {
  it("carries the selected session and the focused flag", () => {
    expect(focusPayload("session-1", true)).toEqual({ selected: "session-1", focused: true });
    expect(focusPayload(null, false)).toEqual({ selected: null, focused: false });
  });
});

describe("parseFocusUpdate (the wire gate)", () => {
  it("accepts a well-shaped update", () => {
    expect(parseFocusUpdate({ selected: "session-1", focused: true })).toEqual({ selected: "session-1", focused: true });
    expect(parseFocusUpdate({ selected: null, focused: false })).toEqual({ selected: null, focused: false });
  });

  it("refuses non-objects", () => {
    expect(parseFocusUpdate(undefined)).toBeUndefined();
    expect(parseFocusUpdate(null)).toBeUndefined();
    expect(parseFocusUpdate("ok")).toBeUndefined();
    expect(parseFocusUpdate(42)).toBeUndefined();
    expect(parseFocusUpdate(true)).toBeUndefined();
    expect(parseFocusUpdate([{ selected: "s", focused: true }])).toBeUndefined();
  });

  it("refuses a malformed selected", () => {
    expect(parseFocusUpdate({ selected: 42, focused: true })).toBeUndefined();
    expect(parseFocusUpdate({ selected: "", focused: true })).toBeUndefined();
    expect(parseFocusUpdate({ selected: "s".repeat(FOCUS_ID_MAX + 1), focused: true })).toBeUndefined();
    expect(parseFocusUpdate({ focused: true })).toBeUndefined();
  });

  it("refuses a malformed focused", () => {
    expect(parseFocusUpdate({ selected: "s", focused: "yes" })).toBeUndefined();
    expect(parseFocusUpdate({ selected: "s" })).toBeUndefined();
  });

  it("accepts the id bound", () => {
    expect(parseFocusUpdate({ selected: "s".repeat(FOCUS_ID_MAX), focused: true })).toEqual({
      selected: "s".repeat(FOCUS_ID_MAX),
      focused: true,
    });
  });
});

describe("isSessionFocused (the suppression decision)", () => {
  const session = "session-1";
  const at = 1_000_000;
  const state = (over: Partial<FocusState>): FocusState => ({
    selected: session,
    focused: true,
    at,
    ...over,
  });

  it("suppresses while the session is selected, focused, and fresh", () => {
    expect(isSessionFocused(state({}), session, at + 1)).toBe(true);
    expect(isSessionFocused(state({}), session, at + FOCUS_STALE_MS)).toBe(true);
  });

  it("fails open when there is no state at all", () => {
    expect(isSessionFocused(undefined, session, at)).toBe(false);
  });

  it("fails open on a stale state (the heartbeat lapsed)", () => {
    expect(isSessionFocused(state({}), session, at + FOCUS_STALE_MS + 1)).toBe(false);
  });

  it("does not suppress a DIFFERENT session", () => {
    expect(isSessionFocused(state({}), "other-session", at + 1)).toBe(false);
  });

  it("does not suppress when the page lost focus or the selection went away", () => {
    expect(isSessionFocused(state({ focused: false }), session, at + 1)).toBe(false);
    expect(isSessionFocused(state({ selected: null }), session, at + 1)).toBe(false);
  });

  it("fails open when the caller has no session id", () => {
    expect(isSessionFocused(state({}), undefined, at + 1)).toBe(false);
  });
});

describe("the body bound", () => {
  it("keeps the accepted body well below a page of memory", () => {
    expect(FOCUS_BODY_MAX).toBe(4096);
  });
});
