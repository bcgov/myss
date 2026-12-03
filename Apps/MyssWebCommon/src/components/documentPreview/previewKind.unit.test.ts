import { describe, expect, it } from "vitest";

import { frame, jpeg, pngHeader } from "../../testing/imageFiles";
import { MAX_IMAGE_PIXELS } from "./imageSize";
import { previewKindOf } from "./previewKind";

const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37];
const PNG = [...pngHeader(1, 1)];
const JPEG = [...jpeg(frame(1, 1))];

// The width and height of a square image at the limit.
const SIDE = Math.sqrt(MAX_IMAGE_PIXELS);

function file(bytes: ArrayLike<number>, type = "") {
  return new Blob([Uint8Array.from(bytes)], { type });
}

describe("previewKindOf", () => {
  it("recognises a PDF", async () => {
    expect(await previewKindOf(file(PDF))).toEqual({
      kind: "pdf",
      contentType: "application/pdf",
    });
  });

  it("recognises a PNG", async () => {
    expect(await previewKindOf(file(PNG))).toEqual({
      kind: "image",
      contentType: "image/png",
    });
  });

  it("recognises a JPEG", async () => {
    expect(await previewKindOf(file(JPEG))).toEqual({
      kind: "image",
      contentType: "image/jpeg",
    });
  });

  it("goes by the bytes, not the stored type", async () => {
    expect(await previewKindOf(file(PNG, "application/pdf"))).toEqual({
      kind: "image",
      contentType: "image/png",
    });
  });

  it("does not trust a text file named as a PDF", async () => {
    const text = new Blob(["Pay stub, November"], { type: "application/pdf" });

    expect(await previewKindOf(text)).toEqual({ kind: "unsupported" });
  });

  it("does not preview an empty file", async () => {
    expect(await previewKindOf(file([], "image/png"))).toEqual({
      kind: "unsupported",
    });
  });

  it("does not preview a file shorter than its signature", async () => {
    expect(await previewKindOf(file(PNG.slice(0, 4), "image/png"))).toEqual({
      kind: "unsupported",
    });
  });

  it("previews an image of up to MAX_IMAGE_PIXELS", async () => {
    expect(await previewKindOf(file(pngHeader(SIDE, SIDE)))).toEqual({
      kind: "image",
      contentType: "image/png",
    });
  });

  it("does not preview an image larger than MAX_IMAGE_PIXELS", async () => {
    expect(await previewKindOf(file(pngHeader(SIDE, SIDE + 1)))).toEqual({
      kind: "too-large",
    });
    expect(await previewKindOf(file(jpeg(frame(65_535, 65_535))))).toEqual({
      kind: "too-large",
    });
  });

  it("does not preview an image whose size cannot be read", async () => {
    expect(await previewKindOf(file([...PNG.slice(0, 8), 1, 2, 3, 4]))).toEqual({
      kind: "unsupported",
    });
    expect(await previewKindOf(file(JPEG.slice(0, 6)))).toEqual({
      kind: "unsupported",
    });
  });

  it("does not preview a type the upload does not accept", async () => {
    const gif = file([0x47, 0x49, 0x46, 0x38, 0x39, 0x61], "image/gif");

    expect(await previewKindOf(gif)).toEqual({ kind: "unsupported" });
  });
});
