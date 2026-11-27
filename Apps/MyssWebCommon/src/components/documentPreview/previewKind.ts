// What a file is, judged by its first bytes as the upload check does; the
// stored content type is only what the uploader claimed.

export type PreviewType =
  | { kind: "pdf" | "image"; contentType: string }
  | { kind: "unsupported" };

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

export async function previewKindOf(blob: Blob): Promise<PreviewType> {
  const head = new Uint8Array(await blob.slice(0, LONGEST).arrayBuffer());
  const match = SIGNATURES.find((s) =>
    s.bytes.every((byte, i) => head[i] === byte),
  );
  return match
    ? { kind: match.kind, contentType: match.contentType }
    : { kind: "unsupported" };
}
