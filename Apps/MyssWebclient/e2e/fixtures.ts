// playwright-bdd's `test` is Playwright's, extended with the bdd fixtures the
// generated specs need; app fixtures are layered on top of it.
import { createBdd, test as base } from "playwright-bdd";

import { AccountContextPage } from "./pages/AccountContextPage";
import { BusPassPage } from "./pages/BusPassPage";
import { DashboardPage } from "./pages/DashboardPage";
import { EstimatorPage } from "./pages/EstimatorPage";
import { HomePage } from "./pages/HomePage";
import { RegistrationPage } from "./pages/RegistrationPage";
import { SignInOptionsPage } from "./pages/SignInOptionsPage";
import { AccountApi } from "./support/accountApi";
import { BusPassApi } from "./support/busPassApi";
import { IdentityProviderStub } from "./support/identityProvider";
import { RegistrationApi } from "./support/registrationApi";

type Fixtures = {
  estimator: EstimatorPage;
  busPass: BusPassPage;
  busPassApi: BusPassApi;
  identityProvider: IdentityProviderStub;
  accountApi: AccountApi;
  registrationApi: RegistrationApi;
  home: HomePage;
  accountContext: AccountContextPage;
  signInOptions: SignInOptionsPage;
  registration: RegistrationPage;
  dashboard: DashboardPage;
};

// The Playwright test instance the generated specs run on. Step definitions
// receive these fixtures (plus Playwright's own, such as `page`) as their
// first argument.
export const test = base.extend<Fixtures>({
  estimator: async ({ page }, use) => {
    await use(new EstimatorPage(page));
  },
  // Built on busPassApi, so the stubs are in place before the page opens.
  busPass: async ({ page, busPassApi }, use) => {
    await use(new BusPassPage(page, busPassApi));
  },
  busPassApi: async ({ page }, use) => {
    const api = new BusPassApi(page);
    await api.install();
    await use(api);
  },
  identityProvider: async ({ page }, use) => {
    const provider = new IdentityProviderStub(page);
    await provider.install();
    await use(provider);
  },
  // A request no stub answered fails a scenario that otherwise passed, and is
  // attached to the report of one that failed.
  accountApi: async ({ page, identityProvider }, use, testInfo) => {
    const api = new AccountApi(page, identityProvider);
    await api.install();
    await use(api);
    if (testInfo.status === testInfo.expectedStatus) {
      api.expectEveryRequestAnswered();
    } else if (api.unanswered.length > 0) {
      await testInfo.attach("API requests with no stub", {
        body: api.unanswered.join("\n"),
        contentType: "text/plain",
      });
    }
  },
  registrationApi: async ({ page, accountApi }, use) => {
    const api = new RegistrationApi(page, accountApi);
    await api.install();
    await use(api);
  },
  // The account pages are built on registrationApi, so every account stub is
  // in place before the page opens.
  home: async ({ page, registrationApi: _registrationApi }, use) => {
    await use(new HomePage(page));
  },
  accountContext: async ({ page, registrationApi: _registrationApi }, use) => {
    await use(new AccountContextPage(page));
  },
  signInOptions: async ({ page, registrationApi: _registrationApi }, use) => {
    await use(new SignInOptionsPage(page));
  },
  registration: async ({ page, registrationApi: _registrationApi }, use) => {
    await use(new RegistrationPage(page));
  },
  dashboard: async ({ page, registrationApi: _registrationApi }, use) => {
    await use(new DashboardPage(page));
  },
});

export const { Given, When, Then } = createBdd(test);
