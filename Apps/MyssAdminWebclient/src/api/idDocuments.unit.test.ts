import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setAccessToken } from "@myss/web-common/auth";

import {
  downloadIdDocument,
  getIdDocuments,
  IdDocumentRequestError,
  uploadIdDocument,
  type IdDocumentsPanelPayload,
} from "@/api/idDocuments";

// Unit tests for the ID documents API client: the route, the auth header,
// the multipart body of an upload, and a refusal as the typed error (status
// and keyword) the panel words.

const ID = "11111111-2222-3333-4444-555555555555";

const panel: IdDocumentsPanelPayload = {
  documents: [],
  primaryTypes: [{ code: "CANADIAN_PASSPORT", label: "Canadian passport" }],
  secondaryTypes: [
    { code: "BANK_CARD", label: "Bank or credit card with name" },
  ],
  canUpload: true,
};

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function call(fetchMock: ReturnType<typeof vi.fn>): [string, RequestInit] {
  const [url, init] = fetchMock.mock.calls[0] as [unknown, RequestInit];
  return [String(url), init ?? {}];
}

beforeEach(() => setAccessToken("test-token"));

afterEach(() => {
  vi.unstubAllGlobals();
  setAccessToken(undefined);
});

describe("getIdDocuments", () => {
  it("GETs the panel with the auth header", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse(200, { payload: panel }));
    vi.stubGlobal("fetch", fetchMock);

    expect(await getIdDocuments(ID)).toEqual(panel);

    const [url, init] = call(fetchMock);
    expect(url).toMatch(
      new RegExp(`/v1/intake/worker-override/applications/${ID}/id-documents$`),
    );
    expect((init.headers as Record<string, string>).Authorization).toBe(
      "Bearer test-token",
    );
  });

  it("throws the status on a refusal", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 403 })),
    );

    await expect(getIdDocuments(ID)).rejects.toMatchObject({
      status: 403,
      keyword: null,
    });
  });
});

describe("uploadIdDocument", () => {
  it("POSTs person, slot, ID type and file as multipart form data", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse(201, { payload: { id: "doc" } }));
    vi.stubGlobal("fetch", fetchMock);
    const file = new File(["%PDF-1.7"], "licence.pdf", {
      type: "application/pdf",
    });

    await uploadIdDocument(ID, {
      person: "Partner",
      slot: "Secondary",
      idType: "BANK_CARD",
      file,
    });

    const [url, init] = call(fetchMock);
    expect(url).toMatch(/\/id-documents$/);
    expect(init.method).toBe("POST");
    const body = init.body as FormData;
    expect(body.get("person")).toBe("Partner");
    expect(body.get("slot")).toBe("Secondary");
    expect(body.get("idType")).toBe("BANK_CARD");
    expect((body.get("file") as File).name).toBe("licence.pdf");
    // The browser sets the multipart boundary; a hand-set type would break it.
    expect(
      (init.headers as Record<string, string>)["Content-Type"],
    ).toBeUndefined();
  });

  it("carries the API's keyword on a refusal", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse(422, { status: 422, keyword: "DOC.UPLOAD.INFECTED" }),
        ),
    );

    const error = await uploadIdDocument(ID, {
      person: "Applicant",
      slot: "Primary",
      idType: "CANADIAN_PASSPORT",
      file: new File(["x"], "x.pdf", { type: "application/pdf" }),
    }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(IdDocumentRequestError);
    expect(error).toMatchObject({
      status: 422,
      keyword: "DOC.UPLOAD.INFECTED",
    });
  });
});

describe("downloadIdDocument", () => {
  it("GETs the content route and returns the blob", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(new Blob(["%PDF"], { type: "application/pdf" })),
      );
    vi.stubGlobal("fetch", fetchMock);

    const blob = await downloadIdDocument(ID, "doc-1");

    expect(call(fetchMock)[0]).toMatch(/\/id-documents\/doc-1\/content$/);
    expect(blob.size).toBe(4);
  });
});
