// The width and height an image's header declares, read without decoding it.

/**
 * Pixels in the largest image decoded, enough for a legal-size page scanned at
 * 600 dpi. pdf.js leaves a larger image in a PDF out of the page instead of
 * decoding it into the worker's memory, and a larger PNG or JPEG is not
 * previewed, because the page would decode it.
 */
export const MAX_IMAGE_PIXELS = 2 ** 26;

export interface ImageSize {
  width: number;
  height: number;
}

const IHDR = 0x49484452;

// A PNG's first chunk is its header: length, type, width, height.
function pngSize(view: DataView): ImageSize | undefined {
  if (view.byteLength < 24 || view.getUint32(12) !== IHDR) return undefined;
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

// 0xC4, 0xC8 and 0xCC share the start-of-frame range but are not frames.
function isFrame(marker: number): boolean {
  return marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
}

// Markers with no length after them.
function isStandalone(marker: number): boolean {
  return marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7);
}

// The segments a decoder moves past by exactly their stated length, or else
// rejects. It treats any other marker differently, so the walk stops there
// rather than read a frame header the decoder would not.
function hasLength(marker: number): boolean {
  return (marker >= 0xe0 && marker <= 0xef) || [0xc4, 0xcc, 0xdb, 0xdd, 0xfe].includes(marker);
}

// A JPEG is a run of segments, each a marker and a length. The frame header
// comes before the image data and holds the height, then the width.
function jpegSize(view: DataView): ImageSize | undefined {
  let offset = 2;
  while (offset + 9 <= view.byteLength && view.getUint8(offset) === 0xff) {
    const marker = view.getUint8(offset + 1);
    if (isFrame(marker)) {
      return {
        height: view.getUint16(offset + 5),
        width: view.getUint16(offset + 7),
      };
    }
    if (marker === 0xff) offset += 1;
    else if (isStandalone(marker)) offset += 2;
    else if (hasLength(marker)) offset += 2 + view.getUint16(offset + 2);
    else return undefined;
  }
  return undefined;
}

/** Undefined when the header does not give a width and a height. */
export function imageSize(
  bytes: ArrayBuffer,
  contentType: "image/png" | "image/jpeg",
): ImageSize | undefined {
  const view = new DataView(bytes);
  const size = contentType === "image/png" ? pngSize(view) : jpegSize(view);
  return size && size.width > 0 && size.height > 0 ? size : undefined;
}
