import { expect, type Locator, type Page } from "@playwright/test";

import type { SignInProvider } from "../support/identities";
import { APP_RELOAD_TIMEOUT_MS } from "./timeouts";

const REGISTER_BUTTON: Readonly<Record<SignInProvider, string>> = {
  bcServicesCard: "Register with BC Services Card",
  bceid: "Register with Basic BCeID",
};

const SIGN_IN_BUTTON: Readonly<Record<SignInProvider, string>> = {
  bcServicesCard: "BC Services Card",
  bceid: "Basic BCeID",
};

/**
 * The two ways in: the sign-in options shown after the account creation
 * questions, and the chooser shown at /auth/login and on any page that needs
 * a signed-in citizen.
 */
export class SignInOptionsPage {
  private readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  async openSignInPage(): Promise<void> {
    await this.page.goto("/auth/login");
    await expect(
      this.page.getByRole("heading", { level: 1, name: "Sign in to My Self Serve" }),
    ).toBeVisible();
  }

  registerButton(provider: SignInProvider): Locator {
    return this.page.getByRole("button", { name: REGISTER_BUTTON[provider], exact: true });
  }

  /** Starts the sign-in; the browser then leaves for the identity provider. */
  async registerWith(provider: SignInProvider): Promise<void> {
    await this.registerButton(provider).click();
  }

  signInButton(provider: SignInProvider): Locator {
    return this.page.getByRole("button", { name: SIGN_IN_BUTTON[provider], exact: true });
  }

  /** Waits for the chooser, which may follow a return from the identity provider that reloads the app. */
  async waitForSignInButtons(): Promise<void> {
    for (const provider of ["bcServicesCard", "bceid"] as const) {
      await expect(this.signInButton(provider)).toBeVisible({
        timeout: APP_RELOAD_TIMEOUT_MS,
      });
    }
  }

  async signInWith(provider: SignInProvider): Promise<void> {
    await this.signInButton(provider).click();
  }
}
