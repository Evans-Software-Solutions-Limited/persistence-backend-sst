import { act, renderHook } from "@testing-library/react";
import { setCurrentLanguage } from "@persistence/i18n";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { displayLocale, fixedNumber, plainNumber } from "../locale";
import { editTypedNumber, parseTypedNumber } from "../typedNumber";
import { useNumberText } from "../useNumberText";
import { useRewriteNumbers } from "../useRewriteNumbers";

afterEach(() => act(() => setCurrentLanguage("en")));

const VALUES = [0, 7, 2.5, 1.125, -0.75, 82.5, 1000, 12345.678, 0.1 + 0.2];

describe("numbers in the language on screen (PER-246)", () => {
  it.each(["en", "de"] as const)("reads back what it writes in %s", (lang) => {
    setCurrentLanguage(lang);
    for (const value of VALUES)
      expect(parseTypedNumber(plainNumber(value))).toBe(value);
  });

  it("writes and reads English exactly as before", () => {
    for (const value of [...VALUES, Number.NaN, Infinity])
      expect(plainNumber(value)).toBe(String(value));
    expect(fixedNumber(82.46, 1)).toBe("82.5");
    expect(displayLocale("en-GB")).toBe("en-GB");
    expect(displayLocale()).toBeUndefined();
    expect(parseTypedNumber("1,000")).toBe(1000);
    expect(parseTypedNumber("1.125")).toBe(1.125);
  });

  it("writes and reads German", () => {
    setCurrentLanguage("de");
    expect(plainNumber(1.125)).toBe("1,125");
    expect(plainNumber(12345.5)).toBe("12345,5");
    expect(plainNumber(Number.NaN)).toBe("NaN");
    expect(fixedNumber(1234, 1)).toBe("1234,0");
    expect(displayLocale("en-GB")).toBe("de-DE");
    expect(parseTypedNumber("1.125")).toBe(1125);
    expect(parseTypedNumber("82,5")).toBe(82.5);
    expect(editTypedNumber("1.000")).toEqual({ text: "1.000", value: 1000 });
  });
});

describe("useNumberText in German", () => {
  const field = (initial: number | null) =>
    renderHook(() => {
      const [value, setValue] = useState(initial);
      return { ...useNumberText(value, setValue), value };
    });

  it("opens 1.125 as 1,125 and keeps its value", () => {
    setCurrentLanguage("de");
    const { result } = field(1.125);
    expect(result.current.text).toBe("1,125");
    act(() => result.current.onChangeText(result.current.text));
    expect(result.current).toMatchObject({ text: "1,125", value: 1.125 });
  });

  it("rewrites an open field when the language changes", () => {
    const { result } = field(1.125);
    expect(result.current.text).toBe("1.125");
    act(() => setCurrentLanguage("de"));
    expect(result.current).toMatchObject({ text: "1,125", value: 1.125 });
  });
});

describe("useRewriteNumbers", () => {
  it("passes each number over once per change, and leaves other text", () => {
    const seen = vi.fn();
    const typed = ["1.125", "1,000", "2.", "", "two"];
    let texts = typed;
    const { rerender } = renderHook(() =>
      useRewriteNumbers((inNewLanguage) => {
        texts = texts.map(inNewLanguage);
        seen();
      }),
    );
    rerender();
    expect(seen).not.toHaveBeenCalled();
    act(() => setCurrentLanguage("de"));
    expect(texts).toEqual(["1,125", "1000", "2", "", "two"]);
    act(() => setCurrentLanguage("en"));
    expect(texts).toEqual(["1.125", "1000", "2", "", "two"]);
    expect(seen).toHaveBeenCalledTimes(2);
  });
});
