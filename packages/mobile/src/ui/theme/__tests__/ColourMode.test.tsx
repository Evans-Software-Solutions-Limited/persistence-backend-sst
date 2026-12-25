import { Text as TamaguiText } from "@tamagui/core";
import { act, render } from "@testing-library/react-native";
import { memo, type ReactNode, useState } from "react";
import { StyleSheet, Text } from "react-native";

import { renderWithTheme } from "../../../../__tests__/test-utils";
import { ColourMode, themed, themedStyles, usePalette } from "../ColourMode";
import { darkColours, lightColours } from "../colours";
import type { EffectiveTheme } from "../theme.types";

const buildSheet = jest.fn(
  ({ color }: { color: { $text: string; $border: string } }) => ({
    row: { borderColor: color.$border, padding: 4 },
    name: { color: color.$text },
  }),
);
const useStyles = themedStyles(buildSheet);

let setMode: (mode: EffectiveTheme) => void;
let tick: () => void;
function Switchable({ children }: { children: ReactNode }) {
  const [mode, set] = useState<EffectiveTheme>("dark");
  const [, again] = useState(0);
  setMode = set;
  tick = () => again((n) => n + 1);
  return <ColourMode mode={mode}>{children}</ColourMode>;
}

describe("usePalette", () => {
  const Name = () => <Text>{usePalette().color.$bg}</Text>;

  it("is dark without a provider", () => {
    expect(render(<Name />).getByText(darkColours.$bg)).toBeTruthy();
  });

  it("follows the nearest ColourMode, so part of a light app can stay dark", () => {
    const view = renderWithTheme(
      <ColourMode mode="light">
        <Name />
        <ColourMode mode="dark">
          <Name />
        </ColourMode>
      </ColourMode>,
    );
    expect(view.getByText(lightColours.$bg)).toBeTruthy();
    expect(view.getByText(darkColours.$bg)).toBeTruthy();
  });
});

describe("a `$token` prop", () => {
  it("follows the same ColourMode", () => {
    const view = renderWithTheme(
      <Switchable>
        <TamaguiText testID="t" color="$primaryText">
          x
        </TamaguiText>
      </Switchable>,
    );
    const colour = () =>
      StyleSheet.flatten(view.getByTestId("t").props.style).color;
    expect(colour()).toBe(darkColours.$primaryText);
    act(() => setMode("light"));
    expect(colour()).toBe(lightColours.$primaryText);
  });
});

describe("themedStyles", () => {
  const seen: unknown[] = [];
  const renders = jest.fn();
  const Row = memo(function Row() {
    renders();
    const styles = useStyles();
    seen.push(styles.row);
    return <Text style={styles.name}>row</Text>;
  });

  it("builds each mode's sheet once, for every row and every render", () => {
    const view = renderWithTheme(
      <Switchable>
        <Row />
        <Row />
        <Row />
      </Switchable>,
    );
    expect(buildSheet).toHaveBeenCalledTimes(1);
    expect(new Set(seen).size).toBe(1);
    expect(renders).toHaveBeenCalledTimes(3);

    // Something above re-renders and the mode is the same: the rows don't.
    act(() => tick());
    expect(renders).toHaveBeenCalledTimes(3);

    act(() => setMode("light"));
    expect(renders).toHaveBeenCalledTimes(6);
    expect(buildSheet).toHaveBeenCalledTimes(2);
    expect(
      StyleSheet.flatten(view.getAllByText("row")[0]!.props.style),
    ).toEqual({ color: lightColours.$text });

    act(() => setMode("dark"));
    act(() => setMode("light"));
    expect(buildSheet).toHaveBeenCalledTimes(2);
  });
});

describe("themed", () => {
  it("shares one value, even when it's empty", () => {
    const build = jest.fn(() => undefined);
    const useNothing = themed(build);
    const Reader = () => <Text>{String(useNothing())}</Text>;
    render(
      <>
        <Reader />
        <Reader />
      </>,
    );
    expect(build).toHaveBeenCalledTimes(1);
  });
});
