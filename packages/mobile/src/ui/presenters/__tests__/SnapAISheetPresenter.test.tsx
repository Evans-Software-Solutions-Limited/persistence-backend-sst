import { StyleSheet, Text, type TextStyle } from "react-native";
import { fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import type { Food } from "@/domain/models/nutrition";
import {
  SnapAISheetPresenter,
  type SnapAISheetProps,
  type SnapDraftItem,
} from "../SnapAISheetPresenter";

const item = (over: Partial<SnapDraftItem> = {}): SnapDraftItem => ({
  name: "Grilled chicken breast",
  quantity: 1,
  unit: "piece",
  estimatedGrams: 180,
  kcal: 300,
  proteinG: 56,
  carbsG: 0,
  fatG: 7,
  confidence: 0.94,
  on: true,
  ...over,
});

function render(over: Partial<SnapAISheetProps> = {}) {
  const props: SnapAISheetProps = {
    visible: true,
    onClose: jest.fn(),
    stage: "permission",
    offline: false,
    onRequestPermission: jest.fn(),
    onPickFromLibrary: jest.fn(),
    items: [item()],
    onEditGrams: jest.fn(),
    totalKcal: 300,
    slot: "breakfast",
    onSlotChange: jest.fn(),
    onConfirm: jest.fn(),
    errorMessage: null,
    onRetry: jest.fn(),
    onChooseAnother: jest.fn(),
    onAddMissing: jest.fn(),
    query: "",
    onQueryChange: jest.fn(),
    results: [],
    isSearching: false,
    onPickFood: jest.fn(),
    onCloseSearch: jest.fn(),
    ...over,
  };
  return { ...renderWithTheme(<SnapAISheetPresenter {...props} />), props };
}

describe("SnapAISheetPresenter — permission stage (camera refused)", () => {
  it("shows the offline notice instead of the camera buttons when offline", () => {
    const { getByTestId, queryByTestId } = render({ offline: true });
    expect(getByTestId("snap-offline")).toBeTruthy();
    expect(queryByTestId("snap-permission")).toBeNull();
    expect(queryByTestId("snap-grant")).toBeNull();
  });

  it("prompts for camera access", () => {
    const { getByTestId, props } = render();
    expect(getByTestId("snap-permission")).toBeTruthy();
    fireEvent.press(getByTestId("snap-grant"));
    expect(props.onRequestPermission).toHaveBeenCalled();
  });

  it("offers a library pick without camera access", () => {
    const { getByTestId, props } = render();
    fireEvent.press(getByTestId("snap-pick-library-no-permission"));
    expect(props.onPickFromLibrary).toHaveBeenCalled();
  });
});

describe("SnapAISheetPresenter — no capture stage (PER-165)", () => {
  it.each(["permission", "recognizing", "confirm", "error"] as const)(
    "never renders the camera frame, shutter, library button or hint (%s)",
    (stage) => {
      const { queryByTestId, queryByText } = render({ stage });
      expect(queryByTestId("snap-camera")).toBeNull();
      expect(queryByTestId("snap-shutter")).toBeNull();
      expect(queryByTestId("snap-pick-library")).toBeNull();
      expect(queryByTestId("snap-hint")).toBeNull();
      expect(
        queryByText("Frame your plate. AI works best with good lighting."),
      ).toBeNull();
    },
  );
});

describe("SnapAISheetPresenter — recognizing stage", () => {
  it("shows the pulsing recognizing overlay", () => {
    const { getByTestId } = render({ stage: "recognizing" });
    expect(getByTestId("snap-recognizing")).toBeTruthy();
  });
});

describe("SnapAISheetPresenter — confirm / added stages", () => {
  it("renders the shared confirm UI with the draft items", () => {
    const { getByTestId } = render({ stage: "confirm" });
    expect(getByTestId("snap-confirm")).toBeTruthy();
    expect(getByTestId("snap-confirm-item-0")).toBeTruthy();
  });

  it("heads the review with the gold Premium+ eyebrow and the count found", () => {
    const { getByTestId, getByText } = render({
      stage: "confirm",
      items: [item(), item({ name: "Rice" }), item({ name: "Broccoli" })],
    });
    const eyebrow = getByTestId("snap-premium-eyebrow");
    expect(eyebrow.props.children).toBe("Snap · AI · Premium+");
    const style = StyleSheet.flatten(eyebrow.props.style) as TextStyle;
    expect(style.textTransform).toBe("uppercase");
    expect(style.color).toBe("#F5C518");
    expect(getByText("We found 3 foods")).toBeTruthy();
    expect(getByText("AI estimate")).toBeTruthy();
  });

  it("counts only the AI's foods, not ones added from search (lead 3)", () => {
    const { getByText } = render({
      stage: "confirm",
      items: [
        item(),
        item({ name: "Rice" }),
        item({ name: "Olive oil", foodId: "food-1", confidence: 1 }),
      ],
    });
    expect(getByText("We found 2 foods")).toBeTruthy();
  });

  it("says food, not foods, for one", () => {
    const { getByText } = render({ stage: "confirm" });
    expect(getByText("We found 1 food")).toBeTruthy();
  });

  it("Add missing calls onAddMissing", () => {
    const { getByTestId, props } = render({ stage: "confirm" });
    fireEvent.press(getByTestId("snap-confirm-add-missing"));
    expect(props.onAddMissing).toHaveBeenCalled();
  });

  it("editing grams calls onEditGrams", () => {
    const { getByTestId, props } = render({ stage: "confirm" });
    fireEvent.changeText(getByTestId("snap-confirm-item-0-grams"), "200");
    expect(props.onEditGrams).toHaveBeenCalledWith(0, 200);
  });

  it("confirming calls onConfirm", () => {
    const { getByTestId, props } = render({ stage: "confirm" });
    fireEvent.press(getByTestId("snap-confirm-add"));
    expect(props.onConfirm).toHaveBeenCalled();
  });

  it("added stage disables the Add button", () => {
    const { getByTestId } = render({ stage: "added" });
    expect(
      getByTestId("snap-confirm-add").props.accessibilityState.disabled,
    ).toBe(true);
  });

  it("a low-confidence item reads Check this", () => {
    const { getByText } = render({
      stage: "confirm",
      items: [item({ confidence: 0.62, name: "Olive oil" })],
    });
    expect(getByText("Check this · 62%")).toBeTruthy();
  });
});

const FOOD: Food = {
  id: "food-1",
  name: "Olive oil",
  brand: "Filippo",
  servingSize: 100,
  servingUnit: "ml",
  servingQuantity: 15,
  kcal: 800,
  proteinG: 0,
  carbsG: 0,
  fatG: 91,
} as unknown as Food;

describe("SnapAISheetPresenter — Add missing search stage", () => {
  it("asks for 2 characters first", () => {
    const { getByTestId, getByText } = render({ stage: "search" });
    expect(getByText("Add a missing food")).toBeTruthy();
    expect(getByTestId("snap-search-hint").props.children).toBe(
      "Type at least 2 characters to search.",
    );
  });

  it("shows Searching… then No foods found", () => {
    const searching = render({
      stage: "search",
      query: "oil",
      isSearching: true,
    });
    expect(searching.getByText("Searching…")).toBeTruthy();
    searching.unmount();
    const empty = render({ stage: "search", query: "zzz" });
    expect(
      empty.getByText("No foods found. Try a different search."),
    ).toBeTruthy();
  });

  it("lists results at their own serving; a tap picks the food", () => {
    const { getByTestId, getByText, props } = render({
      stage: "search",
      query: "oil",
      results: [FOOD],
    });
    expect(getByText("Filippo · 1 serving (15 ml) · 120 kcal")).toBeTruthy();
    fireEvent.press(getByTestId("snap-search-result-food-1"));
    expect(props.onPickFood).toHaveBeenCalledWith(FOOD);
  });

  it("a result without a brand shows just the serving", () => {
    const { getByText } = render({
      stage: "search",
      query: "oil",
      results: [{ ...FOOD, brand: null } as unknown as Food],
    });
    expect(getByText("1 serving (15 ml) · 120 kcal")).toBeTruthy();
  });

  it("typing searches; back returns to the foods found", () => {
    const { getByTestId, props } = render({ stage: "search" });
    fireEvent.changeText(getByTestId("snap-search-input"), "eg");
    expect(props.onQueryChange).toHaveBeenCalledWith("eg");
    fireEvent.press(getByTestId("snap-search-back"));
    expect(props.onCloseSearch).toHaveBeenCalled();
  });
});

describe("SnapAISheetPresenter — error stage", () => {
  it("shows the default copy and retry/choose-another actions", () => {
    const { getByTestId, props } = render({
      stage: "error",
      errorMessage: null,
    });
    expect(getByTestId("snap-error")).toBeTruthy();
    fireEvent.press(getByTestId("snap-error-retry"));
    expect(props.onRetry).toHaveBeenCalled();
    fireEvent.press(getByTestId("snap-error-choose-another"));
    expect(props.onChooseAnother).toHaveBeenCalled();
  });

  it("shows a custom error message when provided", () => {
    const { getByTestId } = render({
      stage: "error",
      errorMessage: "The AI service is unavailable.",
    });
    expect(
      getByTestId("snap-error").findAllByType(Text)[0].props.children,
    ).toBe("The AI service is unavailable.");
  });
});
