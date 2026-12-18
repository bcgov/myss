import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Link, MemoryRouter, Route, Routes } from "react-router";
import { render } from "vitest-browser-react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { longPdf } from "@myss/web-common/testing/pdfFiles";

import type {
  AnswerMark,
  WorkspaceItem,
  WorkspacePayload,
  WorkspaceSection,
} from "@/api/assessment";
import type {
  DocumentRequirementPayload,
  ReviewAttachmentPayload,
} from "@/api/review";
import ApplicationAssessmentPage from "@/pages/ApplicationAssessmentPage";
import { paths } from "@/routes/paths";
// The page's layout is measured against the design tokens.
import "@bcgov/design-tokens/css/variables.css";

// The assessment workspace, against a stand-in for the API that follows the
// contract in Docs/Specs/worker-assessment-tool/plan.md. Every value is
// synthetic. Each test names the spec requirement it checks.

const ID = "11111111-2222-3333-4444-555555555555";
const OTHER_ID = "99999999-8888-7777-6666-555555555555";
const BASE = `/v1/intake/review/applications/${ID}`;

function item(overrides: Partial<WorkspaceItem>): WorkspaceItem {
  return {
    key: "firstName",
    label: "First name",
    rowLabel: null,
    kind: "ANSWER",
    value: "Ada",
    files: [],
    mark: null,
    markedBy: null,
    markedAt: null,
    ...overrides,
  };
}

function sections(): WorkspaceSection[] {
  return [
    {
      id: "identity",
      title: "Identity",
      status: "TO_DO",
      items: [
        item({ key: "firstName", label: "First name", value: "Ada" }),
        item({ key: "middleName", label: "Middle name", value: null }),
        item({
          key: "idProof",
          label: "Proof of identity",
          kind: "DOCUMENTS",
          value: null,
          files: [
            { id: "f1", fileName: "passport.pdf", available: true },
            { id: "f2", fileName: "old-licence.pdf", available: false },
          ],
        }),
      ],
    },
    {
      id: "family",
      title: "Family",
      status: "TO_DO",
      items: [
        item({
          key: "children[0].childFirstName",
          label: "Child's first name",
          rowLabel: "Child 1",
          value: "Grace",
        }),
        item({
          key: "children[1].childFirstName",
          label: "Child's first name",
          rowLabel: "Child 2",
          value: "Alan",
        }),
        item({
          key: "birthCertificate",
          label: "Birth certificate",
          kind: "DOCUMENTS",
          value: null,
        }),
      ],
    },
  ];
}

/** A case the signed-in worker has under review, submitted once. */
function workspace(
  overrides: Partial<WorkspacePayload> = {},
): WorkspacePayload {
  return {
    id: ID,
    referenceNumber: "IA-11111111",
    status: "UNDER_REVIEW",
    streamVersion: 4,
    assignee: "MWORKER",
    assignedToMe: true,
    canPickUp: false,
    canMark: true,
    canAddNote: true,
    contact: { name: "Ada Lovelace", method: "PHONE", value: "250-555-0100" },
    submittedAt: "2026-09-28T18:00:00Z",
    submittedBy: { kind: "APPLICANT", idir: null },
    updatedAt: "2026-09-29T17:30:00Z",
    submissions: [
      {
        number: 1,
        submittedAt: "2026-09-28T18:00:00Z",
        submittedBy: { kind: "APPLICANT", idir: null },
      },
    ],
    submission: 1,
    isLatest: true,
    sections: sections(),
    notes: [
      {
        text: "Called the applicant.",
        author: "MWORKER",
        createdAt: "2026-09-29T17:30:00Z",
      },
      {
        text: "First look.",
        author: "OTHERWKR",
        createdAt: "2026-09-29T16:00:00Z",
      },
    ],
    updates: [],
    ...overrides,
  };
}

const DOCUMENTS: ReviewAttachmentPayload[] = [
  {
    id: "f1",
    fileName: "passport.pdf",
    contentType: "application/pdf",
    sizeBytes: 2048,
    uploadedAt: "2026-09-28T18:00:00Z",
    canDownload: true,
  },
  {
    id: "id1",
    fileName: "licence-scan.pdf",
    contentType: "application/pdf",
    sizeBytes: 2048,
    uploadedAt: "2026-09-28T18:05:00Z",
    idPerson: "Partner",
    idSlot: "Secondary",
    idTypeLabel: "Driver's licence",
    canDownload: true,
  },
  {
    id: "g1",
    fileName: "notes.txt",
    contentType: "text/plain",
    sizeBytes: 12,
    uploadedAt: "2026-09-28T18:10:00Z",
    canDownload: true,
  },
];

const REQUIREMENTS: DocumentRequirementPayload[] = [
  {
    questionKey: "idProof",
    label: "<strong>Proof of identity</strong>",
    submitted: true,
    attachmentIds: ["f1"],
  },
  { label: "Generic Uploader", submitted: true, attachmentIds: ["g1"] },
];

type Answer = { status: number; body: unknown };

interface Stub {
  /** Each submission's workspace by number; the highest is the latest. */
  submissions: Record<number, WorkspacePayload>;
  /** Answers for the workspace read of another application. */
  other?: WorkspacePayload;
  /** A canned answer for the next mark; consumed once. "network" rejects. */
  nextMark?: Answer | "network";
  /** When set, a mark's answer waits for this. */
  holdMark?: Promise<void>;
  /** Holds for each mark in turn, consumed one per mark. */
  markHolds?: Promise<void>[];
  /** When set, a workspace read answers what it read at once, after this. */
  holdRead?: Promise<void>;
  /** When set, a note's answer waits for this. */
  holdNote?: Promise<void>;
  /** A failed answer for one submission's read, by number. */
  failSubmission?: Record<number, Answer>;
  /** The workspace read's answer, instead of the stand-in's. */
  read?: Answer;
  documents?: ReviewAttachmentPayload[];
  requirements?: DocumentRequirementPayload[];
  /** The content route's answer; a two-page PDF unless set. */
  content?: () => Response;
}

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function statusOf(items: WorkspaceItem[]): WorkspaceSection["status"] {
  const marks = items.map((i) => i.mark);
  if (marks.every((m) => m === null)) return "TO_DO";
  if (marks.some((m) => m === null)) return "IN_PROGRESS";
  return marks.every((m) => m === "VERIFIED") ? "VERIFIED" : "NEEDS_ATTENTION";
}

/** A stateful stand-in for the workspace, marks and review routes. */
function stubApi(stub: Stub) {
  const calls: Array<{ method: string; url: string; body?: unknown }> = [];
  const latest = () => Math.max(...Object.keys(stub.submissions).map(Number));
  vi.spyOn(window, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, url, body });

    if (url.includes(`/${OTHER_ID}/workspace`)) {
      return json(200, { payload: stub.other });
    }
    if (url.includes(`/${OTHER_ID}/`)) return json(200, { payload: [] });
    if (url.includes(`${BASE}/workspace`) && method === "GET") {
      if (stub.read) return json(stub.read.status, stub.read.body);
      const asked = /submission=(\d+)/.exec(url)?.[1];
      const number = asked ? Number(asked) : latest();
      const failure = stub.failSubmission?.[number];
      if (asked && failure) return json(failure.status, failure.body);
      const snapshot = stub.submissions[number];
      if (stub.holdRead) await stub.holdRead;
      return json(200, { payload: snapshot });
    }
    if (url.endsWith(`${BASE}/marks`) && method === "POST") {
      if (stub.holdMark) await stub.holdMark;
      const hold = stub.markHolds?.shift();
      if (hold) await hold;
      if (stub.nextMark === "network") {
        stub.nextMark = undefined;
        throw new TypeError("Failed to fetch");
      }
      if (stub.nextMark) {
        const answer = stub.nextMark;
        stub.nextMark = undefined;
        return json(answer.status, answer.body);
      }
      const current = stub.submissions[latest()];
      const updated: WorkspacePayload = {
        ...current,
        streamVersion: current.streamVersion + 1,
        sections: current.sections.map((section) => {
          const items = section.items.map((i) =>
            i.key === body.key
              ? {
                  ...i,
                  mark: body.mark as AnswerMark | null,
                  markedBy: body.mark ? "MWORKER" : null,
                  markedAt: body.mark ? "2026-09-30T17:00:00Z" : null,
                }
              : i,
          );
          return { ...section, items, status: statusOf(items) };
        }),
      };
      stub.submissions[latest()] = updated;
      return json(200, { payload: updated });
    }
    if (url.endsWith(`${BASE}/notes`) && method === "POST") {
      if (stub.holdNote) await stub.holdNote;
      const current = stub.submissions[latest()];
      stub.submissions[latest()] = {
        ...current,
        streamVersion: current.streamVersion + 1,
        notes: [
          {
            text: body.text,
            author: "MWORKER",
            createdAt: "2026-09-30T18:00:00Z",
          },
          ...current.notes,
        ],
      };
      // The review route answers with the older application shape.
      return json(200, { payload: { id: ID, streamVersion: 0 } });
    }
    if (url.endsWith(`${BASE}/review`) && method === "POST") {
      const current = stub.submissions[latest()];
      stub.submissions[latest()] = {
        ...current,
        status: "UNDER_REVIEW",
        assignee: "MWORKER",
        assignedToMe: true,
        canPickUp: false,
        canMark: true,
        canAddNote: true,
        streamVersion: current.streamVersion + 1,
      };
      return json(200, { payload: { id: ID, streamVersion: 0 } });
    }
    if (url.endsWith(`${BASE}/attachments`)) {
      return json(200, { payload: stub.documents ?? [] });
    }
    if (url.endsWith(`${BASE}/document-requirements`)) {
      return json(200, { payload: stub.requirements ?? [] });
    }
    if (url.includes(`${BASE}/attachments/`) && url.endsWith("/content")) {
      if (stub.content) return stub.content();
      return new Response(longPdf(2));
    }
    if (url.endsWith("/v1/intake/review/applications")) {
      return json(200, { payload: [] });
    }
    throw new Error(`Unexpected fetch in test: ${method} ${url}`);
  });
  return calls;
}

/** The query client of the last render, for tests that refetch by hand. */
let lastClient: QueryClient;

function renderWorkspace(id = ID) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  lastClient = queryClient;
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/applications/${id}/assessment`]}>
        <Link to={`/applications/${OTHER_ID}/assessment`}>Open other case</Link>
        <Link to={`/applications/${ID}/assessment`}>Open first case</Link>
        <Routes>
          <Route
            path={paths.applicationAssessment}
            element={<ApplicationAssessmentPage />}
          />
          <Route path={paths.application} element={<p>Review page</p>} />
          <Route path={paths.applications} element={<p>Queue</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

type Screen = Awaited<ReturnType<typeof renderWorkspace>>;

function nav(screen: Screen) {
  return screen.getByRole("navigation", { name: "Navigator" });
}

async function openSection(screen: Screen, name: RegExp) {
  await nav(screen).getByRole("button", { name }).click();
}

function marks(screen: Screen, question: string) {
  return screen.getByRole("group", { name: `Mark ${question}` });
}

// Designed for desktop; the narrow layout has its own test.
beforeEach(async () => {
  await page.viewport(1280, 900);
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** Sections where First name is already saved as Verified. */
function savedVerified(): WorkspaceSection[] {
  const marked = sections();
  marked[0].items[0] = {
    ...marked[0].items[0],
    mark: "VERIFIED",
    markedBy: "MWORKER",
    markedAt: "2026-09-29T16:00:00Z",
  };
  marked[0].status = "IN_PROGRESS";
  return marked;
}

/** A section of `count` answers, for the long-section layout. */
function longSection(count: number): WorkspaceSection[] {
  return [
    {
      id: "long",
      title: "Income",
      status: "TO_DO",
      items: Array.from({ length: count }, (_, i) =>
        item({
          key: `q${i + 1}`,
          label: `Question ${i + 1}`,
          value: `Answer ${i + 1}`,
        }),
      ),
    },
  ];
}

// R1

test("R1: the workspace opens on Overview and links to the review page for decisions", async () => {
  stubApi({ submissions: { 1: workspace() } });
  const screen = await renderWorkspace();

  await expect
    .element(nav(screen).getByRole("button", { name: "Overview" }))
    .toHaveAttribute("aria-current", "page");
  await expect
    .element(screen.getByRole("heading", { name: "Overview", level: 2 }))
    .toBeVisible();
  await expect.element(screen.getByText("IA-11111111")).toBeVisible();
  await expect
    .element(screen.getByRole("link", { name: "Decisions on the review page" }))
    .toHaveAttribute("href", `/applications/${ID}`);
});

test("R1, R8: a case nobody has picked up can be read and picked up, then marked", async () => {
  const calls = stubApi({
    submissions: {
      1: workspace({
        status: "SUBMITTED",
        assignee: null,
        assignedToMe: false,
        canPickUp: true,
        canMark: false,
        canAddNote: false,
      }),
    },
  });
  const screen = await renderWorkspace();

  await expect
    .element(
      screen.getByText(
        "Nobody has picked up this case. Pick it up to mark answers.",
      ),
    )
    .toBeVisible();
  await openSection(screen, /Identity/);
  await expect.element(screen.getByText("Ada")).toBeVisible();
  await expect
    .element(
      marks(screen, "First name").getByRole("button", { name: "Verified" }),
    )
    .toBeDisabled();

  await screen.getByRole("button", { name: "Pick up for review" }).click();

  await expect
    .element(
      marks(screen, "First name").getByRole("button", { name: "Verified" }),
    )
    .toBeEnabled();
  expect(calls.find((c) => c.url.endsWith("/review"))?.body).toEqual({
    streamVersion: 4,
  });
});

test("R1: a case that does not exist or was never submitted cannot be found", async () => {
  stubApi({
    submissions: { 1: workspace() },
    read: {
      status: 404,
      body: { status: 404, keyword: "INTAKE.APPLICATION.NOT_FOUND" },
    },
  });
  const screen = await renderWorkspace();

  await expect
    .element(screen.getByRole("alert"))
    .toHaveTextContent("This application cannot be found.");
});

// R2

test("R2: the Overview shows contact and status, with the worker who submitted and (me)", async () => {
  stubApi({
    submissions: {
      1: workspace({
        submittedBy: { kind: "WORKER", idir: "AOWORKER" },
      }),
    },
  });
  const screen = await renderWorkspace();
  const overview = screen.getByRole("region", { name: "Overview" });

  await expect.element(overview).toHaveTextContent("NameAda Lovelace");
  await expect.element(overview).toHaveTextContent("Contact typePhone");
  await expect.element(overview).toHaveTextContent("Phone number250-555-0100");
  await expect
    .element(overview)
    .toHaveTextContent(
      "Submitted28 Sep 2026 at 11:00, by AOWORKER, on the applicant's behalf",
    );
  await expect
    .element(overview)
    .toHaveTextContent("Updated29 Sep 2026 at 10:30");
  await expect.element(overview).toHaveTextContent("Assigned toMWORKER (me)");
  await expect
    .element(overview.getByRole("gridcell", { name: "Under Review" }))
    .toBeVisible();
});

test("R2: a field with no value reads Not provided, and no assignee Not assigned", async () => {
  stubApi({
    submissions: {
      1: workspace({
        status: "SUBMITTED",
        contact: { name: null, method: null, value: null },
        assignee: null,
        assignedToMe: false,
        canMark: false,
        canPickUp: true,
      }),
    },
  });
  const screen = await renderWorkspace();
  const overview = screen.getByRole("region", { name: "Overview" });

  await expect.element(overview).toHaveTextContent("NameNot provided");
  await expect.element(overview).toHaveTextContent("Contact typeNot provided");
  await expect
    .element(overview)
    .toHaveTextContent("Phone number or emailNot provided");
  await expect.element(overview).toHaveTextContent("Assigned toNot assigned");
});

// R3

test("R3: Latest Updates lists what happened, newest first, with each changed answer's old and new value", async () => {
  stubApi({
    submissions: {
      1: workspace({
        updates: [
          {
            kind: "ANSWERS_CHANGED",
            actor: { kind: "APPLICANT", idir: null },
            occurredAt: "2026-09-30T17:00:00Z",
            code: null,
            text: null,
            documentCount: null,
            changes: [
              {
                label: "Child's first name",
                rowLabel: "Child 2",
                from: "Alan",
                to: "Alana",
              },
              { label: "Middle name", rowLabel: null, from: null, to: "Byron" },
            ],
          },
          {
            kind: "DOCUMENTS_ADDED",
            actor: { kind: "APPLICANT", idir: null },
            occurredAt: "2026-09-30T16:00:00Z",
            code: null,
            text: null,
            documentCount: 2,
            changes: [],
          },
          {
            kind: "NOTE",
            actor: { kind: "WORKER", idir: "MWORKER" },
            occurredAt: "2026-09-29T17:30:00Z",
            code: null,
            text: "Called the applicant.",
            documentCount: null,
            changes: [],
          },
          {
            kind: "HISTORY",
            actor: { kind: "WORKER", idir: "MWORKER" },
            occurredAt: "2026-09-29T16:00:00Z",
            code: "PICK_UP",
            text: null,
            documentCount: null,
            changes: [],
          },
        ],
      }),
    },
  });
  const screen = await renderWorkspace();
  const region = screen.getByRole("region", { name: "Latest Updates" });
  const updates = region.getByRole("listitem");

  await expect.element(updates.nth(0)).toHaveTextContent("2 answers changed");
  const order = [
    "2 answers changed",
    "2 documents added",
    "Note added",
    "Picked up for review",
  ].map((text) => (region.element().textContent ?? "").indexOf(text));
  expect(order).toEqual([...order].sort((a, b) => a - b));
  await expect
    .element(updates.nth(0))
    .toHaveTextContent("Child's first name (Child 2): from “Alan” to “Alana”");
  await expect
    .element(updates.nth(0))
    .toHaveTextContent("Middle name: from No answer to “Byron”");
  await expect.element(screen.getByText("2 documents added")).toBeVisible();
  await expect
    .element(screen.getByText("By MWORKER, 29 Sep 2026 at 10:30"))
    .toBeVisible();
  await expect.element(screen.getByText("Picked up for review")).toBeVisible();
});

// R4

test("R4: the navigator lists Overview then numbered sections with their status in words", async () => {
  stubApi({ submissions: { 1: workspace() } });
  const screen = await renderWorkspace();
  const entries = nav(screen)
    .getByRole("button")
    .filter({ hasNotText: "navigator" });

  await expect.element(entries.nth(0)).toHaveTextContent("Overview");
  await expect.element(entries.nth(1)).toHaveTextContent("1. IdentityTo do");
  await expect.element(entries.nth(2)).toHaveTextContent("2. FamilyTo do");
});

test("R4: a collapsed navigator stays collapsed when the section or pane changes", async () => {
  stubApi({ submissions: { 1: workspace() } });
  const screen = await renderWorkspace();
  await openSection(screen, /Identity/);

  await screen.getByRole("button", { name: "Hide navigator" }).click();
  await expect
    .element(screen.getByRole("button", { name: "Show navigator" }))
    .toHaveAttribute("aria-expanded", "false");
  await expect
    .element(nav(screen).getByRole("button", { name: /Family/ }))
    .not.toBeInTheDocument();

  await screen.getByRole("button", { name: /Notes/ }).click();
  await screen.getByRole("button", { name: "Attached files" }).click();
  await expect
    .element(screen.getByRole("button", { name: "Show navigator" }))
    .toBeVisible();

  await screen.getByRole("button", { name: "Show navigator" }).click();
  await openSection(screen, /Family/);
  await screen.getByRole("button", { name: "Hide navigator" }).click();
  await expect
    .element(screen.getByRole("heading", { name: "2. Family" }))
    .toBeVisible();
  await expect
    .element(screen.getByRole("button", { name: "Show navigator" }))
    .toBeVisible();
});

// R5

test("R5: a section shows each question in bold with its answer, row labels, blanks and files", async () => {
  stubApi({ submissions: { 1: workspace() } });
  const screen = await renderWorkspace();
  await openSection(screen, /Identity/);

  const first = screen.getByRole("heading", { name: "First name", level: 3 });
  await expect.element(first).toBeVisible();
  await expect.element(first).toHaveStyle({ fontWeight: "700" });
  await expect.element(screen.getByText("Ada")).toBeVisible();
  await expect
    .element(screen.getByRole("listitem").filter({ hasText: "Middle name" }))
    .toHaveTextContent("No answer");
  await expect.element(screen.getByRole("textbox")).not.toBeInTheDocument();
  const files = screen.getByRole("list", {
    name: "Files for Proof of identity",
  });
  await expect.element(files).toHaveTextContent("passport.pdf");
  await expect
    .element(files)
    .toHaveTextContent("old-licence.pdf (no longer available)");

  await openSection(screen, /Family/);
  await expect
    .element(
      screen.getByRole("heading", { name: "Child's first name (Child 2)" }),
    )
    .toBeVisible();
  await expect
    .element(marks(screen, "Child's first name (Child 1)"))
    .toBeVisible();
  await expect
    .element(
      screen.getByRole("listitem").filter({ hasText: "Birth certificate" }),
    )
    .toHaveTextContent("Not submitted");
});

// R6, R7

test("R6, R7: a mark shows at once, then saved with who and when, and the section status follows", async () => {
  let release!: () => void;
  const hold = new Promise<void>((resolve) => (release = resolve));
  const calls = stubApi({ submissions: { 1: workspace() }, holdMark: hold });
  const screen = await renderWorkspace();
  await openSection(screen, /Identity/);

  const verified = marks(screen, "First name").getByRole("button", {
    name: "Verified",
  });
  await verified.click();
  await expect.element(verified).toHaveAttribute("aria-pressed", "true");
  await expect.element(screen.getByText("Verified, saving…")).toBeVisible();

  release();
  await expect.element(screen.getByText("Saved")).toBeVisible();
  await expect
    .element(screen.getByText("Verified by MWORKER, 30 Sep 2026 at 10:00"))
    .toBeVisible();
  await expect
    .element(nav(screen).getByRole("button", { name: /Identity/ }))
    .toHaveTextContent("In progress");
  expect(calls.find((c) => c.url.endsWith("/marks"))?.body).toEqual({
    key: "firstName",
    mark: "VERIFIED",
    submission: 1,
  });
});

test("R6: a different mark replaces the current one, and the same mark again clears it", async () => {
  const calls = stubApi({ submissions: { 1: workspace() } });
  const screen = await renderWorkspace();
  await openSection(screen, /Identity/);
  const group = marks(screen, "First name");

  await group.getByRole("button", { name: "Verified" }).click();
  await group.getByRole("button", { name: "Incorrect" }).click();
  await expect
    .element(group.getByRole("button", { name: "Incorrect" }))
    .toHaveAttribute("aria-pressed", "true");
  await expect
    .element(group.getByRole("button", { name: "Verified" }))
    .toHaveAttribute("aria-pressed", "false");
  await expect
    .element(screen.getByText("Incorrect by MWORKER, 30 Sep 2026 at 10:00"))
    .toBeVisible();

  await group.getByRole("button", { name: "Incorrect" }).click();
  await expect
    .element(group.getByRole("button", { name: "Incorrect" }))
    .toHaveAttribute("aria-pressed", "false");
  await expect
    .element(screen.getByRole("listitem").filter({ hasText: "First name" }))
    .toHaveTextContent("Not reviewed");
  expect(
    calls
      .filter((c) => c.url.endsWith("/marks"))
      .map((c) => (c.body as { mark: unknown }).mark),
  ).toEqual(["VERIFIED", "INCORRECT", null]);
});

test("R6: a document question with several files takes one mark for the question", async () => {
  const calls = stubApi({ submissions: { 1: workspace() } });
  const screen = await renderWorkspace();
  await openSection(screen, /Identity/);

  await marks(screen, "Proof of identity")
    .getByRole("button", { name: "Missing information" })
    .click();

  await expect.element(screen.getByText("Saved")).toBeVisible();
  const markCalls = calls.filter((c) => c.url.endsWith("/marks"));
  expect(markCalls).toHaveLength(1);
  expect(markCalls[0].body).toMatchObject({ key: "idProof" });
});

test.each([
  [
    "INTAKE.REVIEW.ASSIGNED_TO_ANOTHER",
    "Not saved: another worker now has this case, and only they can change marks.",
  ],
  [
    "INTAKE.REVIEW.NOT_ALLOWED",
    "Not saved: this case is no longer under review, so marks cannot be changed.",
  ],
  [
    "INTAKE.REVIEW.SUBMISSION_SUPERSEDED",
    "Not saved: the applicant has resubmitted since this page loaded.",
  ],
])(
  "R6, R8: a mark refused with %s says why and shows the last saved state",
  async (keyword, message) => {
    stubApi({
      submissions: { 1: workspace({ sections: savedVerified() }) },
      nextMark: { status: 409, body: { status: 409, keyword } },
    });
    const screen = await renderWorkspace();
    await openSection(screen, /Identity/);
    const group = marks(screen, "First name");
    const verified = group.getByRole("button", { name: "Verified" });
    const incorrect = group.getByRole("button", { name: "Incorrect" });
    await expect.element(verified).toHaveAttribute("aria-pressed", "true");

    await incorrect.click();

    await expect.element(screen.getByRole("alert")).toHaveTextContent(message);
    await expect.element(incorrect).toHaveAttribute("aria-pressed", "false");
    await expect.element(verified).toHaveAttribute("aria-pressed", "true");
  },
);

test("R6: a mark lost to the connection says so and the saved mark comes back", async () => {
  stubApi({
    submissions: { 1: workspace({ sections: savedVerified() }) },
    nextMark: "network",
  });
  const screen = await renderWorkspace();
  await openSection(screen, /Identity/);
  const group = marks(screen, "First name");
  const incorrect = group.getByRole("button", { name: "Incorrect" });

  await incorrect.click();

  await expect
    .element(screen.getByRole("alert"))
    .toHaveTextContent("Not saved: the connection was lost.");
  await expect.element(incorrect).toHaveAttribute("aria-pressed", "false");
  await expect
    .element(group.getByRole("button", { name: "Verified" }))
    .toHaveAttribute("aria-pressed", "true");
});

test("R8: the case is reassigned while open: the mark is refused and the reason shown", async () => {
  const stub: Stub = {
    submissions: { 1: workspace() },
    nextMark: {
      status: 409,
      body: { status: 409, keyword: "INTAKE.REVIEW.ASSIGNED_TO_ANOTHER" },
    },
  };
  stubApi(stub);
  const screen = await renderWorkspace();
  await openSection(screen, /Identity/);
  stub.submissions[1] = workspace({
    assignee: "OTHERWKR",
    assignedToMe: false,
    canMark: false,
    canAddNote: false,
  });

  await marks(screen, "First name")
    .getByRole("button", { name: "Verified" })
    .click();

  await expect
    .element(
      screen.getByText("OTHERWKR has this case. Only they can change marks."),
    )
    .toBeVisible();
  await expect
    .element(
      marks(screen, "First name").getByRole("button", { name: "Verified" }),
    )
    .toBeDisabled();
});

// R8

test("R8: a case assigned to someone else shows its marks read-only and who has it", async () => {
  const marked = sections();
  marked[0].items[0] = {
    ...marked[0].items[0],
    mark: "VERIFIED",
    markedBy: "OTHERWKR",
    markedAt: "2026-09-29T16:00:00Z",
  };
  stubApi({
    submissions: {
      1: workspace({
        assignee: "OTHERWKR",
        assignedToMe: false,
        canMark: false,
        canAddNote: false,
        sections: marked,
      }),
    },
  });
  const screen = await renderWorkspace();
  await expect
    .element(
      screen.getByText("OTHERWKR has this case. Only they can change marks."),
    )
    .toBeVisible();
  await openSection(screen, /Identity/);

  const verified = marks(screen, "First name").getByRole("button", {
    name: "Verified",
  });
  await expect.element(verified).toHaveAttribute("aria-pressed", "true");
  await expect.element(verified).toBeDisabled();
  await expect
    .element(screen.getByText("Verified by OTHERWKR, 29 Sep 2026 at 09:00"))
    .toBeVisible();
});

test("R8: a case not under review has read-only marks", async () => {
  stubApi({
    submissions: {
      1: workspace({
        status: "ACCEPTED",
        assignee: null,
        assignedToMe: false,
        canMark: false,
        canAddNote: false,
      }),
    },
  });
  const screen = await renderWorkspace();

  await expect
    .element(
      screen.getByText(
        "This case is not under review, so its marks are read-only.",
      ),
    )
    .toBeVisible();
  await openSection(screen, /Identity/);
  await expect
    .element(
      marks(screen, "First name").getByRole("button", { name: "Incorrect" }),
    )
    .toBeDisabled();
});

// R14

test("R14: an earlier submission can be chosen by date, is read-only, and the latest is one step away", async () => {
  const submissions = [
    {
      number: 1,
      submittedAt: "2026-09-20T18:00:00Z",
      submittedBy: { kind: "APPLICANT" as const, idir: null },
    },
    {
      number: 2,
      submittedAt: "2026-09-28T18:00:00Z",
      submittedBy: { kind: "APPLICANT" as const, idir: null },
    },
  ];
  const earlier = sections();
  earlier[0].items[0] = {
    ...earlier[0].items[0],
    value: "Adah",
    mark: "INCORRECT",
    markedBy: "OTHERWKR",
    markedAt: "2026-09-21T16:00:00Z",
  };
  earlier[0].items[2] = {
    ...earlier[0].items[2],
    files: [{ id: "gone", fileName: "old-passport.pdf", available: false }],
  };
  const calls = stubApi({
    submissions: {
      1: workspace({
        submissions,
        submission: 1,
        isLatest: false,
        canMark: false,
        sections: earlier,
      }),
      2: workspace({ submissions, submission: 2 }),
    },
  });
  const screen = await renderWorkspace();
  await openSection(screen, /Identity/);
  await expect.element(screen.getByText("Ada", { exact: true })).toBeVisible();

  await screen.getByRole("button", { name: /Submission/ }).click();
  await screen.getByRole("option", { name: /20 Sep 2026/ }).click();

  await expect
    .element(screen.getByText("You are viewing an earlier submission"))
    .toBeVisible();
  await expect.element(screen.getByText("Adah")).toBeVisible();
  await expect
    .element(screen.getByText("Incorrect by OTHERWKR, 21 Sep 2026 at 09:00"))
    .toBeVisible();
  await expect
    .element(
      marks(screen, "First name").getByRole("button", { name: "Incorrect" }),
    )
    .toBeDisabled();
  await expect
    .element(screen.getByText(/Earlier submission, read-only/))
    .toBeVisible();
  await expect
    .element(
      screen.getByText("old-passport.pdf (no longer available)", {
        exact: false,
      }),
    )
    .toBeVisible();
  expect(calls.some((c) => c.url.endsWith("/workspace?submission=1"))).toBe(
    true,
  );

  await openSection(screen, /Family/);
  await expect
    .element(screen.getByText(/Earlier submission, read-only/))
    .toBeVisible();

  await screen
    .getByRole("button", { name: "Return to the latest submission" })
    .click();
  await expect
    .element(screen.getByText("You are viewing an earlier submission"))
    .not.toBeInTheDocument();
  await openSection(screen, /Identity/);
  await expect.element(screen.getByText("Ada", { exact: true })).toBeVisible();
  await expect
    .element(
      marks(screen, "First name").getByRole("button", { name: "Verified" }),
    )
    .toBeEnabled();
});

test("R14: an application submitted once offers no choice of submission", async () => {
  stubApi({ submissions: { 1: workspace() } });
  const screen = await renderWorkspace();

  await expect
    .element(screen.getByText("Overview", { exact: true }).first())
    .toBeVisible();
  await expect
    .element(screen.getByRole("button", { name: /Submission/ }))
    .not.toBeInTheDocument();
});

// R10

test("R10: notes open newest first; a note added goes to the top, the count rises, and it sends the newest stream version", async () => {
  const calls = stubApi({ submissions: { 1: workspace() } });
  const screen = await renderWorkspace();
  await openSection(screen, /Identity/);
  // A mark raises the stream version before the note is sent.
  await marks(screen, "First name")
    .getByRole("button", { name: "Verified" })
    .click();
  await expect.element(screen.getByText("Saved")).toBeVisible();

  await screen.getByRole("button", { name: "Notes (2)" }).click();
  const notes = screen
    .getByRole("list", { name: "Notes, newest first" })
    .getByRole("listitem");
  await expect
    .element(notes.nth(0))
    .toHaveTextContent("MWORKER, 29 Sep 2026 at 10:30Called the applicant.");
  await expect.element(notes.nth(1)).toHaveTextContent("First look.");

  await screen
    .getByRole("textbox", { name: "Add a note" })
    .fill("Asked for a lease.");
  await screen.getByRole("button", { name: "Add note" }).click();

  await expect.element(notes.nth(0)).toHaveTextContent("Asked for a lease.");
  await expect
    .element(screen.getByRole("button", { name: "Notes (3)" }))
    .toBeVisible();
  await expect
    .element(screen.getByRole("textbox", { name: "Add a note" }))
    .toHaveValue("");
  expect(calls.find((c) => c.url.endsWith("/notes"))?.body).toEqual({
    streamVersion: 5,
    text: "Asked for a lease.",
  });
});

test("R10: a worker who may not mark can read notes but not add one", async () => {
  stubApi({
    submissions: {
      1: workspace({
        assignee: "OTHERWKR",
        assignedToMe: false,
        canMark: false,
        canAddNote: false,
      }),
    },
  });
  const screen = await renderWorkspace();

  await screen.getByRole("button", { name: "Notes (2)" }).click();

  await expect.element(screen.getByText("Called the applicant.")).toBeVisible();
  await expect
    .element(screen.getByRole("textbox", { name: "Add a note" }))
    .not.toBeInTheDocument();
  await expect
    .element(screen.getByText(/You can read notes on this case/))
    .toBeVisible();
});

test("R10: an unsaved note is kept when the section or pane changes", async () => {
  stubApi({ submissions: { 1: workspace() } });
  const screen = await renderWorkspace();
  await screen.getByRole("button", { name: "Notes (2)" }).click();
  await screen
    .getByRole("textbox", { name: "Add a note" })
    .fill("Half written");

  await openSection(screen, /Family/);
  await screen.getByRole("button", { name: "Attached files" }).click();
  await screen.getByRole("button", { name: "Notes (2)" }).click();

  await expect
    .element(screen.getByRole("textbox", { name: "Add a note" }))
    .toHaveValue("Half written");
});

// R11

test("R11: Attached files lists every document with title, category and upload date", async () => {
  stubApi({
    submissions: { 1: workspace() },
    documents: DOCUMENTS,
    requirements: REQUIREMENTS,
  });
  const screen = await renderWorkspace();

  await screen.getByRole("button", { name: "Attached files" }).click();

  const rows = screen.getByRole("table").getByRole("row");
  await expect.element(rows.nth(0)).toHaveTextContent("TitleCategoryUploaded");
  await expect
    .element(rows.nth(1))
    .toHaveTextContent("passport.pdfProof of identity28 Sep 2026 at 11:00");
  await expect
    .element(rows.nth(2))
    .toHaveTextContent("licence-scan.pdfSecondary ID (partner)");
  await expect.element(rows.nth(3)).toHaveTextContent("notes.txtUncategorized");
});

test("R11: the documents can be shown as a grid of thumbnails", async () => {
  stubApi({
    submissions: { 1: workspace() },
    documents: DOCUMENTS,
    requirements: REQUIREMENTS,
  });
  const screen = await renderWorkspace();
  await screen.getByRole("button", { name: "Attached files" }).click();
  await expect
    .element(screen.getByRole("button", { name: "List" }))
    .toHaveAttribute("aria-pressed", "true");

  await screen.getByRole("button", { name: "Thumbnails" }).click();

  await expect.element(screen.getByRole("table")).not.toBeInTheDocument();
  await expect
    .element(screen.getByRole("button", { name: "Preview passport.pdf" }))
    .toBeVisible();
  await expect
    .element(
      screen.getByRole("button", {
        name: "Preview Secondary ID (partner): Driver's licence",
      }),
    )
    .toBeVisible();
});

test("R11: with no documents the pane says so", async () => {
  stubApi({ submissions: { 1: workspace() } });
  const screen = await renderWorkspace();

  await screen.getByRole("button", { name: "Attached files" }).click();

  await expect
    .element(screen.getByText("There are no documents on this case."))
    .toBeVisible();
});

// R12

test("R12: a selected PDF shows beside the section with its pages as thumbnails; closing it gives the section the full width", async () => {
  stubApi({ submissions: { 1: workspace() }, documents: DOCUMENTS });
  const screen = await renderWorkspace();
  await openSection(screen, /Identity/);
  await screen.getByRole("button", { name: "Attached files" }).click();

  await screen.getByRole("button", { name: "Preview passport.pdf" }).click();

  await expect
    .element(screen.getByRole("heading", { name: "Preview of passport.pdf" }))
    .toBeVisible();
  const pages = screen.getByRole("navigation", { name: "Pages" });
  await expect
    .element(pages.getByRole("button", { name: "Page 2" }))
    .toBeVisible();
  await expect
    .element(pages.getByRole("button", { name: "Page 1" }))
    .toHaveAttribute("aria-current", "page");
  await pages.getByRole("button", { name: "Page 2" }).click();
  await expect
    .element(pages.getByRole("button", { name: "Page 2" }))
    .toHaveAttribute("aria-current", "page");
  await expect.element(screen.getByRole("separator")).toBeVisible();

  await screen.getByRole("button", { name: "Close", exact: true }).click();

  await expect
    .element(screen.getByRole("heading", { name: /Preview of/ }))
    .not.toBeInTheDocument();
  await expect.element(screen.getByRole("separator")).not.toBeInTheDocument();
  await expect
    .element(screen.getByRole("button", { name: "Preview passport.pdf" }))
    .not.toHaveAttribute("aria-current");
});

test("R12: a document that cannot be displayed says so and can be downloaded", async () => {
  stubApi({
    submissions: { 1: workspace() },
    documents: DOCUMENTS,
    content: () =>
      new Response(new Blob(["plain text"], { type: "text/plain" })),
  });
  const screen = await renderWorkspace();
  await screen.getByRole("button", { name: "Attached files" }).click();

  await screen.getByRole("button", { name: "Preview notes.txt" }).click();

  await expect
    .element(screen.getByText("A preview is not available for notes.txt."))
    .toBeVisible();
  await expect
    .element(screen.getByRole("button", { name: "Download notes.txt" }))
    .toBeVisible();
});

test("R12: an ID document the worker may not open has no thumbnail or preview, and says why", async () => {
  const calls = stubApi({
    submissions: { 1: workspace() },
    documents: [{ ...DOCUMENTS[1], canDownload: false }],
  });
  const screen = await renderWorkspace();
  await screen.getByRole("button", { name: "Attached files" }).click();

  await expect
    .element(screen.getByText("Needs the AO or reviewer role to open"))
    .toBeVisible();
  await expect
    .element(screen.getByRole("button", { name: /^Preview/ }))
    .not.toBeInTheDocument();

  await screen.getByRole("button", { name: "Thumbnails" }).click();
  await expect
    .element(screen.getByText("Needs the AO or reviewer role to open"))
    .toBeVisible();
  await expect
    .element(screen.getByRole("button", { name: /^Preview/ }))
    .not.toBeInTheDocument();
  expect(calls.some((c) => c.url.endsWith("/content"))).toBe(false);
});

// R13

test("R13: changing section keeps the top pane and the selected document, also through Overview", async () => {
  stubApi({ submissions: { 1: workspace() }, documents: DOCUMENTS });
  const screen = await renderWorkspace();
  await openSection(screen, /Identity/);
  await screen.getByRole("button", { name: "Attached files" }).click();
  await screen.getByRole("button", { name: "Preview passport.pdf" }).click();

  await openSection(screen, /Family/);
  await expect
    .element(screen.getByRole("heading", { name: "2. Family" }))
    .toBeVisible();
  await expect
    .element(screen.getByRole("region", { name: "Attached files" }))
    .toBeVisible();
  await expect
    .element(screen.getByRole("heading", { name: "Preview of passport.pdf" }))
    .toBeVisible();

  await nav(screen).getByRole("button", { name: "Overview" }).click();
  await openSection(screen, /Identity/);
  await expect
    .element(screen.getByRole("heading", { name: "Preview of passport.pdf" }))
    .toBeVisible();
  await expect
    .element(screen.getByRole("button", { name: "Preview passport.pdf" }))
    .toHaveAttribute("aria-current", "true");
});

test("R13: Attached files replaces Notes, and selecting the open one closes the pane", async () => {
  stubApi({ submissions: { 1: workspace() } });
  const screen = await renderWorkspace();
  const notesButton = screen.getByRole("button", { name: "Notes (2)" });
  const filesButton = screen.getByRole("button", { name: "Attached files" });

  await notesButton.click();
  await expect
    .element(screen.getByRole("region", { name: "Notes" }))
    .toBeVisible();

  await filesButton.click();
  await expect.element(filesButton).toHaveAttribute("aria-pressed", "true");
  await expect.element(notesButton).toHaveAttribute("aria-pressed", "false");
  await expect
    .element(screen.getByRole("region", { name: "Notes" }))
    .not.toBeInTheDocument();
  await expect
    .element(screen.getByRole("region", { name: "Attached files" }))
    .toBeVisible();

  await filesButton.click();
  await expect
    .element(screen.getByRole("region", { name: "Attached files" }))
    .not.toBeInTheDocument();
});

test("R13: the divider resizes by keyboard and by dragging, and neither side can be hidden", async () => {
  stubApi({ submissions: { 1: workspace() }, documents: DOCUMENTS });
  const screen = await renderWorkspace();
  await openSection(screen, /Identity/);
  await screen.getByRole("button", { name: "Attached files" }).click();
  await screen.getByRole("button", { name: "Preview passport.pdf" }).click();
  const divider = screen.getByRole("separator", {
    name: "Resize section and preview",
  });
  await expect.element(divider).toHaveAttribute("aria-valuenow", "50");
  await expect
    .element(divider)
    .toHaveAttribute("aria-controls", "assessment-content");

  (divider.element() as HTMLElement).focus();
  await userEvent.keyboard("{ArrowRight}");
  await expect.element(divider).toHaveAttribute("aria-valuenow", "55");
  await userEvent.keyboard("{ArrowLeft}{ArrowLeft}");
  await expect.element(divider).toHaveAttribute("aria-valuenow", "45");
  await userEvent.keyboard("{End}");
  await expect.element(divider).toHaveAttribute("aria-valuenow", "75");
  await userEvent.keyboard("{ArrowRight}");
  await expect.element(divider).toHaveAttribute("aria-valuenow", "75");
  await userEvent.keyboard("{Home}");
  await expect.element(divider).toHaveAttribute("aria-valuenow", "25");

  const target = divider.element() as HTMLElement;
  const box = target.parentElement!.getBoundingClientRect();
  const pointer = (type: string, clientX: number) =>
    target.dispatchEvent(
      new PointerEvent(type, { bubbles: true, clientX, pointerId: 1 }),
    );
  pointer("pointerdown", box.left + box.width * 0.25);
  pointer("pointermove", box.left + box.width * 0.6);
  await expect.element(divider).toHaveAttribute("aria-valuenow", "60");
  pointer("pointermove", box.right + 50);
  await expect.element(divider).toHaveAttribute("aria-valuenow", "75");
  pointer("pointermove", box.left - 50);
  await expect.element(divider).toHaveAttribute("aria-valuenow", "25");
  pointer("pointerup", box.left);

  const section = document.getElementById("assessment-content")!;
  expect(section.getBoundingClientRect().width).toBeGreaterThan(0);
  const preview = screen.getByRole("region", {
    name: "Preview of passport.pdf",
  });
  expect(
    (preview.element() as HTMLElement).getBoundingClientRect().width,
  ).toBeGreaterThan(0);
});

test("R13: opening another case resets the section, the selected document and the pane sizes", async () => {
  stubApi({
    submissions: { 1: workspace() },
    other: workspace({ id: OTHER_ID, referenceNumber: "IA-99999999" }),
    documents: DOCUMENTS,
  });
  const screen = await renderWorkspace();
  await openSection(screen, /Identity/);
  await screen.getByRole("button", { name: "Attached files" }).click();
  await screen.getByRole("button", { name: "Preview passport.pdf" }).click();
  (screen.getByRole("separator").element() as HTMLElement).focus();
  await userEvent.keyboard("{End}");

  await screen.getByRole("link", { name: "Open other case" }).click();

  await expect.element(screen.getByText("IA-99999999")).toBeVisible();
  await expect
    .element(nav(screen).getByRole("button", { name: "Overview" }))
    .toHaveAttribute("aria-current", "page");
  await expect.element(screen.getByRole("separator")).not.toBeInTheDocument();
  await expect
    .element(screen.getByRole("heading", { name: /Preview of/ }))
    .not.toBeInTheDocument();
});

// Limits

test("Limits: a mark's group names its question, and the pressed mark is shown by more than colour", async () => {
  stubApi({ submissions: { 1: workspace() } });
  const screen = await renderWorkspace();
  await openSection(screen, /Identity/);
  const verified = marks(screen, "First name").getByRole("button", {
    name: "Verified",
  });

  await verified.click();

  await expect.element(verified).toHaveTextContent("✓Verified");
  await expect
    .element(nav(screen).getByRole("button", { name: /Identity/ }))
    .toHaveTextContent("In progress");
});

test("Limits: on a narrow screen the panes stack and nothing is lost", async () => {
  await page.viewport(414, 896);
  stubApi({ submissions: { 1: workspace() }, documents: DOCUMENTS });
  const screen = await renderWorkspace();
  await openSection(screen, /Identity/);
  await screen.getByRole("button", { name: "Attached files" }).click();
  await screen.getByRole("button", { name: "Preview passport.pdf" }).click();

  const section = screen.getByRole("region", { name: "1. Identity" });
  const preview = screen.getByRole("region", {
    name: "Preview of passport.pdf",
  });
  await expect.element(preview).toBeInTheDocument();
  await expect.element(nav(screen)).toBeVisible();
  await expect.element(screen.getByRole("separator")).not.toBeInTheDocument();
  const sectionBox = (section.element() as HTMLElement).getBoundingClientRect();
  const previewBox = (preview.element() as HTMLElement).getBoundingClientRect();
  expect(previewBox.top).toBeGreaterThanOrEqual(sectionBox.bottom);
  expect(sectionBox.width).toBeGreaterThan(300);
  expect(previewBox.width).toBeGreaterThan(300);
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(414);
});

// Review follow-ups

test("R6: a mark is still shown after the workspace is opened again and refetched", async () => {
  stubApi({
    submissions: { 1: workspace() },
    other: workspace({ id: OTHER_ID, referenceNumber: "IA-99999999" }),
  });
  const screen = await renderWorkspace();
  await openSection(screen, /Identity/);
  await marks(screen, "First name")
    .getByRole("button", { name: "Verified" })
    .click();
  await expect.element(screen.getByText("Saved")).toBeVisible();

  await screen.getByRole("link", { name: "Open other case" }).click();
  await expect.element(screen.getByText("IA-99999999")).toBeVisible();
  await screen.getByRole("link", { name: "Open first case" }).click();
  await lastClient.refetchQueries();
  await openSection(screen, /Identity/);

  await expect
    .element(
      marks(screen, "First name").getByRole("button", { name: "Verified" }),
    )
    .toHaveAttribute("aria-pressed", "true");
  await expect
    .element(screen.getByText("Verified by MWORKER, 30 Sep 2026 at 10:00"))
    .toBeVisible();
});

test("R6: quick marks go out one at a time, in order, and the last choice wins", async () => {
  let releaseFirst!: () => void;
  const first = new Promise<void>((resolve) => (releaseFirst = resolve));
  const calls = stubApi({
    submissions: { 1: workspace() },
    markHolds: [first],
  });
  const screen = await renderWorkspace();
  await openSection(screen, /Identity/);
  const group = marks(screen, "First name");

  await group.getByRole("button", { name: "Verified" }).click();
  await group.getByRole("button", { name: "Incorrect" }).click();
  await expect
    .element(group.getByRole("button", { name: "Incorrect" }))
    .toHaveAttribute("aria-pressed", "true");
  // The second waits for the first's answer.
  await new Promise((settle) => setTimeout(settle, 100));
  expect(calls.filter((c) => c.url.endsWith("/marks"))).toHaveLength(1);

  releaseFirst();

  await expect
    .element(screen.getByText("Incorrect by MWORKER, 30 Sep 2026 at 10:00"))
    .toBeVisible();
  await expect.element(screen.getByText("Saved")).toBeVisible();
  await expect
    .element(group.getByRole("button", { name: "Incorrect" }))
    .toHaveAttribute("aria-pressed", "true");
  expect(
    calls
      .filter((c) => c.url.endsWith("/marks"))
      .map((c) => (c.body as { mark: unknown }).mark),
  ).toEqual(["VERIFIED", "INCORRECT"]);
});

test("R6: a read already in flight when a mark is saved does not bring the old mark back", async () => {
  let releaseRead!: () => void;
  const stub: Stub = { submissions: { 1: workspace() } };
  stubApi(stub);
  const screen = await renderWorkspace();
  await openSection(screen, /Identity/);
  stub.holdRead = new Promise<void>((resolve) => (releaseRead = resolve));
  // A refetch that reads the case before the mark.
  void lastClient.invalidateQueries();
  await new Promise((settle) => setTimeout(settle, 50));
  stub.holdRead = undefined;

  await marks(screen, "First name")
    .getByRole("button", { name: "Verified" })
    .click();
  await expect.element(screen.getByText("Saved")).toBeVisible();
  releaseRead();
  await new Promise((settle) => setTimeout(settle, 100));

  await expect
    .element(
      marks(screen, "First name").getByRole("button", { name: "Verified" }),
    )
    .toHaveAttribute("aria-pressed", "true");
});

test("R6: saved and failed messages belong to the submission they were made on", async () => {
  const submissions = [
    {
      number: 1,
      submittedAt: "2026-09-20T18:00:00Z",
      submittedBy: { kind: "APPLICANT" as const, idir: null },
    },
    {
      number: 2,
      submittedAt: "2026-09-28T18:00:00Z",
      submittedBy: { kind: "APPLICANT" as const, idir: null },
    },
  ];
  stubApi({
    submissions: {
      1: workspace({
        submissions,
        submission: 1,
        isLatest: false,
        canMark: false,
      }),
      2: workspace({ submissions, submission: 2 }),
    },
  });
  const screen = await renderWorkspace();
  await openSection(screen, /Identity/);
  await marks(screen, "First name")
    .getByRole("button", { name: "Verified" })
    .click();
  await expect.element(screen.getByText("Saved")).toBeVisible();

  await screen.getByRole("button", { name: /Submission/ }).click();
  await screen.getByRole("option", { name: /20 Sep 2026/ }).click();

  await expect
    .element(screen.getByText("You are viewing an earlier submission"))
    .toBeVisible();
  await expect.element(screen.getByText("Saved")).not.toBeInTheDocument();
});

test("R14: an earlier submission that fails to load leaves the workspace on the latest and says which", async () => {
  const submissions = [
    {
      number: 1,
      submittedAt: "2026-09-20T18:00:00Z",
      submittedBy: { kind: "APPLICANT" as const, idir: null },
    },
    {
      number: 2,
      submittedAt: "2026-09-28T18:00:00Z",
      submittedBy: { kind: "APPLICANT" as const, idir: null },
    },
  ];
  stubApi({
    submissions: { 2: workspace({ submissions, submission: 2 }) },
    failSubmission: { 1: { status: 404, body: { status: 404 } } },
  });
  const screen = await renderWorkspace();
  await openSection(screen, /Identity/);

  await screen.getByRole("button", { name: /Submission/ }).click();
  await screen.getByRole("option", { name: /20 Sep 2026/ }).click();

  await expect
    .element(screen.getByRole("alert"))
    .toHaveTextContent(
      "Submission 1 could not be loaded. The latest submission is shown instead.",
    );
  await expect
    .element(screen.getByRole("heading", { name: "1. Identity" }))
    .toBeVisible();
  await expect
    .element(
      marks(screen, "First name").getByRole("button", { name: "Verified" }),
    )
    .toBeEnabled();
  await expect
    .element(screen.getByText("You are viewing an earlier submission"))
    .not.toBeInTheDocument();
});

test("R10: text typed while a note is saving is kept; only what was sent is cleared", async () => {
  let releaseNote!: () => void;
  stubApi({
    submissions: { 1: workspace() },
    holdNote: new Promise<void>((resolve) => (releaseNote = resolve)),
  });
  const screen = await renderWorkspace();
  await screen.getByRole("button", { name: "Notes (2)" }).click();
  const box = screen.getByRole("textbox", { name: "Add a note" });
  await box.fill("First thought.");
  await screen.getByRole("button", { name: "Add note" }).click();

  await box.fill("First thought. And another");
  releaseNote();

  await expect
    .element(screen.getByRole("button", { name: "Notes (3)" }))
    .toBeVisible();
  await expect.element(box).toHaveValue("And another");
});

test("R4: the navigator's toggle keeps focus when it collapses and expands, and controls only a list that is there", async () => {
  stubApi({ submissions: { 1: workspace() } });
  const screen = await renderWorkspace();
  const hide = screen.getByRole("button", { name: "Hide navigator" });
  await expect
    .element(hide)
    .toHaveAttribute("aria-controls", "assessment-navigator-list");
  const element = hide.element();

  await hide.click();

  const show = screen.getByRole("button", { name: "Show navigator" });
  expect(show.element()).toBe(element);
  expect(document.activeElement).toBe(element);
  await expect.element(show).not.toHaveAttribute("aria-controls");

  await userEvent.keyboard("{Enter}");
  await expect
    .element(screen.getByRole("button", { name: "Hide navigator" }))
    .toHaveFocus();
});

test("R12: closing the preview puts focus on the document's button, or on Attached files when it is closed", async () => {
  stubApi({ submissions: { 1: workspace() }, documents: DOCUMENTS });
  const screen = await renderWorkspace();
  const files = screen.getByRole("button", { name: "Attached files" });
  await files.click();
  await screen.getByRole("button", { name: "Preview passport.pdf" }).click();

  await screen.getByRole("button", { name: "Close", exact: true }).click();
  await expect
    .element(screen.getByRole("button", { name: "Preview passport.pdf" }))
    .toHaveFocus();

  await screen.getByRole("button", { name: "Preview passport.pdf" }).click();
  await files.click();
  await screen.getByRole("button", { name: "Close", exact: true }).click();
  await expect.element(files).toHaveFocus();
});

test("R12: each document downloads once while the case is open, shared by thumbnail and preview", async () => {
  const calls = stubApi({
    submissions: { 1: workspace() },
    other: workspace({ id: OTHER_ID, referenceNumber: "IA-99999999" }),
    documents: [DOCUMENTS[0]],
  });
  const contentCalls = () =>
    calls.filter((c) => c.url.endsWith("/content")).length;
  const screen = await renderWorkspace();
  await screen.getByRole("button", { name: "Attached files" }).click();
  await screen.getByRole("button", { name: "Thumbnails" }).click();
  await expect.poll(contentCalls).toBe(1);

  await screen.getByRole("button", { name: "Preview passport.pdf" }).click();
  await expect
    .element(screen.getByRole("navigation", { name: "Pages" }))
    .toBeVisible();
  await screen.getByRole("button", { name: "Close", exact: true }).click();
  await screen.getByRole("button", { name: "List" }).click();
  await screen.getByRole("button", { name: "Thumbnails" }).click();
  await screen.getByRole("button", { name: "Preview passport.pdf" }).click();
  await expect
    .element(screen.getByRole("navigation", { name: "Pages" }))
    .toBeVisible();
  expect(contentCalls()).toBe(1);

  // Another case starts with nothing held; coming back downloads again.
  await screen.getByRole("link", { name: "Open other case" }).click();
  await expect.element(screen.getByText("IA-99999999")).toBeVisible();
  await screen.getByRole("link", { name: "Open first case" }).click();
  await screen.getByRole("button", { name: "Attached files" }).click();
  await screen.getByRole("button", { name: "Preview passport.pdf" }).click();
  await expect.poll(contentCalls).toBe(2);
});

test("R13: in a long section the preview stays in view, toolbar and page, while the section scrolls", async () => {
  stubApi({
    submissions: { 1: workspace({ sections: longSection(30) }) },
    documents: DOCUMENTS,
  });
  const screen = await renderWorkspace();
  await openSection(screen, /Income/);
  await screen.getByRole("button", { name: "Attached files" }).click();
  await screen.getByRole("button", { name: "Preview passport.pdf" }).click();
  const close = screen.getByRole("button", { name: "Close", exact: true });
  await expect.element(close).toBeVisible();
  await expect
    .element(screen.getByRole("navigation", { name: "Pages" }))
    .toBeVisible();

  screen
    .getByRole("heading", { name: "Question 30" })
    .element()
    .scrollIntoView();
  await new Promise((settle) => setTimeout(settle, 100));

  const last = screen
    .getByRole("heading", { name: "Question 30" })
    .element()
    .getBoundingClientRect();
  expect(last.bottom).toBeLessThanOrEqual(window.innerHeight);
  expect(window.scrollY).toBeGreaterThan(0);
  const toolbar = close.element().getBoundingClientRect();
  expect(toolbar.top).toBeGreaterThanOrEqual(0);
  expect(toolbar.bottom).toBeLessThanOrEqual(window.innerHeight);
  const pages = screen
    .getByRole("navigation", { name: "Pages" })
    .element()
    .getBoundingClientRect();
  expect(pages.top).toBeLessThan(window.innerHeight);
});
