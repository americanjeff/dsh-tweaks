import { describe, expect, it } from "vitest";
import { composeQuestionReminder, firstQuestion, readQuestionCall } from "../src/dsh/question.js";

const ARGS = { questions: [{ id: "q1", question: "Which option?" }, { id: "q2", question: "Second one" }] };

describe("readQuestionCall", () => {
  it("accepts an ask_user_question call (arguments recorded as a JSON string, the host's log shape)", () => {
    expect(readQuestionCall({ name: "ask_user_question", callId: "call_1", arguments: JSON.stringify(ARGS) })).toEqual({
      callId: "call_1",
      question: "Which option?",
    });
  });

  it("accepts already-parsed object arguments too", () => {
    expect(readQuestionCall({ name: "ask_user_question", callId: "call_2", arguments: ARGS })).toEqual({
      callId: "call_2",
      question: "Which option?",
    });
  });

  it("refuses any other tool call", () => {
    expect(readQuestionCall({ name: "bash", callId: "call_1", arguments: "{}" })).toBeUndefined();
    expect(readQuestionCall({ callId: "call_1" })).toBeUndefined();
    expect(readQuestionCall("junk")).toBeUndefined();
    expect(readQuestionCall(undefined)).toBeUndefined();
  });

  it("refuses a missing or empty callId", () => {
    expect(readQuestionCall({ name: "ask_user_question", callId: "", arguments: "{}" })).toBeUndefined();
    expect(readQuestionCall({ name: "ask_user_question", arguments: "{}" })).toBeUndefined();
  });

  it("degrades unreadable arguments to the call without a question", () => {
    expect(readQuestionCall({ name: "ask_user_question", callId: "call_3", arguments: "not json" })).toEqual({ callId: "call_3" });
    expect(readQuestionCall({ name: "ask_user_question", callId: "call_4", arguments: JSON.stringify({ questions: [] }) })).toEqual({
      callId: "call_4",
    });
    expect(readQuestionCall({ name: "ask_user_question", callId: "call_5" })).toEqual({ callId: "call_5" });
  });

  it("bounds the question text (whitespace collapsed, 200 chars)", () => {
    const long = { questions: [{ id: "q1", question: "x".repeat(300) }] };
    const call = readQuestionCall({ name: "ask_user_question", callId: "c", arguments: long });
    expect(call?.question?.length).toBe(200);
    const spaced = { questions: [{ id: "q1", question: "  a\n\n b " }] };
    expect(readQuestionCall({ name: "ask_user_question", callId: "c", arguments: JSON.stringify(spaced) })?.question).toBe("a b");
  });
});

describe("firstQuestion", () => {
  it("skips entries without a readable question text", () => {
    const args = { questions: [{ id: "q1" }, { id: "q2", question: "   " }, { id: "q3", question: "real" }] };
    expect(firstQuestion(args)).toBe("real");
    expect(firstQuestion({ questions: "no" })).toBeUndefined();
    expect(firstQuestion(null)).toBeUndefined();
    expect(firstQuestion(42)).toBeUndefined();
  });
});

describe("composeQuestionReminder", () => {
  it("composes the toast with the question text", () => {
    expect(composeQuestionReminder({ label: "dsh-tweaks", question: "Which option?" })).toEqual({
      title: "Question · dsh-tweaks",
      body: "Which option?",
      tone: "done",
    });
  });

  it("falls back to the waiting phrase without readable arguments", () => {
    expect(composeQuestionReminder({ label: "dsh-tweaks" })).toEqual({
      title: "Question · dsh-tweaks",
      body: "The agent is waiting for your answer.",
      tone: "done",
    });
  });

  it("bounds the title", () => {
    const reminder = composeQuestionReminder({ label: "x".repeat(300) });
    expect(reminder.title.length).toBeLessThanOrEqual(120);
  });
});
