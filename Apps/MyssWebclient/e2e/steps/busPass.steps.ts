import { expect } from "@playwright/test";

import { Given, Then, When } from "../fixtures";
import { escapeRegExp } from "../pages/fieldName";
import {
  Acknowledgement,
  EligibilityCategory,
  Note,
  Question,
  ServiceRequest,
  type AddressKind,
  type EligibilityCategoryName,
  type ServiceRequestName,
} from "../pages/BusPassPage";
import { busPassClient, type Address } from "../support/busPassClient";

const notes = {
  "eligibility criteria": Note.eligibilityCriteria,
  "replacement cost": Note.replacementCost,
  "band office documentation": Note.bandOfficeDocumentation,
} as const;

const addressLabels = {
  street: Question.street,
  city: Question.city,
  province: Question.province,
  "postal code": Question.postalCode,
} as const;

/** The answer keys each address is sent under. */
const addressAnswerKeys = {
  residential: {
    street: "streetAddress1",
    city: "city",
    province: "province",
    postalCode: "postalCode",
  },
  mailing: {
    street: "mailingStreetAddress1",
    city: "mailingCity",
    province: "mailingProvince",
    postalCode: "mailingPostalCode",
  },
} as const;

function clientAddress(kind: AddressKind): Address {
  return kind === "residential"
    ? busPassClient.residentialAddress
    : busPassClient.mailingAddress;
}

/** Exactly `text`, in any case: Canada Post may answer in capitals. */
function anyCase(text: string): RegExp {
  return new RegExp(`^${escapeRegExp(text)}$`, "i");
}

/** A step pattern's group matching one of `names`, for a step parameter. */
function oneOf(names: readonly string[]): string {
  return `(${names.map(escapeRegExp).join("|")})`;
}

const serviceName = oneOf(Object.keys(ServiceRequest));
const categoryName = oneOf(Object.keys(EligibilityCategory));
const noteName = oneOf(Object.keys(notes));
const addressKind = oneOf(Object.keys(addressAnswerKeys));
const addressPart = oneOf(Object.keys(addressLabels));

// --- Getting there ---------------------------------------------------------

// The busPass fixture installs the stubs (none in a live run) before this runs.
Given("I open the bus pass request page", async ({ busPass }) => {
  await busPass.open();
});

// --- What the form shows ---------------------------------------------------

When(
  new RegExp(`^I choose the ${serviceName} service$`),
  async ({ busPass }, name: ServiceRequestName) => {
    await busPass.chooseService(name);
  },
);

Then("I see the section {string}", async ({ busPass }, name: string) => {
  await expect(busPass.sectionHeading(name)).toBeVisible();
});

Then(
  new RegExp(`^I (see|do not see) the ${noteName} note$`),
  async ({ busPass }, seen: string, name: keyof typeof notes) => {
    const note = busPass.note(notes[name]);
    if (seen === "see") {
      await expect(note).toBeVisible();
    } else {
      await expect(note).toBeHidden();
    }
  },
);

Then("I am told {string}", async ({ busPass }, text: string) => {
  await expect(
    busPass.text(text).filter({ visible: true }).first(),
  ).toBeVisible();
});

Then(
  "I am asked to confirm I have read the eligibility criteria",
  async ({ busPass }) => {
    await expect(busPass.checkbox(Acknowledgement.eligibility)).toBeVisible();
  },
);

Then("I am asked for my eligibility category", async ({ busPass }) => {
  await expect(busPass.question(Question.eligibilityCategory)).toBeVisible();
});

// --- Answers ---------------------------------------------------------------

When("I confirm I have read the eligibility criteria", async ({ busPass }) => {
  await busPass.acknowledge(Acknowledgement.eligibility);
});

When(
  new RegExp(`^I choose the eligibility category "${categoryName}"$`),
  async ({ busPass }, name: EligibilityCategoryName) => {
    await busPass.chooseEligibilityCategory(name);
  },
);

When(
  "I acknowledge that my lost or stolen pass will be cancelled",
  async ({ busPass }) => {
    await busPass.acknowledge(Acknowledgement.passCancellation);
  },
);

When("I enter my personal details", async ({ busPass }) => {
  await busPass.enterPersonalDetails(busPassClient);
});

When(
  new RegExp(`^I enter my ${addressKind} address$`),
  async ({ busPass }, kind: AddressKind) => {
    await busPass.enterAddress(kind, clientAddress(kind));
  },
);

When(
  new RegExp(`^I enter the ${addressKind} ${addressPart} "([^"]*)"$`),
  async (
    { busPass },
    kind: AddressKind,
    part: keyof typeof addressLabels,
    text: string,
  ) => {
    await busPass.enter(busPass.addressField(addressLabels[part], kind), text);
  },
);

When(
  new RegExp(`^I leave the ${addressKind} ${addressPart} blank$`),
  async ({ busPass }, kind: AddressKind, part: keyof typeof addressLabels) => {
    await busPass.enter(busPass.addressField(addressLabels[part], kind), "");
  },
);

When("I say my mailing address is different", async ({ busPass }) => {
  await busPass.sayMailingAddressIsDifferent();
});

When(
  "I choose my address from the Canada Post suggestions",
  async ({ busPass }) => {
    await busPass.chooseAddressSuggestion(
      "residential",
      busPassClient.residentialAddress,
    );
  },
);

Then("my address is filled in from Canada Post", async ({ busPass }) => {
  const address = busPassClient.residentialAddress;
  await expect(busPass.addressField(Question.city, "residential")).toHaveValue(
    anyCase(address.city),
  );
  await expect(
    busPass.addressField(Question.province, "residential"),
  ).toHaveValue(anyCase(address.province));
  await expect(
    busPass.addressField(Question.postalCode, "residential"),
  ).toHaveValue(anyCase(address.postalCode));
});

// --- Submitting ------------------------------------------------------------

When("I submit the request", async ({ busPass }) => {
  await busPass.submit();
});

Then(
  "my request is accepted with a reference number",
  async ({ busPass, busPassApi }) => {
    const answer = await busPassApi.lastAnswer();
    expect(answer.outcome).toBe("Accepted");
    const reference = answer.referenceNumber ?? "";
    expect(reference).not.toBe("");
    await expect(busPass.confirmationHeading()).toBeFocused();
    await expect(busPass.text(reference)).toBeVisible();
  },
);

When("I submit the request using the keyboard", async ({ busPass }) => {
  await busPass.submitWithKeyboard();
});

Then("the error summary has focus", async ({ busPass }) => {
  await expect(busPass.errorSummary()).toBeFocused();
});

When(
  "I go to the problem {string} using the keyboard",
  async ({ busPass }, message: string) => {
    await busPass.goToProblemWithKeyboard(message);
  },
);

Then("the {string} field has focus", async ({ busPass }, label: string) => {
  await expect(busPass.textField(label)).toBeFocused();
});

// Waits for the refusal to show, so the count is not read before Form.io has
// decided whether to send.
Then("no request is sent", async ({ busPass, busPassApi }) => {
  await expect(busPass.errorSummary()).toBeVisible();
  expect(busPassApi.sent).toHaveLength(0);
});

Then(
  new RegExp(`^the request sent is for the ${serviceName} service$`),
  async ({ busPassApi }, name: ServiceRequestName) => {
    const sent = await busPassApi.lastSent();
    expect(sent.answers.serviceRequestType).toBe(ServiceRequest[name].value);
  },
);

Then("the request sent carries my personal details", async ({ busPassApi }) => {
  const sent = await busPassApi.lastSent();
  expect(sent.answers).toMatchObject({
    socialInsuranceNumber: busPassClient.sin,
    firstName: busPassClient.firstName,
    lastName: busPassClient.lastName,
    dateOfBirth: busPassClient.dateOfBirthSent,
    phoneNumber: busPassClient.phoneShown,
    preferredCommunication: "phone",
  });
});

Then(
  new RegExp(
    `^the request sent carries my eligibility answers for "${categoryName}"$`,
  ),
  async ({ busPassApi }, name: EligibilityCategoryName) => {
    const sent = await busPassApi.lastSent();
    expect(sent.answers).toMatchObject({
      eligibilityAcknowledged: true,
      eligibilityCategory: EligibilityCategory[name].value,
    });
  },
);

Then(
  new RegExp(`^the request sent carries my ${addressKind} address$`),
  async ({ busPassApi }, kind: AddressKind) => {
    const sent = await busPassApi.lastSent();
    const keys = addressAnswerKeys[kind];
    const address = clientAddress(kind);
    expect(sent.answers).toMatchObject({
      [keys.street]: expect.stringMatching(anyCase(address.street)),
      [keys.city]: expect.stringMatching(anyCase(address.city)),
      [keys.province]: expect.stringMatching(anyCase(address.province)),
      [keys.postalCode]: expect.stringMatching(anyCase(address.postalCode)),
    });
  },
);
