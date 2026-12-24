/// <reference types="node" />
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import utils from "@formio/js/utils";
import type { FormType } from "@formio/react/lib/components/Form";
import { describe, expect, it } from "vitest";

import {
  CONDITION_OPERATORS,
  canonicalConditions,
  expandConditions,
  installConditionOperators,
  tidyConditions,
} from "./conditions";
import { findInvalidConditions, findUnknownConditionalTargets } from "./specRules";

// The cases are shared with the API's ConditionRules and Strapi's publish rule.
const shared = JSON.parse(
  readFileSync(fileURLToPath(new URL("../../../Shared/validation/condition-specs.json", import.meta.url)), "utf8"),
) as {
  operators: string[];
  visibilityCases: { name: string; conditional: object; answers: object; visible: boolean }[];
  publishCases: { name: string; spec: unknown; problems: string[] }[];
};

const formio = utils as unknown as {
  ConditionOperators: Record<string, unknown>;
  checkCondition(component: object, row: object, data: object, form: object, instance: object): boolean;
};
installConditionOperators(formio.ConditionOperators);

function form(...components: unknown[]): FormType {
  return { display: "form", components } as unknown as FormType;
}

function conditionalOf(spec: FormType): unknown {
  return (spec.components[0] as { conditional?: unknown }).conditional;
}

const both = {
  show: true,
  conjunction: "all",
  conditions: [
    { component: "a", operator: "isEqual", value: "yes" },
    { component: "b", operator: "isEqual", value: "no" },
  ],
};

describe("a list of conditions in Form.io", () => {
  it("offers the shared comparisons", () => {
    expect(CONDITION_OPERATORS.map((operator) => operator.id)).toEqual(shared.operators);
  });

  it.each(shared.visibilityCases)("$name", ({ conditional, answers, visible }) => {
    const component = { type: "textfield", key: "target", conditional };
    expect(formio.checkCondition(component, answers, answers, {}, {})).toBe(visible);
  });
});

describe("findInvalidConditions", () => {
  it.each(shared.publishCases)("$name", ({ spec, problems }) => {
    const found = findInvalidConditions(spec);
    expect(found.map((problem) => problem.message)).toEqual(problems);
    expect(found.every((problem) => problem.key === "x")).toBe(true);
    expect(findUnknownConditionalTargets(spec)).toEqual([]);
  });

  it("leaves an unknown question to the unknown-target rule", () => {
    const spec = form({ type: "textfield", key: "b", conditional: both });
    expect(findInvalidConditions(spec)).toEqual([]);
    expect(findUnknownConditionalTargets(spec)).toEqual(["a"]);
  });
});

describe("expandConditions and tidyConditions", () => {
  it.each([
    ["shown on a match", { show: true, when: "a", eq: "yes" }],
    ["hidden on a match", { show: false, when: "a", eq: "yes" }],
    ["compared with a boolean", { show: true, when: "a", eq: true }],
  ])("gives back a single condition as it was: %s", (_name, conditional) => {
    const spec = form({ type: "textfield", key: "x", conditional });
    const expanded = expandConditions(spec);

    expect(conditionalOf(expanded)).toEqual({
      show: conditional.show,
      conjunction: "all",
      conditions: [{ component: "a", operator: "isEqual", value: conditional.eq }],
    });
    expect(tidyConditions(expanded)).toEqual(spec);
  });

  it("reads a single condition's blank show as hide, as Form.io does", () => {
    const expanded = expandConditions(form({ key: "x", conditional: { when: "a", eq: "yes" } }));
    expect(conditionalOf(expanded)).toMatchObject({ show: false });
  });

  it("turns a single condition on no answer into is empty", () => {
    const expanded = expandConditions(form({ key: "x", conditional: { show: true, when: "a", eq: "" } }));
    expect(conditionalOf(expanded)).toMatchObject({ conditions: [{ component: "a", operator: "isEmpty" }] });
  });

  it("keeps a list of several, and a list of one that a single condition cannot say", () => {
    const several = form({ key: "x", conditional: both });
    const comparison = form({
      key: "x",
      conditional: { show: true, conjunction: "all", conditions: [{ component: "n", operator: "greaterThan", value: "3" }] },
    });
    const decimal = form({
      key: "x",
      conditional: { show: true, conjunction: "all", conditions: [{ component: "n", operator: "isEqual", value: "5.0" }] },
    });

    expect(tidyConditions(several)).toEqual(several);
    expect(tidyConditions(comparison)).toEqual(comparison);
    expect(tidyConditions(decimal)).toEqual(decimal);
  });

  it("drops the dialog's blank rows and settings, and shows when no choice was made", () => {
    const blank = { component: "", operator: "isEqual", value: "" };
    const written = form(
      { key: "x", conditional: { show: "", when: null, eq: "", conjunction: "", conditions: [...both.conditions, blank] } },
      { key: "y", conditional: { show: "", when: null, eq: "", conjunction: "", conditions: [blank] } },
    );

    expect(tidyConditions(written).components).toEqual([{ key: "x", conditional: both }, { key: "y" }]);
  });

  it("keeps a half-filled row for the rule check to name", () => {
    const written = tidyConditions(
      form({ key: "x", conditional: { conditions: [{ component: "", operator: "isEqual", value: "yes" }] } }),
    );
    expect(findInvalidConditions(written)).toEqual([{ key: "x", message: 'Condition 1 of "x" needs a question.' }]);
  });

  it("leaves a JSON logic conditional alone", () => {
    const spec = form({ key: "x", conditional: { json: { var: "data.a" } } });
    expect(tidyConditions(expandConditions(spec))).toEqual(spec);
  });

  it("gives a list of one and the single condition the same canonical form", () => {
    const list = form({ key: "x", conditional: { conditions: [{ component: "a", operator: "isEqual", value: "yes" }] } });
    const single = form({ key: "x", conditional: { show: true, when: "a", eq: "yes" } });
    expect(canonicalConditions(list)).toEqual(canonicalConditions(single));
  });
});
