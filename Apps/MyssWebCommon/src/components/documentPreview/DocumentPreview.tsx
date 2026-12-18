import { InlineAlert } from "@bcgov/design-system-react-components";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactNode,
} from "react";

import styles from "./DocumentPreview.module.css";
import ImagePreview from "./ImagePreview";
import type { PdfFailure, PdfPreviewHandle } from "./PdfPreview";
import PreviewToolbar, { type PagePosition } from "./PreviewToolbar";
import { previewKindOf } from "./previewKind";
import ViewerBoundary from "./ViewerBoundary";
import { FIT_WIDTH } from "./zoom";

// pdf.js is downloaded only when a PDF is opened. Marked pure, so that an app
// that never shows a preview leaves pdf.js out of its build.
const PdfPreview = /* @__PURE__ */ lazy(() => import("./PdfPreview"));

/**
 * One document's preview. It loads its document once, so give each document
 * its own `key`: a mounted preview keeps showing what it first loaded.
 */
export interface DocumentPreviewProps {
  /** The document's name, used in labels and messages. */
  fileName: string;
  /** Fetches the document. The signal is aborted if the preview closes first. */
  load: (signal: AbortSignal) => Promise<Blob>;
  /** Called by the Close button. */
  onClose: () => void;
  /** Another way to get the document, offered when it cannot be shown. */
  alternative?: ReactNode;
  /**
   * Shows a strip of page thumbnails beside a PDF of more than one page. The
   * strip moves above the pages when the preview is narrow.
   */
  pageThumbnails?: boolean;
}

type Shown =
  | { status: "loading" }
  | { status: "image"; url: string }
  | { status: "pdf"; data: Blob }
  | { status: "unsupported" }
  | { status: "protected" }
  | { status: "too-long" }
  | { status: "too-large" }
  | { status: "failed" };

const loadingMessage = (
  <output className={styles.message}>Loading preview…</output>
);

export default function DocumentPreview({
  fileName,
  load,
  onClose,
  alternative,
  pageThumbnails = false,
}: Readonly<DocumentPreviewProps>) {
  const [shown, setShown] = useState<Shown>({ status: "loading" });
  const [zoom, setZoom] = useState(FIT_WIDTH);
  const [pages, setPages] = useState<PagePosition>();
  const [noText, setNoText] = useState(false);
  const pdf = useRef<PdfPreviewHandle>(null);
  // An effect event, so a re-render with a new function does not fetch again.
  const fetchDocument = useEffectEvent((signal: AbortSignal) => load(signal));

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let url: string | undefined;
    // The executor turns a load that throws synchronously into a rejection.
    new Promise<Blob>((resolve) => resolve(fetchDocument(signal)))
      .then(async (blob) => {
        const type = await previewKindOf(blob);
        if (signal.aborted) return;
        if (type.kind === "image") {
          url = URL.createObjectURL(
            new Blob([blob], { type: type.contentType }),
          );
          setShown({ status: "image", url });
        } else if (type.kind === "pdf") {
          setShown({ status: "pdf", data: blob });
        } else {
          setShown({ status: type.kind });
        }
      })
      .catch(() => {
        if (!signal.aborted) setShown({ status: "failed" });
      });
    return () => {
      controller.abort();
      // Also releases an image that was created but never shown.
      if (url) URL.revokeObjectURL(url);
    };
  }, []);

  // Releases the image as soon as it is no longer shown, not only on close.
  const imageUrl = shown.status === "image" ? shown.url : undefined;
  useEffect(() => {
    if (!imageUrl) return;
    return () => URL.revokeObjectURL(imageUrl);
  }, [imageUrl]);

  function fail() {
    setShown({ status: "failed" });
  }

  // Stable, so that pdf pages, which are memoised, are not redrawn when the
  // page indicator changes.
  const failPdf = useCallback((failure: PdfFailure) => {
    setShown({ status: failure === "password" ? "protected" : failure });
  }, []);
  const showPagePosition = useCallback(
    (current: number, count: number) => setPages({ current, count }),
    [],
  );
  const showNoTextNotice = useCallback(() => setNoText(true), []);

  function notice(description: string): ReactNode {
    return (
      <InlineAlert
        variant="info"
        role="status"
        description={description}
        buttons={alternative}
      />
    );
  }

  function body(): ReactNode {
    switch (shown.status) {
      case "loading":
        return loadingMessage;
      case "unsupported":
        return notice(`A preview is not available for ${fileName}.`);
      case "protected":
        return notice(
          `${fileName} is protected by a password, so a preview is not available.`,
        );
      case "too-long":
        return notice(`${fileName} has too many pages to preview.`);
      case "too-large":
        return notice(`${fileName} is too large to preview.`);
      case "failed":
        return (
          <InlineAlert
            variant="danger"
            role="alert"
            description={`The preview of ${fileName} could not be loaded.`}
            buttons={alternative}
          />
        );
      case "image":
        return (
          <ViewerBoundary onError={fail}>
            <ImagePreview
              url={shown.url}
              fileName={fileName}
              zoom={zoom}
              onError={fail}
            />
          </ViewerBoundary>
        );
      case "pdf":
        return (
          <>
            {noText &&
              notice(
                `Part of ${fileName} has no text, so a screen reader cannot read all of it.`,
              )}
            <ViewerBoundary onError={fail}>
              <Suspense fallback={loadingMessage}>
                <PdfPreview
                  ref={pdf}
                  data={shown.data}
                  fileName={fileName}
                  zoom={zoom}
                  onPageChange={showPagePosition}
                  onNoText={showNoTextNotice}
                  onError={failPdf}
                  thumbnails={pageThumbnails}
                />
              </Suspense>
            </ViewerBoundary>
          </>
        );
    }
  }

  const pdfShown = shown.status === "pdf" && pages !== undefined;

  return (
    <div
      className={
        pageThumbnails ? `${styles.preview} ${styles.sized}` : styles.preview
      }
    >
      <PreviewToolbar
        zoom={shown.status === "image" || pdfShown ? zoom : undefined}
        onZoomChange={setZoom}
        pages={pdfShown ? pages : undefined}
        onPageChange={(page) => pdf.current?.showPage(page)}
        onClose={onClose}
      />
      {body()}
    </div>
  );
}
