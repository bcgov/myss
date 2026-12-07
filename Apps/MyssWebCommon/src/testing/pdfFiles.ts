// Small PDF files for tests. Each is written as text, one byte per character,
// with a cross-reference table that records where each object starts.

const LETTER = "[0 0 612 792]";

function stream(dictionary: string, data: string): string {
  return `<< ${dictionary} /Length ${data.length} >>\nstream\n${data}\nendstream`;
}

function toBytes(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(text, (c) => c.charCodeAt(0));
}

/** Objects are numbered from 1 in order; object 1 must be the catalog. */
function pdfBytes(objects: string[], trailer = ""): Uint8Array<ArrayBuffer> {
  let file = "%PDF-1.7\n%\xe2\xe3\xcf\xd3\n";
  const offsets = objects.map((object, i) => {
    const offset = file.length;
    file += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    file += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  file += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R ${trailer}>>\n`;
  file += `startxref\n${xref}\n%%EOF\n`;
  return toBytes(file);
}

function pdf(objects: string[], trailer?: string): Blob {
  return new Blob([pdfBytes(objects, trailer)], { type: "application/pdf" });
}

/** Pages drawn by content streams; object 3 is Helvetica, as /F1. */
function pagesPdf(contents: string[], catalogExtra = "", mediaBox = LETTER) {
  const pageNumbers = contents.map((_, i) => 4 + 2 * i);
  const objects = [
    `<< /Type /Catalog /Pages 2 0 R ${catalogExtra}>>`,
    `<< /Type /Pages /Kids [${pageNumbers.map((n) => `${n} 0 R`).join(" ")}] /Count ${contents.length} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  contents.forEach((content, i) => {
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox ${mediaBox} /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageNumbers[i] + 1} 0 R >>`,
      stream("", content),
    );
  });
  return { objects };
}

function text(line: string): string {
  return `BT /F1 24 Tf 72 700 Td (${line}) Tj ET`;
}

/** One page per line of text. */
export function textPdf(...lines: string[]): Blob {
  const { objects } = pagesPdf(lines.map(text));
  return pdf(objects);
}

/** As many pages as asked for, each saying its number. */
export function longPdf(pageCount: number): Blob {
  const lines = Array.from({ length: pageCount }, (_, i) => `Page ${i + 1}`);
  return textPdf(...lines);
}

/** One page an inch wide and 200 inches tall, the largest a PDF page may be. */
export function tallPdf(): Blob {
  const { objects } = pagesPdf(
    ["BT /F1 24 Tf 10 14000 Td (Tall) Tj ET"],
    "",
    "[0 0 72 14400]",
  );
  return pdf(objects);
}

/** The same file cut short, so that it has no cross-reference table or catalog. */
export function truncatedPdf(): Blob {
  const { objects } = pagesPdf([text("Cut short")]);
  return new Blob([pdfBytes(objects).slice(0, 40)], { type: "application/pdf" });
}

/** A page with a filled blue square and no text, like a scan. */
export function noTextPdf(): Blob {
  const { objects } = pagesPdf(["0 0 1 rg 72 520 200 200 re f"]);
  return pdf(objects);
}

/** Sets window.pdfScriptRan and calls alert, when the file is opened or its link is followed. */
export function scriptPdf(): Blob {
  const script = "(window.pdfScriptRan = true; app.alert\\('ran'\\);)";
  const { objects } = pagesPdf(
    [text("Has a script")],
    `/OpenAction << /S /JavaScript /JS ${script} >> `,
  );
  objects.push(
    `<< /Type /Annot /Subtype /Link /Rect [72 690 300 730] /A << /S /JavaScript /JS ${script} >> >>`,
  );
  objects[3] = objects[3].replace(/ >>$/, ` /Annots [${objects.length} 0 R] >>`);
  return pdf(objects);
}

/**
 * Encrypted with a user password that is not empty. The key data is made up:
 * a reader can tell only that the empty password does not open it.
 */
export function passwordPdf(): Blob {
  const { objects } = pagesPdf([text("Secret")]);
  objects.push(
    `<< /Filter /Standard /V 1 /R 2 /O <${"aa".repeat(32)}> /U <${"bb".repeat(32)}> /P -4 >>`,
  );
  const id = "00112233445566778899aabbccddeeff";
  return pdf(objects, `/Encrypt ${objects.length} 0 R /ID [<${id}> <${id}>] `);
}

// A JPEG 2000 codestream for an 8 by 8 grey image: one component, no wavelet
// levels, and one empty packet, so every sample decodes to the mid value, 128.
const GREY_JPX = [
  [0xff, 0x4f], // start of codestream
  [0xff, 0x51, 0x00, 0x29, 0x00, 0x00], // image and tile size: 8 by 8, one tile
  [0, 0, 0, 8, 0, 0, 0, 8, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 8, 0, 0, 0, 8, 0, 0, 0, 0, 0, 0, 0, 0],
  [0x00, 0x01, 0x07, 0x01, 0x01], // one 8-bit unsigned component
  [0xff, 0x52, 0x00, 0x0c, 0x00, 0x00, 0x00, 0x01, 0x00], // coding style: one layer
  [0x00, 0x04, 0x04, 0x00, 0x01], // no wavelet levels, reversible transform
  [0xff, 0x5c, 0x00, 0x04, 0x40, 0x40], // no quantization
  [0xff, 0x90, 0x00, 0x0a, 0x00, 0x00, 0x00, 0x00, 0x00, 0x0f, 0x00, 0x01], // tile part
  [0xff, 0x93, 0x00], // start of data, then the empty packet
  [0xff, 0xd9], // end of codestream
].flat();

/** The JPEG 2000 image fills [72, 72, 272, 272] of the page, measured from its top left. */
export function jpxPdf(): Blob {
  const image = stream(
    "/Type /XObject /Subtype /Image /Width 8 /Height 8 /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /JPXDecode",
    String.fromCharCode(...GREY_JPX),
  );
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox ${LETTER} /Resources << /XObject << /Im1 5 0 R >> >> /Contents 4 0 R >>`,
    stream("", "q 200 0 0 200 72 520 cm /Im1 Do Q"),
    image,
  ];
  return pdf(objects);
}
