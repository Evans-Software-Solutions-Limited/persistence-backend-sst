import {
  KeyboardController,
  KeyboardToolbar as LibraryKeyboardToolbar,
  type KeyboardToolbarProps as LibraryKeyboardToolbarProps,
} from "react-native-keyboard-controller";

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
 */
export type KeyboardToolbarProps = LibraryKeyboardToolbarProps;

/** The bar's height; the library draws it at exactly this size. */
export const KEYBOARD_TOOLBAR_HEIGHT = 42;

/** Space a `KeyboardAwareScroll` keeps between the focused input and the toolbar. */
export const KEYBOARD_TOOLBAR_BOTTOM_OFFSET = KEYBOARD_TOOLBAR_HEIGHT + 24;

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
