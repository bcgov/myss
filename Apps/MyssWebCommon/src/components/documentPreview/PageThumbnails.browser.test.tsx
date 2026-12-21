import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";

import { pngHeader } from "../../testing/imageFiles";
import { longPdf, textPdf } from "../../testing/pdfFiles";
import DocumentPreview from "./DocumentPreview";

// pdf.js starts its worker and reads the file before the first page shows.
const SLOW = { timeout: 10_000 };

const THREE_PAGES = ["First page", "Second page", "Third page"];

// A one-pixel PNG.
const PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

function png() {
  return new Blob([Uint8Array.from(atob(PNG_BASE64), (c) => c.charCodeAt(0))]);
}

function renderFile(file: Blob, pageThumbnails = true, width = 600) {
  return render(
    <div style={{ width, height: 500 }}>
      <DocumentPreview
        fileName="pay.pdf"
        load={() => Promise.resolve(file)}
        onClose={() => {}}
        pageThumbnails={pageThumbnails}
      />
    </div>,
  );
}

type Screen = Awaited<ReturnType<typeof renderFile>>;

async function stripOf(s: Screen) {
  const strip = s.getByRole("navigation", { name: "Pages" });
  await expect.element(strip, SLOW).toBeInTheDocument();
  return strip;
}

function thumbnail(s: Screen, page: number) {
  return s.getByRole("button", { name: `Page ${page}`, exact: true });
}

function drawn(s: Screen, page: number): number {
  const canvas = thumbnail(s, page).element().querySelector("canvas");
  return canvas?.width ?? 0;
}

async function shownPdf(s: Screen) {
  await expect.element(s.getByText(/^Page 1 of/), SLOW).toBeVisible();
}

describe("Page thumbnails", () => {
  it("are not shown unless asked for", async () => {
    const s = await renderFile(textPdf(...THREE_PAGES), false);
    await shownPdf(s);
    expect(s.getByRole("navigation", { name: "Pages" }).query()).toBeNull();
  });

  it("are not shown for a PDF of one page", async () => {
    const s = await renderFile(textPdf("Only page"));
    await expect.element(s.getByText("Page 1 of 1"), SLOW).toBeVisible();
    expect(s.getByRole("navigation", { name: "Pages" }).query()).toBeNull();
  });

  it("are not shown for an image", async () => {
    const s = await renderFile(png());
    await expect.element(s.getByRole("img"), SLOW).toBeVisible();
    expect(s.getByRole("navigation", { name: "Pages" }).query()).toBeNull();
  });

  it("show every page, mark the current one, and go to a page when selected", async () => {
    const s = await renderFile(textPdf(...THREE_PAGES));
    await stripOf(s);
    await expect.element(thumbnail(s, 1)).toHaveAttribute("aria-current", "page");
    await expect.element(thumbnail(s, 3)).not.toHaveAttribute("aria-current");

    await thumbnail(s, 3).click();

    await expect.element(s.getByText("Page 3 of 3")).toBeVisible();
    await expect.element(thumbnail(s, 3)).toHaveAttribute("aria-current", "page");
    await expect.element(thumbnail(s, 1)).not.toHaveAttribute("aria-current");
  });

  it("are one tab stop, moved along by the arrow keys, Home and End", async () => {
    const s = await renderFile(textPdf(...THREE_PAGES));
    await stripOf(s);
    await expect.element(thumbnail(s, 1)).toHaveAttribute("tabindex", "0");
    await expect.element(thumbnail(s, 2)).toHaveAttribute("tabindex", "-1");
    (thumbnail(s, 1).element() as HTMLElement).focus();

    await userEvent.keyboard("{ArrowDown}");
    await expect.element(thumbnail(s, 2)).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect.element(s.getByText("Page 2 of 3")).toBeVisible();
    await expect.element(thumbnail(s, 2)).toHaveAttribute("aria-current", "page");

    await userEvent.keyboard("{End}");
    await expect.element(thumbnail(s, 3)).toHaveFocus();
    await userEvent.keyboard("{Home}");
    await expect.element(thumbnail(s, 1)).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}");
    await expect.element(thumbnail(s, 1)).toHaveFocus();
    await userEvent.keyboard(" ");
    await expect.element(s.getByText("Page 1 of 3")).toBeVisible();
  });

  it("follow the page as the reader scrolls", async () => {
    const s = await renderFile(longPdf(40));
    await stripOf(s);
    const region = s.getByRole("region", { name: "pay.pdf" }).element();
    // Pages are laid out once the space for them has been measured.
    await expect
      .poll(() => {
        region.scrollTop = region.scrollHeight;
        return thumbnail(s, 40).element().getAttribute("aria-current");
      }, SLOW)
      .toBe("page");
    const list = thumbnail(s, 40).element().closest("ol")!.getBoundingClientRect();
    const last = thumbnail(s, 40).element().getBoundingClientRect();
    expect(last.bottom).toBeLessThanOrEqual(list.bottom + 1);
  });

  it("draw only the thumbnails near the view", async () => {
    const s = await renderFile(longPdf(200));
    await stripOf(s);
    await expect.poll(() => drawn(s, 1), SLOW).toBeGreaterThan(0);
    expect(drawn(s, 200)).toBe(0);

    await thumbnail(s, 200).click();

    await expect.poll(() => drawn(s, 200), SLOW).toBeGreaterThan(0);
    await expect.poll(() => drawn(s, 1)).toBe(0);
  });

  it("move above the pages in a narrow pane", async () => {
    const s = await renderFile(textPdf(...THREE_PAGES), true, 320);
    const strip = (await stripOf(s)).element().getBoundingClientRect();
    const region = s.getByRole("region", { name: "pay.pdf" }).element().getBoundingClientRect();
    expect(strip.bottom).toBeLessThanOrEqual(region.top);
    expect(region.width).toBeGreaterThan(250);
  });

  it("never replace a whole-preview notice with a strip", async () => {
    // An image too large to preview is refused before pdf.js, so this checks
    // only that a strip never replaces a whole-preview notice.
    const s = await renderFile(new Blob([pngHeader(100_000, 100_000)]));
    await expect.element(s.getByText("pay.pdf is too large to preview."), SLOW).toBeVisible();
    expect(s.getByRole("navigation", { name: "Pages" }).query()).toBeNull();
  });
});
