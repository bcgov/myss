// What a file is, judged by its first bytes as the upload check does; the
// stored content type is only what the uploader claimed.

import { imageSize, MAX_IMAGE_PIXELS } from "./imageSize";

export type PreviewType =
  | { kind: "pdf" | "image"; contentType: string }
  | { kind: "unsupported" | "too-large" };

const SIGNATURES = [
  {
    kind: "pdf",
    contentType: "application/pdf",
    bytes: [0x25, 0x50, 0x44, 0x46, 0x2d], // "%PDF-"
  },
  {
    kind: "image",
    contentType: "image/png",
    bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  },
  { kind: "image", contentType: "image/jpeg", bytes: [0xff, 0xd8, 0xff] },
] as const;

const LONGEST = Math.max(...SIGNATURES.map((s) => s.bytes.length));

// The page decodes an image at its full size, so the size its header declares
// is checked first.
async function imageType(
  blob: Blob,
  contentType: "image/png" | "image/jpeg",
): Promise<PreviewType> {
  const size = imageSize(await blob.arrayBuffer(), contentType);
  if (!size) return { kind: "unsupported" };
  return size.width * size.height > MAX_IMAGE_PIXELS
    ? { kind: "too-large" }
    : { kind: "image", contentType };
}

export async function previewKindOf(blob: Blob): Promise<PreviewType> {
  const head = new Uint8Array(await blob.slice(0, LONGEST).arrayBuffer());
  const match = SIGNATURES.find((s) =>
    s.bytes.every((byte, i) => head[i] === byte),
  );
  if (!match) return { kind: "unsupported" };
  if (match.kind === "pdf") return { kind: "pdf", contentType: match.contentType };
  return imageType(blob, match.contentType);
}
