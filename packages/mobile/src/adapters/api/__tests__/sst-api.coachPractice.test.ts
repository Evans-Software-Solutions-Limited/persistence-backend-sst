/**
 * SST adapter — the coach's practice numbers for Coach You (PER-216).
 */

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { expoConfig: { extra: { apiUrl: "http://test.local" } } },
}));

// eslint-disable-next-line import/first
import { SSTApiAdapter } from "@/adapters/api/sst-api.adapter";
// eslint-disable-next-line import/first
import { makePractice } from "@/domain/services/__tests__/coachPractice.fixture";

type FetchImpl = (input: unknown, init?: unknown) => Promise<Response>;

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

describe("SSTApiAdapter — getCoachPractice", () => {
  it("GETs the practice summary and unwraps it", async () => {
    const practice = makePractice();
    const fetchMock = jsonOnce({ data: practice });
    const result = await new SSTApiAdapter().getCoachPractice();
    expect(result.ok && result.value).toEqual(practice);
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      "http://test.local/trainers/me/practice",
    );
  });

  it("fails on a 403 for a non-coach", async () => {
    jsonOnce({ message: "Forbidden" }, 403);
    const result = await new SSTApiAdapter().getCoachPractice();
    expect(result.ok).toBe(false);
  });
});
