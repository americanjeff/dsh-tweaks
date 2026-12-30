import { describe, expect, it } from "vitest";
import {
  bounded,
  composeReminder,
  firstChars,
  formatDuration,
  isSubagentHeader,
  lastAssistantText,
  readReason,
  readTurn,
  sessionLabel,
  turnStartMs,
} from "../src/dsh/turnend.js";

const NOW = 1_800_000_000_000;

/** A small finished-session history: two turns, the second ending in an error. */
const HISTORY = [
  { type: "turn/start", seq: 1, time: NOW - 30_000, data: { turn: 1 } },
  {
    type: "assistant/message",
    seq: 2,
    time: NOW - 20_000,
    data: { turn: 1, step: 1, message: { role: "assistant", content: [{ type: "text", text: "first turn text" }] } },
  },
  { type: "turn/end", seq: 3, time: NOW - 19_000, data: { turn: 1, reason: { kind: "completed" } } },
  { type: "turn/start", seq: 4, time: NOW - 18_000, data: { turn: 2 } },
  {
    type: "assistant/message",
    seq: 5,
    time: NOW - 9_000,
    data: {
      turn: 2,
      step: 1,
      message: { role: "assistant", content: [{ type: "tool-call", id: "c", name: "read", arguments: "{}" }] },
    },
  },
  {
    type: "assistant/message",
    seq: 6,
    time: NOW - 8_000,
    data: {
      turn: 2,
      step: 2,
      message: {
        role: "assistant",
        content: [{ type: "text", text: "  第二段  最终的 assistant 文本，包含换行\n与多余空白。 " }],
      },
    },
  },
  {
    type: "turn/end",
    seq: 7,
    time: NOW - 7_000,
    data: { turn: 2, reason: { kind: "error", error: { message: "429 rate limited", code: "RATE_LIMITED" } } },
  },
];

describe("readReason", () => {
  it("accepts every known kind in the live payload shape", () => {
    for (const kind of ["completed", "aborted", "blocked", "error", "interrupted", "max-tokens", "forked"]) {
      expect(readReason({ kind })).toEqual({ kind });
    }
  });

  it("carries the structured error message on the failure arm", () => {
    expect(readReason({ kind: "error", error: { message: "429 rate limited", code: "RATE_LIMITED" } })).toEqual({
      kind: "error",
      detail: "429 rate limited",
    });
  });

  it("accepts the legacy bare-string form and rejects the unknown", () => {
    expect(readReason("max-tokens")).toEqual({ kind: "max-tokens" });
    expect(readReason({ kind: "exploded" })).toBeUndefined();
    expect(readReason({ kind: 42 })).toBeUndefined();
    expect(readReason(undefined)).toBeUndefined();
  });
});

describe("readTurn", () => {
  it("accepts non-negative integers only", () => {
    expect(readTurn(3)).toBe(3);
    expect(readTurn(0)).toBe(0);
    expect(readTurn(-1)).toBeUndefined();
    expect(readTurn(1.5)).toBeUndefined();
    expect(readTurn("3")).toBeUndefined();
  });
});

describe("bounded / firstChars", () => {
  it("trims, collapses whitespace, and caps with an ellipsis", () => {
    expect(bounded("  hi  ", 120)).toBe("hi");
    expect(bounded("a\nb\tc", 120)).toBe("a b c");
    expect(bounded("   ", 120)).toBeUndefined();
    expect(bounded(7, 120)).toBeUndefined();
    const capped = bounded("x".repeat(500), 400);
    expect(capped).toBe("x".repeat(399) + "…");
  });

  it("firstChars keeps the head of a body within the budget", () => {
    expect(firstChars("  a b c  ", 10)).toBe("a b c");
    expect(firstChars("abcdefghij", 4)).toBe("abcd…");
    expect(firstChars("   ", 80)).toBeUndefined();
  });
});

describe("sessionLabel", () => {
  it("prefers the workspace directory name", () => {
    expect(sessionLabel("/home/me/proj/")).toBe("proj");
    expect(sessionLabel("C:\\work\\repo")).toBe("repo");
    expect(sessionLabel("  ")).toBe("dsh");
  });

  it("falls back to the session id prefix", () => {
    expect(sessionLabel(undefined, "session-2fa196f0-daa7")).toBe("2fa196f0");
    expect(sessionLabel(undefined, undefined)).toBe("dsh");
  });
});

describe("formatDuration", () => {
  it("formats seconds, minutes, and hours", () => {
    expect(formatDuration(3_200)).toBe("3.2s");
    expect(formatDuration(72_000)).toBe("1m 12s");
    expect(formatDuration(4_800_000)).toBe("1h 20m");
    expect(formatDuration(undefined)).toBe("");
    expect(formatDuration(-5)).toBe("");
    expect(formatDuration(Number.NaN)).toBe("");
  });
});

describe("isSubagentHeader", () => {
  it("flags delegated, forked, and origin-marked sessions", () => {
    expect(isSubagentHeader({ origin: "subagent" })).toBe(true);
    expect(isSubagentHeader({ delegationDepth: 2 })).toBe(true);
    expect(isSubagentHeader({ parentSession: "session-abc" })).toBe(true);
    expect(isSubagentHeader({ delegationDepth: 0, cwd: "/x" })).toBe(false);
    expect(isSubagentHeader(undefined)).toBe(false);
    expect(isSubagentHeader("nope")).toBe(false);
  });
});

describe("turnStartMs", () => {
  it("finds the newest matching turn/start in the tail", () => {
    expect(turnStartMs(HISTORY, 1)).toBe(NOW - 30_000);
    expect(turnStartMs(HISTORY, 2)).toBe(NOW - 18_000);
    expect(turnStartMs(HISTORY, 3)).toBeUndefined();
  });

  it("tolerates junk entries", () => {
    expect(turnStartMs([undefined, "x", { type: "turn/start" }, null, ...HISTORY], 1)).toBe(NOW - 30_000);
  });
});

describe("lastAssistantText", () => {
  it("returns the last non-empty assistant text of the turn", () => {
    expect(lastAssistantText(HISTORY, 1)).toBe("first turn text");
    expect(lastAssistantText(HISTORY, 2)).toBe("第二段 最终的 assistant 文本，包含换行 与多余空白。");
    expect(lastAssistantText(HISTORY, 3)).toBe("");
  });

  it("skips non-assistant messages and junk", () => {
    const events = [
      { type: "assistant/message", data: { turn: 1, message: { role: "user", content: [{ type: "text", text: "no" }] } } },
      ...HISTORY,
    ];
    expect(lastAssistantText(events, 1)).toBe("first turn text");
  });
});

describe("composeReminder", () => {
  it("composes the success toast with duration and summary", () => {
    const reminder = composeReminder({
      reason: { kind: "completed" },
      label: "dsh-tweaks",
      durationMs: 12_400,
      assistantText: "Done — the build is green and the tests pass.",
      includeSummary: true,
      summaryLength: 80,
    });
    expect(reminder.title).toBe("Turn complete · dsh-tweaks");
    expect(reminder.body).toBe("Finished · 12.4s · Done — the build is green and the tests pass.");
    expect(reminder.tone).toBe("done");
  });

  it("composes the failure toast with the error detail and alert tone", () => {
    const reminder = composeReminder({
      reason: { kind: "error", detail: "429 rate limited" },
      label: "proj",
      durationMs: 3_000,
      assistantText: "",
      includeSummary: true,
      summaryLength: 80,
    });
    expect(reminder.title).toBe("Turn failed · proj");
    expect(reminder.body).toBe("Failed · 429 rate limited · 3.0s");
    expect(reminder.tone).toBe("alert");
  });

  it("omits the summary when switched off or empty, and truncates it to budget", () => {
    const long = "x".repeat(200);
    const off = composeReminder({
      reason: { kind: "completed" },
      label: "p",
      assistantText: long,
      includeSummary: false,
      summaryLength: 80,
    });
    expect(off.body).toBe("Finished");

    const on = composeReminder({
      reason: { kind: "completed" },
      label: "p",
      assistantText: long,
      includeSummary: true,
      summaryLength: 10,
    });
    expect(on.body).toBe(`Finished · ${"x".repeat(10)}…`);
  });

  it("has wording for every known kind", () => {
    for (const kind of ["completed", "aborted", "blocked", "error", "interrupted", "max-tokens", "forked"]) {
      const reminder = composeReminder({ reason: { kind }, label: "p", assistantText: "", includeSummary: true, summaryLength: 80 });
      expect(reminder.title).toBeTruthy();
      expect(reminder.body).toBeTruthy();
      expect(["done", "alert"]).toContain(reminder.tone);
    }
  });
});
