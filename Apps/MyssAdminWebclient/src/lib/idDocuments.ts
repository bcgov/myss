// How ID documents are named on screen, the same on the worker override
// panel and the review screen: "Primary ID (applicant)", "Secondary ID
// (partner)" and so on.

export type IdDocumentPersonName = "Applicant" | "Partner";
export type IdDocumentSlotName = "Primary" | "Secondary";

export function idDocumentLabel(
  person: IdDocumentPersonName,
  slot: IdDocumentSlotName,
): string {
  return `${slot} ID (${person.toLowerCase()})`;
}

/** Plain-language reasons for the API's upload refusal keywords. */
const REFUSALS: Record<string, string> = {
  "DOC.UPLOAD.EMPTY": "The file is empty.",
  "DOC.UPLOAD.TOO_LARGE": "The file is larger than 5 MB.",
  "DOC.UPLOAD.TYPE_NOT_ALLOWED":
    "Only PDF, PNG and JPEG files can be uploaded.",
  "DOC.UPLOAD.INFECTED":
    "The virus scan flagged this file, so it was not stored. Scan the ID again and upload the new copy.",
  "DOC.SCAN.UNAVAILABLE":
    "The virus scanner is unavailable, so the file was not stored. Try again later.",
  "DOC.ID.TYPE_INVALID": "Choose an ID type from the list.",
  "DOC.ID.SLOT_CONFLICT":
    "Another file was uploaded into this slot at the same moment. Reload the page to see it, then replace it if needed.",
  "INTAKE.APPLICATION.NOT_EDITABLE":
    "This application was withdrawn or decided and no longer takes documents.",
};

export function idDocumentRefusal(
  status: number | null,
  keyword: string | null,
): string {
  if (keyword && REFUSALS[keyword]) return REFUSALS[keyword];
  if (status === 403)
    return "You need the Applicant Override or System administrator role to upload ID documents.";
  return "The file could not be uploaded. Try again.";
}

export function formatFileSize(sizeBytes: number): string {
  if (sizeBytes < 1024) return `${sizeBytes} bytes`;
  if (sizeBytes < 1024 * 1024) return `${Math.round(sizeBytes / 1024)} KB`;
  return `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Saves a downloaded blob under its original name. */
export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  // After the click has handed the URL to the download.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
