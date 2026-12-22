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
  ["ios", 0, 16],
  // Gesture bar, then three system buttons.
  ["android", 24, 36],
  ["android", 48, 60],
  ["android", 0, 12],
] as const)("%s with a %s inset leaves %s", (os, inset, gap) => {
  Platform.OS = os;
  expect(tabBarBottomGap(inset)).toBe(gap);
  expect(tabBarHeight(inset)).toBe(66 + gap);
  // The pill stays on screen, and off Android's system buttons.
  expect(gap - PILL_OVERHANG).toBeGreaterThanOrEqual(
    os === "android" ? inset : 0,
  );
});
