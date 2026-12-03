import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

// `/buspass` shows V1 or V2 from the flags (ADR-0012), and never V2 when the
// flags cannot be read.

const query = vi.hoisted(() => ({
  data: undefined as Record<string, boolean> | undefined,
  isError: false,
}));
vi.mock("@/hooks/useFeatures", () => ({
  useFeatures: () => query,
}));
vi.mock("@/pages/BusPassPage", () => ({ default: () => <p>Bus Pass V1</p> }));
vi.mock("@/pages/BusPassV2Page", () => ({ default: () => <p>Bus Pass V2</p> }));

import BusPassRoute from "./BusPassRoute";

function renderRoute() {
  return render(
    <MemoryRouter initialEntries={["/buspass"]}>
      <Routes>
        <Route path="/" element={<h1>Home</h1>} />
        <Route path="/buspass" element={<BusPassRoute />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("BusPassRoute", () => {
  afterEach(() => {
    query.data = undefined;
    query.isError = false;
  });

  it.each([
    [
      "only V1 is on",
      { BusPass: true, BusPassV2: false, BusPassV2Default: false },
      "Bus Pass V1",
    ],
    [
      "V2 is on for testers only",
      { BusPass: true, BusPassV2: true, BusPassV2Default: false },
      "Bus Pass V1",
    ],
    [
      "V2 is the default",
      { BusPass: true, BusPassV2: true, BusPassV2Default: true },
      "Bus Pass V2",
    ],
    [
      "V1 is retired",
      { BusPass: false, BusPassV2: true, BusPassV2Default: false },
      "Bus Pass V2",
    ],
    [
      "V2 is the default but switched off",
      { BusPass: true, BusPassV2: false, BusPassV2Default: true },
      "Bus Pass V1",
    ],
  ])("shows the right version when %s", async (_, flags, shown) => {
    query.data = flags;
    const screen = await renderRoute();

    await expect.element(screen.getByText(shown)).toBeVisible();
  });

  it("shows V1 when the flags cannot be read", async () => {
    query.isError = true;
    const screen = await renderRoute();

    await expect.element(screen.getByText("Bus Pass V1")).toBeVisible();
  });

  it("sends the visitor home when both versions are off", async () => {
    query.data = { BusPass: false, BusPassV2: false, BusPassV2Default: true };
    const screen = await renderRoute();

    await expect
      .element(screen.getByRole("heading", { name: "Home" }))
      .toBeVisible();
  });

  it("shows nothing while the flags load", async () => {
    const screen = await renderRoute();

    expect(screen.container.textContent).toBe("");
  });
});
