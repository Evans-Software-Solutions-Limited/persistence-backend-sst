import { fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { MealEditPresenter } from "../fuel/MealEditPresenter";
import { LibraryEditGatePresenter } from "../fuel/LibraryEditGatePresenter";
import {
  RecipeDetailPresenter,
  type RecipeDetailPresenterProps,
} from "../RecipeDetailPresenter";
import {
  MealDetailPresenter,
  type MealDetailPresenterProps,
} from "../MealDetailPresenter";
import { RecipeCreatePresenter } from "../RecipeCreatePresenter";

function mealEdit(over: Record<string, unknown> = {}) {
  const props = {
    name: "Breakfast",
    onNameChange: jest.fn(),
    rows: [
      {
        key: "row-1",
        name: "Oats",
        kind: "Food",
        kcal: "380 kcal",
        servingsText: "1",
      },
    ],
    onServingsChange: jest.fn(),
    onRemove: jest.fn(),
    total: "380 kcal · 13P 60C 7F",
    query: "mil",
    onQueryChange: jest.fn(),
    results: [{ key: "food:f-milk", name: "Milk", detail: "Per 100 ml" }],
    isSearching: true,
    onAdd: jest.fn(),
    canSave: true,
    isSaving: false,
    onSave: jest.fn(),
    onBack: jest.fn(),
    ...over,
  };
  return {
    ...renderWithTheme(
      <MealEditPresenter
        {...(props as Parameters<typeof MealEditPresenter>[0])}
      />,
    ),
    props,
  };
}

describe("MealEditPresenter", () => {
  it("shows the name, each food with its servings, the total and search results", () => {
    const { getByText, getByLabelText, getByTestId } = mealEdit();
    expect(getByText("Edit meal")).toBeTruthy();
    expect(getByLabelText("Meal name").props.value).toBe("Breakfast");
    expect(getByText("Oats")).toBeTruthy();
    expect(getByText("Food · 380 kcal")).toBeTruthy();
    expect(getByLabelText("Servings of Oats").props.value).toBe("1");
    expect(getByTestId("meal-edit-total")).toBeTruthy();
    expect(getByText("Total · 380 kcal · 13P 60C 7F")).toBeTruthy();
    expect(getByText("Searching…")).toBeTruthy();
    expect(getByLabelText("Add Milk")).toBeTruthy();
  });

  it("passes edits, removals, adds, save and back to the container", () => {
    const { getByLabelText, getByTestId, props } = mealEdit();
    fireEvent.changeText(getByLabelText("Meal name"), "Lunch");
    expect(props.onNameChange).toHaveBeenCalledWith("Lunch");
    fireEvent.changeText(getByLabelText("Servings of Oats"), "2");
    expect(props.onServingsChange).toHaveBeenCalledWith("row-1", "2");
    fireEvent.press(getByLabelText("Remove Oats"));
    expect(props.onRemove).toHaveBeenCalledWith("row-1");
    fireEvent.changeText(getByLabelText("Search foods and your recipes"), "x");
    expect(props.onQueryChange).toHaveBeenCalledWith("x");
    fireEvent.press(getByLabelText("Add Milk"));
    expect(props.onAdd).toHaveBeenCalledWith("food:f-milk");
    fireEvent.press(getByTestId("meal-edit-save"));
    expect(props.onSave).toHaveBeenCalled();
    fireEvent.press(getByTestId("meal-edit-back"));
    expect(props.onBack).toHaveBeenCalled();
  });

  it("says what to do with an empty list", () => {
    const { getByTestId, getByText } = mealEdit({
      rows: [],
      isSearching: false,
      isSaving: true,
    });
    expect(getByTestId("meal-edit-empty")).toBeTruthy();
    expect(getByText("Saving…")).toBeTruthy();
  });
});

describe("LibraryEditGatePresenter", () => {
  it("shows a loader, or why the edit can't open, with Back", () => {
    const onBack = jest.fn();
    const loading = renderWithTheme(
      <LibraryEditGatePresenter
        title="Edit meal"
        state="loading"
        onBack={onBack}
      />,
    );
    expect(loading.getByText("Edit meal")).toBeTruthy();
    expect(loading.queryByTestId("library-edit-gate-unavailable")).toBeNull();
    loading.unmount();
    const off = renderWithTheme(
      <LibraryEditGatePresenter
        title="Edit recipe"
        state="unavailable"
        onBack={onBack}
      />,
    );
    expect(off.getByTestId("library-edit-gate-unavailable")).toBeTruthy();
    fireEvent.press(off.getByTestId("library-edit-gate-back"));
    expect(onBack).toHaveBeenCalled();
  });
});

describe("Edit on the detail pages", () => {
  const recipeProps: RecipeDetailPresenterProps = {
    found: true,
    isLoading: false,
    error: null,
    onRetry: jest.fn(),
    onBack: jest.fn(),
    name: "Bowl",
    photoUrl: null,
    secondaryLine: "2 servings · My recipe",
    kcal: 640,
    proteinG: 55,
    carbsG: 70,
    fatG: 14,
    ingredients: [],
    instructions: null,
    onLog: jest.fn(),
    onAddToPlan: jest.fn(),
  };
  const mealProps: MealDetailPresenterProps = {
    found: true,
    isLoading: false,
    error: null,
    onRetry: jest.fn(),
    onBack: jest.fn(),
    name: "Breakfast",
    photoUrl: null,
    foodCount: 2,
    kcal: 480,
    proteinG: 30,
    carbsG: 50,
    fatG: 12,
    ingredients: [],
    onLog: jest.fn(),
    onAddToPlan: jest.fn(),
  };

  it("the recipe page shows Edit recipe only when it can edit", () => {
    const onEdit = jest.fn();
    const off = renderWithTheme(<RecipeDetailPresenter {...recipeProps} />);
    expect(off.queryByLabelText("Edit recipe")).toBeNull();
    off.unmount();
    const on = renderWithTheme(
      <RecipeDetailPresenter {...recipeProps} onEdit={onEdit} />,
    );
    fireEvent.press(on.getByLabelText("Edit recipe"));
    expect(onEdit).toHaveBeenCalled();
  });

  it("the meal page shows Edit meal only when it can edit", () => {
    const onEdit = jest.fn();
    const off = renderWithTheme(<MealDetailPresenter {...mealProps} />);
    expect(off.queryByLabelText("Edit meal")).toBeNull();
    off.unmount();
    const on = renderWithTheme(
      <MealDetailPresenter {...mealProps} onEdit={onEdit} />,
    );
    fireEvent.press(on.getByTestId("meal-detail-edit"));
    expect(onEdit).toHaveBeenCalled();
  });
});

describe("RecipeCreatePresenter in edit mode", () => {
  it("is titled Edit recipe", () => {
    const { getByText } = renderWithTheme(
      <RecipeCreatePresenter
        {...({
          mode: "edit",
          name: "Bowl",
          onNameChange: jest.fn(),
          servings: 2,
          onServingsChange: jest.fn(),
          instructions: "",
          onInstructionsChange: jest.fn(),
          rows: [],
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
          canSave: true,
          isSaving: false,
          onSave: jest.fn(),
          onBack: jest.fn(),
        } as unknown as Parameters<typeof RecipeCreatePresenter>[0])}
      />,
    );
    expect(getByText("Edit recipe")).toBeTruthy();
  });
});
