import { afterEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";

import { pngHeader } from "../../testing/imageFiles";
import DocumentPreview from "./DocumentPreview";

// A one-pixel PNG.
const PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

function png(type = "image/png") {
  const bytes = Uint8Array.from(atob(PNG_BASE64), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type });
}

// A PNG's signature and header followed by bytes no decoder accepts.
function brokenPng() {
  const bytes = [...pngHeader(1, 1), 1, 2, 3, 4];
  return new Blob([new Uint8Array(bytes)], { type: "image/png" });
}

function renderPreview(
  load: (signal: AbortSignal) => Promise<Blob>,
  fileName = "scan.png",
) {
  const onClose = vi.fn();
  const screen = render(
    <DocumentPreview
      fileName={fileName}
      load={load}
      onClose={onClose}
      alternative={<button type="button">Download {fileName}</button>}
    />,
  );
  return { screen, onClose };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("DocumentPreview", () => {
  it("says it is loading until the document arrives", async () => {
    let arrive: (blob: Blob) => void = () => {};
    const { screen } = renderPreview(
      () => new Promise<Blob>((resolve) => (arrive = resolve)),
    );
    const s = await screen;

    await expect.element(s.getByRole("status")).toHaveTextContent("Loading preview…");

    arrive(png());

    await expect
      .element(s.getByRole("img", { name: "Uploaded image: scan.png" }))
      .toBeVisible();
  });

  it("zooms an image and fits it back to the width", async () => {
    const { screen } = renderPreview(() => Promise.resolve(png()));
    const s = await screen;
    const image = s.getByRole("img", { name: "Uploaded image: scan.png" });
    await expect.element(image).toBeVisible();
    const fitted = image.element().getBoundingClientRect().width;

    await s.getByRole("button", { name: "Zoom in" }).click();

    await expect.element(s.getByRole("status")).toHaveTextContent(/^Zoom 125%$/);
    expect(image.element().getBoundingClientRect().width).toBeGreaterThan(fitted);

    await s.getByRole("button", { name: "Fit to width" }).click();

    await expect.element(s.getByRole("status")).toHaveTextContent(/^Zoom 100%$/);
    expect(image.element().getBoundingClientRect().width).toBe(fitted);
  });

  it("keeps the zoom between 50% and 300%", async () => {
    const { screen } = renderPreview(() => Promise.resolve(png()));
    const s = await screen;
    const zoomOut = s.getByRole("button", { name: "Zoom out" });
    const zoomIn = s.getByRole("button", { name: "Zoom in" });

    for (let i = 0; i < 4; i++) await zoomOut.click();
    await expect.element(s.getByRole("status")).toHaveTextContent(/^Zoom 50%$/);

    for (let i = 0; i < 12; i++) await zoomIn.click();
    await expect.element(s.getByRole("status")).toHaveTextContent(/^Zoom 300%$/);
  });

  it("lets the keyboard scroll a zoomed image", async () => {
    const { screen } = renderPreview(() => Promise.resolve(png()));
    const s = await screen;
    await expect.element(s.getByRole("img")).toBeVisible();
    for (let i = 0; i < 8; i++) {
      await s.getByRole("button", { name: "Zoom in" }).click();
    }
    const region = s.getByRole("region", { name: "scan.png" });

    region.element().focus();
    await userEvent.keyboard("{ArrowRight}");

    expect(document.activeElement).toBe(region.element());
    await expect.poll(() => region.element().scrollLeft).toBeGreaterThan(0);
  });

  it("shows an image whose stored type claims it is a PDF, with the type its bytes prove", async () => {
    const { screen } = renderPreview(
      () => Promise.resolve(png("application/pdf")),
      "scan.pdf",
    );
    const image = (await screen).getByRole("img", {
      name: "Uploaded image: scan.pdf",
    });
    await expect.element(image).toBeVisible();

    const shown = await (await fetch(image.element().getAttribute("src") ?? "")).blob();

    expect(shown.type).toBe("image/png");
  });

  it("does not preview a text file named as a PDF, and offers the alternative", async () => {
    const { screen } = renderPreview(
      () => Promise.resolve(new Blob(["Pay stub"], { type: "application/pdf" })),
      "notes.pdf",
    );
    const s = await screen;

    await expect
      .element(s.getByRole("status"))
      .toHaveTextContent("A preview is not available for notes.pdf.");
    await expect
      .element(s.getByRole("button", { name: "Download notes.pdf" }))
      .toBeVisible();
    await expect.element(s.getByRole("img")).not.toBeInTheDocument();
  });

  it("offers only the alternative for an image too large to preview", async () => {
    const create = vi.spyOn(URL, "createObjectURL");
    const { screen } = renderPreview(() =>
      Promise.resolve(new Blob([pngHeader(20_000, 20_000)], { type: "image/png" })),
    );
    const s = await screen;

    await expect
      .element(s.getByRole("status"))
      .toHaveTextContent("scan.png is too large to preview.");
    await expect
      .element(s.getByRole("button", { name: "Download scan.png" }))
      .toBeVisible();
    await expect.element(s.getByRole("img")).not.toBeInTheDocument();
    expect(s.getByRole("button", { name: "Zoom in" }).query()).toBeNull();
    expect(create).not.toHaveBeenCalled();
  });

  it("says the preview failed, and offers the alternative, when the fetch fails", async () => {
    const { screen } = renderPreview(() =>
      Promise.reject(new Error("Document download failed (404)")),
    );
    const s = await screen;

    await expect
      .element(s.getByRole("alert"))
      .toHaveTextContent("The preview of scan.png could not be loaded.");
    await expect
      .element(s.getByRole("button", { name: "Download scan.png" }))
      .toBeVisible();
  });

  it("says the preview failed when load throws before returning a promise", async () => {
    const { screen } = renderPreview(() => {
      throw new Error("No address for this document");
    });

    await expect
      .element((await screen).getByRole("alert"))
      .toHaveTextContent("The preview of scan.png could not be loaded.");
  });

  it("says the preview failed, and releases the image, when it cannot be decoded", async () => {
    const create = vi.spyOn(URL, "createObjectURL");
    const revoke = vi.spyOn(URL, "revokeObjectURL");
    const { screen } = renderPreview(() => Promise.resolve(brokenPng()));

    await expect
      .element((await screen).getByRole("alert"))
      .toHaveTextContent("The preview of scan.png could not be loaded.");
    expect(revoke).toHaveBeenCalledWith(create.mock.results[0]?.value);
  });

  it("calls onClose from the Close button", async () => {
    const { screen, onClose } = renderPreview(() => Promise.resolve(png()));

    await (await screen).getByRole("button", { name: "Close" }).click();

    expect(onClose).toHaveBeenCalledOnce();
  });

  it("fetches the document once, however often it re-renders", async () => {
    const first = vi.fn(() => Promise.resolve(png()));
    const second = vi.fn(() => Promise.resolve(png()));
    const s = await render(
      <DocumentPreview fileName="scan.png" load={first} onClose={() => {}} />,
    );
    await expect.element(s.getByRole("img")).toBeVisible();

    await s.rerender(
      <DocumentPreview fileName="scan.png" load={second} onClose={() => {}} />,
    );

    expect(first).toHaveBeenCalledOnce();
    expect(second).not.toHaveBeenCalled();
  });

  it("aborts the fetch and shows nothing when it closes before the document arrives", async () => {
    const create = vi.spyOn(URL, "createObjectURL");
    let arrive: (blob: Blob) => void = () => {};
    let received: AbortSignal | undefined;
    const s = await render(
      <DocumentPreview
        fileName="scan.png"
        load={(signal) => {
          received = signal;
          return new Promise<Blob>((resolve) => (arrive = resolve));
        }}
        onClose={() => {}}
      />,
    );

    await s.unmount();
    arrive(png());
    await new Promise((r) => setTimeout(r, 50));

    expect(received?.aborted).toBe(true);
    expect(create).not.toHaveBeenCalled();
  });

  it("releases the image's address when it closes", async () => {
    const revoke = vi.spyOn(URL, "revokeObjectURL");
    const s = await render(
      <DocumentPreview
        fileName="scan.png"
        load={() => Promise.resolve(png())}
        onClose={() => {}}
      />,
    );
    const image = s.getByRole("img");
    await expect.element(image).toBeVisible();
    const url = image.element().getAttribute("src");

    await s.unmount();

    expect(url).toMatch(/^blob:/);
    expect(revoke).toHaveBeenCalledWith(url);
  });
});
