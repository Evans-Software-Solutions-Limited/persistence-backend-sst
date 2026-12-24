import { CLIENT_SETUP_LIMITS } from "@persistence/form-limits";
import { t } from "@persistence/i18n";
import { Type } from "@sinclair/typebox";
import { displayLocale } from "@/lib/locale";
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

// Called when a message is shown, so it is in the language in use then.
export const kcalMessage = () =>
  t("webCoachTools:targets.kcalMessage", {
    max: CLIENT_SETUP_LIMITS.maxKcal.toLocaleString(displayLocale("en-GB")),
  });
export const macroMessage = () =>
  t("webCoachTools:targets.macroMessage", {
    max: CLIENT_SETUP_LIMITS.maxMacroG.toLocaleString(displayLocale("en-GB")),
  });

const amount = (maximum: number, errorMessage: () => string) =>
  Type.Number({ minimum: 0, maximum, errorMessage });

export const targetFormSchema = Type.Object({
  dailyKcal: amount(CLIENT_SETUP_LIMITS.maxKcal, kcalMessage),
  proteinG: amount(CLIENT_SETUP_LIMITS.maxMacroG, macroMessage),
  carbsG: amount(CLIENT_SETUP_LIMITS.maxMacroG, macroMessage),
  fatG: amount(CLIENT_SETUP_LIMITS.maxMacroG, macroMessage),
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

export function targetFormValues(
  target: TargetNumbers | null,
): TargetFormValues {
  const text = (n: number | undefined) =>
    n === undefined ? "" : String(Math.round(n));
  return {
    dailyKcal: text(target?.dailyKcal),
    proteinG: text(target?.proteinG),
    carbsG: text(target?.carbsG),
    fatG: text(target?.fatG),
  };
}

export const targetFormResolver = schemaResolver<TargetFormValues>(
  targetFormSchema,
  { prepare: toTargetNumbers },
);

/** Elysia's 422 (`validation[].path`, under `targets` for a plan) → the fields. */
export const targetServerFields = (): ServerFieldMap<TargetFormValues> => ({
  dailyKcal: { field: "dailyKcal", message: kcalMessage() },
  proteinG: { field: "proteinG", message: macroMessage() },
  carbsG: { field: "carbsG", message: macroMessage() },
  fatG: { field: "fatG", message: macroMessage() },
  "targets.dailyKcal": { field: "dailyKcal", message: kcalMessage() },
  "targets.proteinG": { field: "proteinG", message: macroMessage() },
  "targets.carbsG": { field: "carbsG", message: macroMessage() },
  "targets.fatG": { field: "fatG", message: macroMessage() },
});
