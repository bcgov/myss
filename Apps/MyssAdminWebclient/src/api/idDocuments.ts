import { authHeaders } from "@myss/web-common/auth";

import { API_URL } from "@/constants";

// Calls to the ID documents API of a worker override application
// (/v1/intake/worker-override/applications/{id}/id-documents): an Applicant
// Override (AO) worker uploads the applicant's (and partner's) scanned primary
// and secondary ID for an applicant who cannot upload their own. The API runs
// the citizen upload pipeline (type and size rules, ClamAV scan), keeps a
// replaced file as superseded, and audits every upload and download.
//
// Raw fetches with authHeaders(), as api/review.ts.

export type IdDocumentPerson = "Applicant" | "Partner";
export type IdDocumentSlot = "Primary" | "Secondary";

/** One kind of ID the picker offers. Mirrors IdDocumentTypeModel. */
export interface IdDocumentType {
  code: string;
  label: string;
}

/** The current file in one slot. Mirrors IdDocumentModel. */
export interface IdDocumentPayload {
  id: string;
  person: IdDocumentPerson;
  slot: IdDocumentSlot;
  idType: string;
  idTypeLabel: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  uploadedAt: string;
  /** The IDIR user name of the worker who uploaded it. */
  uploadedBy?: string | null;
}

/** The panel. Mirrors IdDocumentsPanelModel. */
export interface IdDocumentsPanelPayload {
  /** The current files, one per filled slot. */
  documents: IdDocumentPayload[];
  primaryTypes: IdDocumentType[];
  secondaryTypes: IdDocumentType[];
  /** Whether the caller may upload (holds the AO or ADMIN role). */
  canUpload: boolean;
}

/** A refused upload or read: the HTTP status and the API's keyword, if any. */
export class IdDocumentRequestError extends Error {
  readonly status: number;
  readonly keyword: string | null;

  constructor(status: number, keyword: string | null) {
    super(
      `ID document request failed (${status}${keyword ? `, ${keyword}` : ""})`,
    );
    this.name = "IdDocumentRequestError";
    this.status = status;
    this.keyword = keyword;
  }
}

function baseUrl(applicationId: string): string {
  return `${API_URL}/v1/intake/worker-override/applications/${encodeURIComponent(applicationId)}/id-documents`;
}

async function refusal(res: Response): Promise<IdDocumentRequestError> {
  let keyword: string | null = null;
  try {
    const body = await res.json();
    if (typeof body?.keyword === "string") keyword = body.keyword;
  } catch {
    // No problem body: the status alone says enough.
  }
  return new IdDocumentRequestError(res.status, keyword);
}

/** The panel: current files, the ID types for each slot, and whether the caller may upload. */
export async function getIdDocuments(
  applicationId: string,
): Promise<IdDocumentsPanelPayload> {
  const res = await fetch(baseUrl(applicationId), { headers: authHeaders() });
  if (!res.ok) throw await refusal(res);
  return (await res.json()).payload;
}

export interface IdDocumentUploadInput {
  person: IdDocumentPerson;
  slot: IdDocumentSlot;
  idType: string;
  file: File;
}

/**
 * Uploads a file into a slot. The browser sets the multipart boundary, so
 * only the auth header is sent with it.
 */
export async function uploadIdDocument(
  applicationId: string,
  input: IdDocumentUploadInput,
): Promise<IdDocumentPayload> {
  const form = new FormData();
  form.append("person", input.person);
  form.append("slot", input.slot);
  form.append("idType", input.idType);
  form.append("file", input.file, input.file.name);
  const res = await fetch(baseUrl(applicationId), {
    method: "POST",
    headers: authHeaders(),
    body: form,
  });
  if (!res.ok) throw await refusal(res);
  return (await res.json()).payload;
}

/** Fetches one ID document's content; the caller saves it from an object URL. */
export async function downloadIdDocument(
  applicationId: string,
  attachmentId: string,
): Promise<Blob> {
  const res = await fetch(
    `${baseUrl(applicationId)}/${encodeURIComponent(attachmentId)}/content`,
    { headers: authHeaders() },
  );
  if (!res.ok) throw await refusal(res);
  return res.blob();
}
