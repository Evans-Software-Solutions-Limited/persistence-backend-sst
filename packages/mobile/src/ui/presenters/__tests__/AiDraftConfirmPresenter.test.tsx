import { fireEvent } from "@testing-library/react-native";
import { StyleSheet, type TextStyle } from "react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import {
  AiDraftConfirmPresenter,
  confidenceWords,
  type AiDraftConfirmProps,
  type AiDraftItem,
} from "../AiDraftConfirmPresenter";

const item = (over: Partial<AiDraftItem> = {}): AiDraftItem => ({
  name: "Chicken breast, grilled",
  quantity: 1,
  unit: "piece",
  estimatedGrams: 150,
  kcal: 248,
  proteinG: 46,
  carbsG: 0,
  fatG: 5,
  confidence: 0.92,
  on: true,
  ...over,
});

const THREE = [
  item(),
  item({
    name: "White rice, boiled",
    estimatedGrams: 180,
    kcal: 216,
    confidence: 0.88,
  }),
  item({ name: "Broccoli", estimatedGrams: 80, kcal: 34, confidence: 0.61 }),
];

function render(over: Partial<AiDraftConfirmProps> = {}) {
  const props: AiDraftConfirmProps = {
    items: THREE,
    onEditGrams: jest.fn(),
    totalKcal: 498,
    slot: "dinner",
    onSlotChange: jest.fn(),
    onConfirm: jest.fn(),
    ...over,
  };
  return {
    ...renderWithTheme(<AiDraftConfirmPresenter {...props} />),
    props,
  };
}

const textStyle = (n: { props: { style?: unknown } }) =>
  (StyleSheet.flatten(n.props.style) ?? {}) as TextStyle;

describe("confidenceWords", () => {
  it("reads Likely at 0.7 or more, Check this below", () => {
    expect(confidenceWords(0.92)).toBe("Likely · 92%");
    expect(confidenceWords(0.7)).toBe("Likely · 70%");
    expect(confidenceWords(0.61)).toBe("Check this · 61%");
  });
});

describe("AiDraftConfirmPresenter (N2b, PER-175)", () => {
  it("draws simple rows: name, confidence in words, portion chip, kcal", () => {
    const v = render();
    expect(v.getByText("Chicken breast, grilled")).toBeTruthy();
    expect(v.getByText("Likely · 92%")).toBeTruthy();
    expect(v.getByText("Likely · 88%")).toBeTruthy();
    expect(v.getByText("Check this · 61%")).toBeTruthy();
    expect(v.getByTestId("ai-draft-confirm-item-0-grams").props.value).toBe(
      "150",
    );
    expect(v.getByTestId("ai-draft-confirm-item-0-kcal").props.children).toBe(
      "248",
    );
    // No summary card, checkboxes or "% sure" pills any more.
    expect(v.queryByTestId("ai-draft-confirm-summary-card")).toBeNull();
    expect(v.queryByRole("checkbox")).toBeNull();
    expect(v.queryByText(/sure/i)).toBeNull();
  });

  it("likely is green, check this is amber; kcal is mono", () => {
    const v = render();
    expect(textStyle(v.getByText("Likely · 92%")).color).toBe("#34D399");
    expect(textStyle(v.getByText("Check this · 61%")).color).toBe("#FBBF24");
    const kcal = textStyle(v.getByTestId("ai-draft-confirm-item-0-kcal"));
    expect(String(kcal.fontFamily)).toMatch(/mono/i);
  });

  it("the portion chip shows the item's unit, grams by default", () => {
    const v = render({
      items: [item(), item({ name: "Bread", portionUnit: "slice" })],
    });
    expect(v.getByText("g")).toBeTruthy();
    expect(v.getByText("slice")).toBeTruthy();
    expect(v.getByLabelText("Portion of Bread, slice")).toBeTruthy();
  });

  it("names the source: AI estimate, with the caller's note", () => {
    const v = render({ note: "Portions are estimated from the photo." });
    expect(v.getByText("AI estimate")).toBeTruthy();
    expect(v.getByText(/Portions are estimated from the photo\./)).toBeTruthy();
  });

  it("a food added from search says so instead of a confidence", () => {
    const v = render({ items: [item({ foodId: "f-1", confidence: 1 })] });
    expect(v.getByText("Added from search")).toBeTruthy();
    expect(v.queryByText(/Likely/)).toBeNull();
  });

  it("the cyan button reads Log N · total kcal", () => {
    const v = render();
    expect(v.getByText("Log 3 · 498 kcal")).toBeTruthy();
    fireEvent.press(v.getByTestId("ai-draft-confirm-add"));
    expect(v.props.onConfirm).toHaveBeenCalled();
  });

  it("counts only the foods that will be logged", () => {
    const v = render({
      items: [item(), item({ name: "Rice", estimatedGrams: 0, on: false })],
      totalKcal: 248,
    });
    expect(v.getByText("Log 1 · 248 kcal")).toBeTruthy();
  });

  it("disables Log when nothing will be logged", () => {
    const v = render({ items: [item({ on: false })], totalKcal: 0 });
    expect(
      v.getByTestId("ai-draft-confirm-add").props.accessibilityState.disabled,
    ).toBe(true);
  });

  it("shows Logging… while confirming and Logged ✓ after", () => {
    const confirming = render({ confirming: true });
    expect(confirming.getByText("Logging…")).toBeTruthy();
    confirming.unmount();
    const added = render({ added: true });
    expect(added.getByText("Logged ✓")).toBeTruthy();
    expect(
      added.getByTestId("ai-draft-confirm-add").props.accessibilityState
        .disabled,
    ).toBe(true);
  });

  it("Add missing appears only when the caller handles it", () => {
    expect(render().queryByText("Add missing")).toBeNull();
    const onAddMissing = jest.fn();
    const v = render({ onAddMissing });
    fireEvent.press(v.getByTestId("ai-draft-confirm-add-missing"));
    expect(onAddMissing).toHaveBeenCalled();
    expect(v.getByText("Log 3 · 498 kcal")).toBeTruthy();
  });

  it("typing a portion calls onEditGrams with the parsed number", () => {
    const v = render();
    fireEvent.changeText(v.getByTestId("ai-draft-confirm-item-1-grams"), "200");
    expect(v.props.onEditGrams).toHaveBeenCalledWith(1, 200);
  });

  it("letters strip to 0; a malformed number falls back to 0", () => {
    const v = render();
    fireEvent.changeText(v.getByTestId("ai-draft-confirm-item-0-grams"), "abc");
    expect(v.props.onEditGrams).toHaveBeenLastCalledWith(0, 0);
    fireEvent.changeText(
      v.getByTestId("ai-draft-confirm-item-0-grams"),
      "1.2.3",
    );
    expect(v.props.onEditGrams).toHaveBeenLastCalledWith(0, 0);
  });

  it("the Meal field opens the four meals and picks one", () => {
    const v = render();
    expect(
      v.getByTestId("ai-draft-confirm-meal-picker-value").props.children,
    ).toBe("Dinner");
    expect(v.queryByTestId("ai-draft-confirm-meal-picker-options")).toBeNull();
    fireEvent.press(v.getByTestId("ai-draft-confirm-meal-picker"));
    expect(
      v.getByTestId("ai-draft-confirm-meal-picker-option-dinner").props
        .accessibilityState.checked,
    ).toBe(true);
    fireEvent.press(v.getByTestId("ai-draft-confirm-meal-picker-option-lunch"));
    expect(v.props.onSlotChange).toHaveBeenCalledWith("lunch");
    expect(v.queryByTestId("ai-draft-confirm-meal-picker-options")).toBeNull();
  });

  it("supports a custom testID prefix", () => {
    const v = render({ testID: "custom-confirm" });
    expect(v.getByTestId("custom-confirm")).toBeTruthy();
    expect(v.getByTestId("custom-confirm-item-0")).toBeTruthy();
  });
});
