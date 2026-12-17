import {
  Button,
  InlineAlert,
  ProgressCircle,
} from "@bcgov/design-system-react-components";
import { plainText } from "@myss/formio";
import { useQuery } from "@tanstack/react-query";
import { useState, type FocusEvent } from "react";

import styles from "./ReviewDocuments.module.css";
import {
  downloadReviewAttachment,
  listReviewAttachments,
  type ReviewAttachmentPayload,
} from "@/api/review";
import { useDocumentRequirements } from "@/hooks/useReview";
import { formatFileSize, idDocumentLabel, saveBlob } from "@/lib/idDocuments";
import DocumentPreviewDialog from "@/widgets/review/DocumentPreviewDialog";

// The documents on a submitted application: the ID documents an Applicant
// Override worker uploaded (labelled "Primary ID (applicant)" and so on, and
// listed first), then the supporting documents the applicant sent. Each one
// downloads through the API (it needs the worker's token), then saves from an
// object URL under its original name, or opens in a preview. An ID document
// opens only for the AO, REVIEWER and ADMIN roles; the API says which the
// caller may download.

function describe(doc: ReviewAttachmentPayload): string {
  if (doc.idPerson && doc.idSlot) {
    const kind = doc.idTypeLabel ? `: ${doc.idTypeLabel}` : "";
    return `${idDocumentLabel(doc.idPerson, doc.idSlot)}${kind}`;
  }
  return doc.fileName;
}

// Shown inside a Download button while its download runs; React Aria's Button
// announces a pending state through it.
function Downloading() {
  return (
    <ProgressCircle isIndeterminate size="small" aria-label="Downloading" />
  );
}

// The browser leaves a button that is partly in view where it is when it takes
// focus, so the table scrolls it fully into its view.
function revealFocused(event: FocusEvent<HTMLDivElement>) {
  event.target.scrollIntoView({ block: "nearest", inline: "nearest" });
}

interface DownloadFailure {
  documentId: string;
  message: string;
}

export default function ReviewDocuments({
  applicationId,
}: Readonly<{ applicationId: string }>) {
  const { data, error, isPending } = useQuery({
    queryKey: ["review", "applications", applicationId, "attachments"],
    queryFn: () => listReviewAttachments(applicationId),
  });
  // Which of the form's document questions each file answers. Extra detail
  // only: the list still shows when this cannot be read.
  const { data: requirements } = useDocumentRequirements(applicationId);
  const questionLabels = new Map(
    requirements
      ?.filter((row) => row.questionKey)
      .flatMap((row) =>
        row.attachmentIds.map((id) => [id, plainText(row.label, undefined)]),
      ),
  );
  const [downloading, setDownloading] = useState<ReadonlySet<string>>(
    new Set(),
  );
  const [failed, setFailed] = useState<DownloadFailure | null>(null);
  const [previewing, setPreviewing] = useState<ReviewAttachmentPayload | null>(
    null,
  );

  async function download(doc: ReviewAttachmentPayload) {
    setDownloading((ids) => new Set(ids).add(doc.id));
    setFailed(null);
    try {
      saveBlob(
        await downloadReviewAttachment(applicationId, doc.id),
        doc.fileName,
      );
    } catch {
      setFailed({
        documentId: doc.id,
        message: `${doc.fileName} could not be downloaded. Try again.`,
      });
    } finally {
      setDownloading((ids) => {
        const rest = new Set(ids);
        rest.delete(doc.id);
        return rest;
      });
    }
  }

  // A failed download of this document was an earlier attempt; the new
  // preview fetches the document again.
  function openPreview(doc: ReviewAttachmentPayload) {
    setFailed((last) => (last?.documentId === doc.id ? null : last));
    setPreviewing(doc);
  }

  return (
    <section aria-labelledby="review-documents-heading">
      <h2 id="review-documents-heading">Supporting documents</h2>
      {isPending && <p>Loading documents…</p>}
      {error && (
        <p role="alert">
          The documents could not be loaded. Reload to try again.
        </p>
      )}
      {data && data.length === 0 && (
        <p>The applicant did not send any documents.</p>
      )}
      {data && data.length > 0 && (
        <div className={styles.scroller} onFocus={revealFocused}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Document</th>
                <th scope="col">Size</th>
                <th scope="col">Uploaded</th>
                <th scope="col">
                  <span className={styles.visuallyHidden}>Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.map((doc) => (
                <tr key={doc.id}>
                  <td>
                    {describe(doc)}
                    {questionLabels.has(doc.id) && (
                      <>
                        <br />
                        <span className={styles.fileName}>
                          {questionLabels.get(doc.id)}
                        </span>
                      </>
                    )}
                    {doc.idSlot && (
                      <>
                        <br />
                        <span className={styles.fileName}>{doc.fileName}</span>
                      </>
                    )}
                  </td>
                  <td>{formatFileSize(doc.sizeBytes)}</td>
                  <td>{new Date(doc.uploadedAt).toLocaleString()}</td>
                  <td>
                    {doc.canDownload === false ? (
                      <span className={styles.fileName}>
                        Needs the AO, reviewer or System administrator role
                      </span>
                    ) : (
                      <div className={styles.actions}>
                        <Button
                          variant="tertiary"
                          size="small"
                          aria-label={`Preview ${describe(doc)}`}
                          onPress={() => openPreview(doc)}
                        >
                          Preview
                        </Button>
                        <Button
                          variant="tertiary"
                          size="small"
                          isPending={downloading.has(doc.id)}
                          aria-label={`Download ${describe(doc)}`}
                          onPress={() => void download(doc)}
                        >
                          {downloading.has(doc.id) && <Downloading />}
                          Download
                        </Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {failed && <p role="alert">{failed.message}</p>}
      {previewing && (
        <DocumentPreviewDialog
          documentId={previewing.id}
          fileName={describe(previewing)}
          load={(signal) =>
            downloadReviewAttachment(applicationId, previewing.id, signal)
          }
          alternative={
            <Button
              variant="secondary"
              size="small"
              isPending={downloading.has(previewing.id)}
              onPress={() => void download(previewing)}
            >
              {downloading.has(previewing.id) && <Downloading />}
              Download {describe(previewing)}
            </Button>
          }
          onClose={() => setPreviewing(null)}
        >
          {/* The page's own message is hidden behind the dialog, so the one
              about this document is repeated here. */}
          {failed?.documentId === previewing.id && (
            <InlineAlert
              variant="danger"
              role="alert"
              description={failed.message}
            />
          )}
        </DocumentPreviewDialog>
      )}
    </section>
  );
}
