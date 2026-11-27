import {
  AbortException,
  RenderingCancelledException,
  TextLayer,
  type PDFDocumentProxy,
  type PDFPageProxy,
} from "pdfjs-dist";
import {
  memo,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type CSSProperties,
  type Ref,
} from "react";

import styles from "./DocumentPreview.module.css";

// Bound the memory one page can take, however large it is drawn; the side is
// the largest canvas browsers allow.
const MAX_CANVAS_PIXELS = 2 ** 24;
const MAX_CANVAS_SIDE = 32_767;

export interface PageSize {
  width: number;
  height: number;
}

interface PdfPageProps {
  doc: PDFDocumentProxy;
  /** From 1. */
  number: number;
  /** Width on screen in CSS pixels. */
  width: number;
  /** Size at scale 1 assumed until this page has been read. */
  estimate: PageSize;
  /** Near enough to the view to be drawn. A page out of view is cleared. */
  visible: boolean;
  onNoText: () => void;
  onError: () => void;
  ref: Ref<HTMLDivElement>;
}

function hasText(strings: string[]): boolean {
  return strings.some((text) => text.trim() !== "");
}

function pixelRatio(width: number, height: number): number {
  return Math.min(
    window.devicePixelRatio,
    Math.sqrt(MAX_CANVAS_PIXELS / (width * height)),
    MAX_CANVAS_SIDE / width,
    MAX_CANVAS_SIDE / height,
  );
}

// One page: a canvas with pdf.js's text layer over it, so that the text can be
// selected and read by a screen reader. The text stays once it is built, so
// pages already seen can be read without scrolling back to them.
function PdfPage({
  doc,
  number,
  width,
  estimate,
  visible,
  onNoText,
  onError,
  ref,
}: Readonly<PdfPageProps>) {
  const [page, setPage] = useState<PDFPageProxy>();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const reportNoText = useEffectEvent(() => onNoText());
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
    // pdf.js draws in the page when its renderer worker is unavailable or has
    // failed, which a hostile file could cause; the page is refused instead,
    // before any of the file's drawing runs.
    task.onContinue = (proceed: () => void) => {
      if (task.isWorkerRendering) {
        proceed();
      } else {
        task.cancel();
        reportError();
      }
    };
    task.promise.catch((error: unknown) => {
      if (!(error instanceof RenderingCancelledException)) reportError();
    });
    return () => {
      task.cancel();
      // Releases the drawing's memory.
      canvas.width = 0;
      canvas.height = 0;
    };
  }, [page, visible, width]);

  // The text layer is sized by the --total-scale-factor set below, so a zoom
  // does not rebuild it.
  useEffect(() => {
    const container = textRef.current;
    if (!page || !container) return;
    const textLayer = new TextLayer({
      textContentSource: page.streamTextContent(),
      container,
      viewport: page.getViewport({ scale: 1 }),
    });
    textLayer.render().then(
      () => {
        if (!hasText(textLayer.textContentItemsStr)) reportNoText();
      },
      (error: unknown) => {
        // Text that cannot be read is, for a screen reader, no text.
        if (!(error instanceof AbortException)) reportNoText();
      },
    );
    return () => {
      textLayer.cancel();
      container.replaceChildren();
    };
  }, [page]);

  const natural = page?.getViewport({ scale: 1 }) ?? estimate;
  const scale = width / natural.width;
  const style = {
    width,
    height: Math.floor(natural.height * scale),
    "--total-scale-factor": scale * (page?.userUnit ?? 1),
  } as CSSProperties;

  return (
    <div ref={ref} data-page={number} className={styles.page} style={style}>
      <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />
      <div ref={textRef} className={styles.textLayer} />
    </div>
  );
}

// Memoised: scrolling changes which pages are visible, and only those redraw.
export default memo(PdfPage);
