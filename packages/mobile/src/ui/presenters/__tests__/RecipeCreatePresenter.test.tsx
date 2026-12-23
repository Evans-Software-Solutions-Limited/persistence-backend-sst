import { KEYBOARD_AWARE_BOTTOM_OFFSET } from "@/ui/components/foundation/KeyboardAwareScroll";
import { fireEvent, within } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import type { Food } from "@/domain/models/nutrition";
import {
  RecipeCreatePresenter,
  type IngredientRowVM,
  type RecipeCreatePresenterProps,
} from "../RecipeCreatePresenter";

function row(over: Partial<IngredientRowVM> = {}): IngredientRowVM {
  return {
    id: "row-0",
    name: "",
    quantity: null,
    unit: "",
    foodId: null,
    foodName: null,
    ...over,
  };
}

const searchFood: Food = {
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
  source: "openfoodfacts",
  createdBy: null,
};

function render(over: Partial<RecipeCreatePresenterProps> = {}) {
  const props: RecipeCreatePresenterProps = {
    name: "",
    onNameChange: jest.fn(),
    servings: null,
    onServingsChange: jest.fn(),
    instructions: "",
    onInstructionsChange: jest.fn(),
    rows: [row()],
    onAddRow: jest.fn(),
    onRemoveRow: jest.fn(),
    onChangeRowName: jest.fn(),
    onChangeRowQuantity: jest.fn(),
    onChangeRowUnit: jest.fn(),
    activeSearchRowId: null,
    searchQuery: "",
    searchResults: [],
    isSearching: false,
    onOpenRowSearch: jest.fn(),
    onCloseRowSearch: jest.fn(),
    onSearchQueryChange: jest.fn(),
    onLinkFood: jest.fn(),
    onCreateWithAi: jest.fn(),
    resolvingRowId: null,
    rowMessages: {},
    macroTotal: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
    macrosProvided: false,
    onEstimateWholeRecipe: jest.fn(),
    isEstimatingRecipe: false,
    estimateRecipeMessage: null,
    canSave: false,
    isSaving: false,
    onSave: jest.fn(),
    onBack: jest.fn(),
    ...over,
  };
  return { ...renderWithTheme(<RecipeCreatePresenter {...props} />), props };
}

describe("RecipeCreatePresenter", () => {
  // PER-68: ingredients and instructions sit at the bottom of a long form.
  it("keeps the instructions field in a scroller that avoids the keyboard", () => {
    const { getByTestId } = render();
    const scroll = getByTestId("recipe-create-scroll");
    // The keyboard-aware scroll (react-native-keyboard-controller): scrolls
    // the focused field above the keyboard on iOS and Android alike.
    expect(scroll.props.bottomOffset).toBe(KEYBOARD_AWARE_BOTTOM_OFFSET);
    expect(
      within(scroll).getByTestId("recipe-create-instructions"),
    ).toBeTruthy();
  });

  it("renders the name/servings/instructions fields", () => {
    const { getByTestId } = render();
    expect(getByTestId("recipe-create-name")).toBeTruthy();
    expect(getByTestId("recipe-create-servings")).toBeTruthy();
    expect(getByTestId("recipe-create-instructions")).toBeTruthy();
  });

  it("reads 1,000 servings as a thousand, not one (PER-246)", () => {
    const { getByTestId, props } = render();
    fireEvent.changeText(getByTestId("recipe-create-servings"), "2,5");
    expect(props.onServingsChange).toHaveBeenLastCalledWith(2.5);
    fireEvent.changeText(getByTestId("recipe-create-servings"), "1,000");
    expect(props.onServingsChange).toHaveBeenLastCalledWith(1000);
  });

  it("fires onNameChange when typing the name", () => {
    const { getByTestId, props } = render();
    fireEvent.changeText(getByTestId("recipe-create-name"), "Sunday roast");
    expect(props.onNameChange).toHaveBeenCalledWith("Sunday roast");
  });

  it("fires onServingsChange with a parsed number, and null when cleared", () => {
    const { getByTestId, props } = render();
    fireEvent.changeText(getByTestId("recipe-create-servings"), "4");
    expect(props.onServingsChange).toHaveBeenCalledWith(4);
    fireEvent.changeText(getByTestId("recipe-create-servings"), "");
    expect(props.onServingsChange).toHaveBeenCalledWith(null);
  });

  it("renders the current servings value", () => {
    const { getByTestId } = render({ servings: 2 });
    expect(getByTestId("recipe-create-servings").props.value).toBe("2");
  });

  it("fires onInstructionsChange", () => {
    const { getByTestId, props } = render();
    fireEvent.changeText(
      getByTestId("recipe-create-instructions"),
      "Step 1. Do it.",
    );
    expect(props.onInstructionsChange).toHaveBeenCalledWith("Step 1. Do it.");
  });

  it("Back button fires onBack", () => {
    const { getByTestId, props } = render();
    fireEvent.press(getByTestId("recipe-create-back"));
    expect(props.onBack).toHaveBeenCalledTimes(1);
  });

  it("Save is disabled when canSave is false", () => {
    const { getByTestId, props } = render({ canSave: false });
    fireEvent.press(getByTestId("recipe-create-save"));
    expect(props.onSave).not.toHaveBeenCalled();
  });

  it("Save fires onSave when canSave is true", () => {
    const { getByTestId, props } = render({ canSave: true });
    fireEvent.press(getByTestId("recipe-create-save"));
    expect(props.onSave).toHaveBeenCalledTimes(1);
  });

  it("shows Saving… while isSaving", () => {
    const { getByText } = render({ canSave: true, isSaving: true });
    expect(getByText("Saving…")).toBeTruthy();
  });

  it("renders an ingredient row with name/quantity/unit inputs", () => {
    const { getByTestId } = render({ rows: [row({ id: "row-0" })] });
    expect(getByTestId("recipe-create-row-row-0-name")).toBeTruthy();
    expect(getByTestId("recipe-create-row-row-0-quantity")).toBeTruthy();
    expect(getByTestId("recipe-create-row-row-0-unit")).toBeTruthy();
  });

  it("fires onChangeRowQuantity with a parsed number", () => {
    const { getByTestId, props } = render({ rows: [row({ id: "row-0" })] });
    fireEvent.changeText(
      getByTestId("recipe-create-row-row-0-quantity"),
      "200",
    );
    expect(props.onChangeRowQuantity).toHaveBeenCalledWith("row-0", 200);
  });

  it("fires onChangeRowQuantity with null for a non-numeric value", () => {
    const { getByTestId, props } = render({ rows: [row({ id: "row-0" })] });
    fireEvent.changeText(
      getByTestId("recipe-create-row-row-0-quantity"),
      "abc",
    );
    expect(props.onChangeRowQuantity).toHaveBeenCalledWith("row-0", null);
  });

  it("fires onChangeRowUnit", () => {
    const { getByTestId, props } = render({ rows: [row({ id: "row-0" })] });
    fireEvent.changeText(getByTestId("recipe-create-row-row-0-unit"), "tbsp");
    expect(props.onChangeRowUnit).toHaveBeenCalledWith("row-0", "tbsp");
  });

  it("fires onChangeRowName", () => {
    const { getByTestId, props } = render({ rows: [row({ id: "row-0" })] });
    fireEvent.changeText(
      getByTestId("recipe-create-row-row-0-name"),
      "Chicken",
    );
    expect(props.onChangeRowName).toHaveBeenCalledWith("row-0", "Chicken");
  });

  it("fires onRemoveRow", () => {
    const { getByTestId, props } = render({ rows: [row({ id: "row-0" })] });
    fireEvent.press(getByTestId("recipe-create-row-row-0-remove"));
    expect(props.onRemoveRow).toHaveBeenCalledWith("row-0");
  });

  it("fires onAddRow", () => {
    const { getByTestId, props } = render();
    fireEvent.press(getByTestId("recipe-create-add-row"));
    expect(props.onAddRow).toHaveBeenCalledTimes(1);
  });

  it("shows a linked pill + food name for a linked row (no Find-food affordance)", () => {
    const { getByTestId, queryByTestId, getByText } = render({
      rows: [row({ id: "row-0", foodId: "f1", foodName: "Chicken breast" })],
    });
    expect(getByText("Chicken breast")).toBeTruthy();
    expect(queryByTestId("recipe-create-row-row-0-find-food")).toBeNull();
    expect(getByTestId("recipe-create-row-row-0-remove")).toBeTruthy();
  });

  it("shows the Find-food affordance for an unlinked row and opens search on tap", () => {
    const { getByTestId, props } = render({ rows: [row({ id: "row-0" })] });
    fireEvent.press(getByTestId("recipe-create-row-row-0-find-food"));
    expect(props.onOpenRowSearch).toHaveBeenCalledWith("row-0");
  });

  it("renders search results and links a food on tap", () => {
    const { getByTestId, props } = render({
      rows: [row({ id: "row-0", name: "chick" })],
      activeSearchRowId: "row-0",
      searchQuery: "chick",
      searchResults: [searchFood],
    });
    fireEvent.press(getByTestId("recipe-create-row-row-0-result-f1"));
    expect(props.onLinkFood).toHaveBeenCalledWith("row-0", searchFood);
  });

  it("shows a searching indicator while isSearching", () => {
    const { getByText } = render({
      rows: [row({ id: "row-0" })],
      activeSearchRowId: "row-0",
      searchQuery: "ch",
      isSearching: true,
    });
    expect(getByText("Searching…")).toBeTruthy();
  });

  it("shows the Create-with-AI button when the search yields no matches", () => {
    const { getByTestId, props } = render({
      rows: [row({ id: "row-0", name: "Obscure Thing" })],
      activeSearchRowId: "row-0",
      searchQuery: "obscure thing",
      searchResults: [],
    });
    const btn = getByTestId("recipe-create-row-row-0-create-ai");
    expect(btn).toBeTruthy();
    fireEvent.press(btn);
    expect(props.onCreateWithAi).toHaveBeenCalledWith("row-0");
  });

  it("disables the Create-with-AI button while resolving", () => {
    const { getByText } = render({
      rows: [row({ id: "row-0", name: "Obscure Thing" })],
      activeSearchRowId: "row-0",
      searchQuery: "obscure thing",
      searchResults: [],
      resolvingRowId: "row-0",
    });
    expect(getByText("Creating…")).toBeTruthy();
  });

  it("shows a per-row AI failure message", () => {
    const { getByTestId } = render({
      rows: [row({ id: "row-0", name: "x" })],
      activeSearchRowId: "row-0",
      searchQuery: "x",
      rowMessages: { "row-0": "Daily AI limit reached." },
    });
    expect(getByTestId("recipe-create-row-row-0-message")).toBeTruthy();
  });

  it("closes the search box on Close", () => {
    const { getByTestId, props } = render({
      rows: [row({ id: "row-0" })],
      activeSearchRowId: "row-0",
      searchQuery: "x",
    });
    fireEvent.press(getByTestId("recipe-create-row-row-0-search-close"));
    expect(props.onCloseRowSearch).toHaveBeenCalledTimes(1);
  });

  it("labels the macro total as per-serving", () => {
    const { getByText } = render();
    expect(getByText("LIVE MACRO TOTAL · PER SERVING")).toBeTruthy();
  });

  it("shows the live macro total pills", () => {
    const { getByText } = render({
      macroTotal: { kcal: 640, proteinG: 55, carbsG: 70, fatG: 14 },
    });
    expect(getByText("640 KCAL")).toBeTruthy();
    expect(getByText("P 55G")).toBeTruthy();
    expect(getByText("C 70G")).toBeTruthy();
    expect(getByText("F 14G")).toBeTruthy();
  });

  it("shows the no-macros hint when no row is linked", () => {
    const { getByTestId } = render({
      rows: [row({ id: "row-0", foodId: null })],
    });
    expect(getByTestId("recipe-create-macro-hint")).toBeTruthy();
  });

  it("shows the no-macros hint even when a row is linked but the total is still 0 (unset quantity)", () => {
    // Recipe-import macros fix: the hint tracks what the pills actually show,
    // not merely "is a food linked" — a linked row with a 0/unset quantity
    // still renders 0 macros.
    const { getByTestId } = render({
      rows: [row({ id: "row-0", foodId: "f1", foodName: "Chicken" })],
      macroTotal: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
    });
    expect(getByTestId("recipe-create-macro-hint")).toBeTruthy();
  });

  it("hides the no-macros hint once the macro total is non-zero", () => {
    const { queryByTestId } = render({
      rows: [row({ id: "row-0", foodId: "f1", foodName: "Chicken" })],
      macroTotal: { kcal: 330, proteinG: 62, carbsG: 0, fatG: 7 },
    });
    expect(queryByTestId("recipe-create-macro-hint")).toBeNull();
  });

  it("shows the 'Estimate whole recipe with AI' button and fires onEstimateWholeRecipe", () => {
    const { getByTestId, props } = render();
    const btn = getByTestId("recipe-create-estimate-recipe");
    fireEvent.press(btn);
    expect(props.onEstimateWholeRecipe).toHaveBeenCalledTimes(1);
  });

  it("shows Estimating… and disables the button while isEstimatingRecipe", () => {
    const { getByText, props } = render({ isEstimatingRecipe: true });
    expect(getByText("Estimating…")).toBeTruthy();
    fireEvent.press(getByText("Estimating…"));
    expect(props.onEstimateWholeRecipe).not.toHaveBeenCalled();
  });

  it("shows the whole-recipe-estimate caption when macrosProvided is true", () => {
    const { getByTestId, queryByTestId } = render({ macrosProvided: true });
    expect(getByTestId("recipe-create-macro-provided-caption")).toBeTruthy();
    const { queryByTestId: queryByTestIdFalse } = render({
      macrosProvided: false,
    });
    expect(
      queryByTestIdFalse("recipe-create-macro-provided-caption"),
    ).toBeNull();
    expect(queryByTestId("recipe-create-macro-provided-caption")).toBeTruthy();
  });

  it("shows a whole-recipe AI failure message", () => {
    const { getByTestId } = render({
      estimateRecipeMessage: "Daily AI limit reached — it resets tomorrow.",
    });
    expect(getByTestId("recipe-create-estimate-recipe-message")).toBeTruthy();
  });
});

it("identifies AI extraction and asks for source review", () => {
  const screen = render({ extractionMethod: "ai" });
  expect(screen.getByText(/AI-extracted from the page/)).toBeTruthy();
});
it("identifies plain-page extraction without calling it AI", () => {
  const screen = render({ extractionMethod: "page" });
  expect(screen.getByText(/Extracted from the page text/)).toBeTruthy();
  expect(screen.queryByText(/AI-extracted/)).toBeNull();
});
it("does not show a fallback note for ordinary structured imports", () => {
  expect(
    render({ extractionMethod: "structured" }).queryByTestId(
      "recipe-extraction-note",
    ),
  ).toBeNull();
});
