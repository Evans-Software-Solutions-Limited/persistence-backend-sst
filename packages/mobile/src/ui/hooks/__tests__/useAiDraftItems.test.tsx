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
  asShown,
  describeRow,
  draftItemDescribed,
  draftItemFromFood,
  draftItemReplacing,
  draftItemsFromEstimate,
  useAiDraftItems,
  withPortion,
} from "@/ui/hooks/useAiDraftItems";
import { settle } from "../../../../__tests__/test-utils";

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

  it("a 0 g item measured in units starts in and is portioned by count (lead 2)", () => {
    const items = draftItemsFromEstimate({
      foods: [
        {
          ...estimate.foods[0]!,
          name: "Orange juice",
          estimatedGrams: 0,
          quantity: 1,
          unit: "glass",
          kcal: 110,
        },
      ],
      overallConfidence: 0.9,
      notes: null,
    });
    expect(items[0]).toMatchObject({ on: true, byQuantity: true, kcal: 110 });
    expect(items[0]?.fixedKcal).toBeUndefined();
  });

  it("an item with no portion at all starts in with the AI kcal, fixed", () => {
    const items = draftItemsFromEstimate({
      foods: [
        { ...estimate.foods[0]!, estimatedGrams: 0, quantity: 0, kcal: 90 },
      ],
      overallConfidence: 0.9,
      notes: null,
    });
    expect(items[0]).toMatchObject({ on: true, fixedKcal: true, kcal: 90 });
  });
});

describe("useAiDraftItems — portions without grams (lead 2)", () => {
  const juice: AiEstimate = {
    foods: [
      {
        name: "Orange juice",
        quantity: 1,
        unit: "glass",
        estimatedGrams: 0,
        kcal: 110,
        proteinG: 2,
        carbsG: 26,
        fatG: 0,
        confidence: 0.8,
      },
      {
        name: "Smoothie",
        quantity: 0,
        unit: "",
        estimatedGrams: 0,
        kcal: 90,
        proteinG: 1,
        carbsG: 20,
        fatG: 0,
        confidence: 0.75,
      },
    ],
    overallConfidence: 0.8,
    notes: null,
  };

  it("logs both from the start, at the AI kcal", async () => {
    const { adapters, storage } = makeAdapters();
    const { result } = renderHook(() => useAiDraftItems(), {
      wrapper: wrapper(adapters),
    });
    act(() => result.current.setItems(draftItemsFromEstimate(juice)));
    expect(result.current.totalKcal).toBe(200);
    let count = 0;
    await act(async () => {
      count = await result.current.confirm({ mealSlot: "lunch" });
    });
    expect(count).toBe(2);
    const lunch = storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot
      .lunch;
    expect(lunch?.map((e) => e.kcal).sort()).toEqual([110, 90].sort());
  });

  it("a count portion scales kcal per unit", async () => {
    const { adapters } = makeAdapters();
    const { result } = renderHook(() => useAiDraftItems(), {
      wrapper: wrapper(adapters),
    });
    act(() => result.current.setItems(draftItemsFromEstimate(juice)));
    act(() => result.current.onEditGrams(0, 1.5));
    expect(result.current.items[0]).toMatchObject({
      quantity: 1.5,
      kcal: 165,
      carbsG: 39,
      estimatedGrams: 0,
      on: true,
    });
    act(() => result.current.onEditGrams(0, 0));
    expect(result.current.items[0]?.on).toBe(false);
    await settle();
  });

  it("with no basis, a typed portion keeps the AI kcal and stays marked", async () => {
    const { adapters } = makeAdapters();
    const { result } = renderHook(() => useAiDraftItems(), {
      wrapper: wrapper(adapters),
    });
    act(() => result.current.setItems(draftItemsFromEstimate(juice)));
    act(() => result.current.onEditGrams(1, 300));
    expect(result.current.items[1]).toMatchObject({
      estimatedGrams: 300,
      kcal: 90,
      fixedKcal: true,
      on: true,
    });
    act(() => result.current.onEditGrams(1, 0));
    expect(result.current.items[1]?.on).toBe(false);
    await settle();
  });
});

describe("draftItemFromFood", () => {
  it("rounds a gram serving to what the chip shows, and logs that", () => {
    const row = draftItemFromFood({
      ...OIL,
      servingUnit: "g",
      servingQuantity: 28.35,
    } as unknown as Food);
    expect(row.estimatedGrams).toBe(28);
    expect(row.quantity).toBeCloseTo(0.28, 10);
  });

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
      await result.current.confirm({ mealSlot: "lunch" });
    });
    expect(
      storage.getCachedFuelToday(USER, pastDay)?.entriesBySlot.lunch.length,
    ).toBe(2);
    expect(
      storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot.lunch
        .length ?? 0,
    ).toBe(0);
  });

  it("starts with an empty item list and 0 total", async () => {
    const { adapters } = makeAdapters();
    const { result } = renderHook(() => useAiDraftItems(), {
      wrapper: wrapper(adapters),
    });
    expect(result.current.items).toEqual([]);
    expect(result.current.totalKcal).toBe(0);
    await settle();
  });

  it("setItems seeds the draft and totalKcal sums only kept items", async () => {
    const { adapters } = makeAdapters();
    const { result } = renderHook(() => useAiDraftItems(), {
      wrapper: wrapper(adapters),
    });
    act(() => result.current.setItems(draftItemsFromEstimate(estimate)));
    expect(result.current.items).toHaveLength(2);
    expect(result.current.totalKcal).toBe(340); // check-this items count too
    await settle();
  });

  it("a portion typed to 0 drops the item; a new portion brings it back", async () => {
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
    await settle();
  });

  it("a searched count food logs 1.5 servings when 1.5 is typed (lead 1)", async () => {
    const { adapters, storage } = makeAdapters();
    const BAGEL = {
      ...OIL,
      id: "food-bagel",
      name: "Bagel",
      servingSize: 2,
      servingUnit: "halves",
      servingQuantity: null,
      kcal: 250,
    } as unknown as Food;
    storage.cacheFoods([BAGEL]);
    const { result } = renderHook(() => useAiDraftItems(), {
      wrapper: wrapper(adapters),
    });
    act(() => result.current.addFood(BAGEL));
    expect(result.current.items[0]).toMatchObject({
      estimatedGrams: 2,
      quantity: 1,
    });
    act(() => result.current.onEditGrams(0, 1.5));
    // 1.5 halves of a 2-half basis = 0.75 servings, unrounded.
    expect(result.current.items[0]?.estimatedGrams).toBe(1.5);
    expect(result.current.items[0]?.quantity).toBe(0.75);
    // Grams-style rounding never applies to a count: 1.25 stays 1.25.
    act(() => result.current.onEditGrams(0, 1.25));
    expect(result.current.items[0]?.quantity).toBe(0.625);
    await act(async () => {
      await result.current.confirm({ mealSlot: "snack" });
    });
    const snack = storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot
      .snack;
    expect(snack?.[0]?.servings).toBe(0.625);
  });

  it("a serving under 0.5 ml never rounds to 0, and a typed portion logs (lead 5)", async () => {
    const { adapters, storage } = makeAdapters();
    const DROPS = {
      ...OIL,
      id: "food-drops",
      name: "Vanilla extract",
      servingSize: 100,
      servingUnit: "ml",
      servingQuantity: 0.2,
      kcal: 800,
      fatG: 0,
    } as unknown as Food;
    storage.cacheFoods([DROPS]);
    const { result } = renderHook(() => useAiDraftItems(), {
      wrapper: wrapper(adapters),
    });
    act(() => result.current.addFood(DROPS));
    expect(result.current.items[0]?.estimatedGrams).toBe(0.2);
    expect(result.current.items[0]?.quantity).toBeCloseTo(0.002, 10);
    act(() => result.current.onEditGrams(0, 5));
    expect(result.current.items[0]).toMatchObject({
      estimatedGrams: 5,
      quantity: 5 / 100,
      kcal: 40,
      on: true,
    });
    await act(async () => {
      await result.current.confirm({ mealSlot: "snack" });
    });
    const logged = storage.getCachedFuelToday(USER, localDayISO())
      ?.entriesBySlot.snack?.[0];
    expect(logged?.servings).toBe(0.05);
    expect(logged?.kcal).toBe(40);
  });

  it("0.6 ml typed stores and logs 0.6 ml, not 1 (lead 6)", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheFoods([OIL]);
    const { result } = renderHook(() => useAiDraftItems(), {
      wrapper: wrapper(adapters),
    });
    act(() => result.current.addFood(OIL));
    act(() => result.current.onEditGrams(0, 0.6));
    expect(result.current.items[0]?.estimatedGrams).toBe(0.6);
    expect(result.current.items[0]?.quantity).toBeCloseTo(0.006, 10);
    await act(async () => {
      await result.current.confirm({ mealSlot: "snack" });
    });
    const logged = storage.getCachedFuelToday(USER, localDayISO())
      ?.entriesBySlot.snack?.[0];
    expect(logged?.servings).toBeCloseTo(0.006, 10);
  });

  it("a typed fraction of a gram is kept whole, as the chip shows it", async () => {
    const { adapters } = makeAdapters();
    const { result } = renderHook(() => useAiDraftItems(), {
      wrapper: wrapper(adapters),
    });
    act(() => result.current.addFood(OIL));
    act(() => result.current.onEditGrams(0, 20.4));
    expect(result.current.items[0]?.estimatedGrams).toBe(20);
    expect(result.current.items[0]?.quantity).toBeCloseTo(0.2, 10);
    await settle();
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
      count = await result.current.confirm({ mealSlot: "dinner" });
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

  it("onEditGrams rescales an item's macros and recomputes the total", async () => {
    const { adapters } = makeAdapters();
    const { result } = renderHook(() => useAiDraftItems(), {
      wrapper: wrapper(adapters),
    });
    act(() => result.current.setItems(draftItemsFromEstimate(estimate)));
    act(() => result.current.onEditGrams(0, 90)); // half the grams
    expect(result.current.items[0]?.kcal).toBe(150);
    expect(result.current.totalKcal).toBe(190); // 150 + the 40 kcal oil
    await settle();
  });

  it("confirm logs one entry per kept item and returns the count", async () => {
    const { adapters, storage } = makeAdapters();
    const { result } = renderHook(() => useAiDraftItems(), {
      wrapper: wrapper(adapters),
    });
    act(() => result.current.setItems(draftItemsFromEstimate(estimate)));

    let count = 0;
    await act(async () => {
      count = await result.current.confirm({ mealSlot: "lunch" });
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
      count = await result.current.confirm({ mealSlot: "lunch" });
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
      count = await result.current.confirm({ mealSlot: "dinner" });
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
      const p1 = result.current.confirm({ mealSlot: "lunch" });
      const p2 = result.current.confirm({ mealSlot: "lunch" });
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
      pending = result.current.confirm({ mealSlot: "lunch" });
    });
    expect(result.current.confirming).toBe(true);
    await act(async () => {
      await pending;
    });
    expect(result.current.confirming).toBe(false);
  });

  it("zeroing grams then re-editing recovers macros from the original AI basis", async () => {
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
    await settle();
  });

  it("repeated grams edits rescale from the original basis (no cumulative drift)", async () => {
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
    await settle();
  });
});

// PER-174: the draft logs into one of Your meals, not just a slot.
describe("useAiDraftItems — Your meals", () => {
  it("confirm logs every kept item, AI or searched, into the meal's id", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheFoods([OIL]);
    const { result } = renderHook(() => useAiDraftItems(), {
      wrapper: wrapper(adapters),
    });
    act(() =>
      result.current.setItems(draftItemsFromEstimate(estimate).slice(0, 1)),
    );
    act(() => result.current.addFood(OIL));
    await act(async () => {
      await result.current.confirm({
        mealSlot: "snack",
        userMealId: "meal-4",
      });
    });
    const snack = storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot
      .snack;
    expect(snack).toHaveLength(2);
    expect(snack?.map((e) => e.userMealId)).toEqual(["meal-4", "meal-4"]);
  });
});

describe("Brad, 15 Dec: untick, correct, rename", () => {
  const STEAK: Food = {
    id: "f-steak",
    name: "Sirloin steak",
    brand: null,
    barcode: null,
    kcal: 200,
    proteinG: 30,
    carbsG: 0,
    fatG: 9,
    servingSize: 100,
    servingUnit: "g",
    servingQuantity: null,
    source: "usda",
    createdBy: null,
  };
  const BAGEL: Food = {
    ...STEAK,
    id: "f-bagel",
    name: "Bagel",
    kcal: 250,
    servingSize: 1,
    servingUnit: "bagel",
  };
  const PACK: Food = { ...STEAK, id: "f-pack", servingQuantity: 240 };

  function setup() {
    const { adapters, storage } = makeAdapters();
    const hook = renderHook(() => useAiDraftItems(), {
      wrapper: wrapper(adapters),
    });
    act(() => hook.result.current.setItems(draftItemsFromEstimate(estimate)));
    return { result: hook.result, storage };
  }

  it("draftItemFromFood keeps a weighed food's own serving for the editor", () => {
    expect(draftItemFromFood(PACK).foodServing).toBe(240);
    expect(draftItemFromFood(STEAK).foodServing).toBeUndefined();
    expect(draftItemFromFood(BAGEL).foodServing).toBeUndefined();
  });

  it("toggle unticks and reticks; an unticked row isn't logged or counted", async () => {
    const { result, storage } = setup();
    act(() => result.current.toggle(0));
    expect(result.current.items[0]).toMatchObject({ off: true, on: false });
    expect(result.current.totalKcal).toBe(40);
    // A portion typed on an unticked row keeps it unticked.
    act(() => result.current.onEditGrams(0, 90));
    expect(result.current.items[0]).toMatchObject({
      off: true,
      on: false,
      kcal: 150,
    });
    await act(async () => {
      expect(await result.current.confirm({ mealSlot: "lunch" })).toBe(1);
    });
    const lunch = storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot
      .lunch;
    expect(lunch?.map((e) => e.customName)).toEqual(["Olive oil drizzle"]);
    act(() => result.current.toggle(0));
    expect(result.current.items[0]).toMatchObject({ off: false, on: true });
    expect(result.current.totalKcal).toBe(190);
  });

  it("reticking a row at 0 g leaves it out until it has a portion", async () => {
    const { result } = setup();
    act(() => result.current.onEditGrams(0, 0));
    act(() => result.current.toggle(0));
    act(() => result.current.toggle(0));
    expect(result.current.items[0]).toMatchObject({ off: false, on: false });
    await settle();
  });

  it("replaceWithFood: the chosen food at the AI's grams, logging as that food", async () => {
    const { result, storage } = setup();
    act(() => result.current.onEditGrams(0, 150));
    act(() => result.current.replaceWithFood(0, STEAK));
    expect(result.current.items[0]).toMatchObject({
      name: "Sirloin steak",
      foodId: "f-steak",
      estimatedGrams: 150,
      quantity: 1.5,
      kcal: 300,
      on: true,
    });
    expect(result.current.items[0]?.aiOriginal?.name).toBe(
      "Grilled chicken breast",
    );
    expect(result.current.basisAt(0)?.foodId).toBe("f-steak");
    // A later amount edit scales from the food.
    act(() => result.current.onEditGrams(0, 50));
    expect(result.current.items[0]).toMatchObject({ kcal: 100 });
    await act(async () => {
      await result.current.confirm({ mealSlot: "dinner" });
    });
    const dinner = storage.getCachedFuelToday(USER, localDayISO())
      ?.entriesBySlot.dinner;
    expect(dinner?.find((e) => e.foodId === "f-steak")).toMatchObject({
      servings: 0.5,
      aiEstimated: false,
    });
  });

  it("replacing twice keeps the AI's own item; restoreAi puts it back", async () => {
    const { result } = setup();
    act(() => result.current.toggle(0));
    act(() => result.current.replaceWithFood(0, STEAK));
    expect(result.current.items[0]).toMatchObject({ off: true, on: false });
    act(() => result.current.replaceWithFood(0, PACK));
    expect(result.current.items[0]?.foodId).toBe("f-pack");
    expect(result.current.items[0]?.aiOriginal?.name).toBe(
      "Grilled chicken breast",
    );
    act(() => result.current.restoreAi(0));
    expect(result.current.items[0]).toMatchObject({
      name: "Grilled chicken breast",
      kcal: 300,
      off: true,
      on: false,
    });
    expect(result.current.items[0]?.foodId).toBeUndefined();
    // Nothing to restore: no change; an unknown row: no change.
    const before = result.current.items;
    act(() => result.current.restoreAi(1));
    act(() => result.current.replaceWithFood(5, STEAK));
    expect(result.current.items).toEqual(before);
    await settle();
  });

  it("a row reticked after a fix while unticked logs and shows ticked after an amount edit", async () => {
    const { result, storage } = setup();
    act(() => result.current.toggle(0));
    act(() => result.current.replaceWithFood(0, STEAK));
    act(() => result.current.toggle(0));
    act(() => result.current.onEditGrams(0, 50));
    expect(result.current.items[0]).toMatchObject({
      off: false,
      on: true,
      kcal: 100,
    });
    // Untick again, edit: stays out. Same after "Keep as AI estimate".
    act(() => result.current.toggle(0));
    act(() => result.current.onEditGrams(0, 80));
    expect(result.current.items[0]).toMatchObject({ off: true, on: false });
    act(() => result.current.restoreAi(0));
    act(() => result.current.toggle(0));
    act(() => result.current.onEditGrams(0, 100));
    expect(result.current.items[0]).toMatchObject({ off: false, on: true });
    await act(async () => {
      expect(await result.current.confirm({ mealSlot: "lunch" })).toBe(2);
    });
    const lunch = storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot
      .lunch;
    expect(lunch?.map((e) => e.customName)).toContain("Grilled chicken breast");
  });

  it("fixing a fixed row again reads its portion in the food's unit", () => {
    const SLICE: Food = {
      ...STEAK,
      id: "f-slice",
      name: "Toast",
      kcal: 80,
      servingSize: 2,
      servingUnit: "slice",
    };
    const RYE: Food = { ...SLICE, id: "f-rye", name: "Rye toast" };
    const ai = draftItemsFromEstimate(estimate)[0]!; // 180 g
    const toast = draftItemReplacing(ai, ai, SLICE); // its own 2 slices
    expect(toast).toMatchObject({ estimatedGrams: 2, quantity: 1 });
    // Not 2 g of steak: the slices don't convert, so steak's own serving.
    expect(draftItemReplacing(toast, ai, STEAK)).toMatchObject({
      estimatedGrams: 100,
      kcal: 200,
    });
    // Slices to slices: 3 slices stay 3 slices (1.5 servings), not 1 slice.
    const three = withPortion(toast, 3);
    expect(draftItemReplacing(three, ai, RYE)).toMatchObject({
      estimatedGrams: 3,
      quantity: 1.5,
      kcal: 120,
    });
    // A weighed fix to another weighed food keeps its grams.
    const steak = withPortion(draftItemReplacing(ai, ai, STEAK), 150);
    expect(draftItemReplacing(steak, ai, PACK)).toMatchObject({
      estimatedGrams: 150,
    });
  });

  it("a counted food takes the AI's count in the same unit, else its own serving", () => {
    const ai = {
      ...draftItemsFromEstimate(estimate)[0]!,
      estimatedGrams: 0,
      quantity: 2,
      unit: "Bagel",
      byQuantity: true,
    };
    expect(draftItemReplacing(ai, ai, BAGEL)).toMatchObject({
      estimatedGrams: 2,
      quantity: 2,
      kcal: 500,
    });
    const piece = draftItemsFromEstimate(estimate)[0]!; // 1 piece, 180 g
    expect(draftItemReplacing(piece, piece, BAGEL)).toMatchObject({
      estimatedGrams: 1,
      kcal: 250,
    });
    // A drink with no grams onto a weighed food: the food's own serving.
    expect(draftItemReplacing(ai, ai, STEAK)).toMatchObject({
      estimatedGrams: 100,
      kcal: 200,
    });
    expect(draftItemReplacing(ai, ai, STEAK).box).toBeUndefined();
  });

  it("rename keeps an AI row an estimate under the new name; blank is ignored", async () => {
    const { result, storage } = setup();
    act(() => result.current.rename(0, "  Turkey breast "));
    expect(result.current.items[0]?.name).toBe("Turkey breast");
    expect(result.current.basisAt(0)?.name).toBe("Turkey breast");
    // The basis keeps the new name through an amount edit.
    act(() => result.current.onEditGrams(0, 90));
    expect(result.current.items[0]?.name).toBe("Turkey breast");
    act(() => result.current.rename(0, "   "));
    act(() => result.current.rename(9, "Nope"));
    expect(result.current.items[0]?.name).toBe("Turkey breast");
    await act(async () => {
      await result.current.confirm({ mealSlot: "snack" });
    });
    const snack = storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot
      .snack;
    expect(snack?.find((e) => e.customName === "Turkey breast")).toMatchObject({
      aiEstimated: true,
    });
  });
});

describe("Brad, 27 Dec: a wrong food typed over and estimated again", () => {
  const thigh = {
    name: "Chicken thigh, roasted",
    quantity: 1,
    unit: "piece",
    estimatedGrams: 100,
    kcal: 210,
    proteinG: 25,
    carbsG: 0,
    fatG: 12,
    confidence: 0.7,
  };
  const answer = (...foods: AiEstimate["foods"]): AiEstimate => ({
    foods,
    overallConfidence: 0.7,
    notes: null,
  });
  const box = { x: 0.1, y: 0.1, width: 0.2, height: 0.2 };
  const scallop = {
    ...draftItemsFromEstimate(estimate)[0]!,
    name: "Seared scallop",
    estimatedGrams: 40,
    kcal: 50,
    box,
  };

  it("asks with the row's portion, unless there is none", () => {
    expect(describeRow(scallop, "chicken thigh")).toBe("40 g chicken thigh");
    expect(describeRow({ ...scallop, estimatedGrams: 0 }, "duck")).toBe("duck");
    const cup = { ...scallop, byQuantity: true, quantity: 1.25, unit: "cup" };
    expect(describeRow(cup, "soy milk")).toBe("1.25 cup soy milk");
  });

  it.each([
    "200g duck",
    "2 eggs",
    "two eggs",
    "1½ eggs",
    "⅓ avocado",
    "half an avocado",
    "a cup of milk",
    "a slice of pizza",
    "a dozen wings",
    "zwölf Nüsse",
    "eine halbe Avocado",
    "eine Scheibe Brot",
    "ein Glas Milch",
    "ein Stück Kuchen",
    "a tbsp of peanut butter",
    "a tsp sugar",
    "a pint of lager",
    "a wedge of cheese",
    "ein EL Öl",
    "ein Liter Milch",
    // Names that only look like amounts go the same way.
    "2% milk",
    "7 Up",
    "4 cheese pizza",
  ])("%s may hold an amount, so the AI is told both and decides", (typed) => {
    const asked = describeRow(scallop, typed);
    expect(asked.startsWith(`${typed} (`)).toBe(true);
    expect(asked).toContain("40 g");
    // The AI's portion and name stand.
    expect(
      draftItemDescribed(scallop, scallop, typed, answer(thigh)),
    ).toMatchObject({ name: thigh.name, estimatedGrams: 100, kcal: 210 });
  });

  it.each([
    ["a chicken thigh", "Chicken thigh"],
    ["An egg", "Egg"],
    ["ein Hähnchenschenkel", "Hähnchenschenkel"],
    ["eintopf", "Eintopf"],
    ["bone marrow", "Bone marrow"],
    ["cupcake", "Cupcake"],
    ["tofu", "Tofu"],
    ["potato", "Potato"],
    ["elderberry", "Elderberry"],
  ])("%s holds no amount, so the row's portion stays", (typed, name) => {
    expect(describeRow(scallop, typed)).toMatch(/^40 g \S/);
    expect(
      draftItemDescribed(scallop, scallop, typed, answer(thigh)),
    ).toMatchObject({ name, estimatedGrams: 40, kcal: 84 });
  });

  it("small macros survive a later, bigger amount", async () => {
    const { adapters } = makeAdapters();
    const { result } = renderHook(() => useAiDraftItems(), {
      wrapper: wrapper(adapters),
    });
    act(() => result.current.setItems([{ ...scallop, estimatedGrams: 5 }]));
    await settle();
    const mayo = { ...thigh, estimatedGrams: 5, kcal: 36, proteinG: 0.1 };
    act(() => {
      result.current.replaceWithEstimate(
        0,
        "mayonnaise",
        answer({ ...mayo, fatG: 3.8 }),
      );
    });
    expect(result.current.items[0]).toMatchObject({ proteinG: 0, fatG: 4 });
    act(() => result.current.onEditGrams(0, 50));
    expect(result.current.items[0]).toMatchObject({
      kcal: 360,
      proteinG: 1,
      fatG: 38,
    });
  });

  it("keeps the row's grams, box and tick, whatever portion the AI answers for", () => {
    const next = draftItemDescribed(
      { ...scallop, off: true, on: false },
      scallop,
      "chicken thigh",
      answer(thigh),
    )!;
    expect(asShown(next)).toMatchObject({
      name: "Chicken thigh",
      estimatedGrams: 40,
      kcal: 84,
      proteinG: 10,
      fatG: 5,
      confidence: 0.7,
      box,
      off: true,
      on: false,
      aiOriginal: scallop,
    });
    expect(next.foodId).toBeUndefined();
  });

  it("takes a typed amount over the row's, under the AI's name for it", () => {
    expect(
      draftItemDescribed(
        scallop,
        scallop,
        "100 g chicken thigh",
        answer(thigh),
      ),
    ).toMatchObject({
      name: "Chicken thigh, roasted",
      estimatedGrams: 100,
      kcal: 210,
    });
  });

  it("stays one row when the AI splits the words into several foods", () => {
    const rice = { ...thigh, name: "Rice", kcal: 130, confidence: 0.5 };
    expect(
      asShown(
        draftItemDescribed(
          scallop,
          scallop,
          "chicken and rice",
          answer(thigh, rice),
        )!,
      ),
    ).toMatchObject({
      name: "Chicken and rice",
      estimatedGrams: 40,
      kcal: 68,
      confidence: 0.5,
    });
    // One of them has no grams: the calories stand as given.
    expect(
      draftItemDescribed(
        scallop,
        scallop,
        "chicken and rice",
        answer(thigh, { ...rice, estimatedGrams: 0 }),
      ),
    ).toMatchObject({ kcal: 340, fixedKcal: true, on: true });
  });

  it("changes nothing when the AI finds no food, or the row is gone", async () => {
    const { adapters } = makeAdapters();
    const { result } = renderHook(() => useAiDraftItems(), {
      wrapper: wrapper(adapters),
    });
    act(() => result.current.setItems([scallop]));
    await settle();
    let changed = true;
    act(() => {
      changed = result.current.replaceWithEstimate(0, "xyzzy", answer());
    });
    expect(changed).toBe(false);
    act(() => {
      changed = result.current.replaceWithEstimate(4, "duck", answer(thigh));
    });
    expect(changed).toBe(false);
    expect(result.current.items).toEqual([scallop]);
  });

  it("a later amount scales from the new food, and the AI's own row comes back", async () => {
    const { adapters } = makeAdapters();
    const { result } = renderHook(() => useAiDraftItems(), {
      wrapper: wrapper(adapters),
    });
    act(() => result.current.setItems([scallop]));
    await settle();
    act(() => {
      result.current.replaceWithEstimate(0, "chicken thigh", answer(thigh));
    });
    // Typed over a second time: still the photo's own row underneath.
    act(() => {
      result.current.replaceWithEstimate(0, "duck", answer(thigh));
    });
    expect(result.current.items[0]?.aiOriginal?.name).toBe("Seared scallop");
    act(() => result.current.onEditGrams(0, 80));
    expect(result.current.items[0]).toMatchObject({ name: "Duck", kcal: 168 });
    act(() => result.current.restoreAi(0));
    expect(result.current.items[0]).toMatchObject({
      name: "Seared scallop",
      kcal: 50,
    });
  });
});
