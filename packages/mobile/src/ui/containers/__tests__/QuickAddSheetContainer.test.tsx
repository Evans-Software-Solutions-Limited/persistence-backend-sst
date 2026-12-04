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
import type { Food, Meal, Recipe } from "@/domain/models/nutrition";
import { useFuelSheets } from "@/state/fuel-sheets";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import type { QuickAddSheetProps } from "@/ui/presenters/QuickAddSheetPresenter";
import { QuickAddSheetContainer } from "../QuickAddSheetContainer";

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
  it("gates useNutritionAiGate on `visible` (derived from the fuel-sheets store)", () => {
    const { adapters } = makeAdapters();
    render(
      <Wrapper adapters={adapters}>
        <QuickAddSheetContainer />
      </Wrapper>,
    );
    expect(mockUseNutritionAiGate).toHaveBeenLastCalledWith(false);
    act(() => useFuelSheets.getState().openQuickAdd("lunch"));
    expect(mockUseNutritionAiGate).toHaveBeenLastCalledWith(true);
  });

  it("is hidden until opened, then shows the menu for the slot", () => {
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

  it("surfaces saved meals and logs one on tap", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheMeals(USER, [meal]);
    render(
      <Wrapper adapters={adapters}>
        <QuickAddSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().openQuickAdd("dinner"));
    await waitFor(() =>
      expect(mockProbe.last?.savedMeals.some((m) => m.id === "m1")).toBe(true),
    );

    await act(async () => {
      mockProbe.last!.onLogMeal("m1");
    });
    expect(
      storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot.dinner
        .length,
    ).toBe(1);
    expect(Haptics.notificationAsync as jest.Mock).toHaveBeenCalled();
    expect(useFuelSheets.getState().sheet).toBeNull();
  });

  it("surfaces saved recipes per-serving and logs one on tap", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheRecipes(USER, [buildRecipe({ servings: 2, totalKcal: 420 })]);
    render(
      <Wrapper adapters={adapters}>
        <QuickAddSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().openQuickAdd("lunch"));
    // Recipe totals are WHOLE-recipe (420 kcal / 2 servings) — the QuickAdd
    // row shows PER-SERVING, matching the Recipe library/detail fix.
    await waitFor(() =>
      expect(
        mockProbe.last?.savedRecipes.find((r) => r.id === "r1")?.kcal,
      ).toBe(210),
    );

    await act(async () => {
      mockProbe.last!.onLogRecipe("r1");
    });
    expect(
      storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot.lunch
        .length,
    ).toBe(1);
    expect(Haptics.notificationAsync as jest.Mock).toHaveBeenCalled();
    expect(useFuelSheets.getState().sheet).toBeNull();
  });

  it("guards a non-positive recipe servings count by treating it as one serving", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheRecipes(USER, [buildRecipe({ servings: 0, totalKcal: 300 })]);
    render(
      <Wrapper adapters={adapters}>
        <QuickAddSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().openQuickAdd("lunch"));
    await waitFor(() =>
      expect(
        mockProbe.last?.savedRecipes.find((r) => r.id === "r1")?.kcal,
      ).toBe(300),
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

  it("hands off to the scan sheet", () => {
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
  });

  it("re-logs yesterday's entries for the slot", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheFoods([food]);
    const y = new Date(`${localDayISO()}T00:00:00.000Z`);
    y.setUTCDate(y.getUTCDate() - 1);
    const yIso = y.toISOString().slice(0, 10);
    storage.cacheFuelToday(USER, yIso, {
      date: yIso,
      targets: null,
      consumed: { kcal: 300, proteinG: 10, carbsG: 50, fatG: 5, waterCups: 0 },
      remainingKcal: 0,
      entriesBySlot: {
        breakfast: [
          {
            id: "y1",
            userId: USER,
            foodId: "f1",
            recipeId: null,
            mealId: null,
            mealSlot: "breakfast",
            servings: 1,
            kcal: 300,
            proteinG: 10,
            carbsG: 50,
            fatG: 5,
            loggedAt: `${yIso}T08:00:00.000Z`,
            loggedByUserId: null,
            aiEstimated: false,
            aiConfidence: null,
            customName: null,
          },
        ],
        lunch: [],
        snack: [],
        dinner: [],
      },
    });
    render(
      <Wrapper adapters={adapters}>
        <QuickAddSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().openQuickAdd("breakfast"));
    await waitFor(() =>
      expect(mockProbe.last?.yesterday?.items.length).toBe(1),
    );

    await act(async () => {
      mockProbe.last!.onLogYesterday();
    });
    expect(
      storage.getCachedFuelToday(USER, localDayISO())?.entriesBySlot.breakfast
        .length,
    ).toBe(1);
    expect(useFuelSheets.getState().sheet).toBeNull();
  });

  it("resolves yesterday's recipe/meal-referenced entries via the name lookups", async () => {
    const { adapters, storage } = makeAdapters();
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
    storage.cacheMeal(USER, meal);
    const y = new Date(`${localDayISO()}T00:00:00.000Z`);
    y.setUTCDate(y.getUTCDate() - 1);
    const yIso = y.toISOString().slice(0, 10);
    storage.cacheFuelToday(USER, yIso, {
      date: yIso,
      targets: null,
      consumed: {
        kcal: 900,
        proteinG: 62,
        carbsG: 108,
        fatG: 20,
        waterCups: 0,
      },
      remainingKcal: 0,
      entriesBySlot: {
        breakfast: [
          {
            id: "y-recipe",
            userId: USER,
            foodId: null,
            recipeId: "r1",
            mealId: null,
            mealSlot: "breakfast",
            servings: 1,
            kcal: 420,
            proteinG: 32,
            carbsG: 58,
            fatG: 8,
            loggedAt: `${yIso}T08:00:00.000Z`,
            loggedByUserId: null,
            aiEstimated: false,
            aiConfidence: null,
            customName: null,
          },
          {
            id: "y-meal",
            userId: USER,
            foodId: null,
            recipeId: null,
            mealId: "m1",
            mealSlot: "breakfast",
            servings: 1,
            kcal: 480,
            proteinG: 30,
            carbsG: 50,
            fatG: 12,
            loggedAt: `${yIso}T08:00:00.000Z`,
            loggedByUserId: null,
            aiEstimated: false,
            aiConfidence: null,
            customName: null,
          },
        ],
        lunch: [],
        snack: [],
        dinner: [],
      },
    });
    render(
      <Wrapper adapters={adapters}>
        <QuickAddSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().openQuickAdd("breakfast"));
    await waitFor(() =>
      expect(mockProbe.last?.yesterday?.items).toEqual([
        "Protein oats",
        "Standard breakfast",
      ]),
    );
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

    it("surfaces a day-context line only when the active day isn't today", () => {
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
    });

    it("'same as yesterday' rebases to the day before the ACTIVE day, not real-yesterday", async () => {
      const { adapters, storage } = makeAdapters();
      storage.cacheFoods([food]);
      // Active day = 2 days ago; the rebase target is 3 days ago — deliberately
      // NOT real-yesterday, so a stray `localDayISO()`-based read would miss it.
      const activeDay = previousDayISO(previousDayISO(localDayISO()));
      const dayBeforeActive = previousDayISO(activeDay);
      storage.cacheFuelToday(USER, dayBeforeActive, {
        date: dayBeforeActive,
        targets: null,
        consumed: {
          kcal: 300,
          proteinG: 10,
          carbsG: 50,
          fatG: 5,
          waterCups: 0,
        },
        remainingKcal: 0,
        entriesBySlot: {
          breakfast: [
            {
              id: "y1",
              userId: USER,
              foodId: "f1",
              recipeId: null,
              mealId: null,
              mealSlot: "breakfast",
              servings: 1,
              kcal: 300,
              proteinG: 10,
              carbsG: 50,
              fatG: 5,
              loggedAt: `${dayBeforeActive}T08:00:00.000Z`,
              loggedByUserId: null,
              aiEstimated: false,
              aiConfidence: null,
              customName: null,
            },
          ],
          lunch: [],
          snack: [],
          dinner: [],
        },
      });
      render(
        <Wrapper adapters={adapters}>
          <QuickAddSheetContainer />
        </Wrapper>,
      );
      act(() => useFuelSheets.getState().setDate(activeDay));
      act(() => useFuelSheets.getState().openQuickAdd("breakfast"));
      await waitFor(() =>
        expect(mockProbe.last?.yesterday?.items.length).toBe(1),
      );

      await act(async () => {
        mockProbe.last!.onLogYesterday();
      });
      // The re-logged entry lands on the ACTIVE day (loggedAt anchor), not on
      // `dayBeforeActive` and not on real-today.
      expect(
        storage.getCachedFuelToday(USER, activeDay)?.entriesBySlot.breakfast
          .length,
      ).toBe(1);
    });
  });

  it("onClose is a no-op when the sheet is already hidden (handoff guard)", () => {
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
  });

  it("toggles between search and menu and clears a selection", () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheMeals(USER, [meal]);
    render(
      <Wrapper adapters={adapters}>
        <QuickAddSheetContainer />
      </Wrapper>,
    );
    act(() => useFuelSheets.getState().openQuickAdd("lunch"));
    act(() => mockProbe.last!.onManual());
    expect(mockProbe.last?.stage).toBe("search");
    act(() => mockProbe.last!.onSelect(food));
    act(() => mockProbe.last!.onClearSelection());
    expect(mockProbe.last?.selected).toBeNull();
    act(() => mockProbe.last!.onBackToMenu());
    expect(mockProbe.last?.stage).toBe("menu");
    act(() => mockProbe.last!.onSnap());
  });

  it("onSnap routes to the upgrade prompt when the AI gate denies", () => {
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
    act(() => useFuelSheets.getState().openQuickAdd("lunch", "um-l"));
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

  it("onSnap (PER-165): after switching the slot, the meal is dropped, as for Scan (Inspector Brad, #608)", async () => {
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
    act(() => useFuelSheets.getState().openQuickAdd("lunch", "um-lunch"));
    act(() => mockProbe.last!.onSlotChange("dinner"));
    await act(async () => {
      mockProbe.last!.onSnap();
    });
    const s = useFuelSheets.getState();
    expect(s.sheet).toBe("snap");
    expect(s.slot).toBe("dinner");
    expect(s.userMealId).toBeNull();

    // Scan behaves the same way.
    act(() => useFuelSheets.getState().openQuickAdd("lunch", "um-lunch"));
    act(() => mockProbe.last!.onSlotChange("dinner"));
    act(() => mockProbe.last!.onScan());
    expect(useFuelSheets.getState().userMealId).toBeNull();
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

  it("onSnap does nothing when offline, even if the AI gate allows", () => {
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

    it("routes onDescribe to the describe stage", () => {
      const { adapters } = makeAdapters();
      render(
        <Wrapper adapters={adapters}>
          <QuickAddSheetContainer />
        </Wrapper>,
      );
      act(() => useFuelSheets.getState().openQuickAdd("breakfast"));
      act(() => mockProbe.last!.onDescribe());
      expect(mockProbe.last?.stage).toBe("describe");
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
