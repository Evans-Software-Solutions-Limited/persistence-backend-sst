/**
 * SST adapter — the coach client Body and Notes tab reads (PER-213).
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

function jsonOnce(body: unknown, status = 200): jest.Mock {
  const mock = jest.fn(
    async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      }),
  );
  globalScope.fetch = mock as unknown as FetchImpl;
  return mock;
}

describe("SSTApiAdapter — getClientMeasurements", () => {
  it("GETs the client's measurements with the limit and unwraps them", async () => {
    const rows = [{ id: "m1", weightKg: "82.4", measuredAt: "2026-10-27" }];
    const fetchMock = jsonOnce({ data: rows });
    const result = await new SSTApiAdapter().getClientMeasurements("c 1", {
      limit: 100,
    });
    expect(result.ok && result.value).toEqual(rows);
    const url = String(fetchMock.mock.calls[0]?.[0]);
    expect(url).toContain("/trainers/me/clients/c%201/measurements");
    expect(url).toContain("limit=100");
  });

  it("passes a refusal through", async () => {
    jsonOnce({ code: "not_your_client", message: "No" }, 403);
    const result = await new SSTApiAdapter().getClientMeasurements("c1");
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error.status).toBe(403);
  });
});

describe("SSTApiAdapter — getCoachClientNotesTimeline", () => {
  it("GETs the notes timeline and unwraps it", async () => {
    const timeline = {
      entries: [
        { id: "n1", kind: "private", at: "2026-10-14T09:00:00Z", text: "Hi" },
      ],
      asOf: "2026-12-04T10:00:00Z",
    };
    const fetchMock = jsonOnce({ data: timeline });
    const result = await new SSTApiAdapter().getCoachClientNotesTimeline("c 1");
    expect(result.ok && result.value).toEqual(timeline);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain(
      "/trainers/me/clients/c%201/notes-timeline",
    );
  });
});
