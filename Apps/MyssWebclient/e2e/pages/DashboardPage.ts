import { expect, type Locator, type Page } from "@playwright/test";

import { APP_RELOAD_TIMEOUT_MS } from "./timeouts";

export const DASHBOARD_PATH = "/dashboard";

/** A signed-in page that is not the dashboard, and needs no API: a page under development. */
export const NOTIFICATIONS_PATH = "/notifications";

/** The signed-in citizen's dashboard and its sections, with Sign out in the header. */
export class DashboardPage {
  private readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  async openDashboard(): Promise<void> {
    await this.page.goto(DASHBOARD_PATH);
  }

  async openNotifications(): Promise<void> {
    await this.page.goto(NOTIFICATIONS_PATH);
  }

  /** The Home section's heading, which greets the citizen by the name the sign-in gives. */
  greeting(): Locator {
    return this.page.getByRole("heading", { level: 1, name: /^Hello / });
  }

  /** The line naming the first name the MySS account is registered to. */
  registeredTo(firstName: string): Locator {
    return this.page.getByText(
      `Your MySS account profile is registered to ${firstName}.`,
      { exact: true },
    );
  }

  sectionHeading(title: string): Locator {
    return this.page.getByRole("heading", { level: 1, name: title, exact: true });
  }

  /** Waits for a page reached by signing in: the sign-in reloads the app. */
  async waitForSignedIn(heading: Locator): Promise<void> {
    await expect(heading).toBeVisible({ timeout: APP_RELOAD_TIMEOUT_MS });
  }

  async signOut(): Promise<void> {
    await this.page
      .getByRole("banner")
      .getByRole("button", { name: "Sign out", exact: true })
      .click();
  }
}
