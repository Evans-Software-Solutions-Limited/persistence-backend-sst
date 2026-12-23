import { CLIENT_SETUP_LIMITS } from "@persistence/form-limits";
import { Type } from "@sinclair/typebox";
import { schemaResolver, type ServerFieldMap } from "@/lib/form";
import type { TargetNumbers } from "./mealPlans";
import { parseTypedNumber } from "@/lib/typedNumber";

/**
 * PER-205 (C3.2a): "Edit targets" for a plan and the "Days without a plan"
 * Edit, on react-hook-form with TypeBox. The inputs hold text; the schema
 * checks them as numbers within the server's limits (`CLIENT_SETUP_LIMITS`:
 * up to 20,000 kcal, up to 2,000 g of each macro). The server keeps the final
 * say; its 422 maps onto the field it names.
 */

export interface TargetFormValues {
  dailyKcal: string;
  proteinG: string;
  carbsG: string;
  fatG: string;
}

export const TARGET_FIELDS = [
  "dailyKcal",
  "proteinG",
  "carbsG",
  "fatG",
] as const;

export const KCAL_MESSAGE = `Enter calories from 0 to ${CLIENT_SETUP_LIMITS.maxKcal.toLocaleString("en-GB")}.`;
export const MACRO_MESSAGE = `Enter grams from 0 to ${CLIENT_SETUP_LIMITS.maxMacroG.toLocaleString("en-GB")}.`;

const amount = (maximum: number, errorMessage: string) =>
  Type.Number({ minimum: 0, maximum, errorMessage });

export const targetFormSchema = Type.Object({
  dailyKcal: amount(CLIENT_SETUP_LIMITS.maxKcal, KCAL_MESSAGE),
  proteinG: amount(CLIENT_SETUP_LIMITS.maxMacroG, MACRO_MESSAGE),
  carbsG: amount(CLIENT_SETUP_LIMITS.maxMacroG, MACRO_MESSAGE),
  fatG: amount(CLIENT_SETUP_LIMITS.maxMacroG, MACRO_MESSAGE),
});

/** Text → number; blank or not a number reads as NaN, which the schema refuses. */
function num(text: string): number {
  return parseTypedNumber(text) ?? Number.NaN;
}

export function toTargetNumbers(v: TargetFormValues): TargetNumbers {
  return {
    dailyKcal: num(v.dailyKcal),
    proteinG: num(v.proteinG),
    carbsG: num(v.carbsG),
    fatG: num(v.fatG),
  };
}

export function targetFormValues(t: TargetNumbers | null): TargetFormValues {
  const text = (n: number | undefined) =>
    n === undefined ? "" : String(Math.round(n));
  return {
    dailyKcal: text(t?.dailyKcal),
    proteinG: text(t?.proteinG),
    carbsG: text(t?.carbsG),
    fatG: text(t?.fatG),
  };
}

export const targetFormResolver = schemaResolver<TargetFormValues>(
  targetFormSchema,
  { prepare: toTargetNumbers },
);

/** Elysia's 422 (`validation[].path`, under `targets` for a plan) → the fields. */
export const TARGET_SERVER_FIELDS: ServerFieldMap<TargetFormValues> = {
  dailyKcal: { field: "dailyKcal", message: KCAL_MESSAGE },
  proteinG: { field: "proteinG", message: MACRO_MESSAGE },
  carbsG: { field: "carbsG", message: MACRO_MESSAGE },
  fatG: { field: "fatG", message: MACRO_MESSAGE },
  "targets.dailyKcal": { field: "dailyKcal", message: KCAL_MESSAGE },
  "targets.proteinG": { field: "proteinG", message: MACRO_MESSAGE },
  "targets.carbsG": { field: "carbsG", message: MACRO_MESSAGE },
  "targets.fatG": { field: "fatG", message: MACRO_MESSAGE },
};
