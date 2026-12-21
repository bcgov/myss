import { useCallback, useState } from "react";

import { toValidationErrors } from "../api/formioErrors";
import { SubmissionRejectedError } from "../api/forms";

// A submit Form.io blocked, in the shape a submit the API refused arrives in,
// so both feed the same accessible error summary (SubmissionErrors). Wire
// `onSubmitError` to the <Form>, show `error` beside the API's, and `clear` it
// when a submit gets through (Form.io's onSubmit only fires for a valid one).

/**
 * A message as text. Form.io words a message from its field's label, so it
 * carries any markup the label holds, such as a link. It is read as HTML in an
 * inert document, as the field reads its own label.
 */
function messageText(message: string): string {
  const text = new DOMParser()
    .parseFromString(message, "text/html")
    .body.textContent?.trim();
  return text || message;
}

export function useClientValidation() {
  const [error, setError] = useState<SubmissionRejectedError | null>(null);

  const onSubmitError = useCallback((raw: unknown) => {
    const errors = toValidationErrors(raw).map((entry) => ({
      ...entry,
      message: messageText(entry.message),
    }));
    setError(errors.length > 0 ? new SubmissionRejectedError(0, errors) : null);
  }, []);

  const clear = useCallback(() => setError(null), []);

  return { error, onSubmitError, clear };
}
