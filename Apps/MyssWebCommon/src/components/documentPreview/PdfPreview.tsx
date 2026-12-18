import { PasswordException, type PDFDocumentProxy } from "pdfjs-dist";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type Ref,
} from "react";

import styles from "./DocumentPreview.module.css";
import PageThumbnails from "./PageThumbnails";
import PdfPage, { type PageSize } from "./PdfPage";
import { openPdf } from "./pdfWorker";

export interface PdfPreviewHandle {
  /** Scrolls to a page, counted from 1; a number past either end is clamped. */
  showPage: (page: number) => void;
}

export type PdfFailure = "password" | "too-long" | "failed";

/** The most pages shown; a longer document is offered by the alternative only. */
export const MAX_PAGES = 1000;

interface PdfPreviewProps {
  data: Blob;
  fileName: string;
  /** Percent of the preview's width. */
  zoom: number;
  /** Called with the page most in view and the page count, when either changes. */
  onPageChange: (page: number, pageCount: number) => void;
  /** Called when a page that has been drawn has no text. */
  onNoText: () => void;
  onError: (failure: PdfFailure) => void;
  /** Shows a strip of page thumbnails when the document has more than one page. */
  thumbnails?: boolean;
  ref?: Ref<PdfPreviewHandle>;
}

interface Opened {
  doc: PDFDocumentProxy;
  firstPage: PageSize;
}

/** The page at the top of the view, and how far down it the view starts. */
interface Anchor {
  page: number;
  fraction: number;
}

// Pages are drawn only near the view, half a view's height ahead each way.
const DRAW_AHEAD = "50% 0px";

// Every page of a PDF, one under the other, in a focusable scroll region.
export default function PdfPreview({
  data,
  fileName,
  zoom,
  onPageChange,
  onNoText,
  onError,
  thumbnails = false,
  ref,
}: Readonly<PdfPreviewProps>) {
  const [opened, setOpened] = useState<Opened>();
  const [available, setAvailable] = useState(0);
  const [current, setCurrent] = useState(1);
  const [visible, setVisible] = useState<ReadonlySet<number>>(new Set());
  const viewportRef = useRef<HTMLDivElement>(null);
  const pagesRef = useRef<HTMLDivElement>(null);
  const pageElements = useRef(new Map<number, HTMLElement>());
  const shownPage = useRef(0);
  const anchor = useRef<Anchor>({ page: 1, fraction: 0 });

  function reportPage(page: number, pageCount: number) {
    if (page === shownPage.current) return;
    shownPage.current = page;
    setCurrent(page);
    onPageChange(page, pageCount);
  }

  const reportOpened = useEffectEvent((opening: Opened) => {
    if (opening.doc.numPages > MAX_PAGES) {
      onError("too-long");
      return;
    }
    setOpened(opening);
    reportPage(1, opening.doc.numPages);
  });
  const reportFailure = useEffectEvent((error: unknown) =>
    onError(error instanceof PasswordException ? "password" : "failed"),
  );

  useEffect(() => {
    const pdf = openPdf(data);
    let open = true;
    pdf.document
      .then(async (doc) => {
        const first = (await doc.getPage(1)).getViewport({ scale: 1 });
        if (open) {
          reportOpened({
            doc,
            firstPage: { width: first.width, height: first.height },
          });
        }
      })
      .catch((error: unknown) => {
        if (open) reportFailure(error);
      });
    return () => {
      open = false;
      pdf.close();
    };
  }, [data]);

  useEffect(() => {
    const pages = pagesRef.current;
    if (!pages) return;
    const observer = new ResizeObserver(([entry]) =>
      setAvailable(Math.floor(entry.contentRect.width)),
    );
    observer.observe(pages);
    return () => observer.disconnect();
  }, [opened]);

  const width = Math.floor((available * zoom) / 100);
  const pagesShown = opened !== undefined && width > 0;

  useEffect(() => {
    const root = viewportRef.current;
    if (!pagesShown || !root) return;
    const observer = new IntersectionObserver(
      (entries) =>
        setVisible((before) => {
          const after = new Set(before);
          for (const { target, isIntersecting } of entries) {
            const page = Number((target as HTMLElement).dataset.page);
            if (isIntersecting) after.add(page);
            else after.delete(page);
          }
          return after;
        }),
      { root, rootMargin: DRAW_AHEAD },
    );
    for (const element of pageElements.current.values()) {
      observer.observe(element);
    }
    return () => observer.disconnect();
  }, [pagesShown]);

  function pageTop(page: number): number {
    const element = pageElements.current.get(page);
    const first = pageElements.current.get(1);
    return element && first ? element.offsetTop - first.offsetTop : 0;
  }

  // Every page changes height with the width, so the view is moved back to
  // the same place in the same page.
  useLayoutEffect(() => {
    const view = viewportRef.current;
    const element = pageElements.current.get(anchor.current.page);
    if (!view || !element) return;
    view.scrollTop =
      pageTop(anchor.current.page) +
      anchor.current.fraction * element.offsetHeight;
  }, [width]);

  function anchorAt(top: number, pageCount: number): Anchor {
    let page = 1;
    while (page < pageCount && pageTop(page + 1) <= top) page++;
    const height = pageElements.current.get(page)?.offsetHeight || 1;
    return { page, fraction: Math.min((top - pageTop(page)) / height, 1) };
  }

  // The page that takes up the most height in the view; on a tie, the page
  // already shown, then the first.
  function pageMostInView(pageCount: number): number {
    const view = viewportRef.current;
    if (!view) return 1;
    const top = view.scrollTop;
    const bottom = top + view.clientHeight;
    let most = 1;
    let mostShown = 0;
    for (let page = 1; page <= pageCount; page++) {
      const element = pageElements.current.get(page);
      if (!element) continue;
      const shown =
        Math.min(bottom, element.offsetTop + element.offsetHeight) -
        Math.max(top, element.offsetTop);
      const keepsShownPage = shown === mostShown && page === shownPage.current;
      if (shown > mostShown || keepsShownPage) {
        most = page;
        mostShown = shown;
      }
    }
    return most;
  }

  function onScroll() {
    const view = viewportRef.current;
    if (!opened || !view) return;
    const pageCount = opened.doc.numPages;
    anchor.current = anchorAt(view.scrollTop, pageCount);
    reportPage(pageMostInView(pageCount), pageCount);
  }

  function showPage(page: number) {
    const view = viewportRef.current;
    if (!opened || !view) return;
    const target = Math.min(Math.max(page, 1), opened.doc.numPages);
    // Set here, not left to the scroll event: a document that fits in the
    // view does not scroll, and a zoom may come before the event does.
    anchor.current = { page: target, fraction: 0 };
    reportPage(target, opened.doc.numPages);
    view.scrollTop = pageTop(target);
  }

  useImperativeHandle(ref, () => ({ showPage }));

  // One function for every page, so a memoised page is not redrawn for a new one.
  const registerPage = useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    const page = Number(element.dataset.page);
    pageElements.current.set(page, element);
    return () => {
      pageElements.current.delete(page);
    };
  }, []);

  const failPage = useCallback(() => onError("failed"), [onError]);

  const viewport = (
    <div
      ref={viewportRef}
      className={styles.viewport}
      role="region"
      aria-label={fileName}
      tabIndex={0}
      onScroll={onScroll}
    >
      {opened ? (
        <div ref={pagesRef} className={styles.pages}>
          {pagesShown &&
            Array.from({ length: opened.doc.numPages }, (_, i) => i + 1).map(
              (number) => (
                <PdfPage
                  key={number}
                  ref={registerPage}
                  doc={opened.doc}
                  number={number}
                  width={width}
                  estimate={opened.firstPage}
                  visible={visible.has(number)}
                  onNoText={onNoText}
                  onError={failPage}
                />
              ),
            )}
        </div>
      ) : (
        <output className={styles.message}>Loading preview…</output>
      )}
    </div>
  );

  if (!thumbnails) return viewport;
  // Always wrapped when asked for, so the scroll region is not remounted
  // once the document opens.
  return (
    <div className={styles.pdfLayout}>
      {opened && opened.doc.numPages > 1 && (
        <PageThumbnails
          doc={opened.doc}
          pageCount={opened.doc.numPages}
          estimate={opened.firstPage}
          current={current}
          onSelect={showPage}
        />
      )}
      {viewport}
    </div>
  );
}
