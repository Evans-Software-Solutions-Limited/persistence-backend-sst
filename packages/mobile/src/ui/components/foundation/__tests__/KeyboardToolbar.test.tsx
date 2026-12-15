import {
  KeyboardController,
  KeyboardToolbar as LibraryKeyboardToolbar,
} from "react-native-keyboard-controller";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { withPlatform } from "../../../../../__tests__/platform-utils";
import { KEYBOARD_AWARE_BOTTOM_OFFSET } from "../KeyboardAwareScroll";
import {
  focusNextInput,
  KEYBOARD_TOOLBAR_BOTTOM_OFFSET,
  KEYBOARD_TOOLBAR_HEIGHT,
  KEYBOARD_TOOLBAR_THEME,
  KeyboardToolbar,
  keyboardToolbarBottomOffset,
  needsKeyboardToolbar,
} from "../KeyboardToolbar";

/**
 * The wrapper is react-native-keyboard-controller's KeyboardToolbar
 * (a View in the library's jest mock, props passed through).
 */
describe("KeyboardToolbar", () => {
  describe("on iOS before 26 (number pads have no return key)", () => {
    const ios18 = <T,>(fn: () => T) =>
      withPlatform({ OS: "ios", Version: "18.5" }, fn);

    it("draws the library toolbar in the app's colours", () =>
      ios18(() => {
        const v = renderWithTheme(<KeyboardToolbar />);
        const bar = v.UNSAFE_getByType(LibraryKeyboardToolbar);
        expect(bar.props.theme).toBe(KEYBOARD_TOOLBAR_THEME);
        expect(KEYBOARD_TOOLBAR_THEME.dark.primary).toBe("#22D3EE");
        expect(KEYBOARD_TOOLBAR_THEME.light).toEqual(
          KEYBOARD_TOOLBAR_THEME.dark,
        );
      }));

    it("passes other props through", () =>
      ios18(() => {
        const v = renderWithTheme(<KeyboardToolbar doneText="Close" />);
        expect(v.UNSAFE_getByType(LibraryKeyboardToolbar).props.doneText).toBe(
          "Close",
        );
      }));

    it("keeps a focused input clear of the bar", () =>
      ios18(() => {
        expect(needsKeyboardToolbar()).toBe(true);
        expect(keyboardToolbarBottomOffset()).toBe(
          KEYBOARD_TOOLBAR_BOTTOM_OFFSET,
        );
        expect(KEYBOARD_TOOLBAR_BOTTOM_OFFSET).toBeGreaterThan(
          KEYBOARD_TOOLBAR_HEIGHT,
        );
      }));

    it("reads a numeric version too", () =>
      withPlatform({ OS: "ios", Version: 17 }, () => {
        expect(needsKeyboardToolbar()).toBe(true);
      }));
  });

  describe("where the OS gives the keyboard its own Next / Done key", () => {
    it.each([
      ["iOS 26", { OS: "ios" as const, Version: "26.0" }],
      ["iOS 27", { OS: "ios" as const, Version: "27.1" }],
      ["Android", { OS: "android" as const, Version: 35 }],
    ])("draws nothing on %s (Brad, 15 Dec: native key)", (_name, platform) =>
      withPlatform(platform, () => {
        expect(needsKeyboardToolbar()).toBe(false);
        const v = renderWithTheme(<KeyboardToolbar />);
        expect(v.UNSAFE_queryByType(LibraryKeyboardToolbar)).toBeNull();
        // No bar to clear: the scroll keeps only the usual gap.
        expect(keyboardToolbarBottomOffset()).toBe(
          KEYBOARD_AWARE_BOTTOM_OFFSET,
        );
      }),
    );

    it("treats an unreadable iOS version as current (no doubled bar)", () =>
      withPlatform({ OS: "ios", Version: "" }, () => {
        expect(needsKeyboardToolbar()).toBe(false);
      }));
  });

  it("focusNextInput moves focus to the next input on screen", () => {
    (KeyboardController.setFocusTo as jest.Mock).mockClear();
    focusNextInput();
    expect(KeyboardController.setFocusTo).toHaveBeenCalledWith("next");
  });
});
