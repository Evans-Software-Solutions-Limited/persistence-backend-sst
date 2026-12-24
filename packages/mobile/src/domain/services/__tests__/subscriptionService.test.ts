import type {
  MySubscription,
  SubscriptionTierName,
} from "@/domain/models/subscription";
import {
  canCancelSubscription,
  getSubscriptionDisplayInfo,
  isCancelledButActive,
  isFoundingAccess,
  isInTrial,
  isFreeTier,
  isSubscriptionActive,
  isTrialing,
  shouldShowTrialBanner,
  tierSatisfies,
} from "@/domain/services/subscriptionService";

/**
 * Unit tests for the M10 subscription domain services. Ported behaviour-
 * for-behaviour from legacy `persistence-mobile/lib/utils/subscriptionUtils.ts`
 * — each predicate's edge cases are exercised explicitly so a future
 * spec change has to update a failing test, not happen silently.
 *
 * Spec: specs/11-payments-subscriptions/design.md § Test strategy
 */

const FUTURE_ISO = "2030-01-01T00:00:00.000Z";
const PAST_ISO = "2020-01-01T00:00:00.000Z";

function makeSub(overrides: Partial<MySubscription> = {}): MySubscription {
  return {
    subscriptionId: "us_1",
    tierName: "premium",
    paymentStatus: "active",
    billingCycle: "monthly",
    startsAt: "2026-01-01T00:00:00.000Z",
    expiresAt: FUTURE_ISO,
    cancelledAt: null,
    trialEndsAt: null,
    externalSubscriptionId: "sub_test_1",
    tierDisplayName: "Premium",
    tierDescription: null,
    workoutLimit: null,
    aiAccess: true,
    aiWorkoutLimit: 6,
    gymBuddyAccess: true,
    trainerClientLimit: null,
    isTrainerTier: false,
    role: "user",
    hasUsedUserTrial: false,
    hasUsedTrainerTrial: false,
    isEligibleForUserTrial: true,
    isEligibleForTrainerTrial: true,
    scheduledChange: null,
    ...overrides,
  };
}

describe("isFreeTier", () => {
  it("returns true when subscription is null", () => {
    expect(isFreeTier(null)).toBe(true);
  });

  it("returns true when subscription is undefined", () => {
    expect(isFreeTier(undefined)).toBe(true);
  });

  it("returns true when tier_name is 'free'", () => {
    expect(isFreeTier(makeSub({ tierName: "free" }))).toBe(true);
  });

  it("returns false for paid tiers (basic, premium)", () => {
    expect(isFreeTier(makeSub({ tierName: "premium" }))).toBe(false);
    expect(isFreeTier(makeSub({ tierName: "premium" }))).toBe(false);
  });

  it("returns false for trainer tiers", () => {
    expect(isFreeTier(makeSub({ tierName: "individual_trainer" }))).toBe(false);
  });

  it("returns false for trialing subscriptions on paid tiers (legacy parity)", () => {
    expect(
      isFreeTier(makeSub({ tierName: "premium", paymentStatus: "trialing" })),
    ).toBe(false);
  });
});

describe("isSubscriptionActive", () => {
  it("returns false when subscription is null", () => {
    expect(isSubscriptionActive(null)).toBe(false);
  });

  it("returns false when cancelledAt is set", () => {
    expect(
      isSubscriptionActive(
        makeSub({ cancelledAt: "2026-01-01T00:00:00.000Z" }),
      ),
    ).toBe(false);
  });

  it("returns false when expiresAt is null (synthetic free shape)", () => {
    expect(isSubscriptionActive(makeSub({ expiresAt: null }))).toBe(false);
  });

  it("returns false when expiresAt is in the past", () => {
    expect(isSubscriptionActive(makeSub({ expiresAt: PAST_ISO }))).toBe(false);
  });

  it("returns true when not cancelled and expiresAt is in the future", () => {
    expect(isSubscriptionActive(makeSub())).toBe(true);
  });
});

describe("canCancelSubscription", () => {
  it("returns false for null subscription", () => {
    expect(canCancelSubscription(null)).toBe(false);
  });

  it("returns false for free tier", () => {
    expect(canCancelSubscription(makeSub({ tierName: "free" }))).toBe(false);
  });

  it("returns false when already cancelled", () => {
    expect(
      canCancelSubscription(
        makeSub({ cancelledAt: "2026-01-01T00:00:00.000Z" }),
      ),
    ).toBe(false);
  });

  it("returns false when expired", () => {
    expect(canCancelSubscription(makeSub({ expiresAt: PAST_ISO }))).toBe(false);
  });

  it("returns true for an active paid subscription", () => {
    expect(canCancelSubscription(makeSub())).toBe(true);
  });

  it("returns true for a trialing subscription (legacy parity — trials cancelable)", () => {
    expect(canCancelSubscription(makeSub({ paymentStatus: "trialing" }))).toBe(
      true,
    );
  });
});

describe("isTrialing", () => {
  it("returns false for null", () => {
    expect(isTrialing(null)).toBe(false);
  });

  it("returns true when paymentStatus is 'trialing'", () => {
    expect(isTrialing(makeSub({ paymentStatus: "trialing" }))).toBe(true);
  });

  it("returns false for other payment statuses", () => {
    expect(isTrialing(makeSub({ paymentStatus: "active" }))).toBe(false);
    expect(isTrialing(makeSub({ paymentStatus: "past_due" }))).toBe(false);
    expect(isTrialing(makeSub({ paymentStatus: "cancelled" }))).toBe(false);
  });
});

describe("isCancelledButActive", () => {
  it("returns false for null", () => {
    expect(isCancelledButActive(null)).toBe(false);
  });

  it("returns false when cancelledAt is null", () => {
    expect(isCancelledButActive(makeSub({ cancelledAt: null }))).toBe(false);
  });

  it("returns false when expiresAt is null", () => {
    expect(
      isCancelledButActive(
        makeSub({
          cancelledAt: "2026-01-01T00:00:00.000Z",
          expiresAt: null,
        }),
      ),
    ).toBe(false);
  });

  it("returns false when expiresAt is in the past", () => {
    expect(
      isCancelledButActive(
        makeSub({
          cancelledAt: "2026-01-01T00:00:00.000Z",
          expiresAt: PAST_ISO,
        }),
      ),
    ).toBe(false);
  });

  it("returns true when cancelled and expiresAt is in the future", () => {
    expect(
      isCancelledButActive(
        makeSub({
          cancelledAt: "2026-01-01T00:00:00.000Z",
          expiresAt: FUTURE_ISO,
        }),
      ),
    ).toBe(true);
  });
});

describe("isFoundingAccess", () => {
  it("recognises only server-owned founding subscription identifiers", () => {
    expect(isFoundingAccess(null)).toBe(false);
    expect(
      isFoundingAccess(makeSub({ externalSubscriptionId: "founding_grant-1" })),
    ).toBe(true);
    expect(
      isFoundingAccess(makeSub({ externalSubscriptionId: "rc_customer-1" })),
    ).toBe(false);
  });
});

describe("isInTrial", () => {
  const at = (ms: number) => new Date(Date.now() + ms).toISOString();
  it("is true only while the trial's end is still to come", () => {
    expect(isInTrial(null)).toBe(false);
    expect(isInTrial(makeSub({ trialEndsAt: null }))).toBe(false);
    expect(isInTrial(makeSub({ trialEndsAt: at(-60_000) }))).toBe(false);
    expect(isInTrial(makeSub({ trialEndsAt: at(60_000) }))).toBe(true);
  });
});

describe("shouldShowTrialBanner", () => {
  const eligible = {
    isEligibleForUserTrial: true,
    isEligibleForTrainerTrial: true,
  };
  const ineligible = {
    isEligibleForUserTrial: false,
    isEligibleForTrainerTrial: false,
  };

  it("returns false when eligibility is null (data not loaded)", () => {
    expect(shouldShowTrialBanner(null, "premium")).toBe(false);
    expect(shouldShowTrialBanner(undefined, "premium")).toBe(false);
  });

  it("uses user-trial flag for 'premium'", () => {
    expect(shouldShowTrialBanner(eligible, "premium")).toBe(true);
    expect(shouldShowTrialBanner(ineligible, "premium")).toBe(false);
    expect(
      shouldShowTrialBanner(
        { isEligibleForUserTrial: true, isEligibleForTrainerTrial: false },
        "premium",
      ),
    ).toBe(true);
  });

  it("uses trainer-trial flag for any trainer tier (post tier-simplification — all trainer tiers carry the former Pro entitlements)", () => {
    const trainerTiers: SubscriptionTierName[] = [
      "individual_trainer",
      "start_up_coach_plus",
      "coach",
      "coach_pro",
    ];
    for (const tier of trainerTiers) {
      expect(shouldShowTrialBanner(eligible, tier)).toBe(true);
      expect(shouldShowTrialBanner(ineligible, tier)).toBe(false);
    }
  });

  it("returns false for the free tier (no trial offering)", () => {
    expect(shouldShowTrialBanner(eligible, "free")).toBe(false);
  });

  it("uses the SAME user-trial flag for 'premium_plus' as 'premium' (M19-P0 — one trial per user, not per tier)", () => {
    expect(shouldShowTrialBanner(eligible, "premium_plus")).toBe(true);
    expect(shouldShowTrialBanner(ineligible, "premium_plus")).toBe(false);
    expect(
      shouldShowTrialBanner(
        { isEligibleForUserTrial: true, isEligibleForTrainerTrial: false },
        "premium_plus",
      ),
    ).toBe(true);
  });
});

describe("getSubscriptionDisplayInfo", () => {
  const tierNames: Record<string, string> = {
    free: "Free",
    premium: "Premium",
    individual_trainer: "Start Up Coach",
    start_up_coach_plus: "Start Up Coach +",
    coach: "Coach",
    coach_pro: "Coach Pro",
  };

  it("returns Free-defaults for null subscription", () => {
    expect(getSubscriptionDisplayInfo(null, tierNames)).toEqual({
      currentTierDisplayName: "Free",
      hasScheduledChange: false,
      nextTierDisplayName: null,
      effectiveAt: null,
      currentTierActiveUntil: null,
    });
  });

  it("maps tier_name to display_name via the catalog dictionary", () => {
    const info = getSubscriptionDisplayInfo(
      makeSub({ tierName: "premium" }),
      tierNames,
    );
    expect(info.currentTierDisplayName).toBe("Premium");
    expect(info.hasScheduledChange).toBe(false);
    expect(info.currentTierActiveUntil).toBe(FUTURE_ISO);
  });

  it("falls back to the join's tierDisplayName when catalog dictionary misses", () => {
    const sparseCatalog: Record<string, string> = { free: "Free" };
    const info = getSubscriptionDisplayInfo(
      makeSub({
        tierName: "coach",
        tierDisplayName: "Coach",
      }),
      sparseCatalog, // doesn't include coach
    );
    expect(info.currentTierDisplayName).toBe("Coach");
  });

  it("surfaces scheduledChange metadata when present", () => {
    const info = getSubscriptionDisplayInfo(
      makeSub({
        tierName: "coach",
        scheduledChange: {
          nextTierName: "individual_trainer",
          nextDisplayName: "Start Up Coach",
          effectiveAt: "2026-06-01T00:00:00.000Z",
        },
      }),
      tierNames,
    );
    expect(info.hasScheduledChange).toBe(true);
    expect(info.nextTierDisplayName).toBe("Start Up Coach");
    expect(info.effectiveAt).toBe("2026-06-01T00:00:00.000Z");
    expect(info.currentTierActiveUntil).toBe(FUTURE_ISO);
  });

  it("uses scheduledChange.nextDisplayName when catalog dictionary misses", () => {
    const sparseCatalog: Record<string, string> = { free: "Free" };
    const info = getSubscriptionDisplayInfo(
      makeSub({
        scheduledChange: {
          nextTierName: "coach",
          nextDisplayName: "Coach",
          effectiveAt: "2026-06-01T00:00:00.000Z",
        },
      }),
      sparseCatalog,
    );
    expect(info.nextTierDisplayName).toBe("Coach");
  });
});

describe("tierSatisfies (M10.6)", () => {
  // -- User track --

  it("same tier always satisfies (identity)", () => {
    expect(tierSatisfies("premium", "premium")).toBe(true);
    expect(tierSatisfies("premium", "premium")).toBe(true);
    expect(tierSatisfies("free", "free")).toBe(true);
  });

  it("higher user-track tier satisfies lower user-track tier", () => {
    expect(tierSatisfies("premium", "premium")).toBe(true);
  });

  it("lower user-track tier does NOT satisfy higher user-track tier", () => {
    // Post tier-simplification: only free + premium remain on the user
    // track. The only meaningful "lower does not satisfy higher" pair
    // is free → premium.
    expect(tierSatisfies("free", "premium")).toBe(false);
  });

  // -- Trainer track --

  it("higher trainer tier satisfies lower trainer tier within the same family", () => {
    expect(tierSatisfies("individual_trainer", "individual_trainer")).toBe(
      true,
    );
    expect(tierSatisfies("start_up_coach_plus", "start_up_coach_plus")).toBe(
      true,
    );
    expect(tierSatisfies("coach", "coach")).toBe(true);
    expect(tierSatisfies("coach_pro", "coach_pro")).toBe(true);
  });

  it("any higher coach rung satisfies any lower coach rung requirement (rank-based, cross-family)", () => {
    // Spec-29 Phase 2 coach ladder: each rung is a strict superset of the
    // one below it, so rank 3 (coach) satisfies rank 2 (start_up_coach_plus)
    // and rank 1 (individual_trainer) — the hook doesn't need to reason
    // about WHICH suite/seat feature backs the requirement, just the rank.
    expect(tierSatisfies("start_up_coach_plus", "individual_trainer")).toBe(
      true,
    );
    expect(tierSatisfies("coach", "start_up_coach_plus")).toBe(true);
    expect(tierSatisfies("coach_pro", "coach")).toBe(true);
    expect(tierSatisfies("coach_pro", "individual_trainer")).toBe(true);
  });

  // -- Track independence (AC 12.7) --

  it("user-track tier does NOT satisfy trainer-track requirement", () => {
    expect(tierSatisfies("premium", "individual_trainer")).toBe(false);
    expect(tierSatisfies("premium", "individual_trainer")).toBe(false);
    expect(tierSatisfies("premium", "coach")).toBe(false);
  });

  it("trainer-track tier does NOT satisfy user-track requirement", () => {
    expect(tierSatisfies("individual_trainer", "premium")).toBe(false);
    expect(tierSatisfies("coach", "premium")).toBe(false);
  });

  // -- Edge cases --

  it("free does not satisfy any meaningful upgrade requirement", () => {
    expect(tierSatisfies("free", "premium")).toBe(false);
    expect(tierSatisfies("free", "premium")).toBe(false);
    expect(tierSatisfies("free", "individual_trainer")).toBe(false);
    expect(tierSatisfies("free", "individual_trainer")).toBe(false);
  });

  // -- premium_plus (M19-P0) --

  it("premium_plus satisfies a premium requirement (higher user-track rank)", () => {
    expect(tierSatisfies("premium_plus", "premium")).toBe(true);
  });

  it("premium does NOT satisfy a premium_plus requirement (lower user-track rank)", () => {
    expect(tierSatisfies("premium", "premium_plus")).toBe(false);
  });

  it("premium_plus satisfies itself", () => {
    expect(tierSatisfies("premium_plus", "premium_plus")).toBe(true);
  });

  it("premium_plus does NOT satisfy a trainer-track requirement (track independence)", () => {
    expect(tierSatisfies("premium_plus", "individual_trainer")).toBe(false);
  });

  it("required tier of 'free' is treated defensively as 'never satisfies' (no real-world callsite)", () => {
    // The hook never sees upgradeTo === 'free' in practice — the
    // backend doesn't gate against free — but be defensive.
    expect(tierSatisfies("premium", "free")).toBe(false);
    expect(tierSatisfies("premium", "free")).toBe(false);
  });
});
