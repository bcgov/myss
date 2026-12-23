# Webclient end-to-end scenarios

Gherkin features run by Playwright Test through
[playwright-bdd](https://vitalets.github.io/playwright-bdd/). The browser
drives the real app served by Vite. Only the API, the Canada Post address
lookup and the sign-in service are stubbed, and the API answers from the
Strapi seed, so the scenarios exercise the form citizens are actually served.
An API call the stubs do not answer is aborted, so a stubbed run never reaches
a real API. In the account scenarios such a call also fails the scenario
("Every API request has a stub"), and a failed one lists it in its report.

```
e2e/
  features/   *.feature — one per journey, scenarios tagged with the business rules they prove
  steps/      step definitions, speaking in questions and answers, never in selectors
  pages/      page objects that own the selectors and the page's vocabulary
  support/    API stubs built from the MyssContent seed, the stand-in identity provider,
              the fictitious clients and citizens, the test documents, the accessibility check
  fixtures.ts the Playwright test instance the steps run on
```

## Features

- `eligibility-estimator.feature` (`@estimator`): the public eligibility
  estimator, each scenario tagged with the business rules it proves.
- `bus-pass-new-applicant.feature`, `bus-pass-address-change.feature` and
  `bus-pass-replacement.feature` (`@bus-pass`, with `@new-applicant`,
  `@address-change` or `@replacement`): the three bus pass requests at
  `/buspass`, each scenario tagged with the id of the scenario it automates
  (`@NA1`, `@AC3`, `@RP2`, …). The page check fails at the start if the page
  loads a form other than `bc-bus-pass`, except that a live run that does not
  submit skips the scenario when the page loads Bus Pass V2, `bc-bus-pass-v2`
  (see Runs against a deployed environment). Every scenario uses the one
  fictitious client in `support/busPassClient.ts`.

- `registration.feature` (`@registration`) and `account-creation-context.feature`
  (`@account-context`): creating a MySS account, from the home page through the
  questions about who the account is for, the sign-in and the three
  registration steps. Each scenario is tagged with the id of the script test it
  automates (`@R1`…`@R16`, `@C1`…`@C21`). The people who sign in are the
  fictitious citizens in `support/identities.ts`; in the stubbed run a stand-in
  plays the identity provider (`support/identityProvider.ts`). C3 is not
  automated: the page opens with an answer chosen, so it can never be continued
  without one.
- `sign-in.feature` (`@sign-in`): signing in with BC Services Card or Basic
  BCeID, a page that needs a signed-in citizen, signing out, and a refused
  sign-in, tagged `@S1`, `@S2` and `@S4` to `@S6`. A citizen without an account
  who signs in is R15 in the registration feature. Every scenario signs in
  through the stand-in, so the feature is tagged `@fakes-sign-in` and a live
  run includes none of them.

Some of the analyst's bus pass scenarios are deliberately not automated, so
their ids are missing from the features: NA5, NA6, NA14, AC10 and RP6, and the
document parts of NA4 and NA9, describe document upload and automatic saving,
which the form does not have; NA8 needs a review page the form does not have
yet; and NA12 and AC8, on data protection, are covered by the privacy impact
assessment.

Four tags mark what a scenario does:

- `@fakes-sign-in`: the scenario needs a signed-in citizen, so it runs only
  in the stubbed run, where the stand-in identity provider signs them in. A
  live run leaves these scenarios out: no automated run can sign in with a
  real BC Services Card or Basic BCeID.
- `@submits`: the scenario presses Submit and expects the request to be
  accepted. In the stubbed run the stub accepts it. A live run leaves these
  scenarios out, and the browser blocks every bus pass submission, unless
  `MYSS_E2E_LIVE_SUBMIT=1` is set (`playwright.config.ts`,
  `support/busPassApi.ts`). A submitting scenario without the tag still never
  reaches ICM in a live run, and fails if it waits for the answer.
- `@live-submit`: no scheduled or automatic run ever submits. Only a live run
  started by hand with `MYSS_E2E_LIVE_SUBMIT=1` does, and it runs nothing but
  these, the one submitting scenario per journey, one at a time, without
  retries and with two minutes each, since ICM may take a minute to answer.
  Such a run files exactly three real service requests in ICM, within the
  API's limit of five a minute from one address. Set it, or select _Run only
  the three scenarios that submit_ in a manual integration run, only after
  telling the ICM team.
- `@a11y`: the scenario checks accessibility. In the bus pass features it has
  a step that checks the page with axe's automated WCAG 2.1 A and AA rules
  (`support/accessibility.ts`); in the estimator it checks that focus moves
  into the form when questions are left unanswered. The axe rules cover only
  part of WCAG 2.1 AA; the rest is checked by a person. Defects already known
  in shared components are listed in that file and skipped on their elements
  only. The check fails once such a defect is fixed, so that its entry is
  removed.

## Signing in

The app signs in with its own OpenID Connect client, against the Keycloak
realm its settings name. A BC Services Card or Basic BCeID sign-in needs a real
person, so no automated run signs in for real.

In the stubbed run, `support/identityProvider.ts` stands in for the realm, on
any host. It serves the discovery document. It answers the authorize address
with a redirect to the app's callback, and the token address with tokens for
the person the scenario chose (`support/identities.ts`). When the citizen signs
out, it also answers SiteMinder's log-off. The tokens are unsigned, because the
app reads the ID token's claims without checking a signature.
`support/accountApi.ts` answers `/v1/auth/me` as the person who holds the
tokens. The app's own redirect, callback and session handling therefore run
unchanged. Every scenario that needs the stand-in to complete or refuse a
sign-in is tagged `@fakes-sign-in`.

In a live run the `@fakes-sign-in` scenarios are left out, and the real realm
serves the discovery document. The stand-in records what the app sends to the
authorize address and cancels that navigation, so the browser stays on the
MySS page and no sign-in page opens. R3 and R4 check what the app sent: the
provider hint, an interactive sign-in, and the app's callback as the address
to return to. Of the account features, a live run therefore runs R1 to R4 and
the account creation context scenarios that end before sign-in.

## Running

From `Apps/MyssWebclient`:

```bash
npm run test:e2e                                 # bddgen + playwright test (starts Vite on 5174)
npm run test:e2e -- --grep @replacement          # one journey
npm run test:e2e -- --headed --workers=1         # watch the browser
npm run test:e2e:ui                              # the same, in Playwright's UI mode
npm run test:e2e:report                          # open the last Playwright report
MYSS_E2E_LIVE_API=1 npm run test:e2e             # no stubs: run against the configured API
```

UI mode runs nothing until a scenario, a feature or "Run all" is started
with ▷. It shows a snapshot of the page at each step; to also watch the
browser itself, start it with `npm run test:e2e:ui -- --headed`.

Outside CI, Playwright reuses whatever already answers on port 5174. The
admin webclient's dev server also uses 5174, so stop it first, or the
scenarios run against the admin app.

`bddgen` writes the generated specs to `.features-gen/` (ignored).

## Reports

- `e2e-report/index.html`: the cucumber-style report, grouped by feature and
  scenario. It shows each scenario's Gherkin steps with their results. This
  is the report to read the scenarios in. It shows the last attempt of a
  scenario that was retried.
- `playwright-report/`: Playwright's own report (`npm run test:e2e:report`),
  with the same steps, every attempt of a retried scenario, the error context
  of a failure and the trace of a first retry.

Neither report keeps screenshots or video. To watch the browser, run with
`--headed` or in UI mode (see Running). In CI a failing scenario is retried,
and its first retry records a trace: the page at each step, with its network
requests and console messages.

`CI=1 npm run test:e2e` runs as CI does: it retries a failure twice and
starts its own Vite server, failing if port 5174 is taken. The run started by
hand to submit is never retried (see `@live-submit`).

To read a run's artifact, download and unzip it and open
`e2e-report/index.html`, or `playwright-report/index.html`, in a browser.
A trace opens from the Playwright report once it is served, which needs
Playwright installed (`npm ci` in `Apps`): from `Apps/MyssWebclient`, run
`npx playwright show-report <unzipped folder>/playwright-report`.

## Pull request run

The job _E2E scenarios (stubbed)_ in `.github/workflows/tests-dev.yml` runs
the stubbed scenarios on every pull request into `dev`, and on the
workflow's daily schedule. It typechecks the e2e code
(`npm run typecheck:e2e`), then runs `npm run test:e2e` with `CI` set (see
Reports). A scenario that fails on every attempt fails the pull request's
checks; one that passes on a retry is reported as flaky. The run's artifact,
`e2e-stubbed`, holds `playwright-report` and `e2e-report` for 14 days.

## Runs against a deployed environment

`.github/workflows/e2e-live.yml` runs the same scenarios against a deployed
environment. It sets `MYSS_E2E_LIVE_API=1` and `E2E_BASE_URL` to the
environment's webclient route, so no Vite server is started and nothing is
stubbed: the deployed `config.js`, MyssApi, MyssContent and the Canada Post
lookup are what the scenarios exercise. No scenario signs in: those that need
a signed-in citizen are left out, and the account scenarios are stopped before
the real sign-in page (see Signing in). It first waits up to five minutes for
the webclient and `/v1/features` to answer 200, and fails with the connection
detail if one does not. Two workflows use it:

- **Nightly and by hand:** `.github/workflows/e2e-integration.yml` tests dev
  every day at 10:00 UTC (03:00 in British Columbia). From the Actions tab
  ("Run workflow") it tests `dev` or `test`. Selecting _Run only the three
  scenarios that submit_ sets `MYSS_E2E_LIVE_SUBMIT=1` for that run, which
  then runs only the `@live-submit` scenarios; tell the ICM team first. Its artifact, `e2e-integration-<environment>`, is kept for 14
  days.
- **After each deployment to dev:** `.github/workflows/e2e-dev-deploy.yml`
  starts on every push to `dev`. It works out which apps the push builds
  (`.github/scripts/release.sh latest`). If none, it reports "Nothing
  deployed" and runs no scenario. Otherwise it waits until Tekton has built
  and deployed those apps, and until other builds started in the last hour
  have finished (`.github/scripts/wait-for-dev-builds.sh`), then runs the
  scenarios against dev, without submissions. It fails without running them
  if a build of the commit fails, naming the failed task, or if an expected
  build has not started within five minutes. If a newer push's builds have
  started by then, it leaves the test to that push's run, which tests the
  newer code. If other builds are still running after 30 minutes, it warns
  and tests anyway. Its artifact, `e2e-dev-deploy`, is kept for 30 days. The wait reads Tekton's
  PipelineRuns with a read-only token, `OPENSHIFT_WATCH_TOKEN` in the
  `dev-e2e` GitHub environment, which only `dev` may use. It can also be run
  by hand on `dev` for a recent commit on `dev` whose PipelineRuns still
  exist; the scenarios then test whatever dev runs at the time.

A failed run after a deployment marks the pushed commit as failed. Reproduce
a run locally with:

```bash
MYSS_E2E_LIVE_API=1 \
E2E_BASE_URL=https://myss-webclient-e07f31-dev.apps.gold.devops.gov.bc.ca \
npm run test:e2e
```

The reports, with any traces, are uploaded as the run's artifact. Because the
scenarios assert the seeded copy, labels and rates, content published on the
target environment that differs from the seed fails them. The bus pass
scenarios test V1. On an environment where the `BusPassV2` flag is on,
`/buspass` serves V2, so they are skipped at their page check, with the
reason in both reports. Skipped scenarios do not fail the run, so a run there
can pass without testing the bus pass. A run started to submit
(`MYSS_E2E_LIVE_SUBMIT=1`) is the exception: it fails at the page check
instead, since it would otherwise pass without filing anything.
