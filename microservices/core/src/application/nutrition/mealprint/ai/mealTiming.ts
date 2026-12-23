import {
  resolveNutritionMarket,
  type SupportedLocale,
} from "../preferences/vocabulary";

/**
 * PER-259 — which dishes suit which meal.
 *
 * On a high-protein target the "pair a protein with a carb in each meal" and
 * "share ingredients" rules pushed lunch and dinner proteins into breakfast
 * (tandoori chicken with yoghurt). These lines go in every day plan, and in a
 * swap when the meal being replaced is breakfast.
 *
 * It is prompt guidance only: nothing here filters candidates or rejects a
 * meal, so diet, allergen and exclusion handling is untouched.
 */

/** What people in each market eat in the morning. Examples, not a whitelist. */
const BREAKFAST_FOODS: Readonly<Record<SupportedLocale, string>> = {
  "en-GB":
    "eggs, yoghurt or skyr, oats, cereal, toast, fruit, smoothies, protein pancakes, or a cooked breakfast",
  "de-DE":
    "bread or rolls with cold sliced meat, cheese or eggs, quark, yoghurt or skyr, muesli, oats, fruit",
};

/** Names that mean breakfast on their own, in the languages of our markets. */
const BREAKFAST_NAMES: ReadonlySet<string> = new Set([
  "breakfast",
  "brekkie",
  "brekky",
  "frühstück",
  "fruehstueck",
  "fruhstuck",
]);

type NamedMeal = { name: string; logSlot: string };

export type BreakfastMatch = "breakfast" | "check_name" | "other";

/**
 * Is this one of the person's meals their breakfast?
 *
 * Neither field settles it alone. A renamed meal keeps its old slot (Breakfast
 * renamed "Pre-workout" is still slot `breakfast`), and a meal the person adds
 * is always slot `snack`, even when they call it "Breakfast".
 *
 *   - the name is just a word for breakfast → `breakfast`, whatever the slot;
 *   - the slot or part of the name points to breakfast → `check_name`: the
 *     model reads the name, in any language, and skips the rule if it's unclear;
 *   - otherwise → `other`.
 */
export function matchBreakfast(meal: NamedMeal): BreakfastMatch {
  const name = meal.name.normalize("NFC").trim().toLowerCase();
  if (BREAKFAST_NAMES.has(name)) return "breakfast";
  if (meal.logSlot === "breakfast") return "check_name";
  return [...BREAKFAST_NAMES].some((word) => name.includes(word))
    ? "check_name"
    : "other";
}

function listMeals(numbers: readonly number[]): string {
  return numbers.map((number) => `meal ${number}`).join(", ");
}

/** Says which meals are breakfast. Empty when none can be. */
function identifyBreakfast(
  namedMeals: readonly NamedMeal[] | undefined,
): string[] {
  if (!namedMeals || namedMeals.length === 0) {
    return [
      "   Breakfast is the meal you give the breakfast `logSlot`. Give a meal that",
      "   slot only if it is a morning meal; a day of 2 or 3 meals may have none.",
    ];
  }
  const matching = (match: BreakfastMatch) =>
    namedMeals.flatMap((meal, index) =>
      matchBreakfast(meal) === match ? [index + 1] : [],
    );
  const certain = matching("breakfast");
  const check = matching("check_name");
  // Meals are referred to by number: their names are user text and stay in the
  // JSON block that is labelled as data.
  return [
    ...(certain.length > 0
      ? [`   Breakfast in THE PERSON'S MEALS: ${listMeals(certain)}.`]
      : []),
    ...(check.length > 0
      ? [
          `   Read the name of ${listMeals(check)}, in whatever language it is written:`,
          "   it is breakfast only if the name clearly means breakfast or a morning meal.",
          "   If that is unclear, suit the dish to its name and skip the breakfast rules.",
        ]
      : []),
  ];
}

/** The parts that are the same for a day plan and a swap. */
function breakfastDishRules(locale: string): string[] {
  return [
    `   Breakfast must be a dish people commonly eat in the morning in this market, such as ${BREAKFAST_FOODS[resolveNutritionMarket(locale)]}.`,
    "   Do not put lunch or dinner proteins in it: curry or tandoori meat, cooked",
    "   chicken fillets, tuna, mince, steak or anything else from a dinner main.",
  ];
}

const PRECEDENCE = [
  "   What the person asks for always wins over the breakfast rules: if CULINARY",
  "   REQUIREMENTS or originalRequest asks for a food at this meal, serve it.",
  "   likedFoods alone is not a request for this meal. Diet, allergen and dislike",
  "   rules apply to breakfast foods exactly as to any other food.",
  "   If no offered food suits breakfast, use the closest one. Never leave the meal",
  "   out because of the breakfast rules.",
];

/** Rule 9 of a day plan. */
export function describeDayMealTiming(input: {
  locale: string;
  namedMeals?: readonly NamedMeal[];
}): string[] {
  const general = [
    "9. Suit every dish to its meal: a snack is small and simple, lunch and dinner",
    "   are proper meals, and a meal with its own name suits that name.",
  ];
  const breakfast = identifyBreakfast(input.namedMeals);
  if (breakfast.length === 0) return general;
  return [
    ...general,
    ...breakfast,
    ...breakfastDishRules(input.locale),
    "   This limits rules 4 and 8 at breakfast: do not share a lunch or dinner",
    "   protein into it. Take its protein from breakfast foods. If they can't reach",
    "   breakfast's share of protein, let breakfast fall short and put the difference",
    "   in the other meals, so the day's calories and protein still land on target.",
    ...PRECEDENCE,
  ];
}

/** Rule 9 of a swap. Only a breakfast swap gets it. */
export function describeSwapMealTiming(input: {
  locale: string;
  targetLogSlot?: string;
}): string[] {
  if (input.targetLogSlot !== "breakfast") return [];
  return [
    "9. The meal being replaced is breakfast.",
    ...breakfastDishRules(input.locale),
    // The other meals are held, so a swap has nowhere to move protein to.
    "   Still aim for this meal's calories and protein: combine high-protein",
    "   breakfast foods and use larger portions within the limits above.",
    ...PRECEDENCE,
  ];
}
