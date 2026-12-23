/**
 * Weight / volume / height display-unit helpers (device-QA #8b).
 *
 * The backend stores and returns everything in **kilograms** (and height in
 * centimetres); the display unit is the user's `profiles.weightUnit` /
 * `heightUnit` preference. These helpers convert a stored value into the
 * display unit at the render boundary. Kilogram/centimetre output is passed
 * through unchanged so existing kg/cm surfaces never regress visually — only
 * the imperial (`lb` / `ftin`) branch converts + relabels.
 */

import { displayLocale, fixedNumber, plainNumber } from "./locale";
import { parseTypedNumber } from "./typed-number";

export type WeightUnit = "kg" | "lb";
export type HeightUnit = "cm" | "ftin";

/** Exact kilograms per pound (also used by the weigh-in / log-weight inputs). */
export const KG_PER_LB = 0.45359237;
/** Centimetres per inch. */
export const CM_PER_INCH = 2.54;

export function kgToLb(kg: number): number {
  return kg / KG_PER_LB;
}
export function lbToKg(lb: number): number {
  return lb * KG_PER_LB;
}

/**
 * A stored-kg weight as the display unit's NUMBER. `kg` passes through
 * unchanged (no formatting change for metric users); `lb` is converted and
 * rounded to one decimal (the precision a body/lift weight is shown at).
 */
export function weightInUnit(kg: number, unit: WeightUnit): number {
  return unit === "lb" ? Math.round(kgToLb(kg) * 10) / 10 : kg;
}

/**
 * A stored-kg weight as the text of a weight input shown in `unit` (PER-98).
 * Empty for no weight. `kg` is the plain stored number, as before.
 */
export function weightToInputText(kg: number | null, unit: WeightUnit): string {
  return kg == null ? "" : plainNumber(weightInUnit(kg, unit));
}

/**
 * Weight-input text typed in `unit` as kilograms for storage (PER-98); null
 * when blank or not a number. `lb` is converted exactly and kept to 3 dp, so
 * a typed 100 lb reads back as 100 lb.
 */
/**
 * The heaviest set weight the server can store: `exercise_sets.weight_kg` is
 * numeric(6,2). A set logged at 35,532 kg once stranded a whole workout in the
 * sync queue (Sentry PERSISTENCE-MOBILE-2).
 */
export const SET_WEIGHT_KG_MAX = 9999.99;

/** True when a typed set weight (already in kg) is more than can be stored. */
export function exceedsSetWeightMax(kg: number): boolean {
  return Math.round(kg * 100) / 100 > SET_WEIGHT_KG_MAX;
}

export function weightInputToKg(text: string, unit: WeightUnit): number | null {
  const n = parseTypedNumber(text);
  if (n === null) return null;
  return unit === "lb" ? Math.round(lbToKg(n) * 1000) / 1000 : n;
}

/**
 * Format a stored-kg weight as "<value> <unit>", e.g. `formatWeight(72.5,"kg")`
 * → "72.5 kg", `formatWeight(72.5,"lb")` → "159.8 lb". `decimals` controls the
 * fixed precision (default 1, matching the body-weight tile).
 */
export function formatWeight(
  kg: number,
  unit: WeightUnit,
  decimals = 1,
): string {
  // Convert the RAW value then round once to `decimals` — going through
  // `weightInUnit` (which pre-rounds lb to 1dp) would double-round.
  const value = unit === "lb" ? kgToLb(kg) : kg;
  return `${fixedNumber(value, decimals)} ${unit}`;
}

/**
 * A stored-kg VOLUME total as an integer in the display unit — for surfaces
 * that render the number and its unit label separately (per-muscle rows,
 * weekly-volume Stat tiles). Rounded to a whole number in both units.
 */
export function volumeInUnit(kg: number, unit: WeightUnit): number {
  return Math.round(unit === "lb" ? kgToLb(kg) : kg);
}

/**
 * A stored-kg VOLUME total as `{ value, unit }` for a headline Stat tile.
 * Metric users see tonnes once the total reaches 1 t (matching the existing
 * "t" headline), otherwise kilograms; imperial users see pounds. `value`
 * carries thousands separators for the whole-number branches.
 */
export function formatVolumeParts(
  kg: number,
  unit: WeightUnit,
): { value: string; unit: string } {
  if (unit === "lb") {
    return {
      value: Math.round(kgToLb(kg)).toLocaleString(displayLocale("en-US")),
      unit: "lb",
    };
  }
  return kg >= 1000
    ? { value: fixedNumber(kg / 1000, 1), unit: "t" }
    : {
        value: Math.round(kg).toLocaleString(displayLocale("en-US")),
        unit: "kg",
      };
}

/** `formatVolumeParts` as a single "<value> <unit>" string. */
export function formatVolume(kg: number, unit: WeightUnit): string {
  const { value, unit: u } = formatVolumeParts(kg, unit);
  return `${value} ${u}`;
}

/** Split a centimetre height into whole feet + inches (inches rounded). */
export function cmToFeetInches(cm: number): { feet: number; inches: number } {
  const totalInches = Math.round(cm / CM_PER_INCH);
  return { feet: Math.floor(totalInches / 12), inches: totalInches % 12 };
}

/**
 * Format a stored-cm height for display: "178 cm" (metric) or `5'10"`
 * (imperial). Returns an em dash for a null height.
 */
export function formatHeight(
  cm: number | null | undefined,
  unit: HeightUnit,
): string {
  if (cm == null) return "—";
  if (unit === "ftin") {
    const { feet, inches } = cmToFeetInches(cm);
    return `${feet}'${inches}"`;
  }
  return `${Math.round(cm)} cm`;
}
