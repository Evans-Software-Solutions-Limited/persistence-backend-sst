/**
 * Which coach plan to recommend, from the two coach onboarding questions.
 *
 * One rule for every surface: the web coach sign-up uses it, and the app's
 * onboarding (`packages/mobile/src/domain/services/onboardingRecommendation.ts`
 * `coachTier`) should call it instead of keeping its own copy.
 *
 *   16–30 clients → Coach Pro
 *   6–15 clients  → Coach
 *   1–5 clients   → Start Up Coach + if they train with the app themselves
 *                   (or did not answer), Start Up Coach if they do not.
 */

export const COACH_CLIENT_BANDS = ["1_5", "6_15", "16_30"] as const;
export type CoachClientBand = (typeof COACH_CLIENT_BANDS)[number];

/** The four coach plans, cheapest first. */
export const COACH_TIER_IDS = [
  "individual_trainer",
  "start_up_coach_plus",
  "coach",
  "coach_pro",
] as const;
export type CoachTierId = (typeof COACH_TIER_IDS)[number];

export function isCoachClientBand(value: unknown): value is CoachClientBand {
  return (COACH_CLIENT_BANDS as readonly unknown[]).includes(value);
}

export function isCoachTierId(value: unknown): value is CoachTierId {
  return (COACH_TIER_IDS as readonly unknown[]).includes(value);
}

/**
 * @param band the client band; null (not answered) is treated as 1–5.
 * @param trainsSelf "Will you train with the app yourself?"; null (not
 *   answered) is treated as yes.
 */
export function recommendCoachTier(
  band: CoachClientBand | null,
  trainsSelf: boolean | null,
): CoachTierId {
  if (band === "16_30") return "coach_pro";
  if (band === "6_15") return "coach";
  return trainsSelf === false ? "individual_trainer" : "start_up_coach_plus";
}
