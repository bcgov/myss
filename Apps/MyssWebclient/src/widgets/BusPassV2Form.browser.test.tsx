import { registerBcgovComponents } from "@myss/formio";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { userEvent } from "vitest/browser";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { render } from "vitest-browser-react";

import BusPassV2Form from "@/widgets/BusPassV2Form";

// The supporting documents on the Bus Pass V2 form (MYSS-390): who is asked for
// them, how they are added and removed, and that they go with the request.

const spec = {
  display: "form",
  components: [
    {
      type: "radio",
      key: "serviceRequestType",
      label: "Service",
      input: true,
      values: [
        { label: "New applicant", value: "newApplication" },
        { label: "Update address", value: "addressUpdate" },
      ],
    },
    {
      type: "radio",
      key: "eligibilityCategory",
      label: "Eligibility category",
      input: true,
      conditional: {
        show: true,
        when: "serviceRequestType",
        eq: "newApplication",
      },
      values: [
        { label: "Over 65", value: "over65" },
        { label: "First Nations", value: "firstNations" },
      ],
    },
    {
      type: "button",
      key: "submit",
      action: "submit",
      label: "Submit",
      input: true,
    },
  ],
};

interface Post {
  url: string;
  submission: { formSpecVersion: number; answers: Record<string, unknown> };
  documents: string[];
}

let posts: Post[] = [];

beforeAll(() => {
  registerBcgovComponents();
});

afterEach(() => {
  posts = [];
  vi.restoreAllMocks();
});

function accepted() {
  return Response.json({
    payload: {
      submissionId: "11111111-2222-3333-4444-555555555555",
      formSpecId: "bc-bus-pass-v2",
      formSpecVersion: 1,
      referenceNumber: "1-TEST-0002",
      outcome: "Accepted",
    },
  });
}

async function renderForm({
  attachments = true,
  respond = accepted,
  form = spec,
}: {
  attachments?: boolean;
  respond?: () => Response;
  form?: { display: string; components: object[] };
} = {}) {
  vi.spyOn(window, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith("/v1/features")) {
      return Response.json({ payload: { Attachments: attachments } });
    }
    if (url.endsWith("/v1/forms/bc-bus-pass-v2/spec")) {
      return Response.json({
        payload: {
          formSpecId: "bc-bus-pass-v2",
          version: 1,
          title: "BC Bus Pass V2",
          spec: form,
        },
      });
    }
    if (url.endsWith("/messages/confirmation")) {
      return new Response("", { status: 404 });
    }
    if (url.endsWith("/v1/forms/error-messages")) {
      return Response.json({ payload: {} });
    }
    if (url.includes("/v1/bus-pass/v2/submissions")) {
      const body = init?.body;
      const form = body instanceof FormData ? body : null;
      posts.push({
        url: url.slice(url.indexOf("/v1/")),
        submission: JSON.parse(String(form ? form.get("submission") : body)),
        documents: (form?.getAll("documents") ?? []).map(
          (file) => (file as File).name,
        ),
      });
      return respond();
    }
    throw new Error(`Unexpected fetch in test: ${url}`);
  });

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const screen = await render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <BusPassV2Form />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const choose = (name: string) =>
    screen.getByText(name, { exact: true }).click();
  return {
    screen,
    choose,
    heading: screen.getByRole("heading", {
      name: "Attach Supporting Documents",
    }),
    attachButton: screen.getByRole("button", {
      name: "Attach Supporting Document",
    }),
    attached: screen.getByRole("list", { name: "Attached documents" }),
    input: () =>
      document.querySelector<HTMLInputElement>('input[type="file"]')!,
    askForDocuments: async () => {
      await choose("New applicant");
      await choose("Over 65");
    },
  };
}

const PDF = "%PDF-1.7 test";
const DOC = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

const pdf = (name: string) =>
  new File([PDF], name, { type: "application/pdf" });

function drop(target: Element, files: File[]) {
  const dataTransfer = new DataTransfer();
  for (const file of files) dataTransfer.items.add(file);
  const event = (type: string) =>
    new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer });
  target.dispatchEvent(event("dragover"));
  target.dispatchEvent(event("drop"));
}

test("asks only a new applicant over 65 for documents", async () => {
  const { choose, heading, attachButton } = await renderForm();

  await choose("New applicant");
  await expect.element(heading).not.toBeInTheDocument();
  await choose("First Nations");
  await expect.element(heading).not.toBeInTheDocument();
  await choose("Over 65");
  await expect.element(heading).toBeVisible();
  await expect.element(attachButton).toBeVisible();

  await choose("Update address");
  await expect.element(heading).not.toBeInTheDocument();
});

test("has no documents section while Attachments is off", async () => {
  const { screen, heading, askForDocuments } = await renderForm({
    attachments: false,
  });
  await askForDocuments();
  await expect
    .element(screen.getByRole("button", { name: "Submit" }))
    .toBeVisible();
  await expect.element(heading).not.toBeInTheDocument();
});

test("the button opens the device's file picker, for several files", async () => {
  const { attachButton, askForDocuments, input } = await renderForm();
  await askForDocuments();
  await expect.element(attachButton).toBeVisible();

  const opened = vi.fn((event: Event) => event.preventDefault());
  input().addEventListener("click", opened);
  await attachButton.click();

  expect(opened).toHaveBeenCalledOnce();
  expect(input().multiple).toBe(true);
  expect(input().accept).toBe(".pdf,.jpg,.jpeg,.png,.doc,.docx");
  expect(getComputedStyle(input()).display).toBe("none");
});

test("sends the chosen and dropped files with the request", async () => {
  const { screen, askForDocuments, attached, input } = await renderForm();
  await askForDocuments();
  await expect.element(screen.getByTestId("document-drop-area")).toBeVisible();

  await userEvent.upload(input(), [pdf("one.pdf"), pdf("two.pdf")]);
  await expect
    .element(screen.getByText("one.pdf attached. two.pdf attached."))
    .toBeVisible();
  // A browser without Word declares no type for its files.
  drop(screen.getByTestId("document-drop-area").element(), [
    new File([DOC], "Letter.DOC"),
  ]);
  await expect.element(attached).toHaveTextContent("Letter.DOC");
  expect(attached.element().children).toHaveLength(3);

  await screen.getByRole("button", { name: "Remove two.pdf" }).click();
  await expect.element(attached).not.toHaveTextContent("two.pdf");

  await screen.getByRole("button", { name: "Submit", exact: true }).click();

  await vi.waitFor(() => expect(posts).toHaveLength(1));
  expect(posts[0].url).toBe("/v1/bus-pass/v2/submissions/with-documents");
  expect(posts[0].documents).toEqual(["one.pdf", "Letter.DOC"]);
  expect(posts[0].submission).toMatchObject({
    formSpecVersion: 1,
    answers: { eligibilityCategory: "over65" },
  });
  expect(posts[0].submission.answers).not.toHaveProperty("supportingDocuments");
});

test("leaves the files behind when the answer no longer asks for them", async () => {
  const { screen, choose, askForDocuments, attached, input, heading } =
    await renderForm();
  await askForDocuments();
  await expect.element(heading).toBeVisible();
  await userEvent.upload(input(), pdf("one.pdf"));
  await expect.element(attached).toHaveTextContent("one.pdf");

  await choose("First Nations");
  await expect.element(heading).not.toBeInTheDocument();
  await choose("Over 65");
  // Still there for an applicant who changed the answer by mistake.
  await expect.element(attached).toHaveTextContent("one.pdf");
  await choose("First Nations");
  await expect.element(heading).not.toBeInTheDocument();
  await screen.getByRole("button", { name: "Submit", exact: true }).click();

  await vi.waitFor(() => expect(posts).toHaveLength(1));
  expect(posts[0].url).toBe("/v1/bus-pass/v2/submissions");
  expect(posts[0].documents).toEqual([]);
});

test("refuses files it cannot send, and says why", async () => {
  const { screen, askForDocuments, attached, heading } = await renderForm();
  await askForDocuments();
  await expect.element(heading).toBeVisible();
  const area = screen.getByTestId("document-drop-area").element();

  drop(area, [
    pdf("good.pdf"),
    new File(["hello"], "notes.txt"),
    new File(["hello"], "renamed.pdf"),
    new File([], "empty.pdf"),
    new File([PDF, new Uint8Array(5 * 1024 * 1024)], "big.pdf"),
  ]);

  await expect
    .element(screen.getByText(/notes\.txt was not attached\. Only PDF/))
    .toBeVisible();
  const status = screen.getByText(/notes\.txt was not attached/);
  await expect
    .element(status)
    .toHaveTextContent(/renamed\.pdf was not attached\. Only PDF/);
  await expect
    .element(status)
    .toHaveTextContent(
      /empty\.pdf was not attached\. The selected file is empty/,
    );
  await expect
    .element(status)
    .toHaveTextContent(/big\.pdf was not attached\. The file is too large/);
  expect(attached.element().children).toHaveLength(1);

  drop(
    area,
    Array.from({ length: 10 }, (_, i) => pdf(`${i}.pdf`)),
  );
  await expect
    .element(
      screen.getByText(/9\.pdf was not attached\. You can attach up to 10/),
    )
    .toBeVisible();
  expect(attached.element().children).toHaveLength(10);
});

test("says the request was not submitted when the files could not be scanned", async () => {
  const { screen, askForDocuments, attached, input, heading } =
    await renderForm({
      respond: () =>
        Response.json(
          { keyword: "DOC.SCAN.UNAVAILABLE", mayHaveReachedIcm: false },
          { status: 503 },
        ),
    });
  await askForDocuments();
  await expect.element(heading).toBeVisible();
  await userEvent.upload(input(), pdf("one.pdf"));
  await expect.element(attached).toHaveTextContent("one.pdf");
  await screen.getByRole("button", { name: "Submit", exact: true }).click();

  await expect
    .element(screen.getByRole("heading", { name: "Request not submitted" }))
    .toBeVisible();
  // The form and its files stay, ready to send again.
  await expect.element(attached).toHaveTextContent("one.pdf");
});

test("a document the API refuses is named, and leads back to the section", async () => {
  const { screen, askForDocuments, attached, input, heading, attachButton } =
    await renderForm({
      respond: () =>
        Response.json(
          {
            payload: [
              {
                field: "supportingDocuments",
                keyword: "DOC.UPLOAD.INFECTED",
                message: "one.pdf: the file failed the virus scan",
              },
            ],
          },
          { status: 422 },
        ),
    });
  await askForDocuments();
  await expect.element(heading).toBeVisible();
  await userEvent.upload(input(), pdf("one.pdf"));
  await expect.element(attached).toHaveTextContent("one.pdf");
  await screen.getByRole("button", { name: "Submit", exact: true }).click();

  await screen
    .getByRole("button", { name: "one.pdf: the file failed the virus scan" })
    .click();
  await expect.element(attachButton).toHaveFocus();
});

// The same form after a designer has worded the section in the form editor.
const specWithIntro = {
  ...spec,
  components: spec.components.flatMap((component): object[] =>
    component.key === "eligibilityCategory"
      ? [
          component,
          {
            type: "content",
            key: "supportingDocumentsIntro",
            html: "<h3>Your proof</h3><p>Send us your papers.</p>",
            conditional: {
              show: true,
              when: "eligibilityCategory",
              eq: "over65",
            },
          },
        ]
      : [component],
  ),
};

test("the form's own wording replaces the built-in heading", async () => {
  const { screen, askForDocuments, heading, attachButton } = await renderForm({
    form: specWithIntro,
  });
  await askForDocuments();

  const own = screen.getByRole("heading", { name: "Your proof" });
  await expect.element(own).toBeVisible();
  await expect.element(attachButton).toBeVisible();
  await expect.element(heading).not.toBeInTheDocument();
  await expect.element(screen.getByText(/You can attach up to/)).toBeVisible();
  expect(
    own.element().compareDocumentPosition(attachButton.element()) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});

test("the form's own wording is hidden while Attachments is off", async () => {
  const { screen, choose, askForDocuments } = await renderForm({
    form: specWithIntro,
    attachments: false,
  });
  await askForDocuments();
  await choose("Over 65");
  await expect
    .element(screen.getByRole("radio", { name: "Over 65" }))
    .toBeChecked();
  await expect.element(screen.getByText("Your proof")).not.toBeInTheDocument();
});
