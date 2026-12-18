// The documents of one open case, each downloaded at most once and shared by
// every viewer (the thumbnail, the preview, the Download button). An ID
// document's download is recorded by the API, so a remounted thumbnail or a
// reopened preview must not fetch it again. The cache lives as long as the
// case is open: clear() drops every document from memory and stops any
// download still running.
//
// A viewer's signal only stops that viewer waiting: the download goes on for
// any other viewer that still needs it. A failed download is forgotten, so
// the next viewer tries again.

export type DocumentFetch = (
  documentId: string,
  signal: AbortSignal,
) => Promise<Blob>;

function abortError(): DOMException {
  return new DOMException(
    "The viewer no longer needs the document.",
    "AbortError",
  );
}

export class DocumentCache {
  private readonly fetchDocument: DocumentFetch;
  private readonly entries = new Map<string, Promise<Blob>>();
  private controller = new AbortController();

  constructor(fetchDocument: DocumentFetch) {
    this.fetchDocument = fetchDocument;
  }

  /** The document's content, downloading it only if no viewer has yet. */
  load(documentId: string, signal?: AbortSignal): Promise<Blob> {
    if (signal?.aborted) return Promise.reject(abortError());
    let entry = this.entries.get(documentId);
    if (!entry) {
      const started = this.fetchDocument(documentId, this.controller.signal);
      entry = started;
      started.catch(() => {
        // Only this attempt is forgotten, not a newer one.
        if (this.entries.get(documentId) === started) {
          this.entries.delete(documentId);
        }
      });
      this.entries.set(documentId, entry);
    }
    if (!signal) return entry;
    const shared = entry;
    return new Promise<Blob>((resolve, reject) => {
      const stop = () => reject(abortError());
      signal.addEventListener("abort", stop, { once: true });
      shared.then(
        (blob) => {
          signal.removeEventListener("abort", stop);
          resolve(blob);
        },
        (error: unknown) => {
          signal.removeEventListener("abort", stop);
          reject(error);
        },
      );
    });
  }

  /** Drops every document and stops the downloads still running. */
  clear(): void {
    this.controller.abort();
    this.controller = new AbortController();
    this.entries.clear();
  }
}
