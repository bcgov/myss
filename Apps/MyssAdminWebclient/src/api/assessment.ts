import { throwApplicationRequestError } from "@myss/web-common/api";
import { authHeaders } from "@myss/web-common/auth";

import { API_URL } from "@/constants";

// Calls to the worker assessment workspace: one application's sections,
// answers, marks, notes, updates and earlier submissions in one response, and
// the mark of one answer. The server works out everything shown; the browser
// only draws it. Pick-up and notes use the review calls in api/review.ts.
//
// Contract: Docs/Specs/worker-assessment-tool/plan.md, "API contract".

/** Who did something to the application. */
export interface WorkspaceActor {
  kind: "APPLICANT" | "WORKER" | "SYSTEM";
  /** The worker's IDIR user name, when a worker did it. */
  idir: string | null;
}

/** A worker's mark on one answer. No mark (null) is Not reviewed. */
export type AnswerMark = "VERIFIED" | "INCORRECT" | "MISSING_INFORMATION";

/** A section's status, worked out by the server from its answers' marks. */
export type SectionStatus =
  "TO_DO" | "IN_PROGRESS" | "VERIFIED" | "NEEDS_ATTENTION";

/** One file submitted for a document question. */
export interface WorkspaceFile {
  id: string;
  fileName: string | null;
  /** False when the file has since been removed from the application. */
  available: boolean;
}

/** One question the applicant saw, with its answer and mark. */
export interface WorkspaceItem {
  /** The answer's key, such as "sin" or "children[1].childFirstName". */
  key: string;
  /** The question, as plain text. */
  label: string;
  /** Which row of a repeated question this is, such as "Child 2". */
  rowLabel: string | null;
  kind: "ANSWER" | "DOCUMENTS";
  /** Display text; null when unanswered, and for a document question. */
  value: string | null;
  /** The files submitted for a document question; empty otherwise. */
  files: WorkspaceFile[];
  mark: AnswerMark | null;
  /** The IDIR of the worker who set the mark. */
  markedBy: string | null;
  markedAt: string | null;
}

/** One eligibility category's questions, in form order. */
export interface WorkspaceSection {
  id: string;
  title: string;
  status: SectionStatus;
  items: WorkspaceItem[];
}

/** One internal note, newest first. */
export interface WorkspaceNote {
  text: string;
  /** The IDIR of the worker who wrote it. */
  author: string;
  createdAt: string;
}

/** One answer the applicant changed between two submissions. */
export interface WorkspaceAnswerChange {
  label: string;
  rowLabel: string | null;
  from: string | null;
  to: string | null;
}

/** One entry of Latest Updates. Marks are never listed. */
export interface WorkspaceUpdate {
  kind: "HISTORY" | "NOTE" | "DOCUMENTS_ADDED" | "ANSWERS_CHANGED";
  actor: WorkspaceActor;
  occurredAt: string;
  /** HISTORY: one of the review history codes. */
  code: string | null;
  /** NOTE: the note's text. */
  text: string | null;
  /** DOCUMENTS_ADDED: how many. */
  documentCount: number | null;
  /** ANSWERS_CHANGED: each changed answer. */
  changes: WorkspaceAnswerChange[];
}

/** One submission of the application, oldest first, numbered from 1. */
export interface WorkspaceSubmission {
  number: number;
  submittedAt: string;
  submittedBy: WorkspaceActor;
}

/** Everything the assessment workspace shows for one submission. */
export interface WorkspacePayload {
  id: string;
  referenceNumber: string;
  /** One of the application status codes. */
  status: string;
  /** What the pick-up and note calls must send back. */
  streamVersion: number;
  /** The IDIR of the assigned worker. */
  assignee: string | null;
  assignedToMe: boolean;
  canPickUp: boolean;
  /** False on an earlier submission, and for anyone but the assignee. */
  canMark: boolean;
  canAddNote: boolean;
  contact: {
    name: string | null;
    method: "PHONE" | "EMAIL" | null;
    value: string | null;
  };
  /** The latest submission's date and submitter. */
  submittedAt: string;
  submittedBy: WorkspaceActor;
  /** The newest entry in updates. */
  updatedAt: string;
  submissions: WorkspaceSubmission[];
  /** The number of the submission shown. */
  submission: number;
  isLatest: boolean;
  sections: WorkspaceSection[];
  notes: WorkspaceNote[];
  updates: WorkspaceUpdate[];
}

/** The body of a mark. A null mark returns the answer to Not reviewed. */
export interface MarkInput {
  key: string;
  mark: AnswerMark | null;
  /** The submission the worker saw, so an old tab cannot mark a newer one. */
  submission: number;
}

/** The refusal keywords of a mark (409). */
export const MARK_KEYWORDS = {
  assignedToAnother: "INTAKE.REVIEW.ASSIGNED_TO_ANOTHER",
  notAllowed: "INTAKE.REVIEW.NOT_ALLOWED",
  submissionSuperseded: "INTAKE.REVIEW.SUBMISSION_SUPERSEDED",
} as const;

const BASE_URL = `${API_URL}/v1/intake/review/applications`;

/**
 * One application's workspace, at the latest submission unless a number is
 * given. 404 for an unknown or never submitted application or submission.
 */
export async function getWorkspace(
  id: string,
  submission?: number | null,
): Promise<WorkspacePayload> {
  const query = submission ? `?submission=${submission}` : "";
  const res = await fetch(
    `${BASE_URL}/${encodeURIComponent(id)}/workspace${query}`,
    { headers: authHeaders() },
  );
  if (!res.ok) await throwApplicationRequestError(res);
  return (await res.json()).payload;
}

/** Sets or clears one answer's mark. Answers with the latest workspace. */
export async function setMark(
  id: string,
  input: MarkInput,
): Promise<WorkspacePayload> {
  const res = await fetch(`${BASE_URL}/${encodeURIComponent(id)}/marks`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(input),
  });
  if (!res.ok) await throwApplicationRequestError(res);
  return (await res.json()).payload;
}
