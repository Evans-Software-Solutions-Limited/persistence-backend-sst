import type {
  CoachClientBand,
  OnboardingIntentKey,
  OnboardingPath,
  OnboardingRecommendation,
} from "@/domain/models/onboarding";
import type { SubscriptionTierName } from "@/domain/models/subscription";

const CONSUMER_RANK: Partial<Record<SubscriptionTierName, number>> = {
  free: 0,
  premium: 1,
  premium_plus: 2,
};

const COACH_RANK: Partial<Record<SubscriptionTierName, number>> = {
  individual_trainer: 0,
  start_up_coach_plus: 1,
  coach: 2,
  coach_pro: 3,
};

const INTENT_TIER: Record<OnboardingIntentKey, SubscriptionTierName> = {
  nutrition_barcode: "free",
  // PER-133: making your own meal plans needs Premium.
  nutrition_meal_plans: "premium",
  // PER-103: photo logging is AI, and AI is Premium+ only.
  nutrition_photo_estimate: "premium_plus",
  nutrition_mealprint: "premium_plus",
  training_three_workouts: "free",
  training_unlimited_workouts: "premium",
  training_loadout: "premium_plus",
};

const INTENT_REASON: Record<OnboardingIntentKey, string> = {
  nutrition_barcode: "Track calories and scan barcodes",
  nutrition_meal_plans: "Build your own meal plans",
  nutrition_photo_estimate: "Log food from a photo or a quick description",
  nutrition_mealprint: "AI meal plans with easy swaps (Mealprint)",
  training_three_workouts: "Up to three of your own workouts",
  training_unlimited_workouts: "Unlimited workouts",
  training_loadout: "Workouts built around your gym’s equipment (Loadout)",
};

/**
 * What each athlete plan adds over the one below it, in the order it should be
 * sold. A recommendation's reasons lead with the answers the user gave and are
 * topped up from here, so the plan is never justified by a Free-level answer
 * and Premium always gets to name Train Together.
 */
const TIER_ADDS: Partial<Record<SubscriptionTierName, readonly string[]>> = {
  premium: [
    "Unlimited workouts",
    "Build your own meal plans",
    "Train live with a partner (Train Together)",
  ],
  premium_plus: [
    "Log food from a photo or a quick description",
    "AI meal plans with easy swaps (Mealprint)",
    "Workouts built around your gym’s equipment (Loadout)",
    "AI recipe import, with the nutrition worked out",
    "Everything in Premium",
  ],
};

/** Reasons shown on the plan page; the page has room for three. */
const MAX_REASONS = 3;

function highestConsumerTier(
  intents: readonly OnboardingIntentKey[],
): SubscriptionTierName {
  // Premium is the floor (Brad, 8 Dec 2026): Free-level answers are recommended
  // the step up, with "Continue with Free" still one tap away on the page.
  let selected: SubscriptionTierName = "premium";
  for (const intent of intents) {
    const candidate = INTENT_TIER[intent];
    if ((CONSUMER_RANK[candidate] ?? -1) > (CONSUMER_RANK[selected] ?? -1)) {
      selected = candidate;
    }
  }
  return selected;
}

/**
 * Client band first, then whether the coach trains themselves. Only the 1–5
 * band has a choice to make: Start Up Coach has no adaptive suite and Start Up
 * Coach + adds it, so a coach who also trains in the app gets the suite. An
 * unanswered question recommends the fuller plan. Coach and Coach Pro carry the
 * suite anyway.
 */
function coachTier(
  band: CoachClientBand | null,
  trainsSelf: boolean | null,
): SubscriptionTierName {
  if (band === "16_30") return "coach_pro";
  if (band === "6_15") return "coach";
  return trainsSelf === false ? "individual_trainer" : "start_up_coach_plus";
}

function preserveCoveredCurrentTier(
  recommended: SubscriptionTierName,
  currentTier: SubscriptionTierName | null | undefined,
  path: OnboardingPath,
): SubscriptionTierName {
  if (!currentTier) return recommended;
  const ranks = path === "athlete" ? CONSUMER_RANK : COACH_RANK;
  const currentRank = ranks[currentTier];
  const recommendedRank = ranks[recommended];
  if (
    currentRank !== undefined &&
    recommendedRank !== undefined &&
    currentRank >= recommendedRank
  ) {
    return currentTier;
  }
  return recommended;
}

function resolveLiveTier(
  minimumTier: SubscriptionTierName,
  path: OnboardingPath,
  catalogue: readonly { tierName: SubscriptionTierName }[] | undefined,
): SubscriptionTierName {
  if (!catalogue) return minimumTier;
  const live = new Set(catalogue.map((tier) => tier.tierName));
  if (live.has(minimumTier)) return minimumTier;

  const ranks = path === "athlete" ? CONSUMER_RANK : COACH_RANK;
  const minimumRank = ranks[minimumTier] ?? 0;
  const next = Object.entries(ranks)
    .filter(
      ([tier, rank]) =>
        rank >= minimumRank && live.has(tier as SubscriptionTierName),
    )
    .sort((a, b) => a[1] - b[1])[0]?.[0] as SubscriptionTierName | undefined;

  // A temporarily incomplete catalogue must never recommend an unavailable
  // purchase. Free remains a valid completion path for athletes; coaches keep
  // the computed tier so the UI can show its existing store-unavailable state.
  return next ?? (path === "athlete" ? "free" : minimumTier);
}

function athleteReasons(
  tierName: SubscriptionTierName,
  intentKeys: readonly OnboardingIntentKey[],
): string[] {
  // Lead with the answers this plan is needed for, then what else it adds.
  const picked = intentKeys
    .filter((intent) => INTENT_TIER[intent] === tierName)
    .map((intent) => INTENT_REASON[intent]);
  const adds = TIER_ADDS[tierName] ?? [];
  return [...new Set([...picked, ...adds])].slice(0, MAX_REASONS);
}

function coachReasons(
  tierName: SubscriptionTierName,
  band: CoachClientBand | null,
  trainsSelf: boolean | null,
): string[] {
  const capacity =
    band === "16_30"
      ? "Room for up to 30 active clients"
      : band === "6_15"
        ? "Room for up to 15 active clients"
        : "Room for up to 5 active clients";
  const hasSuite = tierName !== "individual_trainer";
  return [
    capacity,
    hasSuite
      ? trainsSelf === false
        ? "AI meal plans and gym-ready workouts (Mealprint and Loadout)"
        : "AI meal plans and gym-ready workouts for your own training"
      : "Build programmes and manage your clients",
    "AI weekly summaries of each client",
  ];
}

export function recommendOnboardingPlan({
  path,
  coachClientBand,
  coachTrainsSelf = null,
  intentKeys,
  catalogue,
  currentTier,
}: {
  path: OnboardingPath;
  coachClientBand: CoachClientBand | null;
  coachTrainsSelf?: boolean | null;
  intentKeys: readonly OnboardingIntentKey[];
  catalogue?: readonly { tierName: SubscriptionTierName }[];
  currentTier?: SubscriptionTierName | null;
}): OnboardingRecommendation {
  const requiredTier =
    path === "coach"
      ? coachTier(coachClientBand, coachTrainsSelf)
      : highestConsumerTier(intentKeys);
  const minimumTier = resolveLiveTier(requiredTier, path, catalogue);
  const tierName = preserveCoveredCurrentTier(minimumTier, currentTier, path);

  const reasons =
    path === "coach"
      ? coachReasons(tierName, coachClientBand, coachTrainsSelf)
      : athleteReasons(tierName, intentKeys);
  if (tierName === currentTier && tierName !== minimumTier) {
    reasons.unshift("Your current plan already covers these choices");
  }

  return { tierName, reasons };
}
