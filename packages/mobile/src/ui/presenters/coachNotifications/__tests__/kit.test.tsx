import { StyleSheet, type TextStyle } from "react-native";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { Chip, NoteLine } from "../kit";

const textStyle = (n: { props: { style?: unknown } }) =>
  (StyleSheet.flatten(n.props.style as TextStyle) ?? {}) as TextStyle;

describe("coach notifications kit", () => {
  it("Chip without a count, and an error NoteLine", () => {
    const v = renderWithTheme(
      <>
        <Chip label="All" on={false} onPress={jest.fn()} testID="chip" />
        <NoteLine text="Failed" tone="error" testID="note" />
      </>,
    );
    expect(v.getByLabelText("All")).toBeTruthy();
    expect(textStyle(v.getByText("Failed")).color).toBe("#F87171");
  });
});
