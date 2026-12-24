// A component shown or hidden by a list of conditions, in Form.io's own shape:
// `conditional.conditions`, each { component, operator, value }, joined by
// `conditional.conjunction`, "all" (AND) or "any" (OR). The API evaluates the
// same list (ConditionRules.cs); Shared/validation/condition-specs.json holds
// the two together. No Form.io, no React.

import type { FormType } from "@formio/react/lib/components/Form";
import { forEachComponent, isRecord } from "./specWalk";

/** The comparisons a condition can make: Form.io's names, worded for the designer. */
export const CONDITION_OPERATORS = [
  { id: "isEqual", label: "is equal to" },
  { id: "isNotEqual", label: "is not equal to" },
  { id: "lessThan", label: "is less than" },
  { id: "lessThanOrEqual", label: "is less than or equal to" },
  { id: "greaterThan", label: "is greater than" },
  { id: "greaterThanOrEqual", label: "is greater than or equal to" },
  { id: "isEmpty", label: "is empty" },
  { id: "isNotEmpty", label: "is not empty" },
] as const;

export type ConditionOperator = (typeof CONDITION_OPERATORS)[number]["id"];

export function isConditionOperator(value: unknown): value is ConditionOperator {
  return CONDITION_OPERATORS.some((operator) => operator.id === value);
}

/** Whether the comparison needs a value: all but the two that ask about emptiness. */
export function takesValue(operator: unknown): boolean {
  return operator !== "isEmpty" && operator !== "isNotEmpty";
}

/** Whether the comparison is between numbers. */
export function comparesNumbers(operator: ConditionOperator): boolean {
  return takesValue(operator) && operator !== "isEqual" && operator !== "isNotEqual";
}

/** An answer, or the value it is compared with, as text; "" for anything that has none. */
export function conditionText(value: unknown): string {
  if (typeof value === "string") return value;
  return typeof value === "number" || typeof value === "boolean" ? String(value) : "";
}

/** A plain decimal number, as a number or as text; undefined for anything else. */
export function conditionNumber(value: unknown): number | undefined {
  if (typeof value === "boolean") return undefined;
  const text = conditionText(value).trim();
  return /^-?\d+(\.\d+)?$/.test(text) ? Number(text) : undefined;
}

function isEqualTo(answer: unknown, value: unknown): boolean {
  if (Array.isArray(answer)) return answer.some((item) => isEqualTo(item, value));
  // A set of boxes answers { option: ticked }.
  if (isRecord(answer)) return answer[conditionText(value)] === true;
  if (typeof answer === "number") {
    const number = conditionNumber(value);
    if (number !== undefined) return answer === number;
  }
  return conditionText(answer) === conditionText(value);
}

function isEmptyAnswer(answer: unknown): boolean {
  if (Array.isArray(answer)) return answer.length === 0;
  if (isRecord(answer)) return !Object.values(answer).includes(true);
  return conditionText(answer).trim() === "";
}

/** Whether an answer meets one condition. */
export function meetsCondition(operator: ConditionOperator, answer: unknown, value: unknown): boolean {
  switch (operator) {
    case "isEqual":
      return isEqualTo(answer, value);
    case "isNotEqual":
      return !isEqualTo(answer, value);
    case "isEmpty":
      return isEmptyAnswer(answer);
    case "isNotEmpty":
      return !isEmptyAnswer(answer);
  }

  const left = conditionNumber(answer);
  const right = conditionNumber(value);
  if (left === undefined || right === undefined) return false;
  switch (operator) {
    case "lessThan":
      return left < right;
    case "lessThanOrEqual":
      return left <= right;
    case "greaterThan":
      return left > right;
    case "greaterThanOrEqual":
      return left >= right;
  }
}

/**
 * Puts these comparisons in place of Form.io's own of the same names. Form.io
 * 5.7 never matches an answer of 0 with "0", nor 18 with "18" in its "or equal
 * to" comparisons, and the settings dialog stores every value as text.
 */
export function installConditionOperators(registry: Record<string, unknown>): void {
  for (const { id } of CONDITION_OPERATORS) {
    registry[id] = class {
      getResult({ value, comparedValue }: { value?: unknown; comparedValue?: unknown }): boolean {
        return meetsCondition(id, value, comparedValue);
      }
    };
  }
}

function isBlank(value: unknown): boolean {
  return value === undefined || value === null || value === "";
}

/** The keys a component's conditional reads, each once: the single condition's, then the list's. */
export function conditionalTargets(component: { readonly conditional?: unknown }): string[] {
  const conditional = component.conditional;
  if (!isRecord(conditional)) return [];
  const list = Array.isArray(conditional.conditions) ? conditional.conditions : [];
  const targets = [
    conditional.when,
    ...list.map((condition: unknown) => (isRecord(condition) ? condition.component : undefined)),
  ];
  return [
    ...new Set(targets.filter((target): target is string => typeof target === "string" && target.length > 0)),
  ];
}

/**
 * A copy of `spec` with every single condition ({ when, eq }) written as a
 * list of one, which is the only shape the builder's settings dialog edits.
 * `tidyConditions` turns an unchanged one back.
 */
export function expandConditions<T>(spec: T): T {
  const clone = structuredClone(spec);
  forEachComponent(clone, (component) => {
    const conditional = component.conditional;
    if (!isRecord(conditional) || typeof conditional.when !== "string" || conditional.when === "") return;
    // Two shapes at once is a publish problem; leave it for the rule check to report.
    if (Array.isArray(conditional.conditions) && conditional.conditions.length > 0) return;
    const { when, eq, show, ...rest } = conditional;
    component.conditional = {
      ...rest,
      // Form.io reads a single condition's blank `show` as hide.
      show: String(show) === "true",
      conjunction: "all",
      conditions: [
        isBlank(eq)
          ? { component: when, operator: "isEmpty" }
          : { component: when, operator: "isEqual", value: eq },
      ],
    };
  });
  return clone;
}

/** Whether a list of one says no more than `{ when, eq }`, which compares numbers as text. */
function fitsSingleCondition(condition: unknown): condition is { component: string; value: unknown } {
  if (!isRecord(condition) || condition.operator !== "isEqual") return false;
  if (typeof condition.component !== "string" || condition.component === "") return false;
  const text = conditionText(condition.value);
  const number = conditionNumber(text);
  return text.trim() !== "" && (number === undefined || String(number) === text);
}

/**
 * A copy of `spec` with the conditions the settings dialog wrote tidied: rows
 * left blank go, `show` is true or false (true when not chosen), and a list of
 * one equality goes back to the single `{ when, eq }` shape, so a form that
 * was only opened in the builder is saved as it was.
 */
export function tidyConditions(spec: FormType): FormType {
  const clone = structuredClone(spec);
  forEachComponent(clone, (component) => {
    const conditional = component.conditional;
    if (!isRecord(conditional) || !Array.isArray(conditional.conditions)) return;
    tidyConditional(component, conditional, conditional.conditions);
  });
  return clone;
}

function tidyConditional(
  component: Record<string, unknown>,
  conditional: Record<string, unknown>,
  list: readonly unknown[],
): void {
  if (isBlank(conditional.when)) {
    delete conditional.when;
    delete conditional.eq;
  }

  const conditions = list.filter((row) => !isBlankRow(row)).map(tidyRow);
  if (conditions.length === 0) {
    delete conditional.conditions;
    delete conditional.conjunction;
    if (conditional.when === undefined) delete conditional.show;
    if (Object.values(conditional).every(isBlank)) delete component.conditional;
    return;
  }

  conditional.conditions = conditions;
  if (isBlank(conditional.conjunction)) conditional.conjunction = "all";
  if (isBlank(conditional.show)) conditional.show = true;
  else if (conditional.show === "true" || conditional.show === "false") {
    conditional.show = conditional.show === "true";
  }

  const [only] = conditions;
  if (conditions.length === 1 && conditional.when === undefined && fitsSingleCondition(only)) {
    delete conditional.conditions;
    delete conditional.conjunction;
    conditional.when = only.component;
    conditional.eq = only.value;
  }
}

/** A row the designer added and left: no question and no value, whatever the comparison. */
function isBlankRow(row: unknown): boolean {
  return isRecord(row) && isBlank(row.component) && isBlank(row.value);
}

function tidyRow(row: unknown): unknown {
  if (!isRecord(row) || takesValue(row.operator) || !isBlank(row.value)) return row;
  const { component, operator } = row;
  return { component, operator };
}

/** `spec` with its conditions in one shape, so two copies of a form can be compared. */
export function canonicalConditions(spec: FormType): FormType {
  return tidyConditions(expandConditions(spec));
}
