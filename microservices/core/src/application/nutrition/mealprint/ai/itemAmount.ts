import type { MealprintCandidate } from "../../../repositories/mealprintCandidateRepository";

/**
 * One serving of a plan item as an amount the phone can multiply by the
 * item's servings: a food's own serving ("220" + "g"), else one serving of a
 * recipe or one portion of a saved meal. Lets Mealprint show how much of each
 * ingredient a meal uses before it reaches the shopping list (staging review,
 * 11 Dec).
 */
export interface ItemServingAmount {
  servingQuantity: number;
  servingUnit: string;
  /** The same serving as text ("220 g", "1 serving"). */
  servingLabel: string;
}

export function itemServingAmount(
  candidate: Pick<
    MealprintCandidate,
    "kind" | "servingLabel" | "servingQuantity" | "servingUnit"
  >,
): ItemServingAmount {
  if (
    candidate.servingQuantity !== undefined &&
    Number.isFinite(candidate.servingQuantity) &&
    candidate.servingQuantity > 0 &&
    candidate.servingUnit
  ) {
    return {
      servingQuantity: candidate.servingQuantity,
      servingUnit: candidate.servingUnit,
      servingLabel: candidate.servingLabel,
    };
  }
  return {
    servingQuantity: 1,
    servingUnit: candidate.kind === "meal" ? "portion" : "serving",
    servingLabel: candidate.servingLabel,
  };
}
