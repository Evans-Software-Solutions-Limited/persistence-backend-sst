import { TamaguiProvider } from "@tamagui/core";
import {
  render,
  type RenderOptions,
  type RenderResult,
} from "@testing-library/react-native";
import type { ReactElement } from "react";
import { processColor, StyleSheet, type ViewStyle } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import config from "../tamagui.config";
import { screenBackgroundLayout } from "../src/ui/components/ScreenBackground";
import {
  screenGlowTones,
  type ScreenGlowTone,
} from "../src/ui/components/foundation/ScreenGlow";
import { ColourMode } from "../src/ui/theme/ColourMode";
import { PALETTES } from "../src/ui/theme/palette";
import { darkTheme, lightTheme } from "../src/ui/theme/themes";
import { color } from "../src/ui/theme/tokens";

const initialSafeAreaMetrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

function ThemeWrapper({ children }: { children: React.ReactNode }) {
  return (
    <SafeAreaProvider initialMetrics={initialSafeAreaMetrics}>
      <TamaguiProvider config={config} defaultTheme="dark">
        {children}
      </TamaguiProvider>
    </SafeAreaProvider>
  );
}

export function renderWithTheme(
  ui: ReactElement,
  options?: Omit<RenderOptions, "wrapper">,
) {
  return render(ui, { wrapper: ThemeWrapper, ...options });
}

export { settle, settleDelay } from "./settle";

/**
 * The keyboard-aware scroll (foundation `KeyboardAwareScroll`) under `root`:
 * the host scroll view carrying the `bottomOffset` the library mock passes
 * through. Jest has no keyboard, so screen tests pin this wiring instead.
 */
type TestNode = ReturnType<RenderResult["getByTestId"]>;

export function keyboardScroll(root: TestNode): TestNode {
  const [scroll] = root.findAll(
    (n) => typeof n.type === "string" && n.props.bottomOffset !== undefined,
  );
  if (!scroll) throw new Error("no keyboard-aware scroll under this node");
  return scroll;
}

/**
 * PER-167: render a screen the way a navigator does — inside the shared
 * `screenLayout` background. Omit `tone` to follow the athlete/coach mode.
 */
export function inScreenLayout(ui: ReactElement, tone?: ScreenGlowTone) {
  return screenBackgroundLayout(tone)({ children: ui });
}

const BG_HEX = color.$bg.toLowerCase();

/**
 * Host views that paint the page colour over the whole screen (a `flex: 1`
 * root, or an absolute fill) — they would hide the shared glow.
 */
export function opaqueScreenFills(view: RenderResult) {
  return view.UNSAFE_root.findAll(
    (n) => typeof n.type === "string" && n.props.testID !== "screen-glow",
  ).filter((n) => {
    const s = (StyleSheet.flatten(n.props.style) ?? {}) as ViewStyle;
    const bg = s.backgroundColor;
    if (typeof bg !== "string" || bg.toLowerCase() !== BG_HEX) return false;
    const fill =
      s.position === "absolute" &&
      s.top === 0 &&
      s.bottom === 0 &&
      s.left === 0 &&
      s.right === 0;
    return s.flex === 1 || fill;
  });
}

/**
 * The screen shows exactly one shared glow, in the given tone, and nothing
 * paints the page colour over it.
 */
export function expectOneVisibleGlow(view: RenderResult, tone: ScreenGlowTone) {
  const glows = view.getAllByTestId("screen-glow", {
    includeHiddenElements: true,
  });
  expect(glows).toHaveLength(1);
  const first = glows[0]!.findAll(
    (n) => n.props.offset === "0" && n.props.stopColor !== undefined,
  )[0]!;
  const glow = screenGlowTones(PALETTES.dark)[tone];
  expect([first.props.stopColor, first.props.stopOpacity]).toEqual([
    glow.stopColor,
    glow.stopOpacity,
  ]);
  expect(opaqueScreenFills(view).map((n) => n.props.testID ?? n.type)).toEqual(
    [],
  );
}

/**
 * Strings drawn outside a <Text>. A device throws on these ("Text strings must
 * be rendered within a <Text> component"); Jest's host views accept them, so a
 * plain render passes. Each entry names the parent and the string.
 */
export function rawTextOutsideText(view: RenderResult): string[] {
  const found: string[] = [];
  const visit = (node: unknown, parent: string) => {
    if (typeof node === "string") {
      if (parent !== "Text") found.push(`<${parent}>${JSON.stringify(node)}`);
    } else if (Array.isArray(node)) {
      node.forEach((child) => visit(child, parent));
    } else if (node && typeof node === "object") {
      const { type, children } = node as { type: string; children: unknown };
      visit(children, type);
    }
  };
  visit(view.toJSON(), "root");
  return found;
}

export {
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react-native";

/** Renders in light mode, the way the app will. */
export function renderInLight(ui: ReactElement) {
  return renderWithTheme(<ColourMode mode="light">{ui}</ColourMode>);
}

const written = (value: string) => value.toLowerCase().replace(/\s/g, "");

/** A fill's pressed shade in light is dark's fill, and nothing draws it. */
const PRESSED = /^(primary7|accentTrainer7|primaryDark)$/;
/** Dark's page. Light has the same colour, for words on a solid fill only. */
const DARK_PAGE = written(darkTheme.bg);
const PAGE_OR_EDGE = /[ .](backgroundColor|stopColor|border\w*Color)$/;
/** Where {@link darkColoursIn} finds words, icons and lines. */
const INKED = /[ .](color|tintColor|stroke|border\w*Color)(\.payload)?$/;
const FILLS = [
  "primary",
  "accentTrainer",
  "gold",
  "ember",
  "success",
  "warning",
  "error",
  "info",
] as const;

/** Too bright on white to be words, icons or lines, whichever mode it's from. */
const TOO_BRIGHT: ReadonlyMap<string | number, string> = new Map(
  FILLS.flatMap((name) =>
    [darkTheme[name], lightTheme[name]].flatMap((value) => {
      const what = `$${name} ${value}, a fill`;
      const number = processColor(value);
      return [
        [written(value), what] as [string | number, string],
        ...(typeof number === "number"
          ? [[number, what] as [string | number, string]]
          : []),
      ];
    }),
  ),
);

/** Every dark value light has no use for, as text and as react-native-svg's number. */
const DARK_ONLY: ReadonlyMap<string | number, string> = (() => {
  const light = new Set(
    Object.entries(lightTheme)
      .filter(([name]) => !PRESSED.test(name))
      .map(([, value]) => written(value)),
  );
  const dark = new Map<string | number, string>();
  for (const [name, value] of Object.entries(darkTheme)) {
    // No colour, and the shadow black that an unset svg fill also reads as.
    if (light.has(written(value)) || /^(transparent|#000000)$/.test(value))
      continue;
    dark.set(written(value), `$${name} ${value}`);
    const number = processColor(value);
    if (typeof number === "number") dark.set(number, `$${name} ${value}`);
  }
  return dark;
})();

/**
 * Colours on the screen that only dark mode should have. A converted screen
 * rendered with {@link renderInLight} gives an empty list.
 */
export function darkColoursIn(view: RenderResult): string[] {
  const found: string[] = [];
  const read = (value: unknown, where: string): void => {
    if (typeof value === "string" || typeof value === "number") {
      const colour = typeof value === "string" ? written(value) : value;
      const dark =
        DARK_ONLY.get(colour) ??
        (INKED.test(where) ? TOO_BRIGHT.get(colour) : undefined) ??
        (colour === DARK_PAGE && PAGE_OR_EDGE.test(where)
          ? `$bg ${darkTheme.bg}`
          : undefined);
      if (dark) found.push(`${where}: ${dark}`);
    } else if (Array.isArray(value)) {
      value.forEach((item) => read(item, where));
    } else if (value && typeof value === "object") {
      for (const [key, item] of Object.entries(value))
        read(item, `${where}.${key}`);
    }
  };
  /** An svg colour as one number, whether it's text or already converted. */
  const svgColour = (value: unknown) =>
    typeof value === "string"
      ? processColor(value)
      : (value as { payload?: unknown } | null | undefined)?.payload;
  /**
   * A ring in the page's colour around a point of another. An icon is a stroke
   * with no fill, or with its own; a fill nobody set is missing, or black.
   */
  const isRing = ({ fill, stroke }: Record<string, unknown>) => {
    const isGradient =
      typeof fill === "string"
        ? fill.startsWith("url(")
        : Boolean(
            (fill as { brushRef?: unknown } | null | undefined)?.brushRef,
          );
    const point = isGradient ? "a gradient" : svgColour(fill);
    const ring = svgColour(stroke);
    return (
      ring === processColor(darkTheme.bg) &&
      point != null &&
      point !== ring &&
      point !== processColor("transparent") &&
      point !== processColor("black")
    );
  };
  type Drawn = ReturnType<RenderResult["toJSON"]> | string;
  const walk = (node: Drawn, inside: string): void => {
    if (!node || typeof node === "string") return;
    if (Array.isArray(node)) return node.forEach((n) => walk(n, inside));
    const id = (node.props.testID as string | undefined) ?? inside;
    for (const [prop, value] of Object.entries(node.props))
      if (/style|color|fill|stroke|gradient/i.test(prop))
        read(value, `${node.type} in ${id}, ${prop}`);
    if (isRing(node.props))
      found.push(`${node.type} in ${id}, stroke: $bg ${darkTheme.bg}`);
    node.children?.forEach((child) => walk(child as Drawn, id));
  };
  walk(view.toJSON(), "the screen");
  return found;
}
