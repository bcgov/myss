import { useEffect, useRef, useState } from "react";
import { Button } from "@bcgov/design-system-react-components";

import { formatFileSize } from "@/api/attachments";
import {
  BUS_PASS_V2_DOCUMENT_ACCEPT,
  BUS_PASS_V2_MAX_DOCUMENTS,
  busPassV2DocumentProblem,
} from "@/api/busPassV2Documents";
import styles from "./BusPassV2Documents.module.css";

// "Attach Supporting Documents" on the Bus Pass V2 form (MYSS-390). The form is
// anonymous and has no draft to upload to, so the files stay on the applicant's
// device until they submit, and go with the answers in one request.
//
// The design system has no upload control, so this is a hidden file input
// behind a design system button, inside a drop area. The button is the
// keyboard and screen reader path; dropping is an extra for pointer users.

const TITLE = "Attach Supporting Documents";
const HINT_ID = "bus-pass-documents-hint";
const STATUS_ID = "bus-pass-documents-status";
const BUTTON_ID = "bus-pass-documents-attach";

interface Status {
  text: string;
  refused: boolean;
}

export default function BusPassV2Documents({
  files,
  onChange,
  disabled,
  hasIntro,
}: Readonly<{
  files: readonly File[];
  onChange: (files: readonly File[]) => void;
  /** While the request is being sent. */
  disabled: boolean;
  /** The form has its own heading and introduction above this. */
  hasIntro: boolean;
}>) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [checking, setChecking] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const locked = disabled || checking;

  // A file dropped just outside the drop area would otherwise make the browser
  // open it, leaving the page and its answers. The area handles its own first.
  useEffect(() => {
    function ignoreFileDrop(event: DragEvent) {
      if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
    }
    window.addEventListener("dragover", ignoreFileDrop);
    window.addEventListener("drop", ignoreFileDrop);
    return () => {
      window.removeEventListener("dragover", ignoreFileDrop);
      window.removeEventListener("drop", ignoreFileDrop);
    };
  }, []);

  async function take(chosen: File[]) {
    if (chosen.length === 0) return;
    setChecking(true);
    const attached = [...files];
    const done: string[] = [];
    const refused: string[] = [];
    for (const file of chosen) {
      const problem = await busPassV2DocumentProblem(file, attached);
      if (problem) {
        refused.push(`${file.name} was not attached. ${problem}`);
      } else {
        attached.push(file);
        done.push(`${file.name} attached.`);
      }
    }
    setChecking(false);
    if (done.length > 0) onChange(attached);
    setStatus({
      text: [...done, ...refused].join(" "),
      refused: refused.length > 0,
    });
  }

  function onFilesChosen(event: React.ChangeEvent<HTMLInputElement>) {
    const chosen = Array.from(event.target.files ?? []);
    // Cleared, so choosing the same file again still fires a change.
    event.target.value = "";
    void take(chosen);
  }

  function onDragOver(event: React.DragEvent<HTMLDivElement>) {
    if (locked) return;
    if (!Array.from(event.dataTransfer.types).includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setDragging(true);
  }

  function onDragLeave(event: React.DragEvent<HTMLDivElement>) {
    // Leaving for a child of the area is not leaving the area.
    if (event.currentTarget.contains(event.relatedTarget as Node | null))
      return;
    setDragging(false);
  }

  function onDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (locked) return;
    void take(Array.from(event.dataTransfer.files));
  }

  function removeFile(file: File) {
    onChange(files.filter((other) => other !== file));
    setStatus({ text: `${file.name} removed.`, refused: false });
    // Its row is gone, so focus goes back to the attach button.
    document.getElementById(BUTTON_ID)?.focus();
  }

  return (
    <section className={styles.documents} aria-label={TITLE}>
      {!hasIntro && (
        <>
          <h3 className={styles.heading}>{TITLE}</h3>
          <p className={styles.hint}>
            Attach the documents that support your application.
          </p>
        </>
      )}
      {/* Always worded here: the API enforces these limits. */}
      <p id={HINT_ID} className={styles.hint}>
        You can attach up to {BUS_PASS_V2_MAX_DOCUMENTS} PDF, JPEG, PNG or Word
        (DOC or DOCX) files, up to 5 MB each and 20 MB in total. They are sent
        when you submit your application.
      </p>

      <div
        className={
          dragging ? `${styles.dropArea} ${styles.dragging}` : styles.dropArea
        }
        onDragOver={onDragOver}
        onDragEnter={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        data-testid="document-drop-area"
      >
        {/* display: none is inline because Form.io's and the site's input
            styles would otherwise show the browser's own control. */}
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={BUS_PASS_V2_DOCUMENT_ACCEPT}
          style={{ display: "none" }}
          tabIndex={-1}
          aria-hidden="true"
          onChange={onFilesChosen}
        />
        <p className={styles.dropText} aria-hidden="true">
          Drag and drop files here, or
        </p>
        <Button
          id={BUTTON_ID}
          variant="secondary"
          isDisabled={disabled}
          isPending={checking}
          aria-describedby={
            status?.refused ? `${HINT_ID} ${STATUS_ID}` : HINT_ID
          }
          onPress={() => inputRef.current?.click()}
        >
          Attach Supporting Document
        </Button>
      </div>

      <p
        id={STATUS_ID}
        aria-live="polite"
        className={status?.refused ? styles.error : styles.hint}
      >
        {status?.text ?? ""}
      </p>

      {files.length > 0 && (
        <ul className={styles.files} aria-label="Attached documents">
          {files.map((file, index) => (
            <li key={`${index}-${file.name}`} className={styles.file}>
              <span className={styles.fileName}>{file.name}</span>
              <span className={styles.hint}>{formatFileSize(file.size)}</span>
              <Button
                variant="tertiary"
                size="small"
                isDisabled={locked}
                aria-label={`Remove ${file.name}`}
                onPress={() => removeFile(file)}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
