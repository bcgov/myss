import type { getDocument, PDFWorker } from "pdfjs-dist";

type DocumentOptions = NonNullable<Parameters<typeof getDocument>[0]>;

/**
 * Pixels in the largest image drawn, enough for a legal-size page scanned at
 * 600 dpi. pdf.js leaves a larger one out of the page instead of decoding it
 * into the worker's memory.
 */
export const MAX_IMAGE_PIXELS = 2 ** 26;

/**
 * How pdf.js opens an uploaded document: from its bytes, never from an
 * address it could navigate to, with XFA forms off, images bounded in size,
 * and pages drawn in the renderer worker.
 *
 * @param assets Absolute address of the folder holding pdf.js's decoders,
 * fonts, character maps and colour profiles, ending in a slash.
 */
export function documentOptions(
  data: Uint8Array,
  worker: PDFWorker,
  assets: string,
): DocumentOptions {
  return {
    data,
    worker,
    enableXfa: false,
    maxImageSize: MAX_IMAGE_PIXELS,
    disableWorkerRendering: false,
    wasmUrl: `${assets}wasm/`,
    standardFontDataUrl: `${assets}standard_fonts/`,
    cMapUrl: `${assets}cmaps/`,
    iccUrl: `${assets}iccs/`,
  };
}
