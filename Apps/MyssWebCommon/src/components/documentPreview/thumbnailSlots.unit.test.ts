import { describe, expect, test } from "vitest";

import {
  requestThumbnailSlot,
  THUMBNAIL_SLOTS,
  thumbnailSlotUse,
} from "./thumbnailSlots";

// At most THUMBNAIL_SLOTS thumbnails open a PDF at once; a slot is given back
// on draw, failure or unmount, and a withdrawn request is skipped.

describe("thumbnail slots", () => {
  test("grant at most the limit at once and pass a released slot on", () => {
    const granted: number[] = [];
    const releases = [0, 1, 2, 3].map((n) =>
      requestThumbnailSlot(() => granted.push(n)),
    );
    expect(THUMBNAIL_SLOTS).toBe(2);
    expect(granted).toEqual([0, 1]);

    releases[0]();
    expect(granted).toEqual([0, 1, 2]);
    releases[0]();
    expect(thumbnailSlotUse().inUse).toBe(2);

    releases.forEach((release) => release());
    expect(thumbnailSlotUse()).toEqual({ inUse: 0, waiting: 0 });
  });

  test("skip a request withdrawn while it waited", () => {
    const granted: string[] = [];
    const first = requestThumbnailSlot(() => granted.push("first"));
    const second = requestThumbnailSlot(() => granted.push("second"));
    const gone = requestThumbnailSlot(() => granted.push("gone"));
    const last = requestThumbnailSlot(() => granted.push("last"));

    gone();
    first();

    expect(granted).toEqual(["first", "second", "last"]);
    second();
    last();
    expect(thumbnailSlotUse()).toEqual({ inUse: 0, waiting: 0 });
  });
});
