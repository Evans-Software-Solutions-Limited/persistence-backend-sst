import { useState } from "react";
import { editTypedNumber, parseTypedNumber } from "@/shared/utils/typed-number";

const show = (value: number | null) => (value === null ? "" : String(value));

/**
 * The text of a field whose value is a number. Showing `String(value)` alone
 * rewrites the field on each keystroke, so the mark in "82,5" is lost as soon
 * as it is typed. This keeps the typed text while it still means the value,
 * and shows the value when it is changed from outside.
 */
export function useNumberText(
  value: number | null,
  onChange: (value: number | null) => void,
): { text: string; onChangeText: (text: string) => void } {
  const [typed, setTyped] = useState(() => show(value));
  return {
    text: parseTypedNumber(typed) === value ? typed : show(value),
    onChangeText: (text) => {
      const next = editTypedNumber(text);
      if (!next) return;
      setTyped(next.text);
      onChange(next.value);
    },
  };
}
