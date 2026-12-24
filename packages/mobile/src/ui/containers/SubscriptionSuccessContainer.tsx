import React, { useEffect } from "react";
import { SUBSCRIPTION_CATALOG } from "@persistence/subscription-catalog";
import { useLocalSearchParams, useRouter } from "expo-router";
import type { SubscriptionTierName } from "@/domain/models/subscription";
import { useUserMode } from "@/state/user-mode";
import { usePendingInvite } from "@/state/pending-invite";
import { useMySubscription } from "@/ui/hooks/useMySubscription";
import {
  SubscriptionSuccessPresenter,
  type SubscriptionBenefit,
} from "@/ui/presenters/SubscriptionSuccessPresenter";
import { useOptionalOnboarding } from "@/ui/state/OnboardingProvider";
import { t } from "@persistence/i18n";
import { useLanguage } from "@/ui/hooks/useT";

/**
 * Post-payment Success container. Ported from legacy
 * `persistence-mobile/app/(auth)/success.tsx` lines 51–107; the copy now
 * follows the subscription catalogue instead of the legacy tiers.
 *
 * Spec: specs/11-payments-subscriptions/design.md § UI structure
 * Satisfies: requirements.md AC 2.6, 6.5
 *
 * Reads useMySubscription to derive the tier-specific benefits list +
 * success message, then routes the user to Home (or to the Clients
 * tab on trainer tiers).
 */

const UNLIMITED_WORKOUTS: SubscriptionBenefit = {
  icon: "checkmark-circle",
  get title() {
    return t("account:onboarding.unlimitedWorkouts");
  },
  get description() {
    return t("account:plan.benefit.unlimitedBody");
  },
};

const TRAIN_TOGETHER: SubscriptionBenefit = {
  icon: "people-circle",
  get title() {
    return t("account:plan.benefit.together");
  },
  get description() {
    return t("account:plan.benefit.togetherBody");
  },
};

const OWN_MEAL_PLANS: SubscriptionBenefit = {
  icon: "calendar",
  get title() {
    return t("account:plan.benefit.mealPlans");
  },
  get description() {
    return t("account:plan.benefit.mealPlansBody");
  },
};

const ADAPTIVE_SUITE: SubscriptionBenefit[] = [
  {
    icon: "restaurant",
    get title() {
      return t("account:onboarding.benefit.mealprint");
    },
    get description() {
      return t("account:plan.benefit.mealprintBody");
    },
  },
  {
    icon: "barbell",
    get title() {
      return t("account:onboarding.benefit.loadout");
    },
    get description() {
      return t("account:plan.benefit.loadoutBody");
    },
  },
];

/**
 * What the screen lists for each tier. It follows the subscription catalogue
 * (PER-103: Premium has no AI, Premium+ carries all of it) and never lists
 * something the tier does not carry. `null` is a paid tier we could not name.
 */
export function getSubscriptionBenefits(
  tier: SubscriptionTierName | null,
): SubscriptionBenefit[] {
  if (tier === null) return [UNLIMITED_WORKOUTS];
  const catalogue = SUBSCRIPTION_CATALOG.find((entry) => entry.id === tier);

  if (tier === "free") {
    return [
      {
        icon: "checkmark-circle",
        title: t("account:plan.benefit.logging"),
        description: t("account:plan.benefit.loggingBody"),
      },
      {
        icon: "nutrition",
        title: t("account:plan.benefit.nutrition"),
        description: t("account:onboarding.barcode.title"),
      },
      {
        icon: "trophy",
        title: t("account:plan.benefit.streaks"),
        description: t("account:plan.benefit.streaksBody"),
      },
    ];
  }

  if (isTrainerTierName(tier)) {
    const clients = catalogue?.clients ?? null;
    return [
      UNLIMITED_WORKOUTS,
      TRAIN_TOGETHER,
      {
        icon: "people",
        title: t("account:plan.benefit.clients"),
        description:
          clients === null
            ? t("account:plan.benefit.clientsBody")
            : t("account:plan.benefit.clientsUpTo", { count: clients }),
      },
      // Analytics and Gym Buddy both dropped from this copy 2026-07-25
      // (Brad): neither exists. The AI weekly client summary does, and every
      // coach tier carries `ai_access`.
      {
        icon: "sparkles",
        title: t("account:plan.benefit.insights"),
        description: t("account:plan.benefit.insightsBody"),
      },
      ...(catalogue?.suite ? ADAPTIVE_SUITE : []),
    ];
  }

  if (tier === "premium_plus") {
    return [
      UNLIMITED_WORKOUTS,
      OWN_MEAL_PLANS,
      TRAIN_TOGETHER,
      {
        icon: "camera",
        title: t("account:plan.benefit.food"),
        description: t("account:plan.benefit.foodBody"),
      },
      {
        icon: "link",
        title: t("account:plan.benefit.recipes"),
        description: t("account:plan.benefit.recipesBody"),
      },
      ...ADAPTIVE_SUITE,
    ];
  }

  return [UNLIMITED_WORKOUTS, OWN_MEAL_PLANS, TRAIN_TOGETHER];
}

/**
 * The tier names that unlock coach mode + the trainer CTA.
 *
 * Spec-29 Phase 2 (2026-08-05) retired the `small_business` / `medium_enterprise`
 * business tiers in favour of the coach ladder (`start_up_coach_plus` / `coach` /
 * `coach_pro`), all of which contain "coach" rather than "business" / "enterprise".
 */
function isTrainerTierName(tier: SubscriptionTierName): boolean {
  return tier.includes("trainer") || tier.includes("coach");
}

/**
 * Every tier name, keyed so adding/removing a `SubscriptionTierName` union
 * member is a compile error here — a new purchasable tier can't silently fail
 * to parse and fall back to the (racy) query.
 */
const KNOWN_TIER_NAMES: Record<SubscriptionTierName, true> = {
  free: true,
  premium: true,
  premium_plus: true,
  individual_trainer: true,
  start_up_coach_plus: true,
  coach: true,
  coach_pro: true,
};

/** Narrow a raw route param to a known tier name (or null). */
function parseTierParam(raw: string | undefined): SubscriptionTierName | null {
  if (raw === undefined) return null;
  // Own-property check only — `in` would match inherited keys like "toString".
  return Object.prototype.hasOwnProperty.call(KNOWN_TIER_NAMES, raw)
    ? (raw as SubscriptionTierName)
    : null;
}

/** Screen title. Free is not a subscription, so it must not say "activated". */
export function getSuccessTitle(tier: SubscriptionTierName | null): string {
  return tier === "free"
    ? t("account:plan.success.free")
    : t("account:plan.success.title");
}

/** Tier-specific success message. */
export function getSuccessMessage(tier: SubscriptionTierName | null): string {
  if (tier === null) {
    return t("account:plan.success.active");
  }
  if (tier === "free") {
    return t("account:plan.success.freeBody");
  }
  if (isTrainerTierName(tier)) {
    return t("account:plan.success.coach");
  }
  if (tier === "premium_plus") {
    return t("account:plan.success.premiumPlus");
  }
  return t("account:plan.success.premium");
}

export function SubscriptionSuccessContainer() {
  useLanguage();
  const router = useRouter();
  const params = useLocalSearchParams<{ tier?: string; onboarding?: string }>();
  const onboarding = useOptionalOnboarding();
  const completeOnboardingPage = onboarding?.completePage;
  const completeOnboardingJourney = onboarding?.completeJourney;
  const subQuery = useMySubscription();
  const setEligibility = useUserMode((s) => s.setEligibility);
  const switchTo = useUserMode((s) => s.switchTo);
  // The iOS IAP path passes the just-purchased tier as a route param because
  // its entitlement lands server-side via an ASYNC RevenueCat webhook — the
  // `/subscriptions/me` refetch here usually wins the race against the webhook
  // and would otherwise show the stale (free) tier + hide the trainer CTA.
  // Prefer the param when present; fall back to the query for the Stripe path
  // (which writes the subscription row synchronously, so its read is fresh).
  // With neither, the tier is unknown (null) and the copy stays generic.
  const purchasedTier = parseTierParam(params.tier);
  const tierName: SubscriptionTierName | null =
    purchasedTier ?? subQuery.data?.tierName ?? null;
  const isTrainerTier =
    purchasedTier !== null
      ? isTrainerTierName(purchasedTier)
      : (subQuery.data?.isTrainerTier ?? false);

  const successMessage = getSuccessMessage(tierName);
  const benefits = getSubscriptionBenefits(tierName);
  const title = getSuccessTitle(tierName);

  // A confirmed purchase (or explicit Continue Free) is terminal even if the
  // app is killed on this success screen. Persist immediately; AuthGate keeps
  // this whitelisted screen visible until the user chooses where to go next.
  useEffect(() => {
    if (
      params.onboarding !== "1" ||
      !completeOnboardingPage ||
      !completeOnboardingJourney
    )
      return;
    void (async () => {
      await completeOnboardingPage("recommendation");
      await completeOnboardingJourney();
    })();
  }, [params.onboarding, completeOnboardingPage, completeOnboardingJourney]);

  // Under the Option 3 IA, the Clients tab is visible only in coach mode
  // (mode — not subscription tier — gates tab VISIBILITY; 14-navigation
  // locked decision #7). A user who has just paid for a trainer tier is
  // still in the default `athlete` mode, so navigating straight to /clients
  // would land them on a hidden tab with nothing highlighted. Mark them
  // eligible (the purchase just confirmed trainer tier) + switch into coach
  // mode BEFORE navigating, so the coach IA is live when they arrive.
  const onManageClients = () => {
    setEligibility(true);
    void switchTo("coach").finally(() => {
      router.replace("/(app)/(tabs)/clients" as never);
    });
  };

  return (
    <SubscriptionSuccessPresenter
      title={title}
      benefitsHeading={
        tierName === "free"
          ? t("account:plan.included")
          : t("account:plan.success.nowHave")
      }
      successMessage={successMessage}
      benefits={benefits}
      isTrainerTier={isTrainerTier}
      onGoToHome={() => {
        // New-user path bypasses AuthGate's post-auth branch (success replaces
        // straight into (app)), so redeem a stashed invite code here too
        // (device-QA #2 follow-up — carry code through signup). Peek (the
        // accept-invite screen clears the stash on arrival); encode the code.
        const pendingCode = usePendingInvite.getState().pendingCode;
        router.replace(
          (pendingCode
            ? `/(app)/accept-invite?code=${encodeURIComponent(pendingCode)}`
            : "/(app)/(tabs)") as never,
        );
      }}
      onManageClients={onManageClients}
    />
  );
}
