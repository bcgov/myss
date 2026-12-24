// Configuration for the Form.io builder: which component types a designer may
// add, and what the component settings dialog exposes.

import { ADDRESS_BLOCK_SCHEMA } from "./addressBlock";
import { CONDITION_OPERATORS, expandConditions, takesValue } from "./conditions";
import {
  CHANNEL_RULES_PROPERTY,
  CHANNEL_RULES_SCOPE,
  REQUEST_CHANNELS,
  type RequestChannel,
} from "./requestChannels";
import { repeatCountKeys } from "./specEdit";
import { forEachComponent } from "./specWalk";

/** Question types that pick from a fixed set of answers. */
const CHOICE_TYPES = ["radio", "select", "checkbox"] as const;

/** A question answered by ticking any of its options. */
const SELECT_BOXES_TYPE = "selectboxes";

/** Question types that take a typed answer. `currency` is offered as "Amount". */
const TEXT_TYPES = [
  "textfield",
  "textarea",
  "number",
  "currency",
  "email",
] as const;

/** Question types that take a date. */
const DATE_TYPES = ["datetime"] as const;

/** Question types answered with uploaded files. */
const DOCUMENT_TYPES = ["bcgovDocumentUpload"] as const;

/** A street address line that looks the address up and fills the fields it names. */
const ADDRESS_TYPE = "bcgovAddressAutocomplete";

/**
 * Question types a designer may add. Each is registered with Form.io, drawn
 * with the design system component for it, and type-checked by the API's spec
 * validator, so an answer it collects is still validated server-side on
 * submit. `bcgovRadio` is no longer offered: `radio` renders the same way,
 * and the older name stays registered only for the forms published with it.
 */
export const QUESTION_TYPES = [
  ...CHOICE_TYPES,
  SELECT_BOXES_TYPE,
  ...TEXT_TYPES,
  ...DATE_TYPES,
  ...DOCUMENT_TYPES,
] as const;

/**
 * Display, action and grouping types, which carry no answer. `button` is here
 * because every seeded spec ends with a submit button that a designer can
 * delete; without a palette entry there would be no way to put one back.
 */
const CONTENT_TYPES = [
  "bcgovAccordion",
  "bcgovCallout",
  "bcgovInlineAlert",
  "content",
  "panel",
  "button",
] as const;

/**
 * A group of questions asked once per unit of a number question's answer. It
 * collects an answer, a list of rows, so it is not a content type, but it is
 * offered beside them, with the other types that hold questions.
 */
const REPEAT_SECTION_TYPE = "bcgovRepeatSection";

/** Every type the palette offers. The builder sorts the sidebar itself. */
export const ALLOWED_COMPONENT_TYPES: readonly string[] = [
  ...QUESTION_TYPES,
  ...CONTENT_TYPES,
  REPEAT_SECTION_TYPE,
];

/** Types a palette section adds that are not offered on their own. */
export const SECTION_COMPONENT_TYPES: readonly string[] = [
  "fieldset",
  ADDRESS_TYPE,
];

/** Palette entries that add a ready-made section of questions. */
export const PALETTE_SECTIONS = {
  addressSection: {
    title: "Address lookup",
    key: "addressSection",
    icon: "home",
    weight: 100,
    // The settings dialog edits conditions as a list only.
    schema: expandConditions(ADDRESS_BLOCK_SCHEMA),
  },
} as const;

/**
 * The rules a designer can pick for a field. Each name is a rule the browser
 * (validationRules.ts) and the API (FormSpecValidator) both implement; the
 * value is stored as `properties.myssValidator`, which is where the API has
 * always read it.
 */
export const VALIDATION_RULE_OPTIONS = [
  { label: "None", value: "" },
  { label: "Email address", value: "email" },
  { label: "Phone number", value: "phone" },
  { label: "Postal code", value: "postalCode" },
  { label: "Social Insurance Number", value: "sin" },
  { label: "Date", value: "date" },
  { label: "Day of a day / month / year group", value: "dateParts" },
] as const;

// `true` takes the title, icon and default schema from the component's own
// builderInfo. An unregistered type is dropped from the palette without warning.
function palette(types: readonly string[]): Record<string, true> {
  return Object.fromEntries(types.map((type) => [type, true]));
}

// Disabled rather than removed: the builder derives a new component's key from
// its label by writing into this field, so taking it out leaves new fields
// named textField1. Renaming a key orphans saved answers and any conditional
// pointing at it, so it stays read-only.
const lockedKey = { key: "api", components: [{ key: "key", disabled: true }] };

// "Multiple values" turns the answer into an array, which the API's validator
// rejects for every type offered here. Only the question types carry a Data
// tab; adding this to the others would create an empty one.
const lockedMultiple = {
  key: "data",
  components: [{ key: "multiple", ignore: true }],
};

/**
 * The JavaScript and JSON logic validators, off for every question. Those
 * take code the API cannot run, so a form that relied on them would be
 * validated in the browser alone; the named rules below run on both sides.
 */
const scriptValidatorsOff = [
  { key: "custom-validation-js", ignore: true },
  { key: "json-validation-json", ignore: true },
  { key: "unique", ignore: true },
];

/** The Validation tab for a choice or a checkbox: no script validators. */
const choiceValidationSettings = {
  key: "validation",
  components: scriptValidatorsOff,
};

/**
 * The Validation tab for a typed answer: the standard rule to apply. The
 * rule's wording comes from the error message catalogue, and the dialog's own
 * "Custom Error Message" and "Custom Errors" fields still override it per
 * field. A choice has no use for these rules, so its tab does not offer them.
 */
const textValidationSettings = {
  key: "validation",
  components: [
    {
      type: "select",
      key: "properties.myssValidator",
      label: "Validation rule",
      input: true,
      weight: 5,
      dataSrc: "values",
      data: { values: [...VALIDATION_RULE_OPTIONS] },
      tooltip:
        "A standard check the browser and the server both apply to the answer.",
    },
    {
      type: "textfield",
      key: "properties.myssDateParts.month",
      label: "Key of the month field",
      input: true,
      weight: 6,
      conditional: {
        json: {
          "===": [{ var: "data.properties.myssValidator" }, "dateParts"],
        },
      },
    },
    {
      type: "textfield",
      key: "properties.myssDateParts.year",
      label: "Key of the year field",
      input: true,
      weight: 7,
      conditional: {
        json: {
          "===": [{ var: "data.properties.myssValidator" }, "dateParts"],
        },
      },
    },
    ...scriptValidatorsOff,
  ],
};

// The accordion draws accordionLabel and accordionBody rather than Form.io's
// own label, so the dialog offers those two and drops the label.
const accordionSettings = [
  lockedKey,
  {
    key: "display",
    components: [
      { key: "label", ignore: true },
      {
        type: "textfield",
        key: "accordionLabel",
        label: "Accordion heading",
        input: true,
        weight: 1,
      },
      {
        type: "textarea",
        key: "accordionBody",
        label: "Accordion body",
        description:
          "Basic HTML. Scripts and event handlers are removed when the form renders.",
        input: true,
        rows: 6,
        weight: 2,
      },
    ],
  },
];

// The callout draws calloutTitle as a real heading inside the box rather than
// Form.io's fieldset legend, so the dialog offers the title, its heading level
// and the colour scheme, and drops the legend. Its contents are added by
// dragging components into it.
const calloutSettings = [
  lockedKey,
  {
    key: "display",
    components: [
      { key: "legend", ignore: true },
      {
        type: "textfield",
        key: "calloutTitle",
        label: "Callout heading",
        description: "Optional. Leave blank for a callout without a heading.",
        input: true,
        weight: 1,
      },
      {
        type: "select",
        key: "headingLevel",
        label: "Heading level",
        input: true,
        weight: 2,
        dataSrc: "values",
        data: {
          values: [2, 3, 4, 5, 6].map((level) => ({
            label: `Heading ${level}`,
            value: level,
          })),
        },
      },
      {
        type: "select",
        key: "variant",
        label: "Colour",
        input: true,
        weight: 3,
        dataSrc: "values",
        data: {
          values: [
            { label: "Light blue", value: "lightBlue" },
            { label: "Light grey", value: "lightGrey" },
            { label: "Light gold", value: "lightGold" },
            { label: "Blue", value: "Blue" },
            { label: "Grey", value: "Grey" },
            { label: "Black", value: "Black" },
          ],
        },
      },
    ],
  },
];

// The inline alert draws alertTitle in bold beside its icon rather than
// Form.io's fieldset legend, so the dialog offers the title and the kind of
// alert, and drops the legend. Its contents are added by dragging components
// into it.
const inlineAlertSettings = [
  lockedKey,
  {
    key: "display",
    components: [
      { key: "legend", ignore: true },
      {
        type: "textfield",
        key: "alertTitle",
        label: "Alert title",
        description: "Optional. Shown in bold beside the icon.",
        input: true,
        weight: 1,
      },
      {
        type: "select",
        key: "variant",
        label: "Kind",
        input: true,
        weight: 2,
        dataSrc: "values",
        data: {
          values: [
            { label: "Information", value: "info" },
            { label: "Success", value: "success" },
            { label: "Warning", value: "warning" },
            { label: "Danger", value: "danger" },
          ],
        },
      },
    ],
  },
];

/**
 * The number questions a repeat section can count by: every one in the form
 * except those inside a repeat section, which the publish rules refuse.
 */
export function countQuestionOptions(
  spec: unknown,
): { label: string; value: string }[] {
  const options: { label: string; value: string }[] = [];
  forEachComponent(spec, (component) => {
    if (component.type === REPEAT_SECTION_TYPE) return false;
    if (component.type === "number" && typeof component.key === "string") {
      const label = typeof component.label === "string" ? component.label : "";
      options.push({
        label: `${label || component.key} (${component.key})`,
        value: component.key,
      });
    }
  });
  return options;
}

// The data grid's row controls, which a repeat section replaces with its count.
const DATA_GRID_ROW_SETTINGS = [
  "disableAddingRemovingRows",
  "conditionalAddButton",
  "reorder",
  "addAnother",
  "addAnotherPosition",
  "layoutFixed",
  "enableRowGroups",
  "rowGroups",
  "groupToggle",
  "initEmpty",
];

// A repeat section draws its rows from the count question's answer, so the
// dialog asks for that question, the most rows and each row's heading, and
// drops the data grid's own row controls, default rows and row limits. It has
// no Hidden setting: the section shows and hides with its count question. Its
// questions are added by dragging them into it.
const repeatSectionSettings = [
  lockedKey,
  {
    key: "display",
    components: [
      ...DATA_GRID_ROW_SETTINGS.map((key) => ({ key, ignore: true })),
      { key: "hidden", ignore: true },
      {
        type: "textfield",
        key: "properties.myssRowLabel",
        label: "Heading for each entry",
        description:
          'Shown above each entry\'s questions, for example "Child Info". Leave blank to use the label.',
        input: true,
        weight: 1,
      },
      {
        type: "select",
        key: "properties.myssRepeatCount",
        label: "Count question",
        description:
          "The number question whose answer sets how many entries are shown. The entries show only while it does, and the citizen must answer it with a whole number from 1 to the most entries.",
        input: true,
        weight: 2,
        dataSrc: "custom",
        valueProperty: "value",
        data: {
          custom(context: { instance?: { options?: { editForm?: unknown } } }) {
            return countQuestionOptions(context.instance?.options?.editForm);
          },
        },
      },
      {
        type: "number",
        key: "properties.myssRepeatMax",
        label: "Most entries",
        description: "From 1 to 50. The count question allows no more.",
        input: true,
        weight: 3,
        validate: { required: true, min: 1, max: 50, integer: true },
      },
    ],
  },
  { key: "data", components: [{ key: "defaultValue", ignore: true }] },
  {
    key: "validation",
    components: [
      { key: "validate.required", ignore: true },
      { key: "validate.minLength", ignore: true },
      { key: "validate.maxLength", ignore: true },
      ...scriptValidatorsOff,
    ],
  },
];

/**
 * The choices for a checkbox group's exclusive option: "None", then each of
 * the group's own options, read from the settings being edited. An option
 * without a value cannot be named.
 */
export function exclusiveOptionChoices(
  edited: unknown,
): { label: string; value: string }[] {
  const values =
    typeof edited === "object" &&
    edited !== null &&
    Array.isArray((edited as { values?: unknown }).values)
      ? (edited as { values: unknown[] }).values
      : [];
  const choices = [{ label: "None", value: "" }];
  for (const option of values) {
    if (typeof option !== "object" || option === null) continue;
    const { label, value } = option as { label?: unknown; value?: unknown };
    const text =
      typeof value === "string" || typeof value === "number"
        ? String(value)
        : "";
    if (text === "") continue;
    choices.push({
      label: typeof label === "string" && label !== "" ? label : text,
      value: text,
    });
  }
  return choices;
}

// A checkbox group's Data tab: no "Multiple values" (the answer is already
// one boolean per option), and the option, if any, that is ticked alone, such
// as "None of the above". Stored as `properties.myssExclusive`, which the
// browser (selectBoxes.tsx) and the API (SelectBoxes.cs) both read.
const selectBoxesDataSettings = {
  key: "data",
  components: [
    { key: "multiple", ignore: true },
    {
      type: "select",
      key: "properties.myssExclusive",
      label: "Option that is ticked alone",
      description:
        'Optional. Ticking this option, such as "None of the above", clears the others, and ticking another clears it.',
      input: true,
      weight: 15,
      dataSrc: "custom",
      valueProperty: "value",
      refreshOn: "values",
      clearOnRefresh: false,
      data: {
        custom(context: { data?: unknown }) {
          return exclusiveOptionChoices(context.data);
        },
      },
    },
  ],
};

// Form.io's least and most ticked counts are checked in the browser alone, so
// they are not offered.
const selectBoxesValidationSettings = {
  key: "validation",
  components: [
    { key: "validate.minSelectedCount", ignore: true },
    { key: "validate.maxSelectedCount", ignore: true },
    { key: "minSelectedCountMessage", ignore: true },
    { key: "maxSelectedCountMessage", ignore: true },
    ...scriptValidatorsOff,
  ],
};

// A checkbox can sit under a question of its own ("Acknowledgement"), drawn
// above it as a label; its Label stays the text beside the box.
const checkboxQuestionSettings = {
  key: "display",
  components: [
    {
      type: "textfield",
      key: "properties.myssGroupLabel",
      label: "Question above the checkbox",
      description:
        'Optional. Shown as a label above the checkbox, with "(required)" when the checkbox is required.',
      input: true,
      weight: 1,
    },
  ],
};

/** Whether a repeat section in `spec` counts with the question keyed `key`. */
export function isRepeatCountQuestion(spec: unknown, key: unknown): boolean {
  return typeof key === "string" && repeatCountKeys(spec).has(key);
}

const ADDRESS_TARGET_TYPES = new Set(["textfield", "textarea", "select"]);

/**
 * The questions an address lookup can fill: text and select questions outside
 * every repeat section, whose rows it cannot reach, other than `ownKey`.
 */
export function addressTargetOptions(
  spec: unknown,
  ownKey?: unknown,
): { label: string; value: string }[] {
  const options: { label: string; value: string }[] = [];
  forEachComponent(spec, (component) => {
    if (component.type === REPEAT_SECTION_TYPE) return false;
    if (
      typeof component.type === "string" &&
      ADDRESS_TARGET_TYPES.has(component.type) &&
      typeof component.key === "string" &&
      component.key !== ownKey
    ) {
      const label = typeof component.label === "string" ? component.label : "";
      options.push({
        label: `${label || component.key} (${component.key})`,
        value: component.key,
      });
    }
  });
  return options;
}

function addressTargetChoice(
  part: "line2" | "city" | "province" | "postalCode",
  label: string,
  weight: number,
  required: boolean,
) {
  return {
    type: "select",
    key: `addressFields.${part}`,
    label,
    input: true,
    weight,
    dataSrc: "custom",
    valueProperty: "value",
    ...(required ? { validate: { required: true } } : {}),
    data: {
      custom(context: EditFormContext) {
        const options = context.instance?.options;
        return addressTargetOptions(
          options?.editForm,
          options?.editComponent?.key,
        );
      },
    },
  };
}

// The question's own answer is line 1; a chosen address fills the questions
// picked here, and the citizen can still type every part by hand.
const addressFieldsSettings = {
  key: "addressFields",
  label: "Address fields",
  weight: 15,
  components: [
    {
      type: "htmlelement",
      tag: "p",
      key: "addressFieldsHelp",
      input: false,
      content:
        "As the citizen types, this question suggests Canada Post addresses. Choosing one puts the street number and name, with any unit number, in this question and fills the questions picked below. Add those questions to the form first.",
    },
    addressTargetChoice("city", "City question", 1, true),
    addressTargetChoice("province", "Province question", 2, true),
    addressTargetChoice("postalCode", "Postal code question", 3, true),
    {
      ...addressTargetChoice("line2", "Street address line 2 question", 4, false),
      description:
        "Optional. Left blank, any second address line is added to this question's answer.",
    },
  ],
};

// A choice left empty, or cleared, reads "As authored" and writes an empty
// value, which the editor drops before it keeps the spec
// (dropUnsetChannelRules), so a component left alone has no rule.
const VISIBILITY_CHOICES = [{ label: "Hidden", value: "false" }];

const REQUIRED_CHOICES = [
  { label: "Required", value: "true" },
  { label: "Optional", value: "false" },
];

/** What a function in the settings dialog is handed by Form.io. */
interface EditFormContext {
  instance?: {
    options?: { editForm?: unknown; editComponent?: { key?: unknown } };
  };
}

function channelChoice(
  channel: RequestChannel,
  setting: "show" | "required",
  label: string,
  description: string,
  values: readonly { label: string; value: string }[],
) {
  return {
    type: "select",
    key: `properties.${CHANNEL_RULES_PROPERTY}.${channel}.${setting}`,
    label,
    description,
    input: true,
    dataSrc: "values",
    dataType: "boolean",
    placeholder: "As authored",
    data: { values: [...values] },
  };
}

// A repeat section's count question is always required, so the choice would
// do nothing there.
function notACountQuestion(context: EditFormContext): boolean {
  const options = context.instance?.options;
  return !isRepeatCountQuestion(options?.editForm, options?.editComponent?.key);
}

/**
 * The Channel rules tab: for each channel, whether the component is hidden
 * and, when it takes an answer, whether it is required. Stored as
 * `properties.myssChannels`.
 */
function channelRulesTab(takesAnswer: boolean) {
  return {
    key: "channelRules",
    label: "Channel rules",
    weight: 45,
    components: [
      {
        type: "htmlelement",
        tag: "p",
        key: "channelRulesHelp",
        input: false,
        content: `A channel is how an application was started. As authored keeps the component as the other tabs set it. ${CHANNEL_RULES_SCOPE}`,
      },
      ...REQUEST_CHANNELS.map((channel) => ({
        type: "fieldset",
        key: `channelRules-${channel.id}`,
        legend: channel.label,
        input: false,
        components: [
          channelChoice(
            channel.id,
            "show",
            "Visibility",
            "Hidden leaves it, and everything inside it, out of the form for this channel.",
            VISIBILITY_CHOICES,
          ),
          ...(takesAnswer
            ? [
                {
                  ...channelChoice(
                    channel.id,
                    "required",
                    "Required",
                    "For this channel, in place of Required on the Validation tab.",
                    REQUIRED_CHOICES,
                  ),
                  customConditional: notACountQuestion,
                },
              ]
            : []),
        ],
      })),
    ],
  };
}

// Types a condition cannot read: they hold no answer of their own.
const NO_ANSWER_TYPES = new Set<unknown>([...CONTENT_TYPES, "fieldset", "htmlelement"]);

/**
 * The questions the component keyed `ownKey` can depend on: every one in the
 * form but itself, with a repeat section's only for a component inside it,
 * which reads its own row.
 */
export function conditionQuestionOptions(
  spec: unknown,
  ownKey?: unknown,
): { label: string; value: string }[] {
  const options: { label: string; value: string }[] = [];
  forEachComponent(spec, (component) => {
    if (component.type === REPEAT_SECTION_TYPE) return holdsKey(component, ownKey);
    if (
      component.input === false ||
      NO_ANSWER_TYPES.has(component.type) ||
      typeof component.key !== "string" ||
      component.key === ownKey
    ) {
      return;
    }
    const label = typeof component.label === "string" ? component.label : "";
    options.push({
      label: `${label || component.key} (${component.key})`,
      value: component.key,
    });
  });
  return options;
}

function holdsKey(container: unknown, key: unknown): boolean {
  let found = false;
  forEachComponent(container, (component) => {
    if (component.key === key) found = true;
  });
  return found;
}

/**
 * The Conditional tab: a list of conditions, joined with AND or OR, in place
 * of Form.io's single condition. Stored as `conditional.conditions`; the
 * editor turns a stored single condition into a list of one before it opens
 * the builder, and back on the way out (conditions.ts).
 */
const conditionsTab = {
  key: "conditional",
  components: [
    { key: "simple-conditional", ignore: true },
    {
      type: "panel",
      key: "myssConditions",
      title: "Conditions",
      theme: "default",
      weight: 100,
      input: false,
      components: [
        {
          type: "select",
          key: "conditional.show",
          label: "When the conditions are met",
          input: true,
          weight: 1,
          dataSrc: "values",
          placeholder: "Show this component",
          data: {
            values: [
              { label: "Show this component", value: "true" },
              { label: "Hide this component", value: "false" },
            ],
          },
        },
        {
          type: "select",
          key: "conditional.conjunction",
          label: "How many conditions must be met",
          input: true,
          weight: 2,
          dataSrc: "values",
          placeholder: "All of them (AND)",
          data: {
            values: [
              { label: "All of them (AND)", value: "all" },
              { label: "At least one of them (OR)", value: "any" },
            ],
          },
        },
        {
          type: "datagrid",
          key: "conditional.conditions",
          label: "Conditions",
          description:
            "For a choice, enter the option's value, not its label. For a checkbox, enter true or false. To mix AND with OR, put the question in a panel and give the panel conditions of its own.",
          input: true,
          weight: 3,
          initEmpty: true,
          addAnother: "Add condition",
          components: [
            {
              type: "select",
              key: "component",
              label: "Question",
              input: true,
              dataSrc: "custom",
              valueProperty: "value",
              data: {
                custom(context: EditFormContext) {
                  const options = context.instance?.options;
                  return conditionQuestionOptions(
                    options?.editForm,
                    options?.editComponent?.key,
                  );
                },
              },
            },
            {
              type: "select",
              key: "operator",
              label: "Comparison",
              input: true,
              dataSrc: "values",
              defaultValue: "isEqual",
              data: {
                values: CONDITION_OPERATORS.map(({ id, label }) => ({
                  label,
                  value: id,
                })),
              },
            },
            {
              type: "textfield",
              key: "value",
              label: "Value",
              input: true,
              customConditional: ({ row }: { row?: { operator?: unknown } }) =>
                takesValue(row?.operator),
            },
          ],
        },
      ],
    },
  ],
};

const answerChannelRules = channelRulesTab(true);
const displayChannelRules = channelRulesTab(false);

/** Question types no longer offered that published forms still use. */
const OLDER_QUESTION_TYPES = ["bcgovRadio", "phoneNumber"];

const typeSettings: Record<string, unknown[]> = {
  ...Object.fromEntries(
    CHOICE_TYPES.map((type) => [
      type,
      [lockedKey, lockedMultiple, choiceValidationSettings, answerChannelRules],
    ]),
  ),
  ...Object.fromEntries(
    [...TEXT_TYPES, ...DATE_TYPES].map((type) => [
      type,
      [lockedKey, lockedMultiple, textValidationSettings, answerChannelRules],
    ]),
  ),
  ...Object.fromEntries(
    CONTENT_TYPES.map((type) => [type, [lockedKey, displayChannelRules]]),
  ),
  ...Object.fromEntries(
    OLDER_QUESTION_TYPES.map((type) => [type, [answerChannelRules]]),
  ),
  [ADDRESS_TYPE]: [
    lockedKey,
    lockedMultiple,
    textValidationSettings,
    addressFieldsSettings,
    answerChannelRules,
  ],
  // Its answer is its files, so there is no default or stored value to set.
  bcgovDocumentUpload: [
    lockedKey,
    { key: "data", ignore: true },
    choiceValidationSettings,
    answerChannelRules,
  ],
  htmlelement: [displayChannelRules],
  fieldset: [lockedKey, displayChannelRules],
  bcgovAccordion: [...accordionSettings, displayChannelRules],
  checkbox: [
    lockedKey,
    lockedMultiple,
    choiceValidationSettings,
    checkboxQuestionSettings,
    answerChannelRules,
  ],
  [SELECT_BOXES_TYPE]: [
    lockedKey,
    selectBoxesDataSettings,
    selectBoxesValidationSettings,
    answerChannelRules,
  ],
  bcgovCallout: [...calloutSettings, displayChannelRules],
  bcgovInlineAlert: [...inlineAlertSettings, displayChannelRules],
  // Its rows' questions carry their own Required; the section's has no effect.
  [REPEAT_SECTION_TYPE]: [...repeatSectionSettings, displayChannelRules],
};

const editForm: Record<string, unknown> = Object.fromEntries(
  Object.entries(typeSettings).map(([type, settings]) => [
    type,
    [...settings, conditionsTab],
  ]),
);

/**
 * Options for `<FormBuilder>`: a palette limited to the types this system can
 * render and validate, and component keys that cannot be edited.
 */
export const builderOptions = {
  noDefaultSubmitButton: true,
  // Without this the palette entries are not reachable by keyboard and a drag
  // is the only way to add a field.
  keyboardBuilder: true,
  builder: {
    // Form.io's own groups, off. Left on, the palette offers dozens of types
    // the API has never heard of and the citizen renderer cannot draw.
    basic: false,
    advanced: false,
    layout: false,
    data: false,
    premium: false,
    // Appended from a Formio project when one resolves, outside the flags above.
    resource: false,
    // Only one group can be open on load; the builder closes the rest.
    choices: {
      title: "Choices",
      weight: 0,
      default: true,
      components: palette([...CHOICE_TYPES, SELECT_BOXES_TYPE]),
    },
    // An explicit false renders aria-expanded="false"; left out, it is empty.
    text: {
      title: "Text entry",
      weight: 5,
      default: false,
      components: {
        ...palette([...TEXT_TYPES, ...DATE_TYPES]),
        ...PALETTE_SECTIONS,
      },
    },
    documents: {
      title: "Documents",
      weight: 7,
      default: false,
      components: palette(DOCUMENT_TYPES),
    },
    content: {
      title: "Content and layout",
      weight: 10,
      default: false,
      components: palette([...CONTENT_TYPES, REPEAT_SECTION_TYPE]),
    },
  },
  editForm,
};
