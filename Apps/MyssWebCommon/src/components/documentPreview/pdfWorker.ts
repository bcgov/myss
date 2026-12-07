import {
  getDocument,
  GlobalWorkerOptions,
  PDFWorker,
  type PDFDocumentLoadingTask,
  type PDFDocumentProxy,
} from "pdfjs-dist";
// Both built as classic .js workers: the apps' web servers send .mjs files
// with a type that browsers refuse for a module worker.
import PdfJsRenderer from "pdfjs-dist/build/pdf.renderer.min.mjs?worker";
import PdfJsWorker from "pdfjs-dist/build/pdf.worker.min.mjs?worker";

import { documentOptions } from "./pdfOptions";

// Where each app's build puts pdf.js's run-time files (pdfjsAssets.ts).
const ASSETS = "/pdfjs/";

// How long a closing document's workers may take to confirm, so that pdf.js
// can release the document's fonts, before they are ended anyway.
const CLOSE_WAIT_MS = 1500;

export interface OpenedPdf {
  document: Promise<PDFDocumentProxy>;
  /** Ends the document and its workers. */
  close: () => void;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Opens a PDF with two workers of its own: one reads the file, the other draws
 * its pages, so that neither runs in the page. Closing it stops any work still
 * in progress, even on a file built never to finish.
 */
export function openPdf(blob: Blob): OpenedPdf {
  const port = new PdfJsWorker();
  const renderer = new PdfJsRenderer();
  const worker = PDFWorker.create({ port });
  let task: PDFDocumentLoadingTask | undefined;
  let closed = false;

  // pdf.js would miss a worker file that fails to load: it never listens to the
  // reading worker, and listens to the renderer only after the file is read.
  const failed = new Promise<never>((_, reject) => {
    for (const started of [port, renderer]) {
      started.addEventListener(
        "error",
        () => reject(new Error("pdf.js's worker stopped with an error.")),
        { once: true },
      );
    }
  });
  const opened = blob.arrayBuffer().then((buffer) => {
    if (closed) throw new Error("The document was closed while it was read.");
    // pdf.js takes the document's renderer from this list as it opens it. The
    // list is emptied afterwards, so no later document is given this renderer
    // once it has been ended.
    GlobalWorkerOptions.rendererPorts = [renderer];
    try {
      task = getDocument(
        documentOptions(
          new Uint8Array(buffer),
          worker,
          new URL(ASSETS, document.baseURI).href,
        ),
      );
      return task.promise;
    } finally {
      GlobalWorkerOptions.rendererPorts = [];
    }
  });

  return {
    document: Promise.race([opened, failed]),
    close() {
      closed = true;
      const destroyed = task
        ? task.destroy().catch(() => {})
        : Promise.resolve();
      void Promise.race([destroyed, delay(CLOSE_WAIT_MS)]).then(() => {
        worker.destroy();
        port.terminate();
        renderer.terminate();
      });
    },
  };
}
