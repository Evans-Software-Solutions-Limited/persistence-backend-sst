import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TamaguiProvider } from "@tamagui/core";
import { SafeAreaProvider } from "react-native-safe-area-context";
import type { ReactNode } from "react";
import config from "../../../../tamagui.config";
import * as popUps from "@/ui/components/foundation/popUpQueue";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { StubHealthAdapter } from "@/adapters/health";
import { StubNotificationsAdapter } from "@/adapters/notifications";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import type { MySubscription } from "@/domain/models/subscription";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { useUserMode } from "@/state/user-mode";
import { ClientsContainer } from "@/ui/containers/ClientsContainer";
import { makeTrainerClients } from "@/ui/presenters/coach/__tests__/trainerClients.fixture";
import {
  expectOneVisibleGlow,
  inScreenLayout,
  settle,
} from "../../../../__tests__/test-utils";
import {
  backToEnglish,
  leftAfterGerman,
} from "../../../../__tests__/coachLeftInEnglish";

const mockFetch = jest.fn(async () => ({
  ok: true,
  status: 200,
  headers: { get: () => null },
  json: async () => ({ data: [] }),
}));
(globalThis as Record<string, unknown>).fetch = mockFetch;

const mockPush = jest.fn();
const mockDismissTo = jest.fn();
const mockSearchParams: { clientId?: string } = {};
// Capture the focus callback so a test can invoke it manually (wrapped in
// act) rather than firing it on every render — the container's first-focus
// guard skips the callback's very first registration, matching device
// behaviour (mirrors ClientDetailContainer.test.tsx).
const focusCallbacks: (() => void)[] = [];
jest.mock("expo-router", () => ({
  __esModule: true,
  useRouter: () => ({
    push: (...args: unknown[]) => mockPush(...args),
    replace: jest.fn(),
    back: jest.fn(),
  }),
  useLocalSearchParams: () => mockSearchParams,
  useFocusEffect: (cb: () => void) => {
    focusCallbacks.length = 0;
    focusCallbacks.push(cb);
  },
  router: {
    push: (...args: unknown[]) => mockPush(...args),
    dismissTo: (...args: unknown[]) => mockDismissTo(...args),
    replace: jest.fn(),
    back: jest.fn(),
  },
}));
jest.mock("@/adapters/api", () => ({
  ...jest.requireActual("@/adapters/api"),
  getApiBaseUrl: () => "https://api.test",
}));

function makeAdapters(sub: MySubscription | null): {
  adapters: Adapters;
  api: InMemoryApiAdapter;
} {
  const api = new InMemoryApiAdapter();
  api.mySubscription = sub;
  const auth = new InMemoryAuthAdapter();
  auth.currentSession = {
    accessToken: "tok",
    refreshToken: "rtok",
    userId: "u-1",
    email: "x@y.com",
    expiresAt: Date.now() + 3_600_000,
  };
  const adapters: Adapters = {
    api,
    auth,
    storage: new InMemoryStorageAdapter(),
    health: new StubHealthAdapter(),
    notifications: new StubNotificationsAdapter(),
    netInfo: new InMemoryNetInfoAdapter(),
  };
  return { adapters, api };
}

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

function Wrapper({
  adapters,
  queryClient,
  children,
}: {
  adapters: Adapters;
  queryClient: QueryClient;
  children: ReactNode;
}) {
  return (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 44, left: 0, right: 0, bottom: 34 },
      }}
    >
      <TamaguiProvider config={config} defaultTheme="dark">
        <QueryClientProvider client={queryClient}>
          <AdapterProvider adapters={adapters}>{children}</AdapterProvider>
        </QueryClientProvider>
      </TamaguiProvider>
    </SafeAreaProvider>
  );
}

function makeSub(overrides: Partial<MySubscription> = {}): MySubscription {
  return {
    subscriptionId: null,
    tierName: "free",
    paymentStatus: "active",
    billingCycle: null,
    startsAt: "2026-01-01T00:00:00.000Z",
    expiresAt: null,
    cancelledAt: null,
    trialEndsAt: null,
    externalSubscriptionId: null,
    tierDisplayName: "Free",
    tierDescription: null,
    workoutLimit: 0,
    aiAccess: false,
    aiWorkoutLimit: 0,
    gymBuddyAccess: false,
    trainerClientLimit: null,
    isTrainerTier: false,
    role: "user",
    hasUsedUserTrial: false,
    hasUsedTrainerTrial: false,
    isEligibleForUserTrial: true,
    isEligibleForTrainerTrial: true,
    scheduledChange: null,
    ...overrides,
  };
}

function makeTrainerSub(
  overrides: Partial<MySubscription> = {},
): MySubscription {
  return makeSub({
    tierName: "coach_pro",
    isTrainerTier: true,
    role: "personal_trainer",
    workoutLimit: null,
    // 30-seat tier vs the 5-client roster → under cap by default, so the
    // invite affordance stays enabled for the roster/sheet tests. At-cap
    // behaviour is exercised explicitly below.
    trainerClientLimit: 30,
    ...overrides,
  });
}

beforeEach(() => {
  mockPush.mockReset();
  mockDismissTo.mockReset();
  useUserMode.setState({
    mode: "athlete",
    isTrainerEligible: false,
    isEligibilityKnown: false,
  });
  mockFetch.mockClear();
  delete mockSearchParams.clientId;
});

describe("ClientsContainer", () => {
  it("renders a loading spinner while the subscription cache is resolving", async () => {
    // No subscription set on the adapter AND auth in place means the
    // hook fires the query but it has not yet settled — `isPending` is
    // true on the first synchronous render before the in-memory adapter
    // resolves. We assert the spinner via testID before any waits.
    const { adapters } = makeAdapters(null);
    render(
      <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
        <ClientsContainer />
      </Wrapper>,
    );
    expect(screen.getByTestId("clients-loading")).toBeTruthy();
    await settle();
  });

  it("shows the shared violet glow through its loading root (PER-167)", async () => {
    useUserMode.setState({ mode: "coach", isTrainerEligible: true });
    const { adapters } = makeAdapters(null);
    const view = render(
      <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
        {inScreenLayout(<ClientsContainer />)}
      </Wrapper>,
    );
    expect(view.getByTestId("clients-loading")).toBeTruthy();
    expectOneVisibleGlow(view, "coach");
    await settle();
  });

  describe("PER-77: athlete escape while the coach subscription is unavailable", () => {
    it("offers Switch to athlete mode under the spinner while the subscription request stalls, and a late answer does not switch back", async () => {
      const { adapters, api } = makeAdapters(null);
      // A request that hangs (poor connection that stays technically up).
      let resolveSub: (
        value: Awaited<ReturnType<InMemoryApiAdapter["getMySubscription"]>>,
      ) => void = () => {};
      api.getMySubscription = () =>
        new Promise((resolve) => {
          resolveSub = resolve;
        });
      // Rehydrated coach mode; eligibility unknown until the request answers.
      useUserMode.setState({ mode: "coach" });
      render(
        <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
          <ClientsContainer />
        </Wrapper>,
      );
      expect(screen.getByTestId("clients-loading")).toBeTruthy();

      fireEvent.press(screen.getByTestId("clients-loading-switch-athlete"));
      expect(useUserMode.getState().mode).toBe("athlete");
      // Every switch lands on the first tab.
      expect(mockDismissTo).toHaveBeenCalledWith("/(app)/(tabs)");

      // The coach entitlement answering afterwards must not restore coach.
      await act(async () => {
        resolveSub({ ok: true, value: makeTrainerSub() });
      });
      expect(useUserMode.getState().mode).toBe("athlete");
    });

    it("a network failure with nothing cached shows retry + the athlete escape, NOT the trainer paywall", async () => {
      const { adapters, api } = makeAdapters(makeTrainerSub());
      api.shouldFail = true;
      api.failError = {
        kind: "api",
        code: "network",
        message: "Network request failed",
      };
      const getSub = jest.spyOn(api, "getMySubscription");
      useUserMode.setState({ mode: "coach" });
      render(
        <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
          <ClientsContainer />
        </Wrapper>,
      );
      await waitFor(() =>
        expect(screen.getByTestId("clients-subscription-error")).toBeTruthy(),
      );
      // Unavailable is not a confirmed denial: no paywall, no roster.
      expect(screen.queryByTestId("clients-gate")).toBeNull();
      expect(
        screen.queryByTestId("feature-gate-prompt-trainer_clients"),
      ).toBeNull();
      expect(screen.queryByTestId("client-row-c-priya")).toBeNull();

      // Retry re-asks the server; once it answers, the real (entitled)
      // verdict replaces the error state — still no paywall.
      api.shouldFail = false;
      const callsBefore = getSub.mock.calls.length;
      fireEvent.press(screen.getByText("Retry"));
      // Retry is a full refetch and re-render; on a loaded CI runner that
      // can take longer than waitFor's 1 s default (PER-153 CI flake).
      await waitFor(
        () =>
          expect(screen.queryByTestId("clients-subscription-error")).toBeNull(),
        { timeout: 5000 },
      );
      expect(getSub.mock.calls.length).toBeGreaterThan(callsBefore);
      expect(screen.queryByTestId("clients-gate")).toBeNull();
      expect(screen.queryByTestId("clients-loading")).toBeNull();
    });

    it("the error state's Switch to athlete mode leaves coach mode without a subscription answer", async () => {
      const { adapters, api } = makeAdapters(makeTrainerSub());
      api.shouldFail = true;
      api.failError = { kind: "api", code: "timeout", message: "Timed out" };
      useUserMode.setState({ mode: "coach" });
      render(
        <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
          <ClientsContainer />
        </Wrapper>,
      );
      await waitFor(() =>
        expect(
          screen.getByTestId("clients-subscription-error-state-secondary"),
        ).toBeTruthy(),
      );
      fireEvent.press(
        screen.getByTestId("clients-subscription-error-state-secondary"),
      );
      expect(useUserMode.getState().mode).toBe("athlete");
      expect(mockDismissTo).toHaveBeenCalledWith("/(app)/(tabs)");
    });
  });

  it("renders the FeatureGatePrompt for a non-trainer (free) user", async () => {
    const { adapters } = makeAdapters(makeSub());
    render(
      <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
        <ClientsContainer />
      </Wrapper>,
    );
    await waitFor(() =>
      expect(screen.getByTestId("clients-gate")).toBeTruthy(),
    );
    expect(
      screen.getByTestId("feature-gate-prompt-trainer_clients"),
    ).toBeTruthy();
    // The hook's upgrade chain points free → basic, so we expect the
    // primary CTA to wire up; this is the deny path that requires an
    // upgrade prompt rather than a "Coming Soon" placeholder.
    expect(screen.queryByTestId("clients-coming-soon")).toBeNull();
  });

  it("renders the FeatureGatePrompt for a premium (non-trainer) user", async () => {
    const { adapters } = makeAdapters(
      makeSub({
        tierName: "premium",
        workoutLimit: null,
        aiAccess: true,
        gymBuddyAccess: true,
        isTrainerTier: false,
      }),
    );
    render(
      <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
        <ClientsContainer />
      </Wrapper>,
    );
    await waitFor(() =>
      expect(screen.getByTestId("clients-gate")).toBeTruthy(),
    );
  });

  it("renders the live roster for an entitled trainer (gate passes)", async () => {
    const { adapters, api } = makeAdapters(makeTrainerSub());
    api.trainerClients = makeTrainerClients();
    render(
      <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
        <ClientsContainer />
      </Wrapper>,
    );
    // The roster header + an active row land once the cache-first hook
    // refreshes from the in-memory adapter.
    await waitFor(() =>
      expect(screen.getByTestId("client-row-c-priya")).toBeTruthy(),
    );
    expect(screen.getByText("Clients")).toBeTruthy();
    // PER-188 (C8c): five active clients of a 30-seat plan.
    expect(screen.getByTestId("clients-eyebrow").props.children).toBe(
      "5 OF 30 SEATS",
    );
    expect(screen.queryByTestId("clients-gate")).toBeNull();
    expect(screen.queryByTestId("clients-coming-soon")).toBeNull();
  });

  it("re-fetches the roster on refocus, but not on the first (mount-coincident) focus (spec 25 AC-1.3)", async () => {
    const { adapters, api } = makeAdapters(makeTrainerSub());
    api.trainerClients = makeTrainerClients();
    render(
      <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
        <ClientsContainer />
      </Wrapper>,
    );
    await waitFor(() =>
      expect(screen.getByTestId("client-row-c-priya")).toBeTruthy(),
    );
    const afterMount = api.getTrainerClientsCalls;

    // The first focus callback registration coincides with the mount fetch —
    // firing it must NOT trigger a second fetch.
    await act(async () => {
      focusCallbacks[0]?.();
    });
    expect(api.getTrainerClientsCalls).toBe(afterMount);

    // Simulate: a client was removed on Client Detail (which invalidated the
    // roster cache) and the user navigated back — the Clients screen regains
    // focus and must re-fetch so the removed row/seat count catch up.
    await act(async () => {
      focusCallbacks[0]?.();
    });
    await waitFor(() =>
      expect(api.getTrainerClientsCalls).toBeGreaterThan(afterMount),
    );
  });

  it("PER-125: the header + opens Add client (C11f)", async () => {
    const { adapters, api } = makeAdapters(makeTrainerSub());
    api.trainerClients = makeTrainerClients();
    render(
      <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
        <ClientsContainer />
      </Wrapper>,
    );
    await waitFor(() =>
      expect(screen.getByTestId("clients-invite-btn")).toBeTruthy(),
    );
    fireEvent.press(screen.getByTestId("clients-invite-btn"));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/(app)/coach-clients/add",
    });
  });

  it("PER-125: invited clients show above the roster and open C11i", async () => {
    const { adapters, api } = makeAdapters(makeTrainerSub());
    api.trainerClients = makeTrainerClients();
    api.invitedProfiles = [
      {
        id: "p-lena",
        displayName: "Lena Ortiz",
        contactEmail: null,
        contactPhone: null,
        goal: "First pull-up",
        privateNotes: null,
        status: "invited",
        clientId: null,
        relationshipId: null,
        acceptedAt: null,
        cancelledAt: null,
        revision: 2,
        createdAt: "2026-11-26T09:00:00Z",
        updatedAt: "2026-11-26T09:00:00Z",
      },
    ];
    render(
      <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
        <ClientsContainer />
      </Wrapper>,
    );
    await waitFor(() =>
      expect(screen.getByTestId("invited-section")).toBeTruthy(),
    );
    expect(screen.getByText("Invited · 1")).toBeTruthy();
    expect(screen.getByText("First pull-up")).toBeTruthy();
    fireEvent.press(screen.getByTestId("invited-list-row-p-lena"));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/(app)/coach-clients/[profileId]",
      params: { profileId: "p-lena" },
    });
  });

  it("at the client-slot cap: warns, shows the seats eyebrow, and disables invite", async () => {
    // individual_trainer's real 5-client cap — the 5-client roster is exactly
    // at cap.
    const { adapters, api } = makeAdapters(
      makeTrainerSub({ tierName: "individual_trainer", trainerClientLimit: 5 }),
    );
    api.trainerClients = makeTrainerClients();
    render(
      <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
        <ClientsContainer />
      </Wrapper>,
    );
    await waitFor(() =>
      expect(screen.getByTestId("clients-no-seats-warning")).toBeTruthy(),
    );
    expect(screen.getByTestId("clients-eyebrow").props.children).toBe(
      "5 OF 5 SEATS",
    );
    // Invite affordance is disabled → pressing it does not open Add client.
    fireEvent.press(screen.getByTestId("clients-invite-btn"));
    expect(mockPush).not.toHaveBeenCalledWith({
      pathname: "/(app)/coach-clients/add",
    });
    // "Change subscription" routes to selection, pre-selecting the next tier
    // up (individual_trainer → coach, spec-29 Phase 2 coach ladder).
    fireEvent.press(screen.getByTestId("clients-no-seats-upgrade"));
    expect(mockPush).toHaveBeenCalledWith(
      "/(auth)/subscription-selection?tier=coach&cycle=monthly",
    );
  });

  it("pushes the per-client detail route on a row tap", async () => {
    const { adapters, api } = makeAdapters(makeTrainerSub());
    api.trainerClients = makeTrainerClients();
    render(
      <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
        <ClientsContainer />
      </Wrapper>,
    );
    await waitFor(() =>
      expect(screen.getByTestId("client-row-c-priya")).toBeTruthy(),
    );
    fireEvent.press(screen.getByTestId("client-row-c-priya"));
    expect(mockPush).toHaveBeenCalledWith("/(app)/clients/c-priya");
  });

  it("PER-151: the expanded row's Message opens the client's thread", async () => {
    const { adapters, api } = makeAdapters(makeTrainerSub());
    api.trainerClients = makeTrainerClients();
    render(
      <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
        <ClientsContainer />
      </Wrapper>,
    );
    await waitFor(() =>
      expect(screen.getByTestId("client-row-c-priya-expand")).toBeTruthy(),
    );
    fireEvent.press(screen.getByTestId("client-row-c-priya-expand"));
    fireEvent.press(screen.getByTestId("client-row-message-c-priya"));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/(app)/chat/[channelId]",
      params: { channelId: "client-c-priya", back: "Clients" },
    });
    await settle();
  });

  it("PER-128: the expanded row reads and shows the client's AI summary", async () => {
    const { adapters, api } = makeAdapters(makeTrainerSub());
    api.trainerClients = makeTrainerClients();
    api.weeklySummaries.set("c-priya", {
      state: "ready",
      summary: null,
      coversDate: "2026-10-27",
      generatedAt: "2026-10-28T06:00:00.000Z",
      canManualRefresh: false,
      headline: "A steady week for Priya.",
      areas: [{ area: "training", status: "good", text: "3 of 3 sessions" }],
      ask: "Ask about sleep.",
      weekOfProgramme: null,
      refreshing: false,
    });
    render(
      <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
        <ClientsContainer />
      </Wrapper>,
    );
    await waitFor(() =>
      expect(screen.getByTestId("client-row-c-priya-expand")).toBeTruthy(),
    );
    expect(api.weeklySummaryCalls).toHaveLength(0);
    fireEvent.press(screen.getByTestId("client-row-c-priya-expand"));
    expect(await screen.findByText("A steady week for Priya.")).toBeTruthy();
    expect(screen.getByText("3 of 3 sessions")).toBeTruthy();
    expect(api.weeklySummaryCalls).toEqual(["c-priya"]);
  });

  it("upgrade CTA from the gate routes into the Selection screen with the next-tier query params", async () => {
    // Regression cover: the deny branch must surface the upgrade
    // affordance via `useFeatureGate`'s pre-wired `onUpgrade`. We don't
    // assert the exact URL grammar here (that's tested in
    // useFeatureGate.test.tsx); we only assert the wiring fires.
    const { adapters } = makeAdapters(makeSub());
    render(
      <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
        <ClientsContainer />
      </Wrapper>,
    );
    await waitFor(() =>
      expect(screen.getByTestId("feature-gate-upgrade")).toBeTruthy(),
    );
    fireEvent.press(screen.getByTestId("feature-gate-upgrade"));
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush.mock.calls[0][0]).toMatch(/subscription-selection/);
  });

  describe("Coach accept UI (Coach Mode Phase 8 — invite/QR)", () => {
    /** The fixture roster with c-noah (the only `pending` row) reassigned as
     * a CLIENT-initiated pending awaiting this coach's accept/decline. */
    function rosterWithPendingCoachRequest() {
      return makeTrainerClients().map((c) =>
        c.id === "c-noah"
          ? { ...c, relationshipId: "rel-noah", initiatedBy: "client" as const }
          : c,
      );
    }

    /** Build adapters + render, pre-loaded with the pending-coach-request
     * roster; the default "All" pill shows the pending row (PER-188). */
    async function renderOnAllSegment(): Promise<{
      api: InMemoryApiAdapter;
      adapters: Adapters;
    }> {
      const { adapters, api } = makeAdapters(makeTrainerSub());
      api.trainerClients = rosterWithPendingCoachRequest();
      render(
        <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
          <ClientsContainer />
        </Wrapper>,
      );
      await waitFor(() =>
        expect(screen.getByTestId("client-row-c-priya")).toBeTruthy(),
      );
      await waitFor(() =>
        expect(screen.getByTestId("client-row-c-noah-accept")).toBeTruthy(),
      );
      return { api, adapters };
    }

    it("a clientId search param keeps the All pill (so the just-joined pending isn't hidden)", async () => {
      mockSearchParams.clientId = "c-noah";
      const { adapters, api } = makeAdapters(makeTrainerSub());
      api.trainerClients = rosterWithPendingCoachRequest();
      render(
        <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
          <ClientsContainer />
        </Wrapper>,
      );
      await waitFor(() =>
        expect(screen.getByTestId("client-row-c-noah")).toBeTruthy(),
      );
      expect(
        screen.getByTestId("clients-filter-all").props.accessibilityState
          .selected,
      ).toBe(true);
    });

    it("QA-14b: a clientId arriving on an ALREADY-MOUNTED screen (push tapped while on the tab) also refreshes the roster", async () => {
      const { adapters, api } = makeAdapters(makeTrainerSub());
      api.trainerClients = makeTrainerClients();
      const queryClient = makeQueryClient();
      const { rerender } = render(
        <Wrapper adapters={adapters} queryClient={queryClient}>
          <ClientsContainer />
        </Wrapper>,
      );
      await waitFor(() =>
        expect(screen.getByTestId("client-row-c-priya")).toBeTruthy(),
      );
      // The coach is on another pill, which would hide the pending row.
      fireEvent.press(screen.getByTestId("clients-filter-toReview"));
      expect(
        screen.getByTestId("clients-filter-toReview").props.accessibilityState
          .selected,
      ).toBe(true);
      const before = api.getTrainerClientsCalls;

      // The Clients tab stays mounted; a redeem-notification tap updates the
      // route's clientId param reactively (not a remount) — simulate that by
      // mutating the shared mock param object and forcing a re-render.
      mockSearchParams.clientId = "c-noah";
      await act(async () => {
        rerender(
          <Wrapper adapters={adapters} queryClient={queryClient}>
            <ClientsContainer />
          </Wrapper>,
        );
      });

      expect(
        screen.getByTestId("clients-filter-all").props.accessibilityState
          .selected,
      ).toBe(true);
      await waitFor(() =>
        expect(api.getTrainerClientsCalls).toBeGreaterThan(before),
      );
    });

    it("only a client-initiated pending row gets the accept/decline affordance", async () => {
      await renderOnAllSegment();
      // The other (active) rows never render the affordance.
      expect(screen.queryByTestId("client-row-c-priya-accept")).toBeNull();
    });

    it("accept invalidates the roster's SQLite slot, THEN refreshes it (QA-14b)", async () => {
      const { api, adapters } = await renderOnAllSegment();
      const invalidateSpy = jest.spyOn(
        adapters.storage,
        "invalidateTrainerClients",
      );
      const before = api.getTrainerClientsCalls;
      await act(async () => {
        fireEvent.press(screen.getByTestId("client-row-c-noah-accept"));
      });
      expect(api.respondToClientRelationshipCalls).toEqual([
        { relationshipId: "rel-noah", action: "accept" },
      ]);
      expect(invalidateSpy).toHaveBeenCalledWith("u-1");
      await waitFor(() =>
        expect(api.getTrainerClientsCalls).toBeGreaterThan(before),
      );
    });

    it("decline also invalidates the roster's SQLite slot then refreshes (QA-14b)", async () => {
      const { api, adapters } = await renderOnAllSegment();
      const invalidateSpy = jest.spyOn(
        adapters.storage,
        "invalidateTrainerClients",
      );
      const before = api.getTrainerClientsCalls;
      await act(async () => {
        fireEvent.press(screen.getByTestId("client-row-c-noah-decline"));
      });
      expect(api.respondToClientRelationshipCalls).toEqual([
        { relationshipId: "rel-noah", action: "decline" },
      ]);
      expect(invalidateSpy).toHaveBeenCalledWith("u-1");
      await waitFor(() =>
        expect(api.getTrainerClientsCalls).toBeGreaterThan(before),
      );
    });

    it("disables both buttons while the accept/decline call is in flight (optimistic busy state)", async () => {
      const { adapters, api } = makeAdapters(makeTrainerSub());
      api.trainerClients = rosterWithPendingCoachRequest();
      // Never resolves within this test — lets us observe the busy state.
      let resolveRespond: (() => void) | null = null;
      const original = api.respondToClientRelationship.bind(api);
      jest.spyOn(api, "respondToClientRelationship").mockImplementation(
        (relationshipId, action) =>
          new Promise((resolve) => {
            resolveRespond = () => resolve(original(relationshipId, action));
          }),
      );
      render(
        <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
          <ClientsContainer />
        </Wrapper>,
      );
      await waitFor(() =>
        expect(screen.getByTestId("client-row-c-priya")).toBeTruthy(),
      );
      await waitFor(() =>
        expect(screen.getByTestId("client-row-c-noah-accept")).toBeTruthy(),
      );
      fireEvent.press(screen.getByTestId("client-row-c-noah-accept"));
      await waitFor(() =>
        expect(
          screen.getByTestId("client-row-c-noah-accept").props
            .accessibilityState.disabled,
        ).toBe(true),
      );
      expect(
        screen.getByTestId("client-row-c-noah-decline").props.accessibilityState
          .disabled,
      ).toBe(true);
      await act(async () => {
        resolveRespond?.();
      });
    });

    it("402 (coach at cap) on accept surfaces the same no-seats alert copy", async () => {
      const alertSpy = jest
        .spyOn(popUps, "showPopUp")
        .mockImplementation(() => ({ dismiss: () => {} }));
      const { adapters, api } = makeAdapters(makeTrainerSub());
      api.trainerClients = rosterWithPendingCoachRequest();
      api.nextRespondToClientError = {
        kind: "api",
        code: "entitlement_denied",
        message: "Subscription does not include this feature",
      };
      render(
        <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
          <ClientsContainer />
        </Wrapper>,
      );
      await waitFor(() =>
        expect(screen.getByTestId("client-row-c-priya")).toBeTruthy(),
      );
      await waitFor(() =>
        expect(screen.getByTestId("client-row-c-noah-accept")).toBeTruthy(),
      );
      await act(async () => {
        fireEvent.press(screen.getByTestId("client-row-c-noah-accept"));
      });
      expect(alertSpy).toHaveBeenCalledWith(
        "No client seats available",
        "Remove a client or change your subscription to invite more.",
      );
      alertSpy.mockRestore();
    });

    it("any other accept failure shows a generic error", async () => {
      const alertSpy = jest
        .spyOn(popUps, "showPopUp")
        .mockImplementation(() => ({ dismiss: () => {} }));
      const { adapters, api } = makeAdapters(makeTrainerSub());
      api.trainerClients = rosterWithPendingCoachRequest();
      api.nextRespondToClientError = {
        kind: "api",
        code: "server",
        message: "",
      };
      render(
        <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
          <ClientsContainer />
        </Wrapper>,
      );
      await waitFor(() =>
        expect(screen.getByTestId("client-row-c-noah-accept")).toBeTruthy(),
      );
      await act(async () => {
        fireEvent.press(screen.getByTestId("client-row-c-noah-accept"));
      });
      expect(alertSpy).toHaveBeenCalledWith(
        "Error",
        "Failed to update the request. Please try again.",
      );
      alertSpy.mockRestore();
    });
  });
});

describe("ClientsContainer in German (PER-246)", () => {
  afterEach(backToEnglish);

  it("the list, its filters and the eyebrow follow the language", async () => {
    const { adapters, api } = makeAdapters(makeTrainerSub());
    api.trainerClients = makeTrainerClients();
    const view = render(
      <Wrapper adapters={adapters} queryClient={makeQueryClient()}>
        <ClientsContainer />
      </Wrapper>,
    );
    await view.findByTestId("client-row-c-priya");
    // "NEW PR" is the server's own pill.
    expect(leftAfterGerman(view, ["NEW PR"])).toEqual([]);
    expect(view.getByText("Kunden")).toBeTruthy();
    expect(view.getByTestId("clients-eyebrow").props.children).toBe(
      "5 VON 30 PLÄTZEN",
    );
    expect(view.getByText("Handlungsbedarf")).toBeTruthy();
    expect(view.getByLabelText("Priya Shah: Einhaltung 100 %")).toBeTruthy();
  });
});
