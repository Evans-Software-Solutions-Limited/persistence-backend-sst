import {
  KeyboardController,
  KeyboardToolbar as LibraryKeyboardToolbar,
} from "react-native-keyboard-controller";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import {
  focusNextInput,
  KEYBOARD_TOOLBAR_BOTTOM_OFFSET,
  KEYBOARD_TOOLBAR_HEIGHT,
  KEYBOARD_TOOLBAR_THEME,
  KeyboardToolbar,
} from "../KeyboardToolbar";

/**
 * The wrapper is react-native-keyboard-controller's KeyboardToolbar
 * (a View in the library's jest mock, props passed through).
 */
describe("KeyboardToolbar", () => {
  it("draws the library toolbar in the app's colours", () => {
    const v = renderWithTheme(<KeyboardToolbar />);
    const bar = v.UNSAFE_getByType(LibraryKeyboardToolbar);
    expect(bar.props.theme).toBe(KEYBOARD_TOOLBAR_THEME);
    expect(KEYBOARD_TOOLBAR_THEME.dark.primary).toBe("#22D3EE");
    expect(KEYBOARD_TOOLBAR_THEME.light).toEqual(KEYBOARD_TOOLBAR_THEME.dark);
  });

  it("passes other props through", () => {
    const v = renderWithTheme(<KeyboardToolbar doneText="Close" />);
    expect(v.UNSAFE_getByType(LibraryKeyboardToolbar).props.doneText).toBe(
      "Close",
    );
  });

  it("keeps a focused input clear of the bar", () => {
    expect(KEYBOARD_TOOLBAR_BOTTOM_OFFSET).toBeGreaterThan(
      KEYBOARD_TOOLBAR_HEIGHT,
    );
  });

  it("focusNextInput moves focus to the next input on screen", () => {
    (KeyboardController.setFocusTo as jest.Mock).mockClear();
    focusNextInput();
    expect(KeyboardController.setFocusTo).toHaveBeenCalledWith("next");
  });
});
