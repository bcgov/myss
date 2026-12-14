import {
  AttachmentUploadError,
  attachmentErrorMessage,
} from "@/api/attachments";
import { INTAKE_KEYWORDS } from "@/hooks/useIntake";

// What an applicant is told when a document on their application could not be
// added or removed: shared by the general uploader and the form's own
// document upload questions.

export const GENERAL_REFUSAL =
  "The document could not be uploaded. Try again later.";
const NOT_EDITABLE =
  "This application can no longer be changed, so documents cannot be added or removed. Reload to see its status.";

export function refusalMessage(reason: unknown): string {
  if (reason instanceof AttachmentUploadError) {
    if (reason.keyword === INTAKE_KEYWORDS.notEditable) return NOT_EDITABLE;
    return attachmentErrorMessage(reason.keyword) ?? GENERAL_REFUSAL;
  }
  return GENERAL_REFUSAL;
}
