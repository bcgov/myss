import type { PDFDocumentProxy } from "pdfjs-dist";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import styles from "./DocumentThumbnail.module.css";
import PageCanvas from "./PageCanvas";
import { openPdf } from "./pdfWorker";
import { requestThumbnailSlot } from "./thumbnailSlots";

/** Width a document's thumbnail is drawn at, in CSS pixels. */
const DRAWN_WIDTH = 240;

interface PdfFirstPageProps {
  data: Blob;
  /** Called when the document cannot be read or drawn, or has a password. */
  onError: () => void;
}

// A PDF's first page as a picture. Only a few thumbnails open a PDF at once
// (thumbnailSlots.ts): this one waits for a slot, and gives it back when the
// page is drawn, when it fails, or when it unmounts. The document, and its
// workers, are closed as soon as the page has been drawn: the canvas keeps
// the picture.
export default function PdfFirstPage({
  data,
  onError,
}: Readonly<PdfFirstPageProps>) {
  const [doc, setDoc] = useState<PDFDocumentProxy>();
  const [granted, setGranted] = useState(false);
  const close = useRef<() => void>(undefined);
  const release = useRef<() => void>(undefined);
  const reportError = useEffectEvent(() => {
    release.current?.();
    onError();
  });

  useEffect(() => {
    const done = requestThumbnailSlot(() => setGranted(true));
    release.current = done;
    return done;
  }, [data]);

  useEffect(() => {
    if (!granted) return;
    const pdf = openPdf(data);
    let open = true;
    close.current = () => {
      if (!open) return;
      open = false;
      pdf.close();
    };
    pdf.document.then(
      (opened) => {
        if (open) setDoc(opened);
      },
      () => {
        if (open) reportError();
      },
    );
    return () => close.current?.();
  }, [data, granted]);

  function drawn() {
    close.current?.();
    release.current?.();
  }

  function failed() {
    release.current?.();
    onError();
  }

  if (!doc) return null;
  return (
    <PageCanvas
      doc={doc}
      number={1}
      width={DRAWN_WIDTH}
      visible
      className={styles.picture}
      onDrawn={drawn}
      onError={failed}
    />
  );
}
