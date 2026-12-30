import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { playSound, readNotification, run, sendNotification } from "../src/dsh/notify.js";

describe("readNotification", () => {
  it("bounds the toast fields", () => {
    expect(readNotification({ title: "  ok  ", body: "x".repeat(500) })).toEqual({
      title: "ok",
      body: "x".repeat(399) + "…",
    });
    expect(readNotification({ title: "   " })).toBeUndefined();
    expect(readNotification({ body: "no title" })).toBeUndefined();
    expect(readNotification(undefined)).toBeUndefined();
    expect(readNotification("str")).toBeUndefined();
  });
});

describe("run", () => {
  it("captures stdout and reports a clean exit", async () => {
    const result = await run(process.execPath, ["-e", "process.stdout.write('hi')"], { captureStdout: true });
    expect(result.ok).toBe(true);
    expect(result.stdout).toBe("hi");
  });

  it("reports a non-zero exit", async () => {
    const result = await run(process.execPath, ["-e", "process.exit(3)"]);
    expect(result.ok).toBe(false);
    expect(result.code).toBe(3);
  });

  it("reports a missing executable", async () => {
    const result = await run("dsh-tweaks-no-such-binary-xyz", []);
    expect(result.ok).toBe(false);
    expect(result.error).toBeTruthy();
  });

  it("kills the child on timeout", async () => {
    const start = Date.now();
    const result = await run(process.execPath, ["-e", "setTimeout(() => {}, 30_000)"], { timeoutMs: 1_000 });
    expect(result.ok).toBe(false);
    expect(result.error).toContain("timed out");
    expect(Date.now() - start).toBeLessThan(5_000);
  }, 10_000);

  it("passes argv entries verbatim (no shell interpolation)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "dsh-tweaks-notify-"));
    const file = join(dir, "weird 'name\".txt");
    writeFileSync(file, "x");
    const result = await run(process.execPath, ["-e", `require('node:fs').statSync(${JSON.stringify(file)})`]);
    expect(result.ok).toBe(true);
    rmSync(dir, { recursive: true, force: true });
  });
});

afterAll(() => {
  /* the temp dirs are removed per-test above */
});

describe("sendNotification platform gating", () => {
  it("refuses unsupported platforms without spawning anything", async () => {
    const result = await sendNotification({ title: "t", body: "b" }, { platform: "win32" });
    expect(result).toEqual({ ok: false, backend: "unsupported", error: 'unsupported platform "win32"' });
  });

  it("refuses a notification with no usable title", async () => {
    const result = await sendNotification({ title: "   ", body: "b" }, { platform: "linux" });
    expect(result.ok).toBe(false);
  });

  it("reports darwin delivery failures without throwing on a non-mac host", async () => {
    if (process.platform === "darwin") return; // a real mac would actually toast
    const result = await sendNotification({ title: "t", body: "b" }, { platform: "darwin", timeoutMs: 2_000 });
    expect(result.ok).toBe(false);
    expect(result.backend).toBe("osascript");
  });
});

describe("playSound", () => {
  it("plays nothing on an unsupported platform (no spawn)", async () => {
    expect(await playSound({ name: "complete", platform: "win32" })).toBe(false);
  });

  it("reports a missing backend on a non-mac host without throwing", async () => {
    if (process.platform === "darwin") return; // a real mac would actually play
    // afplay is absent (or the system file is) — either way the exit is non-zero.
    expect(await playSound({ name: "Glass", platform: "darwin" })).toBe(false);
  });
});
