import {
  RenderingCancelledException,
  type PDFDocumentProxy,
  type PDFPageProxy,
} from "pdfjs-dist";
import { memo, useEffect, useEffectEvent, useRef, useState } from "react";

import { pixelRatio } from "./canvasSize";

interface PageCanvasProps {
  doc: PDFDocumentProxy;
  /** From 1. */
  number: number;
  /** Width drawn, in CSS pixels; the caller's CSS sizes the canvas on screen. */
  width: number;
  /** Near enough to the view to be drawn. A page out of view is cleared. */
  visible: boolean;
  className?: string;
  /** Called once the page has been drawn. */
  onDrawn?: () => void;
  onError: () => void;
}

// A page drawn as a picture only, with no text layer: for thumbnails. It is
// drawn only in pdf.js's renderer worker, as PdfPage's pages are.
function PageCanvas({
  doc,
  number,
  width,
  visible,
  className,
  onDrawn,
  onError,
}: Readonly<PageCanvasProps>) {
  const [page, setPage] = useState<PDFPageProxy>();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reportDrawn = useEffectEvent(() => onDrawn?.());
  const reportError = useEffectEvent(() => onError());

  useEffect(() => {
    if (!visible || page) return;
    let current = true;
    doc.getPage(number).then(
      (loaded) => {
        if (current) setPage(loaded);
      },
      () => {
        if (current) reportError();
      },
    );
    return () => {
      current = false;
    };
  }, [doc, number, visible, page]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!page || !canvas) return;
    if (!visible) {
      // Releases the page's decoded images and drawing commands.
      page.cleanup();
      return;
    }
    const viewport = page.getViewport({
      scale: width / page.getViewport({ scale: 1 }).width,
    });
    const ratio = pixelRatio(viewport.width, viewport.height);
    canvas.width = Math.floor(viewport.width * ratio);
    canvas.height = Math.floor(viewport.height * ratio);
    const task = page.render({
      canvas,
      viewport: page.getViewport({ scale: viewport.scale * ratio }),
    });
    // Refused rather than drawn in the page; see PdfPage.
    task.onContinue = (proceed: () => void) => {
      if (task.isWorkerRendering) {
        proceed();
      } else {
        task.cancel();
        reportError();
      }
    };
    task.promise.then(
      () => reportDrawn(),
      (error: unknown) => {
        if (!(error instanceof RenderingCancelledException)) reportError();
      },
    );
    return () => {
      task.cancel();
      // Releases the drawing's memory.
      canvas.width = 0;
      canvas.height = 0;
    };
  }, [page, visible, width]);

  // Empty until drawn, not the 300 by 150 a canvas starts at.
  return (
    <canvas
      ref={canvasRef}
      className={className}
      width={0}
      height={0}
      aria-hidden="true"
    />
  );
}

export default memo(PageCanvas);
