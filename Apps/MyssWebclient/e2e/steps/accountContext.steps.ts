import { expect } from "@playwright/test";

import { Given, Then, When } from "../fixtures";
import {
  AccountContext,
  HelperAnswer,
  type AccountContextName,
  type HelperAnswerName,
} from "../pages/AccountContextPage";
import { consentForm, powerOfAttorney } from "../support/documents";
import { representative } from "../support/identities";
import { oneOf } from "../support/stepPatterns";

const contextName = oneOf(Object.keys(AccountContext));
const helperAnswer = oneOf(Object.keys(HelperAnswer));

// --- Getting there ---------------------------------------------------------

// The home fixture installs the account stubs (none in a live run) first.
Given("I am on the MySS home page", async ({ home }) => {
  await home.open();
});

Then("I am offered the option to create an account", async ({ home }) => {
  await expect(home.createAccountButton()).toBeVisible();
  await expect(home.createAccountButton()).toBeEnabled();
});

When("I choose to create an account", async ({ home }) => {
  await home.createAccountButton().click();
});

When("I choose to sign in", async ({ home }) => {
  await home.signInButton().click();
});

// --- The questions ---------------------------------------------------------

Then("I am asked who the account is for", async ({ accountContext }) => {
  await expect(accountContext.contextQuestion()).toBeVisible();
});

Then("I am not asked who the account is for", async ({ accountContext }) => {
  await expect(accountContext.contextQuestion()).toHaveCount(0);
});

When(
  new RegExp(`^I say the account is for "${contextName}"$`),
  async ({ accountContext }, name: AccountContextName) => {
    await accountContext.chooseContext(name);
  },
);

When(
  new RegExp(`^I answer "${helperAnswer}" to sharing my information with my helper$`),
  async ({ accountContext }, answer: HelperAnswerName) => {
    await accountContext.answerHelper(answer);
  },
);

When("I attach my signed consent form", async ({ accountContext }) => {
  await accountContext.attach(consentForm);
});

When("I attach my power of attorney document", async ({ accountContext }) => {
  await accountContext.attach(powerOfAttorney);
});

When("I enter my details as the representative", async ({ accountContext }) => {
  await accountContext.enterRepresentative(representative);
});

When("I enter my agency", async ({ accountContext }) => {
  await accountContext.enterAgency(representative.agency);
});

When("I continue past the questions", async ({ accountContext }) => {
  await accountContext.continue();
});
