/**
 * dsh-tweaks — the focus-state wire contract (shared by both faces, zero
 * imports — the client bundle inlines it, the node half imports it).
 *
 * The client half observes which session the UI is showing and whether the
 * page has window focus, and heartbeats that state to a route on the host's
 * Web origin (registered by the node half, src/dsh/index.ts). The node half
 * keeps the newest update and consults it when a turn ends: while the user
 * is literally looking at the session that just finished, the alert stays
 * silent — unless the `alertOnFocusedSession` switch forces it on.
 *
 * Freshness is measured on the NODE clock (the receipt instant): the update
 * carries no time of its own, so there is no client clock skew to reason
 * about. A closed or stale browser stops heartbeating, its "focused" claim
 * goes stale, and alerts resume — a stale snapshot can never suppress
 * forever (fail-open, like every other fault in this plugin).
 */

/** The route the client pushes to (same origin as the GUI). */
export const FOCUS_PATH = "/dsh-tweaks/focus";
/** The client heartbeat cadence — also the liveness signal for freshness. */
export const FOCUS_HEARTBEAT_MS = 2_000;
/** An update older than this no longer counts as "the user is looking". */
export const FOCUS_STALE_MS = 5_000;
/** The accepted request-body bound, in bytes. */
export const FOCUS_BODY_MAX = 4_096;
/** The accepted session-id length bound. */
export const FOCUS_ID_MAX = 200;

/** One focus-state update as the wire carries it. */
export interface FocusUpdate {
  /** The session the UI is showing, or null when none is selected. */
  selected: string | null;
  /** The page has window focus AND is visible. */
  focused: boolean;
}

/** The node-side view: the update plus its receipt time (node clock). */
export interface FocusState extends FocusUpdate {
  /** The node-clock instant the update arrived. */
  at: number;
}

/** Compose one payload (the client half). */
export function focusPayload(selected: string | null, focused: boolean): FocusUpdate {
  return { selected, focused };
}

/**
 * Validate one received body value.
 *
 * @param value - the parsed request body (any JSON value).
 * @returns the update, when the shape is usable; undefined otherwise.
 */
export function parseFocusUpdate(value: unknown): FocusUpdate | undefined {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const selected = record.selected;
  if (selected !== null && (typeof selected !== "string" || selected.length === 0 || selected.length > FOCUS_ID_MAX)) {
    return undefined;
  }
  if (typeof record.focused !== "boolean") return undefined;
  return { selected, focused: record.focused };
}

/**
 * Whether `sessionId` is the session the user is looking at RIGHT NOW.
 *
 * @param state - the newest received update (node-stamped), or undefined
 *   when the client has never pushed (a non-web profile, a pre-reload page).
 * @param sessionId - the session whose turn ended.
 * @param now - the node clock; the test injects this for the staleness cases.
 * @returns true only when the session is selected, the page is focused,
 *   and the update is fresh. A missing, unfocused, mismatched, or stale
 *   state never suppresses — the alert fails open.
 */
export function isSessionFocused(state: FocusState | undefined, sessionId: string | undefined, now: number): boolean {
  if (state === undefined || sessionId === undefined) return false;
  if (now - state.at > FOCUS_STALE_MS) return false;
  return state.focused && state.selected === sessionId;
}
