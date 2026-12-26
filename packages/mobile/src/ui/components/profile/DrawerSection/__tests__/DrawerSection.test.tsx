import { StyleSheet, Text } from "react-native";

import { renderWithTheme } from "../../../../../../__tests__/test-utils";
import { DrawerSection } from "../DrawerSection";

describe("DrawerSection", () => {
  it("draws a line between rows only, and none for a row left out", () => {
    const { getByTestId, getByText } = renderWithTheme(
      <DrawerSection testID="list">
        <Text>one</Text>
        {null}
        <Text>two</Text>
      </DrawerSection>,
    );
    expect(getByText("one")).toBeTruthy();
    expect(getByText("two")).toBeTruthy();
    const lines = getByTestId("list")
      .findAll((n) => typeof n.type === "string")
      .map((n) => StyleSheet.flatten(n.props.style)?.borderTopWidth)
      .filter((width) => width !== undefined);
    expect(lines).toEqual([0, 1]);
  });
});
