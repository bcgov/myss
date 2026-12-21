import {
  useRef,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";

import styles from "./SplitPane.module.css";

// The section and the preview side by side, with a divider between them that
// follows the WAI-ARIA window splitter pattern: a focusable separator whose
// value is the section's share of the width, moved by arrow keys, Home and
// End, or by dragging. The limits keep both sides in view. With nothing in
// the second pane, the first takes the full width and there is no divider.

export const SPLIT_MIN = 25;
export const SPLIT_MAX = 75;
export const SPLIT_DEFAULT = 50;
const STEP = 5;

function clamp(value: number): number {
  return Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, Math.round(value)));
}

export default function SplitPane({
  first,
  firstId,
  second,
  value,
  onChange,
}: Readonly<{
  first: ReactNode;
  /** The first pane's id, which the divider controls. */
  firstId: string;
  /** The second pane; null takes it and the divider away. */
  second: ReactNode | null;
  /** The first pane's share of the width, in percent. */
  value: number;
  onChange: (value: number) => void;
}>) {
  const container = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const next = {
      ArrowLeft: value - STEP,
      ArrowDown: value - STEP,
      ArrowRight: value + STEP,
      ArrowUp: value + STEP,
      Home: SPLIT_MIN,
      End: SPLIT_MAX,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    onChange(clamp(next));
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    dragging.current = true;
    // Keeps the drag when the pointer leaves the thin divider. A pointer the
    // browser no longer tracks cannot be captured; the drag still works.
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Nothing to capture.
    }
    event.preventDefault();
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const box = container.current?.getBoundingClientRect();
    if (!dragging.current || !box || box.width === 0) return;
    onChange(clamp(((event.clientX - box.left) / box.width) * 100));
  }

  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    dragging.current = false;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Not captured.
    }
  }

  if (second === null) {
    return (
      <div className={styles.host}>
        <div id={firstId} className={styles.full}>
          {first}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={container}
      className={styles.host}
      style={{ "--split": `${value}%` } as CSSProperties}
    >
      <div id={firstId} className={styles.first}>
        {first}
      </div>
      <div
        role="separator"
        tabIndex={0}
        aria-orientation="vertical"
        aria-label="Resize section and preview"
        aria-controls={firstId}
        aria-valuenow={value}
        aria-valuemin={SPLIT_MIN}
        aria-valuemax={SPLIT_MAX}
        aria-valuetext={`Section ${value}% of the width`}
        className={styles.divider}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <span aria-hidden="true" className={styles.grip}>
          ↔
        </span>
      </div>
      <div className={styles.second}>{second}</div>
    </div>
  );
}
