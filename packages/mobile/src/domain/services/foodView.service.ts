import { t } from "@persistence/i18n";
import type { Food, NutritionEntry } from "@/domain/models/nutrition";
import { foodOwnServing, isPer100Unit } from "./nutrition.service";
import { parseTypedNumber } from "@/shared/utils/typed-number";
import { displayLocale, fixedNumber, plainNumber } from "@/shared/utils/locale";

/**
 * The N3 food view (PER-173): one view for every food (Brad, 26 Oct), opened
 * by tapping a logged food and by a barcode scan (N2c). These pure helpers
 * turn a food, or a logged entry with no food behind it, into the serving
 * choices, the typed amount and the numbers the view shows.
 *
 * "Servings" here means the entry's own multiplier: how many of the food's
 * macro bases (`servingSize`) are logged, as `scaleFoodMacros` and the server
 * use it.
 */

export type FoodMacros = {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
};

/** One choice under "Serving size". */
export type FoodServingOption = {
  key: string;
  /** "1 serving (240 g)", "100 g", "1 g", "1 slice", "1 portion". */
  label: string;
  /** Short form for the 1× chip: "1 serving", "1 slice", "1 portion". */
  chipLabel: string;
  /** Entry servings in one of this serving. */
  servings: number;
  /** Grams (or ml) in one of this serving; null when it isn't weighed. */
  grams: number | null;
};

export type FoodBasis = {
  /** Macros for one entry serving. */
  perServing: FoodMacros;
  /** The food's own serving first. Never empty. */
  options: FoodServingOption[];
  /** "g" or "ml" when the amount converts to a weight; null otherwise. */
  unit: "g" | "ml" | null;
  /** Macros per 100 g/ml for the "Per 100 g" facts, when the food has them. */
  per100: FoodMacros | null;
};

const ZERO: FoodMacros = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };

function scale(m: FoodMacros, k: number): FoodMacros {
  return {
    kcal: m.kcal * k,
    proteinG: m.proteinG * k,
    carbsG: m.carbsG * k,
    fatG: m.fatG * k,
  };
}

/** "1 serving (240 g)" → "1 serving"; "1 slice" stays. */
function chipLabelFor(label: string): string {
  return label.replace(/\s*\(.*\)$/, "");
}

/** Serving choices and per-serving macros for a food from the food cache. */
export function foodBasis(
  food: Pick<
    Food,
    | "kcal"
    | "proteinG"
    | "carbsG"
    | "fatG"
    | "servingSize"
    | "servingUnit"
    | "servingQuantity"
  >,
): FoodBasis {
  const size = food.servingSize > 0 ? food.servingSize : 100;
  const weighed = isPer100Unit(food.servingUnit);
  const unit = weighed
    ? (food.servingUnit.trim().toLowerCase() as "g" | "ml")
    : null;
  const own = foodOwnServing(food);
  const perServing: FoodMacros = {
    kcal: food.kcal,
    proteinG: food.proteinG,
    carbsG: food.carbsG,
    fatG: food.fatG,
  };
  const ownLabel = own.per100 ? `100 ${unit ?? "g"}` : own.label;
  const options: FoodServingOption[] = [
    {
      key: "own",
      label: ownLabel,
      chipLabel: own.per100 ? ownLabel : chipLabelFor(ownLabel),
      servings: own.multiplier,
      grams: unit ? own.multiplier * size : null,
    },
  ];
  if (unit) {
    if (!own.per100) {
      options.push({
        key: "100",
        label: `100 ${unit}`,
        chipLabel: `100 ${unit}`,
        servings: 100 / size,
        grams: 100,
      });
    }
    options.push({
      key: "1",
      label: `1 ${unit}`,
      chipLabel: `1 ${unit}`,
      servings: 1 / size,
      grams: 1,
    });
  }
  return {
    perServing,
    options,
    unit,
    per100: unit ? scale(perServing, 100 / size) : null,
  };
}

/**
 * The basis for a logged entry with no cached food behind it: a recipe, a
 * saved meal, a quick log or an AI estimate. One portion is the entry's own
 * totals over its servings.
 */
export function entryBasis(
  entry: Pick<
    NutritionEntry,
    "servings" | "kcal" | "proteinG" | "carbsG" | "fatG"
  >,
): FoodBasis {
  const n = entry.servings > 0 ? entry.servings : 1;
  const portion = t("fuel:count.portions", { count: 1, number: "1" });
  return {
    perServing: scale(
      {
        kcal: entry.kcal,
        proteinG: entry.proteinG,
        carbsG: entry.carbsG,
        fatG: entry.fatG,
      },
      1 / n,
    ),
    options: [
      {
        key: "own",
        label: portion,
        chipLabel: portion,
        servings: 1,
        grams: null,
      },
    ],
    unit: null,
    per100: null,
  };
}

/** The serving with this key, or the food's own. */
export function servingOption(
  basis: FoodBasis,
  key: string,
): FoodServingOption {
  return basis.options.find((o) => o.key === key) ?? basis.options[0]!;
}

export type FoodPortion = {
  /** Entry servings to log or save. */
  servings: number;
  /** Macros for the amount, unrounded. */
  macros: FoodMacros;
  /** Grams (or ml) for the amount; null when the serving isn't weighed. */
  grams: number | null;
};

/** What `amount` of the chosen serving comes to. */
export function foodPortion(
  basis: FoodBasis,
  key: string,
  amount: number | null,
): FoodPortion {
  const opt = servingOption(basis, key);
  if (amount === null || !(amount > 0)) {
    return { servings: 0, macros: ZERO, grams: opt.grams === null ? null : 0 };
  }
  const servings = amount * opt.servings;
  return {
    servings,
    macros: scale(basis.perServing, servings),
    grams: opt.grams === null ? null : amount * opt.grams,
  };
}

/**
 * The serving and amount a logged entry opens with: its own serving when the
 * amount is a quarter step (1.25 bagels), else grams (150 g of a 240 g pack
 * reads better than 0.63 packs).
 */
export function initialPortion(
  basis: FoodBasis,
  servings: number,
): { key: string; amount: number } {
  const own = basis.options[0]!;
  const inOwn = servings / own.servings;
  const quarters = inOwn * 4;
  const grams = basis.options.find((o) => o.key === "1");
  if (Math.abs(quarters - Math.round(quarters)) < 0.01 || !grams) {
    return { key: own.key, amount: Math.round(inOwn * 100) / 100 };
  }
  return {
    key: grams.key,
    amount: Math.round((servings / grams.servings) * 10) / 10,
  };
}

/** The typed amount as a number: "1,25" → 1.25; empty or not a number → null. */
export function parseAmount(text: string): number | null {
  const n = parseTypedNumber(text);
  return n !== null && n >= 0 ? n : null;
}

/** An amount as the field shows it: 1 → "1", 1.25 → "1.25". */
export function formatAmount(n: number): string {
  return plainNumber(Math.round(n * 100) / 100);
}

/** The ½–2 chips (canvas N2c): multiples of the food's own serving. */
export const PORTION_CHIPS: readonly { value: number; label: string }[] = [
  { value: 0.5, label: "½" },
  { value: 0.75, label: "¾" },
  { value: 1, label: "" },
  { value: 1.5, label: "1½" },
  { value: 2, label: "2" },
];

/** Grams for the facts and macros: 46 → "46", 1.24 → "1.2". */
export function formatGrams(n: number): string {
  return n >= 10
    ? String(Math.round(n))
    : fixedNumber(Math.round(n * 10) / 10, 1);
}

/** "= 106 g" readout and "for 106 g" eyebrow amount. */
export function formatWeight(n: number): string {
  return Math.round(n).toLocaleString(displayLocale("en-GB"));
}

export type FoodSourceKind =
  | "scanned"
  | "database"
  | "custom"
  | "recipe"
  | "meal"
  | "estimate"
  | "quick";

/** The line under the food's name: where its numbers came from. */
export function foodSourceLine(args: {
  scanned: boolean;
  food: Pick<Food, "source"> | null;
  entry?: Pick<
    NutritionEntry,
    "recipeId" | "mealId" | "aiEstimated" | "foodId"
  > | null;
}): { kind: FoodSourceKind; text: string } {
  const { scanned, food, entry } = args;
  const src = food?.source ?? "";
  const named =
    src === "openfoodfacts"
      ? "Open Food Facts"
      : src === "usda"
        ? "USDA"
        : src === "user"
          ? t("fuel:food.source.yourFoods")
          : t("fuel:food.source.database");
  if (scanned) {
    return {
      kind: "scanned",
      text: t("fuel:food.source.scanned", { source: named }),
    };
  }
  const fromDatabase = () => ({
    kind: "database" as const,
    text: t("fuel:food.source.fromDatabase"),
  });
  if (food) {
    if (src === "user") {
      return { kind: "custom", text: t("fuel:food.source.addedByYou") };
    }
    if (src !== "openfoodfacts" && src !== "usda") return fromDatabase();
    return {
      kind: "database",
      text: t("fuel:food.source.from", { source: named }),
    };
  }
  if (entry?.recipeId) {
    return { kind: "recipe", text: t("fuel:food.source.recipe") };
  }
  if (entry?.mealId) {
    return { kind: "meal", text: t("fuel:food.source.meal") };
  }
  if (entry?.aiEstimated) {
    return { kind: "estimate", text: t("fuel:food.source.estimate") };
  }
  if (entry?.foodId) return fromDatabase();
  return { kind: "quick", text: t("fuel:food.source.quick") };
}

/**
 * The logged entry the food view was opened on, as the day cache holds it
 * now (PER-173, Inspector Brad on #625). The view keeps a copy from when it
 * opened. If the entry's create syncs while the view is open, the sync
 * worker swaps its `local-…` id for the server id (`swapLocalNutritionEntryId`),
 * and a later refresh replaces the day with the server's rows. So Save and
 * Remove must aim at the id the entry has now:
 *
 * - the same id, when it's still there;
 * - for a `local-…` id that has gone, the entry with the same food, meal,
 *   servings and time, preferring a synced row. Two identical logs are
 *   interchangeable, so either is the right target.
 *
 * Null when the entry is gone (removed or changed somewhere else).
 */
export function resolveLoggedEntry(
  opened: NutritionEntry,
  live: readonly NutritionEntry[],
): NutritionEntry | null {
  const same = live.find((e) => e.id === opened.id);
  if (same) return same;
  if (!opened.id.startsWith("local-")) return null;
  const matches = live.filter(
    (e) =>
      e.foodId === opened.foodId &&
      e.recipeId === opened.recipeId &&
      e.mealId === opened.mealId &&
      (e.customName ?? null) === (opened.customName ?? null) &&
      e.mealSlot === opened.mealSlot &&
      e.loggedAt === opened.loggedAt &&
      Math.abs(e.servings - opened.servings) < 1e-6,
  );
  return matches.find((e) => !e.id.startsWith("local-")) ?? matches[0] ?? null;
}
