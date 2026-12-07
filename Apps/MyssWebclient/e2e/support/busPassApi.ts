import {
  expect,
  type Page,
  type Request,
  type Response,
} from "@playwright/test";

import { BUS_PASS_FORM_SPEC_ID } from "../../../MyssContent/src/lib/form-spec-seed-data";
import { isLiveApi, stubAppShell } from "./appShell";
import { busPassClient } from "./busPassClient";
import { latestSeededSpec } from "./seededForms";

// The bus pass page's requests, answered from the Strapi seed so the stubbed
// run never reaches the API, ICM or Canada Post. With MYSS_E2E_LIVE_API=1
// nothing is stubbed, but what the page sends and receives is still recorded,
// and a submission is blocked unless MYSS_E2E_LIVE_SUBMIT=1: every accepted
// one files a service request in ICM.

/** The form these scenarios test. */
export const BUS_PASS_FORM_ID = BUS_PASS_FORM_SPEC_ID;
const SUBMIT_PATH = "/v1/bus-pass/submissions";

/** `/buspass` serves this form when only its own flag is on. */
const BUS_PASS_FEATURES = { BusPass: true };

/** The number the stubbed ministry gives every accepted request. */
const STUB_REFERENCE_NUMBER = "1-E2E0001";

/** A placeholder key, so the address field asks the stubbed Canada Post. */
const STUB_CANADA_POST_KEY = "e2e-stub-key";

const CANADA_POST = "https://*.postescanada-canadapost.ca/**";
const CANADA_POST_FIND = "**/AddressComplete/Interactive/Find/**";
const CANADA_POST_RETRIEVE = "**/AddressComplete/Interactive/Retrieve/**";

/** The ministry may take up to a minute to answer, as the page tells the citizen. */
const ANSWER_TIMEOUT_MS = 60_000;

/** What the page sends: the answers and the spec version they were given under. */
export interface SentRequest {
  readonly formSpecVersion: number;
  readonly answers: Readonly<Record<string, unknown>>;
}

/** What the API answers to an accepted or declined request. */
export interface SubmissionAnswer {
  readonly submissionId: string;
  readonly outcome: string;
  readonly referenceNumber?: string | null;
}

function isSubmission(request: Request): boolean {
  return (
    request.method() === "POST" &&
    new URL(request.url()).pathname.endsWith(SUBMIT_PATH)
  );
}

function isLiveSubmitAllowed(): boolean {
  return Boolean(process.env.MYSS_E2E_LIVE_SUBMIT);
}

/** The bus pass page's traffic: stubs for the stubbed run, and a record of what was sent. */
export class BusPassApi {
  private readonly page: Page;
  private readonly sentRequests: SentRequest[] = [];
  private readonly responses: Response[] = [];
  private sentBeforeSubmit = 0;
  private answersBeforeSubmit = 0;

  constructor(page: Page) {
    this.page = page;
    page.on("request", (request) => {
      if (isSubmission(request)) this.sentRequests.push(request.postDataJSON());
    });
    page.on("response", (response) => {
      if (isSubmission(response.request())) this.responses.push(response);
    });
  }

  /** Every bus pass request the page has sent, oldest first. */
  get sent(): readonly SentRequest[] {
    return this.sentRequests;
  }

  /** Called before each Submit, so the next request and answer are told from earlier ones. */
  startSubmit(): void {
    this.sentBeforeSubmit = this.sentRequests.length;
    this.answersBeforeSubmit = this.responses.length;
  }

  /** The request the last Submit sent, once it is sent. */
  async lastSent(): Promise<SentRequest> {
    await expect
      .poll(() => this.sentRequests.length, {
        message: "The bus pass page sent no request",
      })
      .toBeGreaterThan(this.sentBeforeSubmit);
    return this.sentRequests[this.sentRequests.length - 1];
  }

  /** The answer to the request the last Submit sent, once it arrives. */
  async lastAnswer(): Promise<SubmissionAnswer> {
    if (isLiveApi() && !isLiveSubmitAllowed()) {
      throw new Error(
        "This live run blocks submissions; tag the scenario @submits, or set MYSS_E2E_LIVE_SUBMIT=1 to send it to ICM.",
      );
    }
    await expect
      .poll(() => this.responses.length, {
        message: "The bus pass page received no answer to its request",
        timeout: ANSWER_TIMEOUT_MS,
      })
      .toBeGreaterThan(this.answersBeforeSubmit);
    const response = this.responses[this.responses.length - 1];
    expect(
      response.ok(),
      `The bus pass request was answered with status ${response.status()}`,
    ).toBe(true);
    return (await response.json()).payload;
  }

  /**
   * Answers every read and the submission from the seed. In a live run it
   * only blocks the submission, unless sending to ICM is allowed.
   */
  async install(): Promise<void> {
    if (isLiveApi()) {
      if (!isLiveSubmitAllowed()) {
        await this.page.route(`**${SUBMIT_PATH}`, (route) => route.abort());
      }
      return;
    }
    const page = this.page;

    // Registered first, so it runs only for an API call no stub below answers:
    // nothing in the stubbed run may reach a real API.
    await page.route("**/v1/**", (route) => route.abort());
    await stubAppShell(page, BUS_PASS_FEATURES);
    await page.route(`**/v1/forms/${BUS_PASS_FORM_ID}/spec`, (route) =>
      route.fulfill({ json: { payload: latestSeededSpec(BUS_PASS_FORM_ID) } }),
    );
    // No published message, so the page shows its built-in confirmation.
    await page.route(
      `**/v1/forms/${BUS_PASS_FORM_ID}/messages/confirmation`,
      (route) => route.fulfill({ status: 404 }),
    );
    await page.route(`**${SUBMIT_PATH}`, (route) => {
      const sent: SentRequest = route.request().postDataJSON();
      return route.fulfill({
        json: {
          payload: {
            submissionId: "00000000-0000-4000-8000-000000000001",
            formSpecId: BUS_PASS_FORM_ID,
            formSpecVersion: sent.formSpecVersion,
            referenceNumber: STUB_REFERENCE_NUMBER,
            outcome: "Accepted",
          },
        },
      });
    });
    await this.stubCanadaPost();
  }

  private async stubCanadaPost(): Promise<void> {
    const address = busPassClient.residentialAddress;
    await this.page.route(
      (url) => url.pathname === "/config.js",
      (route) =>
        route.fulfill({
          contentType: "application/javascript",
          body: `window.APP_CONFIG = { CANADA_POST_API_KEY: "${STUB_CANADA_POST_KEY}" };`,
        }),
    );
    // As for the API: any Canada Post call the two stubs below do not answer.
    await this.page.route(CANADA_POST, (route) => route.abort());
    const place = `${address.city}, ${address.province}, ${address.postalCode}`;
    // As Canada Post lists a building with units: first the building, which
    // opens a second list (LastId), then the unit to retrieve.
    await this.page.route(CANADA_POST_FIND, (route) => {
      const lastId = new URL(route.request().url()).searchParams.get("LastId");
      const item = lastId
        ? {
            Id: "CA|E2E|UNIT",
            Text: address.street,
            Description: place,
            Next: "Retrieve",
          }
        : {
            Id: "CA|E2E|BUILDING",
            Text: address.street,
            Description: `${place} - 2 Addresses`,
            Next: "Find",
          };
      return route.fulfill({ json: { Items: [item] } });
    });
    await this.page.route(CANADA_POST_RETRIEVE, (route) =>
      route.fulfill({
        json: {
          Items: [
            {
              Language: "ENG",
              Line1: address.street,
              Line2: "",
              City: address.city,
              ProvinceCode: address.province,
              PostalCode: address.postalCode,
            },
          ],
        },
      }),
    );
  }
}
