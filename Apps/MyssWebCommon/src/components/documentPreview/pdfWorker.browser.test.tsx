import { afterEach, describe, expect, it, vi } from "vitest";

import { textPdf } from "../../testing/pdfFiles";
import { openPdf } from "./pdfWorker";

// pdf.js's two workers are replaced by ones that run the scripts set here; an
// empty script never answers.
const worker = vi.hoisted(() => ({
  script: "",
  rendererScript: "",
  created: [] as Worker[],
}));

vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?worker", () => ({
  default: class TestWorker extends Worker {
    constructor() {
      const script = new Blob([worker.script], { type: "text/javascript" });
      super(URL.createObjectURL(script));
      worker.created.push(this);
      // The error a test provokes is expected, so it is not reported.
      this.addEventListener("error", (event) => event.preventDefault());
    }
  },
}));

vi.mock("pdfjs-dist/build/pdf.renderer.min.mjs?worker", () => ({
  default: class TestRenderer extends Worker {
    constructor() {
      const script = new Blob([worker.rendererScript], { type: "text/javascript" });
      super(URL.createObjectURL(script));
      worker.created.push(this);
      this.addEventListener("error", (event) => event.preventDefault());
    }
  },
}));

afterEach(() => {
  vi.restoreAllMocks();
  worker.script = "";
  worker.rendererScript = "";
  worker.created = [];
});

describe("openPdf", () => {
  it("fails to open, instead of waiting forever, when the worker stops with an error", async () => {
    worker.script = "throw new Error('The worker file could not run.');";
    const pdf = openPdf(textPdf("First page"));

    await expect(pdf.document).rejects.toThrow("pdf.js's worker stopped with an error.");
    pdf.close();
  });

  it("fails to open when the renderer worker stops with an error", async () => {
    worker.rendererScript = "throw new Error('The renderer file could not run.');";
    const pdf = openPdf(textPdf("First page"));

    await expect(pdf.document).rejects.toThrow("pdf.js's worker stopped with an error.");
    pdf.close();
  });

  it("ends both workers soon after the document closes, though the reader never answers", async () => {
    const terminate = vi.spyOn(Worker.prototype, "terminate");
    worker.created = [];
    const pdf = openPdf(textPdf("First page"));
    const settled = vi.fn();
    pdf.document.then(settled, settled);
    await new Promise((wait) => setTimeout(wait, 100));

    pdf.close();

    // An earlier test's workers may be ended meanwhile, so only these count.
    const ended = () =>
      worker.created.filter((w) => terminate.mock.contexts.includes(w)).length;
    expect(worker.created).toHaveLength(2);
    await expect.poll(ended, { timeout: 3_000 }).toBe(2);
    expect(settled).not.toHaveBeenCalled();
  });
});
