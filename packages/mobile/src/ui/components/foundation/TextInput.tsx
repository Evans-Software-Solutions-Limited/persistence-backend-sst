import {
  BottomSheetTextInput,
  useBottomSheetInternal,
} from "@gorhom/bottom-sheet";
import { forwardRef } from "react";
import {
  TextInput as RNTextInput,
  type TextInputProps as RNTextInputProps,
  type TextInputInstance,
} from "react-native";

/**
 * <TextInput> — the app's one text input. Use it instead of React Native's.
 *
 * Inside a gorhom sheet (our foundation `<BottomSheet>`) it renders gorhom's
 * `BottomSheetTextInput`; everywhere else, React Native's `TextInput`. Every
 * prop and the ref pass straight through, so it is a drop-in replacement.
 *
 * Why: gorhom only moves a sheet for the keyboard when the focused input is a
 * `BottomSheetTextInput`. Its keyboard hook caches the "keyboard shown" event
 * and waits for a target that only `BottomSheetTextInput.onFocus` sets
 * (`useAnimatedKeyboard`), so with a plain `TextInput` the sheet never lifts
 * and the keyboard covers the input. Shared inputs (`Field`, `SearchBar`, the
 * coach-kit fields, …) appear both in sheets and on screens, so the choice has
 * to be made where the input renders, not where it is imported.
 */
export type TextInputProps = RNTextInputProps;
/** The ref type, so `useRef<TextInputInstance>(null)` keeps working after the swap. */
export type TextInput = RNTextInput;

export const TextInput = forwardRef<TextInputInstance, TextInputProps>(
  function TextInput(props, ref) {
    // `true` = unsafe read: null outside a sheet instead of throwing.
    const sheet = useBottomSheetInternal(true);
    if (sheet) {
      return (
        <BottomSheetTextInput
          // gorhom types its ref as RNGH's TextInput, which is RN's TextInput.
          ref={ref as never}
          {...props}
        />
      );
    }
    return <RNTextInput ref={ref} {...props} />;
  },
);
