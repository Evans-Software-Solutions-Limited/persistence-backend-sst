import { t } from "@persistence/i18n";
import { Type } from "@sinclair/typebox";
import { schemaResolver } from "@/lib/form";
import type { FoodResult, Macros } from "../api/types";
import { PORTION_MAX } from "./mealPlans";
import { plainNumber } from "@/lib/locale";
import { parseTypedNumber } from "@/lib/typedNumber";

/**
 * Picking foods on the web (C4 Add to a meal, and the recipe and saved-meal
 * builders): search results in a sensible order, an amount with live macros
 * before anything is added (the phone's amount sheet, N31). Pure, so it's
 * tested without a browser.
 */

/** The phone's amount chips (N31): ½, ¾, 1, 1½, plus 2 on the wider web. */
export const AMOUNT_CHIPS: readonly { value: number; label: string }[] = [
  { value: 0.5, label: "½" },
  { value: 0.75, label: "¾" },
  { value: 1, label: "1" },
  { value: 1.5, label: "1½" },
  { value: 2, label: "2" },
];

/** Search needs this many letters (the phone's `MIN_QUERY`). */
export const MIN_FOOD_QUERY = 2;

const norm = (s: string) => s.trim().toLowerCase();

/**
 * How well a food's name matches what was typed: the whole name, then the
 * start of the name, then the start of a word, then anywhere. The API
 * returns its matches newest first, so "egg" put "Egg fried rice" below
 * "Scrambled eggs on toast"; this puts "Egg" first.
 */
function matchRank(name: string, q: string): number {
  const n = norm(name);
  if (!q) return 4;
  if (n === q) return 0;
  if (n.startsWith(q)) return 1;
  if (n.split(/[\s,()/-]+/).some((w) => w.startsWith(q))) return 2;
  if (n.includes(q)) return 3;
  return 4;
}

/**
 * Search results, best match first (shorter names first within a rank), one
 * row per food. It only reorders: everything the API found stays.
 */
export function rankFoods(foods: FoodResult[], query: string): FoodResult[] {
  const q = norm(query);
  const seen = new Set<string>();
  return foods
    .filter((f) => (seen.has(f.id) ? false : (seen.add(f.id), true)))
    .map((f, i) => ({ f, i, r: matchRank(f.name, q) }))
    .sort((a, b) => a.r - b.r || a.f.name.length - b.f.name.length || a.i - b.i)
    .map((x) => x.f);
}

/** "Cod loin · Fishmonger" */
export function foodName(f: Pick<FoodResult, "name" | "brand">): string {
  return f.brand ? `${f.name} · ${f.brand}` : f.name;
}

/** "100 g" */
export function servingSize(
  f: Pick<FoodResult, "servingSize" | "servingUnit">,
): string {
  return `${amountText(f.servingSize)} ${f.servingUnit}`;
}

/** 1.5 → "1.5" ("1,5" in German), 0.333… → "0.33". */
export function amountText(n: number): string {
  return plainNumber(Math.round(n * 100) / 100);
}

export function foodMacros(f: FoodResult): Macros {
  return {
    kcal: f.kcal,
    proteinG: f.proteinG,
    carbsG: f.carbsG,
    fatG: f.fatG,
  };
}

export function scaleMacros(m: Macros, by: number): Macros {
  return {
    kcal: m.kcal * by,
    proteinG: m.proteinG * by,
    carbsG: m.carbsG * by,
    fatG: m.fatG * by,
  };
}

export function addMacros(list: Macros[]): Macros {
  return list.reduce(
    (t, m) => ({
      kcal: t.kcal + m.kcal,
      proteinG: t.proteinG + m.proteinG,
      carbsG: t.carbsG + m.carbsG,
      fatG: t.fatG + m.fatG,
    }),
    { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
  );
}

/** "1,5" or "1.5" → 1.5; blank or not a number → null. */
export const parseAmount = parseTypedNumber;

// ─── The amount form (N31 on the web) ─────────────────────────────────────────

export interface AmountValues {
  amount: string;
}

/** Called when shown, so it is in the language in use then. */
export const amountMessage = () =>
  t("webCoachTools:foodLibrary.amountRange", { max: PORTION_MAX });

export const amountSchema = Type.Object({
  amount: Type.Number({
    exclusiveMinimum: 0,
    maximum: PORTION_MAX,
    errorMessage: amountMessage,
  }),
});

export const amountResolver = schemaResolver<AmountValues>(amountSchema, {
  prepare: (v: AmountValues) => ({ amount: parseAmount(v.amount) }),
});
