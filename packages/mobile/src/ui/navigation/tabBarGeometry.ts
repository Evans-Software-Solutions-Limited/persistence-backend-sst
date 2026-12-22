import { Platform } from "react-native";

/**
 * Where the tab bar sits (PER-242, canvas FINAL · Athlete / Coach): a 66pt bar
 * with a mode pill hanging over its bottom edge.
 *
 * One home for these numbers, outside the route tree, so the tab layout, the
 * client screen's own bar and the floating workout bar can't drift apart.
 */
export const TAB_BAR_CONTENT_HEIGHT = 66;
/** Gap between the tab bar's top edge and the floating workout bar. */
export const ACTIVE_WORKOUT_BAR_GAP = 12;

/**
 * Space under the bar. The canvas draws 28 on an iPhone with a 34pt home
 * indicator area: the bar dips into it, and the pill still clears the
 * indicator. Android's inset can be real system buttons, so there the bar
 * stays wholly above it, with room for the pill.
 */
export function tabBarBottomGap(insetBottom: number): number {
  return Platform.OS === "android"
    ? insetBottom + 12
    : Math.max(insetBottom - 6, 16);
}

/** Tab-bar height from the bottom of the screen to the bar's top edge. */
export function tabBarHeight(insetBottom: number): number {
  return TAB_BAR_CONTENT_HEIGHT + tabBarBottomGap(insetBottom);
}
