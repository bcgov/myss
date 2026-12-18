import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { pngHeader } from "../../testing/imageFiles";
import { passwordPdf, textPdf, truncatedPdf } from "../../testing/pdfFiles";
import DocumentThumbnail from "./DocumentThumbnail";
import { THUMBNAIL_SLOTS, thumbnailSlotUse } from "./thumbnailSlots";

// pdf.js starts its workers and reads the file before the page is drawn.
const SLOW = { timeout: 10_000 };

// A one-pixel PNG.
const PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

function png() {
  return new Blob([Uint8Array.from(atob(PNG_BASE64), (c) => c.charCodeAt(0))]);
}

function renderThumbnail(load: (signal: AbortSignal) => Promise<Blob>) {
  return render(
    <div style={{ width: 120, height: 160 }}>
      <DocumentThumbnail fileName="pay.pdf" load={load} />
    </div>,
  );
}

function boxOf(s: Awaited<ReturnType<typeof renderThumbnail>>): HTMLElement {
  return s.container.querySelector<HTMLElement>("[data-file-name]")!;
}

describe("DocumentThumbnail", () => {
  it("opens only a few PDFs at once, and draws them all", async () => {
    const most = { inUse: 0 };
    const watch = setInterval(() => {
      most.inUse = Math.max(most.inUse, thumbnailSlotUse().inUse);
    }, 5);
    const s = await render(
      <div style={{ display: "flex", flexWrap: "wrap" }}>
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} style={{ width: 60, height: 80 }}>
            <DocumentThumbnail
              fileName={`pay-${i}.pdf`}
              load={() => Promise.resolve(textPdf(`Pay stub ${i}`))}
            />
          </div>
        ))}
      </div>,
    );
    const canvases = () =>
      [...s.container.querySelectorAll("canvas")].filter((c) => c.width > 0)
        .length;

    await expect.poll(canvases, { timeout: 20_000 }).toBe(6);
    clearInterval(watch);
    expect(most.inUse).toBeGreaterThan(0);
    expect(most.inUse).toBeLessThanOrEqual(THUMBNAIL_SLOTS);
    // A canvas is sized before its page is drawn, and the slot comes back
    // when the drawing ends, so the last one may still be held here.
    await expect.poll(thumbnailSlotUse, SLOW).toEqual({ inUse: 0, waiting: 0 });
  });

  it("gives slots back and leaves the queue when thumbnails unmount mid-load", async () => {
    const s = await render(
      <div style={{ display: "flex", flexWrap: "wrap" }}>
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} style={{ width: 60, height: 80 }}>
            <DocumentThumbnail
              fileName={`gone-${i}.pdf`}
              load={() => Promise.resolve(textPdf(`Gone ${i}`))}
            />
          </div>
        ))}
      </div>,
    );
    await expect
      .poll(() => thumbnailSlotUse().waiting, SLOW)
      .toBeGreaterThan(0);

    await s.unmount();

    expect(thumbnailSlotUse()).toEqual({ inUse: 0, waiting: 0 });
  });

  it("shows an image, hidden from assistive technology", async () => {
    const s = await renderThumbnail(() => Promise.resolve(png()));
    const box = boxOf(s);
    expect(box.getAttribute("aria-hidden")).toBe("true");
    await expect.poll(() => box.querySelector("img")?.complete).toBe(true);
    expect(box.querySelector("img")?.getAttribute("alt")).toBe("");
    expect(box.querySelector("img")?.src).toMatch(/^blob:/);
  });

  it("draws a PDF's first page", async () => {
    const s = await renderThumbnail(() => Promise.resolve(textPdf("Pay stub")));
    await expect
      .poll(() => boxOf(s).querySelector("canvas")?.width ?? 0, SLOW)
      .toBeGreaterThan(0);
    expect(boxOf(s).textContent).toBe("");
  });

  it("shows a placeholder while it loads", async () => {
    const s = await renderThumbnail(() => new Promise<Blob>(() => {}));
    await expect
      .poll(() => boxOf(s).querySelector("[data-state=loading]"))
      .not.toBeNull();
    expect(boxOf(s).textContent).toBe("");
  });

  it("loads only once it comes near the view, and only once", async () => {
    const load = vi.fn(() => Promise.resolve(png()));
    const s = await render(
      <div data-testid="scroller" style={{ height: 200, overflow: "auto" }}>
        <div style={{ height: 3000 }} />
        <div style={{ width: 120, height: 160 }}>
          <DocumentThumbnail fileName="scan.png" load={load} />
        </div>
      </div>,
    );
    await new Promise((settle) => setTimeout(settle, 200));
    expect(load).not.toHaveBeenCalled();

    const scroller = s.getByTestId("scroller").element();
    scroller.scrollTop = scroller.scrollHeight;
    await expect.poll(() => load.mock.calls.length).toBe(1);

    scroller.scrollTop = 0;
    await new Promise((settle) => setTimeout(settle, 100));
    scroller.scrollTop = scroller.scrollHeight;
    await new Promise((settle) => setTimeout(settle, 200));
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("aborts the load when it is removed", async () => {
    let signal: AbortSignal | undefined;
    const s = await renderThumbnail((given) => {
      signal = given;
      return new Promise<Blob>(() => {});
    });
    await expect.poll(() => signal).toBeDefined();
    expect(signal?.aborted).toBe(false);

    await s.unmount();

    expect(signal?.aborted).toBe(true);
  });

  it("releases the image's address when it is removed", async () => {
    const revoke = vi.spyOn(URL, "revokeObjectURL");
    const s = await renderThumbnail(() => Promise.resolve(png()));
    await expect.poll(() => boxOf(s).querySelector("img")).not.toBeNull();
    const url = boxOf(s).querySelector("img")!.src;

    await s.unmount();

    expect(revoke).toHaveBeenCalledWith(url);
    revoke.mockRestore();
  });

  const unshown: [string, () => Promise<Blob>][] = [
    ["an unsupported file", () => Promise.resolve(new Blob(["plain text"]))],
    [
      "an image too large to preview",
      () => Promise.resolve(new Blob([pngHeader(100_000, 100_000)])),
    ],
    [
      "an image no decoder accepts",
      () => Promise.resolve(new Blob([pngHeader(1, 1)])),
    ],
    ["a password-protected PDF", () => Promise.resolve(passwordPdf())],
    ["a damaged PDF", () => Promise.resolve(truncatedPdf())],
    ["a load that fails", () => Promise.reject(new Error("offline"))],
    [
      "a load that throws",
      () => {
        throw new Error("offline");
      },
    ],
  ];

  it.each(unshown)("says No preview for %s", async (_, load) => {
    const s = await renderThumbnail(load);
    await expect.poll(() => boxOf(s).textContent, SLOW).toBe("No preview");
    expect(boxOf(s).querySelector("canvas, img")).toBeNull();
  });
});
