import { act, fireEvent } from "@testing-library/react-native";
import { setCurrentLanguage } from "@persistence/i18n";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { PlansShoppingListPresenter } from "../PlansShoppingListPresenter";
import { ShoppingListEntryPresenter } from "../ShoppingListEntryPresenter";
import { PlanMealsSheetPresenter } from "../plans/PlanMealsSheetPresenter";
import { PlanAddFoodPresenter } from "../plans/PlanAddFoodPresenter";
import { PlanTargetSummaryPresenter } from "../plans/PlanTargetSummaryPresenter";
import { PlanSavedPresenter } from "../plans/PlanSavedPresenter";

const noop = () => {};

describe("plan screens in German", () => {
  afterEach(() => act(() => setCurrentLanguage("en")));

  it("changes an open shopping list, aisles and count included", () => {
    const view = renderWithTheme(
      <PlansShoppingListPresenter
        view="list"
        chips={[]}
        done={0}
        total={1}
        aisles={[
          {
            aisle: "Dairy & eggs",
            items: [{ id: "i1", name: "Milk", quantity: "1 l", ticked: false }],
          },
        ]}
        refreshing={false}
        onRefresh={noop}
        onToggle={noop}
        onBack={noop}
        onAdd={noop}
        onRetry={noop}
        onClear={noop}
      />,
    );
    expect(view.getByText("of 1 items")).toBeTruthy();
    act(() => setCurrentLanguage("de"));
    expect(view.getByText("von 1 Artikel")).toBeTruthy();
    expect(view.getByText("Milch & Eier")).toBeTruthy();
    expect(view.getByText("Liste leeren")).toBeTruthy();
    expect(view.getByTestId("plans-shopping-aisle-Dairy & eggs")).toBeTruthy();
  });

  it.each([
    [{ plans: 1, items: 1, done: 1 }, "1 Plan · 1 Artikel abgehakt"],
    [{ plans: 2, items: 9, done: 3 }, "2 Pläne · 3 von 9 Artikeln abgehakt"],
  ])("sums up the shopping list %j", (entry, sub) => {
    const view = renderWithTheme(
      <ShoppingListEntryPresenter entry={entry} onPress={noop} />,
    );
    act(() => setCurrentLanguage("de"));
    expect(view.getByTestId("shopping-entry-sub").props.children).toBe(sub);
  });

  it("shows default meal names in German without renaming them", async () => {
    const onRename = jest.fn();
    const view = renderWithTheme(
      <PlanMealsSheetPresenter
        visible
        onClose={noop}
        meals={[{ id: "a", name: "Lunch", sub: "Standard", ticked: true }]}
        editable
        full={false}
        onToggle={noop}
        onRename={onRename}
        onReorder={noop}
        onAdd={noop}
      />,
    );
    expect(view.getByText("Lunch")).toBeTruthy();
    act(() => setCurrentLanguage("de"));
    expect(view.getByText("Mittagessen")).toBeTruthy();
    fireEvent.press(view.getByTestId("plan-meal-rename-a"));
    await act(async () => {
      fireEvent(view.getByTestId("plan-meal-rename-input-a"), "submitEditing");
    });
    expect(onRename).not.toHaveBeenCalled();

    // Opened in German, then switched: still not a rename.
    fireEvent.press(view.getByTestId("plan-meal-rename-a"));
    act(() => setCurrentLanguage("en"));
    await act(async () => {
      fireEvent(view.getByTestId("plan-meal-rename-input-a"), "submitEditing");
    });
    expect(onRename).not.toHaveBeenCalled();
  });

  it("keeps a tab's value when its German label is pressed", () => {
    setCurrentLanguage("de");
    const onTab = jest.fn();
    const view = renderWithTheme(
      <PlanAddFoodPresenter
        onBack={noop}
        mealName="Breakfast"
        planName="Training"
        onOpenMealPicker={noop}
        mealPickerVisible={false}
        meals={[]}
        onSelectMeal={noop}
        onCloseMealPicker={noop}
        query=""
        onQuery={noop}
        tab="all"
        onTab={onTab}
        onQuickLog={noop}
        sectionTitle="Verlauf"
        rows={[]}
        emptyText=""
        onToggle={noop}
        onRow={noop}
        ctaLabel="x"
        canAdd={false}
        onAdd={noop}
      />,
    );
    fireEvent.press(view.getByText("Lebensmittel"));
    expect(onTab).toHaveBeenCalledWith("foods");
    expect(view.getByText("Frühstück")).toBeTruthy();
  });

  it("writes German numbers and short macro columns", () => {
    setCurrentLanguage("de");
    const view = renderWithTheme(
      <>
        <PlanTargetSummaryPresenter
          comparison={{
            state: "to_plan",
            targetKcal: 2371,
            plannedKcal: 1200,
            toPlanKcal: 1171,
          }}
          planned={{ proteinG: 100, carbsG: 120, fatG: 40 }}
          macros={[
            {
              key: "carbs",
              label: "Carbs",
              letter: "C",
              plannedG: 120,
              targetG: 240,
            },
          ]}
        />
        <PlanSavedPresenter
          name="Training"
          mealCount={3}
          kcal={2100}
          proteinG={160}
          onClose={noop}
          onViewInPlan={noop}
          onShoppingList={noop}
          addingToList={false}
        />
      </>,
    );
    expect(view.getByText("2.371")).toBeTruthy();
    expect(view.getByText("KH")).toBeTruthy();
    expect(view.getByText("2.100")).toBeTruthy();
    expect(view.getByText("160 g")).toBeTruthy();
    expect(view.getByTestId("plan-summary-ring").props.accessibilityLabel).toBe(
      "1.200 von 2.371 kcal geplant",
    );
  });
});
