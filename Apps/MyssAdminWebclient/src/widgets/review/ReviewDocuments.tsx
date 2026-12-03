import { Button } from "@bcgov/design-system-react-components";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import styles from "./ReviewDocuments.module.css";
import {
  downloadReviewAttachment,
  listReviewAttachments,
  type ReviewAttachmentPayload,
} from "@/api/review";
import { formatFileSize, idDocumentLabel, saveBlob } from "@/lib/idDocuments";

// The documents on a submitted application: the ID documents an Applicant
// Override worker uploaded (labelled "Primary ID (applicant)" and so on, and
// listed first), then the supporting documents the applicant sent. Each one
// downloads through the API (it needs the worker's token), then saves from an
// object URL under its original name. An ID document opens only for the AO and
// REVIEWER roles; the API says which the caller may download.

function describe(doc: ReviewAttachmentPayload): string {
  if (doc.idPerson && doc.idSlot) {
    const kind = doc.idTypeLabel ? `: ${doc.idTypeLabel}` : "";
    return `${idDocumentLabel(doc.idPerson, doc.idSlot)}${kind}`;
  }
  return doc.fileName;
}

export default function ReviewDocuments({
  applicationId,
}: Readonly<{ applicationId: string }>) {
  const { data, error, isPending } = useQuery({
    queryKey: ["review", "applications", applicationId, "attachments"],
    queryFn: () => listReviewAttachments(applicationId),
  });
  const [downloading, setDownloading] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  async function download(doc: ReviewAttachmentPayload) {
    setDownloading(doc.id);
    setFailed(null);
    try {
      saveBlob(
        await downloadReviewAttachment(applicationId, doc.id),
        doc.fileName,
      );
    } catch {
      setFailed(`${doc.fileName} could not be downloaded. Try again.`);
    } finally {
      setDownloading(null);
    }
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
                      Needs the AO or reviewer role
                    </span>
                  ) : (
                    <Button
                      variant="tertiary"
                      size="small"
                      isPending={downloading === doc.id}
                      aria-label={`Download ${describe(doc)}`}
                      onPress={() => void download(doc)}
                    >
                      Download
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {failed && <p role="alert">{failed}</p>}
    </section>
  );
}
