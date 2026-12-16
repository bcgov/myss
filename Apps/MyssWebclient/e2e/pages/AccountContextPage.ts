import { expect, type Locator, type Page } from "@playwright/test";

import type { DocumentFile } from "../support/documents";
import { fieldName } from "./fieldName";

// The questions page's wording, as src/lib/accountContext.ts words it. Steps
// name the contexts as the business does, and a reworded option fails here.

export const AccountContext = {
  Self: "I’m making an account for myself (and family, if applicable)",
  "With Helper":
    "I’m making an account for myself with help from someone else",
  "Legal Representative":
    "I’m a legal representative who is creating an account on behalf of someone else",
  "Parent for Minor": "I’m a parent making an account for a minor child",
} as const;
export type AccountContextName = keyof typeof AccountContext;

export const HELPER_QUESTION =
  "Do you authorize us to share your information with this person?";

export const HelperAnswer = {
  Yes: "Yes",
  No: "No, I would prefer the ministry connect only with me (or my spouse, if applicable)",
} as const;
export type HelperAnswerName = keyof typeof HelperAnswer;

export const REPRESENTATIVE_INFO =
  "All remaining questions relate to the person you are representing.";

/** The signed Consent to Disclosure of Information form (HR3189). */
export const HR3189_URL =
  "https://www2.gov.bc.ca/assets/gov/british-columbians-our-governments/policies-for-government/bc-employment-assistance-policy-procedure-manual/forms/pdfs/HR3189.pdf";

const POWER_OF_ATTORNEY_PROMPT = "Attach Power of Attorney documents below.";

const KEPT_STATUS = "Uploads after sign-in";

export const RepresentativeField = {
  firstName: "First name",
  lastName: "Last name",
  phone: "Phone number",
  agency: "Agency (optional)",
} as const;

export interface RepresentativeDetails {
  readonly firstName: string;
  readonly lastName: string;
  readonly phone: string;
}

const QUESTIONS_HEADING = "Creating a My Self Serve account";

/** Who the account is for, and that context's own questions, asked before sign-in. */
export class AccountContextPage {
  private readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  contextQuestion(): Locator {
    return this.page.getByRole("radiogroup", { name: QUESTIONS_HEADING, exact: true });
  }

  /** Every option the question offers. */
  contextOptions(): Locator {
    return this.contextQuestion().getByRole("radio");
  }

  context(name: AccountContextName): Locator {
    return this.contextQuestion().getByRole("radio", {
      name: AccountContext[name],
      exact: true,
    });
  }

  /** Clicks the option's label, as a person does: the radio input is visually hidden. */
  async chooseContext(name: AccountContextName): Promise<void> {
    await this.contextQuestion()
      .getByText(AccountContext[name], { exact: true })
      .click();
    await expect(this.context(name)).toBeChecked();
  }

  helperQuestion(): Locator {
    return this.page.getByRole("radiogroup", { name: fieldName(HELPER_QUESTION) });
  }

  helperAnswer(answer: HelperAnswerName): Locator {
    return this.helperQuestion().getByRole("radio", {
      name: HelperAnswer[answer],
      exact: true,
    });
  }

  async answerHelper(answer: HelperAnswerName): Promise<void> {
    await this.helperQuestion()
      .getByText(HelperAnswer[answer], { exact: true })
      .click();
    await expect(this.helperAnswer(answer)).toBeChecked();
  }

  consentFormLink(): Locator {
    return this.page.getByRole("link", {
      name: /^Consent to Disclosure of Information/,
    });
  }

  attachDocumentButton(): Locator {
    return this.page.getByRole("button", { name: "Attach document", exact: true });
  }

  /** Chooses a file through the Attach document button's file chooser, and waits until it is listed. */
  async attach(file: DocumentFile): Promise<void> {
    const chooser = this.page.waitForEvent("filechooser");
    await this.attachDocumentButton().click();
    await (await chooser).setFiles(file);
    await expect(this.attachedDocument(file.name)).toBeVisible();
  }

  attachedDocument(fileName: string): Locator {
    return this.page
      .getByRole("list", { name: "Attached documents" })
      .getByRole("listitem")
      .filter({ hasText: fileName });
  }

  /** A listed document that waits in the tab to be uploaded after sign-in. */
  keptDocument(fileName: string): Locator {
    return this.attachedDocument(fileName).filter({ hasText: KEPT_STATUS });
  }

  representativeField(label: string): Locator {
    return this.page.getByRole("textbox", { name: fieldName(label) });
  }

  async enterRepresentative(details: RepresentativeDetails): Promise<void> {
    const F = RepresentativeField;
    await this.representativeField(F.firstName).fill(details.firstName);
    await this.representativeField(F.lastName).fill(details.lastName);
    await this.representativeField(F.phone).fill(details.phone);
  }

  async enterAgency(agency: string): Promise<void> {
    await this.representativeField(RepresentativeField.agency).fill(agency);
  }

  representativeInfo(): Locator {
    return this.page.getByText(REPRESENTATIVE_INFO, { exact: true });
  }

  powerOfAttorneyPrompt(): Locator {
    return this.page.getByText(POWER_OF_ATTORNEY_PROMPT, { exact: true });
  }

  async continue(): Promise<void> {
    await this.page.getByRole("button", { name: "Continue", exact: true }).click();
  }
}
