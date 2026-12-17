// The "Supporting documents" section of a citizen's application: the form's
// document upload questions gathered under one heading, with the host app's
// general uploader last. `withDocumentSection` puts it into a copy of the form
// as it is shown; the published form, the editor and the API never see it.

import type { FormType } from "@formio/react/lib/components/Form";

import { stockComponent, type FormioFieldInstance } from "./bcgovField";
import styles from "./bcgovFields.module.css";
import {
  DOCUMENT_UPLOADS_OPTION,
  type DocumentUploads,
} from "./documentUploads";
import { escapeHtml } from "./html";
import { DOCUMENT_UPLOAD_TYPE } from "./specRules";

export const DOCUMENT_SECTION_TYPE = "bcgovDocumentSection";

interface Node {
  type?: string;
  key?: string;
  action?: string;
  hidden?: boolean;
  collapsible?: boolean;
  customConditional?: string;
  conditional?: { when?: string | null; conditions?: unknown[] } | null;
  components?: Node[];
}

/** Layout components whose children are ordinary parts of the form. */
const LAYOUT_TYPES = [
  "panel",
  "fieldset",
  "well",
  "bcgovCallout",
  "bcgovInlineAlert",
];

/** Whether a component's children always show, so the uploader may go there. */
function alwaysOpen(node: Node): boolean {
  return (
    LAYOUT_TYPES.includes(node.type ?? "") &&
    Array.isArray(node.components) &&
    !node.hidden &&
    !node.collapsible &&
    !node.customConditional &&
    !node.conditional?.when &&
    !node.conditional?.conditions?.length
  );
}

const isQuestion = (node: Node) => node.type === DOCUMENT_UPLOAD_TYPE;
const isSubmit = (node: Node) =>
  node.type === "button" && (node.action ?? "submit") === "submit";

/** Every list of components the section could go in, in document order. */
function openLists(list: Node[]): Node[][] {
  return [
    list,
    ...list.filter(alwaysOpen).flatMap((node) => openLists(node.components!)),
  ];
}

/**
 * The form with its document section, above the submit button where they are
 * in the same place. It goes where the form's last document questions are,
 * and takes every one beside them; a question elsewhere, such as inside a
 * group with a condition, stays there. Without such questions the general
 * uploader stands alone. Null when no part of the form is sure to show.
 */
export function withDocumentSection(
  spec: FormType,
): { spec: FormType; hasQuestions: boolean } | null {
  const copy = structuredClone(spec) as unknown as {
    display?: string;
    components: Node[];
  };
  // A wizard shows its pages' contents, not what is beside the pages.
  const lists =
    copy.display === "wizard"
      ? copy.components
          .filter(alwaysOpen)
          .flatMap((page) => openLists(page.components!))
      : openLists(copy.components);
  const home =
    lists.filter((list) => list.some(isQuestion)).at(-1) ??
    lists.find((list) => list.some(isSubmit)) ??
    (copy.display === "wizard" ? lists.at(-1) : lists[0]);
  if (!home) return null;

  const questions = home.filter(isQuestion);
  const submit = home.findIndex(isSubmit);
  const last = home.map(isQuestion).lastIndexOf(true);
  // Put in after `before`'s place, counted without the questions taken out.
  const before = submit >= 0 ? submit : last >= 0 ? last : home.length;
  const rest = home.filter((node) => !isQuestion(node));
  const at = home.slice(0, before).filter((node) => !isQuestion(node)).length;
  rest.splice(at, 0, {
    type: DOCUMENT_SECTION_TYPE,
    key: "myssDocumentSection",
    components: questions,
  });
  home.splice(0, home.length, ...rest);

  return {
    spec: copy as unknown as FormType,
    hasQuestions: questions.length > 0,
  };
}

/** Form.io's fieldset class, with the container members this one uses. */
const FieldsetComponent = stockComponent("fieldset") as unknown as new (
  ...args: unknown[]
) => FormioFieldInstance & {
  nestedKey: string;
  renderComponents(): string;
};

/** The id of the section's hint, which describes the questions inside it. */
export function documentSectionHintId(sectionId: string): string {
  return `${sectionId}-documents-hint`;
}

/**
 * Draws the heading, the questions and an empty element for the general
 * uploader, which it hands to the host app (`generalSlot`) to draw into.
 */
export class BcgovDocumentSectionComponent extends FieldsetComponent {
  static schema(...extend: unknown[]): Record<string, unknown> {
    return (
      FieldsetComponent as unknown as {
        schema(...extend: unknown[]): Record<string, unknown>;
      }
    ).schema(
      {
        type: DOCUMENT_SECTION_TYPE,
        key: "myssDocumentSection",
        label: "Supporting documents",
        legend: "",
        components: [],
        input: false,
        persistent: false,
        clearOnHide: false,
      },
      ...extend,
    );
  }

  private get uploads(): DocumentUploads | undefined {
    return this.options[DOCUMENT_UPLOADS_OPTION] as DocumentUploads | undefined;
  }

  override render(): string {
    const slot = `<div ref="generalSlot"></div>`;
    const questions = this.component.components as unknown[] | undefined;
    const nested = `<div ref="${this.nestedKey}">${this.renderComponents()}</div>`;
    if (!questions?.length) return super.render(nested + slot);

    const headingId = `${this.id}-documents-heading`;
    const hint =
      this.options.readOnly === true
        ? "The documents sent with this application."
        : `${this.uploads?.hint ?? ""} They are sent with your application when you submit it.`;
    return super.render(
      `<section class="${styles.documentSection}" aria-labelledby="${headingId}">` +
        `<h2 id="${headingId}">Supporting documents</h2>` +
        `<p id="${documentSectionHintId(this.id)}" class="${styles.dateDescription}">${escapeHtml(hint.trim())}</p>` +
        `<div class="${styles.documentRows}">${nested}${slot}</div>` +
        `</section>`,
    );
  }

  override attach(element: HTMLElement): Promise<void> {
    this.loadRefs(element, { generalSlot: "single" });
    const slot = this.refs.generalSlot;
    if (slot instanceof HTMLElement) this.uploads?.generalSlot?.(slot);
    return super.attach(element);
  }

  override detach(): void {
    this.uploads?.generalSlot?.(null);
    super.detach();
  }
}
