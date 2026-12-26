import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";

import { useDrawer } from "@/state/drawer";
import { useHealthSync } from "@/state/health-sync";
import { useUserMode } from "@/state/user-mode";
import { useAuth } from "@/ui/hooks/useAuth";
import { useDeleteAccountFlow } from "@/ui/hooks/useDeleteAccountFlow";
import { useHealthData } from "@/ui/hooks/useHealthData";
import { useModeSwitch } from "@/ui/hooks/useModeSwitch";
import { marketsOffered } from "@/application/foodMarket";
import { languagesOffered } from "@/application/language";
import { useMySubscription } from "@/ui/hooks/useMySubscription";
import { useSavedFoodMarket } from "@/ui/hooks/useSavedFoodMarket";
import { isAppearanceOffered, useAppearance } from "@/ui/theme/appearance";
import { useProfilePage } from "@/ui/hooks/useProfilePage";
import { isInTrial } from "@/domain/services/subscriptionService";
import { computeAge, initialsOf } from "@/shared/utils";
import { ProfileDrawerPresenter } from "@/ui/presenters/ProfileDrawerPresenter";

/**
 * <ProfileDrawerContainer> — wires the ProfileDrawer body to live data.
 *
 * Spec: specs/08-profile-settings/design.md § <ProfileDrawerContainer>
 *       + § Revised 2026-05-31 § G (authoritative plumbing — real hooks)
 *       specs/14-navigation/design.md § <ProfileDrawer> mount-point
 *
 * Mounted ALWAYS at (app)/_layout.tsx (14-navigation); the <SideMenu>'s
 * `visible` prop (from useDrawer().open) drives the slide animation so a
 * parent-driven close slides OUT rather than unmounting.
 */
export function ProfileDrawerContainer() {
  const open = useDrawer((s) => s.open);
  const closeDrawer = useDrawer((s) => s.closeDrawer);
  const mode = useUserMode((s) => s.mode);
  const isTrainerEligible = useUserMode((s) => s.isTrainerEligible);
  const { switchMode } = useModeSwitch();

  // `open` gates every hook below's AUTOMATIC fetch (not the cache read, not
  // `refresh()`) — this drawer is root-mounted always (feedback_sheets_mount_
  // at_root), so without this its profile/subscription reads
  // fired on every cold launch regardless of whether the drawer was ever
  // opened, feeding the launch-time 503 storm (7 always-mounted sheets ×
  // their data hooks vs. a 10-concurrency Lambda quota).
  const {
    payload,
    error: profileFetchError,
    isRefreshing: isProfileRefreshing,
    isAutoRetrying: isProfileAutoRetrying,
    refresh: refreshProfile,
  } = useProfilePage(open);
  const profileData = payload?.profile;
  // Errored empty state (QA-9): the fetch failed and there's nothing cached to
  // show. `useProfilePage` auto-retries a bounded number of times; we only
  // surface the error once those are exhausted — `isAutoRetrying` stays true
  // through the backoff gaps (when `isRefreshing` momentarily drops), so the
  // loader holds continuously instead of flickering the error card in and out.
  const profileErrored =
    payload === null &&
    profileFetchError !== null &&
    !isProfileRefreshing &&
    !isProfileAutoRetrying;
  // No explicit `refetch()` on open: enabling the query re-validates it, and a
  // refetch on top would send a second request. It also re-settles trainer
  // eligibility, fed from the same query via `useUserModeEligibility`.
  const { data: subscription } = useMySubscription(open);
  const foodMarket = useSavedFoodMarket(open);
  const appearance = useAppearance((s) => s.preference);
  const health = useHealthData();
  const { signOut } = useAuth();
  // App Store Guideline 5.1.1(v) — same flow the Privacy screen runs.
  const deleteAccountFlow = useDeleteAccountFlow();
  const [isSigningOut, setIsSigningOut] = useState(false);

  const healthConnected =
    health.isAvailable &&
    (health.permissionStatus.steps === "granted" ||
      health.permissionStatus.bodyWeight === "granted");

  // The drawer is mounted permanently (sibling of the Stack), so its own
  // useHealthData() instance only re-reads on mount / AppState='active' — it
  // wouldn't notice a grant made on the Health connect screen, leaving the
  // "connected" badge stale until the app next foregrounds. Subscribe to the
  // shared grant signal and force a fresh read when it bumps (same bridge
  // HomeContainer uses for the rings). Bypass is fine here: it fires only on
  // an actual grant, not on every render.
  const refreshHealth = health.refresh;
  const healthRevision = useHealthSync((s) => s.revision);
  const seenHealthRevisionRef = useRef(healthRevision);
  useEffect(() => {
    if (seenHealthRevisionRef.current === healthRevision) return;
    seenHealthRevisionRef.current = healthRevision;
    void refreshHealth();
  }, [healthRevision, refreshHealth]);

  // Close the drawer then navigate to the sub-page.
  const pushFrom = useCallback(
    (path: string) => {
      closeDrawer();
      router.push(path as never);
    },
    [closeDrawer],
  );

  // Close the drawer BEFORE opening the confirm alerts. `useDrawer` is plain
  // in-memory zustand with no reset on auth change, so an open drawer survives
  // the session teardown: signing back in within the 30-day window routes to
  // `(app)/restore-account`, where this drawer is permanently mounted, and it
  // would render over the one screen the user needs to recover their
  // account. `onSignOut` below closes for the same reason. The native alerts
  // render above the menu regardless, so closing first costs nothing.
  const onDeleteAccount = useCallback(() => {
    closeDrawer();
    deleteAccountFlow();
  }, [closeDrawer, deleteAccountFlow]);

  const onSignOut = useCallback(async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    try {
      await signOut();
      closeDrawer();
    } catch {
      // useAuth captures the error for display. As of the offline-resilient
      // sign-out, a failed remote revoke still tears down local state, so
      // AuthGate redirects to sign-in regardless — this catch just prevents an
      // unhandled rejection (closeDrawer is skipped, but the redirect unmounts
      // the drawer anyway).
    } finally {
      setIsSigningOut(false);
    }
  }, [isSigningOut, signOut, closeDrawer]);

  return (
    <ProfileDrawerPresenter
      visible={open}
      onClose={closeDrawer}
      profile={
        profileData
          ? {
              name: profileData.fullName ?? "",
              email: profileData.email ?? "",
              initials: initialsOf(profileData.fullName),
              age: computeAge(profileData.dateOfBirth),
              weightKg: profileData.weightKg ?? undefined,
              weightUnit: profileData.weightUnit ?? "kg",
            }
          : undefined
      }
      subscription={
        subscription
          ? {
              tier: subscription.tierName,
              inTrial: isInTrial(subscription),
            }
          : undefined
      }
      profileErrored={profileErrored}
      onRetryProfile={() => void refreshProfile()}
      healthConnected={healthConnected}
      mode={mode}
      isTrainerEligible={isTrainerEligible}
      clientCount={undefined}
      isSigningOut={isSigningOut}
      onSwitchMode={switchMode}
      onOpenProfile={() => pushFrom("/(app)/profile/edit")}
      onOpenHealth={() => pushFrom("/(app)/profile/health")}
      onOpenSubscription={() => pushFrom("/(auth)/subscription-selection")}
      onOpenNotifications={() => pushFrom("/(app)/profile/notifications")}
      onOpenSettings={() => pushFrom("/(app)/profile/privacy-settings")}
      onOpenLanguage={
        languagesOffered().length > 1
          ? () => pushFrom("/(app)/profile/language")
          : undefined
      }
      appearance={appearance}
      onOpenAppearance={
        isAppearanceOffered()
          ? () => pushFrom("/(app)/profile/appearance")
          : undefined
      }
      foodMarket={foodMarket}
      onOpenFoodMarket={
        marketsOffered().length > 1
          ? () => pushFrom("/(app)/profile/food-market")
          : undefined
      }
      onDeleteAccount={onDeleteAccount}
      onSignOut={onSignOut}
    />
  );
}
