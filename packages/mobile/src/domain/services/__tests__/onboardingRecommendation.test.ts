import { recommendOnboardingPlan } from "../onboardingRecommendation";

describe("recommendOnboardingPlan", () => {
  it.each([
    // Premium is the floor: Free-level answers are recommended the step up.
    ["nutrition_barcode", "training_three_workouts", "premium"],
    // PER-133: your own meal plans need Premium.
    ["nutrition_meal_plans", "training_three_workouts", "premium"],
    ["nutrition_meal_plans", "training_loadout", "premium_plus"],
    // PER-103: photo logging is AI, which only Premium+ carries.
    ["nutrition_photo_estimate", "training_three_workouts", "premium_plus"],
    ["nutrition_barcode", "training_unlimited_workouts", "premium"],
    ["nutrition_mealprint", "training_unlimited_workouts", "premium_plus"],
    ["nutrition_photo_estimate", "training_loadout", "premium_plus"],
  ] as const)(
    "selects the lowest athlete tier covering %s and %s",
    (nutrition, training, expected) => {
      expect(
        recommendOnboardingPlan({
          path: "athlete",
          coachClientBand: null,
          intentKeys: [nutrition, training],
        }).tierName,
      ).toBe(expected);
    },
  );

  it.each([
    ["1_5", false, "individual_trainer"],
    ["1_5", true, "start_up_coach_plus"],
    // Unanswered recommends the fuller plan.
    ["1_5", null, "start_up_coach_plus"],
    ["6_15", false, "coach"],
    ["6_15", true, "coach"],
    ["16_30", false, "coach_pro"],
    ["16_30", true, "coach_pro"],
  ] as const)(
    "maps coach band %s, trains self %s to %s",
    (band, trainsSelf, expected) => {
      expect(
        recommendOnboardingPlan({
          path: "coach",
          coachClientBand: band,
          coachTrainsSelf: trainsSelf,
          intentKeys: [],
        }).tierName,
      ).toBe(expected);
    },
  );

  it("ignores the athlete answers on the coach path", () => {
    expect(
      recommendOnboardingPlan({
        path: "coach",
        coachClientBand: "1_5",
        coachTrainsSelf: false,
        intentKeys: ["nutrition_mealprint", "training_loadout"],
      }).tierName,
    ).toBe("individual_trainer");
  });

  it("leads with the picked Premium+ answers, then what else the plan adds", () => {
    expect(
      recommendOnboardingPlan({
        path: "athlete",
        coachClientBand: null,
        intentKeys: ["nutrition_barcode", "training_loadout"],
      }).reasons,
    ).toEqual([
      "Workouts built around your gym’s equipment (Loadout)",
      "Log food from a photo or a quick description",
      "AI meal plans with easy swaps (Mealprint)",
    ]);
  });

  it("never justifies a paid plan with a Free-level answer", () => {
    const { tierName, reasons } = recommendOnboardingPlan({
      path: "athlete",
      coachClientBand: null,
      intentKeys: ["nutrition_barcode", "training_three_workouts"],
    });
    expect(tierName).toBe("premium");
    expect(reasons).toEqual([
      "Unlimited workouts",
      "Build your own meal plans",
      "Train live with a partner (Train Together)",
    ]);
  });

  it("gives a coach capacity, the suite's purpose and client summaries", () => {
    expect(
      recommendOnboardingPlan({
        path: "coach",
        coachClientBand: "1_5",
        coachTrainsSelf: true,
        intentKeys: [],
      }).reasons,
    ).toEqual([
      "Room for up to 5 active clients",
      "AI meal plans and gym-ready workouts for your own training",
      "AI weekly summaries of each client",
    ]);
    expect(
      recommendOnboardingPlan({
        path: "coach",
        coachClientBand: "16_30",
        coachTrainsSelf: false,
        intentKeys: [],
      }).reasons,
    ).toEqual([
      "Room for up to 30 active clients",
      "AI meal plans and gym-ready workouts (Mealprint and Loadout)",
      "AI weekly summaries of each client",
    ]);
  });

  it("does not recommend repurchasing or downgrading a covering paid tier", () => {
    const result = recommendOnboardingPlan({
      path: "athlete",
      coachClientBand: null,
      intentKeys: ["nutrition_barcode", "training_unlimited_workouts"],
      currentTier: "premium_plus",
    });

    expect(result.tierName).toBe("premium_plus");
    expect(result.reasons[0]).toBe(
      "Your current plan already covers these choices",
    );
  });

  it("never compares tiers across athlete and coach rails", () => {
    expect(
      recommendOnboardingPlan({
        path: "coach",
        coachClientBand: "6_15",
        intentKeys: [],
        currentTier: "premium_plus",
      }).tierName,
    ).toBe("coach");
  });

  it("chooses the next live tier when the exact consumer tier is absent", () => {
    expect(
      recommendOnboardingPlan({
        path: "athlete",
        coachClientBand: null,
        intentKeys: ["training_unlimited_workouts"],
        catalogue: [{ tierName: "free" }, { tierName: "premium_plus" }],
      }).tierName,
    ).toBe("premium_plus");
  });

  it("falls back to Free instead of recommending an unavailable athlete plan", () => {
    expect(
      recommendOnboardingPlan({
        path: "athlete",
        coachClientBand: null,
        intentKeys: ["training_loadout"],
        catalogue: [{ tierName: "free" }],
      }).tierName,
    ).toBe("free");
  });

  it("chooses the lowest available live tier when several cover the minimum", () => {
    expect(
      recommendOnboardingPlan({
        path: "athlete",
        coachClientBand: null,
        intentKeys: [],
        catalogue: [{ tierName: "premium_plus" }, { tierName: "premium" }],
      }).tierName,
    ).toBe("premium");
  });

  it("keeps an exact live tier and a lower current tier does not override it", () => {
    const result = recommendOnboardingPlan({
      path: "athlete",
      coachClientBand: null,
      intentKeys: ["nutrition_mealprint"],
      catalogue: [{ tierName: "premium_plus" }],
      currentTier: "premium",
    });
    expect(result.tierName).toBe("premium_plus");
    expect(result.reasons[0]).toBe("AI meal plans with easy swaps (Mealprint)");
  });

  it("keeps an unavailable computed coach tier so existing store fallback can render", () => {
    expect(
      recommendOnboardingPlan({
        path: "coach",
        coachClientBand: null,
        coachTrainsSelf: false,
        intentKeys: [],
        catalogue: [],
        currentTier: null,
      }),
    ).toEqual({
      tierName: "individual_trainer",
      reasons: [
        "Room for up to 5 active clients",
        "Build programmes and manage your clients",
        "AI weekly summaries of each client",
      ],
    });
  });

  it("does not add current-plan copy when the recommendation already equals it", () => {
    const result = recommendOnboardingPlan({
      path: "athlete",
      coachClientBand: null,
      intentKeys: [],
      currentTier: "premium",
    });
    expect(result.tierName).toBe("premium");
    expect(result.reasons).not.toContain(
      "Your current plan already covers these choices",
    );
  });
});
