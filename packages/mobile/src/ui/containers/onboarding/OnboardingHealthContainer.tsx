import { View } from "@tamagui/core";
import { useRouter, type Href } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";

import { canAskForHealth } from "@/application/onboardingOffers";
import { onboardingStep } from "@/domain/models/onboarding";
import { PLogoDrawLoader } from "@/ui/components/PLogoDrawLoader";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useT } from "@/ui/hooks/useT";
import { OnboardingHealthPresenter } from "@/ui/presenters/onboarding/OnboardingHealthPresenter";

/**
 * The health data step (PER-242). Resuming can open it on a phone with no
 * health data, or one already asked: that phone moves on. Only while it is the
 * page on screen (`active`), or it would move someone already further along.
 */
export function OnboardingHealthContainer({
  active,
  onNothingToAsk,
  onBack,
  onSkip,
}: {
  active: boolean;
  onNothingToAsk: () => void;
  onBack: () => void;
  onSkip: () => void;
}) {
  const t = useT();
  const router = useRouter();
  const { health } = useAdapters();
  const [asks, setAsks] = useState(false);
  const moveOn = useRef(onNothingToAsk);
  moveOn.current = onNothingToAsk;

  useEffect(() => {
    if (!active) return;
    let current = true;
    void canAskForHealth(health).then((answer) => {
      if (!current) return;
      if (answer) setAsks(true);
      else moveOn.current();
    });
    return () => {
      current = false;
    };
  }, [active, health]);

  if (!asks) {
    return (
      <View flex={1} alignItems="center" justifyContent="center">
        <PLogoDrawLoader />
      </View>
    );
  }
  return (
    <OnboardingHealthPresenter
      step={t("account:onboarding.stepOf", onboardingStep("health", true))}
      provider={Platform.OS === "android" ? "Health Connect" : "Apple Health"}
      onBack={onBack}
      onConnect={() => router.push("/(onboarding)/health-connect" as Href)}
      onNotNow={onSkip}
    />
  );
}
