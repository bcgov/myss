import { expect } from "@playwright/test";
import type { DataTable } from "playwright-bdd";

import { Given, Then, When } from "../fixtures";
import {
  AccountContext,
  HelperAnswer,
  HR3189_URL,
  RepresentativeField,
  type AccountContextName,
  type HelperAnswerName,
} from "../pages/AccountContextPage";
import { consentForm, powerOfAttorney } from "../support/documents";
import { representative } from "../support/identities";
import { oneOf } from "../support/stepPatterns";

const contextName = oneOf(Object.keys(AccountContext));
const helperAnswer = oneOf(Object.keys(HelperAnswer));

/** The contexts in which someone makes the account for another person. */
const REPRESENTATIVE_CONTEXTS: readonly AccountContextName[] = [
  "Legal Representative",
  "Parent for Minor",
];

/** The representative's details by their labels, so a scenario can leave one out. */
const DETAIL_KEY = {
  [RepresentativeField.firstName]: "firstName",
  [RepresentativeField.lastName]: "lastName",
  [RepresentativeField.phone]: "phone",
} as const;
const detailLabel = oneOf(Object.keys(DETAIL_KEY));

/** The documents a scenario attaches, by the name the steps give them. */
const DOCUMENTS = {
  "consent form": consentForm,
  "power of attorney document": powerOfAttorney,
} as const;
const documentName = oneOf(Object.keys(DOCUMENTS));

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

Then("I am not offered a way to sign in yet", async ({ signInOptions }) => {
  await expect(signInOptions.registerButton("bcServicesCard")).toHaveCount(0);
  await expect(signInOptions.registerButton("bceid")).toHaveCount(0);
});

Then(
  "I am still asked who the account is for",
  async ({ accountContext, signInOptions }) => {
    await expect(accountContext.contextQuestion()).toBeVisible();
    await expect(signInOptions.registerButton("bceid")).toHaveCount(0);
  },
);

// Each row names a context as the business does, and gives the page's wording.
Then(
  "I can say the account is for any of these:",
  async ({ accountContext }, table: DataTable) => {
    const rows = table.hashes() as { context: AccountContextName; option: string }[];
    await expect(accountContext.contextOptions()).toHaveCount(rows.length);
    for (const { context, option } of rows) {
      expect(Object.keys(AccountContext), "A context the business names").toContain(context);
      await expect(accountContext.context(context)).toHaveAccessibleName(option);
    }
  },
);

Then(
  new RegExp(`^the account is for "${contextName}" until I choose otherwise$`),
  async ({ accountContext }, name: AccountContextName) => {
    await expect(accountContext.context(name)).toBeChecked();
  },
);

Then(
  "I am asked whether my information may be shared with my helper",
  async ({ accountContext }) => {
    await expect(accountContext.helperQuestion()).toBeVisible();
    await expect(accountContext.helperAnswer("Yes")).toBeVisible();
    await expect(accountContext.helperAnswer("No")).toBeVisible();
  },
);

Then(
  "I am offered the Consent to Disclosure of Information form to fill in",
  async ({ accountContext }) => {
    await expect(accountContext.consentFormLink()).toHaveAttribute("href", HR3189_URL);
  },
);

Then("I can attach the signed form", async ({ accountContext }) => {
  await expect(accountContext.attachDocumentButton()).toBeEnabled();
});

Then(
  new RegExp(`^my ${documentName} is kept until I sign in$`),
  async ({ accountContext, registrationApi }, name: keyof typeof DOCUMENTS) => {
    await expect(accountContext.keptDocument(DOCUMENTS[name].name)).toBeVisible();
    expect(registrationApi.uploaded).toEqual([]);
  },
);

Then(
  "my consent form has been uploaded as me",
  async ({ registrationApi, identityProvider }) => {
    await expect
      .poll(() => registrationApi.uploaded.map((document) => document.fileName), {
        message: "The consent form is uploaded after sign-in",
      })
      .toEqual([consentForm.name]);
    expect(registrationApi.uploaded[0].tokenClaims.sub).toBe(
      identityProvider.signedIn?.claims.sub,
    );
  },
);

Then(
  "I am asked for these details as the representative:",
  async ({ accountContext }, table: DataTable) => {
    for (const [label] of table.raw()) {
      await expect(accountContext.representativeField(label)).toBeVisible();
    }
  },
);

Then(
  "I am not asked for my details as a representative",
  async ({ accountContext }) => {
    await expect(
      accountContext.representativeField(RepresentativeField.firstName),
    ).toHaveCount(0);
    await expect(accountContext.representativeInfo()).toHaveCount(0);
  },
);

Then(
  "I am not asked for an agency or power of attorney documents",
  async ({ accountContext }) => {
    await expect(
      accountContext.representativeField(RepresentativeField.agency),
    ).toHaveCount(0);
    await expect(accountContext.powerOfAttorneyPrompt()).toHaveCount(0);
    await expect(accountContext.attachDocumentButton()).toHaveCount(0);
  },
);

Then(
  "I am told all remaining questions relate to the person I represent",
  async ({ accountContext }) => {
    await expect(accountContext.representativeInfo()).toBeVisible();
  },
);

Then(
  "I am asked to attach power of attorney documents",
  async ({ accountContext }) => {
    await expect(accountContext.powerOfAttorneyPrompt()).toBeVisible();
    await expect(accountContext.attachDocumentButton()).toBeEnabled();
  },
);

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

When(
  new RegExp(`^I enter my details as the representative but leave "${detailLabel}" blank$`),
  async ({ accountContext }, label: keyof typeof DETAIL_KEY) => {
    await accountContext.enterRepresentative({
      ...representative,
      [DETAIL_KEY[label]]: "",
    });
  },
);

When("I continue past the questions", async ({ accountContext }) => {
  await accountContext.continue();
});

// A representative context's details are required before Continue; With
// Helper's answer starts at No.
When(
  new RegExp(`^I answer the questions for "${contextName}" and continue$`),
  async ({ accountContext }, name: AccountContextName) => {
    await accountContext.chooseContext(name);
    if (REPRESENTATIVE_CONTEXTS.includes(name)) {
      await accountContext.enterRepresentative(representative);
    }
    await accountContext.continue();
  },
);
