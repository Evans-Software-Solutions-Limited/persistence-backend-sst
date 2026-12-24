import { fireEvent } from "@testing-library/react-native";
import { StyleSheet, View } from "react-native";

import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { Pill } from "../../foundation/Pill";
import { IconBell, iconDefaults } from "../../icons";
import { DrawerRow } from "../DrawerRow";

const icon = <View testID="row-icon" />;

describe("DrawerRow", () => {
  it("renders icon + title + sub", () => {
    const { getByText, getByTestId } = renderWithTheme(
      <DrawerRow icon={icon} title="Profile details" sub="Name, email" />,
    );
    expect(getByTestId("row-icon")).toBeTruthy();
    expect(getByText("Profile details")).toBeTruthy();
    expect(getByText("Name, email")).toBeTruthy();
  });

  it("renders a trailing slot (e.g. a count pill)", () => {
    const { getByText } = renderWithTheme(
      <DrawerRow
        icon={icon}
        title="Achievements"
        trailing={<Pill tone="gold">12</Pill>}
      />,
    );
    expect(getByText("12")).toBeTruthy();
  });

  it("fires onPress when tapped", () => {
    const onPress = jest.fn();
    const { getByTestId } = renderWithTheme(
      <DrawerRow icon={icon} title="Settings" onPress={onPress} testID="row" />,
    );
    fireEvent.press(getByTestId("row"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("defaults accessibilityLabel to the title on the pressable", () => {
    const { getByTestId } = renderWithTheme(
      <DrawerRow
        icon={icon}
        title="Settings"
        onPress={() => undefined}
        testID="row"
      />,
    );
    expect(getByTestId("row").props.accessibilityLabel).toBe("Settings");
  });

  it("renders skeleton blocks when loading (and is not pressable)", () => {
    const onPress = jest.fn();
    const { getByTestId, queryByText } = renderWithTheme(
      <DrawerRow
        icon={icon}
        title="Profile details"
        sub="Name, email"
        loading
        onPress={onPress}
        testID="row"
      />,
    );
    expect(getByTestId("row-skeleton-title")).toBeTruthy();
    expect(queryByText("Profile details")).toBeNull();
    // A loading row renders as a plain View, so there's no button role to press.
    expect(getByTestId("row").props.accessibilityRole).toBeUndefined();
  });

  it("renders a non-pressable row without onPress", () => {
    const { getByText } = renderWithTheme(
      <DrawerRow icon={icon} title="Static row" />,
    );
    expect(getByText("Static row")).toBeTruthy();
  });

  it("uses an explicit accessibilityLabel over the title", () => {
    const { getByTestId } = renderWithTheme(
      <DrawerRow
        icon={icon}
        title="Settings"
        accessibilityLabel="Open settings"
        onPress={() => undefined}
        testID="row"
      />,
    );
    expect(getByTestId("row").props.accessibilityLabel).toBe("Open settings");
  });

  it("renders a loading row without a testID (no skeleton sub-id)", () => {
    const { queryByTestId, getByText } = renderWithTheme(
      <DrawerRow icon={icon} title="x" sub="y" loading />,
    );
    // No testID → no `${testID}-skeleton-title` id is emitted, but it renders.
    expect(queryByTestId("row-skeleton-title")).toBeNull();
    expect(() => getByText("x")).toThrow();
  });

  it.each([
    [undefined, "#22D3EE", "rgba(34,211,238,0.10)", "#F4F4F8"],
    ["primary", "#22D3EE", "rgba(34,211,238,0.10)", "#F4F4F8"],
    ["trainer", "#A78BFA", "rgba(167,139,250,0.10)", "#F4F4F8"],
    ["error", "#F87171", "rgba(248,113,113,0.12)", "#F87171"],
  ] as const)(
    "tone %s colours the icon, its square and the title",
    (tone, accent, square, title) => {
      const { getByText, UNSAFE_getByType } = renderWithTheme(
        <DrawerRow
          icon={<IconBell {...iconDefaults({ size: 16 })} />}
          tone={tone}
          title="Notifications"
        />,
      );
      const drawn = UNSAFE_getByType(IconBell);
      // Not the placeholder, which a phone draws black.
      expect(drawn.props.color).toBe(accent);
      expect(StyleSheet.flatten(drawn.parent!.props.style)).toMatchObject({
        backgroundColor: square,
      });
      expect(
        StyleSheet.flatten(getByText("Notifications").props.style).color,
      ).toBe(title);
    },
  );

  it("keeps one word whole, and gives more words two lines", () => {
    const { getByText } = renderWithTheme(
      <>
        <DrawerRow icon={icon} title="Datenschutz" sub="A long line" />
        <DrawerRow icon={icon} title="Manage subscription" />
      </>,
    );
    expect(getByText("Datenschutz").props).toMatchObject({
      numberOfLines: 1,
      adjustsFontSizeToFit: true,
    });
    expect(getByText("Manage subscription").props).toMatchObject({
      numberOfLines: 2,
      adjustsFontSizeToFit: true,
    });
    // The line underneath wraps rather than being cut off.
    expect(getByText("A long line").props.numberOfLines).toBeUndefined();
    // It stops growing before its longest word is wider than the row.
    expect(getByText("A long line").props.maxFontSizeMultiplier).toBe(3);
  });
});
