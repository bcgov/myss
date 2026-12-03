import { GlobalWorkerOptions } from "pdfjs-dist";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import {
  jpxPdf,
  longPdf,
  noTextPdf,
  passwordPdf,
  scriptPdf,
  tallPdf,
  textPdf,
  truncatedPdf,
} from "../../testing/pdfFiles";
import DocumentPreview from "./DocumentPreview";
import { MAX_PAGES } from "./PdfPreview";

// pdf.js starts its worker and reads the file before the first page shows.
const SLOW = { timeout: 10_000 };

// Most test files' pages are US Letter: 612 by 792 PDF units.
const PAGE_WIDTH = 612;

const THREE_PAGES = ["First page", "Second page", "Third page"];

function renderPdf(file: Blob, fileName = "pay.pdf", height = 500) {
  return render(
    <div style={{ width: 600, height }}>
      <DocumentPreview
        fileName={fileName}
        load={() => Promise.resolve(file)}
        onClose={() => {}}
        alternative={<button type="button">Download {fileName}</button>}
      />
    </div>,
  );
}

type Screen = Awaited<ReturnType<typeof renderPdf>>;

// The scroll region appears once pdf.js has been loaded.
async function regionOf(s: Screen, fileName = "pay.pdf"): Promise<HTMLElement> {
  const region = s.getByRole("region", { name: fileName });
  await expect.element(region, SLOW).toBeInTheDocument();
  return region.element() as HTMLElement;
}

// Pages are laid out once the space for them has been measured.
async function pagesOf(s: Screen, pageCount: number): Promise<HTMLElement> {
  const region = await regionOf(s);
  await expect
    .poll(() => region.querySelector(`[data-page="${pageCount}"]`)?.clientHeight, SLOW)
    .toBeGreaterThan(0);
  return region;
}

function pageOf(region: Element, page: number): HTMLElement | null {
  return region.querySelector<HTMLElement>(`[data-page="${page}"]`);
}

function canvasOf(region: Element, page = 1): HTMLCanvasElement | null {
  return pageOf(region, page)?.querySelector("canvas") ?? null;
}

/** Where a page starts in the scroll region, as `scrollTop` would show it. */
function topOf(region: Element, page: number): number {
  return (pageOf(region, page)?.offsetTop ?? 0) - (pageOf(region, 1)?.offsetTop ?? 0);
}

/**
 * The colour drawn on page 1 at a point given in PDF units from the page's
 * top left, once that point has been painted.
 */
function colourAt(region: Element, x: number, y: number) {
  const canvas = canvasOf(region);
  if (!canvas || canvas.width === 0) return undefined;
  const scale = canvas.width / PAGE_WIDTH;
  const [r, g, b, a] = canvas
    .getContext("2d")!
    .getImageData(Math.floor(x * scale), Math.floor(y * scale), 1, 1).data;
  return a === 255 ? { r, g, b } : undefined;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("PDF preview", () => {
  it("moves between pages with the page buttons and shows where it is", async () => {
    const s = await renderPdf(textPdf(...THREE_PAGES));
    const region = await pagesOf(s, 3);

    await expect.element(s.getByText("Page 1 of 3"), SLOW).toBeVisible();

    await s.getByRole("button", { name: "Next page" }).click();

    await expect.element(s.getByText("Page 2 of 3")).toBeVisible();
    expect(region.scrollTop).toBe(topOf(region, 2));

    await s.getByRole("button", { name: "Previous page" }).click();

    await expect.element(s.getByText("Page 1 of 3")).toBeVisible();
    expect(region.scrollTop).toBe(0);
  });

  it("leaves the view where it is when Next page is pressed on the last page", async () => {
    const s = await renderPdf(textPdf(...THREE_PAGES));
    const region = await pagesOf(s, 3);
    await expect.element(s.getByText("Page 1 of 3"), SLOW).toBeVisible();
    region.scrollTop = region.scrollHeight - region.clientHeight;
    await expect.element(s.getByText("Page 3 of 3")).toBeVisible();
    const bottom = region.scrollTop;
    expect(bottom).toBeGreaterThan(topOf(region, 3));

    await s.getByRole("button", { name: "Next page" }).click();

    await new Promise((settle) => setTimeout(settle, 200));
    expect(region.scrollTop).toBe(bottom);
    await expect.element(s.getByText("Page 3 of 3")).toBeVisible();
  });

  it("shows the page scrolled into view", async () => {
    const s = await renderPdf(textPdf(...THREE_PAGES));
    const region = await pagesOf(s, 3);
    await expect.element(s.getByText("Page 1 of 3"), SLOW).toBeVisible();

    region.scrollTop = topOf(region, 3);

    await expect.element(s.getByText("Page 3 of 3")).toBeVisible();
  });

  it("keeps the page asked for when the last pages both fit in the view", async () => {
    const s = await renderPdf(textPdf(...THREE_PAGES), "pay.pdf", 1000);
    const region = await pagesOf(s, 3);
    await expect.element(s.getByText("Page 1 of 3"), SLOW).toBeVisible();
    for (let i = 0; i < 2; i++) {
      await s.getByRole("button", { name: "Zoom out" }).click();
    }
    region.scrollTop = 100;
    await expect.element(s.getByText("Page 2 of 3")).toBeVisible();

    await s.getByRole("button", { name: "Next page" }).click();

    await expect.element(s.getByText("Page 3 of 3")).toBeVisible();
    // Pages 2 and 3 are both whole in the view at the bottom.
    expect(region.scrollTop).toBe(region.scrollHeight - region.clientHeight);
    await new Promise((settle) => setTimeout(settle, 200));
    await expect.element(s.getByText("Page 3 of 3")).toBeVisible();
  });

  it("widens the pages when zoomed in", async () => {
    const s = await renderPdf(textPdf("First page"));
    const region = await regionOf(s);
    const width = () => canvasOf(region)?.getBoundingClientRect().width ?? 0;
    await expect.poll(width, SLOW).toBeGreaterThan(0);
    const fitted = width();

    await s.getByRole("button", { name: "Zoom in" }).click();

    await expect.element(s.getByText("Zoom 125%")).toBeInTheDocument();
    await expect.poll(() => width() / fitted, SLOW).toBeCloseTo(1.25, 1);
  });

  it("keeps the same page in view when the zoom changes", async () => {
    const s = await renderPdf(textPdf(...THREE_PAGES));
    const region = await pagesOf(s, 3);
    await expect.element(s.getByText("Page 1 of 3"), SLOW).toBeVisible();
    await s.getByRole("button", { name: "Next page" }).click();
    await expect.element(s.getByText("Page 2 of 3")).toBeVisible();

    await s.getByRole("button", { name: "Zoom in" }).click();
    await expect.element(s.getByText("Zoom 125%")).toBeInTheDocument();

    expect(Math.abs(region.scrollTop - topOf(region, 2))).toBeLessThanOrEqual(1);
    await expect.element(s.getByText("Page 2 of 3")).toBeVisible();
  });

  it("lays the text over the drawn text at every zoom, and keeps a selection see-through", async () => {
    const s = await renderPdf(textPdf("Gross pay 1,090.00"));
    const region = await regionOf(s);
    const text = s.getByText("Gross pay 1,090.00");
    await expect.element(text, SLOW).toBeInTheDocument();
    // In PDF units: the text starts 72 from the left and is 24 high.
    const placement = () => {
      const page = pageOf(region, 1)!.getBoundingClientRect();
      const span = text.element().getBoundingClientRect();
      const scale = page.width / PAGE_WIDTH;
      return { left: (span.left - page.left) / scale, height: span.height / scale };
    };

    expect(placement().left).toBeCloseTo(72, 0);
    expect(Math.abs(placement().height - 24)).toBeLessThan(3);

    await s.getByRole("button", { name: "Zoom in" }).click();
    await expect.element(s.getByText("Zoom 125%")).toBeInTheDocument();

    expect(placement().left).toBeCloseTo(72, 0);
    expect(Math.abs(placement().height - 24)).toBeLessThan(3);
    const selection = getComputedStyle(text.element(), "::selection");
    expect(selection.color).toBe("rgba(0, 0, 0, 0)");
    expect(selection.backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
    expect(s.getByText(/has no text/).query()).toBeNull();
  });

  it("clears a page that leaves the view, and keeps its text", async () => {
    const s = await renderPdf(textPdf(...THREE_PAGES));
    const region = await pagesOf(s, 3);
    await expect.poll(() => canvasOf(region)?.width ?? 0, SLOW).toBeGreaterThan(0);

    for (let i = 0; i < 2; i++) {
      await s.getByRole("button", { name: "Next page" }).click();
    }

    await expect.element(s.getByText("Page 3 of 3")).toBeVisible();
    await expect.poll(() => canvasOf(region)?.width, SLOW).toBe(0);
    await expect
      .poll(() => canvasOf(region, 3)?.width ?? 0, SLOW)
      .toBeGreaterThan(0);
    await expect.element(s.getByText("First page")).toBeInTheDocument();
  });

  it("draws an image stored as JPEG 2000, which needs the decoder files", async () => {
    const s = await renderPdf(jpxPdf(), "scan.pdf");
    const region = await regionOf(s, "scan.pdf");

    // The middle of the image, then a point outside it.
    await expect
      .poll(() => colourAt(region, 172, 172)?.r, SLOW)
      .toSatisfy((r) => r !== undefined && Math.abs(r - 128) < 16);
    expect(colourAt(region, 400, 400)).toEqual({ r: 255, g: 255, b: 255 });
  });

  it("draws a page far taller than wide on a canvas browsers accept", async () => {
    const s = await renderPdf(tallPdf(), "tall.pdf");
    const region = await regionOf(s, "tall.pdf");

    await expect.poll(() => canvasOf(region)?.height ?? 0, SLOW).toBeGreaterThan(0);
    expect(canvasOf(region)!.height).toBeLessThanOrEqual(32_767);
    expect(s.getByRole("alert").query()).toBeNull();
  });

  it("opens a PDF with JavaScript actions and runs none of them", async () => {
    const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
    const s = await renderPdf(scriptPdf());
    const text = s.getByText("Has a script");
    await expect.element(text, SLOW).toBeInTheDocument();

    await text.click();

    expect(window).not.toHaveProperty("pdfScriptRan");
    expect(alert).not.toHaveBeenCalled();
    // Without an annotation layer the link is not there to follow.
    expect((await regionOf(s)).querySelector("a")).toBeNull();
  });

  it("says a page has no text for a screen reader, and still draws it", async () => {
    const s = await renderPdf(noTextPdf(), "scan.pdf");
    const region = await regionOf(s, "scan.pdf");

    await expect
      .element(
        s.getByText(
          "Part of scan.pdf has no text, so a screen reader cannot read all of it.",
        ),
        SLOW,
      )
      .toBeVisible();
    await expect
      .element(s.getByRole("button", { name: "Download scan.pdf" }))
      .toBeVisible();
    await expect
      .poll(() => colourAt(region, 172, 172), SLOW)
      .toEqual({ r: 0, g: 0, b: 255 });
  });

  it("says the preview failed, and offers the alternative, for a damaged PDF", async () => {
    const s = await renderPdf(truncatedPdf(), "cut.pdf");

    await expect
      .element(s.getByRole("alert"), SLOW)
      .toHaveTextContent("The preview of cut.pdf could not be loaded.");
    await expect
      .element(s.getByRole("button", { name: "Download cut.pdf" }))
      .toBeVisible();
  });

  it("says a password-protected PDF cannot be previewed, and offers the alternative", async () => {
    const s = await renderPdf(passwordPdf(), "locked.pdf");

    await expect
      .element(s.getByRole("status"), SLOW)
      .toHaveTextContent(
        "locked.pdf is protected by a password, so a preview is not available.",
      );
    await expect
      .element(s.getByRole("button", { name: "Download locked.pdf" }))
      .toBeVisible();
  });

  it("offers only the alternative for a PDF with too many pages", async () => {
    const s = await renderPdf(longPdf(MAX_PAGES + 1), "statements.pdf");

    await expect
      .element(s.getByRole("status"), SLOW)
      .toHaveTextContent("statements.pdf has too many pages to preview.");
    await expect
      .element(s.getByRole("button", { name: "Download statements.pdf" }))
      .toBeVisible();
    expect(s.getByRole("region").query()).toBeNull();
  });

  it("ends pdf.js's workers, and releases the document's fonts, when it closes", async () => {
    const terminate = vi.spyOn(Worker.prototype, "terminate");
    // An earlier test's document may be released meanwhile, so only this
    // test's workers and fonts count.
    const created: Worker[] = [];
    vi.stubGlobal(
      "Worker",
      class extends Worker {
        constructor(...args: ConstructorParameters<typeof Worker>) {
          super(...args);
          created.push(this);
        }
      },
    );
    const fontsBefore = new Set(document.fonts);
    const added = () => [...document.fonts].filter((face) => !fontsBefore.has(face));
    const s = await renderPdf(textPdf("First page"));
    await expect.element(s.getByText("Page 1 of 1"), SLOW).toBeVisible();
    await expect.poll(() => added().length, SLOW).toBeGreaterThan(0);
    const fonts = added();
    // The renderer is not left where another document would be given it.
    expect(GlobalWorkerOptions.rendererPorts).toHaveLength(0);

    await s.unmount();

    // One worker reads the file and one draws it.
    expect(created).toHaveLength(2);
    await expect
      .poll(() => created.filter((w) => terminate.mock.contexts.includes(w)).length, SLOW)
      .toBe(2);
    expect(fonts.filter((face) => document.fonts.has(face))).toHaveLength(0);
  });
});
