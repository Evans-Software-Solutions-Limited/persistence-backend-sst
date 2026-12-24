import { TamaguiProvider } from "@tamagui/core";
import {
  render,
  type RenderOptions,
  type RenderResult,
} from "@testing-library/react-native";
import type { ReactElement } from "react";
import { StyleSheet, type ViewStyle } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import config from "../tamagui.config";
import { screenBackgroundLayout } from "../src/ui/components/ScreenBackground";
import {
  SCREEN_GLOW_TONES,
  type ScreenGlowTone,
} from "../src/ui/components/foundation/ScreenGlow";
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
  expect([first.props.stopColor, first.props.stopOpacity]).toEqual([
    SCREEN_GLOW_TONES[tone].stopColor,
    SCREEN_GLOW_TONES[tone].stopOpacity,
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
