/**
 * SST adapter — one saved meal with each item's food / recipe (PER-177).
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

const MEAL = {
  id: "m 1",
  userId: "u1",
  name: "Bagel breakfast",
  photoUrl: null,
  totalKcal: 526,
  totalProteinG: 34,
  totalCarbsG: 48,
  totalFatG: 21,
  items: [
    {
      id: "mi1",
      foodId: "f1",
      recipeId: null,
      servings: 1,
      sortOrder: 0,
      food: { id: "f1", name: "Bagel" },
      recipe: null,
    },
  ],
};

describe("SSTApiAdapter — getMeal", () => {
  it("GETs /meals/:id (encoded) and unwraps the envelope", async () => {
    const fetchMock = jsonOnce({ data: MEAL });
    const result = await new SSTApiAdapter().getMeal("m 1");
    expect(result.ok && result.value).toEqual(MEAL);
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "http://test.local/meals/m%201",
    );
  });

  it("a 404 comes back as not found", async () => {
    jsonOnce({ error: "meal_not_found" }, 404);
    const result = await new SSTApiAdapter().getMeal("gone");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.status).toBe(404);
  });
});
