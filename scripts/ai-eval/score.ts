/**
 * Scoring for the old-versus-new model evals (PER-104). Pure, so the numbers a
 * switch is decided on are unit-tested. `run.ts` makes the calls.
 */

export type Macros = {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
};

/** Nearest-rank percentile. Null for an empty list. */
export function percentile(
  values: readonly number[],
  p: number,
): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)];
}

/** Words that carry meaning, singular, for matching free-text names. */
function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((word) => word.length > 2)
    .map((word) => word.replace(/s$/, ""));
}

/** `found` names `wanted` when it contains every one of its words. */
function names(found: string, wanted: string): boolean {
  const have = new Set(tokens(found));
  const want = tokens(wanted);
  return want.length > 0 && want.every((word) => have.has(word));
}

export type FoodScore = {
  /** Absolute kcal error as a share of the true kcal. */
  kcalError: number;
  /** Mean absolute error over protein, carbs and fat, in grams. */
  macroErrorG: number;
  confidence: number;
};

export function scoreFood(
  truth: Macros,
  estimate: { foods: readonly Macros[]; overallConfidence: number },
): FoodScore {
  if (!(truth.kcal > 0)) throw new Error("a case needs a true kcal above 0");
  const total = (key: keyof Macros) =>
    estimate.foods.reduce((sum, food) => sum + food[key], 0);
  const macros = ["proteinG", "carbsG", "fatG"] as const;
  return {
    kcalError: Math.abs(total("kcal") - truth.kcal) / truth.kcal,
    macroErrorG:
      macros.reduce((sum, key) => sum + Math.abs(total(key) - truth[key]), 0) /
      macros.length,
    confidence: estimate.overallConfidence,
  };
}

/** The July 2026 eval's measures, so new results compare with that table. */
export function summariseFood(scores: readonly FoodScore[]) {
  const errors = scores.map((s) => s.kcalError);
  return {
    kcalErrorMedian: percentile(errors, 50),
    kcalErrorP90: percentile(errors, 90),
    macroErrorMedianG: percentile(
      scores.map((s) => s.macroErrorG),
      50,
    ),
    // The app pre-ticks items at 0.7, so confident answers must be better ones.
    confidentKcalErrorMedian: percentile(
      scores.filter((s) => s.confidence >= 0.7).map((s) => s.kcalError),
      50,
    ),
  };
}

export type RecipeTruth = {
  servings: number | null;
  ingredients: readonly string[];
  steps: number;
};

export type RecipeScore = {
  ingredientHits: number;
  ingredientsExpected: number;
  ingredientsExtra: number;
  servingsCorrect: boolean;
  stepCountCorrect: boolean;
};

export function scoreRecipe(
  truth: RecipeTruth,
  recipe: {
    servings: number | null;
    ingredients: ReadonlyArray<{ name: string }>;
    steps: readonly string[];
  },
): RecipeScore {
  const found = recipe.ingredients.map((i) => i.name);
  return {
    ingredientHits: truth.ingredients.filter((wanted) =>
      found.some((name) => names(name, wanted)),
    ).length,
    ingredientsExpected: truth.ingredients.length,
    ingredientsExtra: found.filter(
      (name) => !truth.ingredients.some((wanted) => names(name, wanted)),
    ).length,
    servingsCorrect: recipe.servings === truth.servings,
    stepCountCorrect: recipe.steps.length === truth.steps,
  };
}

const share = (part: number, whole: number) =>
  whole === 0 ? null : part / whole;
const sum = <T>(rows: readonly T[], pick: (row: T) => number) =>
  rows.reduce((total, row) => total + pick(row), 0);

export function summariseRecipe(scores: readonly RecipeScore[]) {
  return {
    ingredientRecall: share(
      sum(scores, (s) => s.ingredientHits),
      sum(scores, (s) => s.ingredientsExpected),
    ),
    ingredientsExtra: sum(scores, (s) => s.ingredientsExtra),
    servingsCorrect: share(
      scores.filter((s) => s.servingsCorrect).length,
      scores.length,
    ),
    stepCountCorrect: share(
      scores.filter((s) => s.stepCountCorrect).length,
      scores.length,
    ),
  };
}

export type ScanTruth = {
  present: readonly string[];
  /** Arguable either way: neither a hit nor a false positive. */
  ambiguous: readonly string[];
  /** Look-alikes. Reporting one is the interesting kind of false positive. */
  traps: readonly string[];
};

export type ScanScore = {
  hits: number;
  present: number;
  falsePositives: number;
  trapsTripped: number;
  invalidIds: number;
};

export function scoreScan(
  truth: ScanTruth,
  detectedIds: ReadonlyArray<string | null>,
  nameById: ReadonlyMap<string, string>,
): ScanScore {
  const ids = detectedIds.filter((id): id is string => id !== null);
  const detected = new Set(ids.flatMap((id) => nameById.get(id) ?? []));
  const wrong = [...detected].filter(
    (name) => !truth.present.includes(name) && !truth.ambiguous.includes(name),
  );
  return {
    hits: truth.present.filter((name) => detected.has(name)).length,
    present: truth.present.length,
    falsePositives: wrong.length,
    trapsTripped: wrong.filter((name) => truth.traps.includes(name)).length,
    invalidIds: ids.filter((id) => !nameById.has(id)).length,
  };
}

export function summariseScan(scores: readonly ScanScore[]) {
  return {
    recall: share(
      sum(scores, (s) => s.hits),
      sum(scores, (s) => s.present),
    ),
    falsePositives: sum(scores, (s) => s.falsePositives),
    trapsTripped: sum(scores, (s) => s.trapsTripped),
    invalidIds: sum(scores, (s) => s.invalidIds),
  };
}
