// Zoom levels, in percent of the preview's width.

export const FIT_WIDTH = 100;

const MIN = 50;
const MAX = 300;
const STEP = 25;

export function zoomIn(zoom: number): number {
  return Math.min(zoom + STEP, MAX);
}

export function zoomOut(zoom: number): number {
  return Math.max(zoom - STEP, MIN);
}
