import { createRef } from "react";
import { TextInput as RNTextInput, type TextInputInstance } from "react-native";
import * as Gorhom from "@gorhom/bottom-sheet";
import { fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { TextInput } from "../TextInput";

/**
 * gorhom only lifts a sheet for the keyboard when the focused input is its
 * `BottomSheetTextInput`. The foundation input picks that inside a sheet and
 * React Native's input everywhere else.
 */
describe("TextInput (sheet-aware)", () => {
  afterEach(() => jest.restoreAllMocks());

  it("is React Native's input outside a sheet, props and ref passed through", () => {
    const ref = createRef<TextInputInstance>();
    const onChangeText = jest.fn();
    const v = renderWithTheme(
      <TextInput
        ref={ref}
        testID="name"
        value="Ada"
        onChangeText={onChangeText}
      />,
    );
    expect(v.UNSAFE_queryByType(Gorhom.BottomSheetTextInput)).toBeNull();
    const input = v.getByTestId("name");
    expect(input.props.value).toBe("Ada");
    fireEvent.changeText(input, "Grace");
    expect(onChangeText).toHaveBeenCalledWith("Grace");
    expect(ref.current).toBeInstanceOf(RNTextInput);
  });

  it("is gorhom's BottomSheetTextInput inside a sheet", () => {
    jest
      .spyOn(Gorhom, "useBottomSheetInternal")
      .mockReturnValue({} as ReturnType<typeof Gorhom.useBottomSheetInternal>);
    const ref = createRef<TextInputInstance>();
    const v = renderWithTheme(
      <TextInput ref={ref} testID="grams" placeholder="g" />,
    );
    const sheetInput = v.UNSAFE_getByType(Gorhom.BottomSheetTextInput);
    expect(sheetInput.props.placeholder).toBe("g");
    expect(v.getByTestId("grams")).toBeTruthy();
    expect(ref.current).toBeInstanceOf(RNTextInput);
  });
});
