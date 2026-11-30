import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "vitest-browser-react";
import { afterEach, expect, test, vi } from "vitest";

import type {
  IdDocumentPayload,
  IdDocumentsPanelPayload,
} from "@/api/idDocuments";
import IdDocumentsPanel from "@/widgets/workerOverride/IdDocumentsPanel";

// The ID documents panel: a Primary and a Secondary slot for the applicant
// and for the partner; the ID type is required before a file is picked; an
// upload posts the slot's person, slot and type; a refusal is worded from the
// API's keyword; reviewers (no AO role) see the files but no upload controls.

const ID = "11111111-2222-3333-4444-555555555555";

const licence: IdDocumentPayload = {
  id: "doc-1",
  person: "Applicant",
  slot: "Primary",
  idType: "BC_DRIVERS_LICENCE",
  idTypeLabel: "BC driver's licence",
  fileName: "licence.pdf",
  contentType: "application/pdf",
  sizeBytes: 4096,
  uploadedAt: "2026-11-30T10:00:00Z",
  uploadedBy: "MAOWORKER",
};

function panel(
  overrides: Partial<IdDocumentsPanelPayload> = {},
): IdDocumentsPanelPayload {
  return {
    documents: [],
    primaryTypes: [
      { code: "BC_DRIVERS_LICENCE", label: "BC driver's licence" },
      { code: "CANADIAN_PASSPORT", label: "Canadian passport" },
    ],
    secondaryTypes: [
      { code: "BANK_CARD", label: "Bank or credit card with name" },
    ],
    canUpload: true,
    ...overrides,
  };
}

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** Serves the panel; an upload answers with `uploadAnswer` and is recorded. */
function stubApi(state: {
  panel: IdDocumentsPanelPayload;
  uploadAnswer?: Response;
}) {
  const uploads: FormData[] = [];
  vi.spyOn(window, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (url.endsWith(`/applications/${ID}/id-documents`) && method === "GET") {
      return json(200, { payload: state.panel });
    }
    if (url.endsWith(`/applications/${ID}/id-documents`) && method === "POST") {
      uploads.push(init?.body as FormData);
      return state.uploadAnswer ?? json(201, { payload: licence });
    }
    if (url.endsWith("/content")) {
      return new Response(new Blob(["%PDF-1.7"], { type: "application/pdf" }));
    }
    return json(404, {});
  });
  return uploads;
}

function renderPanel() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <IdDocumentsPanel applicationId={ID} />
    </QueryClientProvider>,
  );
}

function pdf(name = "passport.pdf") {
  return new File(["%PDF-1.7"], name, { type: "application/pdf" });
}

afterEach(() => {
  vi.restoreAllMocks();
});

test("shows a primary and a secondary slot for the applicant and the partner", async () => {
  stubApi({ panel: panel({ documents: [licence] }) });
  const screen = await renderPanel();

  await expect
    .element(screen.getByRole("heading", { name: "Applicant" }))
    .toBeVisible();
  await expect
    .element(screen.getByRole("heading", { name: "Partner" }))
    .toBeVisible();
  await expect.element(screen.getByText(/licence\.pdf/)).toBeVisible();
  await expect.element(screen.getByText(/by MAOWORKER/)).toBeVisible();
  await expect
    .element(
      screen.getByRole("button", { name: "Download Primary ID (applicant)" }),
    )
    .toBeVisible();
  await expect
    .element(
      screen.getByRole("button", { name: "Replace Primary ID (applicant)" }),
    )
    .toBeVisible();
  await expect
    .element(
      screen.getByRole("button", { name: "Upload Secondary ID (partner)" }),
    )
    .toBeVisible();
});

test("the ID type is required before a file is picked", async () => {
  const uploads = stubApi({ panel: panel() });
  const screen = await renderPanel();

  await screen
    .getByRole("button", { name: "Upload Primary ID (applicant)" })
    .click();

  await expect
    .element(screen.getByText("Choose the ID type before uploading."))
    .toBeVisible();
  expect(uploads).toHaveLength(0);
});

test("an upload sends the slot's person, slot and chosen type", async () => {
  const uploads = stubApi({ panel: panel() });
  const screen = await renderPanel();

  await screen
    .getByRole("button", { name: /ID type for Primary ID \(applicant\)/ })
    .click();
  await screen.getByRole("option", { name: "Canadian passport" }).click();
  await screen.getByTestId("file-applicant-primary").upload(pdf());

  await expect
    .element(screen.getByText("passport.pdf uploaded."))
    .toBeVisible();
  expect(uploads).toHaveLength(1);
  expect(uploads[0].get("person")).toBe("Applicant");
  expect(uploads[0].get("slot")).toBe("Primary");
  expect(uploads[0].get("idType")).toBe("CANADIAN_PASSPORT");
});

test("a refused upload is worded from the API's keyword", async () => {
  stubApi({
    panel: panel(),
    uploadAnswer: json(422, { status: 422, keyword: "DOC.UPLOAD.INFECTED" }),
  });
  const screen = await renderPanel();

  await screen
    .getByRole("button", { name: /ID type for Primary ID \(applicant\)/ })
    .click();
  await screen.getByRole("option", { name: "Canadian passport" }).click();
  await screen.getByTestId("file-applicant-primary").upload(pdf());

  await expect
    .element(screen.getByRole("alert"))
    .toHaveTextContent("The virus scan flagged this file");
});

test("a reviewer sees the files but no upload controls", async () => {
  stubApi({ panel: panel({ documents: [licence], canUpload: false }) });
  const screen = await renderPanel();

  await expect
    .element(
      screen.getByRole("button", { name: "Download Primary ID (applicant)" }),
    )
    .toBeVisible();
  await expect
    .element(
      screen.getByRole("button", { name: "Replace Primary ID (applicant)" }),
    )
    .not.toBeInTheDocument();
  await expect
    .element(
      screen.getByRole("button", { name: "Upload Secondary ID (partner)" }),
    )
    .not.toBeInTheDocument();
});
