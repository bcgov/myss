import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
import { MemoryRouter, Route, Routes } from "react-router";

import type { ApplicationSummaryPayload } from "@/api/intake";
import { paths } from "@/routes/paths";
import { loadPageStyles } from "@/testing/pageStyles";
import ServiceRequestsPage from "./ServiceRequestsPage";

const draft: ApplicationSummaryPayload = {
  id: "11111111-2222-3333-4444-555555555555",
  referenceNumber: "IA-11111111",
  status: "DRAFT",
  version: 2,
  formSpecId: "application-for-assistance",
  formSpecVersion: 3,
  createdAt: "2026-09-28T10:00:00Z",
  updatedAt: "2026-09-28T10:00:00Z",
  submittedAt: null,
};
const submitted: ApplicationSummaryPayload = {
  ...draft,
  id: "22222222-3333-4444-5555-666666666666",
  referenceNumber: "IA-22222222",
  status: "SUBMITTED",
  submittedAt: "2026-09-29T10:00:00Z",
};

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[paths.serviceRequests]}>
        <Routes>
          <Route
            path={paths.serviceRequests}
            element={<ServiceRequestsPage />}
          />
          <Route path={paths.afaServiceRequest} element={<p>AFA detail</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => vi.restoreAllMocks());

test("shows only owned AFA drafts and submissions with distinct actions", async () => {
  vi.spyOn(window, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith("/v1/forms/application-for-assistance/spec")) {
      return json(200, { payload: {} });
    }
    if (url.endsWith("/v1/intake/applications/afa") && !init?.method) {
      return json(200, { payload: [draft, submitted] });
    }
    throw new Error(`Unexpected fetch: ${url}`);
  });

  const screen = await renderPage();
  await expect
    .element(screen.getByRole("heading", { name: "Service Requests" }))
    .toBeVisible();
  await expect
    .element(screen.getByRole("link", { name: /Continue application/ }))
    .toHaveAttribute("href", `/service-requests/${draft.id}`);
  await expect
    .element(screen.getByRole("link", { name: /View application/ }))
    .toHaveAttribute("href", `/service-requests/${submitted.id}`);
  await expect
    .element(
      screen.getByRole("button", { name: "Start Application for Assistance" }),
    )
    .toBeVisible();
});

test("hides unpublished AFA forms from Service Requests", async () => {
  vi.spyOn(window, "fetch").mockImplementation(async (input) =>
    String(input).endsWith("/v1/forms/application-for-assistance/spec")
      ? json(404, {})
      : json(200, { payload: [] }),
  );
  const screen = await renderPage();
  await expect
    .element(screen.getByRole("heading", { name: "Service Requests" }))
    .toBeVisible();
  await expect
    .element(screen.getByText(/not available yet/))
    .not.toBeInTheDocument();
  await expect
    .element(screen.getByText(/no Application for Assistance requests yet/))
    .not.toBeInTheDocument();
  await expect
    .element(
      screen.getByRole("button", { name: "Start Application for Assistance" }),
    )
    .not.toBeInTheDocument();
  await expect
    .element(screen.getByRole("heading", { name: "Your current applications" }))
    .not.toBeInTheDocument();
});

test("does not mistake a content-engine error for an unpublished form", async () => {
  vi.spyOn(window, "fetch").mockImplementation(async (input) =>
    String(input).endsWith("/v1/forms/application-for-assistance/spec")
      ? json(502, { detail: "Content engine unavailable" })
      : json(200, { payload: [] }),
  );
  const screen = await renderPage();
  await expect
    .element(screen.getByRole("alert"))
    .toHaveTextContent(/Could not check available applications/);
  await expect
    .element(
      screen.getByRole("button", { name: "Start Application for Assistance" }),
    )
    .not.toBeInTheDocument();
});

test("starts an AFA and opens the detail page", async () => {
  const posts: string[] = [];
  vi.spyOn(window, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith("/v1/forms/application-for-assistance/spec")) {
      return json(200, { payload: {} });
    }
    if (
      url.endsWith("/v1/intake/applications/afa") &&
      init?.method === "POST"
    ) {
      posts.push(url);
      return json(201, { payload: draft });
    }
    return json(200, { payload: [] });
  });
  const screen = await renderPage();
  await screen
    .getByRole("button", { name: "Start Application for Assistance" })
    .click();
  await expect.element(screen.getByText("AFA detail")).toBeVisible();
  expect(posts).toHaveLength(1);
});

describe("layout", () => {
  let initial = { width: 0, height: 0 };

  beforeAll(loadPageStyles);

  beforeEach(() => {
    initial = { width: window.innerWidth, height: window.innerHeight };
  });

  afterEach(async () => {
    await page.viewport(initial.width, initial.height);
  });

  function stubOneDraft() {
    vi.spyOn(window, "fetch").mockImplementation(async (input) =>
      String(input).endsWith("/v1/forms/application-for-assistance/spec")
        ? json(200, { payload: {} })
        : json(200, { payload: [draft] }),
    );
  }

  // At 767, the widest phone, a wrapping row would keep the link beside the details.
  test.each([
    [320, 640],
    [767, 900],
  ])("puts a request's link under its details at %i pixels wide", async (width, height) => {
    await page.viewport(width, height);
    stubOneDraft();
    const screen = await renderPage();
    const link = screen.getByRole("link", { name: /Continue application/ });
    await expect.element(link).toBeVisible();

    const number = screen.getByText(/Request number/).element();
    expect(link.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(
      number.getBoundingClientRect().bottom,
    );
    const root = document.documentElement;
    expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
  });

  test("keeps a request's link beside its details on a desktop", async () => {
    await page.viewport(1280, 800);
    stubOneDraft();
    const screen = await renderPage();
    const link = screen.getByRole("link", { name: /Continue application/ });
    await expect.element(link).toBeVisible();

    const number = screen.getByText(/Request number/).element();
    expect(link.element().getBoundingClientRect().left).toBeGreaterThanOrEqual(
      number.getBoundingClientRect().right,
    );
    // MYSS-324's mobile changes stay on phones: Withdraw is still beside the
    // link, and the title keeps the theme's padding above it.
    const withdraw = screen.getByRole("button", {
      name: `Withdraw application ${draft.referenceNumber}`,
    });
    expect(
      withdraw.element().getBoundingClientRect().left,
    ).toBeGreaterThanOrEqual(link.element().getBoundingClientRect().right);
    const title = screen
      .getByRole("heading", { name: "Application for Assistance" })
      .element();
    expect(getComputedStyle(title).paddingTop).toBe("20px");
  });

  // MYSS-324: the status, the title and the actions 24px apart, the title
  // with no space of its own above it; Continue as the design system's link
  // button (40px tall, no side padding, underlined) above Withdraw, both
  // left-aligned, 16px apart (layout/margin/medium).
  test("spaces a request's card as the mobile design does", async () => {
    await page.viewport(375, 812);
    stubOneDraft();
    const screen = await renderPage();
    const link = screen.getByRole("link", { name: /Continue application/ });
    const withdraw = screen.getByRole("button", {
      name: `Withdraw application ${draft.referenceNumber}`,
    });
    await expect.element(withdraw).toBeVisible();

    const title = screen
      .getByRole("heading", { name: "Application for Assistance" })
      .element();
    const status = title.closest("li")!.firstElementChild!;
    expect(getComputedStyle(title).paddingTop).toBe("0px");
    expect(
      title.getBoundingClientRect().top - status.getBoundingClientRect().bottom,
    ).toBeCloseTo(24, 0);

    const linkBox = link.element().getBoundingClientRect();
    const withdrawBox = withdraw.element().getBoundingClientRect();
    expect(withdrawBox.top - linkBox.bottom).toBeCloseTo(16, 0);
    expect(withdrawBox.left).toBeCloseTo(linkBox.left, 0);
    expect(linkBox.height).toBeCloseTo(40, 0);
    const linkStyle = getComputedStyle(link.element());
    expect(linkStyle.paddingLeft).toBe("0px");
    expect(linkStyle.paddingRight).toBe("0px");
    expect(linkStyle.textDecorationLine).toBe("underline");
  });
});
