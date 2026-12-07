import { Dialog, Heading, Modal } from "@bcgov/design-system-react-components";
import { DocumentPreview } from "@myss/web-common/components";
import type { ReactNode } from "react";

import styles from "./DocumentPreviewDialog.module.css";

type DocumentPreviewDialogProps = Readonly<{
  documentId: string;
  fileName: string;
  /** Fetches the document; the signal is aborted if the dialog closes first. */
  load: (signal: AbortSignal) => Promise<Blob>;
  /** Offered when the document cannot be shown, such as a Download button. */
  alternative: ReactNode;
  onClose: () => void;
  /** Shown under the preview, such as a failed download's message. */
  children?: ReactNode;
}>;

/**
 * One supporting document in a dialog over the review page. Escape and the
 * preview's Close button close it, and focus returns to the control that
 * opened it.
 */
export default function DocumentPreviewDialog({
  documentId,
  fileName,
  load,
  alternative,
  onClose,
  children,
}: DocumentPreviewDialogProps) {
  return (
    <Modal
      isOpen
      isDismissable
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog isCloseable={false}>
        <div className={styles.content}>
          <Heading slot="title" level={2} className={styles.title}>
            Preview of {fileName}
          </Heading>
          <div className={styles.preview}>
            <DocumentPreview
              key={documentId}
              fileName={fileName}
              load={load}
              onClose={onClose}
              alternative={alternative}
            />
          </div>
          {children}
        </div>
      </Dialog>
    </Modal>
  );
}
