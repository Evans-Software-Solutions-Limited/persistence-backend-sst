import { editTypedNumber, parseTypedNumber } from "./parseNumber";

describe("parseTypedNumber", () => {
  it.each([
    ["82,5", 82.5],
    ["82.5", 82.5],
    [" 82,5 ", 82.5],
    ["82,", 82],
    ["82.", 82],
    [",5", 0.5],
    ["0,125", 0.125],
    ["0.125", 0.125],
    ["-2,5", -2.5],
    ["1000", 1000],
    ["1,000.5", 1000.5],
    ["1.000,5", 1000.5],
    ["12,345,678", 12345678],
    ["12.345.678", 12345678],
    ["1234,567", 1234.567],
    ["007", 7],
  ])("reads %j the same in both languages", (text, value) => {
    expect(parseTypedNumber(text, "en")).toBe(value);
    expect(parseTypedNumber(text, "de")).toBe(value);
  });

  it("reads one separator before three digits as the language does", () => {
    expect(parseTypedNumber("1,000")).toBe(1000);
    expect(parseTypedNumber("1,000", "en")).toBe(1000);
    expect(parseTypedNumber("1.000", "en")).toBe(1);
    expect(parseTypedNumber("1.000", "de")).toBe(1000);
    expect(parseTypedNumber("1,000", "de")).toBe(1);
  });

  it.each([
    "",
    "  ",
    ",",
    ".",
    "-",
    "abc",
    "82kg",
    "1 000",
    "1e3",
    "1,2,3",
    "1.2.3",
    "0,000,000",
    "1,00.5",
    "1,000.5.5",
    "5-2",
  ])("refuses %j rather than reading part of it", (text) => {
    expect(parseTypedNumber(text, "en")).toBeNull();
    expect(parseTypedNumber(text, "de")).toBeNull();
  });

  it("refuses a number too large to hold", () => {
    expect(parseTypedNumber("9".repeat(400))).toBeNull();
  });
});

describe("editTypedNumber", () => {
  it("keeps the typed text beside what it means", () => {
    expect(editTypedNumber("82,")).toEqual({ text: "82,", value: 82 });
    expect(editTypedNumber("82,5")).toEqual({ text: "82,5", value: 82.5 });
    expect(editTypedNumber("1.000", "de")).toEqual({
      text: "1.000",
      value: 1000,
    });
  });

  it("allows the start of a number", () => {
    for (const text of ["", ",", ".", "-", "-,"])
      expect(editTypedNumber(text)).toEqual({ text, value: null });
  });

  it("ignores a keystroke that breaks the number", () => {
    expect(editTypedNumber("1,2,")).toBeNull();
    expect(editTypedNumber("82.5x")).toBeNull();
  });

  it("clears the field for text with no digits", () => {
    expect(editTypedNumber("abc")).toEqual({ text: "", value: null });
  });
});
