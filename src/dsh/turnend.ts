/**
 * dsh-tweaks — the turn-end alert logic, pure and dsh-import-free.
 *
 * Everything that decides WHAT an alert says lives here so the node half
 * (src/dsh/index.ts) only wires it to the `session/event` feed and the
 * desktop backend (src/dsh/notify.ts). The inputs are the shapes the host
 * dispatches — the `turn/end` session event (`{ type, seq, time, data:
 * { turn, reason } }`) and the session's event history — and every field
 * is validated before use: an invalid field degrades to `undefined`
 * instead of throwing, so a listener fault can never reach the agent
 * loop that emitted the event.
 *
 * The event envelope and the `turn/end` / `turn/start` data shapes are the
 * `SessionEvent` contract of `@deepseek-ai/dsh-session`; they are typed
 * here as `unknown` on purpose so this module (and its tests) stay free of
 * the host package.
 */

import { TURN_END_KINDS, type TurnEndKind } from "../types.js";

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Trim a string and bound its length (whitespace collapsed to single
 * spaces, so a model-emitted newline cannot split a toast line).
 *
 * @param value - candidate string.
 * @param limit - maximum retained characters.
 * @returns the bounded value, or undefined when empty.
 */
export function bounded(value: unknown, limit: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.replace(/\s+/g, " ").trim();
  if (text.length === 0) return undefined;
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

/** A validated `turn/end` reason: the known kind plus an optional detail line. */
export interface TurnEndReasonInfo {
  kind: TurnEndKind;
  detail?: string;
}

/**
 * Validate the `reason` field of a `turn/end` payload.
 *
 * The live contract is the `TurnEndReason` sum type of
 * `@deepseek-ai/dsh-session` (`{ kind }`, with `error: { message, … }`
 * on the failure arm); a bare kind string is accepted as well, so an
 * older or adapted payload still resolves.
 *
 * @param reason - raw `event.data.reason`.
 * @returns the validated reason, or undefined for an unknown kind.
 */
export function readReason(reason: unknown): TurnEndReasonInfo | undefined {
  let kind: string | undefined;
  if (typeof reason === "string") kind = reason;
  else if (isRecord(reason) && typeof reason.kind === "string") kind = reason.kind;
  if (kind === undefined || !(TURN_END_KINDS as readonly string[]).includes(kind)) return undefined;
  let detail: string | undefined;
  if (isRecord(reason) && isRecord(reason.error) && typeof reason.error.message === "string") {
    detail = bounded(reason.error.message, 160);
  }
  return detail === undefined ? { kind: kind as TurnEndKind } : { kind: kind as TurnEndKind, detail };
}

/**
 * Validate the turn ordinal from a `turn/end` payload.
 *
 * @param turn - raw `event.data.turn`.
 * @returns a non-negative integer, when valid.
 */
export function readTurn(turn: unknown): number | undefined {
  if (typeof turn !== "number") return undefined;
  return Number.isInteger(turn) && turn >= 0 ? turn : undefined;
}

/**
 * Whether a session header marks a subagent (delegated) session.
 *
 * The `SessionHeader` of `@deepseek-ai/dsh-session` carries `origin:
 * "subagent"` for subagent children, a `delegationDepth` > 0 for any
 * delegated session, and a `parentSession` id for fork lineage. Subagent
 * turns end constantly while their parent turn is still running, so an
 * alert per child would turn one long turn into a chime storm.
 *
 * @param header - the session's `header` (or anything, defensively).
 * @returns true when the session is a subagent/delegated/forked child.
 */
export function isSubagentHeader(header: unknown): boolean {
  if (!isRecord(header)) return false;
  if (header.origin === "subagent") return true;
  if (typeof header.delegationDepth === "number" && header.delegationDepth > 0) return true;
  if (typeof header.parentSession === "string" && header.parentSession.length > 0) return true;
  return false;
}

/**
 * Derive a short, human-readable session label.
 *
 * Prefers the workspace directory name (`/home/me/proj/` → `proj`) and
 * falls back to the first 8 characters of the session id.
 *
 * @param cwd - the session header's working directory.
 * @param sessionId - the session id, for the fallback.
 * @returns a non-empty label.
 */
export function sessionLabel(cwd?: unknown, sessionId?: unknown): string {
  if (typeof cwd === "string" && cwd.trim().length > 0) {
    const normalized = cwd.trim().replace(/[\\/]+$/, "");
    const parts = normalized.split(/[\\/]/).filter(Boolean);
    const base = parts[parts.length - 1];
    if (base !== undefined && base.length > 0) return bounded(base, 60) ?? base;
  }
  if (typeof sessionId === "string" && sessionId.length > 0) {
    return sessionId.replace(/^session-/, "").slice(0, 8);
  }
  return "dsh";
}

/**
 * Human-readable duration.
 *
 * @param ms - elapsed milliseconds.
 * @returns e.g. `3.2s`, `1m 12s`, `1h 4m` — empty when unknown.
 */
export function formatDuration(ms?: number): string {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms < 0) return "";
  const total = Math.round(ms / 100) / 10;
  if (total < 60) return `${total.toFixed(1)}s`;
  const seconds = Math.round(total);
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
}

/**
 * The newest `turn/start` time for one turn in the session history, so a
 * finishing turn's wall-clock duration can be reported.
 *
 * @param events - the session's event history, ascending (a bounded tail).
 * @param turn - the finishing turn ordinal.
 * @returns the start time in epoch milliseconds, when found.
 */
export function turnStartMs(events: readonly unknown[], turn: number): number | undefined {
  let start: number | undefined;
  for (const event of events) {
    if (!isRecord(event) || event.type !== "turn/start") continue;
    if (!isRecord(event.data) || event.data.turn !== turn) continue;
    if (typeof event.time !== "number") continue;
    if (start === undefined || event.time > start) start = event.time;
  }
  return start;
}

/**
 * Join the text blocks of a `content` array.
 *
 * @param content - a message's `content` array (or anything, defensively).
 * @returns concatenated visible text.
 */
function contentText(content: unknown): string {
  if (!Array.isArray(content)) return "";
  let text = "";
  for (const block of content) {
    if (isRecord(block) && block.type === "text" && typeof block.text === "string") text += block.text;
  }
  return text;
}

/**
 * Return the last non-empty assistant text of a finished turn.
 *
 * The finalized `assistant/message` events carry the rendered text in
 * `message.content[]` blocks; tool-call and reasoning blocks are skipped.
 *
 * @param events - the session's event history, ascending (a bounded tail).
 * @param turn - the finishing turn ordinal.
 * @returns the last assistant text of that turn, or an empty string.
 */
export function lastAssistantText(events: readonly unknown[], turn: number): string {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index];
    if (!isRecord(event) || event.type !== "assistant/message") continue;
    if (!isRecord(event.data) || event.data.turn !== turn) continue;
    const message = event.data.message;
    if (!isRecord(message) || message.role !== "assistant") continue;
    const text = contentText(message.content).replace(/\s+/g, " ").trim();
    if (text.length > 0) return text;
  }
  return "";
}

/**
 * Take the first `limit` characters of a body and mark the truncation.
 *
 * @param text - source text.
 * @param limit - maximum retained characters.
 * @returns the bounded body, or undefined when empty.
 */
export function firstChars(text: string, limit: number): string | undefined {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length === 0) return undefined;
  return normalized.length > limit ? `${normalized.slice(0, limit)}…` : normalized;
}

/** The toast wording per turn-end kind (title, body phrase, sound tone). */
const WORDING: Record<TurnEndKind, { title: string; body: string; tone: "done" | "alert" }> = {
  completed: { title: "Turn complete", body: "Finished", tone: "done" },
  error: { title: "Turn failed", body: "Failed", tone: "alert" },
  blocked: { title: "Turn blocked", body: "Blocked — waiting for you", tone: "alert" },
  "max-tokens": { title: "Turn truncated", body: "Stopped at the output token limit", tone: "alert" },
  aborted: { title: "Turn cancelled", body: "Cancelled", tone: "alert" },
  interrupted: { title: "Turn interrupted", body: "Interrupted before finishing", tone: "alert" },
  forked: { title: "Turn forked", body: "Continued in a forked session", tone: "alert" },
};

/**
 * Compose the toast text for one finishing turn.
 *
 * Layout:
 *   title: `<kind title> · <session label>`
 *   body:  `<reason phrase> [· <error detail>] [· <duration>] [· <summary>]`
 *
 * @param reason - the validated turn-end reason.
 * @param label - the session label.
 * @param durationMs - the turn's wall-clock duration.
 * @param assistantText - the last assistant text of the turn.
 * @param includeSummary - whether to append the summary.
 * @param summaryLength - the summary character budget.
 * @returns the toast title and body plus the sound tone.
 */
export function composeReminder(input: {
  reason: TurnEndReasonInfo;
  label: string;
  durationMs?: number;
  assistantText: string;
  includeSummary: boolean;
  summaryLength: number;
}): { title: string; body: string; tone: "done" | "alert" } {
  const wording = WORDING[input.reason.kind];
  const title = bounded(`${wording.title} · ${input.label}`, 120) ?? wording.title;
  const parts = [wording.body];
  if (input.reason.detail !== undefined) parts.push(input.reason.detail);
  const duration = formatDuration(input.durationMs);
  if (duration.length > 0) parts.push(duration);
  const summary = input.includeSummary
    ? firstChars(input.assistantText, Number.isInteger(input.summaryLength) && input.summaryLength > 0 ? input.summaryLength : 80)
    : undefined;
  if (summary !== undefined) parts.push(summary);
  return { title, body: bounded(parts.join(" · "), 400) ?? wording.body, tone: wording.tone };
}
