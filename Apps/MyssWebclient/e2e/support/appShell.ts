import type { Page, Request } from "@playwright/test";

import { seededErrorMessages } from "../../../MyssContent/src/lib/error-message-seed-data";

// The two anonymous reads every page makes before it renders: the feature
// flags (src/api/features.ts) and the error message catalogue
// (src/api/errorMessages.ts). Without an answer the app shell stays empty.
const FEATURES_ROUTE = "**/v1/features";
const ERROR_MESSAGES_ROUTE = "**/v1/forms/error-messages";

/**
 * Feature flags shaped as GET /v1/features serves them. A flag left out reads
 * as off (src/api/features.ts), which keeps the stubs from importing app code
 * into the e2e typecheck.
 */
export type FeatureFlags = Readonly<Record<string, boolean>>;

/** The seeded catalogue, keyword to wording, as GET /error-messages serves it. */
export const seededErrorMessageCatalogue = Object.fromEntries(
  seededErrorMessages.map((row) => [row.keyword, row.message]),
);

/**
 * Answer the shell's two reads, with only `features` switched on, and abort
 * every other API call. Routes registered after this one answer the page's
 * own reads: nothing in a stubbed run may reach a real API. `onUnanswered`
 * hears of each request aborted this way.
 */
export async function stubAppShell(
  page: Page,
  features: FeatureFlags,
  onUnanswered?: (request: Request) => void,
): Promise<void> {
  await page.route("**/v1/**", (route) => {
    onUnanswered?.(route.request());
    return route.abort();
  });
  await page.route(FEATURES_ROUTE, (route) =>
    route.fulfill({ json: { payload: features } }),
  );
  await page.route(ERROR_MESSAGES_ROUTE, (route) =>
    route.fulfill({ json: { payload: seededErrorMessageCatalogue } }),
  );
}
