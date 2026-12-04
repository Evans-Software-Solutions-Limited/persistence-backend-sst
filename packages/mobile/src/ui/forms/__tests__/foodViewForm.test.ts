import {
  foodAmountAccepts,
  foodAmountResolver,
  prepareFoodAmount,
} from "../foodViewForm";

describe("food view Amount form (PER-173)", () => {
  it("accepts any amount above 0, with a comma or a point", () => {
    expect(foodAmountAccepts({ amount: "1.25" })).toBe(true);
    expect(foodAmountAccepts({ amount: "0,3" })).toBe(true);
    expect(foodAmountAccepts({ amount: "10000" })).toBe(true);
  });

  it("refuses nothing, zero, too much and text", () => {
    expect(foodAmountAccepts({ amount: "" })).toBe(false);
    expect(foodAmountAccepts({ amount: "0" })).toBe(false);
    expect(foodAmountAccepts({ amount: "10001" })).toBe(false);
    expect(foodAmountAccepts({ amount: "two" })).toBe(false);
  });

  it("prepares the typed text as a number", () => {
    expect(prepareFoodAmount({ amount: "1,5" })).toEqual({ amount: 1.5 });
    expect(prepareFoodAmount({ amount: "" })).toEqual({ amount: null });
  });

  it("gives the schema's message for an empty amount", async () => {
    const result = await foodAmountResolver({ amount: "" }, undefined, {
      fields: {},
      shouldUseNativeValidation: false,
    });
    expect(result.errors.amount?.message).toBe("Enter an amount.");
    const ok = await foodAmountResolver({ amount: "2" }, undefined, {
      fields: {},
      shouldUseNativeValidation: false,
    });
    expect(ok.errors).toEqual({});
  });
});
