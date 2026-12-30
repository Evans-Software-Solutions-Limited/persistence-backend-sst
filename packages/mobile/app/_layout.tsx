import { useBootstrap } from "@/ui/hooks/useBootstrap";
import { AppUpdateGate } from "@/ui/containers/AppUpdateGate";
import { type ReactNode, useEffect, useMemo } from "react";
import { View } from "react-native";
import {
  enableLegacyHeaderAppearance,
  Slot,
  useGlobalSearchParams,
  usePathname,
  useRouter,
  useSegments,
} from "expo-router";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import * as Notifications from "expo-notifications";
import { ErrorBoundary } from "../src/ui/components/ErrorBoundary";
import { PopUpHost } from "../src/ui/components/foundation/PopUpHost";
import { ErrorState } from "../src/ui/components/ErrorState";
import { ScreenBackground } from "../src/ui/components/ScreenBackground";
import { PLogoDrawLoader } from "../src/ui/components/PLogoDrawLoader";
import {
  captureBoundaryError,
  initSentry,
  sendSentryCheck,
  Sentry,
} from "../src/lib/sentry";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { AppProviders } from "../src/providers";
import { useActiveWorkoutRehydration } from "../src/ui/hooks/useActiveWorkoutRehydration";
import { useWorkoutInProgress } from "../src/ui/hooks/useWorkoutInProgress";
import { useAuth } from "../src/ui/hooks/useAuth";
import { useProfilePage } from "../src/ui/hooks/useProfilePage";
import { usePendingInvite } from "../src/state/pending-invite";
import {
  pendingTogetherJoinRoute,
  usePendingTogetherJoin,
  type PendingTogetherJoin,
} from "../src/state/pending-together-join";
import { usePasswordRecovery } from "../src/state/password-recovery";
import { useNotificationPermissions } from "../src/ui/hooks/useNotificationPermissions";
import { ensureDefaultNotificationChannel } from "@/adapters/notifications/expo-notifications.adapter";
import { useReferenceListBootstrap } from "@/ui/hooks/useReferenceListBootstrap";
import { useChatDeviceRelease } from "@/ui/hooks/useChatDeviceRelease";
import { initAuthCallbackCapture } from "@/ui/hooks/useAuthCallbackUrl";
import { usePurchasesIdentity } from "../src/ui/hooks/usePurchasesIdentity";
import { useAccountLanguage } from "../src/ui/hooks/useAccountLanguage";
import { useFoodMarketDefault } from "../src/ui/hooks/useFoodMarketDefault";
import { useEmailUpdatesSync } from "../src/ui/hooks/useEmailUpdatesSync";
import { usePushNotifications } from "../src/ui/hooks/usePushNotifications";
import { useUserModeEligibility } from "../src/ui/hooks/useUserModeEligibility";
import { useMetaAttribution } from "../src/ui/hooks/useMetaAttribution";
import { useOptionalOnboarding } from "../src/ui/state/OnboardingProvider";
import { shouldAutoShowOnboarding } from "../src/ui/state/onboardingEligibility";
import { type Href } from "expo-router";
import { AppMode, usePalette } from "../src/ui/theme";
import { lockPortrait } from "@/lib/screenOrientation";
import { useT } from "@/ui/hooks/useT";

// Initialise Sentry at module load, before the app renders. No-op when
// `EXPO_PUBLIC_SENTRY_DSN` is unset (fail-safe — DSN-less builds run
// unchanged). Errors are PII-scrubbed by the beforeSend/beforeBreadcrumb hooks
// (see ../src/lib/sentry).
initSentry();
// Staging and development builds send one "Sentry check" per build, so a
// build whose events never arrive is visible (PER-60). Production never does.
void sendSentryCheck(AsyncStorage);

// SDK 58 draws native Stack headers as transparent Liquid Glass on iOS 26+, with
// content running underneath. Keep the opaque header the design uses.
enableLegacyHeaderAppearance();

/**
 * Foreground-display behaviour for local notifications fired by the
 * app (e.g. the rest timer's "Rest complete" alert). Without an
 * explicit handler, expo-notifications defaults to NOT showing
 * banners when the app is in the foreground — which is exactly when
 * the user is most likely to be staring at the screen waiting for
 * the timer to fire. Setting the handler at module load (above the
 * default export) is the legacy pattern from
 * persistence-mobile/app/_layout.tsx:25-53 and matches Expo's
 * documented setup.
 *
 * The handler still respects `Notifications.requestPermissionsAsync`
 * — if the user denied permission, the OS suppresses the banner
 * regardless of what we return here. The rest-timer's in-app
 * countdown remains visible as the fallback.
 */
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/**
 * Mounts inside `AppProviders` and fires the local-notification
 * permission prompt as soon as the JS bundle is ready — regardless
 * of auth state. Brad's call: "The notification permissions should
 * be requested by the user on load of the application." Earliest-
 * possible-prompt feels native on iOS (every well-known app does it
 * at launch) and avoids the staging-build behaviour where the user
 * never sees the prompt at all unless they happen to navigate to
 * the home screen.
 *
 * The hook owns idempotency: an AsyncStorage flag + in-memory ref
 * mean the OS prompt only fires the very first launch of a fresh
 * install. Subsequent launches read the flag and no-op.
 *
 * Sibling to `AuthGate` rather than baked into it because
 * notifications and auth are independent concerns — keep the
 * coupling visible at the layout level.
 */
/**
 * PER-266: draws every `showPopUp()` call. A route that opens after a pop-up
 * is placed above it on iPhone, so the route on screen is the host's key: a
 * change of route puts the pop-up back in front.
 */
function RootPopUpHost() {
  return <PopUpHost layerKey={usePathname()} />;
}

function NotificationPermissionsBootstrap() {
  useNotificationPermissions(true);
  return null;
}

function MetaAttributionBootstrap() {
  useMetaAttribution();
  return null;
}

/**
 * Bridges the subscription cache into the `useUserMode` slice +
 * rehydrates the persisted mode + runs the eligibility invariant
 * watchdog. Mounted as a sibling to `AuthGate` (same level as
 * `NotificationPermissionsBootstrap`) because mode-eligibility and auth
 * are independent concerns — keep the coupling visible at the layout
 * level. `useMySubscription` self-gates on a resolved `userId`, so this
 * no-ops until the user is signed in.
 *
 * Spec: specs/14-navigation/design.md § Eligibility wiring
 *       specs/14-navigation/requirements.md STORY-003 (AC 3.2, 3.3, 3.5)
 */
function UserModeBootstrap() {
  useUserModeEligibility();
  return null;
}

/**
 * Opens the cold-start gate and runs the single bootstrap request. Rendered
 * FIRST inside the providers: every sibling below (push registration, user
 * mode, active workout, reference lists, AuthGate's profile page) and every
 * screen hook waits for it, so launch is one request instead of a burst
 * (specs/milestones/COLD-START-BOOTSTRAP/BRIEF.md).
 */
function ColdStartBootstrap() {
  useBootstrap();
  return null;
}

/**
 * Registers the device push token after auth resolves + refreshes the
 * notifications cache when a push arrives while foregrounded (09.2).
 * Sibling to the other bootstraps — push delivery and auth are
 * independent concerns. Self-gates on a resolved `userId`, so it no-ops
 * until the user is signed in.
 *
 * Spec: specs/09-notifications-social/requirements.md STORY-004
 */
function PushNotificationsBootstrap() {
  usePushNotifications(true);
  return null;
}

/**
 * Restores the `useActiveWorkout` UI-state slice on launch and reconciles it
 * against the SQLite session cache (the existence authority). Sibling to
 * `UserModeBootstrap` — self-gates on a resolved `userId`, so it no-ops until
 * signed in. Surfaces the >24h resume/discard prompt.
 *
 * Spec: specs/05-active-session/requirements.md STORY-007 (AC 7.2, 7.3)
 */
function ActiveWorkoutBootstrap() {
  useActiveWorkoutRehydration();
  return null;
}

/** Tells the update gate above not to interrupt an open workout (PER-164). */
function WorkoutInProgressBootstrap() {
  useWorkoutInProgress();
  return null;
}

/**
 * Binds RevenueCat's App User ID to the Supabase user id after auth resolves
 * (and logs out on sign-out) — the load-bearing identity rule for the iOS IAP
 * rail (M12). No-ops on web / Android and until a userId resolves. Sibling to
 * the other bootstraps because purchase identity and auth are independent
 * concerns.
 *
 * Spec: specs/milestones/M12-app-store-iap/FRONTEND_BRIEF.md § Deliverable 2
 */
function PurchasesIdentityBootstrap() {
  usePurchasesIdentity();
  return null;
}

/**
 * Warms the muscle-group + equipment reference catalogue once per session, so the
 * exercise write path no longer depends on a read screen having been visited
 * first. Sibling to the other bootstraps; self-gates on a resolved userId.
 */
function ReferenceListBootstrap() {
  useReferenceListBootstrap();
  return null;
}

/**
 * PER-153: releases this phone's Stream push device after an athlete signed
 * out offline, as soon as it's online again, signed in or not. Outside
 * AuthGate on purpose: the signed-in tabs are gone by then.
 */
function ChatDeviceReleaseBootstrap() {
  useChatDeviceRelease();
  return null;
}

/**
 * Installs the auth-callback deep-link capture at the root so the OS-linking
 * listeners are live BEFORE a warm-start email-confirmation link can arrive —
 * otherwise `AuthCallbackContainer` mounts after the `url` event has already
 * fired and the confirmation screen spins forever (prod incident 2026-08-16).
 * Sibling to the other bootstraps; renders nothing.
 */
function AuthCallbackCaptureBootstrap() {
  useEffect(() => {
    initAuthCallbackCapture();
  }, []);
  return null;
}

/** Follows the signed-in account's language (PER-246). */
function AccountLanguage() {
  useAccountLanguage();
  return null;
}

/** Gives an account with no food market the phone's (PER-246). */
function AccountFoodMarket() {
  useFoodMarketDefault();
  return null;
}

/** Sends an email answer still waiting for the signed-in account (PER-266). */
function EmailUpdatesSync() {
  useEmailUpdatesSync();
  return null;
}

function AuthGate() {
  const t = useT();
  const { session, isLoading } = useAuth();
  // Cluster 2b (account-deletion soft-delete): drives the redirect below
  // off the cached/refreshed profile-page payload. `useProfilePage` is
  // cache-first + self-refreshes once stale, so this naturally fires the
  // fetch on sign-in/bootstrap without any extra wiring here — see its
  // header comment (src/ui/hooks/useProfilePage.tsx) for the caveat that a
  // stale/absent cache can briefly show `deletedAt: null` before the
  // background refresh lands; the effect below re-runs and corrects course
  // as soon as the payload updates.
  const profilePage = useProfilePage();
  const segments = useSegments();
  const router = useRouter();
  const params = useGlobalSearchParams<{
    code?: string;
    onboarding?: string;
    connection?: string;
    invitation?: string;
    transport?: string;
  }>();
  // `AppProviders` owns this context in production. The optional read keeps
  // this routing component independently testable when AppProviders is mocked
  // as a pass-through; signed-out users cannot require onboarding anyway.
  const onboarding = useOptionalOnboarding();

  const deletedAt = profilePage.payload?.profile.deletedAt ?? null;
  const onboardingRoutingPending =
    session !== null &&
    ((onboarding?.isLoading ?? false) ||
      (onboarding?.state === null && onboarding.loadError != null));
  // `code` off the incoming invite deep link (/(app)/accept-invite?code=X).
  const inviteCode = typeof params.code === "string" ? params.code : null;

  const rootSegment = (segments as readonly string[])[0];
  const segmentName = (segments as readonly string[])[1];
  const inAuthGroup = rootSegment === "(auth)";
  const inAppGroup = rootSegment === "(app)";
  const inOnboardingGroup = rootSegment === "(onboarding)";
  const onAuthCallback = rootSegment === "auth";
  const inPostAuthSubscriptionFlow =
    inAuthGroup &&
    (segmentName === "subscription-selection" || segmentName === "success");
  const inOnboardingPurchaseFlow =
    inPostAuthSubscriptionFlow && params.onboarding === "1";
  const inRestoreAccountScreen =
    inAppGroup && segmentName === "restore-account";
  const inAcceptInviteScreen = inAppGroup && segmentName === "accept-invite";
  // A Together QR scanned with the app closed lands on
  // /(app)/together/join?connection=…&invitation=… (PER-60 cold start). It is
  // carried through sign-in the same way as a coach invite.
  const inTogetherJoinScreen =
    inAppGroup &&
    segmentName === "together" &&
    (segments as readonly string[])[2] === "join";
  const togetherJoinLink = useMemo<PendingTogetherJoin | null>(() => {
    const { connection, invitation, transport } = params;
    if (
      typeof invitation !== "string" ||
      invitation === "" ||
      (connection !== "local" && connection !== "online")
    )
      return null;
    return {
      connection,
      invitation,
      ...(transport === "lan" || transport === "nearby" ? { transport } : {}),
    };
  }, [params]);
  const inSetNewPasswordScreen =
    inAuthGroup && segmentName === "set-new-password";
  const onboardingState = onboarding?.state ?? null;
  const onboardingRequired =
    // A failed read with no offline mirror is unknown, not "never started".
    // Fail open to Home and retry on the next provider lifecycle.
    (onboardingState !== null || onboarding?.loadError == null) &&
    shouldAutoShowOnboarding({ state: onboardingState });

  useEffect(() => {
    if (isLoading) return;

    // The auth-callback deep-link screen (`app/auth/callback.tsx`) is
    // ungrouped, so it's in neither group. It owns its own routing — the
    // container establishes the session (then the `session && !inAppGroup`
    // branch below enters the app) or bounces to sign-in on a bad link. Exempt
    // it from the signed-out redirect so a cold open from a confirmation link
    // doesn't bounce a *successful* confirm to sign-in in the window before
    // the container's async `setSessionFromTokens` has resolved.
    // M10: subscription-selection + success live under (auth) because
    // they're rendered post-sign-up before the user has reached the
    // app. AuthGate must NOT bounce signed-in users out of those
    // screens — otherwise the auth-flow Selection card never gets
    // its chance to appear before AuthGate redirects to home.
    // A recovery-link session must set a new password before reaching the
    // tabs. Whitelisted like the post-sign-up screens so AuthGate doesn't
    // bounce the signed-in user off set-new-password back to the app.

    // Soft-deleted (grace-period) gate: a signed-in user whose profile
    // carries a non-null `deletedAt` must restore (or sign out) before
    // reaching the normal tabs — checked ahead of the ordinary
    // session redirect so this wins over "signed in -> go to tabs".
    // Deliberately does NOT preserve the segments being left, mirroring
    // the existing sign-in/sign-out redirects below.
    if (session && deletedAt != null && !inRestoreAccountScreen) {
      // The restore-account gate pre-empts the recovery divert below, so clear
      // the recovery flag here too — otherwise a soft-deleted user who opened a
      // recovery link would leave `pending` armed and later trap a normal
      // sign-in on set-new-password (Inspector Brad 🟡). Recovery isn't
      // completed via this detour; a fresh reset link re-arms it cleanly.
      usePasswordRecovery.getState().clear();
      router.replace("/(app)/restore-account");
      return;
    }

    // Password recovery is an auth-security flow and must not wait for the
    // onboarding state request. The reset screen owns clearing the flag.
    if (
      session &&
      usePasswordRecovery.getState().pending &&
      !inSetNewPasswordScreen
    ) {
      router.replace("/(auth)/set-new-password");
      return;
    }

    // Invite consent must also be reachable without waiting for onboarding.
    // Peek rather than clear: the accept-invite screen owns the stash, and
    // repeated auth-state events must keep resolving to the same destination.
    const pendingInviteCode = usePendingInvite.getState().pendingCode;
    if (session && pendingInviteCode && !inAcceptInviteScreen) {
      router.replace(
        `/(app)/accept-invite?code=${encodeURIComponent(pendingInviteCode)}`,
      );
      return;
    }
    // Same peek-not-clear rule: the join screen owns clearing the stash.
    const pendingTogetherJoin = usePendingTogetherJoin.getState().pending;
    if (session && pendingTogetherJoin && !inTogetherJoinScreen) {
      router.replace(pendingTogetherJoinRoute(pendingTogetherJoin) as Href);
      return;
    }

    if (
      session &&
      !(onboarding?.isLoading ?? false) &&
      onboardingRequired &&
      !inOnboardingGroup &&
      !inOnboardingPurchaseFlow &&
      !inSetNewPasswordScreen &&
      !inAcceptInviteScreen &&
      !inTogetherJoinScreen
    ) {
      const page = onboarding?.state?.currentPage ?? "welcome";
      router.replace(`/(onboarding)/${page}` as Href);
      return;
    }
    if (
      session &&
      inOnboardingGroup &&
      !(onboarding?.isLoading ?? false) &&
      onboarding?.state?.status !== "in_progress"
    ) {
      router.replace("/(app)/(tabs)");
      return;
    }

    if (
      session &&
      !inAppGroup &&
      !inOnboardingGroup &&
      !inPostAuthSubscriptionFlow &&
      !inSetNewPasswordScreen &&
      !onboardingRoutingPending
    ) {
      // Signed in but not in app and not in a whitelisted auth-flow screen.
      router.replace("/(app)/(tabs)");
    } else if (!session && !inAuthGroup && !onAuthCallback) {
      // Not signed in and not on an auth screen — go to sign-in. If they were
      // opening a coach invite deep link, stash the code first so it survives
      // sign-in/sign-up and is redeemed by the post-auth branch above.
      if (inAppGroup && segmentName === "accept-invite" && inviteCode) {
        usePendingInvite.getState().setPendingCode(inviteCode);
      }
      if (inTogetherJoinScreen && togetherJoinLink) {
        usePendingTogetherJoin.getState().setPending(togetherJoinLink);
      }
      router.replace("/(auth)/sign-in");
    }
  }, [
    session,
    isLoading,
    segments,
    router,
    deletedAt,
    inviteCode,
    onboarding?.state,
    onboarding?.isLoading,
    onboarding?.loadError,
    onboardingRequired,
    onboardingRoutingPending,
    params.onboarding,
    segmentName,
    inAcceptInviteScreen,
    inTogetherJoinScreen,
    togetherJoinLink,
    inAppGroup,
    inAuthGroup,
    inOnboardingGroup,
    inOnboardingPurchaseFlow,
    inPostAuthSubscriptionFlow,
    inRestoreAccountScreen,
    inSetNewPasswordScreen,
    onAuthCallback,
  ]);

  // Do not mount protected app/auth content while an unfinished journey is
  // being redirected. This covers both a fresh null state and a cached
  // in-progress page during its server refresh; otherwise the previous screen
  // can be visible and interactive for a frame before `replace` commits.
  const blocksForOnboarding =
    session !== null &&
    onboardingRequired &&
    !inOnboardingGroup &&
    !inOnboardingPurchaseFlow &&
    !onAuthCallback &&
    !inRestoreAccountScreen &&
    !inAcceptInviteScreen &&
    !inTogetherJoinScreen &&
    !inSetNewPasswordScreen;

  const priorityRedirectPending =
    session !== null &&
    ((deletedAt != null && !inRestoreAccountScreen) ||
      (usePasswordRecovery.getState().pending && !inSetNewPasswordScreen) ||
      (usePendingInvite.getState().pendingCode !== null &&
        !inAcceptInviteScreen) ||
      (usePendingTogetherJoin.getState().pending !== null &&
        !inTogetherJoinScreen));
  const onboardingUnavailable =
    session !== null &&
    onboardingState === null &&
    onboarding?.loadError != null &&
    !onAuthCallback &&
    !inOnboardingPurchaseFlow &&
    !inRestoreAccountScreen &&
    !inAcceptInviteScreen &&
    !inSetNewPasswordScreen &&
    !priorityRedirectPending;

  if (onboardingUnavailable) {
    return (
      <ErrorState
        title={t("train:screens.unavailable.title")}
        message={t("train:screens.unavailable.message")}
        onRetry={onboarding?.retryLoad}
        testID="core-service-unavailable"
      />
    );
  }

  if (blocksForOnboarding || priorityRedirectPending) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
        }}
        testID="onboarding-bootstrap-loading"
      >
        <PLogoDrawLoader
          size={120}
          accessibilityLabel={t("train:screens.loadingAccount")}
        />
      </View>
    );
  }

  return <Slot />;
}

/** The page colour under everything, and the root every gesture needs. */
function AppRoot({ children }: { children: ReactNode }) {
  const { color } = usePalette();
  return (
    <GestureHandlerRootView
      style={{ flex: 1, backgroundColor: color.$bg }}
      testID="app-root"
    >
      {children}
    </GestureHandlerRootView>
  );
}

function RootLayout() {
  // Android 8+ requires an explicit notification channel for any
  // notification to render — without one, `scheduleNotificationAsync`
  // silently no-ops. Idempotent: calling `setNotificationChannelAsync`
  // with the same id on subsequent launches just updates the channel,
  // it doesn't error. Fire-and-forget inside an effect (rather than
  // at module load) so we don't fight the JS-thread cold-start.
  // Mirrors legacy `useRegisterPushNotifications.ts:30-37` minus the
  // push-token side (push tokens are an M7 feature).
  // The permission prompt (a child effect, so it runs FIRST) creates the
  // same channel before asking: Android 13+ shows no prompt without one.
  useEffect(() => {
    void ensureDefaultNotificationChannel();
  }, []);

  // PER-137: the native shell now allows landscape (for the progress photo
  // viewer only), so lock the app to portrait as soon as it starts. A no-op
  // on a 1.2.0 binary, which is portrait-locked natively.
  useEffect(() => {
    void lockPortrait();
  }, []);

  // `GestureHandlerRootView` is required by react-native-gesture-handler
  // for any descendant `<GestureDetector>` to recognise touches. Phase 3a
  // added the SemiCircleSlider (rating screen) which uses GestureDetector;
  // without this wrap the slider throws at mount on a real device. Mirrors
  // the legacy `persistence-mobile/app/_layout.tsx` setup (the wrap sits at
  // the root above every other provider so all descendants — modals, tabs,
  // slot — share the same gesture root).
  return (
    <AppMode>
      <AppRoot>
        {/* react-native-keyboard-controller: tracks the keyboard natively on
          both platforms (Android is edge-to-edge, so the window no longer
          resizes for it) and feeds the foundation KeyboardAvoider /
          KeyboardAwareScroll. Above every screen, modal and sheet. */}
        <KeyboardProvider>
          <ErrorBoundary
            onError={(error, errorInfo) =>
              captureBoundaryError(error, {
                componentStack: errorInfo.componentStack,
              })
            }
          >
            <AppUpdateGate>
              <AppProviders>
                <ColdStartBootstrap />
                <AuthCallbackCaptureBootstrap />
                <NotificationPermissionsBootstrap />
                <MetaAttributionBootstrap />
                <PushNotificationsBootstrap />
                <UserModeBootstrap />
                <ActiveWorkoutBootstrap />
                <WorkoutInProgressBootstrap />
                <PurchasesIdentityBootstrap />
                <ReferenceListBootstrap />
                <ChatDeviceReleaseBootstrap />
                {/* PER-167: the shared canvas glow behind the root-level
                screens (bootstrap loader, auth callback, not found). Each
                navigator below draws its own per screen, and this one then
                steps aside. */}
                <ScreenBackground>
                  <AccountLanguage />
                  <AccountFoodMarket />
                  <EmailUpdatesSync />
                  <AuthGate />
                </ScreenBackground>
              </AppProviders>
            </AppUpdateGate>
          </ErrorBoundary>
          {/* PER-266: draws every showPopUp() call. Outside the update gate,
            the providers and the error boundary, so it serves all three. */}
          <RootPopUpHost />
        </KeyboardProvider>
      </AppRoot>
    </AppMode>
  );
}

// `Sentry.wrap` instruments the root component (touch/navigation breadcrumbs,
// profiling) when Sentry is enabled, and is a transparent pass-through when
// it isn't — so wrapping is safe regardless of whether a DSN is set. This is
// the recommended single root wrap in place of wrapping each screen container
// individually (keeps the component tree — and the UI — unchanged).
export default Sentry.wrap(RootLayout);
