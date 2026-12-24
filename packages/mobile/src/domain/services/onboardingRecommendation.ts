import { t } from "@persistence/i18n";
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

/** Reasons are kept as text keys: the text is read when the page needs it. */
type ReasonKey =
  | "account:onboarding.barcode.title"
  | "account:onboarding.ownMealPlans"
  | "account:onboarding.photoOrText"
  | "account:onboarding.mealprintSwaps"
  | "account:onboarding.unlimitedWorkouts"
  | "account:onboarding.loadoutWorkouts"
  | "account:onboarding.trainTogether"
  | "account:onboarding.recipeImport"
  | `account:onboarding.reason.${"threeWorkouts" | "everythingInPremium" | "clients30" | "clients15" | "clients5" | "suite" | "suiteForYou" | "manage" | "summaries" | "covered"}`;

const INTENT_REASON: Record<OnboardingIntentKey, ReasonKey> = {
  nutrition_barcode: "account:onboarding.barcode.title",
  nutrition_meal_plans: "account:onboarding.ownMealPlans",
  nutrition_photo_estimate: "account:onboarding.photoOrText",
  nutrition_mealprint: "account:onboarding.mealprintSwaps",
  training_three_workouts: "account:onboarding.reason.threeWorkouts",
  training_unlimited_workouts: "account:onboarding.unlimitedWorkouts",
  training_loadout: "account:onboarding.loadoutWorkouts",
};

/**
 * What each athlete plan adds over the one below it, in the order it should be
 * sold. A recommendation's reasons lead with the answers the user gave and are
 * topped up from here, so the plan is never justified by a Free-level answer
 * and Premium always gets to name Train Together.
 */
const TIER_ADDS: Partial<Record<SubscriptionTierName, readonly ReasonKey[]>> = {
  premium: [
    "account:onboarding.unlimitedWorkouts",
    "account:onboarding.ownMealPlans",
    "account:onboarding.trainTogether",
  ],
  premium_plus: [
    "account:onboarding.photoOrText",
    "account:onboarding.mealprintSwaps",
    "account:onboarding.loadoutWorkouts",
    "account:onboarding.recipeImport",
    "account:onboarding.reason.everythingInPremium",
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
): ReasonKey[] {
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
): ReasonKey[] {
  const capacity =
    band === "16_30"
      ? "account:onboarding.reason.clients30"
      : band === "6_15"
        ? "account:onboarding.reason.clients15"
        : "account:onboarding.reason.clients5";
  const hasSuite = tierName !== "individual_trainer";
  return [
    capacity,
    hasSuite
      ? trainsSelf === false
        ? "account:onboarding.reason.suite"
        : "account:onboarding.reason.suiteForYou"
      : "account:onboarding.reason.manage",
    "account:onboarding.reason.summaries",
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
    reasons.unshift("account:onboarding.reason.covered");
  }

  return { tierName, reasons: reasons.map((key) => t(key)) };
}
