/**
 * dsh-tweaks — the host's sound enumeration + the choice semantics (node
 * half only).
 *
 * Sound availability is a property of the HOST machine — the one the alert
 * plays on — not of the browser the card renders in (the deployment may
 * serve a remote browser), so the enumeration happens here and the card
 * receives the list through the `/dsh-tweaks/sounds` route (index.ts). The
 * pure helpers are unit-tested; the file-system scans are thin wrappers.
 *
 * The choice semantics (the `turnEndSoundChoice` config field):
 *   ""        → the platform default tone (complete / Glass)
 *   "none"    → silent
 *   otherwise → a sound id from the host enumeration
 *
 * The FAILURE tone is always the system's distinct alert tone — the choice
 * only shapes the completion sound.
 */

import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_SOUND, SOUND_NONE } from "../types.js";

export { DEFAULT_SOUND, SOUND_NONE };

/** The extensions a theme file counts as a sound (a sound's id is the file name minus this). */
const AUDIO_EXTS: Record<string, boolean> = {
  ".oga": true,
  ".wav": true,
  ".flac": true,
  ".mp3": true,
  ".opus": true,
  ".aiff": true,
};

/** Sort names case-insensitively (the order the card's list shows). */
export function sortSoundNames(names: Iterable<string>): string[] {
  return [...names].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

/**
 * Pure: extract sound names from file names (the audio files only, the id
 * being the file name minus its extension), sorted case-insensitively.
 *
 * @param files - file names (or paths — only the last segment matters).
 * @returns the sorted, de-duplicated sound names.
 */
export function soundNamesFromFiles(files: readonly string[]): string[] {
  const names = new Set<string>();
  for (const file of files) {
    const base = file.slice(file.lastIndexOf("/") + 1);
    const dot = base.lastIndexOf(".");
    const name = dot > 0 ? base.slice(0, dot) : base;
    const ext = dot > 0 ? base.slice(dot).toLowerCase() : "";
    if (name.length > 0 && AUDIO_EXTS[ext] === true) names.add(name);
  }
  return sortSoundNames(names);
}

/** One resolved choice: what plays with the toast. */
export interface SoundResolution {
  /** Whether a sound plays at all. */
  play: boolean;
  /** The sound id to play (meaningful only when `play` is true). */
  name: string;
}

/**
 * Pure: resolve the stored choice into playback parameters.
 *
 * @param choice - the stored `turnEndSoundChoice` value.
 * @param platform - the platform the alert plays on.
 * @returns the resolution; platforms without a known default stay silent.
 */
export function resolveSoundChoice(choice: string, platform: string): SoundResolution {
  if (choice === SOUND_NONE) return { play: false, name: "" };
  const fallback = DEFAULT_SOUND[platform];
  if (fallback === undefined) return { play: false, name: "" };
  return { play: true, name: choice === "" ? fallback : choice };
}

/** One theme scan: the names found, and the first file per name (direct-playback fallback). */
export interface ThemeScan {
  /** The sound ids found (sorted, de-duplicated across themes). */
  names: string[];
  /** The first file found for each name (stereo before mono; a sound's theme order is the root order). */
  files: Map<string, string>;
}

/** The standard freedesktop sound-theme roots, in resolution order. */
export function linuxThemeRoots(): string[] {
  const roots: string[] = [];
  if (process.env.HOME) roots.push(join(process.env.HOME, ".local/share/sounds"));
  if (process.env.XDG_DATA_HOME) roots.push(join(process.env.XDG_DATA_HOME, "sounds"));
  roots.push("/usr/local/share/sounds", "/usr/share/sounds");
  // A HOME and an XDG that agree would scan twice — the Map de-dups anyway.
  return roots;
}

/**
 * Recursively list a theme profile directory's sound files, returning the
 * first-seen file per name (depth-bounded; a theme's files are shallow).
 *
 * @param dir - the profile directory (a theme's `stereo/` or `mono/`).
 * @param depth - remaining descent budget.
 * @returns the `[name, absolutePath]` pairs in walk order.
 */
function listSoundFiles(dir: string, depth: number): Array<[string, string]> {
  const found: Array<[string, string]> = [];
  let entries: Array<{ name: string; isDirectory: () => boolean; isFile: () => boolean }>;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return found;
  }
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (depth > 0) found.push(...listSoundFiles(path, depth - 1));
      continue;
    }
    if (!entry.isFile()) continue;
    const names = soundNamesFromFiles([entry.name]);
    const first = names[0];
    if (first !== undefined) found.push([first, path]);
  }
  return found;
}

/**
 * Scan the freedesktop sound themes under the given roots: a theme is a
 * directory carrying an `index.theme` file; its sounds live under its
 * `stereo/` and `mono/` profile directories (stereo wins a name collision).
 *
 * @param roots - the sound roots to scan (see {@link linuxThemeRoots}).
 * @returns the scan; a missing root or theme contributes nothing.
 */
export function scanSoundThemes(roots: readonly string[]): ThemeScan {
  const files = new Map<string, string>();
  for (const root of roots) {
    let entries: string[];
    try {
      entries = readdirSync(root, { withFileTypes: true }).map((entry) => entry.name);
    } catch {
      continue;
    }
    for (const theme of entries) {
      try {
        if (!statSync(join(root, theme, "index.theme")).isFile()) continue;
      } catch {
        continue;
      }
      // stereo before mono, so a name that exists in both keeps its file.
      for (const profile of ["stereo", "mono"]) {
        for (const [name, path] of listSoundFiles(join(root, theme, profile), 4)) {
          if (!files.has(name)) files.set(name, path);
        }
      }
    }
  }
  return { names: sortSoundNames(files.keys()), files };
}

/**
 * Scan macOS's system sounds (the fixed set `display notification`'s
 * `sound name` accepts, plus anything `afplay` can open from there).
 *
 * @param dir - the sounds directory (parameterized for tests).
 * @returns the scan.
 */
export function scanMacSounds(dir = "/System/Library/Sounds"): ThemeScan {
  const files = new Map<string, string>();
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return { names: [], files };
  }
  for (const entry of entries) {
    const names = soundNamesFromFiles([entry]);
    const first = names[0];
    if (first !== undefined) files.set(first, join(dir, entry));
  }
  return { names: sortSoundNames(files.keys()), files };
}

/** The cached host scan (the list is stable for the life of the process). */
interface CachedScan {
  at: number;
  scan: ThemeScan;
}
let cachedLinux: CachedScan | undefined;

/** The scan's refresh budget (a theme install is a rare event; the card fetches once per page load). */
const SCAN_TTL_MS = 5 * 60_000;

/**
 * The host's sound list for the alert: the platform's default id plus the
 * enumerated names and their files (the direct-playback fallback paths).
 *
 * @returns the scan result; unsupported platforms enumerate nothing.
 */
export function hostSoundScan(): { platform: string; names: string[]; files: Map<string, string>; default: string } {
  const platform = process.platform;
  if (platform === "darwin") {
    const scan = scanMacSounds();
    return { platform, names: scan.names, files: scan.files, default: DEFAULT_SOUND[platform] ?? "" };
  }
  if (platform === "linux") {
    const now = Date.now();
    if (cachedLinux === undefined || now - cachedLinux.at > SCAN_TTL_MS) {
      cachedLinux = { at: now, scan: scanSoundThemes(linuxThemeRoots()) };
    }
    return { platform, names: cachedLinux.scan.names, files: cachedLinux.scan.files, default: DEFAULT_SOUND[platform] ?? "" };
  }
  return { platform, names: [], files: new Map(), default: "" };
}
