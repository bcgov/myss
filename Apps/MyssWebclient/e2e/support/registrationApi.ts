import { expect, type Page, type Request, type Route } from "@playwright/test";

import { REGISTRATION_FORM_SPEC_ID } from "../../../MyssContent/src/lib/form-spec-seed-data";
import type { AccountApi } from "./accountApi";
import { isLiveApi } from "./runMode";
import { latestSeededSpec } from "./seededForms";

// The registration page's requests after sign-in, answered as the API answers
// an accepted registration, with a record of what the page sent. A live run
// cannot sign in, so nothing is stubbed there. Unlike the API, the stub sends
// every verification link asked for, with no wait between them.

const SPEC = `**/v1/forms/${REGISTRATION_FORM_SPEC_ID}/spec`;
const SUBMISSIONS = `**/v1/forms/${REGISTRATION_FORM_SPEC_ID}/submissions`;
const EMAIL_LINK_REQUESTS = "**/v1/registration/email-verification-requests";
const EMAIL_STATUS = "**/v1/registration/email-verification";
const ATTACHMENTS = "**/v1/attachments";

/** Who the account is for, as the registration request carries it. */
export interface SentAccountCreation {
  readonly context: string;
  readonly helperAuthorized?: boolean;
  readonly representative?: {
    readonly firstName: string;
    readonly lastName: string;
    readonly phone: string;
    readonly agency?: string;
  };
  readonly consentDocumentIds?: readonly string[];
  readonly powerOfAttorneyDocumentIds?: readonly string[];
}

/** What Complete registration sends, and the claims of the token it carried. */
export interface SentRegistration {
  readonly formSpecVersion: number;
  readonly answers: Readonly<Record<string, unknown>>;
  readonly accountCreation?: SentAccountCreation;
  readonly pin?: string;
  readonly pinConfirmation?: string;
  readonly tokenClaims: Readonly<Record<string, unknown>>;
}

/** A document the page uploaded, and the claims of the token it carried. */
export interface UploadedDocument {
  readonly id: string;
  readonly fileName: string;
  readonly contentType: string;
  readonly sizeBytes: number;
  readonly tokenClaims: Readonly<Record<string, unknown>>;
}

function isPost(route: Route): boolean {
  return route.request().method() === "POST";
}

function sameAddress(a: string | null, b: string | null): boolean {
  return (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();
}

/** The claims of the bearer token a request carries; the stand-in's tokens are unsigned. */
function bearerClaims(request: Request): Record<string, unknown> {
  const token = request.headers().authorization?.replace(/^Bearer /, "");
  const payload = token?.split(".")[1];
  if (!payload) return {};
  return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
}

/** The "file" part of a multipart upload, read byte for byte. */
function uploadedFile(
  request: Request,
): Omit<UploadedDocument, "id" | "tokenClaims"> {
  const boundary = /boundary=(.+)$/.exec(
    request.headers()["content-type"] ?? "",
  )?.[1];
  const body = request.postDataBuffer()?.toString("latin1") ?? "";
  const part = body
    .split(`--${boundary}`)
    .find((candidate) => candidate.includes('name="file"'));
  const headerEnd = part?.indexOf("\r\n\r\n") ?? -1;
  if (!boundary || !part || headerEnd < 0) {
    throw new Error("The upload carried no file part");
  }
  const headers = part.slice(0, headerEnd);
  // The content runs to the CRLF before the next boundary.
  const content = part.slice(headerEnd + 4, -2);
  return {
    fileName: /filename="([^"]*)"/.exec(headers)?.[1] ?? "",
    contentType: /Content-Type: (\S+)/i.exec(headers)?.[1] ?? "",
    sizeBytes: content.length,
  };
}

export class RegistrationApi {
  private readonly page: Page;
  private readonly accountApi: AccountApi;
  private readonly registrations: SentRegistration[] = [];
  private readonly uploads: UploadedDocument[] = [];
  private readonly emailLinks: string[] = [];
  /** The address the registration is proving, once a link was asked for. */
  private provingEmail: string | null = null;
  private verifiedEmail: string | null = null;

  constructor(page: Page, accountApi: AccountApi) {
    this.page = page;
    this.accountApi = accountApi;
  }

  /** The version of the registration form the stub serves: the newest seeded one. */
  get specVersion(): number {
    return latestSeededSpec(REGISTRATION_FORM_SPEC_ID).version;
  }

  /** Every registration the page has sent, oldest first. */
  get sent(): readonly SentRegistration[] {
    return this.registrations;
  }

  /** Every document the page has uploaded, oldest first. */
  get uploaded(): readonly UploadedDocument[] {
    return this.uploads;
  }

  /** Every address a verification link was sent to, oldest first. */
  get emailLinksSent(): readonly string[] {
    return this.emailLinks;
  }

  /** The registration the page sent last, once it is sent. */
  async lastSent(): Promise<SentRegistration> {
    await expect
      .poll(() => this.registrations.length, {
        message: "The registration page sends the registration",
      })
      .toBeGreaterThan(0);
    return this.registrations[this.registrations.length - 1];
  }

  /** The citizen follows the emailed link, which verifies the address it was sent to. */
  followEmailLink(): void {
    expect(this.provingEmail, "A verification link was sent").not.toBeNull();
    this.verifiedEmail = this.provingEmail;
  }

  async install(): Promise<void> {
    if (isLiveApi()) return;
    const page = this.page;
    await page.route(SPEC, (route) =>
      route.fulfill({
        json: { payload: latestSeededSpec(REGISTRATION_FORM_SPEC_ID) },
      }),
    );
    await page.route(EMAIL_LINK_REQUESTS, (route) => this.sendEmailLink(route));
    await page.route(EMAIL_STATUS, (route) =>
      route.fulfill({ json: { payload: this.emailStatus() } }),
    );
    await page.route(ATTACHMENTS, (route) =>
      isPost(route) ? this.upload(route) : route.fallback(),
    );
    await page.route(SUBMISSIONS, (route) =>
      isPost(route) ? this.register(route) : route.fallback(),
    );
  }

  private emailStatus() {
    return {
      email: this.provingEmail,
      verified:
        this.provingEmail !== null &&
        sameAddress(this.verifiedEmail, this.provingEmail),
    };
  }

  /** An address already verified is not sent another link; a new link undoes the proof. */
  private sendEmailLink(route: Route): Promise<void> {
    const { email } = route.request().postDataJSON() as { email: string };
    if (!sameAddress(email, this.verifiedEmail)) {
      this.emailLinks.push(email);
      this.verifiedEmail = null;
    }
    this.provingEmail = email;
    return route.fulfill({ json: { payload: this.emailStatus() } });
  }

  private upload(route: Route): Promise<void> {
    const request = route.request();
    const stored = {
      id: `e2e-attachment-${this.uploads.length + 1}`,
      ...uploadedFile(request),
    };
    this.uploads.push({ ...stored, tokenClaims: bearerClaims(request) });
    return route.fulfill({
      json: {
        payload: { ...stored, status: "Released", uploadedAt: new Date().toISOString() },
      },
    });
  }

  private register(route: Route): Promise<void> {
    const request = route.request();
    const sent: SentRegistration = {
      ...request.postDataJSON(),
      tokenClaims: bearerClaims(request),
    };
    this.registrations.push(sent);
    this.accountApi.addProfile(
      String(sent.tokenClaims.sub),
      String(sent.answers.firstName ?? ""),
    );
    return route.fulfill({
      json: {
        payload: {
          id: "00000000-0000-4000-8000-000000000002",
          formSpecId: REGISTRATION_FORM_SPEC_ID,
          formSpecVersion: sent.formSpecVersion,
          answers: sent.answers,
          submittedAt: new Date().toISOString(),
        },
      },
    });
  }
}
