import type { FormSpecPayload } from "@myss/web-common/api";

// Where the supporting documents go in the Bus Pass V2 form (MYSS-390). The
// upload area is the app's, not the spec's, so a designer cannot publish a form
// that asks for files the API does not take. Its heading and introduction can be
// the spec's: a content component keyed DOCUMENTS_INTRO, shown for over65.

type FormSpec = FormSpecPayload["spec"];

interface SpecComponent {
  key?: string;
  components?: SpecComponent[];
}

/** The slot's key, which the API also reports document failures against. */
export const DOCUMENTS_SLOT = "supportingDocuments";

/** The content component that words the section in the form editor. */
export const DOCUMENTS_INTRO = "supportingDocumentsIntro";

const AFTER_QUESTION = "eligibilityCategory";

const SLOT = {
  type: "bcgovHostSlot",
  key: DOCUMENTS_SLOT,
  input: false,
  // The same applicants BusPassV2DocumentRules accepts documents from. The
  // question shows, and keeps its answer, only for a new application.
  conditional: { show: true, when: AFTER_QUESTION, eq: "over65" },
};

function insertAfter(components: SpecComponent[], target: string): boolean {
  const index = components.findIndex(({ key }) => key === target);
  if (index >= 0) {
    components.splice(index + 1, 0, structuredClone(SLOT));
    return true;
  }
  return components.some(
    (c) => c.components && insertAfter(c.components, target),
  );
}

function without(components: SpecComponent[], key: string): SpecComponent[] {
  return components
    .filter((c) => c.key !== key)
    .map((c) =>
      c.components ? { ...c, components: without(c.components, key) } : c,
    );
}

/** The form to render, and whether it words the documents section itself. */
export interface BusPassV2Spec {
  spec: FormSpec;
  hasDocumentsIntro: boolean;
}

/**
 * A copy of the spec with the slot after the designer's intro, or right after
 * the eligibility question when the spec has none. While documents are not
 * taken there is no slot, and the intro goes too: it would introduce nothing.
 */
export function prepareSpec(
  spec: FormSpec,
  takesDocuments: boolean,
): BusPassV2Spec {
  const copy = structuredClone(spec) as { components?: SpecComponent[] };
  const components = copy.components ?? [];
  let hasDocumentsIntro = false;
  if (takesDocuments) {
    hasDocumentsIntro = insertAfter(components, DOCUMENTS_INTRO);
    if (!hasDocumentsIntro) insertAfter(components, AFTER_QUESTION);
  } else {
    copy.components = without(components, DOCUMENTS_INTRO);
  }
  return { spec: copy as FormSpec, hasDocumentsIntro };
}
