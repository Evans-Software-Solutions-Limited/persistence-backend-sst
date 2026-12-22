import type { ReactElement } from "react";
import { StyleSheet } from "react-native";
import { Text } from "@tamagui/core";

import { fireEvent, renderWithTheme } from "../../../../__tests__/test-utils";
import { withPlatform } from "../../../../__tests__/platform-utils";
import { stackHeader, StackHeader } from "../StackHeader";

type HeaderArgs = Parameters<typeof stackHeader>[0];

const goBack = jest.fn();
beforeEach(() => goBack.mockClear());

const native = (over: Partial<HeaderArgs> = {}) =>
  stackHeader({
    options: { title: "Coming Soon" },
    navigation: { goBack },
    back: { title: "Home", href: undefined },
    ...over,
  } as unknown as HeaderArgs) as ReactElement;

/** The top padding of the header's outer view. */
const topPadding = (ui: ReactElement) => {
  const v = renderWithTheme(ui);
  const pads = v.UNSAFE_root.findAll((n) => typeof n.type === "string")
    .map((n) => StyleSheet.flatten(n.props.style)?.paddingTop)
    .filter((p) => p !== undefined);
  return pads[0];
};

describe("stackHeader (routes whose stack draws the header)", () => {
  it("shows the route's title and goes back", () => {
    const v = renderWithTheme(native());
    expect(v.getByRole("header", { name: "Coming Soon" })).toBeTruthy();
    fireEvent.press(v.getByLabelText("Back"));
    expect(goBack).toHaveBeenCalledTimes(1);
  });

  it("has no back button on the first page of its stack", () => {
    const v = renderWithTheme(native({ back: undefined }));
    expect(v.queryByLabelText("Back")).toBeNull();
  });
});

describe("StackHeader", () => {
  it("takes its own leading button and action", () => {
    const v = renderWithTheme(
      <StackHeader
        title="Filters"
        leading={<Text>Close</Text>}
        action={<Text>Clear</Text>}
        onBack={goBack}
      />,
    );
    expect(v.getByText("Close")).toBeTruthy();
    expect(v.getByText("Clear")).toBeTruthy();
    expect(v.queryByLabelText("Back")).toBeNull();
  });

  it.each([
    ["ios", true, 0],
    ["ios", false, 44],
    ["android", true, 44],
  ] as const)("on %s with card=%s pads the top by %s", (os, card, top) => {
    withPlatform({ OS: os }, () => {
      expect(topPadding(<StackHeader title="Filters" card={card} />)).toBe(top);
    });
  });
});
