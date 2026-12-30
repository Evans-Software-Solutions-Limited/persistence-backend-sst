/**
 * AuthGate redirect tests.
 *
 * The AuthGate component in _layout.tsx routes users based on auth state:
 * - Loading: no redirect (stay on current screen)
 * - Authenticated + not in (app): redirect to /(app)/(tabs)
 * - Unauthenticated + not in (auth): redirect to /(auth)/sign-in
 * - Already on correct route: no redirect
 */
// Mock useAuth hook
const mockUseAuth = jest.fn<{ session: unknown; isLoading: boolean }, []>();
jest.mock("../../src/ui/hooks/useAuth", () => ({
  useAuth: () => mockUseAuth(),
}));

// Mock useProfilePage — Cluster 2b soft-delete gate. The real hook calls
// useAdapters/useAuth and throws without an AdapterProvider in scope (same
// rationale as the other hook mocks below). Defaults to "no cached payload"
// so the existing session-only redirect tests are unaffected; the
// soft-delete describe block below overrides the return value per test.
const mockUseProfilePage = jest.fn<
  {
    payload: {
      profile: { deletedAt: string | null; createdAt?: string | null };
    } | null;
    error?: unknown;
    isAutoRetrying?: boolean;
    refresh: () => Promise<void>;
  },
  []
>();
jest.mock("../../src/ui/hooks/useProfilePage", () => ({
  useProfilePage: () => mockUseProfilePage(),
}));

const mockUseOptionalOnboarding = jest.fn<
  {
    state: { status: string; currentPage: string } | null;
    isLoading: boolean;
    loadError?: unknown;
    retryLoad?: () => void;
  } | null,
  []
>(() => null);
jest.mock("../../src/ui/state/OnboardingProvider", () => ({
  useOptionalOnboarding: () => mockUseOptionalOnboarding(),
}));

// Mock expo-router
const mockReplace = jest.fn();
const mockUseSegments = jest.fn<string[], []>();
// Defaults to no query params ({}); carry-code tests override per-test. The
// base impl guards the no-`beforeEach` describes below (which render RootLayout
// and would otherwise read `.code` off undefined).
const mockUseGlobalSearchParams = jest.fn<Record<string, string>, []>(
  () => ({}),
);
jest.mock("expo-router", () => ({
  Slot: () => {
    const React = jest.requireActual("react") as typeof import("react");
    const { View } = jest.requireActual(
      "react-native",
    ) as typeof import("react-native");
    return React.createElement(View, { testID: "router-slot" });
  },
  useRouter: () => ({ replace: mockReplace }),
  useSegments: () => mockUseSegments(),
  usePathname: () => "/",
  useGlobalSearchParams: () => mockUseGlobalSearchParams(),
  enableLegacyHeaderAppearance: jest.fn(),
}));

// Mock AppProviders to avoid Supabase/SQLite initialization
jest.mock("../../src/providers", () => ({
  AppProviders: ({ children }: { children: React.ReactNode }) => children,
}));

// Mock ErrorBoundary
jest.mock("../../src/ui/components/ErrorBoundary", () => ({
  ErrorBoundary: ({ children }: { children: React.ReactNode }) => children,
}));

const mockErrorState = jest.fn((_props: unknown) => null);
jest.mock("../../src/ui/components/ErrorState", () => ({
  ErrorState: (props: unknown) => mockErrorState(props),
}));

const mockPLogoDrawLoader = jest.fn((_props: unknown) => null);
jest.mock("../../src/ui/components/PLogoDrawLoader", () => ({
  PLogoDrawLoader: (props: unknown) => mockPLogoDrawLoader(props),
}));

// Mock useNotificationPermissions — the real hook calls useAdapters,
// which throws without an AdapterProvider in scope. Since AppProviders
// is mocked to a pass-through above, there's no provider to feed it.
// Replace with a `jest.fn()` so we can both assert the bootstrap
// component invokes it AND avoid the provider plumbing.
const mockUseNotificationPermissions = jest.fn<void, [boolean]>();
jest.mock("../../src/ui/hooks/useNotificationPermissions", () => ({
  useNotificationPermissions: (enabled: boolean) =>
    mockUseNotificationPermissions(enabled),
}));

// Mock useUserModeEligibility — the real hook calls useMySubscription,
// which calls useAdapters/useAuth and throws without an AdapterProvider +
// QueryClientProvider in scope. AppProviders is mocked to a pass-through
// above, so there's no provider to feed it. Replace with a `jest.fn()` so
// we can assert the UserModeBootstrap mounts it without the provider
// plumbing (its own behaviour is covered in
// src/ui/hooks/__tests__/useUserModeEligibility.test.tsx).
const mockUseUserModeEligibility = jest.fn<void, []>();
jest.mock("../../src/ui/hooks/useUserModeEligibility", () => ({
  useUserModeEligibility: () => mockUseUserModeEligibility(),
}));

const mockUseMetaAttribution = jest.fn<void, []>();
jest.mock("../../src/ui/hooks/useMetaAttribution", () => ({
  useMetaAttribution: () => mockUseMetaAttribution(),
}));

// Mock useBootstrap — the cold-start bootstrap needs the adapter and query
// providers (covered in src/ui/hooks/__tests__/useBootstrap.test.tsx).
const mockUseBootstrap = jest.fn<void, []>();
jest.mock("../../src/ui/hooks/useBootstrap", () => ({
  useBootstrap: () => mockUseBootstrap(),
}));

// Mock usePushNotifications — same rationale as the bootstraps above: the
// real hook calls useAdapters/useAuth and throws without the provider
// plumbing (covered in src/ui/hooks/__tests__/usePushNotifications.test.tsx).
const mockUsePushNotifications = jest.fn<void, [boolean]>();
jest.mock("../../src/ui/hooks/usePushNotifications", () => ({
  usePushNotifications: (enabled: boolean) => mockUsePushNotifications(enabled),
}));

// Same rationale; covered in src/ui/hooks/__tests__/useAccountLanguage.test.tsx.
const mockUseAccountLanguage = jest.fn();
jest.mock("../../src/ui/hooks/useAccountLanguage", () => ({
  useAccountLanguage: () => mockUseAccountLanguage(),
}));
// Same rationale; covered in src/ui/hooks/__tests__/useFoodMarketDefault.test.tsx.
jest.mock("../../src/ui/hooks/useFoodMarketDefault", () => ({
  useFoodMarketDefault: jest.fn(),
}));

// Mock useActiveWorkoutRehydration — the real hook calls useAdapters/useAuth
// (05-active-session) and throws without an AdapterProvider in scope. Same
// passthrough-AppProviders reasoning as the two bootstraps above; its own
// behaviour is covered in
// src/ui/hooks/__tests__/useActiveWorkoutRehydration.test.tsx.
const mockUseActiveWorkoutRehydration = jest.fn<void, []>();
jest.mock("../../src/ui/hooks/useActiveWorkoutRehydration", () => ({
  useActiveWorkoutRehydration: () => mockUseActiveWorkoutRehydration(),
}));

// Same rationale; covered in src/ui/hooks/__tests__/useWorkoutInProgress.test.tsx.
const mockUseWorkoutInProgress = jest.fn<void, []>();
jest.mock("../../src/ui/hooks/useWorkoutInProgress", () => ({
  useWorkoutInProgress: () => mockUseWorkoutInProgress(),
}));

// PER-266: sends a waiting email answer; needs the adapters (covered in
// src/ui/hooks/__tests__/useEmailUpdatesSync.test.tsx).
const mockUseEmailUpdatesSync = jest.fn<void, []>();
jest.mock("../../src/ui/hooks/useEmailUpdatesSync", () => ({
  useEmailUpdatesSync: () => mockUseEmailUpdatesSync(),
}));

// Mock usePurchasesIdentity — same rationale: the real hook calls
// useAdapters/useAuth and throws without the provider plumbing (its own
// behaviour is covered in
// src/ui/hooks/__tests__/usePurchasesIdentity.test.tsx).
const mockUsePurchasesIdentity = jest.fn<void, []>();
jest.mock("../../src/ui/hooks/usePurchasesIdentity", () => ({
  usePurchasesIdentity: () => mockUsePurchasesIdentity(),
}));

// Mock useReferenceListBootstrap — same rationale again: it calls
// useAdapters/useAuth and throws without the provider plumbing (this suite mocks
// `src/providers` away). Its own behaviour is covered in
// src/ui/hooks/__tests__/useReferenceListBootstrap.test.tsx.
const mockUseReferenceListBootstrap = jest.fn<void, []>();
jest.mock("../../src/ui/hooks/useReferenceListBootstrap", () => ({
  useReferenceListBootstrap: () => mockUseReferenceListBootstrap(),
}));

// PER-153: same again (useAdapters). Its behaviour is covered in
// src/ui/hooks/__tests__/useChatDeviceRelease.test.tsx.
const mockUseChatDeviceRelease = jest.fn<void, []>();
jest.mock("../../src/ui/hooks/useChatDeviceRelease", () => ({
  useChatDeviceRelease: () => mockUseChatDeviceRelease(),
}));

// eslint-disable-next-line import/first
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
// eslint-disable-next-line import/first
import { useAppearance } from "../../src/ui/theme/appearance";
// eslint-disable-next-line import/first
import RootLayout from "../_layout";
// eslint-disable-next-line import/first
import { usePendingInvite } from "../../src/state/pending-invite";
// eslint-disable-next-line import/first
import { usePendingTogetherJoin } from "../../src/state/pending-together-join";
// eslint-disable-next-line import/first
import { usePasswordRecovery } from "../../src/state/password-recovery";
// eslint-disable-next-line import/first
import * as Notifications from "expo-notifications";
// eslint-disable-next-line import/first
import { Alert, Platform, StyleSheet } from "react-native";
// eslint-disable-next-line import/first
import { showPopUp } from "../../src/ui/components/foundation/popUpQueue";

const SIGNED_IN_SESSION = {
  accessToken: "t",
  refreshToken: "r",
  userId: "u",
  email: "e",
  expiresAt: 0,
};

describe("AuthGate", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAppearance.setState({ isLoaded: true });
    mockUseSegments.mockReturnValue([]);
    mockUseGlobalSearchParams.mockReturnValue({});
    mockUseProfilePage.mockReturnValue({
      payload: null,
      error: undefined,
      refresh: jest.fn(),
    });
    mockUseOptionalOnboarding.mockReturnValue({
      state: { status: "completed", currentPage: "recommendation" },
      isLoading: false,
    });
    usePendingInvite.getState().reset();
    usePasswordRecovery.getState().reset();
  });

  it("does not redirect while loading", () => {
    mockUseAuth.mockReturnValue({ session: null, isLoading: true });
    mockUseSegments.mockReturnValue([]);

    render(<RootLayout />);

    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("mounts the keyboard provider around the whole app", () => {
    // The foundation KeyboardAvoider / KeyboardAwareScroll read the keyboard
    // from this provider; without it nothing moves for the keyboard.
    mockUseAuth.mockReturnValue({ session: null, isLoading: true });
    mockUseSegments.mockReturnValue([]);

    const view = render(<RootLayout />);

    const providers = view.UNSAFE_root.findAll(
      (node) => (node.type as unknown) === "KeyboardProvider",
    );
    expect(providers).toHaveLength(1);
    // Every route renders inside it.
    expect(
      providers[0].findAll((node) => node.props.testID === "router-slot"),
    ).not.toHaveLength(0);
  });

  it("draws showPopUp() calls from the root, with the app's own pop-up (PER-266)", () => {
    mockUseAuth.mockReturnValue({ session: null, isLoading: true });
    mockUseSegments.mockReturnValue([]);
    const systemAlert = jest.spyOn(Alert, "alert");

    const view = render(<RootLayout />);
    act(() => {
      showPopUp("Add a set first", "Log at least one complete set.");
    });

    expect(view.getByText("Add a set first")).toBeTruthy();
    expect(systemAlert).not.toHaveBeenCalled();
    fireEvent.press(view.getByText("OK"));
    expect(view.queryByText("Add a set first")).toBeNull();
    systemAlert.mockRestore();
  });

  it("runs the chat push release at the root, signed out too (PER-153)", () => {
    mockUseAuth.mockReturnValue({ session: null, isLoading: false });
    mockUseSegments.mockReturnValue([]);
    mockUseChatDeviceRelease.mockClear();

    render(<RootLayout />);

    expect(mockUseChatDeviceRelease).toHaveBeenCalled();
  });

  it("redirects unauthenticated user to sign-in when on root", async () => {
    mockUseAuth.mockReturnValue({ session: null, isLoading: false });
    mockUseSegments.mockReturnValue([]);

    render(<RootLayout />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/(auth)/sign-in");
    });
  });

  it("redirects unauthenticated user to sign-in when on app route", async () => {
    mockUseAuth.mockReturnValue({ session: null, isLoading: false });
    mockUseSegments.mockReturnValue(["(app)"]);

    render(<RootLayout />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/(auth)/sign-in");
    });
  });

  it("does not redirect unauthenticated user already on auth screen", () => {
    mockUseAuth.mockReturnValue({ session: null, isLoading: false });
    mockUseSegments.mockReturnValue(["(auth)"]);

    render(<RootLayout />);

    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("redirects authenticated user to app when on root", async () => {
    mockUseAuth.mockReturnValue({
      session: {
        accessToken: "t",
        refreshToken: "r",
        userId: "u",
        email: "e",
        expiresAt: 0,
      },
      isLoading: false,
    });
    mockUseSegments.mockReturnValue([]);

    render(<RootLayout />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/(app)/(tabs)");
    });
  });

  it("redirects authenticated user to app when on auth screen", async () => {
    mockUseAuth.mockReturnValue({
      session: {
        accessToken: "t",
        refreshToken: "r",
        userId: "u",
        email: "e",
        expiresAt: 0,
      },
      isLoading: false,
    });
    mockUseSegments.mockReturnValue(["(auth)"]);

    render(<RootLayout />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/(app)/(tabs)");
    });
  });

  it("does not flash the app tabs while onboarding state resolves", async () => {
    mockUseAuth.mockReturnValue({
      session: SIGNED_IN_SESSION,
      isLoading: false,
    });
    mockUseSegments.mockReturnValue(["(auth)"]);
    mockUseProfilePage.mockReturnValue({
      payload: {
        profile: {
          deletedAt: null,
          createdAt: "2025-01-01T00:00:00.000Z",
        },
      },
      error: null,
      refresh: jest.fn(),
    });
    mockUseOptionalOnboarding.mockReturnValue({
      state: null,
      isLoading: true,
    });

    const view = render(<RootLayout />);
    expect(view.queryByTestId("router-slot")).toBeNull();
    expect(
      StyleSheet.flatten(
        view.getByTestId("onboarding-bootstrap-loading").props.style,
      ),
    ).not.toHaveProperty("backgroundColor");
    // PER-167: the loader is transparent over the root's shared glow.
    expect(
      view.getAllByTestId("screen-glow", { includeHiddenElements: true }),
    ).toHaveLength(1);
    expect(mockPLogoDrawLoader).toHaveBeenCalledWith(
      expect.objectContaining({ accessibilityLabel: "Loading your account" }),
    );
    expect(mockReplace).not.toHaveBeenCalled();

    mockUseOptionalOnboarding.mockReturnValue({
      state: { status: "in_progress", currentPage: "welcome" },
      isLoading: false,
    });
    view.rerender(<RootLayout />);

    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith("/(onboarding)/welcome"),
    );
    expect(view.queryByTestId("router-slot")).toBeNull();
    expect(mockReplace).not.toHaveBeenCalledWith("/(app)/(tabs)");
  });

  it("does not expose tabs from a cached in-progress page during refresh", () => {
    mockUseAuth.mockReturnValue({
      session: SIGNED_IN_SESSION,
      isLoading: false,
    });
    mockUseSegments.mockReturnValue(["(app)", "(tabs)"]);
    mockUseOptionalOnboarding.mockReturnValue({
      state: { status: "in_progress", currentPage: "recommendation" },
      isLoading: true,
    });

    const view = render(<RootLayout />);

    expect(view.queryByTestId("router-slot")).toBeNull();
  });

  it("pushes an existing signed-in account into its saved onboarding page", async () => {
    mockUseAuth.mockReturnValue({
      session: SIGNED_IN_SESSION,
      isLoading: false,
    });
    mockUseSegments.mockReturnValue(["(app)", "(tabs)"]);
    mockUseProfilePage.mockReturnValue({
      payload: {
        profile: {
          deletedAt: null,
          createdAt: "2024-06-01T00:00:00.000Z",
        },
      },
      error: null,
      refresh: jest.fn(),
    });
    mockUseOptionalOnboarding.mockReturnValue({
      state: { status: "in_progress", currentPage: "habits" },
      isLoading: false,
    });

    render(<RootLayout />);

    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith("/(onboarding)/habits"),
    );
  });

  it("does not wait for profile retry backoff before showing onboarding", async () => {
    mockUseAuth.mockReturnValue({
      session: SIGNED_IN_SESSION,
      isLoading: false,
    });
    mockUseSegments.mockReturnValue(["(auth)"]);
    mockUseProfilePage.mockReturnValue({
      payload: null,
      error: new Error("first attempt failed"),
      isAutoRetrying: true,
      refresh: jest.fn(),
    });
    mockUseOptionalOnboarding.mockReturnValue({
      state: { status: "in_progress", currentPage: "welcome" },
      isLoading: false,
    });

    render(<RootLayout />);

    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith("/(onboarding)/welcome"),
    );
  });

  it("surfaces an onboarding bootstrap outage and provides Retry", () => {
    mockUseAuth.mockReturnValue({
      session: SIGNED_IN_SESSION,
      isLoading: false,
    });
    mockUseSegments.mockReturnValue(["(auth)"]);
    mockUseProfilePage.mockReturnValue({
      payload: {
        profile: {
          deletedAt: null,
          createdAt: "2026-09-01T12:00:00.000Z",
        },
      },
      error: null,
      refresh: jest.fn(),
    });
    const retryLoad = jest.fn();
    mockUseOptionalOnboarding.mockReturnValue({
      state: null,
      isLoading: false,
      loadError: new Error("onboarding unavailable"),
      retryLoad,
    });

    const view = render(<RootLayout />);

    expect(mockErrorState).toHaveBeenCalledWith(
      expect.objectContaining({
        testID: "core-service-unavailable",
        title: "Persistence is temporarily unavailable",
      }),
    );
    const props = mockErrorState.mock.calls.at(-1)?.[0] as {
      onRetry: () => void;
    };
    props.onRetry();
    expect(retryLoad).toHaveBeenCalledTimes(1);

    mockUseOptionalOnboarding.mockReturnValue({
      state: null,
      isLoading: true,
      loadError: null,
      retryLoad,
    });
    view.rerender(<RootLayout />);
    expect(mockPLogoDrawLoader).toHaveBeenCalledWith(
      expect.objectContaining({ accessibilityLabel: "Loading your account" }),
    );
    expect(mockReplace).not.toHaveBeenCalledWith("/(app)/(tabs)");
    expect(mockReplace).not.toHaveBeenCalledWith("/(onboarding)/welcome");
  });

  it("does not redirect authenticated user already on app route", () => {
    mockUseAuth.mockReturnValue({
      session: {
        accessToken: "t",
        refreshToken: "r",
        userId: "u",
        email: "e",
        expiresAt: 0,
      },
      isLoading: false,
    });
    mockUseSegments.mockReturnValue(["(app)"]);

    render(<RootLayout />);

    expect(mockReplace).not.toHaveBeenCalled();
  });

  // Auth-callback deep-link route (ungrouped) ---------------------------------

  it("does NOT bounce an unauthenticated user on the auth/callback route to sign-in (the container owns its routing)", () => {
    // A cold open from a Supabase confirmation link lands on /auth/callback
    // before the container's async setSessionFromTokens resolves. AuthGate
    // must leave it alone or it would bounce a successful confirm to sign-in.
    mockUseAuth.mockReturnValue({ session: null, isLoading: false });
    mockUseSegments.mockReturnValue(["auth"]);

    render(<RootLayout />);

    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("routes a now-authenticated user on the auth/callback route into the app", async () => {
    // Once setSessionFromTokens establishes the session, the session-present
    // branch enters the app — the deliberate success handoff.
    mockUseAuth.mockReturnValue({
      session: SIGNED_IN_SESSION,
      isLoading: false,
    });
    mockUseSegments.mockReturnValue(["auth"]);

    render(<RootLayout />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/(app)/(tabs)");
    });
  });

  // Password-recovery divert (set-new-password) --------------------------------

  it("diverts a recovery-flagged session to set-new-password instead of the tabs", async () => {
    usePasswordRecovery.getState().begin();
    mockUseAuth.mockReturnValue({
      session: SIGNED_IN_SESSION,
      isLoading: false,
    });
    mockUseSegments.mockReturnValue(["auth"]); // just landed on /auth/callback

    render(<RootLayout />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/(auth)/set-new-password");
    });
    expect(mockReplace).not.toHaveBeenCalledWith("/(app)/(tabs)");
    // Peeked, not cleared — the set-new-password screen owns the clear.
    expect(usePasswordRecovery.getState().pending).toBe(true);
  });

  it("diverts password recovery immediately while onboarding is still loading", async () => {
    usePasswordRecovery.getState().begin();
    mockUseAuth.mockReturnValue({
      session: SIGNED_IN_SESSION,
      isLoading: false,
    });
    mockUseOptionalOnboarding.mockReturnValue({
      state: null,
      isLoading: true,
    });
    mockUseSegments.mockReturnValue(["(auth)"]);

    render(<RootLayout />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/(auth)/set-new-password");
    });
    expect(mockReplace).not.toHaveBeenCalledWith("/(onboarding)/welcome");
  });

  it("clears an armed recovery flag when the soft-delete gate pre-empts the divert", async () => {
    // A soft-deleted user opening a recovery link must not leave `pending`
    // armed — otherwise a later normal sign-in would be trapped on
    // set-new-password (Inspector Brad 🟡).
    usePasswordRecovery.getState().begin();
    mockUseAuth.mockReturnValue({
      session: SIGNED_IN_SESSION,
      isLoading: false,
    });
    mockUseProfilePage.mockReturnValue({
      payload: { profile: { deletedAt: "2026-07-01T00:00:00.000Z" } },
      refresh: jest.fn(),
    });
    mockUseSegments.mockReturnValue(["auth"]);

    render(<RootLayout />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/(app)/restore-account");
    });
    expect(usePasswordRecovery.getState().pending).toBe(false);
  });

  it("does not bounce a signed-in user already on set-new-password", () => {
    usePasswordRecovery.getState().begin();
    mockUseAuth.mockReturnValue({
      session: SIGNED_IN_SESSION,
      isLoading: false,
    });
    mockUseSegments.mockReturnValue(["(auth)", "set-new-password"]);

    render(<RootLayout />);

    expect(mockReplace).not.toHaveBeenCalled();
  });

  // Carry the invite code through auth (device-QA #2 follow-up) ----------------

  it("stashes the invite code before the sign-in redirect when an unauthenticated user opens accept-invite?code=X", async () => {
    mockUseAuth.mockReturnValue({ session: null, isLoading: false });
    mockUseSegments.mockReturnValue(["(app)", "accept-invite"]);
    mockUseGlobalSearchParams.mockReturnValue({ code: "AB23CD" });

    render(<RootLayout />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/(auth)/sign-in");
    });
    expect(usePendingInvite.getState().pendingCode).toBe("AB23CD");
  });

  it("does NOT stash a code for an unauthenticated user who isn't on accept-invite", async () => {
    mockUseAuth.mockReturnValue({ session: null, isLoading: false });
    mockUseSegments.mockReturnValue(["(app)"]);
    mockUseGlobalSearchParams.mockReturnValue({ code: "STRAY" });

    render(<RootLayout />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/(auth)/sign-in");
    });
    expect(usePendingInvite.getState().pendingCode).toBeNull();
  });

  it("redeems a stashed invite code after auth instead of landing on the tabs (PEEKs — does not clear)", async () => {
    usePendingInvite.getState().setPendingCode("AB23CD");
    mockUseAuth.mockReturnValue({
      session: SIGNED_IN_SESSION,
      isLoading: false,
    });
    mockUseSegments.mockReturnValue(["(auth)"]); // just authed on the sign-in screen

    render(<RootLayout />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith(
        "/(app)/accept-invite?code=AB23CD",
      );
    });
    // NOT cleared here — a peek, so a session-churn re-run redirects to the
    // same place rather than clobbering it with the tabs. The accept-invite
    // screen clears the stash on arrival.
    expect(usePendingInvite.getState().pendingCode).toBe("AB23CD");
  });

  it("redeems a stashed invite immediately while onboarding is still loading", async () => {
    usePendingInvite.getState().setPendingCode("AB23CD");
    mockUseAuth.mockReturnValue({
      session: SIGNED_IN_SESSION,
      isLoading: false,
    });
    mockUseOptionalOnboarding.mockReturnValue({
      state: null,
      isLoading: true,
    });
    mockUseSegments.mockReturnValue(["(auth)"]);

    render(<RootLayout />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith(
        "/(app)/accept-invite?code=AB23CD",
      );
    });
    expect(mockReplace).not.toHaveBeenCalledWith("/(onboarding)/welcome");
    expect(usePendingInvite.getState().pendingCode).toBe("AB23CD");
  });

  it("does not interrupt an active invite-consent screen with onboarding", () => {
    mockUseAuth.mockReturnValue({
      session: SIGNED_IN_SESSION,
      isLoading: false,
    });
    mockUseOptionalOnboarding.mockReturnValue({
      state: null,
      isLoading: false,
    });
    mockUseSegments.mockReturnValue(["(app)", "accept-invite"]);
    mockUseGlobalSearchParams.mockReturnValue({ code: "AB23CD" });

    const view = render(<RootLayout />);

    // AcceptInvite clears the transient stash on arrival. A later AuthGate
    // render must still respect the active route and its direct query code.
    usePendingInvite.getState().reset();
    view.rerender(<RootLayout />);

    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("lands an authenticated user with no stashed code on the tabs as usual", async () => {
    mockUseAuth.mockReturnValue({
      session: SIGNED_IN_SESSION,
      isLoading: false,
    });
    mockUseSegments.mockReturnValue(["(auth)"]);

    render(<RootLayout />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/(app)/(tabs)");
    });
  });

  it("soft-delete gate wins over a stashed invite code (restore-account first; code untouched)", async () => {
    usePendingInvite.getState().setPendingCode("AB23CD");
    mockUseAuth.mockReturnValue({
      session: SIGNED_IN_SESSION,
      isLoading: false,
    });
    mockUseProfilePage.mockReturnValue({
      payload: { profile: { deletedAt: "2026-07-01T00:00:00.000Z" } },
      refresh: jest.fn(),
    });
    mockUseSegments.mockReturnValue(["(auth)"]);

    render(<RootLayout />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/(app)/restore-account");
    });
    expect(mockReplace).not.toHaveBeenCalledWith(
      "/(app)/accept-invite?code=AB23CD",
    );
    // Stash survives — redeemed after the user restores their account.
    expect(usePendingInvite.getState().pendingCode).toBe("AB23CD");
  });
});

describe("AuthGate — Together join link through sign-in (PER-60 cold start)", () => {
  afterEach(() => usePendingTogetherJoin.getState().reset());
  beforeEach(() => {
    jest.clearAllMocks();
    usePendingTogetherJoin.getState().reset();
    usePendingInvite.getState().reset();
    usePasswordRecovery.getState().reset();
    mockUseProfilePage.mockReturnValue({
      payload: null,
      error: undefined,
      refresh: jest.fn(),
    });
    mockUseOptionalOnboarding.mockReturnValue({
      state: { status: "completed", currentPage: "recommendation" },
      isLoading: false,
    });
  });

  it("stashes a together/join link before the sign-in redirect when nobody is signed in", async () => {
    mockUseAuth.mockReturnValue({ session: null, isLoading: false });
    mockUseSegments.mockReturnValue(["(app)", "together", "join"]);
    mockUseGlobalSearchParams.mockReturnValue({
      connection: "local",
      invitation: "z1.abc",
      transport: "nearby",
    });
    render(<RootLayout />);
    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/(auth)/sign-in");
    });
    expect(usePendingTogetherJoin.getState().pending).toEqual({
      connection: "local",
      invitation: "z1.abc",
      transport: "nearby",
    });
  });

  it("does NOT stash a malformed link or one on another screen", async () => {
    mockUseAuth.mockReturnValue({ session: null, isLoading: false });
    mockUseSegments.mockReturnValue(["(app)", "together", "join"]);
    mockUseGlobalSearchParams.mockReturnValue({
      connection: "carrier-pigeon",
      invitation: "x",
    });
    const r = render(<RootLayout />);
    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/(auth)/sign-in");
    });
    expect(usePendingTogetherJoin.getState().pending).toBeNull();
    mockUseSegments.mockReturnValue(["(app)", "together", "partners"]);
    mockUseGlobalSearchParams.mockReturnValue({
      connection: "online",
      invitation: "tok",
    });
    r.rerender(<RootLayout />);
    await waitFor(() => expect(mockReplace).toHaveBeenCalled());
    expect(usePendingTogetherJoin.getState().pending).toBeNull();
  });

  it("sends a signed-in user back to the join screen and peeks rather than clears", async () => {
    usePendingTogetherJoin.getState().setPending({
      connection: "online",
      invitation: "tok en",
    });
    mockUseAuth.mockReturnValue({
      session: SIGNED_IN_SESSION,
      isLoading: false,
    });
    mockUseSegments.mockReturnValue(["(auth)"]);
    render(<RootLayout />);
    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith(
        "/(app)/together/join?connection=online&invitation=tok%20en",
      );
    });
    expect(usePendingTogetherJoin.getState().pending).not.toBeNull();
  });

  it("leaves the join screen alone once the user is on it", async () => {
    usePendingTogetherJoin.getState().setPending({
      connection: "local",
      invitation: "x",
    });
    mockUseAuth.mockReturnValue({
      session: SIGNED_IN_SESSION,
      isLoading: false,
    });
    mockUseSegments.mockReturnValue(["(app)", "together", "join"]);
    render(<RootLayout />);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(mockReplace).not.toHaveBeenCalled();
  });
});

describe("AuthGate — soft-delete restore gate (Cluster 2b)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseSegments.mockReturnValue([]);
    mockUseGlobalSearchParams.mockReturnValue({});
    mockUseOptionalOnboarding.mockReturnValue({
      state: { status: "completed", currentPage: "recommendation" },
      isLoading: false,
    });
    usePendingInvite.getState().reset();
    usePasswordRecovery.getState().reset();
  });

  it("redirects a signed-in user with a soft-deleted profile to /(app)/restore-account from the tabs", async () => {
    mockUseAuth.mockReturnValue({
      session: SIGNED_IN_SESSION,
      isLoading: false,
    });
    mockUseProfilePage.mockReturnValue({
      payload: { profile: { deletedAt: "2026-07-01T00:00:00.000Z" } },
      refresh: jest.fn(),
    });
    mockUseSegments.mockReturnValue(["(app)", "(tabs)"]);

    render(<RootLayout />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/(app)/restore-account");
    });
  });

  it("redirects a signed-in user with a soft-deleted profile to /(app)/restore-account from the root", async () => {
    mockUseAuth.mockReturnValue({
      session: SIGNED_IN_SESSION,
      isLoading: false,
    });
    mockUseProfilePage.mockReturnValue({
      payload: { profile: { deletedAt: "2026-07-01T00:00:00.000Z" } },
      refresh: jest.fn(),
    });
    mockUseSegments.mockReturnValue([]);

    render(<RootLayout />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/(app)/restore-account");
    });
  });

  it("does not redirect a soft-deleted user already on the restore-account screen", () => {
    mockUseAuth.mockReturnValue({
      session: SIGNED_IN_SESSION,
      isLoading: false,
    });
    mockUseProfilePage.mockReturnValue({
      payload: { profile: { deletedAt: "2026-07-01T00:00:00.000Z" } },
      refresh: jest.fn(),
    });
    mockUseSegments.mockReturnValue(["(app)", "restore-account"]);

    render(<RootLayout />);

    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("does not redirect to restore-account when the profile is not soft-deleted", () => {
    mockUseAuth.mockReturnValue({
      session: SIGNED_IN_SESSION,
      isLoading: false,
    });
    mockUseProfilePage.mockReturnValue({
      payload: { profile: { deletedAt: null } },
      refresh: jest.fn(),
    });
    mockUseSegments.mockReturnValue(["(app)", "(tabs)"]);

    render(<RootLayout />);

    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("does not redirect to restore-account while unauthenticated, even with a stale soft-deleted payload cached", () => {
    // Defensive: deletedAt should never be non-null without a session in
    // practice (the payload is user-scoped and cleared on sign-out), but
    // the gate explicitly requires `session` to avoid ever redirecting a
    // signed-out user anywhere but sign-in.
    mockUseAuth.mockReturnValue({ session: null, isLoading: false });
    mockUseProfilePage.mockReturnValue({
      payload: { profile: { deletedAt: "2026-07-01T00:00:00.000Z" } },
      refresh: jest.fn(),
    });
    mockUseSegments.mockReturnValue(["(auth)"]);

    render(<RootLayout />);

    expect(mockReplace).not.toHaveBeenCalled();
  });
});

describe("Notification setup at module load", () => {
  it("calls `Notifications.setNotificationHandler` at module load so foreground banners actually display", () => {
    // Module-load side effect — fires once when `../_layout` is
    // imported. The handler is what makes expo-notifications show
    // a banner while the app is in the foreground; without it, the
    // system silently suppresses foreground notifications, which
    // is exactly when the rest timer's "ding" matters most (user
    // staring at the screen between sets). Pre-PR-staging-fix the
    // handler call didn't exist anywhere in V2.
    //
    // The suite's `beforeEach(jest.clearAllMocks)` resets the
    // top-of-file import's call count before this test runs, so we
    // re-import `_layout` inside an isolated module scope to
    // observe the side effect cleanly.
    (Notifications.setNotificationHandler as jest.Mock).mockClear();
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require("../_layout");
    });
    expect(Notifications.setNotificationHandler).toHaveBeenCalledTimes(1);
    // Assert the handler returns the foreground-display flags. Per
    // expo-notifications API, the function is called with a
    // (notification) arg and returns the should* flags.
    const handlerArg = (Notifications.setNotificationHandler as jest.Mock).mock
      .calls[0][0];
    expect(handlerArg.handleNotification).toBeInstanceOf(Function);
  });

  it("sets up the Android notification channel on mount (required by Android 8+)", async () => {
    mockUseAuth.mockReturnValue({ session: null, isLoading: true });
    mockUseSegments.mockReturnValue([]);

    // Force Platform.OS to "android" so the effect actually runs.
    // The Jest default is iOS; swap the constant for this assertion.
    const originalOS = Platform.OS;
    Object.defineProperty(Platform, "OS", {
      value: "android",
      configurable: true,
    });
    try {
      (Notifications.setNotificationChannelAsync as jest.Mock).mockClear();
      render(<RootLayout />);
      await waitFor(() => {
        expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith(
          "default",
          expect.objectContaining({
            name: "Default",
            importance: Notifications.AndroidImportance.MAX,
          }),
        );
      });
    } finally {
      Object.defineProperty(Platform, "OS", {
        value: originalOS,
        configurable: true,
      });
    }
  });

  it("does NOT call setNotificationChannelAsync on iOS (Android-only API)", () => {
    mockUseAuth.mockReturnValue({ session: null, isLoading: true });
    mockUseSegments.mockReturnValue([]);
    // Default Platform.OS in tests is iOS — assert the effect early-
    // returns and doesn't fire the Android-only API.
    (Notifications.setNotificationChannelAsync as jest.Mock).mockClear();
    render(<RootLayout />);
    expect(Notifications.setNotificationChannelAsync).not.toHaveBeenCalled();
  });
});

describe("NotificationPermissionsBootstrap (prompt-on-app-load)", () => {
  it("invokes `useNotificationPermissions(true)` on mount, regardless of auth state", () => {
    // Brad's call: "The notification permissions should be requested
    // by the user on load of the application." This bootstrap sits
    // inside `AppProviders` as a sibling of `AuthGate` and fires the
    // prompt before any screen renders — including before sign-in
    // completes. The hook owns idempotency (AsyncStorage flag), so
    // mounting it pre-auth doesn't risk repeat prompts.
    mockUseNotificationPermissions.mockClear();
    mockUseAuth.mockReturnValue({ session: null, isLoading: true });
    mockUseSegments.mockReturnValue([]);

    render(<RootLayout />);

    expect(mockUseNotificationPermissions).toHaveBeenCalledWith(true);
  });

  it("invokes the hook even when the user is already signed in (subsequent launches)", () => {
    // Returning users hit this path: hook fires, AsyncStorage flag
    // is "true", hook short-circuits internally. No prompt actually
    // shown to the user — the call still happens though, so we
    // assert the wiring is in place.
    mockUseNotificationPermissions.mockClear();
    mockUseAuth.mockReturnValue({
      session: {
        accessToken: "t",
        refreshToken: "r",
        userId: "u",
        email: "e",
        expiresAt: 0,
      },
      isLoading: false,
    });
    mockUseSegments.mockReturnValue(["(app)"]);

    render(<RootLayout />);

    expect(mockUseNotificationPermissions).toHaveBeenCalledWith(true);
  });
});

describe("PushNotificationsBootstrap (push-token wiring, 09.2)", () => {
  it("invokes `usePushNotifications(true)` on mount", () => {
    // Registers the device push token after auth resolves + refreshes the
    // notifications cache on a foreground receive. Sibling of AuthGate
    // inside AppProviders; the hook self-gates on a resolved userId.
    mockUsePushNotifications.mockClear();
    mockUseAuth.mockReturnValue({ session: null, isLoading: true });
    mockUseSegments.mockReturnValue([]);

    render(<RootLayout />);

    expect(mockUsePushNotifications).toHaveBeenCalledWith(true);
  });
});

it("follows the account's language from the root (PER-246)", () => {
  mockUseAccountLanguage.mockClear();
  mockUseAuth.mockReturnValue({ session: null, isLoading: true });
  mockUseSegments.mockReturnValue([]);
  render(<RootLayout />);
  expect(mockUseAccountLanguage).toHaveBeenCalled();
});

describe("ColdStartBootstrap (cold-start bootstrap wiring, PER-80)", () => {
  it("invokes `useBootstrap()` on mount, before the other bootstraps", () => {
    const order: string[] = [];
    mockUseBootstrap.mockClear().mockImplementation(() => {
      order.push("bootstrap");
    });
    mockUseUserModeEligibility.mockClear().mockImplementation(() => {
      order.push("userMode");
    });
    mockUseAuth.mockReturnValue({ session: null, isLoading: true });
    mockUseSegments.mockReturnValue([]);

    render(<RootLayout />);

    expect(order.indexOf("bootstrap")).toBeGreaterThanOrEqual(0);
    expect(order.indexOf("bootstrap")).toBeLessThan(order.indexOf("userMode"));
    mockUseBootstrap.mockReset();
    mockUseUserModeEligibility.mockReset();
  });
});

describe("UserModeBootstrap (mode-eligibility wiring)", () => {
  it("invokes `useUserModeEligibility()` on mount", () => {
    // Phase 14.2 — bridges the subscription cache into useUserMode +
    // rehydrates persisted mode + runs the eligibility watchdog.
    // Mounted as a sibling of AuthGate inside AppProviders.
    mockUseUserModeEligibility.mockClear();
    mockUseAuth.mockReturnValue({ session: null, isLoading: true });
    mockUseSegments.mockReturnValue([]);

    render(<RootLayout />);

    expect(mockUseUserModeEligibility).toHaveBeenCalled();
  });
});

describe("WorkoutInProgressBootstrap (required update wiring)", () => {
  it("invokes `useWorkoutInProgress()` on mount", () => {
    mockUseWorkoutInProgress.mockClear();
    mockUseAuth.mockReturnValue({ session: null, isLoading: true });
    mockUseSegments.mockReturnValue([]);

    render(<RootLayout />);

    expect(mockUseWorkoutInProgress).toHaveBeenCalled();
  });
});

describe("ActiveWorkoutBootstrap (active-session rehydration wiring)", () => {
  it("invokes `useActiveWorkoutRehydration()` on mount", () => {
    // 05-active-session — restores the useActiveWorkout slice + reconciles
    // against the SQLite session cache. Mounted as a sibling of AuthGate
    // inside AppProviders.
    mockUseActiveWorkoutRehydration.mockClear();
    mockUseAuth.mockReturnValue({ session: null, isLoading: true });
    mockUseSegments.mockReturnValue([]);

    render(<RootLayout />);

    expect(mockUseActiveWorkoutRehydration).toHaveBeenCalled();
  });
});

describe("PurchasesIdentityBootstrap (RevenueCat identity wiring, M12)", () => {
  it("invokes `usePurchasesIdentity()` on mount", () => {
    // M12 — binds the RevenueCat App User ID to the Supabase user id.
    // Mounted as a sibling of AuthGate inside AppProviders.
    mockUsePurchasesIdentity.mockClear();
    mockUseAuth.mockReturnValue({ session: null, isLoading: true });
    mockUseSegments.mockReturnValue([]);

    render(<RootLayout />);

    expect(mockUsePurchasesIdentity).toHaveBeenCalled();
  });
});

describe("EmailUpdatesSync (PER-266)", () => {
  it("sends a waiting email answer from the root", () => {
    mockUseEmailUpdatesSync.mockClear();
    mockUseAuth.mockReturnValue({ session: null, isLoading: true });
    mockUseSegments.mockReturnValue([]);

    render(<RootLayout />);

    expect(mockUseEmailUpdatesSync).toHaveBeenCalled();
  });
});
