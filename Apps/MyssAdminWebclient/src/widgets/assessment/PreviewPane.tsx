import { Button, InlineAlert } from "@bcgov/design-system-react-components";
import { DocumentPreview } from "@myss/web-common/components";
import { useState } from "react";

import styles from "./PreviewPane.module.css";
import type { ReviewAttachmentPayload } from "@/api/review";
import Downloading from "@/components/Downloading";
import { saveBlob } from "@/lib/idDocuments";
import { describeDocument } from "@/lib/reviewDocuments";

/**
 * The selected document beside the section, with page thumbnails for a PDF.
 * When it cannot be shown, the worker can download it. Close deselects it.
 */
export default function PreviewPane({
  document: doc,
  loadDocument,
  onClose,
}: Readonly<{
  document: ReviewAttachmentPayload;
  /** Fetches the document through the case's shared cache. */
  loadDocument: (signal?: AbortSignal) => Promise<Blob>;
  onClose: () => void;
}>) {
  const name = describeDocument(doc);
  const [downloading, setDownloading] = useState(false);
  const [failed, setFailed] = useState(false);

  async function download() {
    setDownloading(true);
    setFailed(false);
    try {
      saveBlob(await loadDocument(), doc.fileName);
    } catch {
      setFailed(true);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <section
      aria-labelledby="assessment-preview-heading"
      className={styles.host}
    >
      <h2 id="assessment-preview-heading" className={styles.heading}>
        Preview of {name}
      </h2>
      <div className={styles.preview}>
        <DocumentPreview
          key={doc.id}
          fileName={name}
          pageThumbnails
          load={loadDocument}
          onClose={onClose}
          alternative={
            <Button
              variant="secondary"
              size="small"
              isPending={downloading}
              onPress={() => void download()}
            >
              {downloading && <Downloading />}
              Download {name}
            </Button>
          }
        />
      </div>
      {failed && (
        <InlineAlert
          variant="danger"
          role="alert"
          description={`${name} could not be downloaded. Try again.`}
        />
      )}
    </section>
  );
}
