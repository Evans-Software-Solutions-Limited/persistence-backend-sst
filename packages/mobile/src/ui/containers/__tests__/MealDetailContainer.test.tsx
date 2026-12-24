import { act, render, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import * as Haptics from "expo-haptics";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import type { Food, Meal } from "@/domain/models/nutrition";
import { fail, ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { localDayISO, previousDayISO } from "@/shared/utils";
import { useFuelSheets } from "@/state/fuel-sheets";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import type { MealDetailPresenterProps } from "@/ui/presenters/MealDetailPresenter";
import type { LogMealSheetProps } from "@/ui/presenters/fuel/LogMealSheetPresenter";
import type { AddToPlanSheetProps } from "@/ui/presenters/fuel/AddToPlanSheetPresenter";
import { MealDetailContainer } from "../MealDetailContainer";
import { settle } from "../../../../__tests__/test-utils";
import { holdCall } from "../../../../__tests__/holdCall";
import { settleDelay } from "../../../../__tests__/settle";

const mockProbe: { last: MealDetailPresenterProps | null } = { last: null };
jest.mock("@/ui/presenters/MealDetailPresenter", () => ({
  MealDetailPresenter: (props: MealDetailPresenterProps) => {
    mockProbe.last = props;
    return null;
  },
}));

const mockSheets: {
  log: LogMealSheetProps | null;
  plan: AddToPlanSheetProps | null;
} = { log: null, plan: null };
jest.mock("@/ui/presenters/fuel/LogMealSheetPresenter", () => ({
  LogMealSheetPresenter: (props: LogMealSheetProps) => {
    mockSheets.log = props;
    return null;
  },
}));
jest.mock("@/ui/presenters/fuel/AddToPlanSheetPresenter", () => ({
  AddToPlanSheetPresenter: (props: AddToPlanSheetProps) => {
    mockSheets.plan = props;
    return null;
  },
}));

const mockRouterBack = jest.fn();
jest.mock("expo-router", () => ({
  __esModule: true,
  router: { back: (...args: unknown[]) => mockRouterBack(...args) },
}));

(globalThis as Record<string, unknown>).fetch = jest.fn(async () => ({
  ok: true,
  status: 200,
  headers: { get: () => null },
  json: async () => ({ data: {} }),
}));

const USER = "user-1";

const food: Food = {
  id: "f1",
  name: "Oats",
  brand: null,
  barcode: null,
  kcal: 300,
  proteinG: 10,
  carbsG: 50,
  fatG: 5,
  servingSize: 100,
  servingUnit: "g",
  servingQuantity: null,
  source: "user",
  createdBy: USER,
};

function buildMeal(overrides: Partial<Meal> = {}): Meal {
  return {
    id: "m1",
    userId: USER,
    name: "Standard breakfast",
    photoUrl: null,
    totalKcal: 480,
    totalProteinG: 30,
    totalCarbsG: 50,
    totalFatG: 12,
    items: [],
    ...overrides,
  };
}

function makeAdapters(): {
  adapters: Adapters;
  api: InMemoryApiAdapter;
  storage: InMemoryStorageAdapter;
} {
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
  return {
    api,
    storage,
    adapters: {
      api,
      auth,
      storage,
      health: {} as Adapters["health"],
      notifications: {} as Adapters["notifications"],
      netInfo: {} as Adapters["netInfo"],
    },
  };
}

function Wrapper({
  adapters,
  children,
}: {
  adapters: Adapters;
  children: ReactNode;
}) {
  return <AdapterProvider adapters={adapters}>{children}</AdapterProvider>;
}

describe("MealDetailContainer", () => {
  beforeEach(() => {
    mockProbe.last = null;
    mockRouterBack.mockClear();
    mockSheets.log = null;
    mockSheets.plan = null;
    jest.clearAllMocks();
    act(() =>
      useFuelSheets.setState({
        sheet: null,
        slot: "breakfast",
        date: localDayISO(),
        rev: 0,
      }),
    );
  });

  it("finds the meal in the cached list and renders its macros", async () => {
    const { adapters, api, storage } = makeAdapters();
    storage.cacheMeal(USER, buildMeal());
    jest
      .spyOn(api, "getMeal")
      .mockResolvedValue(
        fail({ kind: "api", code: "server", message: "down", status: 500 }),
      );

    render(
      <Wrapper adapters={adapters}>
        <MealDetailContainer id="m1" />
      </Wrapper>,
    );

    await waitFor(() => expect(mockProbe.last?.found).toBe(true));
    expect(mockProbe.last?.name).toBe("Standard breakfast");
    expect(mockProbe.last?.kcal).toBe(480);
    expect(mockProbe.last?.proteinG).toBe(30);
    // The list cache has no item detail: no ingredients, no food count.
    expect(mockProbe.last?.ingredients).toEqual([]);
    expect(mockProbe.last?.foodCount).toBeNull();
    expect(mockProbe.last?.photoUrl).toBeNull();
  });

  it("lists ingredients from the food cache when the cached meal has item detail (e.g. freshly saved)", async () => {
    const { adapters, api, storage } = makeAdapters();
    storage.cacheFoods([food]);
    storage.cacheMeal(
      USER,
      buildMeal({
        items: [
          {
            id: "mi1",
            foodId: "f1",
            recipeId: null,
            servings: 1,
            sortOrder: 0,
          },
        ],
      }),
    );
    jest
      .spyOn(api, "getMeal")
      .mockResolvedValue(
        fail({ kind: "api", code: "server", message: "down", status: 500 }),
      );

    render(
      <Wrapper adapters={adapters}>
        <MealDetailContainer id="m1" />
      </Wrapper>,
    );

    await waitFor(() =>
      expect(mockProbe.last?.ingredients).toEqual([
        {
          id: "mi1",
          name: "Oats",
          kcal: 300,
          macros: "50g C · 5g F · 10g P",
          amount: "100 g",
        },
      ]),
    );
    expect(mockProbe.last?.foodCount).toBe(1);
  });

  it("resolves a recipe-referenced item and skips one that resolves to neither a food nor a recipe", async () => {
    const { adapters, api, storage } = makeAdapters();
    storage.cacheRecipe(USER, {
      id: "r1",
      userId: USER,
      name: "Protein oats",
      photoUrl: null,
      servings: 1,
      instructions: null,
      source: "manual",
      sourceUrl: null,
      totalKcal: 420,
      totalProteinG: 32,
      totalCarbsG: 58,
      totalFatG: 8,
      ingredients: [],
    });
    storage.cacheMeal(
      USER,
      buildMeal({
        items: [
          {
            id: "mi1",
            foodId: null,
            recipeId: "r1",
            servings: 1,
            sortOrder: 0,
          },
          {
            id: "mi2",
            foodId: null,
            recipeId: null,
            servings: 1,
            sortOrder: 1,
          },
        ],
      }),
    );
    jest
      .spyOn(api, "getMeal")
      .mockResolvedValue(
        fail({ kind: "api", code: "server", message: "down", status: 500 }),
      );

    render(
      <Wrapper adapters={adapters}>
        <MealDetailContainer id="m1" />
      </Wrapper>,
    );

    await waitFor(() =>
      expect(mockProbe.last?.ingredients).toEqual([
        {
          id: "mi1",
          name: "Protein oats",
          kcal: 420,
          macros: "58g C · 8g F · 32g P",
          amount: "1 serving",
        },
      ]),
    );
    expect(mockProbe.last?.foodCount).toBe(2);
  });

  it("fetches GET /meals/:id and lists every ingredient from the items' own food / recipe, then keeps them cached", async () => {
    const { adapters, api, storage } = makeAdapters();
    // The list cache: the meal without item detail (GET /meals omits it).
    storage.cacheMeal(USER, buildMeal({ name: "Bagel breakfast" }));
    const bagel: Food = {
      ...food,
      id: "f-bagel",
      name: "Bagel",
      kcal: 230,
      proteinG: 8.9,
      carbsG: 46,
      fatG: 1.2,
      servingSize: 1,
      servingUnit: "bagel",
    };
    const detail = buildMeal({
      name: "Bagel breakfast",
      photoUrl: "https://example.com/b.jpg",
      items: [
        {
          id: "mi2",
          foodId: null,
          recipeId: "r9",
          servings: 2,
          sortOrder: 1,
          food: null,
          recipe: {
            id: "r9",
            name: "Avocado smash",
            servings: 4,
            totalKcal: 680,
            totalProteinG: 8,
            totalCarbsG: 12,
            totalFatG: 64,
          },
        },
        {
          id: "mi1",
          foodId: "f-bagel",
          recipeId: null,
          servings: 1,
          sortOrder: 0,
          food: bagel,
          recipe: null,
        },
      ],
    });
    const getMeal = jest.spyOn(api, "getMeal").mockResolvedValue(ok(detail));

    render(
      <Wrapper adapters={adapters}>
        <MealDetailContainer id="m1" />
      </Wrapper>,
    );

    await waitFor(() => expect(mockProbe.last?.ingredients).toHaveLength(2));
    expect(getMeal).toHaveBeenCalledWith("m1");
    expect(mockProbe.last?.ingredients).toEqual([
      {
        id: "mi1",
        name: "Bagel",
        kcal: 230,
        macros: "46g C · 1.2g F · 8.9g P",
        amount: "1 bagel",
      },
      {
        id: "mi2",
        name: "Avocado smash",
        kcal: 340,
        macros: "6g C · 32g F · 4g P",
        amount: "2 servings",
      },
    ]);
    expect(mockProbe.last?.foodCount).toBe(2);
    expect(mockProbe.last?.photoUrl).toBe("https://example.com/b.jpg");
    // Written back so the ingredients stay visible offline.
    expect(
      storage.getCachedMeals(USER).find((m) => m.id === "m1")?.items,
    ).toHaveLength(2);
    expect(storage.getCachedFoodById("f-bagel")?.name).toBe("Bagel");
  });

  it("keeps the ingredients when a GET /meals list lands after the detail, and offline afterwards", async () => {
    const { adapters, api, storage } = makeAdapters();
    const detail = buildMeal({
      items: [
        {
          id: "mi1",
          foodId: "f1",
          recipeId: null,
          servings: 1,
          sortOrder: 0,
          food,
          recipe: null,
        },
      ],
    });
    jest.spyOn(api, "getMeal").mockResolvedValue(ok(detail));
    const first = render(
      <Wrapper adapters={adapters}>
        <MealDetailContainer id="m1" />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.ingredients).toHaveLength(1));

    // The Meals tab's list refresh lands later: items omitted.
    act(() => storage.cacheMeals(USER, [buildMeal({ name: "Renamed" })]));
    first.unmount();

    // Offline: the detail fetch fails; the cache still has the ingredients.
    jest
      .spyOn(api, "getMeal")
      .mockResolvedValue(
        fail({ kind: "api", code: "network", message: "offline" }),
      );
    Object.assign(mockProbe, { last: null }); // forget the first render
    render(
      <Wrapper adapters={adapters}>
        <MealDetailContainer id="m1" />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.found).toBe(true));
    // The list's name, the detail's ingredients.
    expect(mockProbe.last?.name).toBe("Renamed");
    expect(mockProbe.last?.ingredients.map((i) => i.name)).toEqual(["Oats"]);
  });

  it("a cached meal that 404s (deleted elsewhere) shows not found and is dropped from the cache", async () => {
    const { adapters, api, storage } = makeAdapters();
    storage.cacheMeal(USER, buildMeal());
    jest.spyOn(api, "getMeal").mockResolvedValue(
      fail({
        kind: "api",
        code: "not_found",
        message: "meal_not_found",
        status: 404,
      }),
    );
    render(
      <Wrapper adapters={adapters}>
        <MealDetailContainer id="m1" />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.found).toBe(false));
    expect(mockProbe.last?.isLoading).toBe(false);
    expect(mockProbe.last?.error).toBeNull();
    // No stale copy with a live "Log meal".
    expect(mockSheets.log?.visible).toBe(false);
    act(() => mockProbe.last!.onLog());
    expect(mockSheets.log?.visible).toBe(false);
    await waitFor(() => expect(storage.getCachedMeals(USER)).toEqual([]));
  });

  it("stays not found after the cache drop wakes a refetch that fails offline", async () => {
    const { adapters, api, storage } = makeAdapters();
    storage.cacheMeal(USER, buildMeal());
    // Make the cache drop notify, as the SQLite adapter's change bus does.
    const remove = storage.removeCachedMeal.bind(storage);
    jest
      .spyOn(storage, "removeCachedMeal")
      .mockImplementation((userId: string, mealId: string) => {
        remove(userId, mealId);
        storage.emitChange("cached_meals");
      });
    const getMeal = jest
      .spyOn(api, "getMeal")
      .mockResolvedValueOnce(
        fail({
          kind: "api",
          code: "not_found",
          message: "meal_not_found",
          status: 404,
        }),
      )
      .mockResolvedValue(
        fail({ kind: "api", code: "network", message: "offline" }),
      );
    render(
      <Wrapper adapters={adapters}>
        <MealDetailContainer id="m1" />
      </Wrapper>,
    );
    await waitFor(() => expect(storage.removeCachedMeal).toHaveBeenCalled());
    // The woken refresh (and any retry) fails offline.
    await waitFor(() => expect(getMeal.mock.calls.length).toBeGreaterThan(1));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(mockProbe.last?.found).toBe(false);
    expect(mockProbe.last?.error).toBeNull();
    expect(storage.getCachedMeals(USER)).toEqual([]);
    act(() => mockProbe.last!.onLog());
    expect(mockSheets.log?.visible).toBe(false);
  });

  it("a later fetch that returns the meal clears not found", async () => {
    const { adapters, api } = makeAdapters();
    const getMeal = jest.spyOn(api, "getMeal").mockResolvedValueOnce(
      fail({
        kind: "api",
        code: "not_found",
        message: "meal_not_found",
        status: 404,
      }),
    );
    render(
      <Wrapper adapters={adapters}>
        <MealDetailContainer id="m1" />
      </Wrapper>,
    );
    await waitFor(() => expect(getMeal).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(mockProbe.last?.isLoading).toBe(false));
    expect(mockProbe.last?.found).toBe(false);
    getMeal.mockResolvedValue(ok(buildMeal()));
    await act(async () => {
      mockProbe.last!.onRetry();
    });
    await waitFor(() => expect(mockProbe.last?.found).toBe(true));
  });

  it("a meal saved offline (local- id) is shown from the cache without a fetch", async () => {
    const { adapters, api, storage } = makeAdapters();
    storage.cacheMeal(USER, buildMeal({ id: "local-abc" }));
    const getMeal = jest.spyOn(api, "getMeal");
    render(
      <Wrapper adapters={adapters}>
        <MealDetailContainer id="local-abc" />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.found).toBe(true));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(getMeal).not.toHaveBeenCalled();
    expect(mockProbe.last?.isLoading).toBe(false);
    expect(mockProbe.last?.name).toBe("Standard breakfast");
  });

  it("an unknown local- id shows not found rather than loading forever", async () => {
    const { adapters, api } = makeAdapters();
    const getMeal = jest.spyOn(api, "getMeal");
    render(
      <Wrapper adapters={adapters}>
        <MealDetailContainer id="local-gone" />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last).not.toBeNull());
    expect(mockProbe.last?.isLoading).toBe(false);
    expect(mockProbe.last?.found).toBe(false);
    expect(getMeal).not.toHaveBeenCalled();
  });

  it("a re-fetched detail whose items changed on the server updates the list", async () => {
    const { adapters, api, storage } = makeAdapters();
    const item = {
      id: "mi1",
      foodId: "f1",
      recipeId: null,
      servings: 1,
      sortOrder: 0,
      food,
      recipe: null,
    };
    storage.cacheMeal(USER, buildMeal({ items: [item] }));
    jest
      .spyOn(api, "getMeal")
      .mockResolvedValue(
        ok(buildMeal({ items: [{ ...item, id: "mi2", servings: 2 }] })),
      );
    render(
      <Wrapper adapters={adapters}>
        <MealDetailContainer id="m1" />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.ingredients[0]?.id).toBe("mi2"));
    expect(mockProbe.last?.ingredients[0]?.amount).toBe("200 g");
  });

  it("Log meal opens the Log sheet, which logs the meal to today, notifies mutated, and routes back", async () => {
    const { adapters, api, storage } = makeAdapters();
    storage.cacheMeal(USER, buildMeal());
    jest.spyOn(api, "getMeal").mockResolvedValue(ok(buildMeal()));
    render(
      <Wrapper adapters={adapters}>
        <MealDetailContainer id="m1" />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.found).toBe(true));

    expect(mockSheets.log?.visible).toBe(false);
    act(() => mockProbe.last!.onLog());
    expect(mockSheets.log?.visible).toBe(true);
    expect(mockSheets.log?.name).toBe("Standard breakfast");
    expect(mockSheets.log?.portion.selectedKey).toBe("1");
    await act(async () => {
      mockSheets.log!.onLog();
    });

    const entries = Object.values(
      storage.getCachedFuelToday(USER, localDayISO())!.entriesBySlot,
    ).flat();
    expect(entries).toHaveLength(1);
    expect(entries[0]?.mealId).toBe("m1");
    expect(entries[0]?.servings).toBe(1);
    expect(Haptics.notificationAsync as jest.Mock).toHaveBeenCalled();
    expect(useFuelSheets.getState().rev).toBe(1);
    expect(mockRouterBack).toHaveBeenCalledTimes(1);
  });

  it("logs onto the active day (not always today) and starts the Log sheet on it (BRIEF-7 QA-20)", async () => {
    const { adapters, api, storage } = makeAdapters();
    storage.cacheMeal(USER, buildMeal());
    jest.spyOn(api, "getMeal").mockResolvedValue(ok(buildMeal()));
    const pastDay = previousDayISO(previousDayISO(localDayISO()));
    act(() => useFuelSheets.getState().setDate(pastDay));
    render(
      <Wrapper adapters={adapters}>
        <MealDetailContainer id="m1" />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.found).toBe(true));
    act(() => mockProbe.last!.onLog());
    // The Log sheet's Day starts on the day Fuel is showing.
    expect(mockSheets.log?.day.selectedKey).toBe(pastDay);

    await act(async () => {
      mockSheets.log!.onLog();
    });

    const entries = Object.values(
      storage.getCachedFuelToday(USER, pastDay)!.entriesBySlot,
    ).flat();
    expect(entries).toHaveLength(1);
    expect(entries[0]?.mealId).toBe("m1");
    const todayEntries = Object.values(
      storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot ?? {},
    ).flat();
    expect(todayEntries).toHaveLength(0);
  });

  describe("logging on a slow connection", () => {
    /** Log pressed, with the save still on its way. */
    async function logging() {
      const { adapters, api, storage } = makeAdapters();
      storage.cacheMeal(USER, buildMeal());
      jest.spyOn(api, "getMeal").mockResolvedValue(ok(buildMeal()));
      const view = render(
        <Wrapper adapters={adapters}>
          <MealDetailContainer id="m1" />
        </Wrapper>,
      );
      await waitFor(() => expect(mockProbe.last?.found).toBe(true));
      const held = holdCall(globalThis, "fetch");
      act(() => mockProbe.last!.onLog());
      act(() => void mockSheets.log!.onLog());
      await settleDelay(20);
      expect(held.calls.length).toBeGreaterThan(0);
      expect(mockSheets.log?.logging).toBe(true);
      expect(mockRouterBack).not.toHaveBeenCalled();
      const logged = () =>
        Object.values(
          storage.getCachedFuelToday(USER, localDayISO())!.entriesBySlot,
        ).flat();
      return { view, held, logged };
    }

    it("closes and goes back once when the save lands", async () => {
      const { held, logged } = await logging();
      await held.release();
      expect(mockSheets.log?.visible).toBe(false);
      expect(mockRouterBack).toHaveBeenCalledTimes(1);
      expect(logged()).toHaveLength(1);
    });

    it("closed, then Add to plan opened: that sheet and the page stay", async () => {
      const { held, logged } = await logging();
      act(() => mockSheets.log!.onClose());
      act(() => mockProbe.last!.onAddToPlan());
      await held.release();
      expect(mockSheets.plan?.visible).toBe(true);
      expect(mockRouterBack).not.toHaveBeenCalled();
      expect(logged()).toHaveLength(1);
    });

    it("page left: doesn't go back a second page", async () => {
      const { view, held, logged } = await logging();
      view.unmount();
      await held.release();
      expect(mockRouterBack).not.toHaveBeenCalled();
      expect(logged()).toHaveLength(1);
    });
  });

  it('"Add to plan" opens the plan sheet and closing it hides it again', async () => {
    const { adapters, api, storage } = makeAdapters();
    storage.cacheMeal(USER, buildMeal());
    jest.spyOn(api, "getMeal").mockResolvedValue(ok(buildMeal()));
    render(
      <Wrapper adapters={adapters}>
        <MealDetailContainer id="m1" />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.found).toBe(true));
    expect(mockSheets.plan?.visible).toBe(false);
    act(() => mockProbe.last!.onAddToPlan());
    expect(mockSheets.plan?.visible).toBe(true);
    expect(mockSheets.plan?.itemName).toBe("Standard breakfast");
    act(() => mockSheets.plan!.onClose());
    expect(mockSheets.plan?.visible).toBe(false);
    act(() => mockProbe.last!.onLog());
    act(() => mockSheets.log!.onClose());
    expect(mockSheets.log?.visible).toBe(false);
  });

  it("Back routes back", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheMeal(USER, buildMeal());
    render(
      <Wrapper adapters={adapters}>
        <MealDetailContainer id="m1" />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.found).toBe(true));
    mockProbe.last!.onBack();
    expect(mockRouterBack).toHaveBeenCalledTimes(1);
  });

  it("shows not-found (not the error state) when GET /meals/:id 404s", async () => {
    const { adapters, api } = makeAdapters();
    jest.spyOn(api, "getMeal").mockResolvedValue(
      fail({
        kind: "api",
        code: "not_found",
        message: "meal_not_found",
        status: 404,
      }),
    );
    render(
      <Wrapper adapters={adapters}>
        <MealDetailContainer id="missing" />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.isLoading).toBe(false));
    expect(mockProbe.last?.found).toBe(false);
    expect(mockProbe.last?.error).toBeNull();
  });

  it("shows the loading state on a cold cache before the meal list resolves", async () => {
    const { adapters, api } = makeAdapters();
    // Never-resolving fetch keeps the read stale + refresh in flight, so the
    // meal isn't cached yet: the presenter must show loading, not "not found".
    jest.spyOn(api, "getMeal").mockReturnValue(new Promise(() => {}) as never);
    render(
      <Wrapper adapters={adapters}>
        <MealDetailContainer id="m1" />
      </Wrapper>,
    );
    expect(mockProbe.last?.isLoading).toBe(true);
    expect(mockProbe.last?.found).toBe(false);
    await settle();
  });

  it("onRetry re-fetches the meal", async () => {
    const { adapters, api } = makeAdapters();
    const getSpy = jest.spyOn(api, "getMeal").mockResolvedValue(
      // A 4xx is not retried on a cold cache, so the error shows at once.
      fail({ kind: "api", code: "unknown", message: "bad", status: 400 }),
    );
    render(
      <Wrapper adapters={adapters}>
        <MealDetailContainer id="m1" />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.error).not.toBeNull());
    const callsBefore = getSpy.mock.calls.length;
    await act(async () => {
      mockProbe.last!.onRetry();
    });
    expect(getSpy.mock.calls.length).toBeGreaterThan(callsBefore);
  });
});
