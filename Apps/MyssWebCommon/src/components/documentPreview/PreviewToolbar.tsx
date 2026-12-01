import {
  Button,
  ButtonGroup,
  SvgChevronLeftIcon,
  SvgChevronRightIcon,
  SvgCloseIcon,
  SvgMinusIcon,
  SvgPlusIcon,
} from "@bcgov/design-system-react-components";

import styles from "./DocumentPreview.module.css";
import { FIT_WIDTH, zoomIn, zoomOut } from "./zoom";

export interface PagePosition {
  /** From 1. */
  current: number;
  count: number;
}

interface PreviewToolbarProps {
  /** Percent of the preview's width; omitted while nothing is shown. */
  zoom?: number;
  onZoomChange: (zoom: number) => void;
  /** Omitted for a document without pages. */
  pages?: PagePosition;
  onPageChange: (page: number) => void;
  onClose: () => void;
}

// Buttons stay enabled at the limits: disabling the button that has focus
// would drop keyboard focus to the page. Next page on the last page does
// nothing, so that it never moves the view back up to that page's top.
export default function PreviewToolbar({
  zoom,
  onZoomChange,
  pages,
  onPageChange,
  onClose,
}: Readonly<PreviewToolbarProps>) {
  return (
    <div className={styles.toolbar}>
      {zoom !== undefined && (
        <ButtonGroup ariaLabel="Zoom">
          <Button
            variant="tertiary"
            size="small"
            isIconButton
            aria-label="Zoom out"
            onPress={() => onZoomChange(zoomOut(zoom))}
          >
            <SvgMinusIcon />
          </Button>
          <output className={styles.readout}>
            <span className={styles.visuallyHidden}>Zoom </span>
            {zoom}%
          </output>
          <Button
            variant="tertiary"
            size="small"
            isIconButton
            aria-label="Zoom in"
            onPress={() => onZoomChange(zoomIn(zoom))}
          >
            <SvgPlusIcon />
          </Button>
          <Button
            variant="tertiary"
            size="small"
            onPress={() => onZoomChange(FIT_WIDTH)}
          >
            Fit to width
          </Button>
        </ButtonGroup>
      )}
      {pages && (
        <ButtonGroup ariaLabel="Pages">
          <Button
            variant="tertiary"
            size="small"
            isIconButton
            aria-label="Previous page"
            onPress={() => onPageChange(Math.max(pages.current - 1, 1))}
          >
            <SvgChevronLeftIcon />
          </Button>
          <output className={styles.readout}>
            Page {pages.current} of {pages.count}
          </output>
          <Button
            variant="tertiary"
            size="small"
            isIconButton
            aria-label="Next page"
            onPress={() => {
              if (pages.current < pages.count) onPageChange(pages.current + 1);
            }}
          >
            <SvgChevronRightIcon />
          </Button>
        </ButtonGroup>
      )}
      <div className={styles.toolbarEnd}>
        <Button variant="secondary" size="small" onPress={onClose}>
          <SvgCloseIcon />
          Close
        </Button>
      </div>
    </div>
  );
}
