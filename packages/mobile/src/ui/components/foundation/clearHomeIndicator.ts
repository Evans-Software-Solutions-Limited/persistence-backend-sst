/** Space kept between a pinned footer's content and the home indicator. */
export const HOME_INDICATOR_GAP = 8;

/**
 * Bottom padding (or offset) for a footer or floating button pinned to the
 * bottom of a full-height screen: its designed spacing where the device has
 * no home indicator, else enough to sit `HOME_INDICATOR_GAP` above the
 * indicator's safe area. Pass `useSafeAreaInsets().bottom`.
 *
 * Several footers kept their prototype spacing (18–30pt) with no inset, so
 * their buttons ran into the 34pt home-indicator area on Face ID iPhones
 * (safe-area audit, Brad 15 Dec).
 */
export function clearHomeIndicator(
  designed: number,
  insetBottom: number,
): number {
  return Math.max(designed, insetBottom + HOME_INDICATOR_GAP);
}
