import { forwardRef } from "react";
import {
  KeyboardAvoidingView,
  type KeyboardAvoidingViewProps,
} from "react-native";

/**
 * <KeyboardAvoider> — the app's one keyboard-avoiding wrapper.
 *
 * Expo SDK 55 / RN 0.83 draw Android edge-to-edge, so the system no longer
 * resizes the window for the keyboard (`adjustResize` is a no-op under
 * edge-to-edge). The old per-screen pattern
 * `behavior={Platform.OS === "ios" ? "padding" : undefined}` therefore left
 * every Android screen under the keyboard. RN still reports the keyboard's
 * top edge on Android (from the IME window insets), so `padding` works on
 * both platforms: the view pads its bottom by the part of it the keyboard
 * covers.
 *
 * Use this instead of `KeyboardAvoidingView` directly. Every prop passes
 * through; `behavior` defaults to `padding` on both platforms.
 */
export type KeyboardAvoiderProps = KeyboardAvoidingViewProps;

export const KEYBOARD_AVOIDER_BEHAVIOR = "padding" as const;

export const KeyboardAvoider = forwardRef<
  KeyboardAvoidingView,
  KeyboardAvoiderProps
>(function KeyboardAvoider(
  { behavior = KEYBOARD_AVOIDER_BEHAVIOR, ...rest },
  ref,
) {
  return <KeyboardAvoidingView ref={ref} behavior={behavior} {...rest} />;
});
