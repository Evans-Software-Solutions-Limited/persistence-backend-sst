/**
 * SST adapter — the three presigned PUTs (form answers, progress photos,
 * coach resources). An Android upload file is a `{ uri, size }` reference
 * (RN can't fetch `file://` into a Blob there); it must reach `fetch` as the
 * body unchanged so RN's networking streams the file from disk, with the
 * link's exact headers (Content-Type is required for a `{ uri }` body).
 */

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { expoConfig: { extra: { apiUrl: "http://test.local" } } },
}));

// eslint-disable-next-line import/first
import { SSTApiAdapter } from "@/adapters/api/sst-api.adapter";

type FetchImpl = (input: any, init?: any) => Promise<Response>;

const globalScope = globalThis as unknown as { fetch: FetchImpl };
const originalFetch = globalScope.fetch;

afterEach(() => {
  globalScope.fetch = originalFetch;
});

const upload = {
  url: "https://bucket.s3.amazonaws.com/key?sig=1",
  method: "PUT" as const,
  headers: { "Content-Type": "image/jpeg", "Content-Length": "412345" },
  expiresAt: "2026-12-10T12:00:00.000Z",
};

const puts: [string, (a: SSTApiAdapter, body: any) => Promise<unknown>][] = [
  ["putPresignedUpload", (a, body) => a.putPresignedUpload(upload, body)],
  [
    "uploadProgressPhoto",
    (a, body) => a.uploadProgressPhoto(upload as never, body),
  ],
  ["putCoachResourceFile", (a, body) => a.putCoachResourceFile(upload, body)],
];

describe("SSTApiAdapter — presigned PUT bodies", () => {
  it.each(puts)(
    "%s sends an Android { uri, size } file as the body, as-is",
    async (_name, call) => {
      const fetchMock = jest.fn(
        async () => new Response(null, { status: 200 }),
      );
      globalScope.fetch = fetchMock as unknown as FetchImpl;
      const ref = { uri: "file:///cache/ImageManipulator/a.jpg", size: 412345 };

      await expect(call(new SSTApiAdapter(), ref)).resolves.toEqual({
        ok: true,
        value: undefined,
      });
      expect(fetchMock).toHaveBeenCalledWith(
        upload.url,
        expect.objectContaining({
          method: "PUT",
          headers: upload.headers,
          body: ref,
        }),
      );
    },
  );

  it.each(puts)("%s still sends an iOS Blob as-is", async (_name, call) => {
    const fetchMock = jest.fn(async () => new Response(null, { status: 200 }));
    globalScope.fetch = fetchMock as unknown as FetchImpl;
    const blob = new Blob(["jpeg"]);
    await call(new SSTApiAdapter(), blob);
    expect(fetchMock).toHaveBeenCalledWith(
      upload.url,
      expect.objectContaining({ body: blob }),
    );
  });
});
