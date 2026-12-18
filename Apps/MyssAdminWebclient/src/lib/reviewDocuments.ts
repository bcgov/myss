import { plainText } from "@myss/formio";

import type {
  DocumentRequirementPayload,
  ReviewAttachmentPayload,
} from "@/api/review";
import { idDocumentLabel } from "@/lib/idDocuments";

// How a document on a submitted application is named and categorised, the
// same on the review page and in the assessment workspace.

/** An ID document's label and type, or any other file's name. */
export function describeDocument(doc: ReviewAttachmentPayload): string {
  if (doc.idPerson && doc.idSlot) {
    const kind = doc.idTypeLabel ? `: ${doc.idTypeLabel}` : "";
    return `${idDocumentLabel(doc.idPerson, doc.idSlot)}${kind}`;
  }
  return doc.fileName;
}

/** The document question each file was submitted for, by file id, as plain text. */
export function documentQuestionLabels(
  requirements: DocumentRequirementPayload[] | undefined,
): Map<string, string> {
  return new Map(
    requirements
      ?.filter((row) => row.questionKey)
      .flatMap((row) =>
        row.attachmentIds.map(
          (id) => [id, plainText(row.label, undefined)] as const,
        ),
      ),
  );
}

/**
 * A file's category: whose ID it is and which slot, the question it was
 * submitted for, or "Uncategorized".
 */
export function documentCategory(
  doc: ReviewAttachmentPayload,
  questionLabels: Map<string, string>,
): string {
  if (doc.idPerson && doc.idSlot) {
    return idDocumentLabel(doc.idPerson, doc.idSlot);
  }
  return questionLabels.get(doc.id) ?? "Uncategorized";
}
