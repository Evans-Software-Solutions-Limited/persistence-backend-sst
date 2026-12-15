import { fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import {
  QuickAddSheetPresenter,
  type QuickAddSheetProps,
} from "../QuickAddSheetPresenter";
import type { Food } from "@/domain/models/nutrition";
import type { AiDraftItem } from "../AiDraftConfirmPresenter";

const food: Food = {
  id: "f1",
  name: "Oatmeal",
  brand: "Quaker",
  barcode: "123",
  kcal: 150,
  proteinG: 5,
  carbsG: 27,
  fatG: 3,
  servingSize: 40,
  servingUnit: "g",
  servingQuantity: null,
  source: "openfoodfacts",
  createdBy: null,
};

const aiItem = (over: Partial<AiDraftItem> = {}): AiDraftItem => ({
  name: "Two eggs",
  quantity: 2,
  unit: "egg",
  estimatedGrams: 100,
  kcal: 140,
  proteinG: 12,
  carbsG: 1,
  fatG: 10,
  confidence: 0.9,
  on: true,
  ...over,
});

const MEALS = [
  { key: "m1", label: "Breakfast" },
  { key: "m4", label: "Meal 4" },
];

const ROWS = [
  {
    key: "e:1",
    name: "Protein Porridge Chocolate",
    sub: "1 pot · 344 kcal",
    selected: false,
  },
  { key: "e:2", name: "Bagel", sub: "1 bagel · 230 kcal", selected: true },
];

function render(over: Partial<QuickAddSheetProps> = {}) {
  const props: QuickAddSheetProps = {
    visible: true,
    onClose: jest.fn(),
    mealLabel: "Breakfast",
    meals: MEALS,
    mealKey: "m1",
    onMealChange: jest.fn(),
    stage: "menu",
    aiLocked: true,
    aiOffline: false,
    tab: "all",
    onTab: jest.fn(),
    rows: ROWS,
    onToggleRow: jest.fn(),
    addLabel: "Add 1 · 230 kcal",
    canAddPicked: true,
    onAddPicked: jest.fn(),
    onScan: jest.fn(),
    onSnap: jest.fn(),
    onSearch: jest.fn(),
    onQuickLog: jest.fn(),
    onDescribe: jest.fn(),
    query: "",
    onQueryChange: jest.fn(),
    results: [],
    isSearching: false,
    selected: null,
    onSelect: jest.fn(),
    onClearSelection: jest.fn(),
    servings: 1,
    onServingsChange: jest.fn(),
    onAdd: jest.fn(),
    onBackToMenu: jest.fn(),
    describeText: "",
    onDescribeTextChange: jest.fn(),
    isEstimatingText: false,
    describeError: null,
    onSubmitDescribe: jest.fn(),
    describeItems: [],
    onEditDescribeGrams: jest.fn(),
    describeTotalKcal: 0,
    describeAdded: false,
    onConfirmDescribe: jest.fn(),
    ...over,
  };
  return { ...renderWithTheme(<QuickAddSheetPresenter {...props} />), props };
}

// PER-174 (canvas N30): the shipped add-food screen.
describe("QuickAddSheetPresenter — menu stage (N30)", () => {
  it("has no QUICK ADD eyebrow; the meal's name is the title", () => {
    const v = render();
    expect(v.queryByText(/QUICK ADD/)).toBeNull();
    expect(v.queryByText(/^Add to /)).toBeNull();
    expect(v.getByTestId("quick-add-meal-title-value").props.children).toBe(
      "Breakfast",
    );
  });

  it("the title lists Your meals and picks one", () => {
    const v = render();
    expect(v.queryByTestId("quick-add-meal-title-options")).toBeNull();
    fireEvent.press(v.getByTestId("quick-add-meal-title"));
    expect(
      v.getByTestId("quick-add-meal-title-option-m1").props.accessibilityState
        .checked,
    ).toBe(true);
    fireEvent.press(v.getByTestId("quick-add-meal-title-option-m4"));
    expect(v.props.onMealChange).toHaveBeenCalledWith("m4");
    expect(v.queryByTestId("quick-add-meal-title-options")).toBeNull();
  });

  it("shows the search field, the three tabs and the three tiles", () => {
    const v = render();
    expect(v.getByText("Search for a food")).toBeTruthy();
    expect(v.getByText("All")).toBeTruthy();
    expect(v.getByText("My Meals")).toBeTruthy();
    expect(v.getByText("Recipes")).toBeTruthy();
    expect(v.getByText("Barcode scan")).toBeTruthy();
    expect(v.getByText("Add photo")).toBeTruthy();
    expect(v.getByText("Quick log")).toBeTruthy();
    // The drawer's old entries are gone.
    expect(v.queryByText("Manual entry")).toBeNull();
    expect(v.queryByText("Search foods")).toBeNull();
    expect(v.queryByText("AI snap photo")).toBeNull();
    expect(v.queryByText("Same as yesterday")).toBeNull();
  });

  it("routes the search field, tabs and tiles", () => {
    const v = render();
    fireEvent.press(v.getByTestId("quick-add-search-field"));
    fireEvent.press(v.getByTestId("quick-add-tab-meals"));
    fireEvent.press(v.getByTestId("quick-add-tile-scan"));
    fireEvent.press(v.getByTestId("quick-add-tile-snap"));
    fireEvent.press(v.getByTestId("quick-add-tile-quick-log"));
    expect(v.props.onSearch).toHaveBeenCalled();
    expect(v.props.onTab).toHaveBeenCalledWith("meals");
    expect(v.props.onScan).toHaveBeenCalled();
    expect(v.props.onSnap).toHaveBeenCalled();
    expect(v.props.onQuickLog).toHaveBeenCalled();
    expect(
      v.getByTestId("quick-add-tab-all").props.accessibilityState.selected,
    ).toBe(true);
  });

  it("shows the AI badge on Add photo when locked", () => {
    const { getByTestId } = render({ aiLocked: true });
    expect(getByTestId("quick-add-tile-snap-ai")).toBeTruthy();
  });

  it("lists History rows; + ticks a row and the button adds the picks", () => {
    const v = render();
    expect(v.getByText("History")).toBeTruthy();
    expect(v.getByText("1 pot · 344 kcal")).toBeTruthy();
    expect(
      v.getByTestId("quick-add-row-e:2-add").props.accessibilityState.checked,
    ).toBe(true);
    fireEvent.press(v.getByTestId("quick-add-row-e:1-add"));
    expect(v.props.onToggleRow).toHaveBeenCalledWith("e:1");
    expect(v.getByText("Add 1 · 230 kcal")).toBeTruthy();
    fireEvent.press(v.getByTestId("quick-add-add-picked"));
    expect(v.props.onAddPicked).toHaveBeenCalled();
  });

  it("the add button is disabled with nothing picked", () => {
    const v = render({ canAddPicked: false, addLabel: "Pick what to add" });
    fireEvent.press(v.getByTestId("quick-add-add-picked"));
    expect(v.props.onAddPicked).not.toHaveBeenCalled();
  });

  it.each([
    ["all", "Foods you log show up here."],
    ["meals", "No saved meals yet."],
    ["recipes", "No recipes yet."],
  ] as const)("an empty %s tab says so", (tab, copy) => {
    const v = render({ tab, rows: [] });
    expect(v.getByText(copy)).toBeTruthy();
    // The History heading is only on All.
    expect(v.queryByText("History") !== null).toBe(tab === "all");
  });

  it("says where the food goes on a past day (BRIEF-7 QA-20), and not on today", () => {
    expect(render().queryByTestId("quick-add-day-note")).toBeNull();
    const v = render({ dayContext: "Tuesday 21 Jul" });
    expect(
      v.getByText("Adding to Tuesday 21 Jul, not today's log"),
    ).toBeTruthy();
  });

  it("has no add button off the menu", () => {
    const v = render({ stage: "search" });
    expect(v.queryByTestId("quick-add-add-picked")).toBeNull();
    expect(v.queryByTestId("quick-add-meal-title")).toBeNull();
  });
});

describe("QuickAddSheetPresenter — search stage", () => {
  it("prompts for ≥2 chars", () => {
    const { getByTestId } = render({ stage: "search", query: "o" });
    expect(getByTestId("quick-add-hint")).toBeTruthy();
  });

  it("selects a search result", () => {
    const { getByTestId, props } = render({
      stage: "search",
      query: "oat",
      results: [food],
    });
    fireEvent.press(getByTestId("quick-add-result-f1"));
    expect(props.onSelect).toHaveBeenCalledWith(food);
  });

  it("shows a P/C/F macro line on each search result", () => {
    const { getByTestId } = render({
      stage: "search",
      query: "oat",
      results: [food],
    });
    expect(getByTestId("quick-add-result-macros-f1").props.children).toBe(
      `P ${food.proteinG}g · C ${food.carbsG}g · F ${food.fatG}g`,
    );
  });

  it("shows a result per its own serving, named, when the food has one (PER-100)", () => {
    // Open Food Facts row: macros per 100 g, pack serving 174 g.
    const breast: Food = {
      ...food,
      id: "f2",
      name: "Chicken breast",
      brand: null,
      kcal: 165,
      proteinG: 31,
      carbsG: 0,
      fatG: 3.6,
      servingSize: 100,
      servingUnit: "g",
      servingQuantity: 174,
    };
    const { getByTestId } = render({
      stage: "search",
      query: "chicken",
      results: [breast],
    });
    expect(getByTestId("quick-add-result-serving-f2").props.children).toEqual([
      "",
      "1 serving (174 g) · 287 kcal",
    ]);
    expect(getByTestId("quick-add-result-macros-f2").props.children).toBe(
      "P 54g · C 0g · F 6g",
    );
  });

  it("says per 100 g when the food has no serving size (PER-100)", () => {
    const plain: Food = {
      ...food,
      id: "f3",
      brand: "Brand",
      kcal: 139,
      servingSize: 100,
      servingQuantity: null,
    };
    const { getByTestId } = render({
      stage: "search",
      query: "oat",
      results: [plain],
    });
    expect(getByTestId("quick-add-result-serving-f3").props.children).toEqual([
      "Brand · ",
      "per 100 g · 139 kcal",
    ]);
  });

  it("opens the food at one of its own servings (PER-100)", () => {
    const { getByText } = render({
      stage: "search",
      selected: {
        ...food,
        kcal: 165,
        servingSize: 100,
        servingQuantity: 174,
      },
      servings: 1,
    });
    expect(getByText("287 kcal")).toBeTruthy();
  });

  it("shows the selected-food detail with OFF credit + confirms", () => {
    const { getByTestId, props } = render({ stage: "search", selected: food });
    expect(getByTestId("quick-add-detail")).toBeTruthy();
    expect(getByTestId("quick-add-off-credit")).toBeTruthy();
    fireEvent.press(getByTestId("quick-add-servings-inc"));
    expect(props.onServingsChange).toHaveBeenCalledWith(1.5);
    fireEvent.press(getByTestId("quick-add-meal-picker"));
    fireEvent.press(getByTestId("quick-add-meal-picker-option-m4"));
    expect(props.onMealChange).toHaveBeenCalledWith("m4");
    fireEvent.press(getByTestId("quick-add-confirm"));
    expect(props.onAdd).toHaveBeenCalled();
  });

  it("goes back from search to menu", () => {
    const { getByTestId, props } = render({ stage: "search" });
    fireEvent.press(getByTestId("quick-add-search-back"));
    expect(props.onBackToMenu).toHaveBeenCalled();
  });
});

describe("QuickAddSheetPresenter — Or describe it… CTA", () => {
  it("shows the CTA when AI is allowed and routes to the describe stage", () => {
    const { getByTestId, props } = render({ aiLocked: false });
    fireEvent.press(getByTestId("quick-add-describe-cta"));
    expect(props.onDescribe).toHaveBeenCalled();
  });

  it("hides the CTA when AI is locked (entitlement)", () => {
    const { queryByTestId } = render({ aiLocked: true });
    expect(queryByTestId("quick-add-describe-cta")).toBeNull();
  });

  it("disables the CTA when offline and does not fire onDescribe", () => {
    const { getByTestId, props } = render({
      aiLocked: false,
      aiOffline: true,
    });
    fireEvent.press(getByTestId("quick-add-describe-cta"));
    expect(props.onDescribe).not.toHaveBeenCalled();
  });

  it("disables the Add photo tile when offline and does not fire onSnap", () => {
    const { getByTestId, props } = render({
      aiLocked: false,
      aiOffline: true,
    });
    fireEvent.press(getByTestId("quick-add-tile-snap"));
    expect(props.onSnap).not.toHaveBeenCalled();
  });
});

describe("QuickAddSheetPresenter — describe stage", () => {
  it("disables submit until text is entered", () => {
    const { getByTestId } = render({ stage: "describe", describeText: "" });
    expect(
      getByTestId("quick-add-describe-submit").props.accessibilityState
        .disabled,
    ).toBe(true);
  });

  it("enables submit once text is entered and calls onSubmitDescribe", () => {
    const { getByTestId, props } = render({
      stage: "describe",
      describeText: "Two eggs and toast",
    });
    fireEvent.press(getByTestId("quick-add-describe-submit"));
    expect(props.onSubmitDescribe).toHaveBeenCalled();
  });

  it("shows the estimating label while in flight", () => {
    const { getByTestId } = render({
      stage: "describe",
      describeText: "Two eggs",
      isEstimatingText: true,
    });
    expect(getByTestId("quick-add-describe-submit")).toBeTruthy();
  });

  it("shows the error message on failure", () => {
    const { getByTestId } = render({
      stage: "describe",
      describeError: "Couldn't estimate that.",
    });
    expect(getByTestId("quick-add-describe-error")).toBeTruthy();
  });

  it("goes back to the menu", () => {
    const { getByTestId, props } = render({ stage: "describe" });
    fireEvent.press(getByTestId("quick-add-describe-back"));
    expect(props.onBackToMenu).toHaveBeenCalled();
  });

  it("updates the text via onDescribeTextChange", () => {
    const { getByTestId, props } = render({ stage: "describe" });
    fireEvent.changeText(getByTestId("quick-add-describe-input"), "Oats");
    expect(props.onDescribeTextChange).toHaveBeenCalledWith("Oats");
  });
});

describe("QuickAddSheetPresenter — describeConfirm stage (shared AiDraftConfirmPresenter)", () => {
  it("renders the shared confirm UI with the describe items", () => {
    const { getByTestId, getByText } = render({
      stage: "describeConfirm",
      describeItems: [aiItem()],
      describeTotalKcal: 140,
    });
    expect(getByTestId("quick-add-describe-confirm")).toBeTruthy();
    expect(getByText("Log 1 food · 140 kcal")).toBeTruthy();
  });

  it("names the source and where the estimate came from; no Add missing", () => {
    const { getByText, queryByText } = render({
      stage: "describeConfirm",
      describeItems: [aiItem()],
    });
    expect(getByText("AI estimate")).toBeTruthy();
    expect(getByText(/estimated from your description/)).toBeTruthy();
    expect(queryByText("Add missing")).toBeNull();
  });

  it("editing grams calls onEditDescribeGrams", () => {
    const { getByTestId, props } = render({
      stage: "describeConfirm",
      describeItems: [aiItem()],
    });
    fireEvent.changeText(
      getByTestId("quick-add-describe-confirm-item-0-grams"),
      "150",
    );
    expect(props.onEditDescribeGrams).toHaveBeenCalledWith(0, 150);
  });

  it("confirming calls onConfirmDescribe", () => {
    const { getByTestId, props } = render({
      stage: "describeConfirm",
      describeItems: [aiItem()],
    });
    fireEvent.press(getByTestId("quick-add-describe-confirm-add"));
    expect(props.onConfirmDescribe).toHaveBeenCalled();
  });

  it("shows Added state when describeAdded is true", () => {
    const { getByTestId } = render({
      stage: "describeConfirm",
      describeItems: [aiItem()],
      describeAdded: true,
    });
    expect(
      getByTestId("quick-add-describe-confirm-add").props.accessibilityState
        .disabled,
    ).toBe(true);
  });
});
