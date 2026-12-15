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

  async answerHelper(answer: HelperAnswerName): Promise<void> {
    const question = this.helperQuestion();
    await question.getByText(HelperAnswer[answer], { exact: true }).click();
    await expect(
      question.getByRole("radio", { name: HelperAnswer[answer], exact: true }),
    ).toBeChecked();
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

  async continue(): Promise<void> {
    await this.page.getByRole("button", { name: "Continue", exact: true }).click();
  }

  /** The summary shown above the questions when Continue is refused. */
  errorSummary(): Locator {
    return this.page.getByRole("heading", { name: "There is a problem" });
  }
}
