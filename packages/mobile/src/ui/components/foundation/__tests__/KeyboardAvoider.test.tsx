import { KeyboardAvoidingView, Platform, Text } from "react-native";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { KeyboardAvoider } from "../KeyboardAvoider";

/**
 * Android is edge-to-edge (Expo SDK 55), so the window no longer resizes for
 * the keyboard: the avoider has to pad on Android too. The old per-screen
 * `Platform.OS === "ios" ? "padding" : undefined` left every Android screen
 * under the keyboard.
 */
describe("KeyboardAvoider", () => {
  const withOS = (os: "ios" | "android", run: () => void) => {
    const original = Platform.OS;
    (Platform as { OS: string }).OS = os;
    try {
      run();
    } finally {
      (Platform as { OS: string }).OS = original;
    }
  };

  it.each(["ios", "android"] as const)(
    "pads for the keyboard on %s",
    (os) => {
      withOS(os, () => {
        const v = renderWithTheme(
          <KeyboardAvoider style={{ flex: 1 }} testID="kav">
            <Text>child</Text>
          </KeyboardAvoider>,
        );
        const kav = v.UNSAFE_getByType(KeyboardAvoidingView);
        expect(kav.props.behavior).toBe("padding");
        expect(kav.props.style).toEqual({ flex: 1 });
        expect(v.getByText("child")).toBeTruthy();
      });
    },
  );

  it("lets a screen choose another behavior", () => {
    const v = renderWithTheme(
      <KeyboardAvoider behavior="height" keyboardVerticalOffset={12} />,
    );
    const kav = v.UNSAFE_getByType(KeyboardAvoidingView);
    expect(kav.props.behavior).toBe("height");
    expect(kav.props.keyboardVerticalOffset).toBe(12);
  });
});
