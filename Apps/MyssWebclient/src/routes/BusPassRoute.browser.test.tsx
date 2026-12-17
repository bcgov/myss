import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

// `/buspass` is there while the BusPass flag is on, and shows V2 while BusPassV2
// is on too, otherwise V1 (ADR-0012). Never V2 when the flags cannot be read.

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
    ["only V1 is on", { BusPass: true, BusPassV2: false }, "Bus Pass V1"],
    ["both are on", { BusPass: true, BusPassV2: true }, "Bus Pass V2"],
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

  it.each([false, true])(
    "sends the visitor home when BusPass is off (V2 %s)",
    async (v2) => {
      query.data = { BusPass: false, BusPassV2: v2 };
      const screen = await renderRoute();

      await expect
        .element(screen.getByRole("heading", { name: "Home" }))
        .toBeVisible();
    },
  );

  it("shows nothing while the flags load", async () => {
    const screen = await renderRoute();

    expect(screen.container.textContent).toBe("");
  });
});
