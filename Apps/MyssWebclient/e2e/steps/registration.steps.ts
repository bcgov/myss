import { expect } from "@playwright/test";
import type { DataTable } from "playwright-bdd";

import { Given, Then, When } from "../fixtures";
import { errorSummaryProblems } from "../pages/errorSummary";
import { escapeRegExp } from "../pages/fieldName";
import {
  Field,
  type InformationToEnter,
  type RegistrationPage,
} from "../pages/RegistrationPage";
import {
  bcServicesCardCitizen,
  bceidCitizen,
  citizen,
  registered,
  registrationDetails,
  representative,
  representedPerson,
  type Identity,
  type SignInProvider,
} from "../support/identities";
import { providerHint, type IdentityProviderStub } from "../support/identityProvider";
import type { RegistrationApi } from "../support/registrationApi";
import { oneOf } from "../support/stepPatterns";

/** The sign-ins as the pages name them. */
const PROVIDERS: Readonly<Record<string, SignInProvider>> = {
  "BC Services Card": "bcServicesCard",
  "Basic BCeID": "bceid",
};
const providerName = oneOf(Object.keys(PROVIDERS));

const CITIZENS: Readonly<Record<SignInProvider, Identity>> = {
  bcServicesCard: bcServicesCardCitizen,
  bceid: bceidCitizen,
};

const details = registrationDetails;
const phone = { typed: details.phone, shown: details.phoneShown };

/** Step 1's answers that a provider's sign-in does not fill in. */
const NOT_RELEASED: Readonly<Record<SignInProvider, InformationToEnter>> = {
  bceid: {
    phone,
    dateOfBirth: details.dateOfBirth,
    gender: details.gender,
    sin: details.sin,
  },
  bcServicesCard: { sin: details.sin },
};

/** Step 1's answers by their labels, so a scenario can leave one out. */
const ANSWER_KEY: Readonly<Record<string, keyof InformationToEnter>> = {
  [Field.firstName]: "firstName",
  [Field.lastName]: "lastName",
  [Field.email]: "email",
  [Field.phone]: "phone",
  [Field.dateOfBirth]: "dateOfBirth",
  [Field.gender]: "gender",
  [Field.sin]: "sin",
};

function signedIn(identityProvider: IdentityProviderStub): Identity {
  const identity = identityProvider.signedIn;
  expect(identity, "Someone has signed in").not.toBeNull();
  return identity as Identity;
}

async function provideInformationAndVerifyEmail(
  registration: RegistrationPage,
  registrationApi: RegistrationApi,
  info: InformationToEnter,
): Promise<void> {
  await registration.enterInformation(info);
  await registration.continue();
  await expect(registration.stepHeading("verify")).toBeVisible();
  registrationApi.followEmailLink();
  await registration.continue();
  await expect(registration.stepHeading("review")).toBeVisible();
}

// --- Who signs in ----------------------------------------------------------

Given(
  new RegExp(
    `^I am a citizen with a ${providerName}( and a MySS account| and no MySS account)?$`,
  ),
  async ({ identityProvider }, name: string, account?: string) => {
    const person = CITIZENS[PROVIDERS[name]];
    identityProvider.signInAs(
      account === " and a MySS account" ? registered(person) : person,
    );
  },
);

Given(
  new RegExp(`^I have signed in with ${providerName} to create an account for myself$`),
  async (
    { identityProvider, home, accountContext, signInOptions, registration },
    name: string,
  ) => {
    const provider = PROVIDERS[name];
    identityProvider.signInAs(CITIZENS[provider]);
    await home.createAccountButton().click();
    await accountContext.continue();
    await signInOptions.registerWith(provider);
    await registration.waitForForm();
  },
);

// --- Signing in --------------------------------------------------------------

Then(
  /^I am offered registration with (BC Services Card and Basic BCeID|Basic BCeID only)$/,
  async ({ signInOptions }, offered: string) => {
    await expect(signInOptions.registerButton("bceid")).toBeEnabled();
    if (offered === "Basic BCeID only") {
      await expect(signInOptions.registerButton("bcServicesCard")).toHaveCount(0);
    } else {
      await expect(signInOptions.registerButton("bcServicesCard")).toBeEnabled();
    }
  },
);

When(
  new RegExp(`^I register with ${providerName}$`),
  async ({ signInOptions }, name: string) => {
    await signInOptions.registerWith(PROVIDERS[name]);
  },
);

When(
  new RegExp(`^I sign in with ${providerName}$`),
  async ({ signInOptions }, name: string) => {
    await signInOptions.signInWith(PROVIDERS[name]);
  },
);

// The provider's own page is outside MySS: what the app asked it for is checked.
Then(
  new RegExp(`^I am sent to sign in with ${providerName}$`),
  async ({ identityProvider, baseURL }, name: string) => {
    const request = await identityProvider.lastAuthorization();
    expect(request.idpHint).toBe(providerHint(PROVIDERS[name], request.clientId));
    expect(request.prompt, "An interactive sign-in").toBeNull();
    expect(request.redirectUri).toBe(new URL("/auth/callback", baseURL).href);
  },
);

Then(
  /^the page says I am signed in with my (BC Services Card|BCeID)$/,
  async ({ registration }, signedInWith: string) => {
    await expect(registration.signedInNotice(signedInWith)).toBeVisible();
  },
);

// --- Step 1: Provide your information ----------------------------------------

Then("I am asked to provide my information", async ({ registration }) => {
  await registration.waitForForm();
});

Then(
  "my name, phone number, date of birth and gender are filled in and locked",
  async ({ registration }) => {
    const r = registration;
    await expect(r.textField(Field.firstName)).toHaveValue(citizen.firstName);
    await expect(r.textField(Field.lastName)).toHaveValue(citizen.lastName);
    await expect(r.textField(Field.phone)).toHaveValue(details.phoneShown);
    await expect(r.dateOfBirthMonth()).toContainText(details.dateOfBirth.month);
    await expect(r.dateOfBirthDay()).toHaveValue(details.dateOfBirth.day);
    await expect(r.dateOfBirthYear()).toHaveValue(details.dateOfBirth.year);
    await expect(r.genderOption(details.gender)).toBeChecked();
    for (const locked of [
      r.textField(Field.firstName),
      r.textField(Field.lastName),
      r.textField(Field.phone),
      r.dateOfBirthMonth(),
      r.dateOfBirthDay(),
      r.dateOfBirthYear(),
      ...(await r.genderQuestion().getByRole("radio").all()),
    ]) {
      await expect(locked).toBeDisabled();
    }
  },
);

Then(
  "my name is filled in from my full name and can be changed",
  async ({ registration }) => {
    for (const [label, value] of [
      [Field.firstName, citizen.firstName],
      [Field.lastName, citizen.lastName],
    ]) {
      await expect(registration.textField(label)).toHaveValue(value);
      await expect(registration.textField(label)).toBeEditable();
    }
  },
);

Then("my email is filled in and can be changed", async ({ registration }) => {
  await expect(registration.textField(Field.email)).toHaveValue(citizen.email);
  await expect(registration.textField(Field.email)).toBeEditable();
});

Then(
  "each of these fields is marked as required:",
  async ({ registration }, table: DataTable) => {
    for (const [label] of table.raw()) {
      await expect(registration.field(label)).toHaveAccessibleName(
        new RegExp(`^${escapeRegExp(label)} ?\\(required\\)$`),
      );
    }
  },
);

When(
  "I enter the information my sign-in did not provide",
  async ({ registration, identityProvider }) => {
    await registration.enterInformation(
      NOT_RELEASED[signedIn(identityProvider).provider],
    );
  },
);

// The field is left out of what is entered, and a text field is also cleared,
// in case the sign-in filled it in.
When(
  "I enter my information but leave {string} blank",
  async ({ registration, identityProvider }, label: string) => {
    const info = { ...NOT_RELEASED[signedIn(identityProvider).provider] };
    delete info[ANSWER_KEY[label]];
    await registration.enterInformation(info);
    if (label !== Field.dateOfBirth && label !== Field.gender) {
      await registration.clearTextField(label);
    }
  },
);

When("I change my email to {string}", async ({ registration }, email: string) => {
  await registration.enterInformation({ email });
});

When("I continue to the next step", async ({ registration }) => {
  await registration.continue();
});

Then(
  "the error summary lists only {string}",
  async ({ page }, problem: string) => {
    await expect(errorSummaryProblems(page)).toHaveText([problem]);
  },
);

Then(
  "I am still asked to provide my information",
  async ({ registration, registrationApi }) => {
    await expect(registration.stepHeading("info")).toBeVisible();
    await expect(registration.stepHeading("verify")).toHaveCount(0);
    expect(registrationApi.emailLinksSent).toEqual([]);
  },
);

// --- Step 2: Verify your email -------------------------------------------------

Then("I am asked to verify my email", async ({ registration }) => {
  await expect(registration.stepHeading("verify")).toBeVisible();
});

Then(
  "a verification link is sent to my email address",
  async ({ registrationApi, identityProvider }) => {
    expect(registrationApi.emailLinksSent).toEqual([
      signedIn(identityProvider).claims.email,
    ]);
  },
);

When(
  "I follow the link in the verification email",
  async ({ registrationApi }) => {
    registrationApi.followEmailLink();
  },
);

When(
  "I provide my information and verify my email",
  async ({ registration, registrationApi, identityProvider }) => {
    await provideInformationAndVerifyEmail(
      registration,
      registrationApi,
      NOT_RELEASED[signedIn(identityProvider).provider],
    );
  },
);

// --- Step 3: Review and submit -------------------------------------------------

Then("I am asked to review and submit", async ({ registration }) => {
  await expect(registration.stepHeading("review")).toBeVisible();
});

// One checkbox: the consent, with its two links; there is no other declaration.
Then(
  "I am asked to agree to the Terms of Use and Privacy Policy",
  async ({ registration }) => {
    await expect(registration.checkboxes()).toHaveCount(1);
    await expect(registration.consentCheckbox()).not.toBeChecked();
    await expect(registration.consentLink("Terms of Use")).toBeVisible();
    await expect(registration.consentLink("Privacy Policy")).toBeVisible();
  },
);

When("I create my PIN", async ({ registration }) => {
  await registration.createPin(details.pin);
});

When(
  "I agree to the Terms of Use and Privacy Policy",
  async ({ registration }) => {
    await registration.agreeToConsent();
  },
);

When("I complete my registration", async ({ registration }) => {
  await registration.completeRegistration();
});

When(
  "I complete my registration with everything it asks for",
  async ({ registration, registrationApi, identityProvider }) => {
    const provider = signedIn(identityProvider).provider;
    await provideInformationAndVerifyEmail(
      registration,
      registrationApi,
      NOT_RELEASED[provider],
    );
    if (provider === "bceid") await registration.createPin(details.pin);
    await registration.agreeToConsent();
    await registration.completeRegistration();
    await expect(registration.confirmationHeading()).toBeVisible();
  },
);

// Nothing is filled in for the person represented; only Basic BCeID may
// register someone else, so a PIN is created.
When(
  "I complete the registration of the person I represent",
  async ({ registration, registrationApi }) => {
    await registration.waitForForm();
    await provideInformationAndVerifyEmail(registration, registrationApi, {
      ...representedPerson,
      ...NOT_RELEASED.bceid,
    });
    await registration.createPin(details.pin);
    await registration.agreeToConsent();
    await registration.completeRegistration();
  },
);

// The summary names the consent by the text of its label.
Then(
  "I am told I must agree to the Terms of Use and Privacy Policy",
  async ({ page }) => {
    await expect(errorSummaryProblems(page)).toHaveText([
      "I agree to the Terms of Use and Privacy Policy. is required",
    ]);
  },
);

Then("I am still asked to review and submit", async ({ registration }) => {
  await expect(registration.stepHeading("review")).toBeVisible();
  await expect(registration.confirmationHeading()).toHaveCount(0);
});

Then("no registration has been sent", async ({ registrationApi }) => {
  expect(registrationApi.sent).toHaveLength(0);
});

// --- The confirmation and what was sent ----------------------------------------

Then("my account registration is complete", async ({ registration }) => {
  await expect(registration.confirmationHeading()).toBeVisible();
  await expect(registration.returnHomeButton()).toBeVisible();
});

Then("I am told my PIN has been created", async ({ registration }) => {
  await expect(registration.pinCreatedNotice()).toBeVisible();
});

Then(
  "the registration sent carries my information",
  async ({ registrationApi }) => {
    const sent = await registrationApi.lastSent();
    expect(sent.formSpecVersion).toBe(registrationApi.specVersion);
    const { dateOfBirth, ...answers } = sent.answers;
    expect(answers).toEqual({
      firstName: citizen.firstName,
      lastName: citizen.lastName,
      email: citizen.email,
      phone: details.phoneShown,
      gender: details.genderSent,
      sin: details.sin,
      consent: true,
    });
    // A prefilled birthdate is sent with a time of day, a typed one without.
    expect(String(dateOfBirth).slice(0, 10)).toBe(details.dateOfBirthSent);
  },
);

Then(
  "the registration sent is for an account for myself",
  async ({ registrationApi }) => {
    const sent = await registrationApi.lastSent();
    expect(sent.accountCreation).toEqual({ context: "self" });
  },
);

/**
 * What a representative's registration carries beside the representative:
 * a legal representative is asked for power of attorney documents, and none
 * were attached.
 */
const REPRESENTATIVE_CREATION = {
  "legal representative": {
    context: "legalRepresentative",
    powerOfAttorneyDocumentIds: [],
  },
  "parent for a minor": { context: "parentForMinor" },
} as const;

Then(
  /^the registration sent is from a (legal representative|parent for a minor), with my name and phone number$/,
  async ({ registrationApi }, kind: keyof typeof REPRESENTATIVE_CREATION) => {
    const { accountCreation } = await registrationApi.lastSent();
    expect(accountCreation).toEqual({
      ...REPRESENTATIVE_CREATION[kind],
      representative: {
        firstName: representative.firstName,
        lastName: representative.lastName,
        phone: representative.phoneShown,
      },
    });
  },
);

Then(
  "the registration sent carries the PIN I created",
  async ({ registrationApi }) => {
    const sent = await registrationApi.lastSent();
    expect(sent.pin).toBe(details.pin);
    expect(sent.pinConfirmation).toBe(details.pin);
  },
);

Then("no PIN is sent with the registration", async ({ registrationApi }) => {
  const sent = await registrationApi.lastSent();
  expect(sent.pin).toBeUndefined();
  expect(sent.pinConfirmation).toBeUndefined();
});

Then(
  new RegExp(`^the registration sent carries my ${providerName} sign-in$`),
  async ({ registrationApi }, name: string) => {
    const person = CITIZENS[PROVIDERS[name]];
    const { tokenClaims } = await registrationApi.lastSent();
    expect(tokenClaims.sub).toBe(person.claims.sub);
    expect(tokenClaims.bceid_user_guid).toBe(person.claims.bceid_user_guid);
  },
);

// After the registration the page reads who the citizen is again, and the
// answer now reports the new profile; the confirmation must stay.
Then(
  "I stay on the confirmation once MySS finds my new account",
  async ({ page, accountApi, registration }) => {
    await expect
      .poll(() => accountApi.reportedNewProfile, {
        message: "MySS reads the new account",
      })
      .toBe(true);
    await expect(
      page.waitForURL(/\/dashboard/, { timeout: 1_000 }),
      "The confirmation stays instead of going to the dashboard",
    ).rejects.toThrow();
    await expect(registration.confirmationHeading()).toBeVisible();
  },
);
