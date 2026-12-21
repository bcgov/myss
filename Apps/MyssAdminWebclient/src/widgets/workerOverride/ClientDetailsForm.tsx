import { Button, TextField } from "@bcgov/design-system-react-components";
import { useState, type SubmitEvent } from "react";
import { SubmissionRejectedError } from "@myss/web-common/api";

import type { WorkerOverrideClientDetails } from "@/hooks/useWorkerOverride";
import styles from "./ClientDetailsForm.module.css";

// The client's details a worker enters before the Application for Assistance
// (MYSS-392), as a citizen gives theirs at registration. They make the
// client's worker override account on submit, so the form itself can be the
// same for a worker and an applicant. The API checks them; its field errors
// land on the fields here.

type Field = keyof WorkerOverrideClientDetails;

type Values = Record<Field, string>;

const EMPTY: Values = {
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  dateOfBirth: "",
  sin: "",
};

function valuesOf(client: WorkerOverrideClientDetails | null | undefined): Values {
  if (!client) return EMPTY;
  return { ...client, sin: client.sin ?? "" };
}

/** The API's message for each field it refused, by field. */
function fieldErrors(error: Error | null): Partial<Record<Field, string>> {
  if (!(error instanceof SubmissionRejectedError)) return {};
  const byField: Partial<Record<Field, string>> = {};
  for (const { field, message } of error.errors) {
    if (field && field in EMPTY && !byField[field as Field]) {
      byField[field as Field] = message;
    }
  }
  return byField;
}

export interface ClientDetailsFormProps {
  /** The details to start from; empty for a new application. */
  initial?: WorkerOverrideClientDetails | null;
  /** The form's accessible name. */
  label: string;
  submitLabel: string;
  isPending: boolean;
  /** The last write's failure; a 422 puts its messages on the fields. */
  error: Error | null;
  onSubmit: (client: WorkerOverrideClientDetails) => void;
}

/**
 * First and last name, email, phone number and date of birth, all required,
 * and the SIN, which a worker may not have.
 */
export default function ClientDetailsForm({
  initial,
  label,
  submitLabel,
  isPending,
  error,
  onSubmit,
}: Readonly<ClientDetailsFormProps>) {
  const [values, setValues] = useState<Values>(() => valuesOf(initial));
  const errors = fieldErrors(error);
  const otherError =
    error && !(error instanceof SubmissionRejectedError && error.status === 422)
      ? error.message
      : null;

  const set = (field: Field) => (value: string) =>
    setValues((current) => ({ ...current, [field]: value }));

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const sin = values.sin.trim();
    onSubmit({
      firstName: values.firstName,
      lastName: values.lastName,
      email: values.email,
      phone: values.phone,
      dateOfBirth: values.dateOfBirth.trim(),
      sin: sin === "" ? null : sin,
    });
  }

  const field = (
    name: Field,
    fieldLabel: string,
    extra: { description?: string; isRequired?: boolean; type?: "email" | "tel" } = {},
  ) => (
    <TextField
      label={fieldLabel}
      value={values[name]}
      onChange={set(name)}
      isRequired={extra.isRequired ?? true}
      validationBehavior="aria"
      description={extra.description}
      type={extra.type}
      isInvalid={errors[name] !== undefined}
      errorMessage={errors[name]}
    />
  );

  return (
    <form
      className={styles.form}
      onSubmit={handleSubmit}
      aria-label={label}
      noValidate
    >
      <div className={styles.fields}>
        {field("firstName", "First name")}
        {field("lastName", "Last name")}
        {field("email", "Email", { type: "email" })}
        {field("phone", "Phone number", {
          type: "tel",
          description: "For example, (250) 555-0199.",
        })}
        {field("dateOfBirth", "Date of birth", {
          description: "YYYY-MM-DD, for example 1990-01-31.",
        })}
        {field("sin", "Social Insurance Number (SIN)", {
          isRequired: false,
          description: "Leave it blank if the client does not have it to hand.",
        })}
      </div>
      {otherError && (
        <p role="alert" className={styles.error}>
          {otherError}
        </p>
      )}
      <div>
        <Button variant="primary" type="submit" isDisabled={isPending}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
