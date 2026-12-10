import { expect, type Locator, type Page } from "@playwright/test";

import { BUS_PASS_FORM_SPEC_ID } from "../../../MyssContent/src/lib/form-spec-seed-data";
import type { BusPassApi } from "../support/busPassApi";
import type { Address } from "../support/busPassClient";
import { escapeRegExp, fieldName } from "./fieldName";

const BUS_PASS_ROUTE = "/buspass";

const FORM_SPEC_PATH = /\/v1\/forms\/[^/]+\/spec$/;
const FORM_SPEC_TIMEOUT_MS = 15_000;

/** More presses than the error summary has entries, so an entry Tab skips fails. */
const MAX_TABS_TO_PROBLEM = 20;

// The labels as the seeded spec words them. Steps speak in these so a feature
// reads like the form, and a relabelled question fails in one place.
export const Question = {
  serviceRequestType: "Service Request type",
  eligibilityCategory: "Eligibility category",
  sin: "Social Insurance Number (SIN)",
  lastName: "Last name",
  firstName: "First name",
  dateOfBirth: "Date of birth",
  phone: "Phone number",
  preferredCommunication: "Preferred method of communication",
  mailingAddressDifferent:
    "Is your residential address different from your mailing address?",
  street: "Street address line 1",
  city: "City",
  province: "Province",
  postalCode: "Postal code",
} as const;

/** The service request types by the name the features give them: the option's label, and the value sent. */
export const ServiceRequest = {
  "new applicant": {
    label: "I am a new applicant and would like to request a bus pass.",
    value: "newApplication",
  },
  "address change": {
    label: "I am an existing client and I would like to update my address.",
    value: "addressUpdate",
  },
  replacement: {
    label:
      "My bus pass has been lost or stolen. Please mail me a replacement pass application.",
    value: "replacement",
  },
} as const;
export type ServiceRequestName = keyof typeof ServiceRequest;

/** The new applicant's eligibility categories by the name the features give them: the option's label, and the value sent. */
export const EligibilityCategory = {
  "over 65": {
    label:
      "I am over 65 years old and immigrated to Canada within the last 10 years or have a 10 year residency extension.",
    value: "over65",
  },
  "First Nations reserve": {
    label:
      "I am living on a First Nations reserve and receive assistance from the band office. (Indigenous Services Canada applicants)",
    value: "firstNations",
  },
  neither: { label: "Neither of the above apply to me.", value: "neither" },
} as const;
export type EligibilityCategoryName = keyof typeof EligibilityCategory;

export const Acknowledgement = {
  eligibility: "I have read the BC Bus Pass Program eligibility criteria.",
  passCancellation:
    "I acknowledge that my lost/stolen bus pass will be cancelled before a replacement application is mailed to me. Bus passes cannot be reactivated if found.",
} as const;

/** The notes some answers show, each by a phrase from its text: they have no titles. */
export const Note = {
  eligibilityCriteria: "To be eligible for the BC Bus Pass Program",
  replacementCost: "You will be billed $10",
  bandOfficeDocumentation:
    "will be contacting you to request additional documentation",
} as const;

/** Which of the form's two addresses a field belongs to, in page order. */
export type AddressKind = "residential" | "mailing";

/** The page's personal details, as the steps enter them. */
export interface PersonalDetails {
  readonly sin: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly dateOfBirth: {
    readonly year: string;
    readonly month: string;
    readonly day: string;
  };
  readonly phone: string;
  readonly phoneShown: string;
}

/** The public bus pass page, driven the way a person drives it. */
export class BusPassPage {
  private readonly page: Page;
  private readonly api: BusPassApi;

  constructor(page: Page, api: BusPassApi) {
    this.page = page;
    this.api = api;
  }

  /**
   * Opens the page and fails unless it rendered the form these scenarios
   * test: `/buspass` can serve another version, or none, depending on the flags.
   */
  async open(): Promise<void> {
    const specRead = this.page
      .waitForRequest(
        (request) => FORM_SPEC_PATH.test(new URL(request.url()).pathname),
        { timeout: FORM_SPEC_TIMEOUT_MS },
      )
      .catch(() => {
        throw new Error(
          `${BUS_PASS_ROUTE} read no form spec within ${FORM_SPEC_TIMEOUT_MS / 1000} seconds; is the BusPass flag on?`,
        );
      });
    const [specRequest] = await Promise.all([
      specRead,
      this.page.goto(BUS_PASS_ROUTE),
    ]);
    const specPath = new URL(specRequest.url()).pathname;
    if (!specPath.endsWith(`/v1/forms/${BUS_PASS_FORM_SPEC_ID}/spec`)) {
      throw new Error(
        `${BUS_PASS_ROUTE} read the form spec at ${specPath}, not the ${BUS_PASS_FORM_SPEC_ID} form these scenarios test.`,
      );
    }
    await expect(this.question(Question.serviceRequestType)).toBeVisible();
  }

  /** A choice question: the design system radio group, named by its label. */
  question(label: string): Locator {
    return this.page.getByRole("radiogroup", { name: fieldName(label) });
  }

  /**
   * Picks an option by clicking its visible label, as a person does (the
   * radio input itself is visually hidden inside the label), and waits until
   * it is selected.
   */
  async answer(label: string, option: string): Promise<void> {
    const question = this.question(label);
    await question.getByText(option, { exact: true }).click();
    await expect(
      question.getByRole("radio", { name: option, exact: true }),
    ).toBeChecked();
  }

  async chooseService(name: ServiceRequestName): Promise<void> {
    await this.answer(Question.serviceRequestType, ServiceRequest[name].label);
  }

  async chooseEligibilityCategory(
    name: EligibilityCategoryName,
  ): Promise<void> {
    await this.answer(
      Question.eligibilityCategory,
      EligibilityCategory[name].label,
    );
  }

  checkbox(label: string): Locator {
    return this.page.getByRole("checkbox", { name: fieldName(label) });
  }

  /** Selects a checkbox by its visible text; the input is visually hidden. */
  async acknowledge(label: string): Promise<void> {
    await this.page.getByText(label).click();
    await expect(this.checkbox(label)).toBeChecked();
  }

  /** One of the notes some answers show, by a phrase from its text. */
  note(phrase: string): Locator {
    return this.page.getByRole("note").filter({ hasText: phrase });
  }

  sectionHeading(name: string): Locator {
    return this.page.getByRole("heading", { name, exact: true });
  }

  textField(label: string): Locator {
    return this.page.getByRole("textbox", { name: fieldName(label) });
  }

  /** An address field; line 1 is the Canada Post lookup's combobox. */
  addressField(label: string, kind: AddressKind): Locator {
    const role = label === Question.street ? "combobox" : "textbox";
    return this.page
      .getByRole(role, { name: fieldName(label) })
      .nth(kind === "residential" ? 0 : 1);
  }

  /**
   * Types into a field and moves focus away, retrying until the field keeps
   * the text: a validation redraw right after an earlier answer can drop
   * what was typed. `shown` is the value as the field formats it.
   */
  async enter(field: Locator, text: string, shown = text): Promise<void> {
    await expect(async () => {
      await field.fill(text);
      await field.blur();
      await expect(field).toHaveValue(shown, { timeout: 1_000 });
    }).toPass({ timeout: 10_000 });
  }

  async enterDateOfBirth(date: PersonalDetails["dateOfBirth"]): Promise<void> {
    const group = this.page.getByRole("group", {
      name: fieldName(Question.dateOfBirth),
    });
    const month = group.getByRole("button", { name: /Month/ });
    await expect(async () => {
      await month.click();
      await this.page
        .getByRole("option", { name: date.month, exact: true })
        .click({ timeout: 2_000 });
      await expect(month).toContainText(date.month, { timeout: 1_000 });
    }).toPass({ timeout: 10_000 });
    await this.enter(group.getByRole("textbox", { name: "Day" }), date.day);
    await this.enter(group.getByRole("textbox", { name: "Year" }), date.year);
  }

  /** The required personal details, with the phone as the way to be reached. */
  async enterPersonalDetails(person: PersonalDetails): Promise<void> {
    await this.enter(this.textField(Question.sin), person.sin);
    await this.enter(this.textField(Question.lastName), person.lastName);
    await this.enter(this.textField(Question.firstName), person.firstName);
    await this.enterDateOfBirth(person.dateOfBirth);
    await this.enter(
      this.textField(Question.phone),
      person.phone,
      person.phoneShown,
    );
    await this.answer(Question.preferredCommunication, "Phone");
  }

  async enterAddress(kind: AddressKind, address: Address): Promise<void> {
    await this.enter(this.addressField(Question.street, kind), address.street);
    await this.enter(this.addressField(Question.city, kind), address.city);
    await this.enter(
      this.addressField(Question.province, kind),
      address.province,
    );
    await this.enter(
      this.addressField(Question.postalCode, kind),
      address.postalCode,
    );
  }

  /**
   * Types the street and chooses Canada Post's suggestion for it in the
   * address's city, in any case (Canada Post may answer in capitals). A
   * building with several units is listed as one entry that opens a list of
   * its units, so a suggestion is chosen until the city is filled in. The
   * street is typed again if a validation redraw has dropped it.
   */
  async chooseAddressSuggestion(
    kind: AddressKind,
    address: Address,
  ): Promise<void> {
    const street = this.addressField(Question.street, kind);
    const suggestion = this.page
      .getByRole("option", {
        name: new RegExp(
          `${escapeRegExp(address.street)}.*${escapeRegExp(address.city)}`,
          "i",
        ),
      })
      .first();
    const city = this.addressField(Question.city, kind);
    await expect(async () => {
      if ((await city.inputValue()) === "") {
        const typed = (await street.inputValue()).toLowerCase();
        if (!typed.includes(address.street.toLowerCase())) {
          await street.fill(address.street);
        }
        await suggestion.click({ timeout: 5_000 });
      }
      await expect(city).not.toHaveValue("", { timeout: 2_000 });
    }).toPass({ timeout: 20_000 });
  }

  async sayMailingAddressIsDifferent(): Promise<void> {
    await this.answer(Question.mailingAddressDifferent, "Yes");
  }

  submitButton(): Locator {
    return this.page.getByRole("button", { name: "Submit", exact: true });
  }

  async submit(): Promise<void> {
    this.api.startSubmit();
    await this.submitButton().click();
  }

  /** Presses Enter on the Submit button instead of clicking it. */
  async submitWithKeyboard(): Promise<void> {
    this.api.startSubmit();
    await this.submitButton().focus();
    await this.page.keyboard.press("Enter");
  }

  /** The summary shown above the form when a Submit is refused. */
  errorSummary(): Locator {
    return this.page.getByRole("heading", { name: "There is a problem" });
  }

  /**
   * Tabs forward from wherever focus is to the summary's entry for a
   * problem, and opens it with Enter.
   */
  async goToProblemWithKeyboard(message: string): Promise<void> {
    const problem = this.page
      .getByRole("alert")
      .filter({ has: this.errorSummary() })
      .getByRole("button", { name: message, exact: true })
      .first();
    await expect(problem).toBeVisible();
    const hasFocus = () =>
      problem.evaluate((entry) => entry === document.activeElement);
    for (let presses = 0; !(await hasFocus()); presses++) {
      if (presses === MAX_TABS_TO_PROBLEM) {
        throw new Error(
          `Tab did not reach "${message}" in the error summary within ${MAX_TABS_TO_PROBLEM} presses.`,
        );
      }
      await this.page.keyboard.press("Tab");
    }
    await this.page.keyboard.press("Enter");
  }

  /** The confirmation's heading, which takes focus when it appears. */
  confirmationHeading(): Locator {
    return this.page.getByRole("heading", { level: 1 });
  }

  text(text: string): Locator {
    return this.page.getByText(text);
  }
}
