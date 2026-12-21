import { ToggleButton } from "@bcgov/design-system-react-components";
import { DocumentThumbnail } from "@myss/web-common/components";
import { useState, type ReactNode } from "react";

import toggles from "./toggles.module.css";
import styles from "./AttachedFilesPane.module.css";
import { formatWhen } from "./labels";
import type { ReviewAttachmentPayload } from "@/api/review";
import {
  useDocumentRequirements,
  useReviewAttachments,
} from "@/hooks/useReview";
import {
  describeDocument,
  documentCategory,
  documentQuestionLabels,
} from "@/lib/reviewDocuments";

// Every document on the case, whichever section is shown: as a list with
// title, category and upload date (the default, since a thumbnail downloads
// the file and an ID document's download is recorded), or as a grid of
// thumbnails. Selecting one opens it in the preview beside the section. A
// file the worker may not open (an ID document without the AO or reviewer
// role) has no thumbnail and cannot be selected, and says why.

const NO_PERMISSION = "Needs the AO or reviewer role to open";

type Layout = "list" | "grid";

export default function AttachedFilesPane({
  applicationId,
  selectedId,
  onSelect,
  loadDocument,
}: Readonly<{
  applicationId: string;
  selectedId: string | null;
  onSelect: (doc: ReviewAttachmentPayload) => void;
  /** Fetches a document through the case's shared cache. */
  loadDocument: (documentId: string, signal: AbortSignal) => Promise<Blob>;
}>) {
  const { data, error, isPending } = useReviewAttachments(applicationId);
  const { data: requirements } = useDocumentRequirements(applicationId);
  const questionLabels = documentQuestionLabels(requirements);
  const [layout, setLayout] = useState<Layout>("list");

  function selectButton(doc: ReviewAttachmentPayload, content: ReactNode) {
    const isSelected = doc.id === selectedId;
    return (
      <button
        type="button"
        className={styles.select}
        aria-label={`Preview ${describeDocument(doc)}`}
        aria-current={isSelected ? "true" : undefined}
        data-document-id={doc.id}
        onClick={() => onSelect(doc)}
      >
        {content}
      </button>
    );
  }

  return (
    <section aria-labelledby="assessment-files-heading" className={styles.host}>
      <div className={styles.header}>
        <h2 id="assessment-files-heading" className={styles.heading}>
          Attached files
        </h2>
        <div
          role="group"
          aria-label="Show files as"
          className={`${styles.layout} ${toggles.toggles}`}
        >
          <ToggleButton
            size="small"
            isSelected={layout === "list"}
            onChange={() => setLayout("list")}
          >
            List
          </ToggleButton>
          <ToggleButton
            size="small"
            isSelected={layout === "grid"}
            onChange={() => setLayout("grid")}
          >
            Thumbnails
          </ToggleButton>
        </div>
      </div>
      {isPending && <p>Loading documents…</p>}
      {error && (
        <p role="alert">
          The documents could not be loaded. Reload to try again.
        </p>
      )}
      {data && data.length === 0 && <p>There are no documents on this case.</p>}
      {data && data.length > 0 && layout === "list" && (
        <div className={styles.scroller}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Title</th>
                <th scope="col">Category</th>
                <th scope="col">Uploaded</th>
              </tr>
            </thead>
            <tbody>
              {data.map((doc) => (
                <tr key={doc.id}>
                  <td>
                    {doc.canDownload === false ? (
                      <>
                        {doc.fileName}
                        <br />
                        <span className={styles.note}>{NO_PERMISSION}</span>
                      </>
                    ) : (
                      selectButton(
                        doc,
                        <>
                          <span className={styles.link}>{doc.fileName}</span>
                          {doc.id === selectedId && (
                            <span className={styles.note}> (in preview)</span>
                          )}
                        </>,
                      )
                    )}
                  </td>
                  <td>{documentCategory(doc, questionLabels)}</td>
                  <td>{formatWhen(doc.uploadedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && data.length > 0 && layout === "grid" && (
        <ul className={styles.grid}>
          {data.map((doc) => (
            <li key={doc.id} className={styles.tile}>
              {doc.canDownload === false ? (
                <div className={styles.blocked}>
                  <span>{doc.fileName}</span>
                  <span className={styles.note}>{NO_PERMISSION}</span>
                </div>
              ) : (
                selectButton(
                  doc,
                  <>
                    <DocumentThumbnail
                      fileName={doc.fileName}
                      className={styles.thumbnail}
                      load={(signal) => loadDocument(doc.id, signal)}
                    />
                    <span className={styles.caption}>
                      {doc.fileName}
                      {doc.id === selectedId && " (in preview)"}
                    </span>
                  </>,
                )
              )}
              <span className={styles.note}>
                {documentCategory(doc, questionLabels)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
