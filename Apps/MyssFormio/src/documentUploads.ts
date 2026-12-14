// What a host app gives the document upload question (bcgovDocumentUpload) to
// work with, passed as the `documentUploads` option of a <Form>. The package
// calls no API itself: the citizen app implements this over the attachments
// of one application. A form rendered without it (the editor's preview, a
// worker's form) shows the question with its upload disabled and never
// requires it.

/** A file uploaded to the application. */
export interface UploadedDocument {
  readonly id: string;
  readonly fileName: string;
  /** The key of the question the file answers; none for the general uploader. */
  readonly questionKey?: string | null;
}

export interface DocumentUploads {
  /** The `accept` attribute of the file picker. */
  readonly accept: string;
  /** What may be uploaded, shown under the label. */
  readonly hint: string;
  /**
   * Every file on the application, or undefined until they are loaded. The
   * same array until something changes (it is a useSyncExternalStore snapshot).
   */
  readonly list: () => readonly UploadedDocument[] | undefined;
  /** Calls back whenever `list` would return something new. */
  readonly subscribe: (onChange: () => void) => () => void;
  /** Uploads a file for a question; rejects with a message for the citizen. */
  readonly upload: (questionKey: string, file: File) => Promise<void>;
  /** Removes a file; rejects with a message for the citizen. */
  readonly remove: (documentId: string) => Promise<void>;
  /**
   * Given the element to draw the general uploader in when the form has a
   * document section (withDocumentSection), and null once it is gone.
   */
  readonly generalSlot?: (element: HTMLElement | null) => void;
}

/** The `<Form>` option the question reads its DocumentUploads from. */
export const DOCUMENT_UPLOADS_OPTION = "documentUploads";
