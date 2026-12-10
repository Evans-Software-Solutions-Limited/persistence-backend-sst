import { fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { ExerciseFilterBar } from "../ExerciseFilterBar";

function makeProps(
  overrides: Partial<Parameters<typeof ExerciseFilterBar>[0]> = {},
) {
  return {
    selectedQuickFilters: ["all"] as Parameters<
      typeof ExerciseFilterBar
    >[0]["selectedQuickFilters"],
    hasAdvancedFilters: false,
    onToggleQuickFilter: jest.fn(),
    onOpenFilterModal: jest.fn(),
    testID: "filter-bar",
    ...overrides,
  };
}

describe("ExerciseFilterBar", () => {
  it("renders the leading filter-modal trigger as a chip, like the quick filters", () => {
    const { getByTestId, getByLabelText } = renderWithTheme(
      <ExerciseFilterBar {...makeProps()} />,
    );
    const trigger = getByTestId("filter-modal-trigger");
    const chip = getByTestId("quick-filter-all");
    expect(getByLabelText("Open advanced filters")).toBe(trigger);
    // Same pill as its neighbours: a button with a selected state, 32pt tall.
    expect(trigger.props.accessibilityRole).toBe(chip.props.accessibilityRole);
    expect(trigger.props.accessibilityState).toHaveProperty("selected");
  });

  it("only takes the rail's own height (no flex growth above the list)", () => {
    const { getByTestId } = renderWithTheme(
      <ExerciseFilterBar {...makeProps()} />,
    );
    const style = [getByTestId("filter-bar").props.style].flat(5);
    expect(style).toEqual(
      expect.arrayContaining([expect.objectContaining({ flexGrow: 0 })]),
    );
  });

  it("tints the trigger active only when advanced filters are set", () => {
    const { getByTestId, rerender } = renderWithTheme(
      <ExerciseFilterBar {...makeProps({ hasAdvancedFilters: false })} />,
    );
    expect(
      getByTestId("filter-modal-trigger").props.accessibilityState?.selected,
    ).toBe(false);

    rerender(
      <ExerciseFilterBar {...makeProps({ hasAdvancedFilters: true })} />,
    );
    expect(
      getByTestId("filter-modal-trigger").props.accessibilityState?.selected,
    ).toBe(true);
  });

  it("fires onOpenFilterModal when the trigger is pressed", () => {
    const onOpenFilterModal = jest.fn();
    const { getByTestId } = renderWithTheme(
      <ExerciseFilterBar {...makeProps({ onOpenFilterModal })} />,
    );
    fireEvent.press(getByTestId("filter-modal-trigger"));
    expect(onOpenFilterModal).toHaveBeenCalledTimes(1);
  });

  it("renders every curated quick-filter pill exactly once", () => {
    const { getByTestId } = renderWithTheme(
      <ExerciseFilterBar {...makeProps()} />,
    );
    for (const id of [
      "all",
      "mine",
      "system",
      "beginner",
      "intermediate",
      "advanced",
      "expert",
    ]) {
      expect(getByTestId(`quick-filter-${id}`)).toBeTruthy();
    }
  });

  it("marks selected quick-filter pills via accessibilityState.selected", () => {
    const { getByTestId } = renderWithTheme(
      <ExerciseFilterBar
        {...makeProps({
          selectedQuickFilters: ["beginner", "intermediate"],
        })}
      />,
    );
    expect(
      getByTestId("quick-filter-beginner").props.accessibilityState?.selected,
    ).toBe(true);
    expect(
      getByTestId("quick-filter-intermediate").props.accessibilityState
        ?.selected,
    ).toBe(true);
    expect(
      getByTestId("quick-filter-advanced").props.accessibilityState?.selected,
    ).toBe(false);
    expect(
      getByTestId("quick-filter-all").props.accessibilityState?.selected,
    ).toBe(false);
  });

  it("fires onToggleQuickFilter with the pill id on press", () => {
    const onToggleQuickFilter = jest.fn();
    const { getByTestId } = renderWithTheme(
      <ExerciseFilterBar {...makeProps({ onToggleQuickFilter })} />,
    );
    fireEvent.press(getByTestId("quick-filter-beginner"));
    expect(onToggleQuickFilter).toHaveBeenCalledWith("beginner");
    fireEvent.press(getByTestId("quick-filter-all"));
    expect(onToggleQuickFilter).toHaveBeenCalledWith("all");
  });
});
