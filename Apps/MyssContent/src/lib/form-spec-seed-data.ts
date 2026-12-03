/**
 * Seed data for the POC form spec.
 *
 * Extracted from `src/index.ts` so it can be imported by tests without
 * booting Strapi. Nothing in this module touches Strapi — it is plain data
 * and plain types, which is the whole point: the bootstrap hook stays a thin
 * wrapper and the content it seeds is independently testable.
 *
 * Lives under `src/lib/` rather than `src/api/form-spec/` deliberately.
 * Strapi's loader scans `src/api/<name>/` for `content-types`, `controllers`,
 * `routes`, `services`, `policies` and `middlewares`; `src/lib/` is not
 * scanned at all, so shared pure modules cannot confuse it.
 */

import busPassFormSpecV1Json from "./bus-pass-specs/bus-pass-form.json";
import busPassFormSpecV2Json from "./bus-pass-specs/bus-pass-form-v2.json";
import busPassFormSpecV3Json from "./bus-pass-specs/bus-pass-form-v3.json";
import busPassFormSpecV4Json from "./bus-pass-specs/bus-pass-form-v4.json";
import busPassFormSpecV5Json from "./bus-pass-specs/bus-pass-form-v5.json";
import busPassFormSpecV6Json from "./bus-pass-specs/bus-pass-form-v6.json";
import busPassFormSpecV7Json from "./bus-pass-specs/bus-pass-form-v7.json";
import busPassFormSpecV8Json from "./bus-pass-specs/bus-pass-form-v8.json";
import busPassFormSpecV9Json from "./bus-pass-specs/bus-pass-form-v9.json";
import busPassV2FormSpecV1Json from "./bus-pass-specs/bus-pass-v2-form.json";

export type Json =
  | string
  | number
  | boolean
  | null
  | Json[]
  | { [key: string]: Json };

/** The logical identifier for the BC Bus Pass form. */
export const BUS_PASS_FORM_SPEC_ID = "bc-bus-pass";

/** The human-readable title for the BC Bus Pass form. */
export const BUS_PASS_FORM_SPEC_TITLE = "BC Bus Pass";

/** The original BC Bus Pass form spec. Published seed versions are immutable. */
export const busPassFormSpecV1 = busPassFormSpecV1Json as unknown as Json;

/** The BC Bus Pass form spec using MyssApi's server-side SIN validator. */
export const busPassFormSpecV2 = busPassFormSpecV2Json as unknown as Json;

/** The BC Bus Pass form spec with the nested BC Gov service selector. */
export const busPassFormSpecV3 = busPassFormSpecV3Json as unknown as Json;

/** The BC Bus Pass form spec with replacement cost acknowledgement. */
export const busPassFormSpecV4 = busPassFormSpecV4Json as unknown as Json;

/** The BC Bus Pass form spec with Canada Post address autocomplete. */
export const busPassFormSpecV5 = busPassFormSpecV5Json as unknown as Json;

/**
 * Bus pass v6: the standard validation rules named on the form. Phone and
 * postal code fields carry `properties.myssValidator`, the email verification
 * names its partner with `properties.myssMatches` instead of browser script,
 * and the birth day checks the day/month/year group with `dateParts`. The
 * wording for each rule is authored per field in `errors`.
 */
export const busPassFormSpecV6 = busPassFormSpecV6Json as unknown as Json;

/** The BC Bus Pass v7 form spec with the shared phone rule. */
export const busPassFormSpecV7 = busPassFormSpecV7Json as unknown as Json;

/**
 * Bus pass v8: layout and two field changes, on top of v7's phone rule.
 *
 * - Layout: the form title is the page's h1, the privacy notice sits inside a
 *   `bcgovCallout` container, and the service question gets its own h2 above
 *   a radio labelled "Service Request type" whose three choices are listed
 *   flat rather than two of them nested under an "existing client" parent.
 *   The submitted values are the same (`addressUpdate`, `replacement`,
 *   `newApplication`).
 * - The date of birth is one required date field (`dateOfBirth`, an ISO date)
 *   in place of the day / month / year group. MyssApi reads either shape, and
 *   from v8 reports date-of-birth errors on the single field.
 * - The social insurance number is required.
 */
export const busPassFormSpecV8 = busPassFormSpecV8Json as unknown as Json;

/**
 * Bus pass v9: the preferred method of communication as radio buttons, with
 * the dropdown's key and values, and the registration form's SIN help in place
 * of the note that an account number can stand in for the SIN.
 */
export const busPassFormSpecV9 = busPassFormSpecV9Json as unknown as Json;

/**
 * Bus Pass V2 (ADR-0012): its own form id and line of versions. MyssApi's
 * BusPassV2Form.FormSpecId must match.
 */
export const BUS_PASS_V2_FORM_SPEC_ID = "bc-bus-pass-v2";

/** The admin-panel title for Bus Pass V2. */
export const BUS_PASS_V2_FORM_SPEC_TITLE = "BC Bus Pass V2";

/** Bus Pass V2 v1: a copy of V1 v9, the version V2 starts from. */
export const busPassV2FormSpecV1 = busPassV2FormSpecV1Json as unknown as Json;

/** The logical identifier every seeded version shares. */
export const POC_FORM_SPEC_ID = "poc-test-form";

/** The human-readable title every seeded version shares. */
export const POC_FORM_SPEC_TITLE = "POC test form";

/** The logical identifier for the authenticated registration form. */
export const REGISTRATION_FORM_SPEC_ID = "registration";

/** The human-readable title for the authenticated registration form. */
export const REGISTRATION_FORM_SPEC_TITLE = "Registration information";

/** The logical identifier for the Income Assistance application (POC slice). */
export const INCOME_ASSISTANCE_FORM_SPEC_ID = "income-assistance-poc";

/** The human-readable title for the Income Assistance application. */
export const INCOME_ASSISTANCE_FORM_SPEC_TITLE =
  "Income Assistance application";

/**
 * The first version of the Income Assistance application: the three-field
 * proof of concept from docs/development_design/income-assistance-application.md.
 * Required-ness lives here, on the spec, so MyssApi's FormSpecValidator
 * enforces it server-side without a domain rule.
 */
export const incomeAssistanceFormSpecV1: Json = {
  display: "form",
  components: [
    {
      type: "textfield",
      key: "firstName",
      label: "First name",
      input: true,
      validate: { required: true },
    },
    {
      type: "textfield",
      key: "middleName",
      label: "Middle name (if any)",
      input: true,
    },
    {
      type: "textfield",
      key: "lastName",
      label: "Last name",
      input: true,
      validate: { required: true },
    },
    {
      type: "button",
      key: "submit",
      action: "submit",
      label: "Submit",
      input: true,
    },
  ],
};

/** The first version of the registration form, authored in Strapi seed data. */
export const registrationFormSpecV1: Json = {
  display: "form",
  components: [
    {
      type: "textfield",
      key: "firstName",
      label: "First name",
      input: true,
      validate: { required: true },
    },
    {
      type: "button",
      key: "submit",
      action: "submit",
      label: "Submit",
      input: true,
    },
  ],
};

/** Registration v2 adds the remaining identity details collected at signup. */
export const registrationFormSpecV2: Json = {
  display: "form",
  components: [
    {
      type: "textfield",
      key: "firstName",
      label: "First name",
      input: true,
      validate: { required: true },
    },
    {
      type: "textfield",
      key: "lastName",
      label: "Last name",
      input: true,
      validate: { required: true },
    },
    {
      type: "datetime",
      key: "dateOfBirth",
      label: "Date of birth",
      input: true,
      format: "yyyy-MM-dd",
      enableDate: true,
      enableTime: false,
      validate: { required: true },
    },
    {
      type: "email",
      key: "email",
      label: "Email",
      input: true,
      validate: { required: true },
    },
    {
      type: "textfield",
      key: "sin",
      label: "Social insurance number",
      input: true,
      validate: { required: true },
      properties: { myssValidator: "sin" },
    },
    {
      type: "button",
      key: "submit",
      action: "submit",
      label: "Submit",
      input: true,
    },
  ],
};

/** Registration v3 adds the required terms and privacy consent. */
export const registrationFormSpecV3: Json = {
  display: "form",
  components: [
    {
      type: "textfield",
      key: "firstName",
      label: "First name",
      input: true,
      validate: { required: true },
    },
    {
      type: "textfield",
      key: "lastName",
      label: "Last name",
      input: true,
      validate: { required: true },
    },
    {
      type: "datetime",
      key: "dateOfBirth",
      label: "Date of birth",
      input: true,
      format: "yyyy-MM-dd",
      enableDate: true,
      enableTime: false,
      validate: { required: true },
    },
    {
      type: "email",
      key: "email",
      label: "Email",
      input: true,
      validate: { required: true },
    },
    {
      type: "textfield",
      key: "sin",
      label: "Social insurance number",
      input: true,
      validate: { required: true },
      properties: { myssValidator: "sin" },
    },
    {
      type: "checkbox",
      key: "consent",
      label:
        'I agree to the <a href="https://myselfserve.gov.bc.ca/terms" target="_blank" rel="noopener noreferrer">Terms of Use</a> and <a href="https://www2.gov.bc.ca/gov/content/home/privacy" target="_blank" rel="noopener noreferrer">Privacy Statement</a>.',
      input: true,
      validate: { required: true },
    },
    {
      type: "button",
      key: "submit",
      action: "submit",
      label: "Submit",
      input: true,
    },
  ],
};

/**
 * Registration v4: the "Create your MySS account" design. Adds phone and
 * gender, groups the page into review / additional information / consent, and
 * moves the SIN help into a BC Gov accordion.
 *
 * `properties.myssPrefill` names the sign-in identity attribute the webclient
 * fills the field from; `myssPrefillLock: "true"` makes the field read-only,
 * but only when the identity provider actually supplied a value, so a missing
 * claim never leaves a required field the citizen cannot fill. Email is
 * prefilled but stays editable.
 *
 * No submit button: the webclient renders BC Gov Design System Cancel and
 * "Complete registration" buttons and submits the form through Form.io's API.
 */
export const registrationFormSpecV4: Json = {
  display: "form",
  components: [
    {
      type: "content",
      key: "reviewHeading",
      input: false,
      html: "<h2>Review your information</h2>",
    },
    {
      type: "content",
      key: "reviewIntro",
      input: false,
      html: "<p>We have pre-filled the information provided by the government ID you used to sign in. If any of this information is wrong, update it with that provider before you register your account.</p>",
    },
    {
      type: "textfield",
      key: "firstName",
      label: "First name",
      input: true,
      validate: { required: true },
      properties: { myssPrefill: "givenName", myssPrefillLock: "true" },
    },
    {
      type: "textfield",
      key: "lastName",
      label: "Last name",
      input: true,
      validate: { required: true },
      properties: { myssPrefill: "familyName", myssPrefillLock: "true" },
    },
    {
      type: "email",
      key: "email",
      label: "Email",
      input: true,
      validate: { required: true },
      properties: { myssPrefill: "email" },
    },
    {
      type: "phoneNumber",
      key: "phone",
      label: "Phone number",
      input: true,
      inputMask: "999-999-9999",
      validate: { required: true },
      properties: { myssPrefill: "phoneNumber", myssPrefillLock: "true" },
    },
    {
      type: "datetime",
      key: "dateOfBirth",
      label: "Date of birth",
      input: true,
      format: "yyyy-MM-dd",
      enableDate: true,
      enableTime: false,
      validate: { required: true },
      properties: { myssPrefill: "birthdate", myssPrefillLock: "true" },
    },
    {
      type: "bcgovRadio",
      key: "gender",
      label: "Gender",
      input: true,
      values: [
        { label: "Man/Boy", value: "man" },
        { label: "Non-Binary", value: "nonBinary" },
        { label: "Woman/Girl", value: "woman" },
      ],
      validate: { required: true },
      properties: { myssPrefill: "gender", myssPrefillLock: "true" },
    },
    {
      type: "content",
      key: "additionalHeading",
      input: false,
      html: "<h2>Provide additional information</h2>",
    },
    {
      type: "textfield",
      key: "sin",
      label: "Social Insurance Number (SIN)",
      placeholder: "Enter your 9-digit SIN",
      input: true,
      validate: { required: true },
      properties: { myssValidator: "sin" },
    },
    {
      type: "bcgovAccordion",
      key: "sinHelp",
      input: false,
      accordionLabel: "Why do we need your SIN?",
      accordionBody:
        "<p>We use your SIN to confirm your identity and to match your MySS account to your Ministry records.</p>",
    },
    {
      type: "content",
      key: "sinMissing",
      input: false,
      html: "<p>If you do not have a Social Insurance Number (SIN) contact the Ministry at 1-866-866-0800 for assistance.</p>",
    },
    {
      type: "content",
      key: "consentHeading",
      input: false,
      html: "<h2>Registration consent</h2>",
    },
    {
      type: "checkbox",
      key: "consent",
      label:
        'I agree to the <a href="https://myselfserve.gov.bc.ca/terms" target="_blank" rel="noopener noreferrer">Terms of Use</a> and <a href="https://www2.gov.bc.ca/gov/content/home/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</a>.',
      input: true,
      validate: { required: true },
    },
  ],
};

/** Registration v5 shares the phone rule with the other forms. */
export const registrationFormSpecV5: Json = structuredClone(registrationFormSpecV4);
const registrationPhoneV5 = (registrationFormSpecV5 as { components: Record<string, Json>[] })
  .components.find((component) => component.key === "phone");
if (!registrationPhoneV5) throw new Error("Registration v4 has no phone field");
delete registrationPhoneV5.inputMask;
registrationPhoneV5.type = "textfield";
registrationPhoneV5.placeholder = "(250) 555-0199";
registrationPhoneV5.validateOn = "blur";
registrationPhoneV5.validate = { required: true, customMessage: "Phone number is invalid" };
registrationPhoneV5.properties = {
  ...(registrationPhoneV5.properties as Record<string, Json>),
  myssValidator: "phone",
};

/**
 * The ID of the worker override Application for Assistance (MYSS-321). Must
 * match MyssData's `IntakeFormSpecIds.WorkerOverrideAfa`.
 */
export const WORKER_OVERRIDE_AFA_FORM_SPEC_ID = "worker-override-afa";

/** The human-readable title for the worker override AFA. */
export const WORKER_OVERRIDE_AFA_FORM_SPEC_TITLE =
  "Worker override: Application for Assistance";

/**
 * The simplified Application for Assistance a worker submits for a client who
 * cannot submit their own (MYSS-321): the six details the client's account is
 * made from. The keys are a contract with MyssAdminApi's WorkerOverrideService,
 * which reads them to make the account, and match registration's. Every field
 * is required and carries its domain rule, so FormSpecValidator checks it on
 * submit and the browser shows the same errors first. Its own Submit button
 * runs the browser's checks first; the worker portal draws Save beside it.
 */
export const workerOverrideAfaFormSpecV1: Json = {
  display: "form",
  components: [
    {
      type: "textfield",
      key: "firstName",
      label: "First name",
      input: true,
      validate: { required: true },
    },
    {
      type: "textfield",
      key: "lastName",
      label: "Last name",
      input: true,
      validate: { required: true },
    },
    {
      type: "email",
      key: "email",
      label: "Email",
      input: true,
      validate: { required: true },
    },
    {
      type: "textfield",
      key: "phone",
      label: "Phone number",
      placeholder: "(250) 555-0199",
      input: true,
      validateOn: "blur",
      validate: { required: true, customMessage: "Phone number is invalid" },
      properties: { myssValidator: "phone" },
    },
    {
      type: "datetime",
      key: "dateOfBirth",
      label: "Date of birth",
      input: true,
      format: "yyyy-MM-dd",
      enableDate: true,
      enableTime: false,
      validate: { required: true },
      properties: { myssValidator: "date" },
    },
    {
      type: "textfield",
      key: "sin",
      label: "Social Insurance Number (SIN)",
      input: true,
      validate: { required: true },
      properties: { myssValidator: "sin" },
    },
    {
      type: "button",
      key: "submit",
      action: "submit",
      label: "Submit",
      input: true,
    },
  ],
};

// POC test form. v1 is seeded so a fresh database has a working form;
// later versions are authored through the admin panel as new entries.
export const testFormSpecV1: Json = {
  display: "form",
  components: [
    {
      type: "textfield",
      key: "firstName",
      label: "First name",
      input: true,
      validate: { required: true },
    },
    {
      type: "textfield",
      key: "lastName",
      label: "Last name",
      input: true,
      validate: { required: true },
    },
    {
      type: "select",
      key: "relationship",
      label: "Relationship status",
      input: true,
      widget: "choicesjs",
      data: {
        values: [
          { value: "single", label: "Single" },
          { value: "couple", label: "Married / in a relationship" },
        ],
      },
      validate: { required: true },
    },
    {
      type: "textfield",
      key: "spouseName",
      label: "Spouse name",
      input: true,
      conditional: { show: true, when: "relationship", eq: "couple" },
    },
    {
      type: "number",
      key: "monthlyIncome",
      label: "Monthly income ($)",
      input: true,
      validate: { required: true, min: 0 },
    },
    {
      type: "checkbox",
      key: "declaration",
      label: "I declare the information provided is true and complete",
      input: true,
      validate: { required: true },
    },
    {
      type: "button",
      key: "submit",
      action: "submit",
      label: "Submit",
      input: true,
    },
  ],
};

// v2 adds a "Contact email" field and rewords the income label. Seeded as a
// separate entry; v1 stays as-is so old submissions keep rendering with it.
export const testFormSpecV2: Json = {
  display: "form",
  components: [
    {
      type: "textfield",
      key: "firstName",
      label: "First name",
      input: true,
      validate: { required: true },
    },
    {
      type: "textfield",
      key: "lastName",
      label: "Last name",
      input: true,
      validate: { required: true },
    },
    {
      type: "select",
      key: "relationship",
      label: "Relationship status",
      input: true,
      widget: "choicesjs",
      data: {
        values: [
          { value: "single", label: "Single" },
          { value: "couple", label: "Married / in a relationship" },
        ],
      },
      validate: { required: true },
    },
    {
      type: "textfield",
      key: "spouseName",
      label: "Spouse name",
      input: true,
      conditional: { show: true, when: "relationship", eq: "couple" },
    },
    {
      type: "email",
      key: "contactEmail",
      label: "Contact email (new in v2)",
      input: true,
    },
    {
      type: "number",
      key: "monthlyIncome",
      label: "Total monthly income ($) (reworded in v2)",
      input: true,
      validate: { required: true, min: 0 },
    },
    {
      type: "checkbox",
      key: "declaration",
      label: "I declare the information provided is true and complete",
      input: true,
      validate: { required: true },
    },
    {
      type: "button",
      key: "submit",
      action: "submit",
      label: "Submit",
      input: true,
    },
  ],
};

// v3 adds a SIN field, mainly to exercise the validator marker:
// `properties.myssValidator` is how an ordinary textfield declares that the API
// should run a domain rule over its answer. Form.io ignores `properties`, so a
// validated field needs no custom component.
//
// The marker spelling is a contract with the API's validator. A typo fails
// silently — the field renders and the answer goes unvalidated — so the test
// file pins it.
export const testFormSpecV3: Json = {
  display: "form",
  components: [
    {
      type: "textfield",
      key: "firstName",
      label: "First name",
      input: true,
      validate: { required: true },
    },
    {
      type: "textfield",
      key: "lastName",
      label: "Last name",
      input: true,
      validate: { required: true },
    },
    {
      type: "textfield",
      key: "sin",
      label: "Social insurance number (new in v3)",
      description: "Nine digits. Validated server-side on submit.",
      input: true,
      validate: { required: true },
      properties: { myssValidator: "sin" },
    },
    {
      type: "select",
      key: "relationship",
      label: "Relationship status",
      input: true,
      widget: "choicesjs",
      data: {
        values: [
          { value: "single", label: "Single" },
          { value: "couple", label: "Married / in a relationship" },
        ],
      },
      validate: { required: true },
    },
    {
      type: "textfield",
      key: "spouseName",
      label: "Spouse name",
      input: true,
      conditional: { show: true, when: "relationship", eq: "couple" },
    },
    {
      type: "email",
      key: "contactEmail",
      label: "Contact email",
      input: true,
    },
    {
      type: "number",
      key: "monthlyIncome",
      label: "Total monthly income ($)",
      input: true,
      validate: { required: true, min: 0 },
    },
    {
      type: "checkbox",
      key: "declaration",
      label: "I declare the information provided is true and complete",
      input: true,
      validate: { required: true },
    },
    {
      type: "button",
      key: "submit",
      action: "submit",
      label: "Submit",
      input: true,
    },
  ],
};

/** A seeded version: the spec JSON and the version number it publishes as. */
export interface SeededFormSpec {
  readonly version: number;
  readonly spec: Json;
}

/**
 * Every version the bootstrap hook seeds, in ascending version order.
 * Adding a version here is the only change needed to seed another one.
 */
export const seededFormSpecs: readonly SeededFormSpec[] = [
  { version: 1, spec: testFormSpecV1 },
  { version: 2, spec: testFormSpecV2 },
  { version: 3, spec: testFormSpecV3 },
];

// ---------------------------------------------------------------------------
// Eligibility Estimator form
// ---------------------------------------------------------------------------
//
// The Pre-Eligibility Estimator (prod: https://myselfserve.gov.bc.ca/EligibilityEstimator),
// converted from a hardcoded React form into content served from Strapi. Unlike
// the POC form this one is NOT persisted: MyssApi renders it, the citizen submits,
// and an eligibility amount is computed and shown — nothing is stored.
//
// Two things about this spec are deliberate and must not be "tidied":
//
//   1. The spouse fields (partnerPwd, partnerAge65 and the partner financial
//      fields) use an ADVANCED conditional (`conditional.json`, JSON-logic)
//      because they must reveal for TWO relationship values — `married` OR
//      `marriagelike`. Form.io's simple `{ when, eq }` conditional matches only
//      one value.
//
//   2. Those same spouse fields carry NO `validate.required`. MyssApi's
//      FormSpecValidator only recognises the SIMPLE `conditional.when` string when
//      deciding whether to exempt a field from the server-side required check; an
//      advanced-conditional field is treated as always-present. A single applicant
//      never sees the spouse fields, so marking them required would reject that
//      applicant server-side for leaving them blank. Client-side conditional
//      required is sufficient for a public, non-persisted estimator.
//
// The component keys are a contract with the frontend mapper
// (Apps/MyssWebclient src/api/eligibility.ts `mapAnswersToEstimate`) which turns
// these answers into an EligibilityRequest for MyssApi's calculator.

/** The logical identifier the estimator form is served under. */
export const ELIGIBILITY_ESTIMATOR_FORM_SPEC_ID = "eligibility-estimator";

/** The human-readable title shown in the admin listing. */
export const ELIGIBILITY_ESTIMATOR_FORM_SPEC_TITLE = "Eligibility Estimator";

/** Yes/No radio option set — value strings the mapper turns into booleans. */
const yesNoValues: Json = [
  { label: "Yes", value: "true" },
  { label: "No", value: "false" },
];

/**
 * Reveal the spouse fields for a partnered relationship (married OR marriage-like).
 *
 * The `var` MUST be `data.relationshipStatus`, not `relationshipStatus`: Form.io
 * evaluates `conditional.json` with jsonLogic against the context
 * `{ data, row, form, _ }`, so the submission answers live under `data`. A bare
 * `relationshipStatus` resolves to undefined and the section never reveals.
 */
const partneredConditional: Json = {
  json: {
    in: [{ var: "data.relationshipStatus" }, ["married", "marriagelike"]],
  },
};

// ---------------------------------------------------------------------------
// Conditional-display gates
// ---------------------------------------------------------------------------
//
// Q2 (hasEligibleStatus) and its help components appear once Q1 (residesInBc)
// has been ANSWERED — either "true" or "false". This must be an ADVANCED
// conditional: "has any value" is not expressible with the simple `{ when, eq }`
// form. As with `partneredConditional`, the `var` MUST be prefixed `data.`.
//
// Superseded by `q1YesConditional`, but v3 is published and immutable and
// still references it, so it cannot be deleted.
const q1AnsweredConditional: Json = {
  json: { in: [{ var: "data.residesInBc" }, ["true", "false"]] },
};

// The hard gate: the status question and its help appear only for "Yes", so
// answering "No" is terminal. A single field/value test, so the simple form is
// enough and reads clearly in the admin panel.
const q1YesConditional: Json = {
  show: true,
  when: "residesInBc",
  eq: "true",
};

// The remaining questions (and the submit button) appear only when Q2 = "Yes".
// A single field/single value gate, so the SIMPLE conditional is enough and
// reads clearly in the admin panel. `validateFormSpec` checks that `when`
// ("hasEligibleStatus") names a real field — it does.
const hasStatusConditional: Json = {
  show: true,
  when: "hasEligibleStatus",
  eq: "true",
};

export const eligibilityEstimatorSpecV1: Json = {
  display: "form",
  components: [
    {
      type: "radio",
      key: "relationshipStatus",
      label: "What is your relationship status?",
      input: true,
      values: [
        { label: "Single and Never Married", value: "single" },
        { label: "Married", value: "married" },
        { label: "Marriage-Like Relationship", value: "marriagelike" },
        { label: "Divorced", value: "divorced" },
        { label: "Separated", value: "separated" },
        { label: "Widowed", value: "widowed" },
      ],
      validate: { required: true },
    },
    {
      type: "number",
      key: "dependentChildren",
      label: "How many dependent children under the age of 19 live with you?",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
    },
    {
      type: "radio",
      key: "pwd",
      label:
        "Do you plan to apply for the Persons with Disabilities (PWD) designation?",
      input: true,
      values: yesNoValues,
      validate: { required: true },
    },
    {
      // Advanced-conditional, NOT server-required — see the header note.
      type: "radio",
      key: "partnerPwd",
      label:
        "Does your spouse plan to apply for the Persons with Disabilities (PWD) designation?",
      input: true,
      values: yesNoValues,
      conditional: partneredConditional,
    },
    {
      type: "number",
      key: "monthlyIncome",
      label: "Your Monthly Income",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
    },
    {
      type: "number",
      key: "vehicleValueMinusTransportation",
      label:
        "What is the value of your vehicle minus any amount owing that is used for day to day transportation needs",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
    },
    {
      type: "number",
      key: "vehicleValue",
      label:
        "What is the value minus any amount owing of all your other vehicles?",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
    },
    {
      type: "number",
      key: "assetValue",
      label:
        "Your Combined Value of Other Assets (Property, Investments, Cash, or Savings)",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
    },
    {
      type: "number",
      key: "partnerMonthlyIncome",
      label: "Spouse's Monthly Income",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: partneredConditional,
    },
    {
      type: "number",
      key: "partnerVehicleValueMinusTransportation",
      label:
        "What is the value of your spouse's vehicle minus any amount owing that is used for day to day transportation needs",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: partneredConditional,
    },
    {
      type: "number",
      key: "partnerVehicleValue",
      label:
        "What is the value minus any amount owing of all your spouse's other vehicles?",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: partneredConditional,
    },
    {
      type: "number",
      key: "partnerAssetValue",
      label:
        "Spouse's Combined Value of Other Assets (Property, Investments, Cash, or Savings)",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: partneredConditional,
    },
    {
      type: "button",
      key: "submit",
      action: "submit",
      label: "Get Estimate",
      input: true,
    },
  ],
};

// ---------------------------------------------------------------------------
// Estimator spec v2
// ---------------------------------------------------------------------------
//
// Prepends the residency / citizenship pre-check radios and rewrites the
// asset-field labels. Labels only — every `key` is identical to v1, because the
// keys are the contract with the frontend mapper and the API's validator.
//
// A "No" to either pre-check is a hard eligibility screen the front-end
// short-circuits without running the calculation, so both are always-shown
// required radios: not conditional, and not calculator inputs.
export const eligibilityEstimatorSpecV2: Json = {
  display: "form",
  components: [
    {
      type: "radio",
      key: "residesInBc",
      label: "Do you currently reside in British Columbia?",
      input: true,
      values: yesNoValues,
      validate: { required: true },
    },
    {
      type: "radio",
      key: "hasEligibleStatus",
      label: "Do you have a status that allows you to live in Canada?",
      tooltip:
        "For example a Canadian citizen, permanent resident, Convention refugee, or another immigration status that allows you to live in Canada.",
      input: true,
      values: yesNoValues,
      validate: { required: true },
    },
    {
      type: "panel",
      key: "statusHelp",
      title: 'What does "status that allows you to live in Canada" mean?',
      collapsible: true,
      collapsed: true,
      input: false,
      components: [
        {
          type: "content",
          key: "statusHelpBody",
          input: false,
          html: "<p>For example: a Canadian citizen, permanent resident, Convention refugee, or another immigration status that allows you to live in Canada.</p>",
        },
      ],
    },
    {
      type: "radio",
      key: "relationshipStatus",
      label: "What is your relationship status?",
      input: true,
      values: [
        { label: "Single and Never Married", value: "single" },
        { label: "Married", value: "married" },
        { label: "Marriage-Like Relationship", value: "marriagelike" },
        { label: "Divorced", value: "divorced" },
        { label: "Separated", value: "separated" },
        { label: "Widowed", value: "widowed" },
      ],
      validate: { required: true },
    },
    {
      type: "number",
      key: "dependentChildren",
      label: "How many dependent children under the age of 19 live with you?",
      description:
        "The estimate is based on a maximum family size of 7 people. Adding more than 7 family members will not change the estimated benefit amount.",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
    },
    {
      type: "radio",
      key: "pwd",
      label:
        "Do you plan to apply for the Persons with Disabilities (PWD) designation?",
      input: true,
      values: yesNoValues,
      validate: { required: true },
    },
    {
      // Advanced-conditional, NOT server-required. Kept exactly as v1
      // Reveals on married/marriage-like.
      type: "radio",
      key: "partnerPwd",
      label:
        "Does your spouse plan to apply for the Persons with Disabilities (PWD) designation?",
      input: true,
      values: yesNoValues,
      conditional: partneredConditional,
    },
    {
      type: "content",
      key: "assetsSectionHeading",
      input: false,
      html: "<h2>Do you have assets or receive income?</h2>",
    },
    {
      type: "number",
      key: "monthlyIncome",
      label: "Your Monthly Income",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
    },
    {
      type: "number",
      key: "vehicleValueMinusTransportation",
      label:
        "What is the value of your primary vehicle minus any amount owing?",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
    },
    {
      type: "number",
      key: "vehicleValue",
      label:
        "What is the value of all your additional vehicles minus any amount owing?",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
    },
    {
      type: "number",
      key: "assetValue",
      label:
        "What is the total value of your assets not listed above (property, investments, cash or savings)?",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
    },
    {
      type: "content",
      key: "spouseSectionHeading",
      input: false,
      html: "<h2>Does your spouse have assets or receive income?</h2>",
      conditional: partneredConditional,
    },
    {
      type: "number",
      key: "partnerMonthlyIncome",
      label: "Spouse's Monthly Income",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: partneredConditional,
    },
    {
      type: "number",
      key: "partnerVehicleValueMinusTransportation",
      label:
        "What is the value of your spouse's primary vehicle minus any amount owing?",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: partneredConditional,
    },
    {
      type: "number",
      key: "partnerVehicleValue",
      label:
        "What is the value of all your spouse's additional vehicles minus any amount owing?",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: partneredConditional,
    },
    {
      type: "number",
      key: "partnerAssetValue",
      label:
        "What is the total value of your spouse's assets not listed above (property, investments, cash or savings)?",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: partneredConditional,
    },
    {
      type: "button",
      key: "submit",
      action: "submit",
      label: "Get Estimate",
      input: true,
    },
  ],
};

// ---------------------------------------------------------------------------
// Estimator spec v3
// ---------------------------------------------------------------------------
//
// Three changes on top of v2; v2 stays seeded and immutable.
//
//   1. Progressive disclosure. The status question and its help reveal once
//      residency is answered either way; the remaining questions and the submit
//      button reveal only when status is "Yes".
//   2. The help becomes a custom `bcgovAccordion` rather than a Form.io panel.
//      The type must be registered client-side or the form renders a blank slot.
//      It carries no answer, so the API treats it as a non-data type.
//   3. The "not eligible" warning is not in the seed — the page renders it from
//      live form data, so its copy can move to a content type without a version
//      bump.
//
// Every data key is identical to v2, so the mapper contract is unchanged.
export const eligibilityEstimatorSpecV3: Json = {
  display: "form",
  components: [
    {
      type: "radio",
      key: "residesInBc",
      label: "Do you currently reside in British Columbia?",
      input: true,
      values: yesNoValues,
      // dataType "string" keeps the value the literal "true"/"false" the
      // conditionals below match. Without it Form.io's radio defaults to
      // `auto`, which coerces "true"/"false" to booleans — and then
      // `q1AnsweredConditional` / `hasStatusConditional` (which compare against
      // the strings) never match and nothing past Q1 reveals. (`toBool` in the
      // mapper handles either form, so the estimate is unaffected.)
      dataType: "string",
      validate: { required: true },
    },
    {
      type: "radio",
      key: "hasEligibleStatus",
      label: "Do you have a status that allows you to live in Canada?",
      input: true,
      values: yesNoValues,
      // See residesInBc: keep the literal "true"/"false" so hasStatusConditional
      // (which gates every remaining question) matches.
      dataType: "string",
      validate: { required: true },
      conditional: q1AnsweredConditional,
    },
    {
      // Custom BC Gov component — the collapsible help (replaces v2's Form.io
      // `panel`). Non-data; label + body carried as component props.
      type: "bcgovAccordion",
      key: "statusHelp",
      input: false,
      accordionLabel:
        'What does "status that allows you to live in Canada" mean?',
      // Copy lives here for now; it is destined for the estimator-content type.
      accordionBody: [
        "<p>To be eligible for assistance, your status must meet the citizenship and residency requirements.</p>",
        "<p>This includes:</p>",
        "<ul>",
        "<li>Canadian citizens</li>",
        "<li>Permanent residents</li>",
        "<li>Protected persons or refugees</li>",
        "<li>Refugee claimants</li>",
        "<li>People with a Temporary Resident Permit</li>",
        "<li>Certain other qualifying statuses</li>",
        "</ul>",
        "<p>If you do not have legal status in Canada, talk to a lawyer before you apply for benefits. If you get benefits that you do not qualify for, you may have to pay the money back.</p>",
        '<p>Learn more about <a href="https://www2.gov.bc.ca/gov/content/governments/policies-for-government/bcea-policy-and-procedure-manual/eligibility/citizenship-requirements" target="_blank" rel="noopener noreferrer">residence requirements for income assistance</a></p>',
      ].join(""),
      conditional: q1AnsweredConditional,
    },
    {
      type: "radio",
      key: "relationshipStatus",
      label: "What is your relationship status?",
      input: true,
      values: [
        { label: "Single and Never Married", value: "single" },
        { label: "Married", value: "married" },
        { label: "Marriage-Like Relationship", value: "marriagelike" },
        { label: "Divorced", value: "divorced" },
        { label: "Separated", value: "separated" },
        { label: "Widowed", value: "widowed" },
      ],
      validate: { required: true },
      errors: { required: "Please select your relationship status." },
      conditional: hasStatusConditional,
    },
    {
      type: "number",
      key: "dependentChildren",
      label: "How many dependent children under the age of 19 live with you?",
      description:
        "The estimate is based on a maximum family size of 7 people. Adding more than 7 family members will not change the estimated benefit amount.",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: hasStatusConditional,
    },
    {
      type: "radio",
      key: "pwd",
      label:
        "Do you plan to apply for the Persons with Disabilities (PWD) designation?",
      input: true,
      values: yesNoValues,
      validate: { required: true },
      errors: { required: "Please select an option." },
      conditional: hasStatusConditional,
    },
    {
      // Advanced-conditional, so never server-required. Transitively hidden
      // when the status question is "No", which hides and clears
      // relationshipStatus.
      type: "radio",
      key: "partnerPwd",
      label:
        "Does your spouse plan to apply for the Persons with Disabilities (PWD) designation?",
      input: true,
      values: yesNoValues,
      conditional: partneredConditional,
    },
    {
      type: "content",
      key: "assetsSectionHeading",
      input: false,
      html: "<h2>Do you have assets or receive income?</h2>",
      conditional: hasStatusConditional,
    },
    {
      type: "number",
      key: "monthlyIncome",
      label: "Your Monthly Income",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: hasStatusConditional,
    },
    {
      type: "number",
      key: "vehicleValueMinusTransportation",
      label:
        "What is the value of your primary vehicle minus any amount owing?",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: hasStatusConditional,
    },
    {
      type: "number",
      key: "vehicleValue",
      label:
        "What is the value of all your additional vehicles minus any amount owing?",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: hasStatusConditional,
    },
    {
      type: "number",
      key: "assetValue",
      label:
        "What is the total value of your assets not listed above (property, investments, cash or savings)?",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: hasStatusConditional,
    },
    {
      type: "content",
      key: "spouseSectionHeading",
      input: false,
      html: "<h2>Does your spouse have assets or receive income?</h2>",
      conditional: partneredConditional,
    },
    {
      type: "number",
      key: "partnerMonthlyIncome",
      label: "Spouse's Monthly Income",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: partneredConditional,
    },
    {
      type: "number",
      key: "partnerVehicleValueMinusTransportation",
      label:
        "What is the value of your spouse's primary vehicle minus any amount owing?",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: partneredConditional,
    },
    {
      type: "number",
      key: "partnerVehicleValue",
      label:
        "What is the value of all your spouse's additional vehicles minus any amount owing?",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: partneredConditional,
    },
    {
      type: "number",
      key: "partnerAssetValue",
      label:
        "What is the total value of your spouse's assets not listed above (property, investments, cash or savings)?",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: partneredConditional,
    },
    {
      type: "button",
      key: "submit",
      action: "submit",
      label: "Get Estimate",
      input: true,
      conditional: hasStatusConditional,
    },
  ],
};

// ---------------------------------------------------------------------------
// Estimator spec v4
// ---------------------------------------------------------------------------
//
// Two changes on top of v3; v3 stays seeded and immutable.
//
//   1. `residesInBc` becomes a hard gate: `hasEligibleStatus` and `statusHelp`
//      move to `q1YesConditional`, so answering "No" is terminal and the page
//      shows the "not eligible" warning instead of revealing the next question.
//   2. The five radios become `bcgovRadio`, the custom type that mounts the BC
//      Gov RadioGroup. Like `bcgovAccordion` it must be registered client-side
//      or the form renders a blank slot, but unlike it this one carries an
//      answer, so the API validates it as a string field.
//
// Every key and option value is unchanged, so the mapper contract holds.
export const eligibilityEstimatorSpecV4: Json = {
  display: "form",
  components: [
    {
      type: "bcgovRadio",
      key: "residesInBc",
      label: "Do you currently reside in British Columbia?",
      input: true,
      values: yesNoValues,
      // The gates match the literal "true"/"false".
      dataType: "string",
      validate: { required: true },
    },
    {
      type: "bcgovRadio",
      key: "hasEligibleStatus",
      label: "Do you have a status that allows you to live in Canada?",
      input: true,
      values: yesNoValues,
      dataType: "string",
      validate: { required: true },
      conditional: q1YesConditional,
    },
    {
      // Custom BC Gov component — the collapsible help. Non-data; label + body
      // carried as component props.
      type: "bcgovAccordion",
      key: "statusHelp",
      input: false,
      accordionLabel:
        'What does "status that allows you to live in Canada" mean?',
      // Copy lives here for now; it is destined for the estimator-content type.
      accordionBody: [
        "<p>To be eligible for assistance, your status must meet the citizenship and residency requirements.</p>",
        "<p>This includes:</p>",
        "<ul>",
        "<li>Canadian citizens</li>",
        "<li>Permanent residents</li>",
        "<li>Protected persons or refugees</li>",
        "<li>Refugee claimants</li>",
        "<li>People with a Temporary Resident Permit</li>",
        "<li>Certain other qualifying statuses</li>",
        "</ul>",
        "<p>If you do not have legal status in Canada, talk to a lawyer before you apply for benefits. If you get benefits that you do not qualify for, you may have to pay the money back.</p>",
        '<p>Learn more about <a href="https://www2.gov.bc.ca/gov/content/governments/policies-for-government/bcea-policy-and-procedure-manual/eligibility/citizenship-requirements" target="_blank" rel="noopener noreferrer">residence requirements for income assistance</a></p>',
      ].join(""),
      conditional: q1YesConditional,
    },
    {
      type: "bcgovRadio",
      key: "relationshipStatus",
      label: "What is your relationship status?",
      input: true,
      values: [
        { label: "Single and Never Married", value: "single" },
        { label: "Married", value: "married" },
        { label: "Marriage-Like Relationship", value: "marriagelike" },
        { label: "Divorced", value: "divorced" },
        { label: "Separated", value: "separated" },
        { label: "Widowed", value: "widowed" },
      ],
      validate: { required: true },
      errors: { required: "Please select your relationship status." },
      conditional: hasStatusConditional,
    },
    {
      type: "number",
      key: "dependentChildren",
      label: "How many dependent children under the age of 19 live with you?",
      description:
        "The estimate is based on a maximum family size of 7 people. Adding more than 7 family members will not change the estimated benefit amount.",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: hasStatusConditional,
    },
    {
      type: "bcgovRadio",
      key: "pwd",
      label:
        "Do you plan to apply for the Persons with Disabilities (PWD) designation?",
      input: true,
      values: yesNoValues,
      validate: { required: true },
      errors: { required: "Please select an option." },
      conditional: hasStatusConditional,
    },
    {
      // Advanced-conditional, so never server-required. Transitively hidden
      // when the status question is "No", which hides and clears
      // relationshipStatus.
      type: "bcgovRadio",
      key: "partnerPwd",
      label:
        "Does your spouse plan to apply for the Persons with Disabilities (PWD) designation?",
      input: true,
      values: yesNoValues,
      conditional: partneredConditional,
    },
    {
      type: "content",
      key: "assetsSectionHeading",
      input: false,
      html: "<h2>Do you have assets or receive income?</h2>",
      conditional: hasStatusConditional,
    },
    {
      type: "number",
      key: "monthlyIncome",
      label: "Your Monthly Income",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: hasStatusConditional,
    },
    {
      type: "number",
      key: "vehicleValueMinusTransportation",
      label:
        "What is the value of your primary vehicle minus any amount owing?",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: hasStatusConditional,
    },
    {
      type: "number",
      key: "vehicleValue",
      label:
        "What is the value of all your additional vehicles minus any amount owing?",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: hasStatusConditional,
    },
    {
      type: "number",
      key: "assetValue",
      label:
        "What is the total value of your assets not listed above (property, investments, cash or savings)?",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: hasStatusConditional,
    },
    {
      type: "content",
      key: "spouseSectionHeading",
      input: false,
      html: "<h2>Does your spouse have assets or receive income?</h2>",
      conditional: partneredConditional,
    },
    {
      type: "number",
      key: "partnerMonthlyIncome",
      label: "Spouse's Monthly Income",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: partneredConditional,
    },
    {
      type: "number",
      key: "partnerVehicleValueMinusTransportation",
      label:
        "What is the value of your spouse's primary vehicle minus any amount owing?",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: partneredConditional,
    },
    {
      type: "number",
      key: "partnerVehicleValue",
      label:
        "What is the value of all your spouse's additional vehicles minus any amount owing?",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: partneredConditional,
    },
    {
      type: "number",
      key: "partnerAssetValue",
      label:
        "What is the total value of your spouse's assets not listed above (property, investments, cash or savings)?",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: partneredConditional,
    },
    {
      type: "button",
      key: "submit",
      action: "submit",
      label: "Get Estimate",
      input: true,
      conditional: hasStatusConditional,
    },
  ],
};

// ---------------------------------------------------------------------------
// Estimator spec v5
// ---------------------------------------------------------------------------
//
// Adds two yes/no questions on top of v4; v4 stays seeded and immutable.
//
//   1. `age65`, the key person's age, first after the status question.
//   2. `partnerAge65`, the spouse's age, right after the relationship question
//      and shown only for a couple, so like `partnerPwd` it is not required.
//
// Their answers select the 65+ client types. Everything else is v4 unchanged.
export const eligibilityEstimatorSpecV5: Json = {
  display: "form",
  components: [
    {
      type: "bcgovRadio",
      key: "residesInBc",
      label: "Do you currently reside in British Columbia?",
      input: true,
      values: yesNoValues,
      // The gates match the literal "true"/"false".
      dataType: "string",
      validate: { required: true },
    },
    {
      type: "bcgovRadio",
      key: "hasEligibleStatus",
      label: "Do you have a status that allows you to live in Canada?",
      input: true,
      values: yesNoValues,
      dataType: "string",
      validate: { required: true },
      conditional: q1YesConditional,
    },
    {
      // Custom BC Gov component — the collapsible help. Non-data; label + body
      // carried as component props.
      type: "bcgovAccordion",
      key: "statusHelp",
      input: false,
      accordionLabel:
        'What does "status that allows you to live in Canada" mean?',
      // Copy lives here for now; it is destined for the estimator-content type.
      accordionBody: [
        "<p>To be eligible for assistance, your status must meet the citizenship and residency requirements.</p>",
        "<p>This includes:</p>",
        "<ul>",
        "<li>Canadian citizens</li>",
        "<li>Permanent residents</li>",
        "<li>Protected persons or refugees</li>",
        "<li>Refugee claimants</li>",
        "<li>People with a Temporary Resident Permit</li>",
        "<li>Certain other qualifying statuses</li>",
        "</ul>",
        "<p>If you do not have legal status in Canada, talk to a lawyer before you apply for benefits. If you get benefits that you do not qualify for, you may have to pay the money back.</p>",
        '<p>Learn more about <a href="https://www2.gov.bc.ca/gov/content/governments/policies-for-government/bcea-policy-and-procedure-manual/eligibility/citizenship-requirements" target="_blank" rel="noopener noreferrer">residence requirements for income assistance</a></p>',
      ].join(""),
      conditional: q1YesConditional,
    },
    {
      type: "bcgovRadio",
      key: "age65",
      label: "Are you 65 years of age or older?",
      input: true,
      values: yesNoValues,
      validate: { required: true },
      errors: { required: "Please select an option." },
      conditional: hasStatusConditional,
    },
    {
      type: "bcgovRadio",
      key: "relationshipStatus",
      label: "What is your relationship status?",
      input: true,
      values: [
        { label: "Single and Never Married", value: "single" },
        { label: "Married", value: "married" },
        { label: "Marriage-Like Relationship", value: "marriagelike" },
        { label: "Divorced", value: "divorced" },
        { label: "Separated", value: "separated" },
        { label: "Widowed", value: "widowed" },
      ],
      validate: { required: true },
      errors: { required: "Please select your relationship status." },
      conditional: hasStatusConditional,
    },
    {
      // Advanced-conditional, so never server-required, like partnerPwd.
      type: "bcgovRadio",
      key: "partnerAge65",
      label: "Is your spouse 65 years of age or older?",
      input: true,
      values: yesNoValues,
      conditional: partneredConditional,
    },
    {
      type: "number",
      key: "dependentChildren",
      label: "How many dependent children under the age of 19 live with you?",
      description:
        "The estimate is based on a maximum family size of 7 people. Adding more than 7 family members will not change the estimated benefit amount.",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: hasStatusConditional,
    },
    {
      type: "bcgovRadio",
      key: "pwd",
      label:
        "Do you plan to apply for the Persons with Disabilities (PWD) designation?",
      input: true,
      values: yesNoValues,
      validate: { required: true },
      errors: { required: "Please select an option." },
      conditional: hasStatusConditional,
    },
    {
      // Advanced-conditional, so never server-required. Transitively hidden
      // when the status question is "No", which hides and clears
      // relationshipStatus.
      type: "bcgovRadio",
      key: "partnerPwd",
      label:
        "Does your spouse plan to apply for the Persons with Disabilities (PWD) designation?",
      input: true,
      values: yesNoValues,
      conditional: partneredConditional,
    },
    {
      type: "content",
      key: "assetsSectionHeading",
      input: false,
      html: "<h2>Do you have assets or receive income?</h2>",
      conditional: hasStatusConditional,
    },
    {
      type: "number",
      key: "monthlyIncome",
      label: "Your Monthly Income",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: hasStatusConditional,
    },
    {
      type: "number",
      key: "vehicleValueMinusTransportation",
      label:
        "What is the value of your primary vehicle minus any amount owing?",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: hasStatusConditional,
    },
    {
      type: "number",
      key: "vehicleValue",
      label:
        "What is the value of all your additional vehicles minus any amount owing?",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: hasStatusConditional,
    },
    {
      type: "number",
      key: "assetValue",
      label:
        "What is the total value of your assets not listed above (property, investments, cash or savings)?",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: hasStatusConditional,
    },
    {
      type: "content",
      key: "spouseSectionHeading",
      input: false,
      html: "<h2>Does your spouse have assets or receive income?</h2>",
      conditional: partneredConditional,
    },
    {
      type: "number",
      key: "partnerMonthlyIncome",
      label: "Spouse's Monthly Income",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: partneredConditional,
    },
    {
      type: "number",
      key: "partnerVehicleValueMinusTransportation",
      label:
        "What is the value of your spouse's primary vehicle minus any amount owing?",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: partneredConditional,
    },
    {
      type: "number",
      key: "partnerVehicleValue",
      label:
        "What is the value of all your spouse's additional vehicles minus any amount owing?",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: partneredConditional,
    },
    {
      type: "number",
      key: "partnerAssetValue",
      label:
        "What is the total value of your spouse's assets not listed above (property, investments, cash or savings)?",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: partneredConditional,
    },
    {
      type: "button",
      key: "submit",
      action: "submit",
      label: "Get Estimate",
      input: true,
      conditional: hasStatusConditional,
    },
  ],
};

// ---------------------------------------------------------------------------
// Estimator spec v6
// ---------------------------------------------------------------------------
//
// v5 with the money fields as Form.io's `currency` type rather than `number`:
// the webclient draws it with a "$" (CAD) inside the box and grouping commas,
// and the API validates it as a number, as it always has. The dependent
// children count stays a `number`. Built from v5 so the two cannot drift;
// every key, value and rule is unchanged.

/** The estimator's number fields that hold a dollar amount. */
const ESTIMATOR_MONEY_KEYS = new Set([
  "monthlyIncome",
  "vehicleValueMinusTransportation",
  "vehicleValue",
  "assetValue",
  "partnerMonthlyIncome",
  "partnerVehicleValueMinusTransportation",
  "partnerVehicleValue",
  "partnerAssetValue",
]);

/** A copy of `node` with every money field in it as a `currency` field. */
function withMoneyAsCurrency(node: Json): Json {
  if (Array.isArray(node)) return node.map(withMoneyAsCurrency);
  if (node === null || typeof node !== "object") return node;
  const copy: { [key: string]: Json } = {};
  for (const [key, value] of Object.entries(node)) {
    copy[key] = withMoneyAsCurrency(value);
  }
  if (typeof node.key === "string" && ESTIMATOR_MONEY_KEYS.has(node.key)) {
    copy.type = "currency";
  }
  return copy;
}

export const eligibilityEstimatorSpecV6: Json = withMoneyAsCurrency(
  eligibilityEstimatorSpecV5,
);

// ---------------------------------------------------------------------------
// Estimator spec v7
// ---------------------------------------------------------------------------
//
// v6 with the status question asked as the ministry's citizenship requirements
// and its help rewritten, the first relationship option renamed "Single", and no
// vehicle questions: a primary vehicle is an exempt asset, so the applicant's
// and the spouse's additional vehicles move into their assets questions. Every
// remaining key, value and conditional is v6's.
export const eligibilityEstimatorSpecV7: Json = {
  display: "form",
  components: [
    {
      type: "bcgovRadio",
      key: "residesInBc",
      label: "Do you currently reside in British Columbia?",
      input: true,
      values: yesNoValues,
      // The gates match the literal "true"/"false".
      dataType: "string",
      validate: { required: true },
    },
    {
      type: "bcgovRadio",
      key: "hasEligibleStatus",
      label: "Do you meet the ministry's citizenship requirements?",
      input: true,
      values: yesNoValues,
      dataType: "string",
      validate: { required: true },
      conditional: q1YesConditional,
    },
    {
      type: "bcgovAccordion",
      key: "statusHelp",
      input: false,
      accordionLabel: 'What does "the ministry\'s citizenship requirements" mean?',
      accordionBody: [
        "<p>To be eligible for assistance, your status must meet the citizenship and residency requirements.</p>",
        "<p>This includes:</p>",
        "<ul>",
        "<li>Canadian citizen</li>",
        "<li>Permanent Resident</li>",
        "<li>Convention Refugee</li>",
        "<li>Temporary Resident Permit</li>",
        "<li>Refugee Claimant</li>",
        "<li>Temporary Resident Visa issued through an emergency authorization</li>",
        "</ul>",
        '<p>If you do not meet the citizenship requirements, you may qualify for an exemption. Learn more about <a href="https://www2.gov.bc.ca/gov/content/governments/policies-for-government/bcea-policy-and-procedure-manual/eligibility/citizenship-requirements" target="_blank" rel="noopener noreferrer">residence requirements for income assistance</a></p>',
      ].join(""),
      conditional: q1YesConditional,
    },
    {
      type: "bcgovRadio",
      key: "age65",
      label: "Are you 65 years of age or older?",
      input: true,
      values: yesNoValues,
      validate: { required: true },
      errors: { required: "Please select an option." },
      conditional: hasStatusConditional,
    },
    {
      type: "bcgovRadio",
      key: "relationshipStatus",
      label: "What is your relationship status?",
      input: true,
      values: [
        { label: "Single", value: "single" },
        { label: "Married", value: "married" },
        { label: "Marriage-Like Relationship", value: "marriagelike" },
        { label: "Divorced", value: "divorced" },
        { label: "Separated", value: "separated" },
        { label: "Widowed", value: "widowed" },
      ],
      validate: { required: true },
      errors: { required: "Please select your relationship status." },
      conditional: hasStatusConditional,
    },
    {
      // The spouse questions are advanced-conditional, so never server-required.
      type: "bcgovRadio",
      key: "partnerAge65",
      label: "Is your spouse 65 years of age or older?",
      input: true,
      values: yesNoValues,
      conditional: partneredConditional,
    },
    {
      type: "number",
      key: "dependentChildren",
      label: "How many dependent children under the age of 19 live with you?",
      description:
        "The estimate is based on a maximum family size of 7 people. Adding more than 7 family members will not change the estimated benefit amount.",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: hasStatusConditional,
    },
    {
      type: "bcgovRadio",
      key: "pwd",
      label:
        "Do you plan to apply for the Persons with Disabilities (PWD) designation?",
      input: true,
      values: yesNoValues,
      validate: { required: true },
      errors: { required: "Please select an option." },
      conditional: hasStatusConditional,
    },
    {
      type: "bcgovRadio",
      key: "partnerPwd",
      label:
        "Does your spouse plan to apply for the Persons with Disabilities (PWD) designation?",
      input: true,
      values: yesNoValues,
      conditional: partneredConditional,
    },
    {
      type: "content",
      key: "assetsSectionHeading",
      input: false,
      html: "<h2>Do you have assets or receive income?</h2>",
      conditional: hasStatusConditional,
    },
    {
      type: "currency",
      key: "monthlyIncome",
      label: "Your Monthly Income",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: hasStatusConditional,
    },
    {
      type: "currency",
      key: "assetValue",
      label:
        "What is the total value of your assets not listed above (additional vehicles, property, investments, cash or savings)?",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: hasStatusConditional,
    },
    {
      type: "content",
      key: "spouseSectionHeading",
      input: false,
      html: "<h2>Does your spouse have assets or receive income?</h2>",
      conditional: partneredConditional,
    },
    {
      type: "currency",
      key: "partnerMonthlyIncome",
      label: "Spouse's Monthly Income",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: partneredConditional,
    },
    {
      type: "currency",
      key: "partnerAssetValue",
      label:
        "What is the total value of your spouse's assets not listed above (additional vehicles, property, investments, cash or savings)?",
      input: true,
      defaultValue: 0,
      validate: { min: 0 },
      conditional: partneredConditional,
    },
    {
      type: "button",
      key: "submit",
      action: "submit",
      label: "Get Estimate",
      input: true,
      conditional: hasStatusConditional,
    },
  ],
};

// ---------------------------------------------------------------------------
// Everything the bootstrap hook seeds
// ---------------------------------------------------------------------------

/** A form the bootstrap hook seeds: a logical id, a title, and its versions. */
export interface SeededForm {
  readonly formSpecId: string;
  readonly title: string;
  readonly versions: readonly SeededFormSpec[];
}

/**
 * Every form the bootstrap hook seeds. Adding a form here (or a version to an
 * existing form's `versions`) is the only change needed to seed more content.
 */
export const seededForms: readonly SeededForm[] = [
  {
    formSpecId: REGISTRATION_FORM_SPEC_ID,
    title: REGISTRATION_FORM_SPEC_TITLE,
    versions: [
      { version: 1, spec: registrationFormSpecV1 },
      { version: 2, spec: registrationFormSpecV2 },
      { version: 3, spec: registrationFormSpecV3 },
      { version: 4, spec: registrationFormSpecV4 },
      { version: 5, spec: registrationFormSpecV5 },
    ],
  },
  {
    formSpecId: POC_FORM_SPEC_ID,
    title: POC_FORM_SPEC_TITLE,
    versions: seededFormSpecs,
  },
  {
    formSpecId: INCOME_ASSISTANCE_FORM_SPEC_ID,
    title: INCOME_ASSISTANCE_FORM_SPEC_TITLE,
    versions: [{ version: 1, spec: incomeAssistanceFormSpecV1 }],
  },
  {
    formSpecId: WORKER_OVERRIDE_AFA_FORM_SPEC_ID,
    title: WORKER_OVERRIDE_AFA_FORM_SPEC_TITLE,
    versions: [{ version: 1, spec: workerOverrideAfaFormSpecV1 }],
  },
  {
    formSpecId: ELIGIBILITY_ESTIMATOR_FORM_SPEC_ID,
    title: ELIGIBILITY_ESTIMATOR_FORM_SPEC_TITLE,
    versions: [
      { version: 1, spec: eligibilityEstimatorSpecV1 },
      { version: 2, spec: eligibilityEstimatorSpecV2 },
      { version: 3, spec: eligibilityEstimatorSpecV3 },
      { version: 4, spec: eligibilityEstimatorSpecV4 },
      { version: 5, spec: eligibilityEstimatorSpecV5 },
      { version: 6, spec: eligibilityEstimatorSpecV6 },
      { version: 7, spec: eligibilityEstimatorSpecV7 },
    ],
  },
  {
    formSpecId: BUS_PASS_FORM_SPEC_ID,
    title: BUS_PASS_FORM_SPEC_TITLE,
    versions: [
      { version: 1, spec: busPassFormSpecV1 },
      { version: 2, spec: busPassFormSpecV2 },
      { version: 3, spec: busPassFormSpecV3 },
      { version: 4, spec: busPassFormSpecV4 },
      { version: 5, spec: busPassFormSpecV5 },
      { version: 6, spec: busPassFormSpecV6 },
      { version: 7, spec: busPassFormSpecV7 },
      { version: 8, spec: busPassFormSpecV8 },
      { version: 9, spec: busPassFormSpecV9 },
    ],
  },
  {
    formSpecId: BUS_PASS_V2_FORM_SPEC_ID,
    title: BUS_PASS_V2_FORM_SPEC_TITLE,
    versions: [{ version: 1, spec: busPassV2FormSpecV1 }],
  },
];
