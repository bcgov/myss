import type { PDFWorker } from "pdfjs-dist";
import { describe, expect, it } from "vitest";

import { MAX_IMAGE_PIXELS } from "./imageSize";
import { documentOptions } from "./pdfOptions";

const ASSETS = "https://staff.example/pdfjs/";

describe("documentOptions", () => {
  const data = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);
  const worker = {} as PDFWorker;
  const options = documentOptions(data, worker, ASSETS);

  it("passes the document as bytes, never as an address", () => {
    expect(options.data).toBe(data);
    expect(options).not.toHaveProperty("url");
    expect(options).not.toHaveProperty("range");
  });

  it("keeps XFA forms off", () => {
    expect(options.enableXfa).toBe(false);
  });

  it("bounds the size of the images it decodes", () => {
    expect(options.maxImageSize).toBe(MAX_IMAGE_PIXELS);
    // A legal-size page scanned at 600 dpi still fits.
    expect(MAX_IMAGE_PIXELS).toBeGreaterThan(8.5 * 600 * (14 * 600));
  });

  it("leaves pdf.js's renderer worker on", () => {
    expect(options.disableWorkerRendering).toBe(false);
  });

  it("uses the worker it is given", () => {
    expect(options.worker).toBe(worker);
  });

  it("points pdf.js at the copied folders, each ending in a slash", () => {
    expect(options).toMatchObject({
      wasmUrl: `${ASSETS}wasm/`,
      standardFontDataUrl: `${ASSETS}standard_fonts/`,
      cMapUrl: `${ASSETS}cmaps/`,
      iccUrl: `${ASSETS}iccs/`,
    });
  });
});
