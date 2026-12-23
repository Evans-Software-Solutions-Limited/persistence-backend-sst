import { act, render, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import * as Haptics from "expo-haptics";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import type { Food, Recipe } from "@/domain/models/nutrition";
import { fail, ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { localDayISO, previousDayISO } from "@/shared/utils";
import { useFuelSheets } from "@/state/fuel-sheets";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import type { RecipeDetailPresenterProps } from "@/ui/presenters/RecipeDetailPresenter";
import type { LogMealSheetProps } from "@/ui/presenters/fuel/LogMealSheetPresenter";
import type { AddToPlanSheetProps } from "@/ui/presenters/fuel/AddToPlanSheetPresenter";
import { RecipeDetailContainer } from "../RecipeDetailContainer";
import { holdCall } from "../../../../__tests__/holdCall";
import { settleDelay } from "../../../../__tests__/settle";

const mockProbe: { last: RecipeDetailPresenterProps | null } = { last: null };
jest.mock("@/ui/presenters/RecipeDetailPresenter", () => ({
  RecipeDetailPresenter: (props: RecipeDetailPresenterProps) => {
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
  name: "Chicken breast",
  brand: null,
  barcode: null,
  kcal: 165,
  proteinG: 31,
  carbsG: 0,
  fatG: 3.6,
  servingSize: 100,
  servingUnit: "g",
  servingQuantity: null,
  source: "user",
  createdBy: USER,
};

function buildRecipe(overrides: Partial<Recipe> = {}): Recipe {
  return {
    id: "r1",
    userId: USER,
    name: "Chicken & rice bowl",
    photoUrl: null,
    servings: 2,
    instructions: "Cook it well.",
    source: "manual",
    sourceUrl: null,
    totalKcal: 640,
    totalProteinG: 55,
    totalCarbsG: 70,
    totalFatG: 14,
    ingredients: [
      {
        id: "i1",
        foodId: "f1",
        customName: null,
        quantity: 300,
        unit: "g",
        sortOrder: 0,
      },
      {
        id: "i2",
        foodId: null,
        customName: "Jasmine rice",
        quantity: 200,
        unit: "g",
        sortOrder: 1,
      },
    ],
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

describe("RecipeDetailContainer", () => {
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

  it("renders the cached recipe's macros, servings/source line, and resolved ingredient labels", async () => {
    const { adapters, api, storage } = makeAdapters();
    storage.cacheFoods([food]);
    storage.cacheRecipe(USER, buildRecipe());
    jest
      .spyOn(api, "getRecipe")
      .mockResolvedValue(
        fail({ kind: "api", code: "server", message: "down", status: 500 }),
      );

    render(
      <Wrapper adapters={adapters}>
        <RecipeDetailContainer id="r1" />
      </Wrapper>,
    );

    await waitFor(() => expect(mockProbe.last?.found).toBe(true));
    expect(mockProbe.last?.name).toBe("Chicken & rice bowl");
    expect(mockProbe.last?.secondaryLine).toBe("2 servings · My recipe");
    // Recipe totals are WHOLE-recipe (640 kcal / 2 servings, 55g protein / 2)
    // — the detail screen shows PER-SERVING macros.
    expect(mockProbe.last?.kcal).toBe(320);
    expect(mockProbe.last?.proteinG).toBe(28);
    expect(mockProbe.last?.carbsG).toBe(35);
    expect(mockProbe.last?.fatG).toBe(7);
    // PER-177: each row carries its kcal and macros when the linked food is
    // cached (300 g of a per-100 g food = 3 servings).
    expect(mockProbe.last?.ingredients).toEqual([
      {
        id: "i1",
        name: "Chicken breast",
        kcal: 495,
        macros: "0g C · 10.8g F · 93g P",
        amount: "300 g",
      },
      {
        id: "i2",
        name: "Jasmine rice",
        kcal: null,
        macros: null,
        amount: "200 g",
      },
    ]);
    expect(mockProbe.last?.photoUrl).toBeNull();
    expect(mockProbe.last?.instructions).toBe("Cook it well.");
  });

  it("falls back to the ingredient's custom name when no food is cached for it", async () => {
    const { adapters, api, storage } = makeAdapters();
    storage.cacheRecipe(
      USER,
      buildRecipe({
        ingredients: [
          {
            id: "i1",
            foodId: "missing",
            customName: "Mystery item",
            quantity: 1,
            unit: "unit",
            sortOrder: 0,
          },
        ],
      }),
    );
    jest
      .spyOn(api, "getRecipe")
      .mockResolvedValue(
        fail({ kind: "api", code: "server", message: "down", status: 500 }),
      );

    render(
      <Wrapper adapters={adapters}>
        <RecipeDetailContainer id="r1" />
      </Wrapper>,
    );

    await waitFor(() =>
      expect(mockProbe.last?.ingredients).toEqual([
        {
          id: "i1",
          name: "Mystery item",
          kcal: null,
          macros: null,
          amount: "1 unit",
        },
      ]),
    );
  });

  it("uses the singular 'serving' label for a single-serving recipe", async () => {
    const { adapters, api, storage } = makeAdapters();
    storage.cacheRecipe(USER, buildRecipe({ servings: 1 }));
    jest
      .spyOn(api, "getRecipe")
      .mockResolvedValue(
        fail({ kind: "api", code: "server", message: "down", status: 500 }),
      );

    render(
      <Wrapper adapters={adapters}>
        <RecipeDetailContainer id="r1" />
      </Wrapper>,
    );

    await waitFor(() =>
      expect(mockProbe.last?.secondaryLine).toBe("1 serving · My recipe"),
    );
  });

  it("guards a zero servings count by treating the whole-recipe total as one serving", async () => {
    const { adapters, api, storage } = makeAdapters();
    storage.cacheRecipe(USER, buildRecipe({ servings: 0 }));
    jest
      .spyOn(api, "getRecipe")
      .mockResolvedValue(
        fail({ kind: "api", code: "server", message: "down", status: 500 }),
      );

    render(
      <Wrapper adapters={adapters}>
        <RecipeDetailContainer id="r1" />
      </Wrapper>,
    );

    await waitFor(() => expect(mockProbe.last?.kcal).toBe(640));
  });

  it("passes through null macros unchanged (not yet materialised)", async () => {
    const { adapters, api, storage } = makeAdapters();
    storage.cacheRecipe(
      USER,
      buildRecipe({
        totalKcal: null,
        totalProteinG: null,
        totalCarbsG: null,
        totalFatG: null,
      }),
    );
    jest
      .spyOn(api, "getRecipe")
      .mockResolvedValue(
        fail({ kind: "api", code: "server", message: "down", status: 500 }),
      );

    render(
      <Wrapper adapters={adapters}>
        <RecipeDetailContainer id="r1" />
      </Wrapper>,
    );

    await waitFor(() => expect(mockProbe.last?.found).toBe(true));
    expect(mockProbe.last?.kcal).toBeNull();
    expect(mockProbe.last?.proteinG).toBeNull();
  });

  it("falls back to the raw source label when it isn't 'manual' and there's no source URL", async () => {
    const { adapters, api, storage } = makeAdapters();
    storage.cacheRecipe(
      USER,
      buildRecipe({ source: "openfoodfacts", sourceUrl: null }),
    );
    jest
      .spyOn(api, "getRecipe")
      .mockResolvedValue(
        fail({ kind: "api", code: "server", message: "down", status: 500 }),
      );

    render(
      <Wrapper adapters={adapters}>
        <RecipeDetailContainer id="r1" />
      </Wrapper>,
    );

    await waitFor(() =>
      expect(mockProbe.last?.secondaryLine).toBe("2 servings · openfoodfacts"),
    );
  });

  it("shows a hostname secondary line for an imported recipe", async () => {
    const { adapters, api, storage } = makeAdapters();
    storage.cacheRecipe(
      USER,
      buildRecipe({
        source: "web",
        sourceUrl: "https://www.bbcgoodfood.com/recipes/chicken-rice-bowl",
      }),
    );
    jest
      .spyOn(api, "getRecipe")
      .mockResolvedValue(
        fail({ kind: "api", code: "server", message: "down", status: 500 }),
      );

    render(
      <Wrapper adapters={adapters}>
        <RecipeDetailContainer id="r1" />
      </Wrapper>,
    );

    await waitFor(() =>
      expect(mockProbe.last?.secondaryLine).toBe(
        "2 servings · bbcgoodfood.com",
      ),
    );
  });

  it("Log meal opens the Log sheet, which logs the recipe to today, notifies mutated, and routes back", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheRecipe(USER, buildRecipe());
    render(
      <Wrapper adapters={adapters}>
        <RecipeDetailContainer id="r1" />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.found).toBe(true));

    expect(mockSheets.log?.visible).toBe(false);
    act(() => mockProbe.last!.onLog());
    expect(mockSheets.log?.visible).toBe(true);
    expect(mockSheets.log?.name).toBe("Chicken & rice bowl");
    expect(mockSheets.log?.portion.selectedKey).toBe("1");
    // One portion of a 2-portion, 640 kcal recipe.
    expect(mockSheets.log?.kcalLabel).toBe("320");
    await act(async () => {
      mockSheets.log!.onLog();
    });

    expect(
      storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot,
    ).toBeTruthy();
    const entries = Object.values(
      storage.getCachedFuelToday(USER, localDayISO())!.entriesBySlot,
    ).flat();
    expect(entries).toHaveLength(1);
    expect(entries[0]?.recipeId).toBe("r1");
    expect(entries[0]?.servings).toBe(1);
    expect(Haptics.notificationAsync as jest.Mock).toHaveBeenCalled();
    expect(useFuelSheets.getState().rev).toBe(1);
    expect(mockRouterBack).toHaveBeenCalledTimes(1);
  });

  it("logs onto the active day (not always today) and starts the Log sheet on it (BRIEF-7 QA-20)", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheRecipe(USER, buildRecipe());
    const pastDay = previousDayISO(previousDayISO(localDayISO()));
    act(() => useFuelSheets.getState().setDate(pastDay));
    render(
      <Wrapper adapters={adapters}>
        <RecipeDetailContainer id="r1" />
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
    expect(entries[0]?.recipeId).toBe("r1");
    // Never written into today's bucket.
    const todayEntries = Object.values(
      storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot ?? {},
    ).flat();
    expect(todayEntries).toHaveLength(0);
  });

  it('"Add to plan" opens the plan sheet and closing it hides it again', async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheRecipe(USER, buildRecipe());
    render(
      <Wrapper adapters={adapters}>
        <RecipeDetailContainer id="r1" />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.found).toBe(true));
    expect(mockSheets.plan?.visible).toBe(false);
    act(() => mockProbe.last!.onAddToPlan());
    expect(mockSheets.plan?.visible).toBe(true);
    expect(mockSheets.plan?.itemName).toBe("Chicken & rice bowl");
    act(() => mockSheets.plan!.onClose());
    expect(mockSheets.plan?.visible).toBe(false);
    act(() => mockProbe.last!.onLog());
    act(() => mockSheets.log!.onClose());
    expect(mockSheets.log?.visible).toBe(false);
  });

  it("Back routes back", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheRecipe(USER, buildRecipe());
    render(
      <Wrapper adapters={adapters}>
        <RecipeDetailContainer id="r1" />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.found).toBe(true));
    mockProbe.last!.onBack();
    expect(mockRouterBack).toHaveBeenCalledTimes(1);
  });

  it("surfaces the error state when a recipe id doesn't resolve (no cache, fetch 404s)", async () => {
    const { adapters, api } = makeAdapters();
    jest.spyOn(api, "getRecipe").mockResolvedValue(
      fail({
        kind: "api",
        code: "not_found",
        message: "recipe_not_found",
        status: 404,
      }),
    );
    render(
      <Wrapper adapters={adapters}>
        <RecipeDetailContainer id="missing" />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.error).not.toBeNull());
    expect(mockProbe.last?.found).toBe(false);
  });

  describe("logging on a slow connection", () => {
    /** Log pressed, with the save still on its way. */
    async function logging() {
      const { adapters, storage } = makeAdapters();
      storage.cacheRecipe(USER, buildRecipe());
      const view = render(
        <Wrapper adapters={adapters}>
          <RecipeDetailContainer id="r1" />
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

  it("onRetry re-fetches the recipe", async () => {
    jest.useFakeTimers();
    const { adapters, api } = makeAdapters();
    const getSpy = jest
      .spyOn(api, "getRecipe")
      .mockResolvedValue(
        fail({ kind: "api", code: "server", message: "down", status: 500 }),
      );
    render(
      <Wrapper adapters={adapters}>
        <RecipeDetailContainer id="r1" />
      </Wrapper>,
    );
    // Cold-start fetch fails transiently (server) and retries with backoff;
    // drain the retry budget so the error/retry state is reachable.
    await act(async () => {
      await jest.advanceTimersByTimeAsync(6000);
    });
    expect(mockProbe.last?.error).not.toBeNull();
    const callsBefore = getSpy.mock.calls.length;
    await act(async () => {
      await mockProbe.last!.onRetry();
    });
    expect(getSpy.mock.calls.length).toBeGreaterThan(callsBefore);
    jest.useRealTimers();
  });
});
