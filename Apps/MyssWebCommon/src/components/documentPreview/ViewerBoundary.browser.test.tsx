import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import ViewerBoundary from "./ViewerBoundary";

function BrokenViewer(): never {
  throw new Error("The viewer could not render.");
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ViewerBoundary", () => {
  it("shows the viewer when it renders", async () => {
    const onError = vi.fn();
    const s = await render(
      <ViewerBoundary onError={onError}>
        <p>Page one</p>
      </ViewerBoundary>,
    );

    await expect.element(s.getByText("Page one")).toBeVisible();
    expect(onError).not.toHaveBeenCalled();
  });

  it("hides a viewer that throws, reports it, and leaves the page working", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const onError = vi.fn();
    const s = await render(
      <main>
        <h1>Application</h1>
        <ViewerBoundary onError={onError}>
          <BrokenViewer />
        </ViewerBoundary>
      </main>,
    );

    await expect
      .element(s.getByRole("heading", { name: "Application" }))
      .toBeVisible();
    expect(onError).toHaveBeenCalledOnce();
  });
});
