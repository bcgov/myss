import type { Page } from "@playwright/test";

import { eligibilityRateOctober2026 } from "../../../MyssContent/src/lib/eligibility-rate-seed-data";
import { ELIGIBILITY_ESTIMATOR_FORM_SPEC_ID } from "../../../MyssContent/src/lib/form-spec-seed-data";
import { stubAppShell } from "./appShell";
import { isLiveApi } from "./runMode";
import { latestSeededSpec } from "./seededForms";

// The two anonymous reads the estimator page makes (src/api/eligibility.ts),
// answered from the Strapi SEED read straight out of MyssContent at test time.
// Same linked-not-copied rule as the validation vectors and the bus pass
// specs: the scenarios drive the form citizens are actually served, and a
// seed change that breaks the page breaks these scenarios.
//
// Set MYSS_E2E_LIVE_API=1 to leave the requests alone and run the same
// scenarios against whatever API the webclient is configured for.

const SPEC_ROUTE = "**/v1/EligibilityEstimator/spec";
const RATES_ROUTE = "**/v1/EligibilityEstimator/rates";

/** The flags these scenarios need. */
export const estimatorFeatures = { EligibilityEstimator: true };

/** The newest seeded estimator version, shaped as GET /spec serves it. */
export function latestSeededEstimatorSpec() {
  return latestSeededSpec(ELIGIBILITY_ESTIMATOR_FORM_SPEC_ID);
}

/** The rate table as GET /rates serves it. */
export const seededRates = eligibilityRateOctober2026;

/** Answer the shell's and the estimator's reads from the seed, unless running live. */
export async function stubEstimatorApi(page: Page): Promise<void> {
  if (isLiveApi()) return;
  await stubAppShell(page, estimatorFeatures);
  await page.route(SPEC_ROUTE, (route) =>
    route.fulfill({ json: { payload: latestSeededEstimatorSpec() } }),
  );
  await page.route(RATES_ROUTE, (route) =>
    route.fulfill({ json: { payload: seededRates } }),
  );
}
