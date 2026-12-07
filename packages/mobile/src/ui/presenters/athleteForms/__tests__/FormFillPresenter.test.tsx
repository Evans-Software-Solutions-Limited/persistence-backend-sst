import { StyleSheet } from "react-native";
import { fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import {
  FormFillPresenter,
  type FormFillPresenterProps,
} from "../FormFillPresenter";

const noop = () => {};

function props(over: Partial<FormFillPresenterProps> = {}) {
  return {
    state: "form",
    formTitle: "Weekly check-in",
    step: 6,
    total: 12,
    question: {
      id: "sleep",
      type: "number",
      prompt: "Hours of sleep, on average",
      required: true,
    },
    value: "7",
    error: null,
    saved: true,
    isLast: false,
    nextDisabled: false,
    busy: false,
    banner: null,
    filled: [
      { index: 1, prompt: "Sessions done", detail: "4 sessions · from Train" },
      { index: 2, prompt: "Weight", detail: "82.4 kg · from Body" },
    ],
    prefillNote: null,
    onOpenFilled: noop,
    onChange: noop,
    onAddPhoto: noop,
    onBack: noop,
    onNext: noop,
    onClose: noop,
    ...over,
  } as FormFillPresenterProps;
}

const style = (node: { props: { style?: unknown } }) =>
  StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;

describe("FormFillPresenter · Filled for you (C4f, PER-181)", () => {
  it("is an eyebrow and hairline rows, with no tinted card", () => {
    const { getByTestId, getByText } = renderWithTheme(
      <FormFillPresenter {...props()} />,
    );
    const block = style(getByTestId("form-fill-filled"));
    expect(block.backgroundColor).toBeUndefined();
    expect(block.borderRadius).toBeUndefined();
    expect(block.padding).toBeUndefined();
    expect(block.marginTop).toBe(16);

    expect(style(getByText("Filled for you"))).toMatchObject({
      textTransform: "uppercase",
      fontSize: 11,
      letterSpacing: 2.6,
      marginBottom: 8,
    });

    for (const i of [1, 2]) {
      const row = style(getByTestId(`form-fill-filled-row-${i}`));
      expect(row).toMatchObject({
        flexDirection: "row",
        justifyContent: "space-between",
        paddingTop: 8,
        paddingBottom: 8,
        borderBottomWidth: 1,
      });
      expect(row.borderBottomColor).toBeDefined();
    }
  });

  it("shows the prompt in grey on the left and the value in mono 600 cyan on the right", () => {
    const { getByTestId, getByText } = renderWithTheme(
      <FormFillPresenter {...props()} />,
    );
    // Prompt: Geist 400, 13px, text3 grey.
    const label = style(getByText("Sessions done"));
    expect(label).toMatchObject({ fontSize: 13, color: "#8A8A98" });
    expect(String(label.fontFamily)).not.toMatch(/mono/i);

    // Value: Geist Mono 600 (the weight is baked into the face), cyan.
    const value = getByTestId("form-fill-filled-value-1");
    expect(value.props.children).toBe("4 sessions · from Train");
    expect(style(value)).toMatchObject({
      fontFamily: "GeistMono_600SemiBold",
      fontSize: 13,
      textAlign: "right",
      color: "#67E8F9",
    });
    expect(getByText("82.4 kg · from Body")).toBeTruthy();
  });

  it("tapping a row opens that question to change it", () => {
    const onOpenFilled = jest.fn();
    const { getByTestId } = renderWithTheme(
      <FormFillPresenter {...props({ onOpenFilled })} />,
    );
    const row = getByTestId("form-fill-filled-2");
    expect(row.props.accessibilityLabel).toBe(
      "Weight, 82.4 kg · from Body. Change it",
    );
    fireEvent.press(row);
    expect(onOpenFilled).toHaveBeenCalledWith(2);
  });

  it("is left out when nothing was filled in", () => {
    const { queryByTestId, queryByText } = renderWithTheme(
      <FormFillPresenter {...props({ filled: [] })} />,
    );
    expect(queryByTestId("form-fill-filled")).toBeNull();
    expect(queryByText("Filled for you")).toBeNull();
  });
});
