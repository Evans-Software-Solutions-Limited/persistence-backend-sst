import { forwardRef } from "react";
import type { ScrollViewInstance } from "react-native";
import {
  KeyboardAwareScrollView,
  type KeyboardAwareScrollViewProps,
} from "react-native-keyboard-controller";

/**
 * <KeyboardAwareScroll> — a ScrollView that keeps the focused input above the
 * keyboard. Use it for every scrolling form instead of a plain `ScrollView`.
 *
 * A plain ScrollView (even inside a keyboard-avoiding view) does not scroll to
 * the input you tap: padding shrinks the viewport, but an input low in the
 * form just ends up below the new viewport edge — still hidden, on iOS as
 * much as Android. react-native-keyboard-controller's `KeyboardAwareScrollView`
 * reads the focused input's position in the WINDOW, so it is also right inside
 * modals and sheets, scrolls it clear of the keyboard as the keyboard moves,
 * and adds the keyboard's height to the end of the content so the last field
 * and an in-scroll submit button can always be scrolled into reach.
 *
 * `bottomOffset` is the gap kept between the focused input and the keyboard.
 * When the scroll sits above a pinned footer that also rides the keyboard
 * (a `<KeyboardAvoider>` around both), pass the footer's height plus that gap,
 * or the footer covers the input. Every other ScrollView prop passes through;
 * `keyboardShouldPersistTaps` defaults to `handled` so a tap on a button
 * while the keyboard is up presses it instead of only dismissing.
 */
export type KeyboardAwareScrollProps = KeyboardAwareScrollViewProps;

/** Default space between the focused input and the top of the keyboard. */
export const KEYBOARD_AWARE_BOTTOM_OFFSET = 24;

/**
 * `bottomOffset` for a scroll that sits above a pinned footer riding the
 * keyboard: the footer's height plus the usual gap, so the focused input
 * stops above the footer rather than behind it.
 */
export function clearFooter(footerHeight: number): number {
  return footerHeight + KEYBOARD_AWARE_BOTTOM_OFFSET;
}

export const KeyboardAwareScroll = forwardRef<
  ScrollViewInstance,
  KeyboardAwareScrollProps
>(function KeyboardAwareScroll(
  {
    bottomOffset = KEYBOARD_AWARE_BOTTOM_OFFSET,
    keyboardShouldPersistTaps = "handled",
    ...rest
  },
  ref,
) {
  return (
    <KeyboardAwareScrollView
      ref={ref as never}
      bottomOffset={bottomOffset}
      keyboardShouldPersistTaps={keyboardShouldPersistTaps}
      {...rest}
    />
  );
});
