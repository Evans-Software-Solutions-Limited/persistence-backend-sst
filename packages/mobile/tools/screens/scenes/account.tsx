import type { ComponentProps, ReactNode } from "react";
import { View } from "react-native";

import type { SubscriptionTier } from "@/domain/models/subscription";
import type { SyncQueueEntry } from "@/domain/ports/storage.port";
import { CancelSubscriptionModal } from "@/ui/components/subscription/CancelSubscriptionModal";
import { SyncBlockedBanner } from "@/ui/components/subscription/SyncBlockedBanner";
import { SyncFailedBanner } from "@/ui/components/subscription/SyncFailedBanner";
import { ForgotPasswordPresenter } from "@/ui/presenters/ForgotPasswordPresenter";
import { IOSPurchaseFlowPresenter } from "@/ui/presenters/IOSPurchaseFlowPresenter";
import {
  OnboardingAccountConfirmationPresenter,
  OnboardingIntentPresenter,
  OnboardingOfflinePlansPresenter,
  OnboardingRolePresenter,
  OnboardingWelcomePresenter,
} from "@/ui/presenters/OnboardingPresenter";
import { OnboardingHealthPresenter } from "@/ui/presenters/onboarding/OnboardingHealthPresenter";
import { OnboardingLanguagePresenter } from "@/ui/presenters/onboarding/OnboardingLanguagePresenter";
import { RestoreAccountPresenter } from "@/ui/presenters/RestoreAccountPresenter";
import { SetNewPasswordPresenter } from "@/ui/presenters/SetNewPasswordPresenter";
import { SignInPresenter } from "@/ui/presenters/SignInPresenter";
import { SignUpPresenter } from "@/ui/presenters/SignUpPresenter";
import { SubscriptionSelectionPresenter } from "@/ui/presenters/SubscriptionSelectionPresenter";
import { SubscriptionSuccessPresenter } from "@/ui/presenters/SubscriptionSuccessPresenter";
import { SyncBlockedPresenter } from "@/ui/presenters/SyncBlockedPresenter";
import { SyncFailedPresenter } from "@/ui/presenters/SyncFailedPresenter";
import { WorkoutLimitLockedPresenter } from "@/ui/presenters/WorkoutLimitLockedPresenter";
import type { Scene } from ".";

const noop = () => undefined;

const signIn: ComponentProps<typeof SignInPresenter> = {
  email: "",
  password: "",
  onEmailChange: noop,
  onPasswordChange: noop,
  onSubmit: noop,
  onOAuth: noop,
  onForgotPassword: noop,
  onSignUp: noop,
  isLoading: false,
  oauthLoading: null,
  error: null,
};

const signUp: ComponentProps<typeof SignUpPresenter> = {
  email: "sam@example.com",
  password: "",
  confirmPassword: "",
  emailUpdates: false,
  onEmailUpdatesChange: noop,
  onEmailChange: noop,
  onPasswordChange: noop,
  onConfirmPasswordChange: noop,
  onSubmit: noop,
  onOAuth: noop,
  onSignIn: noop,
  isLoading: false,
  oauthLoading: null,
  error: null,
  confirmationSent: false,
};

const forgot: ComponentProps<typeof ForgotPasswordPresenter> = {
  email: "sam@example.com",
  onEmailChange: noop,
  onSubmit: noop,
  onBackToSignIn: noop,
  isLoading: false,
  error: null,
  isSuccess: false,
};

const newPassword: ComponentProps<typeof SetNewPasswordPresenter> = {
  password: "",
  confirmPassword: "",
  onPasswordChange: noop,
  onConfirmPasswordChange: noop,
  onSubmit: noop,
  isLoading: false,
  error: null,
  isSuccess: false,
};

const role: ComponentProps<typeof OnboardingRolePresenter> = {
  path: "athlete",
  band: null,
  trainsSelf: null,
  onPathChange: noop,
  onBandChange: noop,
  onTrainsSelfChange: noop,
  onBack: noop,
  onContinue: noop,
  onSkip: noop,
};

const intent = {
  onChange: noop,
  onBack: noop,
  onContinue: noop,
  onSkip: noop,
};

const price = (monthly: string, annual: string, each: string) => ({
  monthly: Number(monthly),
  annual: Number(annual),
  monthlyLabel: `£${monthly}`,
  annualLabel: `£${annual}`,
  annualMonthlyEquivalentLabel: `£${each}`,
});

const plans: ComponentProps<typeof IOSPurchaseFlowPresenter> = {
  tierPricing: {
    free: { monthly: 0, annual: null },
    premium: price("16.99", "139.99", "11.67"),
    premium_plus: price("29.99", "249.99", "20.83"),
    individual_trainer: price("18.99", "159.99", "13.33"),
    start_up_coach_plus: price("34.99", "289.99", "24.17"),
    coach: price("59.99", "499.99", "41.67"),
    coach_pro: price("99.99", "839.99", "70.00"),
  },
  isLoading: false,
  errorMessage: null,
  isUnavailable: false,
  billingCycle: "yearly",
  currentBillingCycle: null,
  currentTier: "free",
  selectedRole: "user",
  purchasableTiers: new Set([
    "premium",
    "premium_plus",
    "individual_trainer",
    "start_up_coach_plus",
    "coach",
    "coach_pro",
  ]),
  isTierTrialEligible: () => true,
  isTierIntroOfferEligible: () => true,
  tierTrialDays: () => 7,
  tierPayUpFrontOffer: () => null,
  hasTrialEligibilityData: true,
  monthlyOnlyTiers: new Set(),
  subscriptionEndsAt: null,
  isCancelledButActive: false,
  currentTierDisplayName: "Free",
  isProcessing: false,
  processingPhase: null,
  isRestoring: false,
  screen: "plans",
  onBillingCycleChange: noop,
  onTierSelect: noop,
  onRoleChange: noop,
  onPersonaSelect: noop,
  onChangePlan: noop,
  onContinueFree: noop,
  onBack: noop,
  onRetry: noop,
  onRestore: noop,
  onManageInAppStore: noop,
};

const premium: SubscriptionTier = {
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

const coachTier: SubscriptionTier = {
  ...premium,
  tierName: "coach",
  displayName: "Coach",
  isTrainerTier: true,
  trainerClientLimit: 15,
  priceMonthly: 59.99,
  priceYearly: 499.99,
  analyticsAccess: true,
  exportAccess: true,
  features: { ai_buddy: true, trainer_clients: 15 },
};

const selection: ComponentProps<typeof SubscriptionSelectionPresenter> = {
  subscriptionTiers: [
    premium,
    {
      ...premium,
      tierName: "premium_plus",
      displayName: "Premium+",
      priceMonthly: 29.99,
      priceYearly: 299.99,
      stripePriceIdMonthly: null,
      stripePriceIdYearly: null,
    },
    {
      ...coachTier,
      tierName: "individual_trainer",
      displayName: "Individual Trainer",
      trainerClientLimit: 2,
      priceMonthly: 14.99,
      priceYearly: 149.99,
    },
    coachTier,
  ],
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
  onBillingCycleChange: noop,
  onTierSelect: noop,
  onRoleChange: noop,
  onBack: noop,
  onRetry: noop,
  onCancelSubscription: noop,
};

const waiting = (id: number, status: SyncQueueEntry["status"]) =>
  ({
    id,
    entityType: "workout",
    entityId: `w-${id}`,
    operation: "create",
    payload: "{}",
    endpoint: "/workouts",
    method: "POST",
    status,
    retryCount: 3,
    maxRetries: 3,
    errorMessage: "HTTP 500: boom",
    createdAt: "2026-05-23T10:00:00.000Z",
    entitlementVerdict: null,
    idempotencyKey: null,
    nextAttemptAt: null,
    deferCount: 0,
    dispatchCount: 0,
    deferKind: null,
  }) satisfies SyncQueueEntry;

const benefits = [
  {
    icon: "infinite",
    title: "Unlimited workouts",
    description: "Create as many as you like.",
  },
  {
    icon: "sparkles",
    title: "Loadout",
    description: "Train with your gym equipment.",
  },
];

const page = (children: ReactNode) => (
  <View style={{ padding: 16, paddingTop: 60, gap: 12 }}>{children}</View>
);

export const accountScenes: Readonly<Record<string, Scene>> = {
  "account-sign-in": { render: () => <SignInPresenter {...signIn} /> },
  "account-sign-in-error": {
    render: () => (
      <SignInPresenter
        {...signIn}
        email="sam@example.com"
        password="wrong"
        error="Invalid login credentials"
      />
    ),
  },
  "account-sign-in-busy": {
    render: () => <SignInPresenter {...signIn} isLoading />,
  },
  "account-sign-in-google-busy": {
    render: () => <SignInPresenter {...signIn} oauthLoading="google" />,
  },
  "account-sign-up": { render: () => <SignUpPresenter {...signUp} /> },
  "account-sign-up-error": {
    render: () => (
      <SignUpPresenter {...signUp} error="Passwords do not match" />
    ),
  },
  "account-sign-up-sent": {
    render: () => <SignUpPresenter {...signUp} confirmationSent />,
  },
  "account-sign-up-exists": {
    render: () => (
      <SignUpPresenter {...signUp} confirmationSent mayAlreadyExist />
    ),
  },
  "account-forgot": { render: () => <ForgotPasswordPresenter {...forgot} /> },
  "account-forgot-error": {
    render: () => (
      <ForgotPasswordPresenter {...forgot} error="Too many requests" />
    ),
  },
  "account-forgot-sent": {
    render: () => <ForgotPasswordPresenter {...forgot} isSuccess />,
  },
  "account-new-password": {
    render: () => (
      <SetNewPasswordPresenter {...newPassword} error="Password too short" />
    ),
  },
  "account-new-password-done": {
    render: () => <SetNewPasswordPresenter {...newPassword} isSuccess />,
  },
  "account-restore": {
    render: () => (
      <RestoreAccountPresenter
        purgeAfter="2027-01-20T00:00:00.000Z"
        isRestoring={false}
        onRestore={noop}
        onSignOut={noop}
      />
    ),
  },
  "account-restore-busy": {
    render: () => (
      <RestoreAccountPresenter
        purgeAfter={null}
        isRestoring
        onRestore={noop}
        onSignOut={noop}
      />
    ),
  },
  "account-welcome": {
    render: () => (
      <OnboardingWelcomePresenter
        hasHealthStep
        onBack={noop}
        onContinue={noop}
        onSkip={noop}
      />
    ),
  },
  "account-role": { render: () => <OnboardingRolePresenter {...role} /> },
  "account-role-empty": {
    render: () => <OnboardingRolePresenter {...role} path={null} />,
  },
  "account-role-coach": {
    render: () => (
      <OnboardingRolePresenter {...role} path="coach" band="6_15" trainsSelf />
    ),
  },
  "account-nutrition": {
    render: () => (
      <OnboardingIntentPresenter
        {...intent}
        kind="nutrition"
        value="nutrition_meal_plans"
      />
    ),
  },
  "account-training": {
    render: () => (
      <OnboardingIntentPresenter
        {...intent}
        kind="training"
        value="training_loadout"
      />
    ),
  },
  "account-confirmed": {
    render: () => (
      <OnboardingAccountConfirmationPresenter
        benefits={benefits}
        tierDisplayName="Premium+"
        expiresAt="2027-12-25T00:00:00.000Z"
        onContinue={noop}
      />
    ),
  },
  "account-offline-plans": {
    render: () => (
      <OnboardingOfflinePlansPresenter
        onFinish={noop}
        onRetry={noop}
        onBack={noop}
      />
    ),
  },
  "account-health": {
    render: () => (
      <OnboardingHealthPresenter
        step="Step 2 of 7"
        provider="Apple Health"
        onBack={noop}
        onConnect={noop}
        onNotNow={noop}
      />
    ),
  },
  "account-language": {
    render: () => (
      <OnboardingLanguagePresenter
        languages={["en", "de"]}
        language="de"
        onLanguageChange={noop}
        countries={["en-GB", "de-DE"]}
        country="en-GB"
        onCountryChange={noop}
        waiting="offline"
        onContinue={noop}
        onSkip={noop}
      />
    ),
  },
  "account-plans": { render: () => <IOSPurchaseFlowPresenter {...plans} /> },
  "account-plans-monthly": {
    render: () => (
      <IOSPurchaseFlowPresenter
        {...plans}
        billingCycle="monthly"
        currentTier="premium"
        currentBillingCycle="monthly"
        currentTierDisplayName="Premium"
        isTierTrialEligible={() => false}
      />
    ),
  },
  "account-plans-coach": {
    coach: true,
    render: () => (
      <IOSPurchaseFlowPresenter {...plans} selectedRole="trainer" />
    ),
  },
  "account-plans-recommended": {
    render: () => (
      <IOSPurchaseFlowPresenter
        {...plans}
        onboardingRecommendation={{
          recommendedTier: "premium_plus",
          reasons: ["You want meal plans", "You train with your own kit"],
          fromAnswers: true,
          onContinueFree: noop,
          onSkip: noop,
        }}
      />
    ),
  },
  "account-plans-persona": {
    render: () => <IOSPurchaseFlowPresenter {...plans} screen="persona" />,
  },
  "account-plans-manage": {
    render: () => (
      <IOSPurchaseFlowPresenter
        {...plans}
        screen="manage"
        currentTier="premium_plus"
        currentBillingCycle="yearly"
        currentTierDisplayName="Premium+"
        subscriptionEndsAt="2027-01-20T00:00:00.000Z"
        inTrial
      />
    ),
  },
  "account-plans-busy": {
    render: () => (
      <IOSPurchaseFlowPresenter
        {...plans}
        isProcessing
        processingPhase="purchasing"
      />
    ),
  },
  "account-plans-loading": {
    render: () => <IOSPurchaseFlowPresenter {...plans} isLoading />,
  },
  "account-plans-error": {
    render: () => (
      <IOSPurchaseFlowPresenter {...plans} errorMessage="Couldn't load plans" />
    ),
  },
  "account-plans-unavailable": {
    render: () => <IOSPurchaseFlowPresenter {...plans} isUnavailable />,
  },
  "account-card-plans": {
    render: () => <SubscriptionSelectionPresenter {...selection} />,
  },
  "account-card-plans-current": {
    render: () => (
      <SubscriptionSelectionPresenter
        {...selection}
        billingCycle="yearly"
        currentTier="premium"
        currentTierDisplayName="Premium"
        canCancel
        isOffline
        subscriptionEndsAt="2027-01-20T00:00:00.000Z"
        scheduledChange={{
          nextTierDisplayName: "Free",
          effectiveAt: "2027-01-20T00:00:00.000Z",
          currentTierActiveUntil: "2027-01-20T00:00:00.000Z",
          currentTierDisplayName: "Premium",
        }}
      />
    ),
  },
  "account-card-plans-coach": {
    coach: true,
    render: () => (
      <SubscriptionSelectionPresenter {...selection} selectedRole="trainer" />
    ),
  },
  "account-card-plans-ended": {
    render: () => (
      <SubscriptionSelectionPresenter
        {...selection}
        currentTier="premium"
        currentTierDisplayName="Premium"
        isCancelledButActive
        subscriptionEndsAt="2027-01-20T00:00:00.000Z"
      />
    ),
  },
  "account-card-plans-error": {
    render: () => (
      <SubscriptionSelectionPresenter
        {...selection}
        subscriptionTiers={[]}
        errorMessage="Couldn't load plans"
      />
    ),
  },
  "account-card-plans-loading": {
    render: () => (
      <SubscriptionSelectionPresenter
        {...selection}
        subscriptionTiers={[]}
        isLoading
        isSlowLoading
      />
    ),
  },
  "account-cancel-plan": {
    render: () => (
      <View style={{ flex: 1 }}>
        <SubscriptionSelectionPresenter {...selection} />
        <CancelSubscriptionModal
          subscriptionEndsAt="2027-01-20T00:00:00.000Z"
          onConfirm={noop}
          onDismiss={noop}
          isProcessing={false}
        />
      </View>
    ),
  },
  "account-plan-success": {
    render: () => (
      <SubscriptionSuccessPresenter
        successMessage="Welcome to Premium"
        benefits={benefits}
        isTrainerTier
        onGoToHome={noop}
        onManageClients={noop}
      />
    ),
  },
  "account-sync-blocked": {
    render: () => (
      <SyncBlockedPresenter
        groups={[
          {
            key: "premium",
            upgradeTo: "premium",
            upgradePriceMonthly: 12.99,
            entries: [
              waiting(1, "blocked_entitlement"),
              waiting(2, "blocked_entitlement"),
            ],
          },
          {
            key: "none",
            upgradeTo: null,
            upgradePriceMonthly: null,
            entries: [waiting(3, "blocked_entitlement")],
          },
        ]}
        onUpgrade={noop}
        onDiscardGroup={noop}
        onContactSupport={noop}
      />
    ),
  },
  "account-sync-failed": {
    render: () => (
      <SyncFailedPresenter
        entries={[waiting(1, "failed"), waiting(2, "failed")]}
        onRetry={noop}
        onDiscard={noop}
      />
    ),
  },
  "account-sync-clear": {
    render: () =>
      page(
        <>
          <SyncBlockedPresenter
            groups={[]}
            onUpgrade={noop}
            onDiscardGroup={noop}
            onContactSupport={noop}
          />
          <SyncFailedPresenter entries={[]} onRetry={noop} onDiscard={noop} />
        </>,
      ),
  },
  "account-sync-banners": {
    render: () =>
      page(
        <>
          <SyncBlockedBanner
            total={3}
            upgradeTargetLabel="Premium"
            onReview={noop}
          />
          <SyncFailedBanner total={2} onReview={noop} />
        </>,
      ),
  },
  "account-limit": {
    render: () => (
      <WorkoutLimitLockedPresenter
        used={3}
        limit={3}
        onGoToWorkouts={noop}
        onUpgrade={noop}
      />
    ),
  },
};
