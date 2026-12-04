import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import type { AiEstimate, Food } from "@/domain/models/nutrition";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { localDayISO, previousDayISO } from "@/shared/utils";
import { useFuelSheets } from "@/state/fuel-sheets";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import {
  draftItemFromFood,
  draftItemsFromEstimate,
  useAiDraftItems,
} from "@/ui/hooks/useAiDraftItems";

jest.mock("@/adapters/api", () => ({
  ...jest.requireActual("@/adapters/api"),
  getApiBaseUrl: () => "https://api.test",
}));

(globalThis as Record<string, unknown>).fetch = jest.fn(async () => ({
  ok: true,
  status: 200,
  headers: { get: () => null },
  json: async () => ({ data: {} }),
}));

const USER = "user-1";

function makeAdapters() {
  const api = new InMemoryApiAdapter();
  const storage = new InMemoryStorageAdapter();
  const session: AuthSession = {
    accessToken: "t",
    refreshToken: "r",
    userId: USER,
    email: "a@b.com",
    expiresAt: Date.now() + 60_000,
  };
  const auth = {
    getSession: jest.fn(async () => ok(session)),
    onAuthStateChange: jest.fn((cb: (s: AuthSession | null) => void) => {
      cb(session);
      return () => {};
    }),
    getAccessToken: jest.fn(async () => "t"),
  } as unknown as Adapters["auth"];
  const adapters: Adapters = {
    api,
    auth,
    storage,
    health: {} as Adapters["health"],
    notifications: {} as Adapters["notifications"],
    netInfo: {
      isConnected: async () => true,
      subscribe: () => () => {},
    } as unknown as Adapters["netInfo"],
  };
  return { adapters, storage };
}

function wrapper(adapters: Adapters) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <AdapterProvider adapters={adapters}>{children}</AdapterProvider>;
  };
}

const estimate: AiEstimate = {
  foods: [
    {
      name: "Grilled chicken breast",
      quantity: 1,
      unit: "piece",
      estimatedGrams: 180,
      kcal: 300,
      proteinG: 56,
      carbsG: 0,
      fatG: 7,
      confidence: 0.94,
    },
    {
      name: "Olive oil drizzle",
      quantity: 1,
      unit: "tbsp",
      estimatedGrams: 5,
      kcal: 40,
      proteinG: 0,
      carbsG: 0,
      fatG: 4.5,
      confidence: 0.62,
    },
  ],
  overallConfidence: 0.78,
  notes: null,
};

const OIL: Food = {
  id: "food-oil",
  name: "Olive oil",
  brand: null,
  servingSize: 100,
  servingUnit: "ml",
  servingQuantity: 15,
  kcal: 800,
  proteinG: 0,
  carbsG: 0,
  fatG: 90,
} as unknown as Food;

describe("draftItemsFromEstimate (PER-175: every food found starts in)", () => {
  it("keeps likely and check-this items alike", () => {
    const items = draftItemsFromEstimate(estimate);
    expect(items.map((i) => i.on)).toEqual([true, true]);
  });

  it("leaves out an item the AI gave no portion", () => {
    const items = draftItemsFromEstimate({
      foods: [{ ...estimate.foods[0]!, estimatedGrams: 0 }],
      overallConfidence: 0.9,
      notes: null,
    });
    expect(items[0]?.on).toBe(false);
  });
});

describe("draftItemFromFood", () => {
  it("starts at the food's own serving, in its unit", () => {
    const row = draftItemFromFood(OIL);
    expect(row).toMatchObject({
      name: "Olive oil",
      foodId: "food-oil",
      portionUnit: "ml",
      estimatedGrams: 15,
      quantity: 0.15,
      kcal: 120,
      fatG: 14,
      on: true,
    });
  });

  it("uses a count unit as the food names it", () => {
    const row = draftItemFromFood({
      ...OIL,
      servingSize: 1,
      servingUnit: " Slice ",
      servingQuantity: null,
      kcal: 80,
    } as unknown as Food);
    expect(row).toMatchObject({
      portionUnit: "Slice",
      estimatedGrams: 1,
      quantity: 1,
      kcal: 80,
    });
  });

  it("falls back to 100 g when the food has no serving size", () => {
    const row = draftItemFromFood({
      ...OIL,
      servingSize: 0,
      servingUnit: "",
      servingQuantity: null,
    } as unknown as Food);
    expect(row).toMatchObject({
      portionUnit: "g",
      estimatedGrams: 100,
      quantity: 1,
      kcal: 800,
    });
  });
});

describe("useAiDraftItems", () => {
  beforeEach(() => {
    act(() => useFuelSheets.getState().setDate(localDayISO()));
  });

  it("confirm logs onto the shared store's active day, not always today (BRIEF-7 QA-20)", async () => {
    const { adapters, storage } = makeAdapters();
    const pastDay = previousDayISO(previousDayISO(localDayISO()));
    act(() => useFuelSheets.getState().setDate(pastDay));
    const { result } = renderHook(() => useAiDraftItems(), {
      wrapper: wrapper(adapters),
    });
    act(() => result.current.setItems(draftItemsFromEstimate(estimate)));

    await act(async () => {
      await result.current.confirm("lunch");
    });
    expect(
      storage.getCachedFuelToday(USER, pastDay)?.entriesBySlot.lunch.length,
    ).toBe(2);
    expect(
      storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot.lunch
        .length ?? 0,
    ).toBe(0);
  });

  it("starts with an empty item list and 0 total", () => {
    const { adapters } = makeAdapters();
    const { result } = renderHook(() => useAiDraftItems(), {
      wrapper: wrapper(adapters),
    });
    expect(result.current.items).toEqual([]);
    expect(result.current.totalKcal).toBe(0);
  });

  it("setItems seeds the draft and totalKcal sums only kept items", () => {
    const { adapters } = makeAdapters();
    const { result } = renderHook(() => useAiDraftItems(), {
      wrapper: wrapper(adapters),
    });
    act(() => result.current.setItems(draftItemsFromEstimate(estimate)));
    expect(result.current.items).toHaveLength(2);
    expect(result.current.totalKcal).toBe(340); // check-this items count too
  });

  it("a portion typed to 0 drops the item; a new portion brings it back", () => {
    const { adapters } = makeAdapters();
    const { result } = renderHook(() => useAiDraftItems(), {
      wrapper: wrapper(adapters),
    });
    act(() => result.current.setItems(draftItemsFromEstimate(estimate)));
    act(() => result.current.onEditGrams(1, 0));
    expect(result.current.items[1]?.on).toBe(false);
    expect(result.current.totalKcal).toBe(300);
    act(() => result.current.onEditGrams(1, 10));
    expect(result.current.items[1]?.on).toBe(true);
    expect(result.current.totalKcal).toBe(380);
  });

  it("addFood appends a searched food that logs as that food", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheFoods([OIL]);
    const { result } = renderHook(() => useAiDraftItems(), {
      wrapper: wrapper(adapters),
    });
    act(() =>
      result.current.setItems(draftItemsFromEstimate(estimate).slice(0, 1)),
    );
    act(() => result.current.addFood(OIL));
    expect(result.current.items).toHaveLength(2);
    expect(result.current.totalKcal).toBe(420);
    // Its portion rescales from its own serving, in its own unit.
    act(() => result.current.onEditGrams(1, 30));
    expect(result.current.items[1]).toMatchObject({
      foodId: "food-oil",
      portionUnit: "ml",
      estimatedGrams: 30,
      quantity: 0.3,
      kcal: 240,
    });

    let count = 0;
    await act(async () => {
      count = await result.current.confirm("dinner");
    });
    expect(count).toBe(2);
    const dinner = storage.getCachedFuelToday(USER, localDayISO())
      ?.entriesBySlot.dinner;
    const oil = dinner?.find((e) => e.foodId === "food-oil");
    expect(oil).toMatchObject({
      servings: 0.3,
      kcal: 240,
      aiEstimated: false,
      customName: null,
    });
    const ai = dinner?.find((e) => e.foodId === null);
    expect(ai?.aiEstimated).toBe(true);
  });

  it("onEditGrams rescales an item's macros and recomputes the total", () => {
    const { adapters } = makeAdapters();
    const { result } = renderHook(() => useAiDraftItems(), {
      wrapper: wrapper(adapters),
    });
    act(() => result.current.setItems(draftItemsFromEstimate(estimate)));
    act(() => result.current.onEditGrams(0, 90)); // half the grams
    expect(result.current.items[0]?.kcal).toBe(150);
    expect(result.current.totalKcal).toBe(190); // 150 + the 40 kcal oil
  });

  it("confirm logs one entry per kept item and returns the count", async () => {
    const { adapters, storage } = makeAdapters();
    const { result } = renderHook(() => useAiDraftItems(), {
      wrapper: wrapper(adapters),
    });
    act(() => result.current.setItems(draftItemsFromEstimate(estimate)));

    let count = 0;
    await act(async () => {
      count = await result.current.confirm("lunch");
    });
    expect(count).toBe(2); // both foods found
    const lunch = storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot
      .lunch;
    expect(lunch?.length).toBe(2);
    // The AI item's name is persisted as customName so the logged row shows
    // "Grilled chicken breast", not the "Quick entry" fallback.
    expect(lunch?.[0]?.customName).toBe("Grilled chicken breast");
    // Flagged as AI-estimated with the item's own confidence, both on the
    // optimistic row and on the queued wire payload.
    expect(lunch?.[0]?.aiEstimated).toBe(true);
    expect(lunch?.[0]?.aiConfidence).toBe(0.94);
    const fetchMock = globalThis.fetch as unknown as jest.Mock;
    // PER-132: queued logs replay through the batch endpoint.
    const sent = fetchMock.mock.calls
      .filter(([url]) => String(url).endsWith("/nutrition/entries/batch"))
      .flatMap(
        ([, init]) =>
          (
            JSON.parse((init as { body: string }).body) as {
              entries: unknown[];
            }
          ).entries,
      );
    expect(sent).toContainEqual(
      expect.objectContaining({ aiEstimated: true, aiConfidence: 0.94 }),
    );
  });

  it("confirm is a no-op (returns 0) when nothing is kept", async () => {
    const { adapters, storage } = makeAdapters();
    const { result } = renderHook(() => useAiDraftItems(), {
      wrapper: wrapper(adapters),
    });
    act(() =>
      result.current.setItems(
        draftItemsFromEstimate(estimate).map((i) => ({ ...i, on: false })),
      ),
    );

    let count = -1;
    await act(async () => {
      count = await result.current.confirm("lunch");
    });
    expect(count).toBe(0);
    expect(
      storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot.lunch
        .length ?? 0,
    ).toBe(0);
  });

  it("confirm logs multiple kept items", async () => {
    const { adapters, storage } = makeAdapters();
    const { result } = renderHook(() => useAiDraftItems(), {
      wrapper: wrapper(adapters),
    });
    act(() =>
      result.current.setItems(
        draftItemsFromEstimate(estimate).map((i) => ({ ...i, on: true })),
      ),
    );

    let count = 0;
    await act(async () => {
      count = await result.current.confirm("dinner");
    });
    expect(count).toBe(2);
    await waitFor(() =>
      expect(
        storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot.dinner
          .length,
      ).toBe(2),
    );
  });

  it("a double-tap confirm logs the draft exactly once (in-flight guard)", async () => {
    const { adapters, storage } = makeAdapters();
    const { result } = renderHook(() => useAiDraftItems(), {
      wrapper: wrapper(adapters),
    });
    act(() => result.current.setItems(draftItemsFromEstimate(estimate)));

    let first = 0;
    let second = -1;
    await act(async () => {
      // Fire both taps before either resolves — the second must be
      // rejected synchronously by the in-flight ref guard.
      const p1 = result.current.confirm("lunch");
      const p2 = result.current.confirm("lunch");
      [first, second] = await Promise.all([p1, p2]);
    });
    expect(first).toBe(2);
    expect(second).toBe(0);
    expect(
      storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot.lunch
        .length,
    ).toBe(2);
  });

  it("exposes confirming=true while a confirm is in flight, false after", async () => {
    const { adapters } = makeAdapters();
    const { result } = renderHook(() => useAiDraftItems(), {
      wrapper: wrapper(adapters),
    });
    act(() => result.current.setItems(draftItemsFromEstimate(estimate)));
    expect(result.current.confirming).toBe(false);

    let pending: Promise<number> | null = null;
    act(() => {
      pending = result.current.confirm("lunch");
    });
    expect(result.current.confirming).toBe(true);
    await act(async () => {
      await pending;
    });
    expect(result.current.confirming).toBe(false);
  });

  it("zeroing grams then re-editing recovers macros from the original AI basis", () => {
    const { adapters } = makeAdapters();
    const { result } = renderHook(() => useAiDraftItems(), {
      wrapper: wrapper(adapters),
    });
    act(() => result.current.setItems(draftItemsFromEstimate(estimate)));
    const originalKcal = result.current.items[0]!.kcal; // 300 @ 180g

    act(() => result.current.onEditGrams(0, 0)); // cleared input
    expect(result.current.items[0]?.kcal).toBe(0);

    act(() => result.current.onEditGrams(0, 180)); // back to original grams
    expect(result.current.items[0]?.kcal).toBe(originalKcal);

    act(() => result.current.onEditGrams(0, 90)); // and rescaling still works
    expect(result.current.items[0]?.kcal).toBe(originalKcal / 2);
  });

  it("repeated grams edits rescale from the original basis (no cumulative drift)", () => {
    const { adapters } = makeAdapters();
    const { result } = renderHook(() => useAiDraftItems(), {
      wrapper: wrapper(adapters),
    });
    act(() => result.current.setItems(draftItemsFromEstimate(estimate)));
    const originalKcal = result.current.items[0]!.kcal;

    for (const grams of [37, 291, 64, 180]) {
      act(() => result.current.onEditGrams(0, grams));
    }
    // Final edit returned to the original 180g — kcal must be exactly the
    // original, not a drifted product of intermediate roundings.
    expect(result.current.items[0]?.kcal).toBe(originalKcal);
  });
});
