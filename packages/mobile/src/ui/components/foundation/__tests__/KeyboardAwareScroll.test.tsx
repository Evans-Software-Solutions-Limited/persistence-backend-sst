import { createRef } from "react";
import { Text, type ScrollViewInstance } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import {
  clearFooter,
  KEYBOARD_AWARE_BOTTOM_OFFSET,
  KeyboardAwareScroll,
} from "../KeyboardAwareScroll";

/**
 * The wrapper is react-native-keyboard-controller's KeyboardAwareScrollView
 * (rendered as a ScrollView by the library's jest mock, props passed
 * through). These pin the defaults screens rely on.
 */
describe("KeyboardAwareScroll", () => {
  it("keeps the focused input clear of the keyboard and taps live", () => {
    const v = renderWithTheme(
      <KeyboardAwareScroll testID="form" contentContainerStyle={{ gap: 8 }}>
        <Text>field</Text>
      </KeyboardAwareScroll>,
    );
    const scroll = v.UNSAFE_getByType(KeyboardAwareScrollView);
    expect(scroll.props.bottomOffset).toBe(KEYBOARD_AWARE_BOTTOM_OFFSET);
    expect(scroll.props.keyboardShouldPersistTaps).toBe("handled");
    expect(scroll.props.contentContainerStyle).toEqual({ gap: 8 });
    expect(v.getByText("field")).toBeTruthy();
  });

  it("lets a screen with a pinned footer ask for more room", () => {
    const v = renderWithTheme(
      <KeyboardAwareScroll
        bottomOffset={110}
        keyboardShouldPersistTaps="never"
      />,
    );
    const scroll = v.UNSAFE_getByType(KeyboardAwareScrollView);
    expect(scroll.props.bottomOffset).toBe(110);
    expect(scroll.props.keyboardShouldPersistTaps).toBe("never");
  });

  it("forwards its ref to the scroll view", () => {
    const ref = createRef<ScrollViewInstance>();
    renderWithTheme(<KeyboardAwareScroll ref={ref} />);
    expect(ref.current).not.toBeNull();
  });

  it("clears a pinned footer by its height plus the usual gap", () => {
    expect(clearFooter(76)).toBe(76 + KEYBOARD_AWARE_BOTTOM_OFFSET);
  });
});
