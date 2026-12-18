import { lazy, Suspense, useEffect, useEffectEvent, useRef, useState } from "react";

import styles from "./DocumentThumbnail.module.css";
import { previewKindOf } from "./previewKind";
import ViewerBoundary from "./ViewerBoundary";

// pdf.js is downloaded only when a PDF's thumbnail is drawn. Marked pure, so
// that an app that never shows one leaves pdf.js out of its build.
const PdfFirstPage = /* @__PURE__ */ lazy(() => import("./PdfFirstPage"));

export interface DocumentThumbnailProps {
  /** The document's name. Not shown; kept for the caller's own label. */
  fileName: string;
  /**
   * Fetches the document, at most once, when the thumbnail comes near the
   * view. The signal is aborted if the thumbnail is removed first.
   */
  load: (signal: AbortSignal) => Promise<Blob>;
  /** Sizes the thumbnail; the picture fits inside. */
  className?: string;
}

type Shown =
  | { status: "waiting" }
  | { status: "image"; url: string }
  | { status: "pdf"; data: Blob }
  | { status: "none" };

// Loaded a little before it scrolls into view.
const LOAD_AHEAD = "200px";

/**
 * A small picture of a document: a PDF's first page, or the image itself.
 * It is hidden from assistive technology: the caller wraps it in a control
 * with its own label. Files that cannot be shown read "No preview".
 */
export default function DocumentThumbnail({
  fileName,
  load,
  className,
}: Readonly<DocumentThumbnailProps>) {
  const [near, setNear] = useState(false);
  const [shown, setShown] = useState<Shown>({ status: "waiting" });
  const boxRef = useRef<HTMLDivElement>(null);
  // An effect event, so a re-render with a new function does not fetch again.
  const fetchDocument = useEffectEvent((signal: AbortSignal) => load(signal));

  useEffect(() => {
    const box = boxRef.current;
    if (!box || near) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          setNear(true);
        }
      },
      { rootMargin: LOAD_AHEAD },
    );
    observer.observe(box);
    return () => observer.disconnect();
  }, [near]);

  useEffect(() => {
    if (!near) return;
    const controller = new AbortController();
    const { signal } = controller;
    let url: string | undefined;
    // The executor turns a load that throws synchronously into a rejection.
    new Promise<Blob>((resolve) => resolve(fetchDocument(signal)))
      .then(async (blob) => {
        const type = await previewKindOf(blob);
        if (signal.aborted) return;
        if (type.kind === "image") {
          url = URL.createObjectURL(new Blob([blob], { type: type.contentType }));
          setShown({ status: "image", url });
        } else if (type.kind === "pdf") {
          setShown({ status: "pdf", data: blob });
        } else {
          setShown({ status: "none" });
        }
      })
      .catch(() => {
        if (!signal.aborted) setShown({ status: "none" });
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [near]);

  const fail = () => setShown({ status: "none" });

  function picture() {
    switch (shown.status) {
      case "waiting":
        return <span className={styles.placeholder} data-state="loading" />;
      case "none":
        return <span className={styles.none}>No preview</span>;
      case "image":
        return (
          <img className={styles.picture} src={shown.url} alt="" onError={fail} />
        );
      case "pdf":
        return (
          <ViewerBoundary onError={fail}>
            <Suspense
              fallback={<span className={styles.placeholder} data-state="loading" />}
            >
              <PdfFirstPage data={shown.data} onError={fail} />
            </Suspense>
          </ViewerBoundary>
        );
    }
  }

  return (
    <div
      ref={boxRef}
      className={className ? `${styles.thumbnail} ${className}` : styles.thumbnail}
      data-file-name={fileName}
      aria-hidden="true"
    >
      {picture()}
    </div>
  );
}
