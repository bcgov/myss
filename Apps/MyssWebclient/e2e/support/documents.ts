// Documents to attach, built in memory so no binary file is committed. The
// page checks a file's first bytes, so each is a real, one-page PDF.

/** A file as Playwright's file chooser takes it. */
export interface DocumentFile {
  readonly name: string;
  readonly mimeType: string;
  readonly buffer: Buffer;
}

/** A blank one-page PDF, with the cross-reference table its offsets need. */
function blankPdf(): Buffer {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets
    .map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`)
    .join("");
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
}

export const consentForm: DocumentFile = {
  name: "consent-to-disclosure.pdf",
  mimeType: "application/pdf",
  buffer: blankPdf(),
};

export const powerOfAttorney: DocumentFile = {
  name: "power-of-attorney.pdf",
  mimeType: "application/pdf",
  buffer: blankPdf(),
};
