import { act, fireEvent } from "@testing-library/react-native";
import { StyleSheet, type TextStyle, type ViewStyle } from "react-native";

import { darkColours, lightColours } from "@/ui/theme/colours";
import { finishScenes } from "../tools/screens/scenes/finish";
import { gymScenes } from "../tools/screens/scenes/gyms";
import { loggingScenes } from "../tools/screens/scenes/logging";
import { workoutScenes } from "../tools/screens/scenes/workouts";
import { darkColoursIn, renderInLight, renderWithTheme } from "./test-utils";

/** The shared stand-in for icons drops their colour, which is what's checked. */
jest.mock("@expo/vector-icons", () => {
  const { createElement } = jest.requireActual<typeof import("react")>("react");
  const { View } =
    jest.requireActual<typeof import("react-native")>("react-native");
  return {
    Ionicons: ({ testID, color }: { testID?: string; color?: string }) =>
      createElement(View, { testID, style: { borderColor: color } }),
  };
});

const scenes = {
  ...loggingScenes,
  ...finishScenes,
  ...gymScenes,
  ...workoutScenes,
};

async function draw(name: string, light: boolean) {
  const view = (light ? renderInLight : renderWithTheme)(
    scenes[name]!.render(),
  );
  for (const pager of view.queryAllByTestId(/^(summary|recap)-pages$/))
    fireEvent(pager, "layout", {
      nativeEvent: { layout: { width: 402, height: 700 } },
    });
  await act(async () => {});
  return view;
}
const styleOf = (node: { props: { style?: unknown } }) =>
  StyleSheet.flatten(node.props.style as ViewStyle) as ViewStyle & TextStyle;

beforeEach(() => jest.useFakeTimers({ now: new Date(2026, 11, 16, 9) }));
afterEach(() => jest.useRealTimers());

describe("Train, logging, finish, exercise and history in light", () => {
  it.each(Object.keys(scenes))("leaves nothing dark in %s", async (name) => {
    expect(darkColoursIn(await draw(name, true))).toEqual([]);
  });

  it("draws a record in readable gold with no glow, and dark as it was", async () => {
    const light = styleOf((await draw("finish-record", true)).getByText("65"));
    expect(light.color).toBe(lightColours.$goldText);
    expect(light.textShadowColor).toBe("transparent");
    const dark = styleOf((await draw("finish-record", false)).getByText("65"));
    expect(dark.color).toBe(darkColours.$gold);
    expect(dark.textShadowColor).toBe("rgba(245,197,24,0.3)");
  });

  it("rims the main button, but not while it's off", async () => {
    const edge = async (name: string) =>
      styleOf((await draw(name, true)).getByTestId("loadout-manual-adapt"))
        .outlineColor;
    expect(await edge("adapt-manual")).toBe(lightColours.$primaryEdge);
    expect(await edge("adapt-manual-none")).toBe("transparent");
  });

  it("fades a left-out exercise less in light, so it can still be read", async () => {
    const fade = async (light: boolean) =>
      styleOf((await draw("adapt-review", light)).getByTestId("loadout-row-5"))
        .opacity;
    expect(await fade(false)).toBe(0.5);
    expect(await fade(true)).toBe(0.9);
  });
});
