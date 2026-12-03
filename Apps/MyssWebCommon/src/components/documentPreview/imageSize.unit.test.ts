import { describe, expect, it } from "vitest";

import { frame, jpeg, pngHeader, segment } from "../../testing/imageFiles";
import { imageSize } from "./imageSize";

const ofPng = (bytes: Uint8Array<ArrayBuffer>) => imageSize(bytes.buffer, "image/png");
const ofJpeg = (bytes: Uint8Array<ArrayBuffer>) => imageSize(bytes.buffer, "image/jpeg");

const JFIF = segment(0xe0, [0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);

describe("imageSize", () => {
  it("reads a PNG's width and height from its header", () => {
    expect(ofPng(pngHeader(70_000, 800))).toEqual({ width: 70_000, height: 800 });
  });

  it("does not read a PNG whose first chunk is not its header", () => {
    const bytes = pngHeader(1, 1);
    bytes.set([0x74, 0x45, 0x58, 0x74], 12); // "tEXt"

    expect(ofPng(bytes)).toBeUndefined();
  });

  it("does not read a PNG cut short in its header", () => {
    expect(ofPng(pngHeader(1, 1).slice(0, 23))).toBeUndefined();
  });

  it("reads a JPEG's size from its frame header, after the segments before it", () => {
    const adobe = segment(0xee, [0x41, 0x64, 0x6f, 0x62, 0x65, 0, 100, 0, 0, 0, 0, 1]);
    const lastApp = segment(0xef, [0]);
    const comment = segment(0xfe, [0x48, 0x69]);
    const restartInterval = segment(0xdd, [0, 4]);
    const arithmetic = segment(0xcc, [0x00, 0x11]);
    const tables = segment(0xdb, new Array(65).fill(0));
    const segments = [JFIF, adobe, lastApp, comment, restartInterval, arithmetic, tables];

    expect(ofJpeg(jpeg(...segments, frame(4032, 3024)))).toEqual({
      width: 4032,
      height: 3024,
    });
  });

  it("passes over a thumbnail's frame header inside an earlier segment", () => {
    const exif = segment(0xe1, jpeg(frame(160, 120)));

    expect(ofJpeg(jpeg(exif, frame(4032, 3024)))).toEqual({
      width: 4032,
      height: 3024,
    });
  });

  it("reads a progressive JPEG's frame header", () => {
    expect(ofJpeg(jpeg(frame(640, 480, 0xc2)))).toEqual({ width: 640, height: 480 });
  });

  it("does not take a Huffman table, whose marker is in the frames' range, for a frame header", () => {
    const huffman = segment(0xc4, [0, 0, 0, 0, 0, 0, 0, 0]);

    expect(ofJpeg(jpeg(huffman, frame(30, 20)))).toEqual({ width: 30, height: 20 });
  });

  it("passes over fill bytes and markers that have no length", () => {
    expect(ofJpeg(jpeg([0xff, 0xff], [0xff, 0xd0], frame(30, 20)))).toEqual({
      width: 30,
      height: 20,
    });
  });

  it("does not read a JPEG whose image data starts before any frame header", () => {
    const scan = segment(0xda, [1, 1, 0, 0, 0x3f, 0]);

    expect(ofJpeg(jpeg(scan, frame(30, 20)))).toBeUndefined();
  });

  it("stops at the end of the image", () => {
    expect(ofJpeg(jpeg(JFIF, [0xff, 0xd9], frame(30, 20)))).toBeUndefined();
  });

  it("does not read past a stuffed zero, where a decoder looks for the next marker", () => {
    // A decoder discards FF 00 and the bytes after it up to the next marker, so
    // it skips the decoy as part of the APP1 segment and decodes the frame after.
    const decoy = segment(0xe1, frame(1, 1));

    expect(ofJpeg(jpeg([0xff, 0x00, 0x00, 0x06], decoy, frame(23_040, 23_040)))).toBeUndefined();
  });

  it("does not read a size of zero, which no decoder shows", () => {
    expect(ofPng(pngHeader(0, 800))).toBeUndefined();
    expect(ofJpeg(jpeg(frame(640, 0)))).toBeUndefined();
  });

  it("does not read a JPEG whose segments are not where their lengths say", () => {
    const bytes = jpeg(JFIF, frame(30, 20));
    bytes[5] += 1; // the JFIF segment's length

    expect(ofJpeg(bytes)).toBeUndefined();
  });

  it("does not read a JPEG cut short in its frame header", () => {
    expect(ofJpeg(jpeg(frame(30, 20)).slice(0, 10))).toBeUndefined();
  });
});
