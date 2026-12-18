import { ApplicationRequestError } from "@myss/web-common/api";

import {
  MARK_KEYWORDS,
  type AnswerMark,
  type SectionStatus,
  type WorkspaceActor,
  type WorkspacePayload,
} from "@/hooks/useAssessment";
import { formatBcDateTime } from "@/lib/bcTime";

// The workspace's wording, in one place: marks, section statuses, actors and
// the reasons a mark is refused or the page is read-only.

export const MARK_LABELS: Record<AnswerMark, string> = {
  VERIFIED: "Verified",
  INCORRECT: "Incorrect",
  MISSING_INFORMATION: "Missing information",
};

export const MARKS: AnswerMark[] = [
  "VERIFIED",
  "INCORRECT",
  "MISSING_INFORMATION",
];

export const SECTION_STATUS_LABELS: Record<SectionStatus, string> = {
  TO_DO: "To do",
  IN_PROGRESS: "In progress",
  VERIFIED: "Verified",
  NEEDS_ATTENTION: "Needs attention",
};

export function actorName(actor: WorkspaceActor): string {
  if (actor.kind === "WORKER") return actor.idir ?? "A worker";
  return actor.kind === "APPLICANT" ? "the applicant" : "the system";
}

export function formatWhen(value: string): string {
  return formatBcDateTime(value);
}

/** "Child 2" after a repeated question's label. */
export function itemTitle(label: string, rowLabel: string | null): string {
  return rowLabel ? `${label} (${rowLabel})` : label;
}

/**
 * Why marks cannot be changed on the shown submission, or null when they can.
 */
export function readOnlyReason(workspace: WorkspacePayload): string | null {
  if (workspace.canMark) return null;
  if (!workspace.isLatest) {
    return "This is an earlier submission, so its marks cannot be changed.";
  }
  if (workspace.assignee && !workspace.assignedToMe) {
    return `${workspace.assignee} has this case. Only they can change marks.`;
  }
  if (workspace.status !== "UNDER_REVIEW") {
    return workspace.canPickUp
      ? "Nobody has picked up this case. Pick it up to mark answers."
      : "This case is not under review, so its marks are read-only.";
  }
  return "You cannot change marks on this case.";
}

/** Why a mark was not saved, worded for each refusal and a lost connection. */
export function markFailure(error: unknown): string {
  if (error instanceof ApplicationRequestError) {
    switch (error.keyword) {
      case MARK_KEYWORDS.assignedToAnother:
        return "Not saved: another worker now has this case, and only they can change marks.";
      case MARK_KEYWORDS.notAllowed:
        return "Not saved: this case is no longer under review, so marks cannot be changed.";
      case MARK_KEYWORDS.submissionSuperseded:
        return "Not saved: the applicant has resubmitted since this page loaded. The latest submission has been loaded; check the answer again.";
    }
    return "Not saved: the mark was refused. Reload the page and try again.";
  }
  // fetch rejects with a TypeError when no answer comes back at all.
  if (error instanceof TypeError) {
    return "Not saved: the connection was lost. Check your connection and try again.";
  }
  return "Not saved. Try again.";
}
