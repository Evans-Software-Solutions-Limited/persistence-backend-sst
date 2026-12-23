import { parseTypedInteger, parseTypedNumber } from "../typed-number";
import { weightInputToKg } from "../units";

it("reads a comma or a point as the decimal mark", () => {
  expect(parseTypedNumber("82,5")).toBe(82.5);
  expect(parseTypedNumber("82.5")).toBe(82.5);
  expect(weightInputToKg("82,5", "kg")).toBe(82.5);
});

it("never turns 1,000 into 1", () => {
  expect(parseTypedNumber("1,000")).toBe(1000);
  expect(parseTypedInteger("1,000")).toBe(1000);
  expect(weightInputToKg("1,000", "kg")).toBe(1000);
});

it("reads no number out of anything else", () => {
  for (const text of ["", "abc", "8x", "1,2,3"]) {
    expect(parseTypedNumber(text)).toBeNull();
    expect(parseTypedInteger(text)).toBeNull();
  }
});
