import { useId, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@bcgov/design-system-react-components";

import type { DocumentUploads, UploadedDocument } from "./documentUploads";
import styles from "./bcgovFields.module.css";

const NO_SUBSCRIPTION = () => () => {};
const NO_DOCUMENTS = () => undefined;

function messageOf(reason: unknown): string {
  return reason instanceof Error && reason.message
    ? reason.message
    : "Try again later.";
}

/** "2 documents submitted.", for a form shown without access to the files. */
function countText(count: number): string {
  if (count === 0) return "No document submitted.";
  return count === 1
    ? "1 document submitted."
    : `${count} documents submitted.`;
}

/**
 * A document upload question: its label, an Upload button and the files
 * uploaded for it. The design system has no upload control, so the button
 * opens a hidden file input. The files come from the host app (see
 * documentUploads.ts); without one the button is disabled.
 */
export default function DocumentUploadField({
  questionKey,
  label,
  description,
  isRequired,
  isDisabled,
  isReadOnly,
  errorMessage,
  name,
  submittedCount,
  uploads,
  sectionHintId,
}: Readonly<{
  questionKey: string;
  label: string;
  description?: string;
  isRequired: boolean;
  isDisabled: boolean;
  isReadOnly: boolean;
  errorMessage?: string;
  name: string;
  /** How many files the stored answer holds, shown when the files are not known. */
  submittedCount: number;
  uploads?: DocumentUploads;
  /**
   * The hint of the document section the question is in. There it is one row
   * of a list, its button beside its label, and shows no hint of its own.
   */
  sectionHintId?: string;
}>) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const buttonRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState({ text: "", refused: false });
  const all = useSyncExternalStore(
    uploads?.subscribe ?? NO_SUBSCRIPTION,
    uploads?.list ?? NO_DOCUMENTS,
  );
  const documents = all?.filter((doc) => doc.questionKey === questionKey) ?? [];

  async function take(files: File[]) {
    if (!uploads || files.length === 0) return;
    setBusy(true);
    const done: string[] = [];
    const refused: string[] = [];
    for (const file of files) {
      setStatus({ text: `Uploading ${file.name}…`, refused: false });
      try {
        await uploads.upload(questionKey, file);
        done.push(`${file.name} uploaded.`);
      } catch (reason) {
        refused.push(`${file.name} was not uploaded. ${messageOf(reason)}`);
      }
    }
    setBusy(false);
    setStatus({
      text: [...done, ...refused].join(" "),
      refused: refused.length > 0,
    });
  }

  async function remove(doc: UploadedDocument) {
    if (!uploads) return;
    setBusy(true);
    try {
      await uploads.remove(doc.id);
      setStatus({ text: `${doc.fileName} removed.`, refused: false });
    } catch (reason) {
      setStatus({
        text: `${doc.fileName} was not removed. ${messageOf(reason)}`,
        refused: true,
      });
    }
    setBusy(false);
    // Its row is gone, so focus goes back to the upload button.
    buttonRef.current?.querySelector("button")?.focus();
  }

  const describedBy = [
    description && `${id}-description`,
    !isReadOnly && uploads && (sectionHintId ?? `${id}-hint`),
    errorMessage && `${id}-error`,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      role="group"
      className={
        sectionHintId
          ? `${styles.documentUpload} ${styles.documentRow}`
          : styles.documentUpload
      }
      aria-labelledby={`${id}-label`}
      aria-describedby={describedBy || undefined}
    >
      <div className={styles.documentText}>
        <span id={`${id}-label`} className="bcds-react-aria-TextField--Label">
          {label}
          {isRequired && <span data-myss-required=""> (required)</span>}
        </span>
        {description && (
          <span id={`${id}-description`} className={styles.dateDescription}>
            {description}
          </span>
        )}
        {!isReadOnly && uploads && !sectionHintId && (
          <span id={`${id}-hint`} className={styles.dateDescription}>
            {uploads.hint}
          </span>
        )}
      </div>
      {!isReadOnly && (
        <>
          <input
            ref={inputRef}
            type="file"
            multiple
            hidden
            // Inline too: the site's input styles show one that is only `hidden`.
            style={{ display: "none" }}
            name={name}
            accept={uploads?.accept}
            aria-label={label}
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              // Cleared, so choosing the same file again still fires a change.
              event.target.value = "";
              void take(files);
            }}
          />
          <div ref={buttonRef}>
            <Button
              variant="secondary"
              isDisabled={isDisabled || !uploads}
              isPending={busy}
              aria-label={`Upload document: ${label}`}
              aria-describedby={describedBy || undefined}
              onPress={() => inputRef.current?.click()}
            >
              Upload document
            </Button>
          </div>
          <p
            aria-live="polite"
            className={
              status.refused ? styles.fieldError : styles.dateDescription
            }
          >
            {status.text}
          </p>
        </>
      )}
      {errorMessage && (
        <p id={`${id}-error`} className={styles.fieldError}>
          {errorMessage}
        </p>
      )}
      {documents.length > 0 && (
        <ul
          className={styles.documentList}
          aria-label={`Uploaded documents: ${label}`}
        >
          {documents.map((doc) => (
            <li key={doc.id}>
              <span>{doc.fileName}</span>
              {!isReadOnly && (
                <Button
                  variant="tertiary"
                  size="small"
                  isDisabled={isDisabled || busy}
                  aria-label={`Remove ${doc.fileName}`}
                  onPress={() => void remove(doc)}
                >
                  Remove
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {isReadOnly && documents.length === 0 && (
        <p className={styles.dateDescription}>
          {countText(all ? 0 : submittedCount)}
        </p>
      )}
    </div>
  );
}
