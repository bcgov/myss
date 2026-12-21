export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * A field's accessible name is its label, suffixed with "(required)" on
 * required fields: after a space on choices and dates, without one on text
 * fields. Match the whole name either way, so "Married" can never also match
 * "Marriage-Like Relationship" or a longer label.
 */
export function fieldName(label: string): RegExp {
  return new RegExp(`^${escapeRegExp(label)}( ?\\(required\\))?$`);
}

/** The accessible name of a required field, as `fieldName` describes it. */
export function requiredFieldName(label: string): RegExp {
  return new RegExp(`^${escapeRegExp(label)} ?\\(required\\)$`);
}
