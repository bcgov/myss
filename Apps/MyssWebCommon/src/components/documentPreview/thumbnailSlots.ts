// How many document thumbnails may have a PDF open at once. Each open PDF
// starts pdf.js workers, so a grid of twenty PDFs opened together would start
// some forty. A thumbnail asks for a slot, opens its PDF when given one, and
// gives it back once the page is drawn, when it fails, or when it unmounts.
// A thumbnail that unmounts while still waiting leaves the queue.

export const THUMBNAIL_SLOTS = 2;

let inUse = 0;
const waiting: Array<() => boolean> = [];

function grantNext() {
  while (inUse < THUMBNAIL_SLOTS && waiting.length > 0) {
    const start = waiting.shift()!;
    inUse++;
    // A request withdrawn meanwhile hands its slot straight on.
    if (!start()) inUse--;
  }
}

/**
 * Asks for a slot; `onGranted` runs when one is free, at once if one is.
 * Returns the release, to call when done, failed or unmounted; calling it
 * more than once is harmless.
 */
export function requestThumbnailSlot(onGranted: () => void): () => void {
  let state: "waiting" | "held" | "done" = "waiting";
  const start = () => {
    if (state !== "waiting") return false;
    state = "held";
    onGranted();
    return true;
  };
  waiting.push(start);
  grantNext();
  return () => {
    if (state === "held") {
      state = "done";
      inUse--;
      grantNext();
    } else if (state === "waiting") {
      state = "done";
      const index = waiting.indexOf(start);
      if (index >= 0) waiting.splice(index, 1);
    }
  };
}

/** For tests: the slots held now and the requests waiting. */
export function thumbnailSlotUse(): { inUse: number; waiting: number } {
  return { inUse, waiting: waiting.length };
}
