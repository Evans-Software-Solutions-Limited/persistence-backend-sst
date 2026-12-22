import { describe, expect, it } from "vitest";
import {
  percentile,
  scoreFood,
  scoreRecipe,
  scoreScan,
  summariseFood,
  summariseRecipe,
  summariseScan,
} from "../ai-eval/score";

const food = (kcal: number) => ({ kcal, proteinG: 10, carbsG: 20, fatG: 5 });

describe("percentile", () => {
  it("takes the nearest rank", () => {
    expect(percentile([3, 1, 2], 50)).toBe(2);
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 90)).toBe(9);
    expect(percentile([4, 9], 100)).toBe(9);
    expect(percentile([], 50)).toBeNull();
  });
});

describe("food", () => {
  it("scores the plate total, not each item", () => {
    const score = scoreFood(
      { kcal: 400, proteinG: 26, carbsG: 40, fatG: 10 },
      { foods: [food(150), food(150)], overallConfidence: 0.8 },
    );
    expect(score.kcalError).toBeCloseTo(0.25, 10);
    expect(score.macroErrorG).toBeCloseTo(2, 10);
  });

  it("refuses a case with no true kcal, which would divide by zero", () => {
    expect(() =>
      scoreFood(food(0), { foods: [], overallConfidence: 1 }),
    ).toThrow(/kcal/);
  });

  it("reports confident answers separately", () => {
    const row = (kcalError: number, confidence: number) => ({
      kcalError,
      confidence,
      macroErrorG: 1,
    });
    expect(
      summariseFood([row(0.1, 0.9), row(0.5, 0.3), row(0.9, 0.2)]),
    ).toMatchObject({
      kcalErrorMedian: 0.5,
      kcalErrorP90: 0.9,
      confidentKcalErrorMedian: 0.1,
    });
    expect(summariseFood([row(0.5, 0.1)]).confidentKcalErrorMedian).toBeNull();
  });
});

describe("recipes", () => {
  const truth = {
    servings: 4,
    ingredients: ["red lentil", "onion", "salt"],
    steps: 2,
  };

  it("matches ingredients by their words, and counts invented ones", () => {
    const score = scoreRecipe(truth, {
      servings: 4,
      ingredients: [
        { name: "Dried red lentils" },
        { name: "Onions, diced" },
        { name: "Coconut milk" },
      ],
      steps: ["Boil.", "Serve.", "Eat."],
    });
    expect(score).toEqual({
      ingredientHits: 2,
      ingredientsExpected: 3,
      ingredientsExtra: 1,
      servingsCorrect: true,
      stepCountCorrect: false,
    });
    expect(summariseRecipe([score])).toEqual({
      ingredientRecall: 2 / 3,
      ingredientsExtra: 1,
      servingsCorrect: 1,
      stepCountCorrect: 0,
    });
  });

  it("has no recall to report without cases", () => {
    expect(summariseRecipe([]).ingredientRecall).toBeNull();
  });
});

describe("equipment scan", () => {
  it("separates misses, look-alikes, arguable items and invented ids", () => {
    const names = new Map([
      ["bar", "Barbell"],
      ["bench", "Bench"],
      ["bike", "Exercise Bike"],
      ["cable", "Cable Machine"],
    ]);
    const score = scoreScan(
      {
        present: ["Barbell", "Bench"],
        ambiguous: ["Cable Machine"],
        traps: ["Exercise Bike"],
      },
      ["bar", "bar", "bike", "cable", "made-up", null],
      names,
    );
    expect(score).toEqual({
      hits: 1,
      present: 2,
      falsePositives: 1,
      trapsTripped: 1,
      invalidIds: 1,
    });
    expect(summariseScan([score, score])).toEqual({
      recall: 0.5,
      falsePositives: 2,
      trapsTripped: 2,
      invalidIds: 2,
    });
  });
});
