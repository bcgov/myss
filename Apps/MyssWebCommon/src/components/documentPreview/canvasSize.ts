// Bound the memory one page can take, however large it is drawn; the side is
// the largest canvas browsers allow.
const MAX_CANVAS_PIXELS = 2 ** 24;
const MAX_CANVAS_SIDE = 32_767;

/** Device pixels per CSS pixel for a drawing, within the memory bounds. */
export function pixelRatio(width: number, height: number): number {
  return Math.min(
    window.devicePixelRatio,
    Math.sqrt(MAX_CANVAS_PIXELS / (width * height)),
    MAX_CANVAS_SIDE / width,
    MAX_CANVAS_SIDE / height,
  );
}
