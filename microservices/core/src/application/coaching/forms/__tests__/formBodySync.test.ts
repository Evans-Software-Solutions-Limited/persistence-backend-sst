import { describe, expect, it } from "vitest";
import { formWeightAnswer, weightUnitOf } from "../formBodySync";
import type { Question } from "../questions";

const weightQ = (over: Partial<Question> = {}): Question => ({
  id: "w",
  type: "number",
  prompt: "Weight",
  required: false,
  prefill: "weight",
  ...over,
});

describe("weightUnitOf", () => {
  it("reads kg (or no unit) and lb, and nothing else", () => {
    expect(weightUnitOf(weightQ())).toBe("kg");
    expect(weightUnitOf(weightQ({ unit: " KG " }))).toBe("kg");
    expect(weightUnitOf(weightQ({ unit: "lbs" }))).toBe("lb");
    expect(weightUnitOf(weightQ({ unit: "st" }))).toBeNull();
  });
});

describe("formWeightAnswer", () => {
  it("takes the first answered weight question, as kg", () => {
    const questions = [
      weightQ({ id: "a" }),
      weightQ({ id: "b", unit: "lb" }),
      weightQ({ id: "c" }),
    ];
    expect(formWeightAnswer(questions, { b: 200, c: 90 })).toEqual({
      questionId: "b",
      kg: 90.72,
      answer: 200,
      unit: "lb",
    });
  });

  it("skips non-weight questions, non-numbers and weights the column can't hold", () => {
    expect(
      formWeightAnswer(
        [
          weightQ({ id: "steps", prefill: "steps" }),
          weightQ({ id: "plain", prefill: undefined }),
        ],
        { steps: 80, plain: 80 },
      ),
    ).toBeNull();
    expect(formWeightAnswer([weightQ()], { w: "80" })).toBeNull();
    expect(formWeightAnswer([weightQ()], { w: Number.NaN })).toBeNull();
    expect(formWeightAnswer([weightQ()], { w: 0 })).toBeNull();
    expect(formWeightAnswer([weightQ()], { w: 1000 })).toBeNull();
    expect(formWeightAnswer([weightQ()], { w: 999.99 })?.kg).toBe(999.99);
  });
});
