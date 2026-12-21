# Plan: Worker assessment tool

**Spec:** [spec.md](spec.md)
**Status:** Built, not yet tried with the real form and services (T11)
**Approved by:** Manuel Rodriguez asked for the plan and the build together, 2026-12-17

## Approach

The staff API works out everything the workspace shows and returns it in one response: the sections, each answer as display text, its mark, the section statuses, the updates and the earlier submissions. The browser only draws it. The server needs the same logic to refuse a mark on a question that does not exist and to compare answers when an application is resubmitted, so keeping it in one place avoids two versions that can disagree.

Each mark is an event on the application's existing history, like a note. Nothing is overwritten, so who marked what and when, and how each earlier submission was marked, can always be worked out. No database migration is needed.

The workspace is a new page at `/applications/:id/assessment`. The queue links to it. The current review page stays at `/applications/:id` with the decision actions.

## What exists already

| Path | Reuse or change | Notes |
|---|---|---|
| `Apps/MyssFormSpec/FormSpecValidator.cs` | Change | Already decides which questions an applicant saw, including repeat sections. Add a way to list them, beside `FindDocumentUploads`. |
| `Apps/MyssData/Intake/ApplicationEvents.cs`, `ApplicationState.cs` | Change | Add the mark event and keep every submission, not only the latest. |
| `Apps/MyssAdminApi/Services/Intake/ReviewService.cs` | Reuse | Pick-up and notes are used as they are. |
| `Apps/MyssAdminApi/Services/Intake/ReviewAttachmentsService.cs` | Reuse | Document list, role limit and download audit. |
| `Apps/MyssWebCommon/src/components/documentPreview/` | Change | Add page thumbnails, and a small thumbnail of a whole document. |
| `Apps/MyssAdminWebclient/src/widgets/review/` | Reuse | `ReviewQueue` changes its link. The review page is otherwise unchanged. |

## API contract

Both routes use the existing worker policy. JSON is camelCase inside the usual `payload` envelope.

### `GET v1/intake/review/applications/{id}/workspace?submission={number}`

`submission` is optional and defaults to the latest. Answers 404 for an unknown or never submitted application, or an unknown submission number, and 502 when the form cannot be read.

```ts
interface Actor { kind: "APPLICANT" | "WORKER" | "SYSTEM"; idir: string | null }
type Mark = "VERIFIED" | "INCORRECT" | "MISSING_INFORMATION";
type SectionStatus = "TO_DO" | "IN_PROGRESS" | "VERIFIED" | "NEEDS_ATTENTION";

interface Workspace {
  id: string;
  referenceNumber: string;
  status: string;            // existing application status codes
  streamVersion: number;     // what the existing pick-up and note calls need
  assignee: string | null;   // IDIR
  assignedToMe: boolean;
  canPickUp: boolean;
  canMark: boolean;          // false on an earlier submission
  canAddNote: boolean;
  contact: { name: string | null; method: "PHONE" | "EMAIL" | null; value: string | null };
  submittedAt: string;       // latest submission
  submittedBy: Actor;        // latest submission
  updatedAt: string;         // newest entry in updates
  submissions: { number: number; submittedAt: string; submittedBy: Actor }[]; // oldest first, from 1
  submission: number;        // the one shown
  isLatest: boolean;
  sections: { id: string; title: string; status: SectionStatus; items: Item[] }[];
  notes: { text: string; author: string; createdAt: string }[]; // newest first
  updates: Update[];         // newest first
}
interface Item {
  key: string;               // e.g. "sin" or "children[1].childFirstName"
  label: string;             // plain text
  rowLabel: string | null;   // e.g. "Child 2"
  kind: "ANSWER" | "DOCUMENTS";
  value: string | null;      // display text; null when unanswered, and for DOCUMENTS
  files: { id: string; fileName: string | null; available: boolean }[]; // DOCUMENTS only
  mark: Mark | null;         // null is Not reviewed
  markedBy: string | null;
  markedAt: string | null;
}
interface Update {
  kind: "HISTORY" | "NOTE" | "DOCUMENTS_ADDED" | "ANSWERS_CHANGED";
  actor: Actor;
  occurredAt: string;
  code: string | null;          // HISTORY: existing history codes
  text: string | null;          // NOTE
  documentCount: number | null; // DOCUMENTS_ADDED
  changes: { label: string; rowLabel: string | null; from: string | null; to: string | null }[]; // ANSWERS_CHANGED
}
```

### `POST v1/intake/review/applications/{id}/marks`

Body: `{ "key": string, "mark": Mark | null, "submission": number }`. A null mark returns the answer to Not reviewed. Answers 200 with the latest `Workspace`.

| Refusal | Answer |
|---|---|
| Unknown mark value, or a key that is not a question shown on this submission | 400 |
| Unknown or never submitted application | 404 |
| Assigned to another worker | 409 `INTAKE.REVIEW.ASSIGNED_TO_ANOTHER` |
| Not under review | 409 `INTAKE.REVIEW.NOT_ALLOWED` |
| The applicant has resubmitted since the page was loaded | 409 `INTAKE.REVIEW.SUBMISSION_SUPERSEDED` |

The caller sends no stream version. If another write lands at the same moment, the server reloads, checks the rules again and retries, so quick marking does not fail.

## Decisions

| Decision | Alternatives considered | Why |
|---|---|---|
| The category property's name is a setting, `Review:EligibilityCategoryProperty`, defaulting to `eligibilityCategory` | Use `section`, `questionRole`, `eligibilityCriteria` or `hr0080SubHeading` | Reviewers on PR 172 say each question will be tagged with an eligibility category, but the example shown has no property by that name. A setting means no code change when the name is known. Until then forms show one "Application" section (R4). |
| Marks are events | A marks table | Keeps the history R6 and R14 need, with no migration. |
| A mark names the submission it was made on | Send the stream version | A worker with an old tab must not mark an answer they have not seen. |
| In a repeated section, a row keeps its marks only if the whole row is unchanged | Compare answer by answer | Rows have no lasting identity. If one child is removed, replaced or moved, a matching "Yes" could otherwise keep a Verified meant for another child. Checking a corrected row again costs less than a wrong Verified. |
| Attached files opens as a list, with thumbnails one click away | Open as a grid | A thumbnail downloads the file, and for an ID document that access is recorded. Opening the pane alone should not do that. |
| Contact shows the phone number, or the email if there is none | Ask for a preferred method | Accounts do not store a preferred method. |
| Workers are shown by IDIR user name | Show full names | The application stores only the user name. |

## How each requirement is checked

| Requirement | Check | Automated? |
|---|---|---|
| R1 | API: 404 cases. Browser: queue link, Overview first, pick-up | Yes |
| R2 | API: contact fallback, submitter. Browser: "Not provided", "Not assigned", "(me)" | Yes |
| R3 | API: order, changes between submissions, marks left out. Browser: wording | Yes |
| R4 | Unit: grouping, order, hidden category, "Other", "Application". Browser: navigator | Yes |
| R5 | Unit: display text, blanks, hidden, repeated rows, files. Browser: rendering | Yes |
| R6 | API: set, replace, clear, record. Browser: saved and failed states | Yes |
| R7 | Unit: every row of the status table. Browser: updates after a save | Yes |
| R8 | API: every refusal, marks kept after release. Browser: read-only view and reason | Yes |
| R9 | Unit: unchanged, changed, files, repeated rows | Yes |
| R10 | Browser: order, count, read-only, unsaved text kept | Yes |
| R11 | Browser: list, grid, categories, empty | Yes |
| R12 | Browser: preview, thumbnails, close, no permission. Existing API tests cover the audit | Yes |
| R13 | Browser: each rule, with mouse and keyboard | Yes |
| R14 | API: earlier marks and answers, read-only. Browser: switching and returning | Yes |
| Limits | Browser: keyboard and roles. Layout and contrast looked at by a person | Partly |

## Risks and rollback

- **The real form may not match.** The current `income-assistance-poc` with its tags is in Strapi, not the repo. Tests use a synthetic tagged form. Check with the real export before release.
- **Complex visibility rules.** The server does not evaluate Form.io's advanced (JSON logic) conditions and treats those questions as shown, so some may appear as "No answer". This is how submissions are already validated.
- **Long histories.** Each mark adds an event, and the queue reads every event. Fine at pilot volume; a summary table is the known next step.
- **Rollback.** Point the queue link back to the review page. Mark events already saved are ignored by the older code.
