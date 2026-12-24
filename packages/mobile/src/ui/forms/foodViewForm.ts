import { t } from "@persistence/i18n";
import { Type } from "@sinclair/typebox";
import { schemaAccepts, schemaResolver } from "@/shared/form";
import { parseAmount } from "@/domain/services/foodView.service";

/**
 * The N3 food view's Amount field on react-hook-form (PER-173). Any amount
 * above 0 can be typed, not just ½ steps (canvas: "type any amount"), up to
 * 10,000 of the chosen serving. A comma decimal is accepted.
 */

export interface FoodAmountValues {
  amount: string;
}

export const foodAmountSchema = Type.Object({
  amount: Type.Number({
    exclusiveMinimum: 0,
    maximum: 10_000,
    errorMessage: () => t("fuel:foodErrors.amount"),
  }),
});

/** The typed text → a number, as the schema checks it. */
export function prepareFoodAmount(v: FoodAmountValues) {
  return { amount: parseAmount(v.amount) };
}

export const foodAmountResolver = schemaResolver<FoodAmountValues>(
  foodAmountSchema,
  { prepare: prepareFoodAmount },
);

/** Log / Save is on only while the schema accepts the amount. */
export function foodAmountAccepts(v: FoodAmountValues): boolean {
  return schemaAccepts(foodAmountSchema, prepareFoodAmount(v));
}
