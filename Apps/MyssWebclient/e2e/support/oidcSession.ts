import type { Page } from "@playwright/test";

/**
 * How many signed-in users the app's OpenID Connect client keeps in the tab's
 * session storage: one while signed in, none once signed out.
 */
export function storedSignIns(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      Object.keys(sessionStorage).filter((key) => key.startsWith("oidc.user:"))
        .length,
  );
}
