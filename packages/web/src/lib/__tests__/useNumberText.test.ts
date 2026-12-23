import { describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useState } from "react";
import { useNumberText } from "../useNumberText";

const field = (initial: number | null) =>
  renderHook(() => {
    const [value, setValue] = useState(initial);
    return { ...useNumberText(value, setValue), value, setValue };
  });

describe("useNumberText", () => {
  it("keeps the comma while 82,5 is typed", () => {
    const { result } = field(null);
    for (const text of ["8", "82", "82,", "82,5"]) {
      act(() => result.current.onChangeText(text));
      expect(result.current.text).toBe(text);
    }
    expect(result.current.value).toBe(82.5);
  });

  it("reads 1,000 as a thousand and shows what was typed", () => {
    const { result } = field(null);
    act(() => result.current.onChangeText("1,000"));
    expect(result.current).toMatchObject({ text: "1,000", value: 1000 });
  });

  it("ignores a keystroke that breaks the number", () => {
    const { result } = field(82.5);
    act(() => result.current.onChangeText("82.5."));
    expect(result.current).toMatchObject({ text: "82.5", value: 82.5 });
  });

  it("clears to null, and follows a value set from outside", () => {
    const { result } = field(5);
    act(() => result.current.onChangeText(""));
    expect(result.current).toMatchObject({ text: "", value: null });
    act(() => result.current.setValue(12));
    expect(result.current.text).toBe("12");
  });
});
