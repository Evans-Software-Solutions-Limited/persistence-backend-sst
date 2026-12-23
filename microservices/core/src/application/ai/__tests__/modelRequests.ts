import type { Language } from "@persistence/i18n";
import { selectSubstitutes } from "../../loadout/engine/remapModel";
import { scanEquipmentFromPhoto } from "../../loadout/scan/equipmentScanModel";
import { composeDayPlan } from "../../nutrition/mealprint/ai/planModel";
import { composeSuggestions } from "../../nutrition/mealprint/ai/suggestModel";
import {
  estimateFromPhoto,
  estimateFromText,
} from "../../nutrition/services/aiEstimation";
import {
  estimateFoodMacros,
  estimateRecipeMacros,
  extractRecipeFromPhoto,
} from "../../nutrition/services/recipeExtraction";
import { extractRecipeFromText } from "../../recipes/services/aiRecipeFromText";
import { generateClientSummary } from "../../trainers/services/clientSummaryAi";

/**
 * PER-246: every request the server sends to a model, with fixed input.
 * `fixtures/englishRequests.json` holds them as they were before answers could
 * be in another language.
 */

const IMAGE = { imageBase64: "AAAA", mediaType: "image/jpeg" as const };
const MACROS = { kcal: 640, proteinG: 45, carbsG: 60, fatG: 20 };
const CANDIDATE = {
  kind: "food",
  id: "c1",
  name: "Greek yogurt",
  ...MACROS,
  servingLabel: "170 g",
  servingBasis: "declared",
  maxServings: 2,
  allergenTags: [],
  categoryTags: [],
  isOwn: false,
};
const MEAL = {
  steer: "something warm",
  candidates: [CANDIDATE] as never,
  dietaryPatterns: ["vegetarian"],
  avoidAllergens: ["nuts"],
  avoidFoods: ["olives"],
  likedFoods: ["oats"],
  notWantedMeals: [{ name: "Porridge", ingredients: ["Oats"] }],
  effortLevel: "balanced",
  locale: "en-GB",
};
const SUGGEST = {
  ...MEAL,
  shape: "either" as const,
  remaining: MACROS,
  maxMealKcal: 620,
  maxCheatMealKcal: 1500,
};
const exercise = (id: string) => ({
  id,
  name: id,
  category: "strength",
  difficultyLevel: "intermediate",
  movementType: null,
  primaryMuscles: ["m"],
  secondaryMuscles: [],
  equipmentRequired: ["e"],
  thumbnailUrl: null,
});
const REMAP = {
  workoutName: "Upper",
  plan: [
    {
      rowKey: 1,
      sortOrder: 1,
      source: exercise("bench"),
      needsSwap: true,
      missingEquipment: ["e"],
      supersetGroup: null,
      targetSets: 3,
      targetRepsMin: 5,
      targetRepsMax: 8,
      targetDurationSeconds: null,
      restSeconds: 90,
      notes: null,
    },
  ],
  candidates: [exercise("press")],
  equipmentTypeIds: ["d"],
  lookups: {
    muscleNames: new Map([["m", "Chest"]]),
    equipmentNames: new Map([
      ["e", "Barbell"],
      ["d", "Dumbbells"],
    ]),
  },
} as unknown as Parameters<typeof selectSubstitutes>[0];

type Reader = { language?: Language };
type Client = { client: never };

export const MODEL_CALLS: Record<
  string,
  (reader: Reader, deps: Client) => Promise<unknown>
> = {
  photoEstimate: (r, d) =>
    estimateFromPhoto({ ...IMAGE, mealType: "lunch", ...r }, d),
  textEstimate: (r, d) =>
    estimateFromText({ description: "two eggs on toast", ...r }, d),
  recipePhoto: (r, d) => extractRecipeFromPhoto({ ...IMAGE, ...r }, d),
  foodMacros: (r, d) => estimateFoodMacros({ name: "lentils", ...r }, d),
  recipeMacros: (_r, d) =>
    estimateRecipeMacros(
      { name: "Dal", ingredients: ["200 g lentils"], servings: 4 },
      d,
    ),
  recipeImport: (_r, d) =>
    extractRecipeFromText("Rice\n100g rice\nBoil it.", d),
  equipmentScan: (r, d) =>
    scanEquipmentFromPhoto(
      { ...IMAGE, catalogue: [{ id: "bar", name: "Barbell" }], ...r },
      d,
    ),
  loadoutRemap: (r, d) => selectSubstitutes({ ...REMAP, ...r }, d),
  mealSuggestion: (r, d) =>
    composeSuggestions({ ...SUGGEST, occasion: "on_plan", ...r }, d),
  cheatMeal: (r, d) =>
    composeSuggestions({ ...SUGGEST, occasion: "cheat_meal", ...r }, d),
  eatingOut: (r, d) =>
    composeSuggestions({ ...SUGGEST, occasion: "eating_out", ...r }, d),
  dayPlan: (r, d) =>
    composeDayPlan({ ...MEAL, target: MACROS, mealsPerDay: 3, ...r }, d),
  dayPlanOwnMeals: (r, d) =>
    composeDayPlan(
      {
        ...MEAL,
        target: MACROS,
        mealsPerDay: 2,
        namedMeals: [
          { name: "Brunch", logSlot: "breakfast" },
          { name: "Tea", logSlot: "dinner" },
        ],
        mealKcalTargets: [300, 340],
        ...r,
      },
      d,
    ),
  mealSwap: (r, d) =>
    composeDayPlan(
      {
        ...MEAL,
        target: MACROS,
        mealsPerDay: 1,
        alternatives: 3,
        targetLogSlot: "lunch",
        ...r,
      },
      d,
    ),
  coachSummary: (r, d) =>
    generateClientSummary(
      { training: { done: 4, target: 4, state: "on_track" } } as never,
      ["training"],
      { ...d, ...r },
    ),
};

/** What each call sends. The answer is refused, so only the request matters. */
export async function modelRequests(
  reader: Reader = {},
): Promise<Record<string, unknown>> {
  const sent: Record<string, unknown> = {};
  for (const [name, call] of Object.entries(MODEL_CALLS)) {
    const client = {
      messages: {
        create: async (request: unknown) => {
          sent[name] ??= JSON.parse(JSON.stringify(request));
          return { content: [], stop_reason: "refusal", usage: {} };
        },
      },
    };
    await call(reader, { client: client as never }).catch(() => undefined);
  }
  return sent;
}
