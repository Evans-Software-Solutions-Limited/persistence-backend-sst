import { act, render, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { ActionSheetIOS } from "react-native";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { localDayISO, previousDayISO } from "@/shared/utils";
import { useFuelSheets } from "@/state/fuel-sheets";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import type { QuickAddSheetProps } from "@/ui/presenters/QuickAddSheetPresenter";
import type {
  Food,
  FuelToday,
  Meal,
  MealSlot,
  NutritionEntry,
  Recipe,
} from "@/domain/models/nutrition";
import type { UserMeal } from "@/domain/models/userMeals";
import {
  QuickAddSheetContainer,
  pastDayLabel,
} from "../QuickAddSheetContainer";
import { settle } from "../../../../__tests__/settle";

const mockProbe: { last: QuickAddSheetProps | null } = { last: null };

jest.mock("@/adapters/api", () => ({
  ...jest.requireActual("@/adapters/api"),
  getApiBaseUrl: () => "https://api.test",
}));
jest.mock("@/ui/presenters/QuickAddSheetPresenter", () => ({
  QuickAddSheetPresenter: (props: QuickAddSheetProps) => {
    mockProbe.last = props;
    return null;
  },
}));
const mockAiGate: {
  allowed: boolean;
  onUpgrade: jest.Mock;
} = { allowed: false, onUpgrade: jest.fn() };
const mockUseNutritionAiGate = jest.fn();
jest.mock("@/ui/hooks/useNutritionAiGate", () => ({
  useNutritionAiGate: (...args: unknown[]) => {
    mockUseNutritionAiGate(...args);
    return {
      allowed: mockAiGate.allowed,
      reason: "tier",
      gateProps: { onUpgrade: mockAiGate.onUpgrade },
    };
  },
}));

// PER-165: Snap runs the one-tap choice → camera/library before its sheet.
jest.mock("expo-image-picker", () => ({
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true })),
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));
jest.mock("expo-image-manipulator", () => ({
  manipulateAsync: jest.fn(async () => ({
    uri: "file://s.jpg",
    base64: "B64",
  })),
  SaveFormat: { JPEG: "jpeg" },
}));
jest.mock("@/lib/nativePermissionQueue", () => ({
  runNativePermissionRequest: (fn: () => Promise<unknown>) => fn(),
}));
const mockedPicker = ImagePicker as jest.Mocked<typeof ImagePicker>;
/** Answer the iOS action sheet with this button index. */
function answerSnapChoice(index: number) {
  return jest
    .spyOn(ActionSheetIOS, "showActionSheetWithOptions")
    .mockImplementation((_options, callback) => callback(index));
}

(globalThis as Record<string, unknown>).fetch = jest.fn(async () => ({
  ok: true,
  status: 200,
  headers: { get: () => null },
  json: async () => ({ data: {} }),
}));

// PER-266: where a quick-action log goes; the moves have their own tests.
const mockShowLoggedFood = jest.fn();
jest.mock("@/ui/navigation/showLogged", () => ({
  showLoggedFood: (...a: unknown[]) => mockShowLoggedFood(...a),
}));

const USER = "user-1";
const food: Food = {
  id: "f1",
  name: "Oatmeal",
  brand: null,
  barcode: "1",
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
const meal: Meal = {
  id: "m1",
  userId: USER,
  name: "Standard breakfast",
  photoUrl: null,
  totalKcal: 480,
  totalProteinG: 30,
  totalCarbsG: 50,
  totalFatG: 12,
  items: [],
};

function buildRecipe(overrides: Partial<Recipe> = {}): Recipe {
  return {
    id: "r1",
    userId: USER,
    name: "Protein oats",
    photoUrl: null,
    servings: 2,
    instructions: null,
    source: "manual",
    sourceUrl: null,
    totalKcal: 420,
    totalProteinG: 32,
    totalCarbsG: 58,
    totalFatG: 8,
    ingredients: [],
    ...overrides,
  };
}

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
  return {
    storage,
    adapters: {
      api,
      auth,
      storage,
      health: {} as Adapters["health"],
      notifications: {} as Adapters["notifications"],
      netInfo: {
        isConnected: async () => true,
        subscribe: () => () => {},
      } as unknown as Adapters["netInfo"],
    } as Adapters,
  };
}

/** One of Your meals, as `GET /nutrition/user-meals` returns it. */
function userMeal(
  id: string,
  name: string,
  logSlot: MealSlot,
  sortOrder: number,
): UserMeal {
  return {
    id,
    name,
    logSlot,
    sortOrder,
    defaultKey: null,
    clientRequestId: null,
    archivedAt: null,
    updatedAt: "2026-12-01T00:00:00.000Z",
  };
}

/** A logged entry for the day cache. */
function entry(over: Partial<NutritionEntry>): NutritionEntry {
  return {
    id: "e",
    userId: USER,
    foodId: null,
    recipeId: null,
    mealId: null,
    mealSlot: "breakfast",
    servings: 1,
    kcal: 300,
    proteinG: 10,
    carbsG: 50,
    fatG: 5,
    loggedAt: "2026-12-01T08:00:00.000Z",
    loggedByUserId: null,
    aiEstimated: false,
    aiConfidence: null,
    customName: null,
    ...over,
  };
}

/** A cached day with these breakfast entries. */
function dayWith(date: string, breakfast: NutritionEntry[]): FuelToday {
  return {
    date,
    targets: null,
    consumed: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, waterCups: 0 },
    remainingKcal: 0,
    entriesBySlot: { breakfast, lunch: [], snack: [], dinner: [] },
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

describe("QuickAddSheetContainer", () => {
  beforeEach(() => {
    mockProbe.last = null;
    jest.clearAllMocks();
    // Drop the previous test's action-sheet answer (a spy, not a module mock).
    (
      ActionSheetIOS.showActionSheetWithOptions as Partial<jest.Mock>
    ).mockRestore?.();
    mockAiGate.allowed = false;
    mockAiGate.onUpgrade = jest.fn();
    act(() =>
      useFuelSheets.setState({
        sheet: null,
        slot: "breakfast",
        date: localDayISO(),
        rev: 0,
      }),
    );
  });

  // Launch fan-out reduction: this sheet is root-mounted always, so the AI
  // gate's subscription fetch must wait for `visible` rather than firing on
  // every cold launch.
  it("gates useNutritionAiGate on `visible` (derived from the fuel-sheets store)", async () => {
    const { adapters } = makeAdapters();
    render(
      <Wrapper adapters={adapters}>
        <QuickAddSheetContainer />
      </Wrapper>,
    );
    expect(mockUseNutritionAiGate).toHaveBeenLastCalledWith(false);
    act(() => useFuelSheets.getState().openQuickAdd("lunch"));
    expect(mockUseNutritionAiGate).toHaveBeenLastCalledWith(true);
    await settle();
  });

  it("is hidden until opened, then shows the menu for the slot", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheMeals(USER, [meal]);
    render(
      <Wrapper adapters={adapters}>
        <QuickAddSheetContainer />
      </Wrapper>,
    );
    expect(mockProbe.last?.visible).toBe(false);
    act(() => useFuelSheets.getState().openQuickAdd("lunch"));
    expect(mockProbe.last?.visible).toBe(true);
    expect(mockProbe.last?.mealLabel).toBe("Lunch");
    expect(mockProbe.last?.stage).toBe("menu");
    expect(mockProbe.last?.aiLocked).toBe(true);
    await settle();
  });

  // Launch fan-out reduction: this sheet is root-mounted always (fuel-sheets),
  // so its meals/recipes reads must wait for `visible` rather than firing on
  // every cold launch.
  describe("meals/recipes fetch gating on `visible`", () => {
    it("does not fetch meals or recipes while the sheet is closed", async () => {
      const { adapters } = makeAdapters();
      const api = adapters.api as InMemoryApiAdapter;
      const getMealsSpy = jest.spyOn(api, "getMeals");
      const getRecipesSpy = jest.spyOn(api, "getRecipes");
      render(
        <Wrapper adapters={adapters}>
          <QuickAddSheetContainer />
        </Wrapper>,
      );
      await act(async () => {
        await Promise.resolve();
      });
      expect(getMealsSpy).not.toHaveBeenCalled();
      expect(getRecipesSpy).not.toHaveBeenCalled();
    });

    it("fetches meals and recipes once the sheet opens", async () => {
      const { adapters } = makeAdapters();
      const api = adapters.api as InMemoryApiAdapter;
      const getMealsSpy = jest.spyOn(api, "getMeals");
      const getRecipesSpy = jest.spyOn(api, "getRecipes");
      render(
        <Wrapper adapters={adapters}>
          <QuickAddSheetContainer />
        </Wrapper>,
      );
      expect(getMealsSpy).not.toHaveBeenCalled();
      act(() => useFuelSheets.getState().openQuickAdd("lunch"));
      await waitFor(() => expect(getMealsSpy).toHaveBeenCalled());
      await waitFor(() => expect(getRecipesSpy).toHaveBeenCalled());
    });
  });

  it("My Meals lists saved meals; a picked one logs into the drawer's meal (PER-174)", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheMeals(USER, [meal]);
    (adapters.api as InMemoryApiAdapter).meals = [meal];
    render(
      <Wrapper adapters={adapters}>
        <QuickAddSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().openQuickAdd("dinner"));
    act(() => mockProbe.last!.onTab("meals"));
    await waitFor(() =>
      expect(mockProbe.last?.rows).toEqual([
        {
          key: "m:m1",
          name: "Standard breakfast",
          sub: "My meal · 480 kcal",
          selected: false,
        },
      ]),
    );
    expect(mockProbe.last?.canAddPicked).toBe(false);
    expect(mockProbe.last?.addLabel).toBe("Pick what to add");

    act(() => mockProbe.last!.onToggleRow("m:m1"));
    expect(mockProbe.last?.rows[0]?.selected).toBe(true);
    expect(mockProbe.last?.addLabel).toBe("Add 1 · 480 kcal");
    await act(async () => {
      mockProbe.last!.onAddPicked();
    });
    const dinner = storage.getCachedFuelToday(USER, localDayISO())
      ?.entriesBySlot.dinner;
    expect(dinner).toHaveLength(1);
    expect(dinner?.[0]?.mealId).toBe("m1");
    expect(Haptics.notificationAsync as jest.Mock).toHaveBeenCalled();
    expect(useFuelSheets.getState().sheet).toBeNull();
  });

  it("a double tap on Add in the same tick logs the batch once (PER-174)", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheMeals(USER, [meal]);
    (adapters.api as InMemoryApiAdapter).meals = [meal];
    render(
      <Wrapper adapters={adapters}>
        <QuickAddSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().openQuickAdd("dinner"));
    act(() => mockProbe.last!.onTab("meals"));
    await waitFor(() => expect(mockProbe.last?.rows).toHaveLength(1));
    act(() => mockProbe.last!.onToggleRow("m:m1"));
    // Both presses read the same render's handler, before any re-render.
    const press = mockProbe.last!.onAddPicked;
    await act(async () => {
      void press();
      void press();
    });
    expect(
      storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot.dinner,
    ).toHaveLength(1);
    expect(useFuelSheets.getState().sheet).toBeNull();
  });

  it("a second tap on + unpicks; adding nothing is a no-op", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheMeals(USER, [meal]);
    (adapters.api as InMemoryApiAdapter).meals = [meal];
    render(
      <Wrapper adapters={adapters}>
        <QuickAddSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().openQuickAdd("dinner"));
    act(() => mockProbe.last!.onTab("meals"));
    await waitFor(() => expect(mockProbe.last?.rows).toHaveLength(1));
    act(() => mockProbe.last!.onToggleRow("m:m1"));
    act(() => mockProbe.last!.onToggleRow("m:m1"));
    expect(mockProbe.last?.rows[0]?.selected).toBe(false);
    await act(async () => {
      mockProbe.last!.onAddPicked();
    });
    expect(
      storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot.dinner
        .length ?? 0,
    ).toBe(0);
    expect(useFuelSheets.getState().sheet).toBe("quickAdd");
  });

  it("Recipes lists recipes per serving; a picked one logs one serving", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheRecipes(USER, [buildRecipe({ servings: 2, totalKcal: 420 })]);
    (adapters.api as InMemoryApiAdapter).recipes = [
      buildRecipe({ servings: 2, totalKcal: 420 }),
    ];
    render(
      <Wrapper adapters={adapters}>
        <QuickAddSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().openQuickAdd("lunch"));
    act(() => mockProbe.last!.onTab("recipes"));
    // Recipe totals are WHOLE-recipe (420 kcal / 2 servings) — the row shows
    // PER-SERVING, matching the Recipe library/detail fix.
    await waitFor(() =>
      expect(mockProbe.last?.rows[0]?.sub).toBe("Recipe · 210 kcal"),
    );
    act(() => mockProbe.last!.onToggleRow("r:r1"));
    expect(mockProbe.last?.addLabel).toBe("Add 1 · 210 kcal");
    await act(async () => {
      mockProbe.last!.onAddPicked();
    });
    const lunch = storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot
      .lunch;
    expect(lunch?.map((e) => [e.recipeId, e.servings])).toEqual([["r1", 1]]);
    expect(useFuelSheets.getState().sheet).toBeNull();
  });

  it("guards a non-positive recipe servings count by treating it as one serving", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheRecipes(USER, [
      buildRecipe({ servings: 0, totalKcal: 300 }),
      buildRecipe({ id: "r2", name: "No total", totalKcal: null }),
    ]);
    (adapters.api as InMemoryApiAdapter).recipes = [
      buildRecipe({ servings: 0, totalKcal: 300 }),
      buildRecipe({ id: "r2", name: "No total", totalKcal: null }),
    ];
    render(
      <Wrapper adapters={adapters}>
        <QuickAddSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().openQuickAdd("lunch"));
    act(() => mockProbe.last!.onTab("recipes"));
    await waitFor(() =>
      expect(mockProbe.last?.rows.map((r) => r.sub)).toEqual([
        "Recipe · 300 kcal",
        "Recipe · 0 kcal",
      ]),
    );
  });

  it("opens the search stage, selects a food, and logs it", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheFoods([food]);
    render(
      <Wrapper adapters={adapters}>
        <QuickAddSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().openQuickAdd("snack"));
    act(() => mockProbe.last!.onSearch());
    expect(mockProbe.last?.stage).toBe("search");

    act(() => mockProbe.last!.onSelect(food));
    await waitFor(() => expect(mockProbe.last?.selected?.id).toBe("f1"));

    await act(async () => {
      mockProbe.last!.onAdd();
    });
    expect(
      storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot.snack
        .length,
    ).toBe(1);
    expect(useFuelSheets.getState().rev).toBe(1);
  });

  it("logs one of the food's own servings, not 100 g, for an Open Food Facts result (PER-100)", async () => {
    const { adapters, storage } = makeAdapters();
    const offFood: Food = {
      ...food,
      id: "off-1",
      kcal: 165,
      proteinG: 31,
      carbsG: 0,
      fatG: 3.6,
      servingSize: 100,
      servingQuantity: 174,
      source: "openfoodfacts",
    };
    storage.cacheFoods([offFood]);
    render(
      <Wrapper adapters={adapters}>
        <QuickAddSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().openQuickAdd("snack"));
    act(() => mockProbe.last!.onSearch());
    act(() => mockProbe.last!.onSelect(offFood));
    await waitFor(() => expect(mockProbe.last?.selected?.id).toBe("off-1"));
    await act(async () => {
      mockProbe.last!.onAdd();
    });
    const entry = storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot
      .snack[0];
    expect(entry?.servings).toBeCloseTo(1.74);
    expect(entry?.kcal).toBe(287);
  });

  it("hands off to the scan sheet", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheMeals(USER, [meal]);
    render(
      <Wrapper adapters={adapters}>
        <QuickAddSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().openQuickAdd("breakfast"));
    act(() => mockProbe.last!.onScan());
    expect(useFuelSheets.getState().sheet).toBe("scan");
    await settle();
  });

  it("History lists what was logged recently; picks re-log into the drawer's meal (PER-174)", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheFoods([food]);
    const yIso = previousDayISO(localDayISO());
    storage.cacheFuelToday(
      USER,
      yIso,
      dayWith(yIso, [
        entry({ id: "y1", foodId: "f1", loggedAt: `${yIso}T08:00:00.000Z` }),
        // The same food again: listed once.
        entry({ id: "y0", foodId: "f1", loggedAt: `${yIso}T07:00:00.000Z` }),
      ]),
    );
    render(
      <Wrapper adapters={adapters}>
        <QuickAddSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().openQuickAdd("lunch"));
    await waitFor(() =>
      expect(mockProbe.last?.rows).toEqual([
        {
          key: "e:y1",
          name: "Oatmeal",
          sub: "100 g · 300 kcal",
          selected: false,
        },
      ]),
    );
    expect(mockProbe.last?.tab).toBe("all");

    act(() => mockProbe.last!.onToggleRow("e:y1"));
    await act(async () => {
      mockProbe.last!.onAddPicked();
    });
    const lunch = storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot
      .lunch;
    expect(lunch?.map((e) => [e.foodId, e.servings])).toEqual([["f1", 1]]);
    expect(useFuelSheets.getState().sheet).toBeNull();
  });

  it("names History's recipe and saved-meal rows via the lookups", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheRecipes(USER, [buildRecipe({ servings: 1 })]);
    (adapters.api as InMemoryApiAdapter).recipes = [
      buildRecipe({ servings: 1 }),
    ];
    storage.cacheMeals(USER, [meal]);
    (adapters.api as InMemoryApiAdapter).meals = [meal];
    const yIso = previousDayISO(localDayISO());
    storage.cacheFuelToday(
      USER,
      yIso,
      dayWith(yIso, [
        entry({ id: "y-recipe", recipeId: "r1", kcal: 420 }),
        entry({ id: "y-meal", mealId: "m1", kcal: 480 }),
        entry({
          id: "y-ai",
          customName: "Banana",
          aiEstimated: true,
          kcal: 90,
        }),
      ]),
    );
    render(
      <Wrapper adapters={adapters}>
        <QuickAddSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().openQuickAdd("breakfast"));
    await waitFor(() =>
      expect(
        mockProbe.last?.rows.map((r) => `${r.name} | ${r.sub}`).sort(),
      ).toEqual([
        "Banana | AI estimate · 90 kcal",
        "Protein oats | Recipe · 1 portion · 420 kcal",
        "Standard breakfast | Saved meal · 480 kcal",
      ]),
    );
    // A quick entry re-logs its own numbers and name.
    act(() => mockProbe.last!.onToggleRow("e:y-ai"));
    await act(async () => {
      mockProbe.last!.onAddPicked();
    });
    const logged = storage.getCachedFuelToday(USER, localDayISO())
      ?.entriesBySlot.breakfast;
    expect(logged?.map((e) => [e.customName, e.kcal])).toEqual([
      ["Banana", 90],
    ]);
  });

  describe("day-aware logging (BRIEF-7 QA-20)", () => {
    it("logs onto the active day, not always today", async () => {
      const { adapters, storage } = makeAdapters();
      storage.cacheFoods([food]);
      const pastDay = previousDayISO(previousDayISO(localDayISO()));
      render(
        <Wrapper adapters={adapters}>
          <QuickAddSheetContainer />
        </Wrapper>,
      );
      act(() => useFuelSheets.getState().setDate(pastDay));
      act(() => useFuelSheets.getState().openQuickAdd("snack"));
      act(() => mockProbe.last!.onSearch());
      act(() => mockProbe.last!.onSelect(food));
      await waitFor(() => expect(mockProbe.last?.selected?.id).toBe("f1"));

      await act(async () => {
        mockProbe.last!.onAdd();
      });
      expect(
        storage.getCachedFuelToday(USER, pastDay)?.entriesBySlot.snack.length,
      ).toBe(1);
      // Never written into today's bucket.
      expect(
        storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot.snack
          .length ?? 0,
      ).toBe(0);
    });

    it("surfaces a day-context line only when the active day isn't today", async () => {
      const { adapters } = makeAdapters();
      render(
        <Wrapper adapters={adapters}>
          <QuickAddSheetContainer />
        </Wrapper>,
      );
      act(() => useFuelSheets.getState().openQuickAdd("breakfast"));
      expect(mockProbe.last?.dayContext).toBeUndefined();

      act(() =>
        useFuelSheets.getState().setDate(previousDayISO(localDayISO())),
      );
      expect(mockProbe.last?.dayContext).toEqual(expect.any(String));
      expect(mockProbe.last?.dayContext).not.toBe("Today");
      await settle();
    });

    it("History reads back from the ACTIVE day, and picks land on it", async () => {
      const { adapters, storage } = makeAdapters();
      storage.cacheFoods([food]);
      // Active day = 2 days ago. An entry 3 days ago is History; one from
      // real-yesterday (after the active day) is not.
      const activeDay = previousDayISO(previousDayISO(localDayISO()));
      const dayBeforeActive = previousDayISO(activeDay);
      const yIso = previousDayISO(localDayISO());
      storage.cacheFuelToday(
        USER,
        dayBeforeActive,
        dayWith(dayBeforeActive, [entry({ id: "old", foodId: "f1" })]),
      );
      storage.cacheFuelToday(
        USER,
        yIso,
        dayWith(yIso, [entry({ id: "later", customName: "Later", kcal: 50 })]),
      );
      render(
        <Wrapper adapters={adapters}>
          <QuickAddSheetContainer />
        </Wrapper>,
      );
      act(() => useFuelSheets.getState().setDate(activeDay));
      act(() => useFuelSheets.getState().openQuickAdd("breakfast"));
      await waitFor(() =>
        expect(mockProbe.last?.rows.map((r) => r.key)).toEqual(["e:old"]),
      );
      act(() => mockProbe.last!.onToggleRow("e:old"));
      await act(async () => {
        mockProbe.last!.onAddPicked();
      });
      expect(
        storage.getCachedFuelToday(USER, activeDay)?.entriesBySlot.breakfast
          .length,
      ).toBe(1);
    });
  });

  it("onClose is a no-op when the sheet is already hidden (handoff guard)", async () => {
    const { adapters } = makeAdapters();
    render(
      <Wrapper adapters={adapters}>
        <QuickAddSheetContainer />
      </Wrapper>,
    );
    // Never opened — `visible` is false. Calling onClose should not attempt
    // to clear a store slot another sheet might have just claimed.
    act(() => mockProbe.last!.onClose());
    expect(useFuelSheets.getState().sheet).toBeNull();
    await settle();
  });

  it("toggles between search and menu and clears a selection", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheMeals(USER, [meal]);
    render(
      <Wrapper adapters={adapters}>
        <QuickAddSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().openQuickAdd("lunch"));
    act(() => mockProbe.last!.onSearch());
    expect(mockProbe.last?.stage).toBe("search");
    act(() => mockProbe.last!.onSelect(food));
    act(() => mockProbe.last!.onClearSelection());
    expect(mockProbe.last?.selected).toBeNull();
    act(() => mockProbe.last!.onBackToMenu());
    expect(mockProbe.last?.stage).toBe("menu");
    act(() => mockProbe.last!.onSnap());
    await settle();
  });

  it("Quick log hands off to the Quick log sheet for the same meal (PER-174)", async () => {
    const { adapters } = makeAdapters();
    const api = adapters.api as InMemoryApiAdapter;
    api.userMeals = [userMeal("um-1", "Breakfast", "breakfast", 0)];
    render(
      <Wrapper adapters={adapters}>
        <QuickAddSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().openQuickAdd("breakfast"));
    await waitFor(() => expect(mockProbe.last?.mealKey).toBe("um-1"));
    act(() => mockProbe.last!.onQuickLog());
    const s = useFuelSheets.getState();
    expect(s.sheet).toBe("quickLog");
    expect(s.slot).toBe("breakfast");
    expect(s.userMealId).toBe("um-1");
  });

  it("onSnap routes to the upgrade prompt when the AI gate denies", async () => {
    const { adapters } = makeAdapters();
    mockAiGate.allowed = false;
    const choice = jest.spyOn(ActionSheetIOS, "showActionSheetWithOptions");
    render(
      <Wrapper adapters={adapters}>
        <QuickAddSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().openQuickAdd("lunch"));
    act(() => mockProbe.last!.onSnap());
    expect(mockAiGate.onUpgrade).toHaveBeenCalled();
    expect(useFuelSheets.getState().sheet).toBe("quickAdd");
    expect(choice).not.toHaveBeenCalled();
    expect(mockedPicker.launchCameraAsync).not.toHaveBeenCalled();
    expect(mockedPicker.launchImageLibraryAsync).not.toHaveBeenCalled();
    await settle();
  });

  describe("after a save, from quick actions (PER-266)", () => {
    async function openWithMeal(fromQuickActions: boolean) {
      const made = makeAdapters();
      made.storage.cacheMeals(USER, [meal]);
      (made.adapters.api as InMemoryApiAdapter).meals = [meal];
      const view = render(
        <Wrapper adapters={made.adapters}>
          <QuickAddSheetContainer />
        </Wrapper>,
      );
      act(() =>
        useFuelSheets
          .getState()
          .openQuickAdd("breakfast", null, fromQuickActions),
      );
      act(() => mockProbe.last!.onTab("meals"));
      await waitFor(() => expect(mockProbe.last?.rows).toHaveLength(1));
      act(() => mockProbe.last!.onToggleRow("m:m1"));
      return { ...made, view };
    }
    const add = () =>
      act(async () => {
        mockProbe.last!.onAddPicked();
      });
    const logged = (storage: InMemoryStorageAdapter) =>
      storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot.breakfast;

    it("goes to Fuel, on today, naming the meal", async () => {
      const { storage } = await openWithMeal(true);
      await add();
      expect(logged(storage)).toHaveLength(1);
      expect(mockShowLoggedFood).toHaveBeenCalledWith(
        expect.objectContaining({ mealSlot: "breakfast" }),
        localDayISO(),
      );
      expect(useFuelSheets.getState().sheet).toBeNull();
      await settle();
    });

    it("goes there offline too, with the entry already on the phone", async () => {
      const fetchMock = (globalThis as { fetch: unknown }).fetch as jest.Mock;
      const before = fetchMock.getMockImplementation()!;
      fetchMock.mockRejectedValue(new TypeError("offline"));
      try {
        const { storage } = await openWithMeal(true);
        await add();
        expect(logged(storage)).toHaveLength(1);
        expect(mockShowLoggedFood).toHaveBeenCalledTimes(1);
        await settle();
      } finally {
        fetchMock.mockImplementation(before);
      }
    });

    it("stays put when the same log started in Fuel", async () => {
      const { storage } = await openWithMeal(false);
      await add();
      expect(logged(storage)).toHaveLength(1);
      expect(mockShowLoggedFood).not.toHaveBeenCalled();
      await settle();
    });

    it("moves nobody who closed the sheet before the save landed", async () => {
      await openWithMeal(true);
      await act(async () => {
        mockProbe.last!.onAddPicked();
        useFuelSheets.getState().close();
      });
      expect(mockShowLoggedFood).not.toHaveBeenCalled();
      await settle();
    });

    it("moves nobody on cancel", async () => {
      await openWithMeal(true);
      act(() => mockProbe.last!.onClose());
      expect(mockShowLoggedFood).not.toHaveBeenCalled();
      await settle();
    });

    it("goes to Fuel after a searched food", async () => {
      const made = makeAdapters();
      render(
        <Wrapper adapters={made.adapters}>
          <QuickAddSheetContainer />
        </Wrapper>,
      );
      act(() => useFuelSheets.getState().openQuickAdd("lunch", null, true));
      act(() => mockProbe.last!.onSelect(food));
      await act(async () => {
        mockProbe.last!.onAdd();
      });
      expect(mockShowLoggedFood).toHaveBeenCalledWith(
        expect.objectContaining({ mealSlot: "lunch" }),
        localDayISO(),
      );
      await settle();
    });

    it("goes to Fuel after a described meal", async () => {
      const made = makeAdapters();
      const api = made.adapters.api as InMemoryApiAdapter;
      jest.spyOn(api, "estimateFromText").mockResolvedValue(
        ok({
          foods: [
            {
              name: "Banana",
              quantity: 1,
              unit: "piece",
              estimatedGrams: 118,
              kcal: 105,
              proteinG: 1,
              carbsG: 27,
              fatG: 0,
              confidence: 0.9,
            },
          ],
          overallConfidence: 0.9,
        }) as never,
      );
      render(
        <Wrapper adapters={made.adapters}>
          <QuickAddSheetContainer />
        </Wrapper>,
      );
      act(() => useFuelSheets.getState().openQuickAdd("lunch", null, true));
      act(() => mockProbe.last!.onDescribeTextChange("a banana"));
      await act(async () => {
        mockProbe.last!.onSubmitDescribe();
      });
      await act(async () => {
        mockProbe.last!.onConfirmDescribe();
      });
      expect(mockShowLoggedFood).toHaveBeenCalledWith(
        expect.objectContaining({ mealSlot: "lunch" }),
        localDayISO(),
      );
      await settle();
    });

    it("keeps the origin through Scan, Quick log and the Snap camera", async () => {
      const { adapters } = makeAdapters();
      mockAiGate.allowed = true;
      mockedPicker.launchCameraAsync.mockResolvedValue({
        canceled: false,
        assets: [{ uri: "file://cam.jpg", width: 100, height: 100 }],
      } as never);
      answerSnapChoice(0);
      render(
        <Wrapper adapters={adapters}>
          <QuickAddSheetContainer />
        </Wrapper>,
      );
      const open = () =>
        act(() => useFuelSheets.getState().openQuickAdd("lunch", null, true));
      open();
      act(() => mockProbe.last!.onScan());
      expect(useFuelSheets.getState()).toMatchObject({
        sheet: "scan",
        fromQuickActions: true,
      });
      open();
      act(() => mockProbe.last!.onQuickLog());
      expect(useFuelSheets.getState()).toMatchObject({
        sheet: "quickLog",
        fromQuickActions: true,
      });
      open();
      await act(async () => {
        mockProbe.last!.onSnap();
      });
      expect(useFuelSheets.getState()).toMatchObject({
        sheet: "snap",
        fromQuickActions: true,
      });
      await settle();
    });
  });

  it("onSnap (PER-165): one tap → Take photo → camera → the Snap sheet with the photo, slot and meal", async () => {
    const { adapters } = makeAdapters();
    mockAiGate.allowed = true;
    mockedPicker.launchCameraAsync.mockResolvedValue({
      canceled: false,
      assets: [{ uri: "file://cam.jpg", width: 4032, height: 3024 }],
    } as never);
    const choice = answerSnapChoice(0);
    render(
      <Wrapper adapters={adapters}>
        <QuickAddSheetContainer />
      </Wrapper>,
    );
    (adapters.api as InMemoryApiAdapter).userMeals = [
      userMeal("um-l", "Lunch", "lunch", 1),
    ];
    act(() => useFuelSheets.getState().openQuickAdd("lunch", "um-l"));
    await waitFor(() => expect(mockProbe.last?.mealKey).toBe("um-l"));
    await act(async () => {
      mockProbe.last!.onSnap();
    });
    expect(choice).toHaveBeenCalledTimes(1);
    expect(mockedPicker.launchCameraAsync).toHaveBeenCalled();
    const s = useFuelSheets.getState();
    expect(s.sheet).toBe("snap");
    expect(s.slot).toBe("lunch");
    expect(s.userMealId).toBe("um-l");
    expect(s.snapStart).toEqual({
      kind: "photo",
      photo: { base64: "B64", mediaType: "image/jpeg" },
    });
    expect(mockAiGate.onUpgrade).not.toHaveBeenCalled();
  });

  it("the title picks one of Your meals; Snap, Scan and logs follow it (PER-174)", async () => {
    const { adapters, storage } = makeAdapters();
    const api = adapters.api as InMemoryApiAdapter;
    api.userMeals = [
      userMeal("um-lunch", "Lunch", "lunch", 1),
      userMeal("um-4", "Meal 4", "snack", 3),
    ];
    storage.cacheMeals(USER, [meal]);
    (adapters.api as InMemoryApiAdapter).meals = [meal];
    mockAiGate.allowed = true;
    mockedPicker.launchCameraAsync.mockResolvedValue({
      canceled: false,
      assets: [{ uri: "file://cam.jpg", width: 100, height: 100 }],
    } as never);
    answerSnapChoice(0);
    render(
      <Wrapper adapters={adapters}>
        <QuickAddSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().openQuickAdd("lunch", "um-lunch"));
    await waitFor(() =>
      expect(mockProbe.last?.meals.map((m) => m.label)).toEqual([
        "Lunch",
        "Meal 4",
      ]),
    );
    expect(mockProbe.last?.mealLabel).toBe("Lunch");
    act(() => mockProbe.last!.onMealChange("um-4"));
    expect(mockProbe.last?.mealLabel).toBe("Meal 4");
    expect(mockProbe.last?.mealKey).toBe("um-4");

    // A picked saved meal logs into Meal 4.
    act(() => mockProbe.last!.onTab("meals"));
    await waitFor(() => expect(mockProbe.last?.rows).toHaveLength(1));
    act(() => mockProbe.last!.onToggleRow("m:m1"));
    await act(async () => {
      mockProbe.last!.onAddPicked();
    });
    const snack = storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot
      .snack;
    expect(snack?.map((e) => e.userMealId)).toEqual(["um-4"]);

    // Snap opens aimed at Meal 4.
    act(() => useFuelSheets.getState().openQuickAdd("lunch", "um-lunch"));
    act(() => mockProbe.last!.onMealChange("um-4"));
    await act(async () => {
      mockProbe.last!.onSnap();
    });
    let s = useFuelSheets.getState();
    expect(s.sheet).toBe("snap");
    expect(s.slot).toBe("snack");
    expect(s.userMealId).toBe("um-4");

    // Scan too.
    act(() => useFuelSheets.getState().openQuickAdd("lunch", "um-lunch"));
    act(() => mockProbe.last!.onMealChange("um-4"));
    act(() => mockProbe.last!.onScan());
    s = useFuelSheets.getState();
    expect(s.sheet).toBe("scan");
    expect(s.slot).toBe("snack");
    expect(s.userMealId).toBe("um-4");
  });

  it("the past-day note names the day (QA-20)", () => {
    expect(pastDayLabel("2026-07-21")).toBe("Tuesday 21 Jul");
  });

  it("onSnap (PER-165): Choose from photo library opens the picker", async () => {
    const { adapters } = makeAdapters();
    mockAiGate.allowed = true;
    mockedPicker.launchImageLibraryAsync.mockResolvedValue({
      canceled: false,
      assets: [{ uri: "file://lib.jpg", width: 100, height: 100 }],
    } as never);
    answerSnapChoice(1);
    render(
      <Wrapper adapters={adapters}>
        <QuickAddSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().openQuickAdd("dinner"));
    await act(async () => {
      mockProbe.last!.onSnap();
    });
    expect(mockedPicker.launchImageLibraryAsync).toHaveBeenCalled();
    expect(mockedPicker.launchCameraAsync).not.toHaveBeenCalled();
    expect(useFuelSheets.getState().sheet).toBe("snap");
  });

  it("onSnap (PER-165): an unreadable photo opens the Snap sheet at an error, never nothing", async () => {
    const { adapters } = makeAdapters();
    mockAiGate.allowed = true;
    mockedPicker.launchImageLibraryAsync.mockResolvedValue({
      canceled: false,
      assets: [{ uri: "file://heic.heic", width: 100, height: 100 }],
    } as never);
    (
      jest.requireMock("expo-image-manipulator") as {
        manipulateAsync: jest.Mock;
      }
    ).manipulateAsync.mockRejectedValueOnce(new Error("unsupported"));
    answerSnapChoice(1);
    render(
      <Wrapper adapters={adapters}>
        <QuickAddSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().openQuickAdd("lunch"));
    await act(async () => {
      mockProbe.last!.onSnap();
    });
    expect(useFuelSheets.getState().sheet).toBe("snap");
    expect(useFuelSheets.getState().snapStart).toEqual({
      kind: "photoUnreadable",
    });
  });

  it("onSnap (PER-165): cancelling the choice or the camera leaves nothing open", async () => {
    const { adapters } = makeAdapters();
    mockAiGate.allowed = true;
    render(
      <Wrapper adapters={adapters}>
        <QuickAddSheetContainer />
      </Wrapper>,
    );
    answerSnapChoice(2);
    act(() => useFuelSheets.getState().openQuickAdd("lunch"));
    await act(async () => {
      mockProbe.last!.onSnap();
    });
    expect(useFuelSheets.getState().sheet).toBeNull();
    expect(mockedPicker.launchCameraAsync).not.toHaveBeenCalled();

    mockedPicker.launchCameraAsync.mockResolvedValue({
      canceled: true,
    } as never);
    answerSnapChoice(0);
    act(() => useFuelSheets.getState().openQuickAdd("lunch"));
    await act(async () => {
      mockProbe.last!.onSnap();
    });
    expect(mockedPicker.launchCameraAsync).toHaveBeenCalled();
    expect(useFuelSheets.getState().sheet).toBeNull();
  });

  it("onSnap does nothing when offline, even if the AI gate allows", async () => {
    const { adapters } = makeAdapters();
    mockAiGate.allowed = true;
    (adapters as { netInfo: unknown }).netInfo = {
      isConnected: async () => false,
      subscribe: (cb: (c: boolean) => void) => {
        cb(false);
        return () => {};
      },
    };
    render(
      <Wrapper adapters={adapters}>
        <QuickAddSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().openQuickAdd("lunch"));
    const choice = jest.spyOn(ActionSheetIOS, "showActionSheetWithOptions");
    act(() => mockProbe.last!.onSnap());
    expect(useFuelSheets.getState().sheet).toBe("quickAdd");
    expect(mockAiGate.onUpgrade).not.toHaveBeenCalled();
    expect(choice).not.toHaveBeenCalled();
    expect(mockedPicker.launchCameraAsync).not.toHaveBeenCalled();
    expect(mockedPicker.launchImageLibraryAsync).not.toHaveBeenCalled();
    await settle();
  });

  it("passes aiOffline=true to the presenter when offline", async () => {
    const { adapters } = makeAdapters();
    (adapters as { netInfo: unknown }).netInfo = {
      isConnected: async () => false,
      subscribe: (cb: (c: boolean) => void) => {
        cb(false);
        return () => {};
      },
    };
    render(
      <Wrapper adapters={adapters}>
        <QuickAddSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().openQuickAdd("lunch"));
    await waitFor(() => expect(mockProbe.last?.aiOffline).toBe(true));
  });

  describe("free-text (Or describe it…) flow", () => {
    beforeEach(() => {
      mockAiGate.allowed = true;
    });

    it("routes onDescribe to the describe stage", async () => {
      const { adapters } = makeAdapters();
      render(
        <Wrapper adapters={adapters}>
          <QuickAddSheetContainer />
        </Wrapper>,
      );
      act(() => useFuelSheets.getState().openQuickAdd("breakfast"));
      act(() => mockProbe.last!.onDescribe());
      expect(mockProbe.last?.stage).toBe("describe");
      await settle();
    });

    it("submits a description, gets a draft, and confirms N entries", async () => {
      const { adapters, storage } = makeAdapters();
      const api = adapters.api as InMemoryApiAdapter;
      api.aiEstimate = {
        foods: [
          {
            name: "Two eggs",
            quantity: 2,
            unit: "egg",
            estimatedGrams: 100,
            kcal: 140,
            proteinG: 12,
            carbsG: 1,
            fatG: 10,
            confidence: 0.9,
          },
          {
            name: "Toast",
            quantity: 1,
            unit: "slice",
            estimatedGrams: 30,
            kcal: 80,
            proteinG: 3,
            carbsG: 15,
            fatG: 1,
            confidence: 0.5,
          },
        ],
        overallConfidence: 0.7,
        notes: null,
      };
      render(
        <Wrapper adapters={adapters}>
          <QuickAddSheetContainer />
        </Wrapper>,
      );
      act(() => useFuelSheets.getState().openQuickAdd("breakfast"));
      act(() => mockProbe.last!.onDescribe());
      act(() => mockProbe.last!.onDescribeTextChange("Two eggs and toast"));

      await act(async () => {
        await mockProbe.last!.onSubmitDescribe();
      });
      await waitFor(() =>
        expect(mockProbe.last?.stage).toBe("describeConfirm"),
      );
      // PER-175: the low-confidence item (0.5) starts in too.
      expect(mockProbe.last?.describeItems[0]?.on).toBe(true);
      expect(mockProbe.last?.describeItems[1]?.on).toBe(true);
      expect(mockProbe.last?.describeTotalKcal).toBe(220);

      jest.useFakeTimers();
      await act(async () => {
        await mockProbe.last!.onConfirmDescribe();
      });
      expect(
        storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot.breakfast
          .length,
      ).toBe(2);
      expect(mockProbe.last?.describeAdded).toBe(true);
      expect(useFuelSheets.getState().sheet).toBe("quickAdd"); // not yet closed

      act(() => jest.advanceTimersByTime(900));
      expect(useFuelSheets.getState().sheet).toBeNull();
      jest.useRealTimers();
    });

    it("shows an error and stays on the describe stage on failure", async () => {
      const { adapters } = makeAdapters();
      const api = adapters.api as InMemoryApiAdapter;
      api.nextAiEstimateError = { status: 422, message: "ai_unreadable" };
      render(
        <Wrapper adapters={adapters}>
          <QuickAddSheetContainer />
        </Wrapper>,
      );
      act(() => useFuelSheets.getState().openQuickAdd("breakfast"));
      act(() => mockProbe.last!.onDescribe());
      act(() => mockProbe.last!.onDescribeTextChange("mystery meal"));

      await act(async () => {
        await mockProbe.last!.onSubmitDescribe();
      });
      expect(mockProbe.last?.stage).toBe("describe");
      expect(mockProbe.last?.describeError).toBeTruthy();
    });

    it("shows the daily-limit copy on a 429 describe failure", async () => {
      const { adapters } = makeAdapters();
      const api = adapters.api as InMemoryApiAdapter;
      api.nextAiEstimateError = { status: 429, message: "ai_daily_limit" };
      render(
        <Wrapper adapters={adapters}>
          <QuickAddSheetContainer />
        </Wrapper>,
      );
      act(() => useFuelSheets.getState().openQuickAdd("breakfast"));
      act(() => mockProbe.last!.onDescribe());
      act(() => mockProbe.last!.onDescribeTextChange("mystery meal"));

      await act(async () => {
        await mockProbe.last!.onSubmitDescribe();
      });
      expect(mockProbe.last?.describeError).toContain("Daily AI limit reached");
    });

    it("toggling and editing grams recomputes the total in the draft", async () => {
      const { adapters } = makeAdapters();
      const api = adapters.api as InMemoryApiAdapter;
      api.aiEstimate = {
        foods: [
          {
            name: "Oats",
            quantity: 1,
            unit: "bowl",
            estimatedGrams: 100,
            kcal: 200,
            proteinG: 6,
            carbsG: 30,
            fatG: 4,
            confidence: 0.95,
          },
        ],
        overallConfidence: 0.95,
        notes: null,
      };
      render(
        <Wrapper adapters={adapters}>
          <QuickAddSheetContainer />
        </Wrapper>,
      );
      act(() => useFuelSheets.getState().openQuickAdd("breakfast"));
      act(() => mockProbe.last!.onDescribe());
      act(() => mockProbe.last!.onDescribeTextChange("A bowl of oats"));
      await act(async () => {
        await mockProbe.last!.onSubmitDescribe();
      });
      await waitFor(() =>
        expect(mockProbe.last?.stage).toBe("describeConfirm"),
      );

      act(() => mockProbe.last!.onEditDescribeGrams(0, 50));
      await waitFor(() => expect(mockProbe.last?.describeTotalKcal).toBe(100));

      // PER-175: no checkbox; a portion of 0 drops the item.
      act(() => mockProbe.last!.onEditDescribeGrams(0, 0));
      await waitFor(() => expect(mockProbe.last?.describeTotalKcal).toBe(0));
    });

    it("onSubmitDescribe is a no-op for empty or over-length text", async () => {
      const { adapters } = makeAdapters();
      const api = adapters.api as InMemoryApiAdapter;
      render(
        <Wrapper adapters={adapters}>
          <QuickAddSheetContainer />
        </Wrapper>,
      );
      act(() => useFuelSheets.getState().openQuickAdd("breakfast"));
      act(() => mockProbe.last!.onDescribe());

      act(() => mockProbe.last!.onDescribeTextChange("   "));
      await act(async () => {
        await mockProbe.last!.onSubmitDescribe();
      });
      expect(api.estimateFromTextCalls).toHaveLength(0);

      act(() => mockProbe.last!.onDescribeTextChange("a".repeat(1001)));
      await act(async () => {
        await mockProbe.last!.onSubmitDescribe();
      });
      expect(api.estimateFromTextCalls).toHaveLength(0);
      expect(mockProbe.last?.stage).toBe("describe");
    });

    it("onConfirmDescribe is a no-op when nothing is kept", async () => {
      const { adapters, storage } = makeAdapters();
      render(
        <Wrapper adapters={adapters}>
          <QuickAddSheetContainer />
        </Wrapper>,
      );
      act(() => useFuelSheets.getState().openQuickAdd("breakfast"));
      act(() => mockProbe.last!.onDescribe());
      act(() => mockProbe.last!.onDescribeTextChange("A bowl of oats"));
      await act(async () => {
        await mockProbe.last!.onSubmitDescribe();
      });
      await waitFor(() =>
        expect(mockProbe.last?.stage).toBe("describeConfirm"),
      );

      act(() => mockProbe.last!.onEditDescribeGrams(0, 0)); // the only item to 0 g
      await act(async () => {
        await mockProbe.last!.onConfirmDescribe();
      });
      expect(mockProbe.last?.describeAdded).toBe(false);
      expect(
        storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot.breakfast
          .length ?? 0,
      ).toBe(0);
      expect(useFuelSheets.getState().sheet).toBe("quickAdd"); // still open
    });
  });
});
