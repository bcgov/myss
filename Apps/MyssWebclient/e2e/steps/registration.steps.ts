import { expect } from "@playwright/test";

import { Given, Then, When } from "../fixtures";
import {
  bcServicesCardCitizen,
  bceidCitizen,
  registered,
  registrationDetails,
  representedPerson,
  type Identity,
  type SignInProvider,
} from "../support/identities";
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

// --- Who signs in ----------------------------------------------------------

Given(
  new RegExp(`^I am a citizen with a ${providerName}( and a MySS account)?$`),
  async ({ identityProvider }, name: string, withAccount?: string) => {
    const citizen = CITIZENS[PROVIDERS[name]];
    identityProvider.signInAs(withAccount ? registered(citizen) : citizen);
  },
);

When(
  new RegExp(`^I register with ${providerName}$`),
  async ({ signInOptions }, name: string) => {
    await signInOptions.registerWith(PROVIDERS[name]);
  },
);

// --- The three steps -------------------------------------------------------

Then("I am asked to provide my information", async ({ registration }) => {
  await registration.waitForForm();
});

const details = registrationDetails;
const phone = { typed: details.phone, shown: details.phoneShown };

// Basic BCeID releases no phone, birthdate or gender; BC Services Card does.
When(
  "I enter the information my sign-in did not provide",
  async ({ registration, identityProvider }) => {
    await registration.enterInformation(
      identityProvider.signedIn?.provider === "bceid"
        ? { phone, dateOfBirth: details.dateOfBirth, gender: details.gender, sin: details.sin }
        : { sin: details.sin },
    );
  },
);

When(
  "I enter the information of the person I represent",
  async ({ registration }) => {
    await registration.enterInformation({
      ...representedPerson,
      phone,
      dateOfBirth: details.dateOfBirth,
      gender: details.gender,
      sin: details.sin,
    });
  },
);

When("I continue to the next step", async ({ registration }) => {
  await registration.continue();
});

Then("I am asked to verify my email", async ({ registration }) => {
  await expect(registration.stepHeading("verify")).toBeVisible();
});

When(
  "I follow the link in the verification email",
  async ({ registrationApi }) => {
    registrationApi.followEmailLink();
  },
);

Then("I am asked to review and submit", async ({ registration }) => {
  await expect(registration.stepHeading("review")).toBeVisible();
});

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

Then("my account registration is complete", async ({ registration }) => {
  await expect(registration.confirmationHeading()).toBeVisible();
});
