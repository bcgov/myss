import { expect, type Page } from "@playwright/test";

import { stubAppShell } from "./appShell";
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
};

export class AccountApi {
  private readonly page: Page;
  private readonly identityProvider: IdentityProviderStub;
  private readonly unansweredRequests: string[] = [];

  constructor(page: Page, identityProvider: IdentityProviderStub) {
    this.page = page;
    this.identityProvider = identityProvider;
  }

  /** Answers the shell's reads and /v1/auth/me; a live run uses the deployed API. */
  async install(): Promise<void> {
    if (isLiveApi()) return;
    await stubAppShell(this.page, ACCOUNT_FEATURES, (request) => {
      this.unansweredRequests.push(
        `${request.method()} ${new URL(request.url()).pathname}`,
      );
    });
    await this.page.route("**/v1/auth/me", (route) => {
      const identity = this.identityProvider.signedIn;
      if (!identity) return route.fulfill({ status: 401 });
      return route.fulfill({
        json: {
          payload: {
            isAuthenticated: true,
            subject: identity.claims.sub,
            roles: [],
            bceidGuid: identity.claims.bceid_user_guid ?? null,
            idirUsername: null,
            hasProfile: identity.hasProfile,
            profileFirstName: identity.profileFirstName ?? null,
          },
        },
      });
    });
  }

  /** Fails when an API request went unanswered. */
  expectEveryRequestAnswered(): void {
    expect(
      this.unansweredRequests,
      "These API requests had no stub",
    ).toEqual([]);
  }
}
