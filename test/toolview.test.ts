import { describe, expect, it } from "vitest";
import { imageAttachmentRefs, imageCaption, imageSectionOf, readImagePath, textBlocksOf } from "../src/dsh/toolview.js";
import { DEFAULT_IMAGE_SETTINGS } from "../src/types.js";

describe("imageAttachmentRefs", () => {
  it("extracts image refs in content order", () => {
    const refA = { attachmentId: "sha256:a", name: "a.png", width: 10, height: 20 };
    const refB = { attachmentId: "sha256:b" };
    const content = [
      { type: "text", text: "envelope" },
      { type: "image", attachment: refA },
      { type: "reasoning", text: "not an image" },
      { type: "image", attachment: refB },
    ];
    expect(imageAttachmentRefs(content)).toEqual([refA, refB]);
  });

  it("skips blocks without a usable attachment ref", () => {
    const content = [
      { type: "image" }, // no attachment
      { type: "image", attachment: "nope" }, // non-object attachment
      { type: "image", attachment: {} }, // missing attachmentId
      { type: "image", attachment: { attachmentId: "" } }, // empty attachmentId
      { type: "image", attachment: { attachmentId: 42 } }, // non-string attachmentId
      "junk", // non-object block
      42, // non-object block
    ];
    expect(imageAttachmentRefs(content)).toEqual([]);
  });

  it("is lenient on non-array content", () => {
    expect(imageAttachmentRefs(undefined)).toEqual([]);
    expect(imageAttachmentRefs("nope")).toEqual([]);
    expect(imageAttachmentRefs({})).toEqual([]);
  });
});

describe("textBlocksOf", () => {
  it("joins text blocks with newlines, in order", () => {
    const content = [
      { type: "text", text: "<path>/x.png</path>" },
      { type: "image", attachment: { attachmentId: "sha256:a" } },
      { type: "text", text: "<type>image</type>" },
    ];
    expect(textBlocksOf(content)).toBe("<path>/x.png</path>\n<type>image</type>");
  });

  it("never joins reasoning blocks (they carry a text field too)", () => {
    expect(textBlocksOf([{ type: "reasoning", text: "thinking" }, { type: "text", text: "out" }])).toBe("out");
  });

  it("skips malformed blocks and is lenient on non-array content", () => {
    expect(textBlocksOf([{ type: "text" }, { type: "text", text: 42 }, "junk"])).toBe("");
    expect(textBlocksOf(undefined)).toBe("");
    expect(textBlocksOf(null)).toBe("");
  });
});

describe("imageCaption", () => {
  it("carries the name plus intrinsic dimensions", () => {
    expect(imageCaption({ attachmentId: "sha256:a", name: "screenshot.png", width: 120, height: 80 })).toBe(
      "screenshot.png · 120×80",
    );
  });

  it("falls back to 'image' and omits partial dimensions", () => {
    expect(imageCaption({ attachmentId: "sha256:a" })).toBe("image");
    // empty name + partial dimensions → plain fallback
    expect(imageCaption({ attachmentId: "sha256:a", name: "", width: 120 })).toBe("image");
    // absent name + complete dimensions → the fallback label still carries them
    expect(imageCaption({ attachmentId: "sha256:a", width: 120, height: 80 })).toBe("image · 120×80");
  });
});

describe("readImagePath", () => {
  it("reads file_path (and the path fallback) from raw JSON args", () => {
    expect(readImagePath(JSON.stringify({ file_path: "/x/a.png" }))).toBe("/x/a.png");
    expect(readImagePath(JSON.stringify({ path: "/x/b.png" }))).toBe("/x/b.png");
    // file_path wins when both are present
    expect(readImagePath(JSON.stringify({ file_path: "/x/a.png", path: "/x/b.png" }))).toBe("/x/a.png");
  });

  it("yields undefined on malformed or path-less args", () => {
    expect(readImagePath("")).toBeUndefined();
    expect(readImagePath("not json")).toBeUndefined();
    expect(readImagePath(JSON.stringify({ other: 1 }))).toBeUndefined();
    expect(readImagePath(JSON.stringify({ file_path: "" }))).toBeUndefined();
    expect(readImagePath(JSON.stringify({ file_path: 42 }))).toBeUndefined();
    expect(readImagePath(undefined)).toBeUndefined();
    expect(readImagePath(42)).toBeUndefined();
  });
});

describe("imageSectionOf", () => {
  it("fills every default for an absent section", () => {
    expect(imageSectionOf(undefined)).toEqual(DEFAULT_IMAGE_SETTINGS);
    expect(imageSectionOf(null)).toEqual(DEFAULT_IMAGE_SETTINGS);
    expect(imageSectionOf({})).toEqual(DEFAULT_IMAGE_SETTINGS);
    expect(imageSectionOf("nope")).toEqual(DEFAULT_IMAGE_SETTINGS);
  });

  it("reads the flat prefixed keys", () => {
    expect(
      imageSectionOf({
        imageAutoOpen: false,
        imageMaxWidth: 800,
        imageMaxHeight: 1200,
        imageShowEnvelope: false,
      }),
    ).toEqual({ autoOpen: false, maxWidth: 800, maxHeight: 1200, showEnvelope: false });
  });

  it("keeps valid fields one at a time, ignoring the unrelated tweaks", () => {
    const d = DEFAULT_IMAGE_SETTINGS;
    expect(imageSectionOf({ imageAutoOpen: false })).toEqual({ ...d, autoOpen: false });
    expect(imageSectionOf({ imageMaxWidth: 800 })).toEqual({ ...d, maxWidth: 800 });
    expect(imageSectionOf({ imageMaxHeight: 1200 })).toEqual({ ...d, maxHeight: 1200 });
    expect(imageSectionOf({ imageShowEnvelope: false })).toEqual({ ...d, showEnvelope: false });
  });

  it("preserves an explicit null cap (no cap) — distinct from an absent one", () => {
    const d = DEFAULT_IMAGE_SETTINGS;
    expect(imageSectionOf({ imageMaxWidth: null })).toEqual({ ...d, maxWidth: null });
    expect(imageSectionOf({ imageMaxHeight: null })).toEqual({ ...d, maxHeight: null });
    // an absent maxHeight still resolves to the default cap
    expect(imageSectionOf({ imageMaxWidth: null }).maxHeight).toBe(d.maxHeight);
  });

  it("falls back to the default per malformed px field (0, negative, fractional, non-number)", () => {
    for (const bad of [0, -5, 1.5, "600", ""]) {
      expect(imageSectionOf({ imageMaxWidth: bad }).maxWidth).toBe(DEFAULT_IMAGE_SETTINGS.maxWidth);
      expect(imageSectionOf({ imageMaxHeight: bad }).maxHeight).toBe(DEFAULT_IMAGE_SETTINGS.maxHeight);
    }
  });

  it("falls back to the default per malformed boolean field", () => {
    for (const bad of ["true", 0, 1, null]) {
      expect(imageSectionOf({ imageAutoOpen: bad }).autoOpen).toBe(DEFAULT_IMAGE_SETTINGS.autoOpen);
      expect(imageSectionOf({ imageShowEnvelope: bad }).showEnvelope).toBe(DEFAULT_IMAGE_SETTINGS.showEnvelope);
    }
  });
});
