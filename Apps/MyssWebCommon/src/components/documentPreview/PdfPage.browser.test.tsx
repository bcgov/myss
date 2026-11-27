import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { textPdf } from "../../testing/pdfFiles";
import DocumentPreview from "./DocumentPreview";

const RENDERERS = {
  // Throws as it starts, as a worker file that failed to load would.
  broken: "throw new Error('The renderer could not start.');",
  // Answers pdf.js's greeting with the wrong version, so pdf.js turns it away
  // and would draw in the page instead.
  refused: `
    self.onmessage = ({ data }) => {
      if (data?.action !== "Connect") return;
      self.postMessage({
        sourceName: data.data.sourceName,
        targetName: data.data.targetName,
        action: "ready",
        data: { testObj: new Uint8Array(), workerVersion: "0.0.0" },
      });
    };`,
};

const renderer = vi.hoisted(() => ({ script: "" }));

vi.mock("pdfjs-dist/build/pdf.renderer.min.mjs?worker", () => ({
  default: class StandInRenderer extends Worker {
    constructor() {
      const script = new Blob([renderer.script], { type: "text/javascript" });
      super(URL.createObjectURL(script));
      // The error a test provokes is expected, so it is not reported.
      this.addEventListener("error", (event) => event.preventDefault());
    }
  },
}));

function renderPdf() {
  return render(
    <div style={{ width: 600, height: 500 }}>
      <DocumentPreview
        fileName="pay.pdf"
        load={() => Promise.resolve(textPdf("First page"))}
        onClose={() => {}}
        alternative={<button type="button">Download pay.pdf</button>}
      />
    </div>,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("PDF page drawing", () => {
  it("refuses to draw in the page when pdf.js turns its renderer worker away", async () => {
    renderer.script = RENDERERS.refused;
    const canvas = CanvasRenderingContext2D.prototype;
    const drawing = ["fillText", "fill", "stroke", "drawImage", "putImageData"] as const;
    const spies = drawing.map((method) => vi.spyOn(canvas, method));
    const s = await renderPdf();

    await expect
      .element(s.getByRole("alert"), { timeout: 10_000 })
      .toHaveTextContent("The preview of pay.pdf could not be loaded.");
    await expect
      .element(s.getByRole("button", { name: "Download pay.pdf" }))
      .toBeVisible();
    // The page's own canvas code drew nothing from the file.
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });

  it("fails at once when the renderer worker cannot start", async () => {
    renderer.script = RENDERERS.broken;
    const s = await renderPdf();

    // Well inside pdf.js's own five seconds for a renderer to answer.
    await expect
      .element(s.getByRole("alert"), { timeout: 3_000 })
      .toHaveTextContent("The preview of pay.pdf could not be loaded.");
  });
});
