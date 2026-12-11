import { describe, expect, it } from "vitest";
import { itemServingAmount } from "../itemAmount";

describe("itemServingAmount", () => {
  it("gives a food its own serving as an amount", () => {
    expect(
      itemServingAmount({
        kind: "food",
        servingLabel: "170 g",
        servingQuantity: 170,
        servingUnit: "g",
      }),
    ).toEqual({
      servingQuantity: 170,
      servingUnit: "g",
      servingLabel: "170 g",
    });
  });

  it("gives a recipe one serving and a saved meal one portion", () => {
    expect(
      itemServingAmount({ kind: "recipe", servingLabel: "1 serving" }),
    ).toEqual({
      servingQuantity: 1,
      servingUnit: "serving",
      servingLabel: "1 serving",
    });
    expect(
      itemServingAmount({ kind: "meal", servingLabel: "1 portion" }),
    ).toEqual({
      servingQuantity: 1,
      servingUnit: "portion",
      servingLabel: "1 portion",
    });
  });

  it("falls back to one serving when a food's amount is unusable", () => {
    for (const bad of [
      { servingQuantity: 0, servingUnit: "g" },
      { servingQuantity: Number.NaN, servingUnit: "g" },
      { servingQuantity: 100, servingUnit: "" },
    ]) {
      expect(
        itemServingAmount({ kind: "food", servingLabel: "100 g", ...bad }),
      ).toEqual({
        servingQuantity: 1,
        servingUnit: "serving",
        servingLabel: "100 g",
      });
    }
  });
});
