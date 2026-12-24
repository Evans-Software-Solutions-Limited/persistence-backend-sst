import { setCurrentLanguage } from "@persistence/i18n";
import { act, render } from "@testing-library/react-native";
import type { Meal } from "@/domain/models/nutrition";
import type { MealEditPresenter } from "@/ui/presenters/fuel/MealEditPresenter";
import { MealEditForm } from "../MealEditContainer";

import { SaveMealContainer } from "../SaveMealContainer";
import { earlierDayLabel } from "../AddToMealContainer";
import { logDayLabel } from "../LogMealSheetContainer";
import type { SaveMealPresenterProps } from "@/ui/presenters/SaveMealPresenter";

type MealEditPresenterProps = Parameters<typeof MealEditPresenter>[0];

const mockProbe: {
  edit: MealEditPresenterProps | null;
  save: SaveMealPresenterProps | null;
} = { edit: null, save: null };
jest.mock("@/ui/presenters/fuel/MealEditPresenter", () => ({
  MealEditPresenter: (p: MealEditPresenterProps) => {
    mockProbe.edit = p;
    return null;
  },
}));
jest.mock("@/ui/presenters/SaveMealPresenter", () => ({
  SaveMealPresenter: (p: SaveMealPresenterProps) => {
    mockProbe.save = p;
    return null;
  },
}));
jest.mock("expo-router", () => ({
  __esModule: true,
  router: { back: jest.fn(), push: jest.fn() },
  useLocalSearchParams: () => ({ name: "Breakfast", entryIds: "e1" }),
}));

const mockFood = {
  id: "f1",
  name: "Lunch",
  kcal: 300,
  proteinG: 1,
  carbsG: 1,
  fatG: 1,
  servingSize: 100,
  servingUnit: "g",
};
const mockStorage = {
  getCachedFoodById: () => mockFood,
  getCachedRecipe: () => null,
  getCachedRecipes: () => [],
  getCachedFuelToday: (_u: string, _iso: string) => ({
    entriesBySlot: {
      breakfast: [
        { id: "e1", foodId: "f1", recipeId: null, servings: 1, kcal: 300 },
      ],
      lunch: [],
      snack: [],
      dinner: [],
    },
  }),
};
jest.mock("@/ui/hooks/useAdapters", () => ({
  useAdapters: () => ({ storage: mockStorage }),
}));
jest.mock("@/ui/hooks/useAuth", () => ({
  useAuth: () => ({ session: { userId: "u" } }),
}));
const mockUpdate = jest.fn(async (_m: unknown, _body: unknown) => true);
jest.mock("@/ui/hooks/useUpdateMeal", () => ({
  useUpdateMeal: () => ({ mutate: mockUpdate }),
}));
const mockCreate = jest.fn(async (_body: unknown) => ({ id: "m" }));
jest.mock("@/ui/hooks/useCreateMeal", () => ({
  useCreateMeal: () => ({ mutate: mockCreate }),
}));
jest.mock("@/ui/hooks/useSearchFoods", () => ({
  useSearchFoods: () => ({ results: [], isSearching: false }),
}));
jest.mock("@/ui/hooks/useLeaveAfterSave", () => ({
  useLeaveAfterSave: () => (leave: () => void) => leave(),
}));

const meal = {
  id: "m1",
  name: "Breakfast",
  items: [{ id: "i", foodId: "f1", servings: 1.125, sortOrder: 0 }],
} as unknown as Meal;

const save = () => act(async () => mockProbe.edit!.onSave());
const sent = () => mockUpdate.mock.calls.at(-1)![1];
const untouched = {
  name: "Breakfast",
  items: [{ foodId: "f1", servings: 1.125, sortOrder: 0 }],
};

describe("meal forms in German", () => {
  beforeEach(() => jest.clearAllMocks());
  afterEach(() => act(() => setCurrentLanguage("en")));

  it("saves a default name and 1.125 untouched as stored", async () => {
    setCurrentLanguage("de");
    render(<MealEditForm meal={meal} />);
    expect(mockProbe.edit!.name).toBe("Frühstück");
    expect(mockProbe.edit!.rows[0]!.servingsText).toBe("1,125");
    expect(mockProbe.edit!.rows[0]!.name).toBe("Lunch");
    await save();
    expect(sent()).toEqual(untouched);
  });

  it.each([
    ["en", "de"],
    ["de", "en"],
  ] as const)("keeps 1.125 from %s to %s", async (from, to) => {
    setCurrentLanguage(from);
    render(<MealEditForm meal={meal} />);
    act(() => setCurrentLanguage(to));
    act(() => mockProbe.edit!.onNameChange("Müsli"));
    await save();
    expect(sent()).toEqual({ ...untouched, name: "Müsli" });
  });

  it("shows a prefilled default name in German and creates it in English", async () => {
    setCurrentLanguage("de");
    render(<SaveMealContainer />);
    expect(mockProbe.save!.name).toBe("Frühstück");
    expect(mockProbe.save!.rows[0]!.label).toBe(
      "Heute · Frühstück – Lunch · 300 kcal",
    );
    await act(async () => mockProbe.save!.onSave());
    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Breakfast" }),
    );
  });

  it("orders earlier days per language", () => {
    expect(earlierDayLabel("2026-12-16", "2026-01-01")).toBe("Wed 16");
    expect(logDayLabel("2026-12-16", "2026-12-23")).toBe("Wed 16");
    setCurrentLanguage("de");
    expect(earlierDayLabel("2026-12-16", "2026-01-01")).toBe("Mi., 16.");
    expect(logDayLabel("2026-12-16", "2026-12-23")).toBe("Mi., 16.");
    expect(logDayLabel("2026-12-22", "2026-12-23")).toBe("Gestern");
  });
});
