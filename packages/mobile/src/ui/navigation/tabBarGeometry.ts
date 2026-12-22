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
 * From here up, a home indicator area is deep enough for the bar to dip into:
 * the canvas's 34pt iPhone, and any that reports a point or two either side.
 */
const DEEP_INSET = 30;

/**
 * Space under the bar. The canvas draws 28 on an iPhone with a 34pt home
 * indicator area: the bar dips into it, and the pill still clears the
 * indicator. Any other inset is too shallow for that (an iPad's 20pt) or can
 * be real system buttons (Android), so there the bar stays wholly above it,
 * with room for the pill.
 */
export function tabBarBottomGap(insetBottom: number): number {
  if (Platform.OS === "android") return insetBottom + 12;
  if (insetBottom >= DEEP_INSET) return insetBottom - 6;
  return insetBottom > 0 ? insetBottom + 12 : 16;
}

/** Tab-bar height from the bottom of the screen to the bar's top edge. */
export function tabBarHeight(insetBottom: number): number {
  return TAB_BAR_CONTENT_HEIGHT + tabBarBottomGap(insetBottom);
}
