import { describe, expect, it } from "vitest";
import { isLauncherPath, launchQueryFromEntries } from "../src/dsh/launcher.js";

describe("isLauncherPath", () => {
  it("accepts absolute paths without a trailing slash", () => {
    expect(isLauncherPath("/dsh-open")).toBe(true);
    expect(isLauncherPath("/open/dsh")).toBe(true);
    expect(isLauncherPath("//x")).toBe(true); // odd, but a valid absolute pathname
    expect(isLauncherPath("/a1.b2-c3")).toBe(true);
    expect(isLauncherPath("/" + "a".repeat(199))).toBe(true); // 200 chars: the cap
  });

  it("refuses the shapes the exact-route contract rejects", () => {
    expect(isLauncherPath("/")).toBe(false); // the GUI root
    expect(isLauncherPath("//")).toBe(false); // root-shaped
    expect(isLauncherPath("/dsh-open/")).toBe(false); // trailing slash
    expect(isLauncherPath("dsh-open")).toBe(false); // not absolute
    expect(isLauncherPath("")).toBe(false);
    expect(isLauncherPath("/x?token=1")).toBe(false); // query separator
    expect(isLauncherPath("/x#f")).toBe(false); // fragment separator
    expect(isLauncherPath("/x y")).toBe(false); // whitespace
    expect(isLauncherPath("/x\ty")).toBe(false);
    expect(isLauncherPath("/" + "a".repeat(200))).toBe(false); // over the cap
    expect(isLauncherPath(42)).toBe(false);
    expect(isLauncherPath(undefined)).toBe(false);
  });
});

describe("launchQueryFromEntries", () => {
  it("picks the token query out of the feed", () => {
    expect(launchQueryFromEntries([{ url: "http://dsh.invalid/?token=abc123" }])).toBe("token=abc123");
  });

  it("keeps the whole query when the token carries query-like characters", () => {
    expect(launchQueryFromEntries([{ url: "http://dsh.invalid/?token=x-y_z-9.A" }])).toBe("token=x-y_z-9.A");
  });

  it("skips entries that do not carry exactly one non-empty token", () => {
    // A tokenless entry first: the picker walks on to the next.
    expect(
      launchQueryFromEntries([{ url: "http://dsh.invalid/" }, { url: "http://dsh.invalid/?token=t" }]),
    ).toBe("token=t");
    expect(launchQueryFromEntries([{ url: "http://dsh.invalid/?token=" }])).toBeUndefined();
    expect(launchQueryFromEntries([{ url: "http://dsh.invalid/?token=a&token=b" }])).toBeUndefined();
    expect(launchQueryFromEntries([{ url: "not a url" }])).toBeUndefined();
  });

  it("answers undefined for an empty, absent, or junk feed", () => {
    expect(launchQueryFromEntries([])).toBeUndefined();
    expect(launchQueryFromEntries(undefined)).toBeUndefined();
    expect(launchQueryFromEntries([null as never])).toBeUndefined();
    expect(launchQueryFromEntries([{ noUrl: true } as never])).toBeUndefined();
  });
});