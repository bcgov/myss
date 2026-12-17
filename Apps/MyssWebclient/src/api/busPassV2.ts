import { API_URL } from "@/constants";
import { readValidationErrors, SubmissionRejectedError } from "@/api/forms";

// Calls to the Bus Pass V2 API (/v1/bus-pass/v2, ADR-0012). Copied from
// busPass.ts so V2's contract can change without touching V1's. Public like V1:
// no authHeaders(). The endpoint answers 404 while the BusPassV2 flag is off.

/** The Bus Pass V2 form id in the content engine. */
export const BUS_PASS_V2_FORM_SPEC_ID = "bc-bus-pass-v2";

/** How the hand-off to the ministry ended, as the API reports it. */
export type BusPassV2Outcome = "Accepted" | "Rejected" | "Failed";

/** Mirrors BusPassSubmissionResponseModel, which the V2 endpoint returns. */
export interface BusPassV2SubmissionPayload {
  submissionId: string;
  formSpecId: string;
  formSpecVersion: number;
  /** The number the ministry assigned, when it did. */
  referenceNumber?: string | null;
  outcome: BusPassV2Outcome;
  /** The stable keyword for a non-accepted outcome (BUSPASS.SUBMIT.*). */
  keyword?: string | null;
  /** The ministry's own error code for a rejected request. */
  errorCode?: string | null;
}

function postSubmission(
  submission: string,
  documents: readonly File[],
): Promise<Response> {
  const url = `${API_URL}/v1/bus-pass/v2/submissions`;
  if (documents.length === 0) {
    return fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: submission,
    });
  }
  const form = new FormData();
  form.append("submission", submission);
  for (const file of documents) form.append("documents", file, file.name);
  // No Content-Type header: the browser must set the multipart boundary itself.
  return fetch(`${url}/with-documents`, { method: "POST", body: form });
}

/** The keywords the API returns for a stored request the ministry did not accept. */
export const BUS_PASS_V2_KEYWORDS = {
  rejected: "BUSPASS.SUBMIT.REJECTED",
  icmUnavailable: "BUSPASS.SUBMIT.ICM_UNAVAILABLE",
  rateLimited: "BUSPASS.SUBMIT.RATE_LIMITED",
} as const;

/**
 * The request was stored but not delivered (503), or failed without an error
 * collection. `mayHaveReachedIcm` says whether a resend could file a duplicate;
 * unknown counts as true.
 */
export class BusPassV2UnavailableError extends Error {
  readonly status: number;
  readonly keyword?: string;
  readonly submissionId?: string;
  readonly mayHaveReachedIcm: boolean;

  constructor(
    status: number,
    keyword?: string,
    submissionId?: string,
    detail?: string,
    mayHaveReachedIcm = true,
  ) {
    super(detail ?? `Submission failed (${status})`);
    this.name = "BusPassV2UnavailableError";
    this.status = status;
    this.keyword = keyword;
    this.submissionId = submissionId;
    this.mayHaveReachedIcm = mayHaveReachedIcm;

    // See SubmissionRejectedError: keep `instanceof` reliable after downlevel.
    Object.setPrototypeOf(this, BusPassV2UnavailableError.prototype);
  }
}

/**
 * Submits a Bus Pass V2 request stamped with the spec version it was rendered
 * with, and its supporting documents when there are any: those go as multipart
 * to a route of their own, which the API has only while Attachments is on. 200 is an outcome to show; 422 throws SubmissionRejectedError; anything
 * else throws BusPassV2UnavailableError.
 */
export async function submitBusPassV2(input: {
  formSpecVersion: number;
  answers: Record<string, unknown>;
  documents?: readonly File[];
}): Promise<BusPassV2SubmissionPayload> {
  const { documents = [], ...submission } = input;
  const res = await postSubmission(JSON.stringify(submission), documents);

  if (res.status === 422) {
    throw new SubmissionRejectedError(
      res.status,
      await readValidationErrors(res),
    );
  }

  if (!res.ok) {
    let keyword: string | undefined;
    let submissionId: string | undefined;
    let detail: string | undefined;
    // A throttled request (429) was never stored, so a retry is always safe.
    let mayHaveReachedIcm = res.status !== 429;
    try {
      const problem = await res.json();
      if (typeof problem?.keyword === "string") keyword = problem.keyword;
      if (typeof problem?.submissionId === "string")
        submissionId = problem.submissionId;
      if (typeof problem?.detail === "string") detail = problem.detail;
      if (typeof problem?.mayHaveReachedIcm === "boolean")
        mayHaveReachedIcm = problem.mayHaveReachedIcm;
    } catch {
      // Not a ProblemDetails body; the status alone will have to do.
    }
    throw new BusPassV2UnavailableError(
      res.status,
      keyword,
      submissionId,
      detail,
      mayHaveReachedIcm,
    );
  }

  return (await res.json()).payload;
}
