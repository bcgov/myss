import { expect, type Locator, type Page } from "@playwright/test";

import { fieldName } from "./fieldName";
import { enterDate, enterText, type DateParts } from "./formFields";

// The labels as the seeded registration spec and the page word them.

export const Field = {
  firstName: "First name",
  lastName: "Last name",
  email: "Email",
  phone: "Phone number",
  dateOfBirth: "Date of birth",
  gender: "Gender",
  sin: "Social Insurance Number (SIN)",
} as const;

export const PinField = {
  pin: "Type in a PIN",
  confirmation: "Re-type in the PIN",
} as const;

export type RegistrationStep = "info" | "verify" | "review";

const STEP_HEADING: Readonly<Record<RegistrationStep, string>> = {
  info: "Step 1: Provide your information",
  verify: "Step 2: Verify your email",
  review: "Step 3: Review and submit",
};

const CONSENT = /^I agree to the Terms of Use and Privacy Policy\./;

/** The first form after sign-in also waits for the app to load again. */
const FORM_TIMEOUT_MS = 15_000;

/** Step 1's answers to enter; a field left out is left as it is. */
export interface InformationToEnter {
  readonly firstName?: string;
  readonly lastName?: string;
  readonly email?: string;
  readonly phone?: { readonly typed: string; readonly shown: string };
  readonly dateOfBirth?: DateParts;
  readonly gender?: string;
  readonly sin?: string;
}

/** The registration form a signed-in citizen without an account fills in, and its confirmation. */
export class RegistrationPage {
  private readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  /** The notice above the form, naming the sign-in used ("BCeID", "BC Services Card"). */
  signedInNotice(signedInWith: string): Locator {
    return this.page.getByText(`You’re signed in with your ${signedInWith}.`);
  }

  stepHeading(step: RegistrationStep): Locator {
    return this.page.getByRole("heading", {
      level: 2,
      name: STEP_HEADING[step],
      exact: true,
    });
  }

  textField(label: string): Locator {
    return this.page.getByRole("textbox", { name: fieldName(label) });
  }

  dateOfBirth(): Locator {
    return this.page.getByRole("group", { name: fieldName(Field.dateOfBirth) });
  }

  dateOfBirthMonth(): Locator {
    return this.dateOfBirth().getByRole("button", { name: /Month/ });
  }

  dateOfBirthDay(): Locator {
    return this.dateOfBirth().getByRole("textbox", { name: "Day" });
  }

  dateOfBirthYear(): Locator {
    return this.dateOfBirth().getByRole("textbox", { name: "Year" });
  }

  genderQuestion(): Locator {
    return this.page.getByRole("radiogroup", { name: fieldName(Field.gender) });
  }

  genderOption(option: string): Locator {
    return this.genderQuestion().getByRole("radio", { name: option, exact: true });
  }

  /** Any of Step 1's questions: the date of birth and gender are groups, the rest text fields. */
  field(label: string): Locator {
    if (label === Field.dateOfBirth) return this.dateOfBirth();
    if (label === Field.gender) return this.genderQuestion();
    return this.textField(label);
  }

  async clearTextField(label: string): Promise<void> {
    await enterText(this.textField(label), "");
  }

  /**
   * Waits for Step 1 after the sign-in, which reloads the app, exchanges the
   * code and uploads any documents kept before it.
   */
  async waitForForm(): Promise<void> {
    await expect(this.stepHeading("info")).toBeVisible({
      timeout: FORM_TIMEOUT_MS,
    });
  }

  /** Clicks the option's label, as a person does: the radio input is visually hidden. */
  async chooseGender(option: string): Promise<void> {
    const question = this.genderQuestion();
    await question.getByText(option, { exact: true }).click();
    await expect(
      question.getByRole("radio", { name: option, exact: true }),
    ).toBeChecked();
  }

  async enterInformation(info: InformationToEnter): Promise<void> {
    if (info.firstName) await enterText(this.textField(Field.firstName), info.firstName);
    if (info.lastName) await enterText(this.textField(Field.lastName), info.lastName);
    if (info.email) await enterText(this.textField(Field.email), info.email);
    if (info.phone) {
      await enterText(this.textField(Field.phone), info.phone.typed, info.phone.shown);
    }
    if (info.dateOfBirth) await enterDate(this.page, this.dateOfBirth(), info.dateOfBirth);
    if (info.gender) await this.chooseGender(info.gender);
    if (info.sin) await enterText(this.textField(Field.sin), info.sin);
  }

  /** Continue on the step shown; the hidden steps' buttons are not in the page's tree. */
  async continue(): Promise<void> {
    await this.page.getByRole("button", { name: "Continue", exact: true }).click();
  }

  pinField(label: string): Locator {
    return this.page.getByLabel(fieldName(label));
  }

  async createPin(pin: string): Promise<void> {
    await this.pinField(PinField.pin).fill(pin);
    await this.pinField(PinField.confirmation).fill(pin);
  }

  consentCheckbox(): Locator {
    return this.page.getByRole("checkbox", { name: CONSENT });
  }

  /**
   * Selects the consent with the space bar: the design system draws its box
   * over the input, and a click on the label's text could land on one of its
   * links.
   */
  async agreeToConsent(): Promise<void> {
    const consent = this.consentCheckbox();
    await consent.focus();
    await this.page.keyboard.press("Space");
    await expect(consent).toBeChecked();
  }

  /** A value in the review table, by the label of its row. */
  reviewValue(label: string): Locator {
    return this.page
      .getByRole("row")
      .filter({ has: this.page.getByRole("rowheader", { name: label, exact: true }) })
      .getByRole("cell");
  }

  async completeRegistration(): Promise<void> {
    await this.page
      .getByRole("button", { name: "Complete registration", exact: true })
      .click();
  }

  checkboxes(): Locator {
    return this.page.getByRole("checkbox");
  }

  /** A link in the consent's own label. */
  consentLink(name: string): Locator {
    return this.page
      .locator("label", { has: this.consentCheckbox() })
      .getByRole("link", { name, exact: true });
  }

  /** The summary shown above a step when it is refused. */
  errorSummary(): Locator {
    return this.page.getByRole("heading", { name: "There is a problem" });
  }

  /** The summary's entries, one per problem. */
  problems(): Locator {
    return this.page
      .getByRole("alert")
      .filter({ has: this.errorSummary() })
      .getByRole("listitem");
  }

  pinCreatedNotice(): Locator {
    return this.page.getByText("Your PIN has been created.", { exact: true });
  }

  returnHomeButton(): Locator {
    return this.page.getByRole("button", {
      name: "Return to the MySS homepage",
      exact: true,
    });
  }

  /** The confirmation's heading, which takes focus when it appears. */
  confirmationHeading(): Locator {
    return this.page.getByRole("heading", {
      level: 1,
      name: "Account registration complete",
    });
  }
}
