import { fireEvent, render, screen } from "@testing-library/react-native";
import type { SubscriptionTier } from "@/domain/models/subscription";
import {
  getFeaturesList,
  SubscriptionSelectionPresenter,
  type SubscriptionSelectionPresenterProps,
} from "@/ui/presenters/SubscriptionSelectionPresenter";

const PREMIUM: SubscriptionTier = {
  tierName: "premium",
  displayName: "Premium",
  description: null,
  priceMonthly: 12.99,
  priceYearly: 129.99,
  currency: "GBP",
  features: { gym_buddy: true, progress: true },
  workoutLimit: null,
  aiAccess: true,
  aiWorkoutLimit: 6,
  gymBuddyAccess: true,
  trainerClientLimit: null,
  isTrainerTier: false,
  analyticsAccess: false,
  exportAccess: false,
  stripePriceIdMonthly: "price_premium_m",
  stripePriceIdYearly: "price_premium_y",
};
const PREMIUM_PLUS: SubscriptionTier = {
  ...PREMIUM,
  tierName: "premium_plus",
  displayName: "Premium+",
  priceMonthly: 29.99,
  priceYearly: 299.99,
  aiWorkoutLimit: 30,
  stripePriceIdMonthly: null,
  stripePriceIdYearly: null,
};
const INDIVIDUAL_TRAINER: SubscriptionTier = {
  ...PREMIUM,
  tierName: "individual_trainer",
  displayName: "Individual Trainer",
  isTrainerTier: true,
  trainerClientLimit: 2,
  priceMonthly: 14.99,
  priceYearly: 149.99,
  analyticsAccess: true,
  exportAccess: true,
  features: { ai_buddy: true, trainer_clients: 2 },
};
const COACH: SubscriptionTier = {
  ...INDIVIDUAL_TRAINER,
  tierName: "coach",
  displayName: "Coach",
  trainerClientLimit: 15,
  priceMonthly: 59.99,
  priceYearly: 499.99,
};

function defaultProps(): SubscriptionSelectionPresenterProps {
  return {
    subscriptionTiers: [PREMIUM, INDIVIDUAL_TRAINER, COACH],
    isLoading: false,
    errorMessage: null,
    billingCycle: "monthly",
    currentTier: "free",
    selectedRole: "user",
    subscriptionEndsAt: null,
    canCancel: false,
    isCancelledButActive: false,
    scheduledChange: null,
    currentTierDisplayName: "Free",
    isOffline: false,
    isSlowLoading: false,
    onBillingCycleChange: jest.fn(),
    onTierSelect: jest.fn(),
    onRoleChange: jest.fn(),
    onBack: jest.fn(),
    onRetry: jest.fn(),
    onCancelSubscription: jest.fn(),
  };
}

describe("SubscriptionSelectionPresenter — render states", () => {
  it("shows every plan in onboarding with the recommended one highlighted", () => {
    const onContinueFree = jest.fn();
    const onSkip = jest.fn();
    render(
      <SubscriptionSelectionPresenter
        {...defaultProps()}
        subscriptionTiers={[PREMIUM, PREMIUM_PLUS, INDIVIDUAL_TRAINER, COACH]}
        onboardingRecommendation={{
          recommendedTier: "premium_plus",
          reasons: ["Adaptive tools match your choices"],
          fromAnswers: true,
          onContinueFree,
          onSkip,
        }}
      />,
    );

    expect(screen.getByText("RECOMMENDED FOR YOU")).toBeTruthy();
    expect(screen.getByText(/Adaptive tools match/)).toBeTruthy();
    expect(screen.queryByTestId("role-toggle-user")).toBeNull();
    expect(screen.getByTestId("subscription-card-premium")).toBeTruthy();
    expect(screen.getByTestId("subscription-card-premium_plus")).toBeTruthy();
    expect(screen.queryByTestId("onboarding-show-other-plans")).toBeNull();
    fireEvent.press(screen.getByTestId("onboarding-continue-free"));
    fireEvent.press(screen.getByTestId("onboarding-recommendation-skip"));
    expect(onContinueFree).toHaveBeenCalledTimes(1);
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it("renders the loading state when isLoading", () => {
    render(<SubscriptionSelectionPresenter {...defaultProps()} isLoading />);
    expect(screen.getByTestId("subscription-selection-loading")).toBeTruthy();
    expect(screen.getByText("Loading subscription options...")).toBeTruthy();
  });

  it("renders the slow-loading indicator when isSlowLoading && isLoading (M10.5 AC 11.3)", () => {
    render(
      <SubscriptionSelectionPresenter
        {...defaultProps()}
        isLoading
        isSlowLoading
      />,
    );
    expect(
      screen.getByTestId("subscription-selection-slow-loading"),
    ).toBeTruthy();
    expect(
      screen.getByText("Still loading subscription information..."),
    ).toBeTruthy();
  });

  it("renders the offline banner when isOffline (M10.5 AC 11.1)", () => {
    render(<SubscriptionSelectionPresenter {...defaultProps()} isOffline />);
    expect(screen.getByTestId("subscription-offline-banner")).toBeTruthy();
  });

  it("renders the error state with retry button when errorMessage set", () => {
    const onRetry = jest.fn();
    render(
      <SubscriptionSelectionPresenter
        {...defaultProps()}
        errorMessage="Network down"
        onRetry={onRetry}
      />,
    );
    expect(
      screen.getByText("Failed to Load Subscription Options"),
    ).toBeTruthy();
    expect(screen.getByText("Network down")).toBeTruthy();
    fireEvent.press(screen.getByTestId("subscription-selection-retry"));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("renders the premium user tier card by default (post tier-simplification — Basic dropped)", () => {
    render(<SubscriptionSelectionPresenter {...defaultProps()} />);
    expect(screen.getByTestId("subscription-card-premium")).toBeTruthy();
    // Free and the dropped basic tier are never rendered.
    expect(screen.queryByTestId("subscription-card-free")).toBeNull();
    expect(screen.queryByTestId("subscription-card-basic")).toBeNull();
  });

  it("renders exactly one consumer card when the catalog has no premium_plus row (M19-P0 — pre-existing catalog shape is unaffected)", () => {
    render(<SubscriptionSelectionPresenter {...defaultProps()} />);
    expect(screen.getByTestId("subscription-card-premium")).toBeTruthy();
    expect(screen.queryByTestId("subscription-card-premium_plus")).toBeNull();
  });

  it("renders a second consumer card, cheapest-first, when the catalog includes premium_plus (M19-P0)", () => {
    render(
      <SubscriptionSelectionPresenter
        {...defaultProps()}
        subscriptionTiers={[PREMIUM_PLUS, PREMIUM, INDIVIDUAL_TRAINER, COACH]}
      />,
    );
    expect(screen.getByTestId("subscription-card-premium")).toBeTruthy();
    expect(screen.getByTestId("subscription-card-premium_plus")).toBeTruthy();
    // Cheapest-first ordering (ascending priceMonthly) — premium (£12.99)
    // renders before premium_plus (£29.99) regardless of catalog order.
    const premiumCard = screen.getByTestId("subscription-card-premium");
    const premiumPlusCard = screen.getByTestId(
      "subscription-card-premium_plus",
    );
    const allCardTestIds = screen
      .getAllByTestId(/^subscription-card-/)
      .map((el) => el.props.testID);
    expect(allCardTestIds.indexOf("subscription-card-premium")).toBeLessThan(
      allCardTestIds.indexOf("subscription-card-premium_plus"),
    );
    expect(premiumCard).toBeTruthy();
    expect(premiumPlusCard).toBeTruthy();
  });

  it("renders trainer cards when selectedRole is 'trainer'", () => {
    render(
      <SubscriptionSelectionPresenter
        {...defaultProps()}
        selectedRole="trainer"
      />,
    );
    expect(
      screen.getByTestId("trainer-subscription-card-individual_trainer"),
    ).toBeTruthy();
  });

  it("shows the empty-state message when trainer role has no available cards", () => {
    render(
      <SubscriptionSelectionPresenter
        {...defaultProps()}
        subscriptionTiers={[PREMIUM]}
        selectedRole="trainer"
      />,
    );
    expect(
      screen.getByText(/No coach subscription tiers available/),
    ).toBeTruthy();
  });

  it("renders Current status card when on a paid tier", () => {
    render(
      <SubscriptionSelectionPresenter
        {...defaultProps()}
        currentTier="premium"
        currentTierDisplayName="Premium"
      />,
    );
    expect(screen.getByTestId("current-subscription-status-card")).toBeTruthy();
  });
});

describe("SubscriptionSelectionPresenter — interactions", () => {
  it("fires onTierSelect when the premium card is tapped", () => {
    const onTierSelect = jest.fn();
    render(
      <SubscriptionSelectionPresenter
        {...defaultProps()}
        onTierSelect={onTierSelect}
      />,
    );
    fireEvent.press(screen.getByTestId("subscription-card-premium-subscribe"));
    expect(onTierSelect).toHaveBeenCalledWith("premium");
  });

  it("fires onRoleChange when role toggle pressed (user + trainer)", () => {
    const onRoleChange = jest.fn();
    render(
      <SubscriptionSelectionPresenter
        {...defaultProps()}
        selectedRole="trainer"
        onRoleChange={onRoleChange}
      />,
    );
    fireEvent.press(screen.getByTestId("role-toggle-user"));
    expect(onRoleChange).toHaveBeenCalledWith("user");
    fireEvent.press(screen.getByTestId("role-toggle-trainer"));
    expect(onRoleChange).toHaveBeenCalledWith("trainer");
  });

  it("toggles billing cycle on tap", () => {
    const onBillingCycleChange = jest.fn();
    render(
      <SubscriptionSelectionPresenter
        {...defaultProps()}
        onBillingCycleChange={onBillingCycleChange}
      />,
    );
    fireEvent.press(screen.getByTestId("billing-cycle-toggle"));
    expect(onBillingCycleChange).toHaveBeenCalledWith("yearly");
  });

  it("fires onBack from the back button", () => {
    const onBack = jest.fn();
    render(
      <SubscriptionSelectionPresenter {...defaultProps()} onBack={onBack} />,
    );
    fireEvent.press(screen.getByTestId("subscription-selection-back"));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("shows the cancel button when canCancel && !isCancelledButActive", () => {
    render(
      <SubscriptionSelectionPresenter
        {...defaultProps()}
        currentTier="premium"
        canCancel
      />,
    );
    expect(screen.getByTestId("cancel-subscription-button")).toBeTruthy();
  });

  it("hides the cancel button when isCancelledButActive (reinstate path)", () => {
    render(
      <SubscriptionSelectionPresenter
        {...defaultProps()}
        currentTier="premium"
        canCancel
        isCancelledButActive
      />,
    );
    expect(screen.queryByTestId("cancel-subscription-button")).toBeNull();
  });
});

describe("SubscriptionSelectionPresenter — no free trials", () => {
  // Neither store offers a trial since the PER-103 restructure, so no card
  // may advertise one: not to a first-time user, and not on the trainer
  // cards either.
  it("shows no trial banner on athlete cards for a first-time free user", () => {
    render(<SubscriptionSelectionPresenter {...defaultProps()} />);
    expect(screen.getAllByText("Premium").length).toBeGreaterThan(0);
    expect(screen.queryByText(/trial/i)).toBeNull();
  });

  it("shows no trial banner on coach cards", () => {
    render(
      <SubscriptionSelectionPresenter
        {...defaultProps()}
        selectedRole="trainer"
      />,
    );
    expect(screen.queryByText(/trial/i)).toBeNull();
  });
});

describe("getFeaturesList", () => {
  it("derives trainer features (client slots + AI Buddy — no analytics/export, neither is built)", () => {
    const features = getFeaturesList(INDIVIDUAL_TRAINER, true);
    expect(features).toContain("2 client slots");
    expect(features).toContain("AI Buddy Included");
  });

  // Brad, 2026-07-25: neither analytics nor export is a built feature —
  // nothing gates an analytics screen or an export path on these flags, so
  // the paywall must not sell them. Inverted from the old tests, which
  // asserted the bullets WERE rendered.
  it("never advertises analytics or export, even when the catalog flags are set", () => {
    const features = getFeaturesList(
      { ...INDIVIDUAL_TRAINER, analyticsAccess: true, exportAccess: true },
      true,
    );
    expect(features).not.toContain("Analytics & Reporting");
    expect(features).not.toContain("Data Export");
    // The rows that ARE real still render.
    expect(features).toContain("2 client slots");
    expect(features).toContain("AI Buddy Included");
  });

  it("derives user-tier features for premium — AI nutrition logging, no unbuilt claims", () => {
    const features = getFeaturesList(PREMIUM, false);
    expect(features).toContain("Unlimited workouts");
    expect(features).toContain(
      "Log food from a photo or a quick description (AI)",
    );
    // Neither exists (Brad, 2026-07-25): no workout-generation path, and
    // gym_buddy is an entitlement stub with no backend surface or UI.
    expect(features.some((f) => f.includes("AI workouts per month"))).toBe(
      false,
    );
    expect(features.some((f) => f.includes("Gym Buddy"))).toBe(false);
  });

  // M19-P0: Premium+ costs 2.3x Premium, and without these two rows its
  // card renders bullets byte-identical to Premium's apart from the AI
  // count — i.e. the flagship's entire value proposition is missing at the
  // point of sale. Driven off the catalog `features` JSONB, not tier name.
  it("renders the adaptive-suite rows for a tier whose catalog features include them", () => {
    const premiumPlus = {
      ...PREMIUM,
      tierName: "premium_plus" as const,
      aiWorkoutLimit: 30,
      features: {
        workouts: "unlimited",
        progress: true,
        loadout: true,
        mealprint: true,
      },
    };
    const features = getFeaturesList(premiumPlus, false);
    // Plain words first, the product name after (Brad, Dec 2026).
    expect(features).toContain(
      "Workouts built around your gym’s equipment (Loadout)",
    );
    expect(features).toContain("AI meal plans around your targets (Mealprint)");
    // ...and it is genuinely differentiated from the tier below it.
    expect(features).not.toEqual(getFeaturesList(PREMIUM, false));
  });

  it("omits the adaptive-suite rows for a tier whose catalog features lack them", () => {
    const features = getFeaturesList(PREMIUM, false);
    expect(features.some((f) => f.includes("Loadout"))).toBe(false);
    expect(features.some((f) => f.includes("Mealprint"))).toBe(false);
  });

  it("uses features.workouts === 'unlimited' as the unlimited signal", () => {
    const features = getFeaturesList(
      { ...PREMIUM, workoutLimit: 10, features: { workouts: "unlimited" } },
      false,
    );
    expect(features).toContain("Unlimited workouts");
  });

  it("uses numeric features.workouts value when present", () => {
    const features = getFeaturesList(
      { ...PREMIUM, workoutLimit: 10, features: { workouts: 25 } },
      false,
    );
    // The cap is a TOTAL, not a monthly allowance — advertising it as
    // monthly promised a renewing allowance the backend never grants.
    expect(features).toContain("25 workouts");
  });

  it("falls back to workoutLimit when features.workouts is absent", () => {
    const tier = {
      ...PREMIUM,
      tierName: "free" as const,
      workoutLimit: 5,
      features: { ai: true },
      aiAccess: true,
    };
    const features = getFeaturesList(tier, false);
    expect(features).toContain("5 workouts");
    expect(features).toContain(
      "Log food from a photo or a quick description (AI)",
    );
  });

  it("adds Progress tracking when features.progress is true", () => {
    const features = getFeaturesList(
      { ...PREMIUM, features: { progress: true } },
      false,
    );
    expect(features).toContain("Progress tracking");
  });
});

describe("SubscriptionSelectionPresenter — accessibility", () => {
  it("exposes accessible names/state for the back control and the billing-cycle switch", () => {
    render(
      <SubscriptionSelectionPresenter
        {...defaultProps()}
        billingCycle="yearly"
      />,
    );
    expect(screen.getByLabelText("Go back")).toBeTruthy();
    const toggle = screen.getByLabelText("Billing cycle");
    expect(toggle.props.accessibilityRole).toBe("switch");
    expect(toggle.props.accessibilityState).toEqual({ checked: true });
  });
});

describe("SubscriptionSelectionPresenter — which plan", () => {
  it("chooses the coach plan that was pressed", () => {
    const props = { ...defaultProps(), selectedRole: "trainer" as const };
    render(
      <SubscriptionSelectionPresenter {...props} subscriptionTiers={[COACH]} />,
    );
    fireEvent.press(screen.getByTestId("trainer-card-coach-pro"));
    expect(props.onTierSelect).toHaveBeenCalledWith("coach");
  });

  it("lists what each kind of plan includes", () => {
    expect(getFeaturesList(COACH, true)).toEqual([
      "15 client slots",
      "AI Buddy Included",
    ]);
    expect(
      getFeaturesList(
        { ...COACH, trainerClientLimit: null, features: {} },
        true,
      ),
    ).toEqual([]);
    expect(
      getFeaturesList({
        ...PREMIUM,
        workoutLimit: 3,
        aiAccess: false,
        features: {},
      }),
    ).toEqual(["3 workouts"]);
  });
});
