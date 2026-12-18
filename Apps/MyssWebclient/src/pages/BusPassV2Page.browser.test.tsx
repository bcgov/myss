import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { render } from "vitest-browser-react";
import { afterEach, expect, test, vi } from "vitest";

import BusPassV2Page from "@/pages/BusPassV2Page";

const v2Spec = {
  formSpecId: "bc-bus-pass-v2",
  version: 1,
  title: "BC Bus Pass V2",
  spec: {
    display: "form",
    components: [
      {
        type: "textfield",
        key: "firstName",
        label: "First name",
        input: true,
        validate: { required: true },
      },
      {
        type: "button",
        key: "submit",
        action: "submit",
        label: "Submit",
        input: true,
      },
    ],
  },
};

afterEach(() => {
  vi.restoreAllMocks();
});

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <BusPassV2Page />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

test("renders the V2 form and submits it through the V2 endpoint only", async () => {
  const posts: Array<{ url: string; body: unknown }> = [];
  vi.spyOn(window, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith("/v1/features")) {
      return Response.json({ payload: { Attachments: false } });
    }
    if (url.endsWith("/v1/forms/bc-bus-pass-v2/spec")) {
      return Response.json({ payload: v2Spec });
    }
    if (url.endsWith("/v1/forms/bc-bus-pass-v2/messages/confirmation")) {
      return new Response("", { status: 404 });
    }
    if (url.endsWith("/v1/forms/error-messages")) {
      return Response.json({ payload: {} });
    }
    if (
      url.endsWith("/v1/bus-pass/v2/submissions") &&
      init?.method === "POST"
    ) {
      const body = JSON.parse(String(init.body));
      posts.push({ url, body });
      return Response.json({
        payload: {
          submissionId: "11111111-2222-3333-4444-555555555555",
          formSpecId: "bc-bus-pass-v2",
          formSpecVersion: body.formSpecVersion,
          referenceNumber: "1-TEST-0002",
          outcome: "Accepted",
        },
      });
    }
    throw new Error(`Unexpected fetch in test: ${url}`);
  });

  const screen = await renderPage();

  await screen.getByRole("textbox", { name: "First name" }).fill("Ada");
  await screen.getByRole("button", { name: "Submit" }).click();

  await expect
    .element(
      screen.getByRole("heading", {
        level: 1,
        name: "Bus Pass Request is complete",
      }),
    )
    .toBeVisible();
  expect(posts).toHaveLength(1);
  expect(posts[0].body).toMatchObject({
    formSpecVersion: 1,
    answers: { firstName: "Ada" },
  });
});

test("says the form cannot load while V2 is switched off", async () => {
  vi.spyOn(window, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith("/v1/features")) {
      return Response.json({ payload: { Attachments: false } });
    }
    if (url.endsWith("/v1/forms/bc-bus-pass-v2/spec")) {
      return new Response("", { status: 401 });
    }
    if (url.endsWith("/v1/forms/bc-bus-pass-v2/messages/confirmation")) {
      return new Response("", { status: 404 });
    }
    if (url.endsWith("/v1/forms/error-messages")) {
      return Response.json({ payload: {} });
    }
    throw new Error(`Unexpected fetch in test: ${url}`);
  });

  const screen = await renderPage();

  await expect
    .element(screen.getByText("Could not load the form", { exact: false }))
    .toBeVisible();
});
