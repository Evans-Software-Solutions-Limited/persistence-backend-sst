import Constants from "expo-constants";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert } from "react-native";
import type {
  ProfilePageRole,
  ProfilePageSubscription,
  ProfilePageData,
} from "@/domain/models/profilePage";
import type {
  SubscriptionStatus,
  SubscriptionTierName,
} from "@/domain/models/subscription";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useAvatarUpload } from "@/ui/hooks/useAvatarUpload";
import { useMySubscription } from "@/ui/hooks/useMySubscription";
import { useProfilePage } from "@/ui/hooks/useProfilePage";
import { notifyMyCoachesChanged } from "@/ui/hooks/useMyCoaches";
import { ProfilePresenter } from "@/ui/presenters/ProfilePresenter";
import { t } from "@persistence/i18n";
import { useLanguage } from "@/ui/hooks/useT";

/**
 * Container for the Profile tab. Owns:
 *  - cache-and-subscribe to `/profile/page` via `useProfilePage`
 *  - all navigation handlers for menu items + subscription
 *  - sign-out flow (re-entrant guarded via ref, same pattern as M0)
 *  - avatar picker + upload + remove via `useAvatarUpload` (M6 PR-3)
 *
 * Spec: specs/milestones/M6-profile/BACKEND_BRIEF.md
 */

const USER_ROLE_LABEL: Record<ProfilePageRole, string> = {
  get user() {
    return t("account:page.role.user");
  },
  get personal_trainer() {
    return t("account:page.role.trainer");
  },
  get physiotherapist() {
    return t("account:page.role.physio");
  },
  get admin() {
    return t("account:page.role.admin");
  },
};

function deriveAppVersion(): string {
  const fromExpo = Constants.expoConfig?.version;
  if (typeof fromExpo === "string" && fromExpo.length > 0) return fromExpo;
  const fromNative =
    Constants.nativeAppVersion ??
    (Constants as unknown as { nativeApplicationVersion?: string })
      .nativeApplicationVersion;
  if (typeof fromNative === "string" && fromNative.length > 0)
    return fromNative;
  return "—";
}

function deriveDisplayName(
  profile: ProfilePageData["profile"] | null,
  sessionEmail: string | null,
): string | null {
  if (profile?.fullName && profile.fullName.trim().length > 0) {
    return profile.fullName;
  }
  if (profile?.username && profile.username.trim().length > 0) {
    return profile.username;
  }
  return sessionEmail;
}

export function ProfileContainer() {
  const router = useRouter();
  const { session, signOut } = useAuth();
  const { api, storage } = useAdapters();
  const profilePage = useProfilePage();
  // Source the badge from `useMySubscription` rather than the
  // ProfilePage payload because the badge requires the typed
  // `SubscriptionTierName` enum + the full `SubscriptionStatus` enum,
  // and the ProfilePage shape carries `tierName: string | null` and
  // `status: ProfilePageSubscriptionStatus | null` (the loose legacy
  // DB shape). Both calls share the same React Query key per
  // useMySubscription.ts, so this is a cache hit after first mount.
  // See specs/11-payments-subscriptions/design.md § Per-screen feature-
  // gate integration > Wave 2 Progress / Health / Profile subset.
  const mySubscription = useMySubscription();

  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  // Ref-based guard mirroring M0: two taps in the same event-loop turn
  // would both pass a state-based guard because React batches the
  // setIsSigningOut(true) update. A ref mutates synchronously, so the
  // second tap returns immediately. Same pattern as
  // `ExerciseListContainer.triggerRefresh`.
  const isSigningOutRef = useRef(false);

  const handleSignOut = useCallback(async () => {
    if (isSigningOutRef.current) return;
    isSigningOutRef.current = true;
    setIsSigningOut(true);
    setSignOutError(null);
    try {
      await signOut();
      // AuthGate in the root layout redirects to /(auth)/sign-in once
      // session flips to null; no manual navigation needed here.
    } catch (err) {
      setSignOutError(
        err instanceof Error ? err.message : t("account:page.signOutFailed"),
      );
    } finally {
      setIsSigningOut(false);
      isSigningOutRef.current = false;
    }
  }, [signOut]);

  const promptSignOut = useCallback(() => {
    Alert.alert(t("account:page.signOut"), t("account:page.signOutBody"), [
      { text: t("cancel"), style: "cancel" },
      {
        text: t("account:page.signOut"),
        style: "destructive",
        onPress: () => {
          void handleSignOut();
        },
      },
    ]);
  }, [handleSignOut]);

  // Refresh on focus — mirrors HomeContainer. The hook's inFlightRef
  // dedupes same-user concurrent calls so the cost is at most one
  // GET /profile/page per focus.
  const refresh = profilePage.refresh;
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  // Leave coach (spec 25 coach↔client offboarding AC-4.2). A ref guards a
  // double-tap opening two Alerts (and firing two DELETEs) — same posture as
  // `promptSignOut`'s state guard, but ref-based because Alert presentation
  // is async and a second tap can land before a state update re-renders.
  const isLeavingCoachRef = useRef(false);
  const onLeaveTrainer = useCallback(
    (relationshipId: string, coachName: string | null) => {
      if (isLeavingCoachRef.current) return;
      isLeavingCoachRef.current = true;
      Alert.alert(
        coachName
          ? t("account:page.leaveTitle", { name: coachName })
          : t("account:page.leaveTitleUnnamed"),
        t("account:page.leaveBody"),
        [
          {
            text: t("cancel"),
            style: "cancel",
            onPress: () => {
              isLeavingCoachRef.current = false;
            },
          },
          {
            text: t("account:page.leave"),
            style: "destructive",
            onPress: async () => {
              try {
                const result = await api.leaveCoach(relationshipId);
                if (!result.ok) {
                  Alert.alert(
                    t("account:page.leaveFailed"),
                    result.error.message,
                    [{ text: t("account:ok") }],
                  );
                  return;
                }
                // Assigned workouts/programmes are torn down server-side —
                // drop the cached Home aggregate so it re-fetches without the
                // ex-coach's content. Habits/goals are KEPT under offboarding
                // (hybrid teardown) so their cache is untouched.
                const userId = session?.userId;
                if (userId) {
                  storage.invalidateHome(userId);
                  // PER-126: their chip (and, with no coach left, the Coach
                  // tab) goes now, not on the next coaching refresh.
                  storage.removeCachedMyCoach(userId, relationshipId);
                  notifyMyCoachesChanged();
                }
                void refresh();
              } finally {
                isLeavingCoachRef.current = false;
              }
            },
          },
        ],
        // Android tap-outside / hardware-back fires neither button's onPress;
        // reset the guard here too or the button stays dead for the session.
        {
          cancelable: true,
          onDismiss: () => {
            isLeavingCoachRef.current = false;
          },
        },
      );
    },
    [api, storage, session, refresh],
  );

  const avatarUrl = profilePage.payload?.profile.avatarUrl ?? null;
  const avatarUpload = useAvatarUpload(avatarUrl);
  // After an upload/remove succeeds, the hook bumps `cacheKey` and clears
  // the storage cache. Refresh from the network so the view-model picks up
  // the updated `avatarUrl` (null after remove, new public URL after upload)
  // while the user is still on the screen — useFocusEffect only fires on
  // tab re-enter, which is too late if the user uploads then stays put.
  useEffect(() => {
    if (avatarUpload.cacheKey === 0) return;
    void profilePage.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avatarUpload.cacheKey, profilePage.refresh]);
  const onSelectProfilePicture = avatarUpload.showAvatarSheet;

  const onManageSubscription = useCallback(() => {
    // Legacy parity (persistence-mobile/app/(tabs)/profile.tsx:613):
    // "Navigate to unified subscription selection screen". Manage /
    // Upgrade / Become-Trainer all route to Selection in legacy — it
    // IS the subscription experience (current-plan card, scheduled
    // change display, role toggle, full tier picker, cancel modal).
    // AuthGate exempts /(auth)/subscription-selection for signed-in
    // users via `inPostAuthSubscriptionFlow` (app/_layout.tsx:79).
    router.push("/(auth)/subscription-selection" as never);
  }, [router]);

  const onUpgradeSubscription = useCallback(() => {
    // M10: free + basic tiers route through Selection (full role
    // toggle + tier-comparison UI). Management is for premium ↔ basic
    // user-tier changes only.
    router.push("/(auth)/subscription-selection" as never);
  }, [router]);

  const onBecomeTrainer = useCallback(() => {
    // Legacy parity (persistence-mobile/app/(tabs)/profile.tsx:623):
    // pushes Selection with `role: 'personal_trainer'` so the role
    // toggle pre-selects Trainer. M8 will replace the trainer-tier
    // post-signup product surface; the tier picker entry point is
    // already the Selection screen.
    router.push({
      pathname: "/(auth)/subscription-selection",
      params: { role: "personal_trainer" },
    } as never);
  }, [router]);

  const onEditProfile = useCallback(() => {
    router.push("/(app)/profile/edit" as never);
  }, [router]);

  const onHealthData = useCallback(() => {
    router.push("/(app)/profile/health" as never);
  }, [router]);

  const onNotifications = useCallback(() => {
    router.push("/(app)/profile/notifications" as never);
  }, [router]);

  const onNotificationPreferences = useCallback(() => {
    router.push("/(app)/profile/notifications/preferences" as never);
  }, [router]);

  const onHelpCenter = useCallback(() => {
    router.push("/(app)/profile/help" as never);
  }, [router]);

  const onContactSupport = useCallback(() => {
    router.push("/(app)/profile/contact" as never);
  }, [router]);

  const onTermsOfService = useCallback(() => {
    router.push("/(app)/profile/terms" as never);
  }, [router]);

  const onPrivacyPolicy = useCallback(() => {
    router.push("/(app)/profile/privacy" as never);
  }, [router]);

  // Badge slice — derived from `useMySubscription` (typed enums), NOT
  // the ProfilePage payload. When the query hasn't resolved we emit
  // `null` and the presenter omits the chip entirely.
  const badge: {
    tier: SubscriptionTierName;
    paymentStatus: SubscriptionStatus;
  } | null = useMemo(() => {
    const sub = mySubscription.data;
    if (!sub) return null;
    return { tier: sub.tierName, paymentStatus: sub.paymentStatus };
  }, [mySubscription.data]);

  // View-model derivation: collapse cached payload + auth session into
  // the props the presenter consumes. Memoised so it doesn't churn on
  // unrelated re-renders (sign-out spinner toggling, error setting).
  const language = useLanguage();
  const viewModel = useMemo(() => {
    const payload = profilePage.payload;
    const profile = payload?.profile ?? null;
    const subscription: ProfilePageSubscription | null =
      payload?.subscription ?? null;
    const isTrainer = subscription?.isTrainerTier ?? false;
    return {
      displayName: deriveDisplayName(profile, session?.email ?? null),
      email: profile?.email ?? session?.email ?? null,
      userRoleLabel:
        USER_ROLE_LABEL[profile?.role ?? "user"] ?? t("account:page.role.user"),
      subscription,
      isTrainer,
      workoutsCompleted: payload?.stats.workoutsCompleted ?? 0,
      recentAchievements: payload?.recentAchievements ?? [],
      activeTrainers: payload?.activeTrainers ?? [],
      pendingTrainerRequests: payload?.pendingTrainerRequests ?? [],
    };
    // oxlint-disable-next-line react/exhaustive-deps -- re-read in the new language
  }, [profilePage.payload, session?.email, language]);

  // Initial loader only when cache is empty AND a refresh is in flight.
  // Once the cache has anything (even stale), render that immediately
  // and let the background refresh paint over it.
  const isInitialLoading =
    profilePage.payload === null && profilePage.isRefreshing;

  // Surface refresh/load failures so the screen is never a silent dead-end.
  // - With cached data: a non-blocking "showing cached data" banner over it.
  // - With an EMPTY cache (first sign-in, when the fetch is most exposed to a
  //   cold-start timeout or blip): an actionable "pull to retry" message —
  //   otherwise the failed one-shot auto-fetch leaves the profile stuck with
  //   no loader, no data, and no way to recover but an app restart. Mirrors
  //   HomeContainer, which surfaces its error regardless of cache state.
  // Sign-out errors take precedence (more user-actionable).
  const refreshErrorMessage = profilePage.error
    ? profilePage.payload !== null
      ? t("account:page.refreshFailed")
      : t("account:page.loadFailed")
    : null;
  const errorMessage = signOutError ?? refreshErrorMessage;

  return (
    <ProfilePresenter
      isInitialLoading={isInitialLoading}
      isRefreshing={profilePage.isRefreshing}
      errorMessage={errorMessage}
      displayName={viewModel.displayName}
      badge={badge}
      email={viewModel.email}
      avatarUrl={avatarUrl}
      avatarCacheKey={avatarUpload.cacheKey}
      isAvatarWorking={avatarUpload.isWorking}
      userRoleLabel={viewModel.userRoleLabel}
      subscription={viewModel.subscription}
      isTrainer={viewModel.isTrainer}
      workoutsCompleted={viewModel.workoutsCompleted}
      recentAchievements={viewModel.recentAchievements}
      activeTrainers={viewModel.activeTrainers}
      pendingTrainerRequests={viewModel.pendingTrainerRequests}
      onLeaveTrainer={onLeaveTrainer}
      appVersion={deriveAppVersion()}
      isSigningOut={isSigningOut}
      onRefresh={() => void refresh()}
      onSelectProfilePicture={onSelectProfilePicture}
      onManageSubscription={onManageSubscription}
      onUpgradeSubscription={onUpgradeSubscription}
      onBecomeTrainer={onBecomeTrainer}
      onEditProfile={onEditProfile}
      onHealthData={onHealthData}
      onNotifications={onNotifications}
      onNotificationPreferences={onNotificationPreferences}
      onSignOut={promptSignOut}
      onHelpCenter={onHelpCenter}
      onContactSupport={onContactSupport}
      onTermsOfService={onTermsOfService}
      onPrivacyPolicy={onPrivacyPolicy}
    />
  );
}
