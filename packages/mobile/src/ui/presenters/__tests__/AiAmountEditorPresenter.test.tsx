import { fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import {
  AiAmountEditorPresenter,
  type AiAmountEditorProps,
} from "../AiAmountEditorPresenter";

function render(over: Partial<AiAmountEditorProps> = {}) {
  const props: AiAmountEditorProps = {
    name: "Grilled steak (medium-rare, sliced)",
    text: "120",
    onChangeText: jest.fn(),
    units: [
      { key: "base", label: "g" },
      { key: "serving", label: "slice" },
    ],
    unitKey: "base",
    onSelectUnit: jest.fn(),
    choices: [
      { label: "½×", value: 0.5, on: false },
      { label: "1×", value: 1, on: true },
      { label: "1½×", value: 1.5, on: false },
      { label: "2×", value: 2, on: false },
    ],
    onPickChoice: jest.fn(),
    macros: { kcal: 300, proteinG: 30, carbsG: 0, fatG: 20 },
    canDone: true,
    onDone: jest.fn(),
    onCancel: jest.fn(),
    ...over,
  };
  return { ...renderWithTheme(<AiAmountEditorPresenter {...props} />), props };
}

describe("AiAmountEditorPresenter (Brad, 15 Dec)", () => {
  it("a number field that opens the keyboard with the number selected", () => {
    const v = render();
    const input = v.getByTestId("ai-amount-input");
    expect(input.props.value).toBe("120");
    expect(input.props.autoFocus).toBe(true);
    expect(input.props.selectTextOnFocus).toBe(true);
    expect(input.props.keyboardType).toBe("decimal-pad");
    expect(input.props.accessibilityLabel).toBe(
      "Amount of Grilled steak (medium-rare, sliced), in g",
    );
    expect(v.getByTestId("ai-amount-name").props.children).toBe(
      "Grilled steak (medium-rare, sliced)",
    );
  });

  it("cleans what's typed: letters and a second mark go, a comma stays", () => {
    const v = render();
    const input = v.getByTestId("ai-amount-input");
    fireEvent.changeText(input, "1,5");
    expect(v.props.onChangeText).toHaveBeenLastCalledWith("1,5");
    fireEvent.changeText(input, "12g");
    expect(v.props.onChangeText).toHaveBeenLastCalledWith("12");
    fireEvent.changeText(input, "1.2.");
    expect(v.props.onChangeText).toHaveBeenCalledTimes(2);
  });

  it("unit choices when there is more than one; a lone unit is a label", () => {
    const v = render();
    expect(
      v.getByTestId("ai-amount-unit-base").props.accessibilityState,
    ).toMatchObject({ selected: true });
    fireEvent.press(v.getByTestId("ai-amount-unit-serving"));
    expect(v.props.onSelectUnit).toHaveBeenCalledWith("serving");
    expect(v.queryByTestId("ai-amount-unit")).toBeNull();

    const one = render({ units: [{ key: "base", label: "g" }] });
    expect(one.queryByTestId("ai-amount-units")).toBeNull();
    expect(one.getByTestId("ai-amount-unit").props.children).toBe("g");
  });

  it("quick choices of the estimate", () => {
    const v = render();
    expect(
      v.getByTestId("ai-amount-choice-1").props.accessibilityState,
    ).toMatchObject({ selected: true });
    fireEvent.press(v.getByTestId("ai-amount-choice-1.5"));
    expect(v.props.onPickChoice).toHaveBeenCalledWith(1.5);
  });

  it("shows kcal and macros for the amount", () => {
    const v = render();
    expect(v.getByTestId("ai-amount-kcal").props.children).toBe("300");
    expect(v.getByTestId("ai-amount-ring")).toBeTruthy();
  });

  it("Done and back; the keyboard's done key only closes the keyboard", () => {
    const v = render();
    fireEvent(v.getByTestId("ai-amount-input"), "submitEditing");
    expect(v.props.onDone).not.toHaveBeenCalled();
    fireEvent.press(v.getByTestId("ai-amount-done"));
    expect(v.props.onDone).toHaveBeenCalledTimes(1);
    fireEvent.press(v.getByTestId("ai-amount-back"));
    expect(v.props.onCancel).toHaveBeenCalled();
  });

  it("Done is off while the amount isn't a number", () => {
    const v = render({ canDone: false, text: "" });
    fireEvent.press(v.getByTestId("ai-amount-done"));
    expect(v.props.onDone).not.toHaveBeenCalled();
  });
});
