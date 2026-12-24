import type { SubscriptionTierName } from "./subscription";

export const ONBOARDING_PAGES = [
  "language",
  "welcome",
  "profile",
  "health",
  "role",
  "habits",
  "nutrition",
  "train",
  "recommendation",
] as const;

export type OnboardingPage = (typeof ONBOARDING_PAGES)[number];

/**
 * Pages apps up to 1.4.0 don't have. The server names them only to an app that
 * says it has them (PER-242).
 */
export const ADDED_ONBOARDING_PAGES = [
  "language",
  "health",
] as const satisfies readonly OnboardingPage[];

export const ONBOARDING_INTENT_KEYS = [
  "nutrition_barcode",
  "nutrition_meal_plans",
  "nutrition_photo_estimate",
  "nutrition_mealprint",
  "training_three_workouts",
  "training_unlimited_workouts",
  "training_loadout",
] as const;

export type OnboardingIntentKey = (typeof ONBOARDING_INTENT_KEYS)[number];
export type OnboardingPath = "athlete" | "coach";
export type CoachClientBand = "1_5" | "6_15" | "16_30";
export type OnboardingStatus = "in_progress" | "completed" | "dismissed";

export type OnboardingState = {
  userId: string;
  version: 1;
  currentPage: OnboardingPage;
  completedPages: OnboardingPage[];
  skippedPages: OnboardingPage[];
  status: OnboardingStatus;
  path: OnboardingPath | null;
  coachClientBand: CoachClientBand | null;
  /**
   * Whether a coach will also train themselves in the app. With the client
   * band it picks the recommended coach plan. Null for athletes, for coaches
   * who have not answered, and on states saved before the field existed.
   */
  coachTrainsSelf: boolean | null;
  intentKeys: OnboardingIntentKey[];
  completedAt: string | null;
  dismissedAt: string | null;
  updatedAt: string;
};

export type OnboardingUpdateInput = Omit<
  OnboardingState,
  "userId" | "updatedAt"
>;

export type OnboardingAnalyticsEventName =
  | "onboarding_page_viewed"
  | "onboarding_page_completed"
  | "onboarding_page_skipped"
  | "onboarding_dismissed"
  | "onboarding_completed"
  | "onboarding_intent_changed"
  | "onboarding_recommendation_viewed"
  | "onboarding_plan_selected"
  | "weight_history_opened"
  | "body_fat_history_opened"
  | "measurement_logged_from_history"
  | "estimated_1rm_banner_viewed"
  | "coaching_overview_opened";

export type AnalyticsEventInput = {
  name: OnboardingAnalyticsEventName;
  properties?: Record<string, string | number | boolean | null>;
};

export type OnboardingRecommendation = {
  tierName: SubscriptionTierName;
  reasons: string[];
};

/** The pages only some people are shown (PER-242). */
export type OnboardingOffers = {
  /** There is a language or a country to choose. */
  language: boolean;
  /** This phone has health data and hasn't been asked for it. */
  health: boolean;
};

/**
 * The pages a journey walks, in order. A coach's plan comes from their client
 * band and whether they train themselves, both asked on `role`, so the athlete
 * `nutrition` and `train` questions are left out of the coach path.
 */
export function onboardingPagesFor(
  path: OnboardingPath | null,
  offers: OnboardingOffers,
): readonly OnboardingPage[] {
  return ONBOARDING_PAGES.filter((page) => {
    if (page === "language" || page === "health") return offers[page];
    if (page === "nutrition" || page === "train") return path !== "coach";
    return true;
  });
}

/**
 * The page after this one, or null after the last. `page` itself may be one
 * this journey leaves out.
 */
export function pageAfter(
  page: OnboardingPage,
  pages: readonly OnboardingPage[],
): OnboardingPage | null {
  const later = ONBOARDING_PAGES.slice(ONBOARDING_PAGES.indexOf(page) + 1);
  return later.find((next) => pages.includes(next)) ?? null;
}

/** The page before this one, or null before the first. */
export function pageBefore(
  page: OnboardingPage,
  pages: readonly OnboardingPage[],
): OnboardingPage | null {
  const earlier = ONBOARDING_PAGES.slice(0, ONBOARDING_PAGES.indexOf(page));
  return earlier.findLast((previous) => pages.includes(previous)) ?? null;
}

const NUMBERED_PAGES: readonly OnboardingPage[] = [
  "profile",
  "health",
  "role",
  "habits",
  "nutrition",
  "train",
];

/** Which step a page is, for "Step 2 of 6". */
export function onboardingStep(
  page: OnboardingPage,
  hasHealthStep: boolean,
): { step: number; total: number } {
  const pages = NUMBERED_PAGES.filter(
    (one) => hasHealthStep || one !== "health",
  );
  return { step: pages.indexOf(page) + 1, total: pages.length };
}

export const DEFAULT_ATHLETE_ONBOARDING_INTENTS: OnboardingIntentKey[] = [
  "nutrition_mealprint",
  "training_loadout",
];
