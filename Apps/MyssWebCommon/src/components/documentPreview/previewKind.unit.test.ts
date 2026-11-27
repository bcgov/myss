import { describe, expect, it } from "vitest";

import { previewKindOf } from "./previewKind";

const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00];
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0x00];

function file(bytes: number[], type = "") {
  return new Blob([new Uint8Array(bytes)], { type });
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

  it("does not preview a type the upload does not accept", async () => {
    const gif = file([0x47, 0x49, 0x46, 0x38, 0x39, 0x61], "image/gif");

    expect(await previewKindOf(gif)).toEqual({ kind: "unsupported" });
  });
});
