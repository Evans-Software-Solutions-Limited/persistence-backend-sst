import { writeFileSync } from "node:fs";
import { act, fireEvent } from "@testing-library/react-native";
import { processColor, StyleSheet, type ViewStyle } from "react-native";

import { renderWithTheme } from "../../../__tests__/test-utils";
import { scenes } from "../scenes";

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

/**
 * Writes down every style React Native would draw a scene with, in dark. The
 * browser can't stand in for this: Tamagui has its own way with some styles
 * there. `screens.mjs` runs it on both versions of the app and compares them.
 */
type Node = {
  type: string;
  props: Record<string, unknown>;
  children: (Node | string)[] | null;
};

const OUT = process.env.SCREENS_NATIVE_OUT;

const lines: string[] = [];
/** One order, and one object for `[a, b]`: how they're grouped isn't drawn. */
const settled = (value: unknown): unknown => {
  const flat = Array.isArray(value)
    ? StyleSheet.flatten(value as ViewStyle[])
    : value;
  if (!flat || typeof flat !== "object") return flat;
  // A see-through outline draws nothing: it's the edge only light has.
  const unseen = "outlineColor" in flat && flat.outlineColor === "transparent";
  return Object.fromEntries(
    Object.entries(flat)
      .filter(([name]) => !(unseen && name.startsWith("outline")))
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  );
};

/** `#fff` and `#FFFFFF`, or `0.10` and `0.1`, are drawn as one colour. */
const asDrawn = (_name: string, value: unknown): unknown =>
  typeof value === "string" ? (processColor(value) ?? value) : value;

const walk = (node: Node | string, path: string): void => {
  if (typeof node === "string") return void lines.push(`${path} "${node}"`);
  const drawn = Object.entries(node.props)
    .filter(
      ([prop, value]) =>
        typeof value !== "function" &&
        /style|color|fill|stroke|gradient|opacity|shadow/i.test(prop),
    )
    .map(([prop, value]) => [
      prop,
      /style/i.test(prop) ? settled(value) : value,
    ]);
  // `rgba(…,0.10)` and `rgba(…,0.1)` are one colour.
  const text = JSON.stringify(Object.fromEntries(drawn), asDrawn);
  lines.push(
    `${path} ${node.type} ${text.replace(/(0\.\d*[1-9])0+\)/g, "$1)")}`,
  );
  node.children?.forEach((child, i) => walk(child, `${path}/${i}`));
};

beforeAll(() => {
  jest.useFakeTimers({ now: new Date(2026, 11, 16, 9) });
});

it.each(Object.keys(scenes))("records %s", async (name) => {
  const view = renderWithTheme(scenes[name]!.render());
  // A swipe pager draws nothing until it knows its size.
  for (const pager of view.queryAllByTestId(/^(summary|recap)-pages$/))
    fireEvent(pager, "layout", {
      nativeEvent: { layout: { width: 402, height: 700 } },
    });
  // What a scene loads from its in-memory adapters.
  await act(async () => {});
  const drawn = view.toJSON();
  const nodes = (Array.isArray(drawn) ? drawn : [drawn]) as Node[];
  const before = lines.length;
  nodes.forEach((node, i) => walk(node, `${name}:${i}`));
  expect(lines.length - before).toBeGreaterThan(10);
});

afterAll(() => {
  if (OUT) writeFileSync(OUT, lines.join("\n"));
});
