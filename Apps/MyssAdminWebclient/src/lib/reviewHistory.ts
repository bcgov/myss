import type { ReviewHistoryCode } from "@/api/review";

// Display text for each review history code, shared by the review page's
// history and the assessment workspace's Latest Updates. Interim, like the
// status labels.
export const HISTORY_LABELS: Record<ReviewHistoryCode, string> = {
  SUBMIT: "Submitted",
  RESUBMIT: "Re-submitted",
  PICK_UP: "Picked up for review",
  RELEASE: "Released to the queue",
  REQUEST_MORE_INFO: "More information requested",
  ESCALATE: "Escalated",
  ACCEPT: "Accepted",
  DENY: "Denied",
  WITHDRAW: "Withdrawn",
  PROMOTED: "Promoted",
  PROMOTION_FAILED: "Promotion failed",
};

/** A history code's text; the code itself when none is mapped. */
export function historyLabel(code: string): string {
  return HISTORY_LABELS[code as ReviewHistoryCode] ?? code;
}
