import { Platform } from "react-native";
import { tabBarBottomGap, tabBarHeight } from "../tabBarGeometry";

const original = Platform.OS;
afterEach(() => {
  Platform.OS = original;
});

/** The pill hangs this far under the bar, page-coloured edge included. */
const PILL_OVERHANG = 10;

it.each([
  // The canvas: 28 under the bar on a 34pt home indicator.
  ["ios", 34, 28],
  // A point either side keeps the same dip.
  ["ios", 33, 27],
  ["ios", 35, 29],
  ["ios", 0, 16],
  // An iPad's home indicator, then an iPhone's on its side.
  ["ios", 20, 32],
  ["ios", 21, 33],
  // Gesture bar, then three system buttons.
  ["android", 24, 36],
  ["android", 48, 60],
  ["android", 0, 12],
] as const)("%s with a %s inset leaves %s", (os, inset, gap) => {
  Platform.OS = os;
  expect(tabBarBottomGap(inset)).toBe(gap);
  expect(tabBarHeight(inset)).toBe(66 + gap);
  // The pill stays on screen, and above the inset everywhere but an iPhone's
  // deep one, where the canvas dips it in.
  const drawnInside = os === "ios" && inset >= 30;
  expect(gap - PILL_OVERHANG).toBeGreaterThanOrEqual(drawnInside ? 0 : inset);
});
