import { createRef } from "react";
import { Text, View, type ViewInstance } from "react-native";
import { act, fireEvent } from "@testing-library/react-native";
import {
  KeyboardAvoidingView,
  KeyboardEvents,
} from "react-native-keyboard-controller";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { KeyboardAvoider } from "../KeyboardAvoider";

/**
 * The avoider is react-native-keyboard-controller's KeyboardAvoidingView (the
 * jest mock renders it as a View with every prop passed through), defaulting
 * to `padding`, plus the window-shift measurement that keeps it right inside
 * iOS page-sheet modals.
 */
const addListener = KeyboardEvents.addListener as jest.Mock;

type MeasureCb = (x: number, y: number, w: number, h: number) => void;

/** Point every host View's measureInWindow at a fixed window y. */
function measureAt(windowY: number) {
  return jest
    .spyOn(View.prototype as never, "measureInWindow" as never)
    .mockImplementation(((cb: MeasureCb) => cb(0, windowY, 390, 700)) as never);
}

function layout(el: Parameters<typeof fireEvent>[0], y: number) {
  fireEvent(el, "layout", {
    nativeEvent: { layout: { x: 0, y, width: 390, height: 700 } },
  });
}

describe("KeyboardAvoider", () => {
  afterEach(() => jest.restoreAllMocks());

  it("renders the keyboard-controller view, padding by default", () => {
    const v = renderWithTheme(
      <KeyboardAvoider style={{ flex: 1 }} testID="kav">
        <Text>child</Text>
      </KeyboardAvoider>,
    );
    const kav = v.UNSAFE_getByType(KeyboardAvoidingView);
    expect(kav.props.behavior).toBe("padding");
    expect(kav.props.keyboardVerticalOffset).toBe(0);
    expect(kav.props.style).toEqual({ flex: 1 });
    expect(v.getByText("child")).toBeTruthy();
  });

  it("lets a screen choose another behavior and an extra offset", () => {
    const v = renderWithTheme(
      <KeyboardAvoider behavior="height" keyboardVerticalOffset={-34} />,
    );
    const kav = v.UNSAFE_getByType(KeyboardAvoidingView);
    expect(kav.props.behavior).toBe("height");
    expect(kav.props.keyboardVerticalOffset).toBe(-34);
  });

  it("adds how far its parent sits down the window (a page-sheet modal)", () => {
    // The view is 10pt into its parent; the parent is a page sheet that
    // starts 54pt down the window, so the view is really at 64.
    measureAt(64);
    const onLayout = jest.fn();
    const v = renderWithTheme(
      <KeyboardAvoider
        testID="kav"
        keyboardVerticalOffset={-20}
        onLayout={onLayout}
      />,
    );
    layout(v.getByTestId("kav"), 10);
    const kav = v.UNSAFE_getByType(KeyboardAvoidingView);
    expect(kav.props.keyboardVerticalOffset).toBe(54 - 20);
    expect(onLayout).toHaveBeenCalledTimes(1);
  });

  it("re-measures when the keyboard is about to show", () => {
    const spy = measureAt(0);
    const v = renderWithTheme(<KeyboardAvoider testID="kav" />);
    layout(v.getByTestId("kav"), 0);
    expect(
      v.UNSAFE_getByType(KeyboardAvoidingView).props.keyboardVerticalOffset,
    ).toBe(0);

    // The modal finished sliding in after the first layout.
    spy.mockImplementation(((cb: MeasureCb) => cb(0, 48, 390, 700)) as never);
    const call = addListener.mock.calls.findLast(
      ([event]) => event === "keyboardWillShow",
    );
    expect(call).toBeDefined();
    act(() => {
      call![1]();
    });
    expect(
      v.UNSAFE_getByType(KeyboardAvoidingView).props.keyboardVerticalOffset,
    ).toBe(48);
  });

  it("ignores a measurement that is not a number", () => {
    measureAt(Number.NaN);
    const v = renderWithTheme(<KeyboardAvoider testID="kav" />);
    layout(v.getByTestId("kav"), 0);
    expect(
      v.UNSAFE_getByType(KeyboardAvoidingView).props.keyboardVerticalOffset,
    ).toBe(0);
  });

  it("stops listening for the keyboard on unmount", () => {
    const remove = jest.fn();
    addListener.mockReturnValueOnce({ remove });
    const v = renderWithTheme(<KeyboardAvoider />);
    v.unmount();
    expect(remove).toHaveBeenCalled();
  });

  it("forwards its ref to the view (object and callback refs)", () => {
    const objectRef = createRef<ViewInstance>();
    renderWithTheme(<KeyboardAvoider ref={objectRef} />);
    expect(objectRef.current).not.toBeNull();

    const callbackRef = jest.fn();
    renderWithTheme(<KeyboardAvoider ref={callbackRef} />);
    expect(callbackRef).toHaveBeenCalledWith(expect.anything());
  });
});
