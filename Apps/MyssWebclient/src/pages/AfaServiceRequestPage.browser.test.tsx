import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import { render } from "vitest-browser-react";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest";
import { page, type Locator } from "vitest/browser";

import type { FormSpecPayload } from "@/api/forms";
import type { ApplicationPayload } from "@/api/intake";
import { paths } from "@/routes/paths";
import { loadPageStyles } from "@/testing/pageStyles";
import { registerBcgovComponents } from "@myss/formio";
import AfaServiceRequestPage from "./AfaServiceRequestPage";
import ApplicationPage from "./ApplicationPage";

// The AFA page shows Withdraw as the dashboard's application page does: at
// the button's own width, with the same space above and below it.

registerBcgovComponents();

const ID = "11111111-2222-3333-4444-555555555555";

const application: ApplicationPayload = {
  id: ID,
  referenceNumber: "IA-11111111",
  status: "DRAFT",
  version: 1,
  formSpecId: "application-for-assistance",
  formSpecVersion: 1,
  answers: {},
  createdAt: "2026-09-28T10:00:00Z",
  updatedAt: "2026-09-28T10:00:00Z",
  submittedAt: null,
  spec: {
    formSpecId: "application-for-assistance",
    version: 1,
    title: "Application for Assistance",
    spec: {
      display: "form",
      components: [
        { type: "textfield", key: "firstName", label: "First name", input: true },
      ],
    },
  } as unknown as FormSpecPayload,
};

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function stubApi() {
  vi.spyOn(window, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith("/v1/features")) {
      return json(200, { payload: { Attachments: true } });
    }
    if (url.endsWith(`/attachments`)) return json(200, { payload: [] });
    if (url.endsWith(`/applications/afa/${ID}`) || url.endsWith(`/applications/${ID}`)) {
      return json(200, { payload: application });
    }
    throw new Error(`Unexpected fetch in test: ${url}`);
  });
}

/** Both pages at once, each with its own router, so one render measures both. */
function renderBoth() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const routes = (
    <Routes>
      <Route path={paths.afaServiceRequest} element={<AfaServiceRequestPage />} />
      <Route path={paths.application} element={<ApplicationPage />} />
    </Routes>
  );
  return render(
    <QueryClientProvider client={queryClient}>
      <div data-testid="afa">
        <MemoryRouter initialEntries={[`/service-requests/${ID}`]}>
          {routes}
        </MemoryRouter>
      </div>
      <div data-testid="dashboard">
        <MemoryRouter initialEntries={[`/applications/${ID}`]}>
          {routes}
        </MemoryRouter>
      </div>
    </QueryClientProvider>,
  );
}

interface Measures {
  /** The Withdraw button's width, and the width it would have if stretched. */
  width: number;
  available: number;
  /** From the bottom of the page title to the top of Withdraw. */
  above: number;
  /** From the bottom of Withdraw to the top of "Supporting documents". */
  below: number;
}

async function measure(within: Locator): Promise<Measures> {
  const withdraw = within.getByRole("button", { name: /Withdraw application/ });
  const documents = within.getByRole("heading", { name: "Supporting documents" });
  await expect.element(withdraw).toBeVisible();
  await expect.element(documents).toBeVisible();

  const button = withdraw.element().getBoundingClientRect();
  const title = within.getByRole("heading", { level: 1 }).element().getBoundingClientRect();
  const heading = documents.element().getBoundingClientRect();
  const parent = withdraw.element().parentElement!.getBoundingClientRect();
  return {
    width: button.width,
    available: parent.width,
    above: button.top - title.bottom,
    below: heading.top - button.bottom,
  };
}

async function measureBoth() {
  stubApi();
  const screen = await renderBoth();
  return {
    afa: await measure(screen.getByTestId("afa")),
    dashboard: await measure(screen.getByTestId("dashboard")),
  };
}

describe("Withdraw on the AFA page", () => {
  let initial = { width: 0, height: 0 };

  beforeAll(loadPageStyles);

  beforeEach(() => {
    initial = { width: window.innerWidth, height: window.innerHeight };
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await page.viewport(initial.width, initial.height);
  });

  test("matches the application page's size and spacing on a phone", async () => {
    await page.viewport(375, 667);
    const { afa, dashboard } = await measureBoth();

    expect(afa.width).toBeLessThan(afa.available);
    expect(afa.width).toBeCloseTo(dashboard.width, 0);
    // 24px under the title (MYSS-324).
    expect(afa.above).toBeCloseTo(24, 0);
    expect(afa.above).toBeCloseTo(dashboard.above, 0);
    expect(afa.below).toBeCloseTo(dashboard.below, 0);
  });

  test("keeps the button at its own width on a desktop", async () => {
    await page.viewport(1280, 800);
    const { afa, dashboard } = await measureBoth();

    expect(afa.width).toBeLessThan(afa.available);
    expect(afa.width).toBeCloseTo(dashboard.width, 0);
    expect(afa.below).toBeCloseTo(dashboard.below, 0);
  });
});
