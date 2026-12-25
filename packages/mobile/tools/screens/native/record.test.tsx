import { writeFileSync } from "node:fs";
import { processColor, StyleSheet, type ViewStyle } from "react-native";

import { renderWithTheme } from "../../../__tests__/test-utils";
import { scenes } from "../scenes";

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
  lines.push(
    `${path} ${node.type} ${JSON.stringify(Object.fromEntries(drawn), asDrawn)}`,
  );
  node.children?.forEach((child, i) => walk(child, `${path}/${i}`));
};

beforeAll(() => {
  jest.useFakeTimers({ now: new Date(2026, 11, 16, 9) });
});

it.each(Object.keys(scenes))("records %s", (name) => {
  const drawn = renderWithTheme(scenes[name]!.render()).toJSON();
  const nodes = (Array.isArray(drawn) ? drawn : [drawn]) as Node[];
  const before = lines.length;
  nodes.forEach((node, i) => walk(node, `${name}:${i}`));
  expect(lines.length - before).toBeGreaterThan(10);
});

afterAll(() => {
  if (OUT) writeFileSync(OUT, lines.join("\n"));
});
