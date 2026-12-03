// Image headers for tests: the bytes that declare a size, without image data.

function be16(n: number): number[] {
  return [n >>> 8, n & 0xff];
}

function be32(n: number): number[] {
  return [n >>> 24, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
}

/** A PNG signature and the header chunk, declaring this size. */
export function pngHeader(width: number, height: number): Uint8Array<ArrayBuffer> {
  return Uint8Array.from([
    ...[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    ...be32(13),
    ...[0x49, 0x48, 0x44, 0x52], // "IHDR"
    ...be32(width),
    ...be32(height),
    ...[8, 6, 0, 0, 0],
    ...[0, 0, 0, 0], // the chunk's checksum, which is not checked here
  ]);
}

/** A JPEG segment: its marker, its length, then its body. */
export function segment(marker: number, body: ArrayLike<number> = []): number[] {
  return [0xff, marker, ...be16(body.length + 2), ...Array.from(body)];
}

/** A frame header declaring this size, for one colour component. */
export function frame(width: number, height: number, marker = 0xc0): number[] {
  return segment(marker, [8, ...be16(height), ...be16(width), 1, 1, 0x11, 0]);
}

/** A JPEG's start marker followed by these segments. */
export function jpeg(...segments: number[][]): Uint8Array<ArrayBuffer> {
  return Uint8Array.from([0xff, 0xd8, ...segments.flat()]);
}
