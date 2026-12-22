import {
  forwardRef,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ForwardedRef,
  type Ref,
} from "react";
import type { LayoutChangeEvent, View, ViewInstance } from "react-native";
import {
  KeyboardAvoidingView,
  KeyboardEvents,
  type KeyboardAvoidingViewProps,
} from "react-native-keyboard-controller";

/**
 * <KeyboardAvoider> — the app's one keyboard-avoiding wrapper. Use it instead
 * of any `KeyboardAvoidingView` (lint enforces this in `src/ui`).
 *
 * Built on react-native-keyboard-controller (mounted at the app root by
 * `KeyboardProvider`), not React Native's own `KeyboardAvoidingView`:
 *
 * - Android draws edge-to-edge (Expo SDK 55 / RN 0.83), so the window no
 *   longer resizes for the keyboard. The library reads the IME insets
 *   natively and animates frame-by-frame with the keyboard on both platforms.
 * - React Native's view (and the library's) works out how much of itself the
 *   keyboard covers from its `onLayout` frame, which is relative to its
 *   PARENT, against the full window height. That is only right when the
 *   parent starts at the top of the window. Inside an iOS `modal` (page
 *   sheet) route, or anything else pushed down the screen, it under-pads by
 *   that distance and the bottom of the screen (the Save button, the
 *   composer) stays under the keyboard. This wrapper measures where it really
 *   sits in the window (on layout, and again as the keyboard starts to show)
 *   and adds that shift to `keyboardVerticalOffset`, so callers never have to
 *   hand-tune an offset per presentation style.
 *
 * `behavior` defaults to `padding` on both platforms. `keyboardVerticalOffset`
 * is now EXTRA offset on top of the measured shift: a negative value lets a
 * bottom safe-area pad slide under the keyboard (the chat composer does this).
 *
 * For a scrolling form use `<KeyboardAwareScroll>` (it scrolls the focused
 * input into view); wrap it in this only when a pinned footer below the
 * scroll must also ride above the keyboard.
 */
export type KeyboardAvoiderProps = KeyboardAvoidingViewProps;

export const KEYBOARD_AVOIDER_BEHAVIOR = "padding" as const;

function assignRef<T>(ref: ForwardedRef<T>, value: T | null) {
  if (typeof ref === "function") ref(value);
  else if (ref) ref.current = value;
}

export const KeyboardAvoider = forwardRef<ViewInstance, KeyboardAvoiderProps>(
  function KeyboardAvoider(
    {
      behavior = KEYBOARD_AVOIDER_BEHAVIOR,
      keyboardVerticalOffset = 0,
      onLayout,
      ...rest
    },
    ref,
  ) {
    const node = useRef<ViewInstance | null>(null);
    // The view's y inside its parent, as the library sees it.
    const layoutY = useRef(0);
    // How far the parent itself sits below the top of the window.
    const [windowShift, setWindowShift] = useState(0);

    const measure = useCallback(() => {
      node.current?.measureInWindow((_x, windowY) => {
        if (!Number.isFinite(windowY)) return;
        setWindowShift(Math.max(0, windowY - layoutY.current));
      });
    }, []);

    // A modal may still be sliding in when the first layout lands; measure
    // again when the keyboard is about to show, which is when it matters.
    useEffect(() => {
      const sub = KeyboardEvents.addListener("keyboardWillShow", measure);
      return () => sub.remove();
    }, [measure]);

    const setNode = useCallback(
      (value: ViewInstance | null) => {
        node.current = value;
        assignRef(ref, value);
      },
      [ref],
    );

    const handleLayout = useCallback(
      (e: LayoutChangeEvent) => {
        layoutY.current = e.nativeEvent.layout.y;
        measure();
        onLayout?.(e);
      },
      [measure, onLayout],
    );

    // `behavior` and `contentContainerStyle` are a discriminated pair in the
    // library's props; they pass through together exactly as the caller gave
    // them, so re-assert the union once here.
    const props = {
      ...rest,
      behavior,
      keyboardVerticalOffset: keyboardVerticalOffset + windowShift,
      onLayout: handleLayout,
    } as KeyboardAvoidingViewProps;

    // The library still types its ref as `View`, which RN 0.88 made the
    // component's type rather than the instance's.
    return (
      <KeyboardAvoidingView ref={setNode as unknown as Ref<View>} {...props} />
    );
  },
);
