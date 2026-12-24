import { SUBSCRIPTION_CATALOG } from "@persistence/subscription-catalog";
import type { MySubscription } from "@/domain/models/subscription";
import { t } from "@persistence/i18n";

export interface OnboardingBenefit {
  title: string;
  description: string;
}

/** Describe current access, including server-owned limits, without selling a plan. */
export function getOnboardingBenefits(
  subscription: MySubscription,
): OnboardingBenefit[] {
  const benefits: OnboardingBenefit[] = [
    {
      title:
        subscription.workoutLimit === null
          ? t("account:onboarding.unlimitedWorkouts")
          : t("account:onboarding.benefit.plans"),
      description:
        subscription.workoutLimit === null
          ? t("account:onboarding.benefit.unlimitedBody")
          : t("account:onboarding.benefit.limitBody", {
              count: subscription.workoutLimit,
            }),
    },
    {
      title: t("account:onboarding.benefit.together"),
      description: t("account:onboarding.benefit.togetherBody"),
    },
  ];
  if (subscription.aiAccess) {
    benefits.push({
      title: t("account:onboarding.benefit.logging"),
      description: t("account:onboarding.benefit.loggingBody"),
    });
  }
  if (
    SUBSCRIPTION_CATALOG.find((tier) => tier.id === subscription.tierName)
      ?.suite
  ) {
    benefits.push(
      {
        title: t("account:onboarding.benefit.loadout"),
        description: t("account:onboarding.benefit.loadoutBody"),
      },
      {
        title: t("account:onboarding.benefit.mealprint"),
        description: t("account:onboarding.benefit.mealprintBody"),
      },
    );
  }
  if (subscription.isTrainerTier) {
    benefits.push({
      title: t("account:onboarding.benefit.coaching"),
      description:
        subscription.trainerClientLimit === null
          ? t("account:onboarding.benefit.coachingUnlimitedBody")
          : t("account:onboarding.benefit.coachingBody", {
              count: subscription.trainerClientLimit,
            }),
    });
    if (subscription.aiAccess) {
      benefits.push({
        title: t("account:onboarding.benefit.insights"),
        description: t("account:onboarding.benefit.insightsBody"),
      });
    }
  }
  return benefits;
}
