import { Button, Select } from "@bcgov/design-system-react-components";
import { useRef, useState } from "react";

import {
  downloadIdDocument,
  IdDocumentRequestError,
  type IdDocumentPayload,
  type IdDocumentPerson,
  type IdDocumentSlot,
  type IdDocumentType,
} from "@/api/idDocuments";
import { useIdDocuments, useUploadIdDocument } from "@/hooks/useIdDocuments";
import {
  formatFileSize,
  idDocumentLabel,
  idDocumentRefusal,
  saveBlob,
} from "@/lib/idDocuments";
import styles from "./IdDocumentsPanel.module.css";

// The ID documents panel of a worker override application, draft or
// submitted: a Primary ID and a Secondary ID slot for the applicant and for
// their partner, if they have one. An Applicant Override (AO) worker or an
// administrator picks the ID type, then the file; a file already in the slot
// is replaced (the API keeps it as superseded). Reviewers see the files and
// download them. The API decides who may do what; this only chooses what to
// show.

const PEOPLE: { person: IdDocumentPerson; heading: string; hint?: string }[] = [
  { person: "Applicant", heading: "Applicant" },
  {
    person: "Partner",
    heading: "Partner",
    hint: "Only if the applicant has a spouse or partner.",
  },
];

const SLOTS: IdDocumentSlot[] = ["Primary", "Secondary"];

const ACCEPT = "application/pdf,image/png,image/jpeg";

function SlotCard({
  applicationId,
  person,
  slot,
  current,
  types,
  canUpload,
}: Readonly<{
  applicationId: string;
  person: IdDocumentPerson;
  slot: IdDocumentSlot;
  current: IdDocumentPayload | undefined;
  types: IdDocumentType[];
  canUpload: boolean;
}>) {
  const label = idDocumentLabel(person, slot);
  const upload = useUploadIdDocument(applicationId);
  const inputRef = useRef<HTMLInputElement>(null);
  const [idType, setIdType] = useState<string | null>(null);
  const [typeError, setTypeError] = useState<string | null>(null);
  const [status, setStatus] = useState<{
    text: string;
    refused: boolean;
  } | null>(null);
  const [downloading, setDownloading] = useState(false);

  function choose() {
    // The type comes first: the API refuses a file without one.
    if (!idType) {
      setTypeError("Choose the ID type before uploading.");
      return;
    }
    setTypeError(null);
    inputRef.current?.click();
  }

  async function onFileChosen(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Cleared, so choosing the same file again still fires a change.
    event.target.value = "";
    if (!file || !idType) return;
    setStatus({ text: `Uploading ${file.name}…`, refused: false });
    try {
      await upload.mutateAsync({ person, slot, idType, file });
      setStatus({
        text: current
          ? `${file.name} uploaded. It replaces ${current.fileName}, which is kept on record.`
          : `${file.name} uploaded.`,
        refused: false,
      });
      setIdType(null);
    } catch (error) {
      const refused =
        error instanceof IdDocumentRequestError
          ? idDocumentRefusal(error.status, error.keyword)
          : idDocumentRefusal(null, null);
      setStatus({
        text: `${file.name} was not uploaded. ${refused}`,
        refused: true,
      });
    }
  }

  async function download(doc: IdDocumentPayload) {
    setDownloading(true);
    setStatus(null);
    try {
      saveBlob(await downloadIdDocument(applicationId, doc.id), doc.fileName);
    } catch {
      setStatus({
        text: `${doc.fileName} could not be downloaded. Try again.`,
        refused: true,
      });
    } finally {
      setDownloading(false);
    }
  }

  const headingId = `id-${person}-${slot}`.toLowerCase();
  return (
    <section className={styles.slot} aria-labelledby={headingId}>
      <h4 id={headingId}>{slot} ID</h4>
      {current ? (
        <>
          <p className={styles.current}>
            <strong>{current.idTypeLabel}</strong>: {current.fileName}
          </p>
          <p className={`${styles.current} ${styles.meta}`}>
            {formatFileSize(current.sizeBytes)}, uploaded{" "}
            {new Date(current.uploadedAt).toLocaleString()}
            {current.uploadedBy ? ` by ${current.uploadedBy}` : ""}
          </p>
          <div>
            <Button
              variant="tertiary"
              size="small"
              isPending={downloading}
              aria-label={`Download ${label}`}
              onPress={() => void download(current)}
            >
              Download
            </Button>
          </div>
        </>
      ) : (
        <p className={styles.current}>No file yet.</p>
      )}
      {canUpload && (
        <div className={styles.actions}>
          <Select
            label={`ID type for ${label}`}
            placeholder="Choose the ID type"
            isRequired
            items={types.map((t) => ({ id: t.code, label: t.label }))}
            value={idType}
            onChange={(key) => {
              setIdType(key === null ? null : String(key));
              setTypeError(null);
            }}
            isInvalid={typeError !== null}
            errorMessage={typeError ?? undefined}
          />
          <Button
            variant="secondary"
            size="small"
            isPending={upload.isPending}
            aria-label={`${current ? "Replace" : "Upload"} ${label}`}
            onPress={choose}
          >
            {current ? "Replace file" : "Upload file"}
          </Button>
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT}
            className={styles.visuallyHidden}
            tabIndex={-1}
            aria-hidden="true"
            data-testid={`file-${person}-${slot}`.toLowerCase()}
            onChange={(event) => void onFileChosen(event)}
          />
        </div>
      )}
      {status && (
        <p role={status.refused ? "alert" : "status"}>{status.text}</p>
      )}
    </section>
  );
}

export default function IdDocumentsPanel({
  applicationId,
}: Readonly<{ applicationId: string }>) {
  const { data, error, isPending } = useIdDocuments(applicationId);

  return (
    <section className={styles.panel} aria-labelledby="id-documents-heading">
      <h2 id="id-documents-heading">ID documents</h2>
      <p>
        Scanned primary and secondary ID, for an applicant who cannot upload
        their own. PDF, PNG or JPEG, up to 5 MB. Every file is virus-scanned
        before anyone can open it.
      </p>
      {isPending && <p>Loading ID documents…</p>}
      {error && (
        <p role="alert">
          The ID documents could not be loaded. Reload to try again.
        </p>
      )}
      {data &&
        PEOPLE.map(({ person, heading, hint }) => (
          <div key={person} className={styles.person}>
            <h3>{heading}</h3>
            {hint && <p className={styles.meta}>{hint}</p>}
            <div className={styles.slots}>
              {SLOTS.map((slot) => (
                <SlotCard
                  key={slot}
                  applicationId={applicationId}
                  person={person}
                  slot={slot}
                  current={data.documents.find(
                    (d) => d.person === person && d.slot === slot,
                  )}
                  types={
                    slot === "Primary" ? data.primaryTypes : data.secondaryTypes
                  }
                  canUpload={data.canUpload}
                />
              ))}
            </div>
          </div>
        ))}
    </section>
  );
}
