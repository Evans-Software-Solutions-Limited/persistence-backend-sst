import { Platform } from "react-native";
import {
  KeyboardController,
  KeyboardToolbar as LibraryKeyboardToolbar,
  type KeyboardToolbarProps as LibraryKeyboardToolbarProps,
} from "react-native-keyboard-controller";
import { KEYBOARD_AWARE_BOTTOM_OFFSET } from "@/ui/components/foundation/KeyboardAwareScroll";

/**
 * <KeyboardToolbar> — the bar that rides on top of the keyboard with Prev /
 * Next arrows on the left and Done on the right. Render it once per screen,
 * as the LAST child of the screen's root view (it positions itself at the
 * bottom and follows the keyboard), on any form with numeric fields.
 *
 * Why: iOS number and decimal pads have no return key, so a set's reps and
 * weight could only be left by tapping somewhere else, and a tap that missed
 * the next field closed the keyboard. Prev / Next move focus through every
 * input on screen in layout order (the library walks the native view tree),
 * so they reach the next set and the next exercise without any wiring per
 * field. Done closes the keyboard; the field's own `onBlur` commits.
 *
 * It is react-native-keyboard-controller's `KeyboardToolbar` in the app's
 * colours. Every other library prop passes through.
 *
 * It only draws where the OS gives the number pad no key of its own: iOS
 * before 26. iOS 26 puts a native glass Next / Done key above the pad (from
 * the field's `returnKeyType`), and Android number keyboards always carry
 * one, so on both it renders nothing (Brad, 15 Dec: on iOS 26 the custom bar
 * sat on top of the native key and "looks shit"). See `needsKeyboardToolbar`.
 */
export type KeyboardToolbarProps = LibraryKeyboardToolbarProps;

/** The bar's height; the library draws it at exactly this size. */
export const KEYBOARD_TOOLBAR_HEIGHT = 42;

/** Space a `KeyboardAwareScroll` keeps between the focused input and the toolbar. */
export const KEYBOARD_TOOLBAR_BOTTOM_OFFSET =
  KEYBOARD_TOOLBAR_HEIGHT + KEYBOARD_AWARE_BOTTOM_OFFSET;

/** First iOS major version whose number pads carry a native return key. */
const IOS_NATIVE_NUMBER_PAD_KEY_VERSION = 26;

/**
 * Whether this device needs our Prev / Next / Done bar: only iOS before 26,
 * where number and decimal pads have no return key at all. iOS 26+ draws its
 * own Next / Done key from `returnKeyType`; Android keyboards always have one.
 * An unreadable iOS version counts as current (no bar), so the bar never
 * doubles up with a native key.
 */
export function needsKeyboardToolbar(): boolean {
  if (Platform.OS !== "ios") return false;
  const major = parseInt(String(Platform.Version), 10);
  return Number.isFinite(major) && major < IOS_NATIVE_NUMBER_PAD_KEY_VERSION;
}

/**
 * `bottomOffset` for a `KeyboardAwareScroll` on a screen that renders
 * `<KeyboardToolbar>`: clears the bar where it draws, otherwise the usual gap.
 */
export function keyboardToolbarBottomOffset(): number {
  return needsKeyboardToolbar()
    ? KEYBOARD_TOOLBAR_BOTTOM_OFFSET
    : KEYBOARD_AWARE_BOTTOM_OFFSET;
}

// The dark theme's tokens ($surface2 bar, $primary arrows, $text4 disabled).
// The app is dark-only, so both schemes use them.
const APP_TOOLBAR_COLORS = {
  primary: "#22D3EE",
  disabled: "#5C5C68",
  background: "#1A1D29",
  ripple: "#22D3EE33",
} as const;

export const KEYBOARD_TOOLBAR_THEME = {
  light: APP_TOOLBAR_COLORS,
  dark: APP_TOOLBAR_COLORS,
};

export function KeyboardToolbar(props: KeyboardToolbarProps) {
  if (!needsKeyboardToolbar()) return null;
  return <LibraryKeyboardToolbar theme={KEYBOARD_TOOLBAR_THEME} {...props} />;
}

/**
 * Move focus to the next input on screen, the same hop as the toolbar's Next.
 * For a field's `onSubmitEditing` when the next field lives in another
 * component (the next set's reps after this set's weight), where a ref chain
 * can't reach.
 */
export function focusNextInput(): void {
  KeyboardController.setFocusTo("next");
}
