/**
 * SST adapter — the coach client Habits tab read (PER-189).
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

describe("SSTApiAdapter — getCoachClientHabits", () => {
  it("GETs 28 days of the client's habits and unwraps them", async () => {
    const data = {
      from: "2026-11-09",
      to: "2026-12-06",
      habits: [
        {
          goalId: "g1",
          category: "steps",
          label: "Steps",
          targetValue: 8000,
          unit: "steps",
          period: "daily",
          setByYou: true,
          daysDone: 1,
          days: [true],
        },
      ],
      asOf: "2026-12-07T10:00:00Z",
    };
    const fetchMock = jsonOnce({ data });
    const result = await new SSTApiAdapter().getCoachClientHabits("c 1");
    expect(result.ok && result.value).toEqual(data);
    const url = String(fetchMock.mock.calls[0]?.[0]);
    expect(url).toContain("/trainers/me/clients/c%201/habits-week");
    expect(url).toContain("days=28");
  });

  it("passes a 'Not shared' refusal through with its message", async () => {
    jsonOnce(
      { code: "not_shared", area: "habits", message: "Not shared" },
      403,
    );
    const result = await new SSTApiAdapter().getCoachClientHabits("c1");
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error.status).toBe(403);
    expect(!result.ok && result.error.message).toBe("Not shared");
  });
});
