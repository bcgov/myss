// playwright-bdd's `test` is Playwright's, extended with the bdd fixtures the
// generated specs need; app fixtures are layered on top of it.
import { createBdd, test as base } from "playwright-bdd";

import { BusPassPage } from "./pages/BusPassPage";
import { EstimatorPage } from "./pages/EstimatorPage";
import { AccountApi } from "./support/accountApi";
import { BusPassApi } from "./support/busPassApi";
import { IdentityProviderStub } from "./support/identityProvider";

type Fixtures = {
  estimator: EstimatorPage;
  busPass: BusPassPage;
  busPassApi: BusPassApi;
  identityProvider: IdentityProviderStub;
  accountApi: AccountApi;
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
  accountApi: async ({ page, identityProvider }, use) => {
    const api = new AccountApi(page, identityProvider);
    await api.install();
    await use(api);
  },
});

export const { Given, When, Then } = createBdd(test);
