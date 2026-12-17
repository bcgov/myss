import { expect, type Locator, type Page } from "@playwright/test";

import { APP_RELOAD_TIMEOUT_MS } from "./timeouts";

/** The public home page, signed out: its account card offers sign-in and account creation. */
export class HomePage {
  private readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  async open(): Promise<void> {
    await this.page.goto("/");
    await expect(
      this.page.getByRole("heading", { level: 1, name: "My Self Serve (MySS)" }),
    ).toBeVisible();
  }

  private accountCard(): Locator {
    return this.page.getByRole("complementary", { name: "Account access" });
  }

  signInButton(): Locator {
    return this.accountCard().getByRole("button", { name: "Sign in", exact: true });
  }

  /** Waits for the signed-out card after signing out, which loads the app again. */
  async waitForSignedOut(): Promise<void> {
    await expect(this.signInButton()).toBeVisible({ timeout: APP_RELOAD_TIMEOUT_MS });
  }

  createAccountButton(): Locator {
    return this.accountCard().getByRole("button", {
      name: "Create an account",
      exact: true,
    });
  }
}
