// selectboxes: a question the citizen answers by ticking any of its options
// (MYSS-400), drawn with the design system CheckboxGroup. The stock Form.io
// class keeps the value handling: the answer is one boolean per option, keyed
// by the option's value (`{ food: true, shelter: false }`), which is what
// Form.io's own required rule, its conditionals (`eq` names an option) and the
// API's FormSpecValidator all read.
//
// One option may be exclusive, "None of the above": `properties.myssExclusive`
// names its value. Ticking it clears the others, and ticking another option
// clears it, so the two never stand together; the API refuses an answer where
// they do (SelectBoxes.IsWellFormed).

import type { ReactNode } from "react";
import { Checkbox, CheckboxGroup } from "@bcgov/design-system-react-components";

import {
  isRequired,
  stockComponent,
  textOf,
  withBcgovField,
} from "./bcgovField";

/** The Form.io component type. */
export const SELECT_BOXES_TYPE = "selectboxes";

/** The `properties` entry naming the exclusive option's value. */
export const EXCLUSIVE_PROPERTY = "myssExclusive";

/** One `{ label, value }` entry of the component's `values` array. */
interface SelectBoxOption {
  label?: unknown;
  value?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The options ticked after a change, with the exclusive option kept apart:
 * newly ticking it leaves it alone, and newly ticking any other option drops
 * it. Unticking changes nothing else. Pure, so the rule is tested without a
 * form.
 */
export function nextTicked(
  previous: readonly string[],
  next: readonly string[],
  exclusive?: string,
): string[] {
  if (!exclusive || !next.includes(exclusive)) return [...next];
  const added = next.filter((value) => !previous.includes(value));
  if (added.includes(exclusive)) return [exclusive];
  if (added.length > 0) return next.filter((value) => value !== exclusive);
  return [...next];
}

/** The exclusive option's value, when it names one of the question's options. */
export function exclusiveOption(
  component: Record<string, unknown>,
): string | undefined {
  const properties = isRecord(component.properties) ? component.properties : {};
  const exclusive = textOf(properties[EXCLUSIVE_PROPERTY]);
  if (exclusive === "") return undefined;
  const values = Array.isArray(component.values) ? component.values : [];
  return values.some(
    (option) => isRecord(option) && textOf(option.value) === exclusive,
  )
    ? exclusive
    : undefined;
}

// Read once, when the module loads: once this class is registered under the
// same name, the registry hands back this class, not Form.io's.
const StockSelectBoxes = stockComponent(SELECT_BOXES_TYPE);

export class BcgovSelectBoxesComponent extends withBcgovField(
  StockSelectBoxes,
) {
  static get builderInfo() {
    const stock = (
      StockSelectBoxes as unknown as { builderInfo: Record<string, unknown> }
    ).builderInfo;
    return { ...stock, title: "Checkbox group" };
  }

  private bcgovOptions(): { value: string; label: string }[] {
    const values = Array.isArray(this.component.values)
      ? (this.component.values as SelectBoxOption[])
      : [];
    return (
      values
        .filter(isRecord)
        .map((option) => ({
          value: textOf(option.value),
          label: textOf(option.label),
        }))
        // Form.io leaves an option without a value out of the answer.
        .filter((option) => option.value !== "")
    );
  }

  /** The ticked options' values, in the form's order. */
  private bcgovTicked(): string[] {
    const answer = isRecord(this.dataValue) ? this.dataValue : {};
    return this.bcgovOptions()
      .map((option) => option.value)
      .filter((value) => answer[value] === true);
  }

  protected renderReact(): ReactNode {
    const props = this.bcgovFieldProps();
    const options = this.bcgovOptions();
    const ticked = this.bcgovTicked();
    const exclusive = exclusiveOption(this.component);
    const required = isRequired(this.component);
    const labelId = `${this.id}-label`;

    // The label is drawn here rather than through CheckboxGroup's `label`, as
    // for the radio: the design system appends "(required)" to that label as
    // bare text, which a page that marks required fields another way cannot
    // hide. Same class, so it looks the same.
    const { label, ...groupProps } = props;

    return (
      <div className="myss-radio-field">
        {label && (
          <span id={labelId} className="bcds-react-aria-CheckboxGroup--label">
            {label}
            {required && <span data-myss-required=""> (required)</span>}
          </span>
        )}
        <CheckboxGroup
          {...groupProps}
          aria-labelledby={label ? labelId : undefined}
          orientation="vertical"
          value={ticked}
          onChange={(next: string[]) => {
            const kept = nextTicked(ticked, next, exclusive);
            // Every option keeps its key, as Form.io's own empty value does.
            this.bcgovCommit(
              Object.fromEntries(
                options.map((option) => [
                  option.value,
                  kept.includes(option.value),
                ]),
              ),
            );
          }}
        >
          {options.map((option) => (
            <Checkbox key={option.value} value={option.value}>
              {option.label}
            </Checkbox>
          ))}
        </CheckboxGroup>
      </div>
    );
  }
}
