import {
  Button,
  InlineAlert,
  ProgressCircle,
} from "@bcgov/design-system-react-components";
import { useQuery } from "@tanstack/react-query";
import { useState, type FocusEvent } from "react";

import styles from "./ReviewDocuments.module.css";
import {
  downloadReviewAttachment,
  listReviewAttachments,
  type ReviewAttachmentPayload,
} from "@/api/review";
import DocumentPreviewDialog from "@/widgets/review/DocumentPreviewDialog";

// The supporting documents the applicant sent with a submitted application.
// Each one downloads through the API (it needs the worker's token), then
// saves from an object URL under its original name, or opens in a preview.

function formatSize(sizeBytes: number): string {
  if (sizeBytes < 1024) return `${sizeBytes} bytes`;
  if (sizeBytes < 1024 * 1024) return `${Math.round(sizeBytes / 1024)} KB`;
  return `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`;
}

function save(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  // After the click has handed the URL to the download.
  setTimeout(() => URL.revokeObjectURL(url), 0);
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
      save(await downloadReviewAttachment(applicationId, doc.id), doc.fileName);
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
                  <td>{doc.fileName}</td>
                  <td>{formatSize(doc.sizeBytes)}</td>
                  <td>{new Date(doc.uploadedAt).toLocaleString()}</td>
                  <td>
                    <div className={styles.actions}>
                      <Button
                        variant="tertiary"
                        size="small"
                        aria-label={`Preview ${doc.fileName}`}
                        onPress={() => openPreview(doc)}
                      >
                        Preview
                      </Button>
                      <Button
                        variant="tertiary"
                        size="small"
                        isPending={downloading.has(doc.id)}
                        aria-label={`Download ${doc.fileName}`}
                        onPress={() => void download(doc)}
                      >
                        {downloading.has(doc.id) && <Downloading />}
                        Download
                      </Button>
                    </div>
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
          fileName={previewing.fileName}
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
              Download {previewing.fileName}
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
