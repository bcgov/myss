import { describe, expect, test, vi } from "vitest";

import { DocumentCache } from "@/lib/documentCache";

// One case's documents: each downloaded once and shared, a failure retried,
// one viewer's abort never cancelling a download another viewer needs.

function deferred() {
  let resolve!: (blob: Blob) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<Blob>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("DocumentCache", () => {
  test("downloads a document once and shares it between viewers", async () => {
    const blob = new Blob(["%PDF"]);
    const fetchDocument = vi.fn(async () => blob);
    const cache = new DocumentCache(fetchDocument);

    const [first, second] = await Promise.all([
      cache.load("a", new AbortController().signal),
      cache.load("a", new AbortController().signal),
    ]);
    const third = await cache.load("a");

    expect(fetchDocument).toHaveBeenCalledTimes(1);
    expect(first).toBe(blob);
    expect(second).toBe(blob);
    expect(third).toBe(blob);
  });

  test("a failed download is tried again by the next viewer", async () => {
    const blob = new Blob(["%PDF"]);
    const fetchDocument = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(blob);
    const cache = new DocumentCache(fetchDocument);

    await expect(cache.load("a")).rejects.toThrow("offline");
    await expect(cache.load("a")).resolves.toBe(blob);
    expect(fetchDocument).toHaveBeenCalledTimes(2);
  });

  test("one viewer's abort does not cancel the download another still needs", async () => {
    const pending = deferred();
    let fetchSignal: AbortSignal | undefined;
    const cache = new DocumentCache((_id, signal) => {
      fetchSignal = signal;
      return pending.promise;
    });
    const leaving = new AbortController();

    const left = cache.load("a", leaving.signal);
    const staying = cache.load("a", new AbortController().signal);
    leaving.abort();

    await expect(left).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchSignal?.aborted).toBe(false);
    const blob = new Blob(["%PDF"]);
    pending.resolve(blob);
    await expect(staying).resolves.toBe(blob);
  });

  test("clear drops every document and stops downloads still running", async () => {
    const pending = deferred();
    let fetchSignal: AbortSignal | undefined;
    const fetchDocument = vi.fn((_id: string, signal: AbortSignal) => {
      fetchSignal = signal;
      return fetchSignal === signal && fetchDocument.mock.calls.length === 1
        ? pending.promise
        : Promise.resolve(new Blob(["again"]));
    });
    const cache = new DocumentCache(fetchDocument);
    const first = cache.load("a");
    first.catch(() => undefined);

    cache.clear();

    expect(fetchSignal?.aborted).toBe(true);
    await cache.load("a");
    expect(fetchDocument).toHaveBeenCalledTimes(2);
  });
});
