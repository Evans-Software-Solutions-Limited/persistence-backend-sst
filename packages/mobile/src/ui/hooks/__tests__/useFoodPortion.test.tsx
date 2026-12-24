import { act, renderHook, waitFor } from "@testing-library/react-native";
import { foodBasis, type FoodBasis } from "@/domain/services/foodView.service";
import { setCurrentLanguage } from "@persistence/i18n";
import { countLabel, foodViewFields, useFoodPortion } from "../useFoodPortion";

const bagel: FoodBasis = foodBasis({
  kcal: 184,
  proteinG: 7.1,
  carbsG: 36.8,
  fatG: 1,
  servingSize: 85,
  servingUnit: "g",
  servingQuantity: null,
});

describe("useFoodPortion", () => {
  it("shows nothing without a food", () => {
    const { result } = renderHook(() => useFoodPortion(null));
    expect(result.current.portion).toEqual({
      servings: 0,
      macros: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
      grams: null,
    });
    // Switching serving with no food does nothing.
    act(() => result.current.setServing("1"));
    expect(result.current.servingKey).toBe("own");
  });

  it("resets to an entry's serving and amount", async () => {
    const { result } = renderHook(() => useFoodPortion(bagel));
    act(() => result.current.reset("own", 1.25));
    await waitFor(() => expect(result.current.amountText).toBe("1.25"));
    expect(result.current.portion.grams).toBeCloseTo(106.25);
    expect(result.current.valid).toBe(true);
  });

  it("keeps the serving but not the amount when the amount is empty", async () => {
    const { result } = renderHook(() => useFoodPortion(bagel));
    act(() => result.current.setAmountText(""));
    act(() => result.current.setServing("1"));
    await waitFor(() => expect(result.current.servingKey).toBe("1"));
    expect(result.current.amountText).toBe("");
    expect(result.current.valid).toBe(false);
  });

  it("submits only an accepted amount", async () => {
    const { result } = renderHook(() => useFoodPortion(bagel));
    const onValid = jest.fn();
    await act(async () => {
      result.current.submit(onValid);
    });
    await waitFor(() => expect(onValid).toHaveBeenCalledTimes(1));
    expect(onValid.mock.calls[0][0].servings).toBe(1);

    act(() => result.current.setAmountText("0"));
    await act(async () => {
      result.current.submit(onValid);
    });
    expect(onValid).toHaveBeenCalledTimes(1);
  });
});

describe("foodViewFields", () => {
  it("labels a counted serving's facts by count", () => {
    const slices = foodBasis({
      kcal: 80,
      proteinG: 3,
      carbsG: 15,
      fatG: 1,
      servingSize: 1,
      servingUnit: "slice",
      servingQuantity: null,
    });
    const { result } = renderHook(() => useFoodPortion(slices));
    act(() => result.current.setAmountText("2"));
    const f = foodViewFields(slices, result.current);
    expect(f.weightLabel).toBeNull();
    expect(f.factsFor).toBe("2 slices");
    expect(f.per100).toBeNull();
    expect(f.chips.find((c) => c.value === 2)?.on).toBe(true);
    expect(f.chips.find((c) => c.value === 1)?.label).toBe("1 slice");
  });
});

describe("countLabel", () => {
  it.each([
    [1, "1 portion", "1 portion"],
    [1.25, "1 portion", "1.25 portions"],
    [2, "1 glass", "2 glasses"],
    [3, "1 chips", "3 chips"],
    [2, "2 slices", "2 × 2 slices"],
  ])("%p of %p reads %p", (amount, label, out) => {
    expect(countLabel(amount, label)).toBe(out);
  });
});

describe("countLabel in German", () => {
  beforeEach(() => setCurrentLanguage("de"));
  afterEach(() => setCurrentLanguage("en"));

  it.each([
    [1, "1 Portion", "1 Portion"],
    [2, "1 Portion", "2 Portionen"],
    [1.25, "1 serving", "1,25 Portionen"],
    // Food data keeps its own word, with no English "s".
    [2, "1 Scheibe", "2 Scheibe"],
  ])("%s of %s is %s", (amount, label, out) => {
    expect(countLabel(amount, label)).toBe(out);
  });
});
