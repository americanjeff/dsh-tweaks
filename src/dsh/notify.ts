/**
 * dsh-tweaks — the desktop notification backends, node half only.
 *
 * | platform | visual notification                    | sound                                   |
 * |----------|----------------------------------------|-----------------------------------------|
 * | linux    | `notify-send` (freedesktop D-Bus)      | `canberra-gtk-play`, `paplay` fallback  |
 * | darwin   | `osascript` → `display notification`   | `afplay` on a system sound              |
 * | other    | unsupported → `{ ok: false }`          | —                                       |
 *
 * Every backend validates the text again, bounds its own wait, and
 * converts any failure into `{ ok: false, error }`; nothing here throws
 * or rejects, so a missing toast service can never stall or fail an agent
 * turn. The child processes are spawned WITHOUT a shell, against a fixed
 * set of system binaries, and the notification text crosses the boundary
 * as discrete argv entries — nothing is interpolated into a command line.
 */

import { spawn } from "node:child_process";
import { bounded } from "./turnend.js";

/** Default ceiling for one platform helper, in milliseconds. */
export const DEFAULT_TIMEOUT_MS = 10_000;

/** The app-name the toast is attributed to. */
export const NOTIFY_APP_NAME = "dsh-tweaks";

/** The freedesktop sound names per tone (the `canberra` theme + notify hint). */
const LINUX_SOUNDS = { done: "complete", alert: "dialog-error" } as const;

/** The macOS system sounds per tone (the ids in /System/Library/Sounds). */
const MAC_SOUNDS_NAME = { done: "Glass", alert: "Basso" } as const;

/** A settled backend result: the promise never rejects. */
export interface NotifyResult {
  ok: boolean;
  backend: string;
  error?: string;
}

/** The validated toast text. */
export interface NotifyText {
  title: string;
  body: string;
}

/** Which sound the toast plays. */
export type NotifyTone = "done" | "alert";

/** Presentation options for one toast. */
export interface NotifyOptions {
  /** Play the sound together with the toast. */
  sound?: boolean;
  /** Which tone's sound. */
  tone?: NotifyTone;
  /**
   * The sound id for the DONE tone (the choice the user made; the alert
   * tone keeps its own distinct system sound). Unset = the platform default.
   */
  soundName?: string;
  /**
   * The file to play directly (the theme scan's first file for
   * `soundName`) — the fallback for when the name does not resolve through
   * the platform's sound theme.
   */
  soundFile?: string;
  /** Per-helper wait ceiling in milliseconds. */
  timeoutMs?: number;
  /** Override the platform probe (tests). */
  platform?: string;
}

/**
 * Quote one AppleScript string literal (backslashes and quotes escaped).
 *
 * @param value - arbitrary text.
 * @returns a literal that cannot terminate the surrounding script.
 */
function appleLiteral(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/**
 * Validate notification text at the backend boundary.
 *
 * The text was composed from session content (model output); it is bounded
 * once more here so a regression upstream cannot overflow a toast field.
 *
 * @param notification - candidate `{ title, body }`.
 * @returns the bounded text, or undefined when the title is unusable.
 */
export function readNotification(notification: unknown): NotifyText | undefined {
  if (typeof notification !== "object" || notification === null) return undefined;
  const { title, body } = notification as Record<string, unknown>;
  const boundedTitle = bounded(title, 120);
  if (boundedTitle === undefined) return undefined;
  return { title: boundedTitle, body: bounded(body, 400) ?? "" };
}

/** The result of one child process: the promise never rejects. */
interface RunResult {
  ok: boolean;
  code?: number | null;
  stdout?: string;
  stderr?: string;
  error?: string;
}

/**
 * Run one helper to completion with a hard timeout.
 *
 * The child is spawned without a shell with piped (bounded) stdout/stderr.
 * A spawn failure, a non-zero exit, or a timeout resolves `{ ok: false }`.
 *
 * @param command - executable name or absolute path.
 * @param args - argv, passed without a shell.
 * @param options - the wait ceiling and optional stdout capture.
 * @returns the settled result.
 */
export function run(
  command: string,
  args: readonly string[],
  options: { timeoutMs?: number; captureStdout?: boolean } = {},
): Promise<RunResult> {
  const timeoutMs = Number.isFinite(options.timeoutMs) ? (options.timeoutMs as number) : DEFAULT_TIMEOUT_MS;
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: RunResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    let child;
    try {
      child = spawn(command, [...args], {
        stdio: ["ignore", options.captureStdout ? "pipe" : "ignore", "pipe"],
        windowsHide: true,
      });
    } catch (error) {
      resolve({ ok: false, error: String(error) });
      return;
    }
    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
        /* the process may already be gone */
      }
      finish({ ok: false, error: `timed out after ${Math.max(1_000, timeoutMs)}ms` });
    }, Math.max(1_000, timeoutMs));
    if (typeof timer.unref === "function") timer.unref();
    let stdout = "";
    let stderr = "";
    child.stdout?.setEncoding("utf8");
    child.stdout?.on("data", (chunk) => {
      if (stdout.length < 4_000) stdout += chunk;
    });
    child.stderr?.setEncoding("utf8");
    child.stderr?.on("data", (chunk) => {
      if (stderr.length < 4_000) stderr += chunk;
    });
    child.on("error", (error) => finish({ ok: false, error: String(error) }));
    child.on("close", (code) => finish({ ok: code === 0, code, stdout, stderr }));
  });
}

/**
 * Play one sound on the host (no toast) — the exact playback path the
 * toasts use, exposed for the card's test button.
 *
 * @param args - the sound id, the direct file to play when the name does not
 *   resolve through the platform's sound theme, and the platform override.
 * @returns whether a backend reported a successful playback.
 */
export async function playSound(args: { name: string; file?: string; platform?: string; timeoutMs?: number }): Promise<boolean> {
  const platform = args.platform ?? process.platform;
  const timeoutMs = args.timeoutMs ?? 5_000;
  if (platform === "linux") {
    const played = await run("canberra-gtk-play", ["-i", args.name], { timeoutMs });
    if (played.ok) return true;
    return (await run("paplay", [args.file ?? `/usr/share/sounds/freedesktop/stereo/${args.name}.oga`], { timeoutMs })).ok;
  }
  if (platform === "darwin") {
    return (await run("afplay", [args.file ?? `/System/Library/Sounds/${args.name}.aiff`], { timeoutMs })).ok;
  }
  return false;
}

/**
 * Raise a desktop notification through `notify-send` (plus its sound).
 *
 * @param text - validated notification text.
 * @param options - presentation.
 * @returns the settled result.
 */
export async function linuxNotify(text: NotifyText, options: NotifyOptions = {}): Promise<NotifyResult> {
  const tone = options.tone === "alert" ? "alert" : "done";
  // The user's choice shapes the DONE tone only; the alert tone keeps its
  // own distinct system sound.
  const name = tone === "alert" ? LINUX_SOUNDS.alert : (options.soundName || LINUX_SOUNDS.done);
  const args = [
    "--app-name",
    NOTIFY_APP_NAME,
    "--urgency",
    tone === "alert" ? "critical" : "normal",
    "--hint",
    `string:sound-name:${name}`,
    text.title,
    text.body,
  ];
  const result = await run("notify-send", args, { timeoutMs: options.timeoutMs });
  if (!result.ok) {
    return { ok: false, backend: "notify-send", error: `${result.error ?? ""} ${result.stderr ?? ""}`.trim() };
  }
  if (options.sound !== false) {
    await playSound({ name, file: options.soundFile, platform: options.platform });
  }
  return { ok: true, backend: "notify-send" };
}

/**
 * Raise a macOS notification (plus its sound) through `osascript`/`afplay`.
 *
 * @param text - validated notification text.
 * @param options - presentation.
 * @returns the settled result.
 */
export async function macNotify(text: NotifyText, options: NotifyOptions = {}): Promise<NotifyResult> {
  const tone = options.tone === "alert" ? "alert" : "done";
  const name = tone === "alert" ? MAC_SOUNDS_NAME.alert : (options.soundName || MAC_SOUNDS_NAME.done);
  const soundWord = options.sound !== false ? ` sound name ${appleLiteral(name)}` : "";
  const script = `display notification ${appleLiteral(text.body)} with title ${appleLiteral(text.title)}${soundWord}`;
  const result = await run("osascript", ["-e", script], { timeoutMs: options.timeoutMs });
  if (!result.ok) {
    return { ok: false, backend: "osascript", error: `${result.error ?? ""} ${result.stderr ?? ""}`.trim() };
  }
  if (options.sound !== false) {
    // The alert tone's file resolves through playSound's own
    // `/System/Library/Sounds/<name>.aiff` fallback (Basso.aiff).
    await playSound({ name, file: options.soundFile, platform: options.platform });
  }
  return { ok: true, backend: "osascript" };
}

/**
 * Send one native notification. Never throws and never rejects.
 *
 * @param notification - candidate `{ title, body }`.
 * @param options - presentation.
 * @returns the settled result.
 */
export async function sendNotification(
  notification: NotifyText,
  options: NotifyOptions = {},
): Promise<NotifyResult> {
  const text = readNotification(notification);
  if (text === undefined) return { ok: false, backend: "none", error: "notification text failed validation" };
  let platform: string;
  try {
    platform = options.platform ?? process.platform;
  } catch {
    platform = "unknown";
  }
  try {
    if (platform === "linux") return await linuxNotify(text, options);
    if (platform === "darwin") return await macNotify(text, options);
    return { ok: false, backend: "unsupported", error: `unsupported platform "${platform}"` };
  } catch (error) {
    return { ok: false, backend: platform, error: String(error) };
  }
}
