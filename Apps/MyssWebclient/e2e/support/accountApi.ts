import { expect, type Page } from "@playwright/test";

import { stubAppShell } from "./appShell";
import { bearerClaims } from "./bearerToken";
import type { Identity } from "./identities";
import type { IdentityProviderStub } from "./identityProvider";
import { isLiveApi } from "./runMode";

// The reads a signed-in citizen's pages make before anything else: the flags,
// the error catalogue and who the API says the caller is. The app shell
// aborts every other API call; those are listed, so a request no stub answers
// fails the scenario instead of leaving a page quietly empty.

const ACCOUNT_FEATURES = {
  HomePage: true,
  EmailVerification: true,
  Attachments: true,
  // A signed-in page other than the dashboard, which needs no API.
  Notifications: true,
};

const VIDEO_HOST = /(^|\.)youtube\.com$/;

export class AccountApi {
  private readonly page: Page;
  private readonly identityProvider: IdentityProviderStub;
  private readonly unansweredRequests: string[] = [];
  /** First names of the subjects registered during the scenario. */
  private readonly registeredNames = new Map<string, string>();
  private newProfileReported = false;

  constructor(page: Page, identityProvider: IdentityProviderStub) {
    this.page = page;
    this.identityProvider = identityProvider;
  }

  /** From now on the API reports a profile for this subject, as after an accepted registration. */
  addProfile(subject: string, firstName: string): void {
    this.registeredNames.set(subject, firstName);
  }

  /** Whether /v1/auth/me has reported a profile added during the scenario. */
  get reportedNewProfile(): boolean {
    return this.newProfileReported;
  }

  /** Answers the shell's reads and /v1/auth/me; a live run uses the deployed API. */
  async install(): Promise<void> {
    if (isLiveApi()) return;
    await stubAppShell(this.page, ACCOUNT_FEATURES, (request) => {
      const { hostname, pathname } = new URL(request.url());
      // The app shell also aborts the home page video's own calls
      // (YouTube's /youtubei/v1/…), which are not the API's.
      if (!VIDEO_HOST.test(hostname)) {
        this.unansweredRequests.push(`${request.method()} ${pathname}`);
      }
    });
    // As the API does: the caller is whoever holds the request's token.
    await this.page.route("**/v1/auth/me", (route) => {
      const subject = bearerClaims(route.request()).sub;
      const identity =
        typeof subject === "string"
          ? this.identityProvider.holderOf(subject)
          : undefined;
      if (!identity) return route.fulfill({ status: 401 });
      return route.fulfill({ json: { payload: this.me(identity) } });
    });
  }

  private me(identity: Identity) {
    const registeredName = this.registeredNames.get(identity.claims.sub);
    if (registeredName !== undefined) this.newProfileReported = true;
    return {
      isAuthenticated: true,
      subject: identity.claims.sub,
      roles: [],
      bceidGuid: identity.claims.bceid_user_guid ?? null,
      idirUsername: null,
      hasProfile: identity.hasProfile || registeredName !== undefined,
      profileFirstName: identity.profileFirstName ?? registeredName ?? null,
    };
  }

  /** The API requests no stub answered, as "METHOD /path". */
  get unanswered(): readonly string[] {
    return this.unansweredRequests;
  }

  /** Fails when an API request went unanswered. */
  expectEveryRequestAnswered(): void {
    expect(
      this.unansweredRequests,
      "Every API request has a stub",
    ).toEqual([]);
  }
}
