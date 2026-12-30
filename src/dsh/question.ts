/**
 * dsh-tweaks — the "the agent is asking" alert logic, pure and
 * dsh-import-free.
 *
 * A turn that pauses on `ask_user_question` never EMITS a `turn/end` — it
 * is suspended mid-turn until the user answers — so the turn-end alert
 * never fires for it. The signal that a question is open is the session
 * stream's own `tool/call` event (the tool pipeline logs
 * `{ turn, step, callId, name, arguments }` on every dispatch); the
 * question stays open until a `tool/result` for the same `callId` settles
 * it, by which point the user has already answered. This module decides
 * WHAT the question alert says so the node half (src/dsh/index.ts) only
 * wires it to the feed — the same split as turnend.ts. Every field is
 * validated before use: an invalid field degrades to `undefined` instead
 * of throwing, so a listener fault can never reach the agent loop that
 * emitted the event.
 */

import { bounded, isRecord } from "./turnend.js";

/** A validated `tool/call` payload for an open `ask_user_question`. */
export interface QuestionCallInfo {
  /** The tool call's id (the dedup key). */
  callId: string;
  /** The first question's text, bounded — when the arguments are readable. */
  question?: string;
}

/**
 * The first question text out of a logged `ask_user_question` argument
 * object (the host's own user-questions projection parses the same shape:
 * `arguments` is recorded as a JSON string, so both the string and the
 * already-parsed object are accepted).
 *
 * @param argumentsRaw - raw `event.data.arguments`.
 * @returns the first question's text (bounded), or undefined.
 */
export function firstQuestion(argumentsRaw: unknown): string | undefined {
  let parsed: unknown = argumentsRaw;
  if (typeof parsed === "string") {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return undefined;
    }
  }
  if (!isRecord(parsed)) return undefined;
  const list = parsed.questions;
  if (!Array.isArray(list)) return undefined;
  for (const entry of list) {
    if (isRecord(entry) && typeof entry.question === "string") {
      const text = bounded(entry.question, 200);
      if (text !== undefined) return text;
    }
  }
  return undefined;
}

/**
 * Validate the `data` field of a `tool/call` session event as an open
 * `ask_user_question` call.
 *
 * @param data - raw `event.data` (`{ turn, step, callId, name, arguments }`).
 * @returns the validated call, or undefined for any other tool call.
 */
export function readQuestionCall(data: unknown): QuestionCallInfo | undefined {
  if (!isRecord(data) || data.name !== "ask_user_question") return undefined;
  if (typeof data.callId !== "string" || data.callId.length === 0) return undefined;
  const question = firstQuestion(data.arguments);
  return question === undefined ? { callId: data.callId } : { callId: data.callId, question };
}

/**
 * Compose the toast for one open question.
 *
 * Layout (the turn-end reminder's shape):
 *   title: `Question · <session label>`
 *   body:  <the question text> or the fallback phrase
 *
 * @param label - the session label.
 * @param question - the first question's text, when readable.
 * @returns the toast title and body plus the sound tone — `done`, the
 *   user's sound choice: a question is a neutral wait, not a failure.
 */
export function composeQuestionReminder(input: { label: string; question?: string }): {
  title: string;
  body: string;
  tone: "done";
} {
  const title = bounded(`Question · ${input.label}`, 120) ?? "Question";
  const body = input.question ?? "The agent is waiting for your answer.";
  return { title, body: bounded(body, 400) ?? body, tone: "done" };
}
