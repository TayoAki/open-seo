import { describe, expect, it } from "vitest";
import {
  imageRejectionMessage,
  MAX_IMAGE_BYTES,
  mediaUrl,
  rejectImage,
} from "./media";

// These rules run on both sides: the browser refuses a file before uploading
// it, and the server refuses it again. They must agree, so they live here.

describe("rejectImage", () => {
  it("accepts the formats the editor can display", () => {
    expect(rejectImage({ type: "image/png", size: 1000 })).toBeNull();
    expect(rejectImage({ type: "image/webp", size: 1000 })).toBeNull();
  });

  it("rejects a non-image, however it is named", () => {
    expect(rejectImage({ type: "application/pdf", size: 10 })).toBe("type");
  });

  it("rejects an SVG, which can carry script", () => {
    expect(rejectImage({ type: "image/svg+xml", size: 10 })).toBe("type");
  });

  it("rejects a file over the size cap", () => {
    expect(rejectImage({ type: "image/png", size: MAX_IMAGE_BYTES + 1 })).toBe(
      "size",
    );
  });

  it("accepts a file exactly at the cap", () => {
    expect(
      rejectImage({ type: "image/png", size: MAX_IMAGE_BYTES }),
    ).toBeNull();
  });

  it("checks type before size, so the message names the real problem", () => {
    expect(
      rejectImage({ type: "application/zip", size: MAX_IMAGE_BYTES + 1 }),
    ).toBe("type");
  });
});

describe("imageRejectionMessage", () => {
  it("states the limit rather than saying the upload failed", () => {
    expect(imageRejectionMessage("size")).toContain("5 MB");
    expect(imageRejectionMessage("type")).toContain("PNG");
  });
});

describe("mediaUrl", () => {
  it("addresses an image by id", () => {
    expect(mediaUrl("abc")).toBe("/api/media/abc");
  });
});
