import type { PDFDocumentProxy } from "pdfjs-dist";
import {
  memo,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";

import styles from "./DocumentPreview.module.css";
import PageCanvas from "./PageCanvas";
import type { PageSize } from "./PdfPage";

interface PageThumbnailsProps {
  doc: PDFDocumentProxy;
  pageCount: number;
  /** Size at scale 1 assumed for every page; thumbnails are not re-laid out. */
  estimate: PageSize;
  /** The page shown in the preview, from 1. */
  current: number;
  onSelect: (page: number) => void;
}

/** Width a thumbnail is drawn at, in CSS pixels. */
export const THUMBNAIL_WIDTH = 64;

// Thumbnails are drawn only near the strip's view, a view's length ahead.
const DRAW_AHEAD = "100% 100%";

/** Moves `element` into its scrolling `container`'s view, by the least. */
function scrollIntoContainer(container: HTMLElement, element: HTMLElement) {
  const box = container.getBoundingClientRect();
  const item = element.getBoundingClientRect();
  if (item.top < box.top) container.scrollTop -= box.top - item.top;
  else if (item.bottom > box.bottom) container.scrollTop += item.bottom - box.bottom;
  if (item.left < box.left) container.scrollLeft -= box.left - item.left;
  else if (item.right > box.right) container.scrollLeft += item.right - box.right;
}

interface ThumbnailProps {
  doc: PDFDocumentProxy;
  number: number;
  height: number;
  visible: boolean;
}

// Memoised: scrolling the strip changes which thumbnails are visible, and
// only those redraw. A thumbnail that fails stays blank; the page itself may
// still show, so the preview is not failed.
const Thumbnail = memo(function Thumbnail({
  doc,
  number,
  height,
  visible,
}: Readonly<ThumbnailProps>) {
  const [failed, setFailed] = useState(false);
  return (
    <span
      className={styles.thumbnailFrame}
      style={{ width: THUMBNAIL_WIDTH, height }}
    >
      {!failed && (
        <PageCanvas
          doc={doc}
          number={number}
          width={THUMBNAIL_WIDTH}
          visible={visible}
          className={styles.canvas}
          onError={() => setFailed(true)}
        />
      )}
    </span>
  );
});

// A strip of page thumbnails, one tab stop; the arrow keys, Home and End move
// along it, and Enter or Space goes to the page.
export default function PageThumbnails({
  doc,
  pageCount,
  estimate,
  current,
  onSelect,
}: Readonly<PageThumbnailsProps>) {
  // The thumbnail the arrow keys reached, until the current page changes.
  const [moved, setMoved] = useState<{ page: number; from: number }>();
  const [visible, setVisible] = useState<ReadonlySet<number>>(new Set());
  const listRef = useRef<HTMLOListElement>(null);
  const buttons = useRef(new Map<number, HTMLButtonElement>());
  const tabStop = moved?.from === current ? moved.page : current;
  const height = Math.round((estimate.height * THUMBNAIL_WIDTH) / estimate.width);

  useEffect(() => {
    const root = listRef.current;
    if (!root) return;
    const observer = new IntersectionObserver(
      (entries) =>
        setVisible((before) => {
          const after = new Set(before);
          for (const { target, isIntersecting } of entries) {
            const page = Number((target as HTMLElement).dataset.thumbnail);
            if (isIntersecting) after.add(page);
            else after.delete(page);
          }
          return after;
        }),
      { root, rootMargin: DRAW_AHEAD },
    );
    for (const button of buttons.current.values()) observer.observe(button);
    return () => observer.disconnect();
  }, [pageCount]);

  // Follows the page as the reader scrolls the preview.
  useEffect(() => {
    const list = listRef.current;
    const button = buttons.current.get(current);
    if (list && button) scrollIntoContainer(list, button);
  }, [current]);

  function moveTo(page: number) {
    const target = Math.min(Math.max(page, 1), pageCount);
    setMoved({ page: target, from: current });
    const button = buttons.current.get(target);
    if (!button) return;
    button.focus();
    if (listRef.current) scrollIntoContainer(listRef.current, button);
  }

  function onKeyDown(event: KeyboardEvent<HTMLOListElement>) {
    const steps: Record<string, number> = {
      ArrowDown: tabStop + 1,
      ArrowRight: tabStop + 1,
      ArrowUp: tabStop - 1,
      ArrowLeft: tabStop - 1,
      Home: 1,
      End: pageCount,
    };
    if (!(event.key in steps)) return;
    event.preventDefault();
    moveTo(steps[event.key]);
  }

  return (
    <nav className={styles.thumbnails} aria-label="Pages">
      <ol ref={listRef} className={styles.thumbnailList} onKeyDown={onKeyDown}>
        {Array.from({ length: pageCount }, (_, i) => i + 1).map((number) => (
          <li key={number}>
            <button
              ref={(element) => {
                if (!element) return;
                buttons.current.set(number, element);
                return () => {
                  buttons.current.delete(number);
                };
              }}
              type="button"
              data-thumbnail={number}
              className={styles.thumbnail}
              aria-label={`Page ${number}`}
              aria-current={number === current ? "page" : undefined}
              tabIndex={number === tabStop ? 0 : -1}
              onClick={() => {
                setMoved(undefined);
                onSelect(number);
              }}
            >
              <Thumbnail
                doc={doc}
                number={number}
                height={height}
                visible={visible.has(number)}
              />
              <span className={styles.thumbnailNumber} aria-hidden="true">
                {number}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
