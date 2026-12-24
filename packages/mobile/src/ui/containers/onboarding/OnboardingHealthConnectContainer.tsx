import { useRouter, type Href } from "expo-router";
import { useEffect, useRef } from "react";
import { Platform } from "react-native";

import type { HealthPermissionStatus } from "@/domain/ports/health.port";
import { useHealthSync } from "@/state/health-sync";
import { ONBOARDING_ROUTES } from "@/ui/containers/OnboardingPageContainer";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { HealthSettingsPresenter } from "@/ui/presenters/HealthSettingsPresenter";
import { useOnboarding } from "@/ui/state/OnboardingProvider";

/** Only a phone that hasn't been asked gets here. */
const NOT_ASKED: HealthPermissionStatus = {
  steps: "not_determined",
  calories: "not_determined",
  bodyWeight: "not_determined",
  heartRate: "not_determined",
  sleep: "not_determined",
};

/**
 * The health data page inside onboarding (PER-242). It opens the phone's own
 * sheet straight away, and once that closes onboarding carries on, whatever was
 * chosen there: iOS doesn't say whether reading was refused, so nothing here
 * may claim it was. If the phone never answers, Back still works.
 */
export function OnboardingHealthConnectContainer() {
  const router = useRouter();
  const { health } = useAdapters();
  const { completePage, state } = useOnboarding();
  const userId = state?.userId;
  const latestUserId = useRef(userId);
  latestUserId.current = userId;
  const asked = useRef(false);
  const left = useRef(false);

  useEffect(() => {
    left.current = false;
    if (!asked.current) {
      asked.current = true;
      void (async () => {
        try {
          await health.requestPermissions();
          // Home reads the new data the next time it opens.
          useHealthSync.getState().markConnected();
        } catch (err) {
          console.warn("[onboarding] health permission request failed", err);
        }
        // Gone back while the sheet was open: the step behind is still there.
        if (left.current) return;
        if (latestUserId.current !== userId) {
          // Another account signed in meanwhile: the page behind is theirs.
          router.back();
          return;
        }
        const next = await completePage("health");
        if (next && !left.current)
          router.replace(ONBOARDING_ROUTES[next] as Href);
      })();
    }
    return () => {
      left.current = true;
    };
  }, [completePage, health, router, userId]);

  return (
    <HealthSettingsPresenter
      provider={Platform.OS === "android" ? "health_connect" : "apple_health"}
      isAvailable
      permissionStatus={NOT_ASKED}
      isReading={false}
      isRequesting
      stepsToday={null}
      heartRateLatest={null}
      onBack={() => router.back()}
      onConnect={() => {}}
      onInstallProvider={() => {}}
    />
  );
}
