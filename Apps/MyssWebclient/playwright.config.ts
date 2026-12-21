import { defineConfig, devices } from "@playwright/test";
import { cucumberReporter, defineBddConfig } from "playwright-bdd";

import { isLiveApi, isLiveSubmitAllowed } from "./e2e/support/runMode";

// End-to-end scenarios written in Gherkin (e2e/features) and run by Playwright
// Test through playwright-bdd: `bddgen` turns each feature into a spec under
// .features-gen, then `playwright test` runs them like any other spec. The
// browser drives the real app served by Vite; only the API, from the Strapi
// seed, the Canada Post lookup and the sign-in service are stubbed (see
// e2e/support). `npm run test:e2e`.

const testDir = defineBddConfig({
  features: "e2e/features/**/*.feature",
  steps: ["e2e/fixtures.ts", "e2e/steps/**/*.ts"],
  outputDir: ".features-gen",
});

// Its own port so a developer's `npm run dev` on 5173 is left alone.
const PORT = 5174;

// E2E_BASE_URL points the scenarios at a deployed webclient instead
// (.github/workflows/e2e-live.yml): no local server is started, and with MYSS_E2E_LIVE_API=1 nothing is stubbed, so the
// deployed config.js, API and content are what the scenarios exercise.
const liveBaseUrl = process.env.E2E_BASE_URL;
const submitsToIcm = isLiveApi() && isLiveSubmitAllowed();

export default defineConfig({
  testDir,
  // A live run leaves out the scenarios that submit, and those that need a
  // signed-in citizen (@fakes-sign-in): no automated run can sign in for real.
  // Only a run started by hand with MYSS_E2E_LIVE_SUBMIT=1 submits, and it runs
  // nothing but the one scenario per journey tagged @live-submit, one at a time:
  // each files a service request in ICM, and the API takes five a minute from
  // one address.
  grep: submitsToIcm ? /@live-submit/ : undefined,
  grepInvert: isLiveApi() && !submitsToIcm ? /@submits|@fakes-sign-in/ : undefined,
  workers: submitsToIcm ? 1 : undefined,
  // ICM may take up to a minute to answer a submission.
  timeout: submitsToIcm ? 120_000 : undefined,
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  // A retried submission would file another service request in ICM.
  retries: process.env.CI && !submitsToIcm ? 2 : 0,
  reporter: [
    ["list"],
    ["html", { open: "never", outputFolder: "playwright-report" }],
    // Cucumber-style report grouped by feature and scenario, for people who
    // read the features rather than the specs.
    cucumberReporter("html", { outputFile: "e2e-report/index.html" }),
  ],
  use: {
    baseURL: liveBaseUrl ?? `http://localhost:${PORT}`,
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: liveBaseUrl
    ? undefined
    : {
        command: `npx vite --port ${PORT} --strictPort`,
        url: `http://localhost:${PORT}`,
        reuseExistingServer: !process.env.CI,
        timeout: 60_000,
      },
});
