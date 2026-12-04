import { fireEvent } from "@testing-library/react-native";
import { StyleSheet, type TextStyle, type ViewStyle } from "react-native";
import { Text } from "@tamagui/core";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { Chip, HeaderIcon, NoteLine, Title } from "../kit";

const textStyle = (n: { props: { style?: unknown } }) =>
  (StyleSheet.flatten(n.props.style as TextStyle) ?? {}) as TextStyle;
const viewStyle = (n: { props: { style?: unknown } }) =>
  (StyleSheet.flatten(n.props.style as ViewStyle) ?? {}) as ViewStyle;

describe("coach notifications kit", () => {
  it("Title: the canvas .h1 at lg (34/40), 30/36 otherwise", () => {
    const v = renderWithTheme(
      <>
        <Title size="lg">Notifications</Title>
        <Title>Calendar</Title>
      </>,
    );
    expect(textStyle(v.getByText("Notifications")).fontSize).toBe(34);
    expect(textStyle(v.getByText("Notifications")).lineHeight).toBe(40);
    expect(textStyle(v.getByText("Calendar")).fontSize).toBe(30);
  });

  it("HeaderIcon: 44pt round button, trainer tone, capped badge", () => {
    const onPress = jest.fn();
    const v = renderWithTheme(
      <>
        <HeaderIcon label="Search" onPress={onPress} testID="a">
          <Text>s</Text>
        </HeaderIcon>
        <HeaderIcon
          label="Invite"
          tone="trainer"
          badge={120}
          onPress={onPress}
          testID="b"
        >
          <Text>i</Text>
        </HeaderIcon>
      </>,
    );
    const circle = viewStyle(v.getByTestId("a-circle"));
    expect(circle.width).toBe(44);
    expect(circle.height).toBe(44);
    expect(circle.backgroundColor).toBe("rgba(255,255,255,0.06)");
    expect(v.queryByTestId("a-badge")).toBeNull();
    expect(viewStyle(v.getByTestId("b-circle")).backgroundColor).toBe(
      "rgba(167,139,250,0.14)",
    );
    expect(v.getByText("99+")).toBeTruthy();
    fireEvent.press(v.getByTestId("a"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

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
