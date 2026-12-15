import type { AiDraftItem } from "@/ui/presenters/AiDraftConfirmPresenter";
import {
  AMOUNT_MULTIPLES,
  amountChoices,
  amountPreview,
  amountUnits,
  editedAmount,
  openAmountEdit,
  pickAmountMultiple,
  switchAmountUnit,
} from "../aiDraftAmount";

const steak = (over: Partial<AiDraftItem> = {}): AiDraftItem => ({
  name: "Steak",
  quantity: 2,
  unit: "slice",
  estimatedGrams: 120,
  kcal: 300,
  proteinG: 30,
  carbsG: 0,
  fatG: 20,
  confidence: 0.65,
  on: true,
  ...over,
});

describe("amountUnits", () => {
  it("grams, plus the AI's own serving when it gave a count and grams", () => {
    expect(amountUnits(steak())).toEqual([
      { key: "base", label: "g", perUnit: 1 },
      { key: "serving", label: "slice", perUnit: 60 },
    ]);
  });

  it("only grams when the AI's unit is grams, or there's no count", () => {
    expect(amountUnits(steak({ unit: "g", quantity: 120 }))).toHaveLength(1);
    expect(amountUnits(steak({ quantity: 0 }))).toHaveLength(1);
    expect(amountUnits(steak({ unit: " " }))).toHaveLength(1);
  });

  it("a counted item (no grams) or fixed kcal: just its own unit", () => {
    expect(
      amountUnits(steak({ estimatedGrams: 0, byQuantity: true, unit: "cup" })),
    ).toEqual([{ key: "base", label: "cup", perUnit: 1 }]);
    expect(
      amountUnits(steak({ estimatedGrams: 0, quantity: 0, fixedKcal: true })),
    ).toEqual([{ key: "base", label: "g", perUnit: 1 }]);
  });

  it("a chosen food: its unit, plus its own serving when it has one", () => {
    expect(
      amountUnits(steak({ foodId: "f", portionUnit: "g", foodServing: 240 })),
    ).toEqual([
      { key: "base", label: "g", perUnit: 1 },
      { key: "serving", label: "serving", perUnit: 240 },
    ]);
    expect(amountUnits(steak({ foodId: "f", portionUnit: "slice" }))).toEqual([
      { key: "base", label: "slice", perUnit: 1 },
    ]);
  });
});

describe("the editor's amount", () => {
  it("opens on the row's amount in its own unit", () => {
    expect(openAmountEdit(3, steak({ estimatedGrams: 90 }))).toEqual({
      index: 3,
      unitKey: "base",
      text: "90",
    });
  });

  it("reads the typed text in the chosen unit; not a number is null", () => {
    const b = steak();
    expect(editedAmount(b, { index: 0, unitKey: "base", text: "150" })).toBe(
      150,
    );
    expect(editedAmount(b, { index: 0, unitKey: "serving", text: "1.5" })).toBe(
      90,
    );
    expect(editedAmount(b, { index: 0, unitKey: "base", text: "" })).toBeNull();
    // An unknown unit reads as the row's own.
    expect(editedAmount(b, { index: 0, unitKey: "x", text: "7" })).toBe(7);
  });

  it("switching unit keeps the same amount of food", () => {
    const b = steak();
    const e = { index: 0, unitKey: "base", text: "180" };
    const inSlices = switchAmountUnit(b, e, "serving");
    expect(inSlices).toEqual({ index: 0, unitKey: "serving", text: "3" });
    expect(switchAmountUnit(b, inSlices, "base").text).toBe("180");
    // Nothing typed: the text stays.
    expect(switchAmountUnit(b, { ...e, text: "" }, "serving")).toMatchObject({
      unitKey: "serving",
      text: "",
    });
  });

  it("quick choices are multiples of the estimate, in the unit typed", () => {
    const b = steak();
    expect(AMOUNT_MULTIPLES.map((m) => m.label)).toEqual([
      "½×",
      "1×",
      "1½×",
      "2×",
    ]);
    const e = { index: 0, unitKey: "base", text: "120" };
    expect(pickAmountMultiple(b, e, 1.5).text).toBe("180");
    expect(pickAmountMultiple(b, { ...e, unitKey: "serving" }, 0.5).text).toBe(
      "1",
    );
    expect(amountChoices(b, e).map((c) => c.on)).toEqual([
      false,
      true,
      false,
      false,
    ]);
    expect(amountChoices(b, { ...e, text: "" }).some((c) => c.on)).toBe(false);
  });

  it("previews the row at the typed amount; empty is 0", () => {
    const b = steak();
    expect(
      amountPreview(b, { index: 0, unitKey: "base", text: "60" }),
    ).toMatchObject({ estimatedGrams: 60, kcal: 150, fatG: 10 });
    expect(
      amountPreview(b, { index: 0, unitKey: "base", text: "" }),
    ).toMatchObject({ kcal: 0, on: false });
  });
});
