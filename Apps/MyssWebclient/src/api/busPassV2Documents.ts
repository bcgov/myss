import {
  ATTACHMENT_KEYWORDS,
  ATTACHMENT_MAX_BYTES,
  attachmentErrorMessage,
} from "@/api/attachments";

// The supporting documents a Bus Pass V2 request may carry (MYSS-390). The API
// holds the same limits (BusPassV2DocumentRules) and checks every file again;
// checking here first lets the applicant fix a file while it is at hand.

/** The most files one request may carry. */
export const BUS_PASS_V2_MAX_DOCUMENTS = 10;

/** The most the files may weigh together, 20 MiB. */
export const BUS_PASS_V2_MAX_TOTAL_BYTES = 20 * 1024 * 1024;

/** For the file picker. By extension: not every device knows Word's types. */
export const BUS_PASS_V2_DOCUMENT_ACCEPT = ".pdf,.jpg,.jpeg,.png,.doc,.docx";

const JPEG = [0xff, 0xd8, 0xff];

// The first bytes of each accepted type, by extension. For Word they only name
// the container; the API looks inside it.
const SIGNATURES: Readonly<Record<string, readonly number[]>> = {
  pdf: [0x25, 0x50, 0x44, 0x46, 0x2d],
  png: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  jpg: JPEG,
  jpeg: JPEG,
  doc: [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1],
  docx: [0x50, 0x4b, 0x03, 0x04],
};

const TYPE_MESSAGE =
  "Only PDF, JPEG, PNG and Word (DOC or DOCX) files are accepted.";

async function hasAcceptedType(file: File): Promise<boolean> {
  const extension = /\.([^.]+)$/.exec(file.name)?.[1].toLowerCase() ?? "";
  const signature = Object.hasOwn(SIGNATURES, extension)
    ? SIGNATURES[extension]
    : undefined;
  if (!signature) return false;
  const head = new Uint8Array(
    await file.slice(0, signature.length).arrayBuffer(),
  );
  return signature.every((byte, i) => head[i] === byte);
}

/** Why a file cannot be added to those already attached, or null when it can. */
export async function busPassV2DocumentProblem(
  file: File,
  attached: readonly File[],
): Promise<string | null> {
  if (file.size === 0)
    return attachmentErrorMessage(ATTACHMENT_KEYWORDS.empty) ?? null;
  if (file.size > ATTACHMENT_MAX_BYTES)
    return attachmentErrorMessage(ATTACHMENT_KEYWORDS.tooLarge) ?? null;
  if (attached.length >= BUS_PASS_V2_MAX_DOCUMENTS)
    return `You can attach up to ${BUS_PASS_V2_MAX_DOCUMENTS} documents.`;
  const total = attached.reduce((sum, other) => sum + other.size, file.size);
  if (total > BUS_PASS_V2_MAX_TOTAL_BYTES)
    return "Your documents can be up to 20 MB in total.";
  try {
    return (await hasAcceptedType(file)) ? null : TYPE_MESSAGE;
  } catch {
    // A dropped folder, or a file that has since been moved or deleted.
    return "The file could not be read.";
  }
}
