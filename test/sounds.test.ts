import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  resolveSoundChoice,
  scanMacSounds,
  scanSoundThemes,
  soundNamesFromFiles,
} from "../src/dsh/sounds.js";
import { DEFAULT_SOUND, SOUND_NONE } from "../src/types.js";

const tempDirs: string[] = [];
function tempTree(): string {
  const dir = mkdtempSync(join(tmpdir(), "dsh-tweaks-sounds-"));
  tempDirs.push(dir);
  return dir;
}
afterAll(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
});

describe("soundNamesFromFiles", () => {
  it("keeps the audio files, drops the rest, sorts case-insensitively", () => {
    // Case is preserved (a sound id is the exact file stem); the ORDER is case-insensitive.
    expect(soundNamesFromFiles(["b.wav", "A.oga", "notes.txt", "c.FLAC", "d.opus", "e.mp3", "f.aiff"])).toEqual([
      "A",
      "b",
      "c",
      "d",
      "e",
      "f",
    ]);
  });

  it("takes only the last path segment and de-duplicates", () => {
    expect(soundNamesFromFiles(["/x/y/bell.oga", "/other/bell.wav"])).toEqual(["bell"]);
  });

  it("de-duplicates a bare name against its extension-bearing twin", () => {
    expect(soundNamesFromFiles(["glass", "glass.aiff"])).toEqual(["glass"]);
  });
});

describe("resolveSoundChoice", () => {
  it("an empty choice plays the platform default", () => {
    expect(resolveSoundChoice("", "linux")).toEqual({ play: true, name: "complete" });
    expect(resolveSoundChoice("", "darwin")).toEqual({ play: true, name: "Glass" });
    expect(DEFAULT_SOUND["linux"]).toBe("complete");
    expect(DEFAULT_SOUND["darwin"]).toBe("Glass");
  });

  it("none mutes; any other id plays itself", () => {
    expect(resolveSoundChoice(SOUND_NONE, "linux")).toEqual({ play: false, name: "" });
    expect(resolveSoundChoice("bell", "linux")).toEqual({ play: true, name: "bell" });
    expect(resolveSoundChoice("Tink", "darwin")).toEqual({ play: true, name: "Tink" });
  });

  it("an unsupported platform stays silent (there is no default to fall back to)", () => {
    expect(resolveSoundChoice("", "win32")).toEqual({ play: false, name: "" });
    expect(resolveSoundChoice("bell", "win32")).toEqual({ play: false, name: "" });
  });
});

describe("scanSoundThemes", () => {
  it("scans the index.theme-marked dirs, stereo before mono, first file wins", () => {
    const root = tempTree();
    // theme-a: stereo b (collides with theme-b's mono b — stereo + earlier root wins)
    mkdirSync(join(root, "theme-a/stereo/sub"), { recursive: true });
    mkdirSync(join(root, "theme-a/mono"), { recursive: true });
    writeFileSync(join(root, "theme-a/index.theme"), "[Sound Theme]\nName=A\n");
    writeFileSync(join(root, "theme-a/stereo/b.wav"), "x");
    writeFileSync(join(root, "theme-a/stereo/alpha.oga"), "x");
    writeFileSync(join(root, "theme-a/stereo/sub/deep.flac"), "x");
    writeFileSync(join(root, "theme-a/stereo/readme.txt"), "x");
    // theme-b: mono b + delta
    mkdirSync(join(root, "theme-b/mono"), { recursive: true });
    writeFileSync(join(root, "theme-b/index.theme"), "[Sound Theme]\nName=B\n");
    writeFileSync(join(root, "theme-b/mono/b.oga"), "x");
    writeFileSync(join(root, "theme-b/mono/delta.wav"), "x");
    // not a theme: no index.theme
    mkdirSync(join(root, "plain/stereo"), { recursive: true });
    writeFileSync(join(root, "plain/stereo/skip.oga"), "x");

    const scan = scanSoundThemes([root]);
    expect(scan.names).toEqual(["alpha", "b", "deep", "delta"]);
    expect(scan.files.get("b")).toBe(join(root, "theme-a/stereo/b.wav"));
    expect(scan.files.get("alpha")).toBe(join(root, "theme-a/stereo/alpha.oga"));
    expect(scan.files.get("deep")).toBe(join(root, "theme-a/stereo/sub/deep.flac"));
    expect(scan.files.has("skip")).toBe(false);
  });

  it("missing roots contribute nothing (no throw)", () => {
    expect(scanSoundThemes(["/no/such/sounds/root"]).names).toEqual([]);
    expect(scanSoundThemes([]).names).toEqual([]);
  });
});

describe("scanMacSounds", () => {
  it("lists the system sound dir (parameterized)", () => {
    const dir = tempTree();
    writeFileSync(join(dir, "Glass.aiff"), "x");
    writeFileSync(join(dir, "Basso.aiff"), "x");
    writeFileSync(join(dir, "README.txt"), "x");
    const scan = scanMacSounds(dir);
    expect(scan.names).toEqual(["Basso", "Glass"]);
    expect(scan.files.get("Glass")).toBe(join(dir, "Glass.aiff"));
  });

  it("a missing dir contributes nothing", () => {
    expect(scanMacSounds("/no/such/sounds").names).toEqual([]);
  });
});
