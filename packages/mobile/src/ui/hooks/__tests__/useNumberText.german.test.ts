import { setCurrentLanguage } from "@persistence/i18n";
import { act, renderHook } from "@testing-library/react-native";
import { useState } from "react";
import { parseTypedNumber } from "@/shared/utils/typed-number";
import { useNumberText } from "../useNumberText";

const field = (initial: number | null) =>
  renderHook(() => {
    const [value, setValue] = useState(initial);
    const [, setOther] = useState(0);
    return { ...useNumberText(value, setValue), value, setValue, setOther };
  });

afterEach(() => setCurrentLanguage("en"));

describe("useNumberText in German", () => {
  it.each([
    [1.125, "1,125"],
    [82.5, "82,5"],
    [-2.75, "-2,75"],
    [1240, "1240"],
    [null, ""],
  ])("opens %s as %s and keeps it through another edit", (value, text) => {
    setCurrentLanguage("de");
    const { result } = field(value);
    expect(result.current.text).toBe(text);
    act(() => result.current.setOther(1));
    expect(result.current).toMatchObject({ text, value });
    // What a form that saves the field's own text would store.
    expect(parseTypedNumber(result.current.text)).toBe(value);
    act(() => result.current.onChangeText(result.current.text));
    expect(result.current.value).toBe(value);
  });

  it.each([
    [1.125, "1.125"],
    [82.5, "82.5"],
    [-2.75, "-2.75"],
    [null, ""],
  ])("opens %s as %s in English, as before", (value, text) => {
    expect(field(value).result.current.text).toBe(text);
  });

  it("keeps the value when the language changes in an open field", () => {
    const { result } = field(1.125);
    act(() => setCurrentLanguage("de"));
    act(() => result.current.setOther(1));
    expect(result.current).toMatchObject({ text: "1,125", value: 1.125 });
  });
});
