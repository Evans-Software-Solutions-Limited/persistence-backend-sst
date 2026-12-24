/** Number fields on Add to a meal keep their value through a language change. */
import { act, render } from "@testing-library/react-native";
import { setCurrentLanguage } from "@persistence/i18n";
import {
  emptyPlanMeal,
  newDraftPlan,
} from "@/domain/services/nutritionPlans.service";
import { usePlanDraft } from "@/state/plan-draft";
import type { PlanAddFoodProps } from "@/ui/presenters/fuel/plans/PlanAddFoodPresenter";
import type { PlanItemAmountSheetProps } from "@/ui/presenters/fuel/plans/PlanItemAmountSheetPresenter";
import type { PlanQuickItemSheetProps } from "@/ui/presenters/fuel/plans/PlanQuickItemSheetPresenter";
import { PlanAddFoodContainer } from "../PlanAddFoodContainer";
import { RECIPE } from "./planFixtures";

const probe: {
  add: PlanAddFoodProps | null;
  amount: PlanItemAmountSheetProps | null;
  quick: PlanQuickItemSheetProps | null;
} = { add: null, amount: null, quick: null };

jest.mock("@/ui/presenters/fuel/plans/PlanAddFoodPresenter", () => ({
  PlanAddFoodPresenter: (p: PlanAddFoodProps) => {
    probe.add = p;
    return null;
  },
}));
jest.mock("@/ui/presenters/fuel/plans/PlanItemAmountSheetPresenter", () => ({
  PlanItemAmountSheetPresenter: (p: PlanItemAmountSheetProps) => {
    probe.amount = p;
    return null;
  },
}));
jest.mock("@/ui/presenters/fuel/plans/PlanQuickItemSheetPresenter", () => ({
  PlanQuickItemSheetPresenter: (p: PlanQuickItemSheetProps) => {
    probe.quick = p;
    return null;
  },
}));
jest.mock("expo-router", () => ({
  __esModule: true,
  router: { back: jest.fn() },
  useLocalSearchParams: () => ({ meal: "pm-b" }),
}));
const mockStorage = {
  getCachedFuelToday: () => null,
  getCachedFoodById: () => null,
};
jest.mock("@/ui/hooks/useAdapters", () => ({
  useAdapters: () => ({ storage: mockStorage }),
}));
jest.mock("@/ui/hooks/useAuth", () => ({
  useAuth: () => ({ session: { userId: "u" } }),
}));
const mockNone: never[] = [];
const mockRecipes = [RECIPE];
jest.mock("@/ui/hooks/useGetMeals", () => ({
  useGetMeals: () => ({ data: mockNone }),
}));
jest.mock("@/ui/hooks/useGetRecipes", () => ({
  useGetRecipes: () => ({ data: mockRecipes }),
}));
const mockSearch = { results: [], isSearching: false };
jest.mock("@/ui/hooks/useSearchFoods", () => ({
  useSearchFoods: () => mockSearch,
}));

const draft = () => usePlanDraft.getState().draft!;

describe("PlanAddFoodContainer in German", () => {
  beforeEach(() => {
    usePlanDraft.getState().clear();
    usePlanDraft.getState().start(
      "edit",
      newDraftPlan({
        id: "p1",
        ownerId: "u",
        name: "Training",
        meals: [emptyPlanMeal("pm-b", "Breakfast", "breakfast", 0)],
        now: "2026-11-20T00:00:00.000Z",
      }),
    );
  });
  afterEach(() => act(() => setCurrentLanguage("en")));

  it("rewrites a typed amount and saves the same number", async () => {
    render(<PlanAddFoodContainer />);
    act(() => probe.add!.onTab("recipes"));
    act(() => probe.add!.onRow("r:r1"));
    act(() => probe.amount!.onAmount("1.25"));
    act(() => setCurrentLanguage("de"));
    expect(probe.amount!.amount).toBe("1,25");
    await act(async () => probe.amount!.onSave());
    expect(draft().meals[0].items[0].servings).toBe(1.25);
  });

  it("rewrites the quick item both ways and saves the same numbers", async () => {
    render(<PlanAddFoodContainer />);
    act(() => probe.add!.onQuickLog());
    act(() => probe.quick!.onChange("kcal", "450"));
    act(() => probe.quick!.onChange("protein", "1.125"));
    act(() => setCurrentLanguage("de"));
    expect(probe.quick!.values.protein).toBe("1,125");
    act(() => setCurrentLanguage("en"));
    expect(probe.quick!.values.protein).toBe("1.125");
    act(() => setCurrentLanguage("de"));
    act(() => probe.quick!.onChange("name", "Riegel"));
    await act(async () => probe.quick!.onAdd());
    expect(draft().meals[0].items[0]).toMatchObject({
      name: "Riegel",
      kcal: 450,
      proteinG: 1.1,
    });
  });

  it("counts the ticked rows in German and stores Quick log in English", async () => {
    setCurrentLanguage("de");
    render(<PlanAddFoodContainer />);
    act(() => probe.add!.onTab("recipes"));
    act(() => probe.add!.onToggle("r:r1"));
    expect(probe.add!.ctaLabel).toBe("1 Eintrag zu Frühstück hinzufügen");
    act(() => probe.add!.onQuickLog());
    act(() => probe.quick!.onChange("kcal", "100"));
    await act(async () => probe.quick!.onAdd());
    expect(draft().meals[0].items[0].name).toBe("Quick log");
  });
});
