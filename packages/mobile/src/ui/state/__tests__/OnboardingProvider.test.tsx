import { act, render, waitFor } from "@testing-library/react-native";
import { Text } from "react-native";

import type { OnboardingContextValue } from "../OnboardingProvider";
import { OnboardingProvider, useOnboarding } from "../OnboardingProvider";

// The off state: production while `release.json` has German switched off.
jest.mock("../../../../../i18n/src/release.json", () => ({
  germanInProduction: false,
  germanFoodsInProduction: false,
}));

const mockCache = new Map<string, unknown>();
const mockGetOnboarding = jest.fn();
const mockUpdateOnboarding = jest.fn();
const mockTrackAnalyticsEvent = jest.fn();
let mockUserId: string | null = "user-a";
const mockApi = {
  getOnboarding: mockGetOnboarding,
  updateOnboarding: mockUpdateOnboarding,
  trackAnalyticsEvent: mockTrackAnalyticsEvent,
};
// `useOnlineStatus` drives the reconnect retry; default to online so the
// existing tests are unaffected, and flip it per test where it matters.
let mockIsConnected = true;
const mockNetInfoListeners = new Set<(connected: boolean) => void>();
const mockNetInfo = {
  isConnected: () => Promise.resolve(mockIsConnected),
  subscribe: (listener: (connected: boolean) => void) => {
    mockNetInfoListeners.add(listener);
    return () => mockNetInfoListeners.delete(listener);
  },
};
const mockExtra: { appVariant?: string } = {};
jest.mock("expo-constants", () => ({
  __esModule: true,
  default: {
    get expoConfig() {
      return { extra: mockExtra };
    },
  },
}));
/** This phone has no health data unless a test says so. */
const mockHealth = {
  isAvailable: jest.fn(async () => false),
  getPermissionStatus: jest.fn(async () => ({ steps: "not_determined" })),
};
const mockStorage = {
  getCachedOnboarding: (id: string) => mockCache.get(id) ?? null,
  cacheOnboarding: (id: string, state: unknown) => mockCache.set(id, state),
  clearCachedOnboarding: (id: string) => mockCache.delete(id),
};

jest.mock("@/ui/hooks/useAuth", () => ({
  useAuth: () => ({
    session: mockUserId ? { userId: mockUserId } : null,
  }),
}));

jest.mock("@/ui/hooks/useAdapters", () => ({
  useAdapters: () => ({
    api: mockApi,
    health: mockHealth,
    storage: mockStorage,
    netInfo: mockNetInfo,
  }),
}));

let context: OnboardingContextValue;
function Probe() {
  context = useOnboarding();
  return <Text testID="page">{context.state?.currentPage ?? "none"}</Text>;
}

describe("OnboardingProvider", () => {
  beforeEach(() => {
    mockCache.clear();
    mockExtra.appVariant = "production";
    mockHealth.isAvailable.mockReset().mockResolvedValue(false);
    mockHealth.getPermissionStatus
      .mockReset()
      .mockResolvedValue({ steps: "not_determined" });
    mockIsConnected = true;
    mockNetInfoListeners.clear();
    mockUserId = "user-a";
    mockGetOnboarding.mockReset().mockResolvedValue({ ok: true, value: null });
    mockUpdateOnboarding.mockReset().mockImplementation(async (input) => ({
      ok: true,
      value: {
        userId: mockUserId ?? "",
        ...input,
        updatedAt: "2026-09-01T12:00:00.000Z",
      },
    }));
    mockTrackAnalyticsEvent.mockReset().mockResolvedValue({
      ok: true,
      value: undefined,
    });
  });

  it("seeds untouched users with Premium+ athlete defaults and scopes the mirror", async () => {
    render(
      <OnboardingProvider>
        <Probe />
      </OnboardingProvider>,
    );

    await waitFor(() => expect(context.isLoading).toBe(false));
    expect(context.state).toMatchObject({
      userId: "user-a",
      path: "athlete",
      currentPage: "welcome",
      intentKeys: ["nutrition_mealprint", "training_loadout"],
    });
    expect(mockCache.has("user-a")).toBe(true);
    expect(mockCache.has("user-b")).toBe(false);
  });

  it("clears the boot gate from the offline mirror without awaiting the server", async () => {
    // The read that hangs offline. AuthGate refuses to route while
    // `isLoading` is true, so a cached mirror MUST resolve the gate on its
    // own — waiting on the network here is what stranded the app on an
    // infinite spinner with no connection.
    mockGetOnboarding.mockReturnValue(new Promise(() => {}));
    mockCache.set("user-a", {
      userId: "user-a",
      status: "completed",
      path: "athlete",
      currentPage: "welcome",
      intentKeys: [],
      updatedAt: "2026-09-01T12:00:00.000Z",
    });

    render(
      <OnboardingProvider>
        <Probe />
      </OnboardingProvider>,
    );

    await waitFor(() => expect(context.isLoading).toBe(false));
    expect(context.state).toMatchObject({
      userId: "user-a",
      status: "completed",
    });
    expect(context.loadError).toBeNull();
  });

  it("holds the boot gate only while there is nothing at all to route on", async () => {
    mockGetOnboarding.mockReturnValue(new Promise(() => {}));

    render(
      <OnboardingProvider>
        <Probe />
      </OnboardingProvider>,
    );

    // No cache and no server answer yet: there is genuinely no verdict, so
    // the gate stays up (bounded by the request timeout, not by this flag).
    expect(context.isLoading).toBe(true);
    expect(context.state).toBeNull();
  });

  it("seeds a local journey when the read never reached the server", async () => {
    // Offline / captive portal / our own timeout. The journey is completable
    // on-device, so walling the account off behind an error is the wrong
    // trade — seed it and let the user through.
    mockGetOnboarding.mockResolvedValue({
      ok: false,
      error: { kind: "api", code: "network", message: "Network error" },
    });

    render(
      <OnboardingProvider>
        <Probe />
      </OnboardingProvider>,
    );

    await waitFor(() => expect(context.isLoading).toBe(false));
    expect(context.state).toMatchObject({
      userId: "user-a",
      status: "in_progress",
      currentPage: "welcome",
    });
    // The seed is a guess about an account we could not read. Persisting it
    // would let it outrank the server's own record on a later launch.
    expect(mockCache.has("user-a")).toBe(false);
  });

  it("seeds a local journey when the request timed out", async () => {
    mockGetOnboarding.mockResolvedValue({
      ok: false,
      error: { kind: "api", code: "timeout", message: "Request timed out" },
    });

    render(
      <OnboardingProvider>
        <Probe />
      </OnboardingProvider>,
    );

    await waitFor(() => expect(context.isLoading).toBe(false));
    expect(context.state).toMatchObject({ status: "in_progress" });
  });

  it("prefers an existing offline mirror over seeding a fresh journey", async () => {
    mockGetOnboarding.mockResolvedValue({
      ok: false,
      error: { kind: "api", code: "network", message: "Network error" },
    });
    mockCache.set("user-a", {
      userId: "user-a",
      status: "in_progress",
      path: "coach",
      currentPage: "habits",
      intentKeys: [],
      updatedAt: "2026-09-01T12:00:00.000Z",
    });

    render(
      <OnboardingProvider>
        <Probe />
      </OnboardingProvider>,
    );

    await waitFor(() => expect(context.isLoading).toBe(false));
    // Real progress beats a guess: resume where they were, not at welcome.
    expect(context.state).toMatchObject({ currentPage: "habits" });
  });

  it("does not seed when the server answered with an error", async () => {
    // A reachable server that failed IS evidence the account read is broken.
    // Replaying onboarding over real progress could clobber it, so this case
    // keeps the error wall rather than seeding.
    mockGetOnboarding.mockResolvedValue({
      ok: false,
      error: { kind: "api", code: "server_error", message: "Boom" },
    });

    render(
      <OnboardingProvider>
        <Probe />
      </OnboardingProvider>,
    );

    await waitFor(() => expect(context.loadError).not.toBeNull());
    expect(context.state).toBeNull();
  });

  it("lets a finished server journey overrule a newer local replay", async () => {
    // The hazard the offline seed introduces: a locally-seeded journey always
    // carries a fresher `updatedAt` than the server's older `completed`, and
    // "newest wins" would march a done user back through setup on reconnect.
    mockCache.set("user-a", {
      userId: "user-a",
      status: "in_progress",
      path: "athlete",
      currentPage: "welcome",
      intentKeys: [],
      updatedAt: "2026-09-07T12:00:00.000Z",
    });
    mockGetOnboarding.mockResolvedValue({
      ok: true,
      value: {
        userId: "user-a",
        status: "completed",
        path: "athlete",
        currentPage: "recommendation",
        intentKeys: [],
        updatedAt: "2026-09-01T12:00:00.000Z",
      },
    });

    render(
      <OnboardingProvider>
        <Probe />
      </OnboardingProvider>,
    );

    await waitFor(() => expect(context.state?.status).toBe("completed"));
    expect(mockUpdateOnboarding).not.toHaveBeenCalled();
  });

  it("still lets newer local progress win over an unfinished server journey", async () => {
    mockCache.set("user-a", {
      userId: "user-a",
      status: "in_progress",
      path: "athlete",
      currentPage: "train",
      intentKeys: [],
      updatedAt: "2026-09-07T12:00:00.000Z",
    });
    mockGetOnboarding.mockResolvedValue({
      ok: true,
      value: {
        userId: "user-a",
        status: "in_progress",
        path: "athlete",
        currentPage: "role",
        intentKeys: [],
        updatedAt: "2026-09-01T12:00:00.000Z",
      },
    });

    render(
      <OnboardingProvider>
        <Probe />
      </OnboardingProvider>,
    );

    await waitFor(() => expect(context.state?.currentPage).toBe("train"));
  });

  it("keeps a seeded journey off the mirror AND off the server as it advances", async () => {
    // The data-loss path: the seed's defaults must never be PUT over a real
    // in-progress row. The server only refuses writes over a terminal row, so
    // an upload here would be accepted and would reset the account.
    mockGetOnboarding.mockResolvedValue({
      ok: false,
      error: { kind: "api", code: "network", message: "Network error" },
    });

    render(
      <OnboardingProvider>
        <Probe />
      </OnboardingProvider>,
    );
    await waitFor(() => expect(context.isLoading).toBe(false));

    await act(async () => {
      await context.completePage("welcome");
    });

    // The journey still advances locally — it is usable offline.
    expect(context.state?.completedPages).toContain("welcome");
    // But nothing has escaped the process.
    expect(mockUpdateOnboarding).not.toHaveBeenCalled();
    expect(mockCache.has("user-a")).toBe(false);
  });

  it("resumes mirroring and uploading once a real read confirms the account", async () => {
    mockGetOnboarding.mockResolvedValueOnce({
      ok: false,
      error: { kind: "api", code: "network", message: "Network error" },
    });

    render(
      <OnboardingProvider>
        <Probe />
      </OnboardingProvider>,
    );
    await waitFor(() => expect(context.isLoading).toBe(false));

    // The connection returns and the retry lands a real answer.
    mockGetOnboarding.mockResolvedValue({
      ok: true,
      value: {
        userId: "user-a",
        status: "in_progress",
        path: "athlete",
        currentPage: "welcome",
        completedPages: [],
        skippedPages: [],
        intentKeys: [],
        updatedAt: "2026-09-01T12:00:00.000Z",
      },
    });
    await act(async () => {
      context.retryLoad();
    });
    await waitFor(() => expect(context.loadError).toBeNull());

    await act(async () => {
      await context.completePage("welcome");
    });

    expect(mockUpdateOnboarding).toHaveBeenCalled();
    expect(mockCache.has("user-a")).toBe(true);
  });

  it("carries offline progress through the reconnect instead of discarding it", async () => {
    // The trap in sealing the seed away from the mirror: the provisional
    // journey is the ONLY copy of itself, so a reconcile that only weighs the
    // mirror throws away every page the user completed offline.
    mockIsConnected = false;
    mockGetOnboarding.mockResolvedValueOnce({
      ok: false,
      error: { kind: "api", code: "network", message: "Network error" },
    });

    render(
      <OnboardingProvider>
        <Probe />
      </OnboardingProvider>,
    );
    await waitFor(() => expect(context.loadError).not.toBeNull());

    await act(async () => {
      await context.completePage("welcome");
    });
    expect(context.state?.completedPages).toContain("welcome");

    // The connection returns and the server still holds an untouched row.
    mockGetOnboarding.mockResolvedValue({
      ok: true,
      value: {
        userId: "user-a",
        status: "in_progress",
        path: "athlete",
        currentPage: "welcome",
        completedPages: [],
        skippedPages: [],
        intentKeys: [],
        updatedAt: "2026-09-01T12:00:00.000Z",
      },
    });
    await act(async () => {
      mockNetInfoListeners.forEach((listener) => listener(true));
    });

    await waitFor(() => expect(mockUpdateOnboarding).toHaveBeenCalled());
    // The work survived, and reached the server.
    expect(context.state?.completedPages).toContain("welcome");
    expect(mockCache.get("user-a")).toMatchObject({
      completedPages: ["welcome"],
    });
  });

  it("keeps offline work when the reconnect retry ALSO fails", async () => {
    // `useOnlineStatus` flips the moment NetInfo reports a connection, which
    // routinely precedes real reachability — so the retry failing again is the
    // common case, and the in-memory journey is the only copy of itself.
    mockIsConnected = false;
    mockGetOnboarding.mockResolvedValue({
      ok: false,
      error: { kind: "api", code: "network", message: "Network error" },
    });

    render(
      <OnboardingProvider>
        <Probe />
      </OnboardingProvider>,
    );
    await waitFor(() => expect(context.loadError).not.toBeNull());

    await act(async () => {
      await context.completePage("welcome");
    });
    expect(context.state?.completedPages).toEqual(["welcome"]);

    // A blip: NetInfo says online, the read fails again.
    await act(async () => {
      mockNetInfoListeners.forEach((listener) => listener(true));
    });
    await waitFor(() => expect(mockGetOnboarding).toHaveBeenCalledTimes(2));

    expect(context.state?.completedPages).toEqual(["welcome"]);
  });

  it("does not let a re-seed inherit the edited flag and clobber the server", async () => {
    // The compounding bug: re-seeding while leaving `hasProvisionalEdits` set
    // promoted a FRESH seed to the local candidate on the next success, and
    // PUT its defaults over the account's real row.
    mockIsConnected = false;
    mockGetOnboarding.mockResolvedValue({
      ok: false,
      error: { kind: "api", code: "network", message: "Network error" },
    });

    render(
      <OnboardingProvider>
        <Probe />
      </OnboardingProvider>,
    );
    await waitFor(() => expect(context.loadError).not.toBeNull());

    // Edits, then a SERVER-ERROR read, which nulls the state and is not
    // "unreachable" — so nothing provisional should survive it.
    await act(async () => {
      await context.completePage("welcome");
    });
    mockGetOnboarding.mockResolvedValueOnce({
      ok: false,
      error: { kind: "api", code: "server", message: "Boom" },
    });
    await act(async () => {
      context.retryLoad();
    });
    await waitFor(() => expect(context.state).toBeNull());

    // Now a real read lands with the account's genuine progress.
    mockGetOnboarding.mockResolvedValue({
      ok: true,
      value: {
        userId: "user-a",
        status: "in_progress",
        path: "coach",
        currentPage: "train",
        completedPages: ["welcome", "profile", "role", "habits"],
        skippedPages: [],
        intentKeys: [],
        updatedAt: "2026-09-01T12:00:00.000Z",
      },
    });
    await act(async () => {
      context.retryLoad();
    });

    await waitFor(() => expect(context.state?.currentPage).toBe("train"));
    expect(context.state?.path).toBe("coach");
    expect(mockUpdateOnboarding).not.toHaveBeenCalled();
  });

  it("mirrors a provisional journey once the user finishes it", async () => {
    // The offline plan picker promises the setup is saved on the device. It
    // has to be true across a cold start, or the user is walked through the
    // whole journey again having just been told it was saved.
    mockGetOnboarding.mockResolvedValue({
      ok: false,
      error: { kind: "api", code: "network", message: "Network error" },
    });

    render(
      <OnboardingProvider>
        <Probe />
      </OnboardingProvider>,
    );
    await waitFor(() => expect(context.isLoading).toBe(false));

    await act(async () => {
      await context.completePage("welcome");
    });
    // Still in progress: memory only, so it cannot outrank the server.
    expect(mockCache.has("user-a")).toBe(false);

    await act(async () => {
      await context.completeJourney();
    });

    expect(mockCache.get("user-a")).toMatchObject({ status: "completed" });
  });

  it("still refuses to let an UNTOUCHED seed overwrite the server", async () => {
    // The other half of the same trade-off: promoting a seed the user never
    // advanced would put back the clobber that withholding it prevented.
    mockIsConnected = false;
    mockGetOnboarding.mockResolvedValueOnce({
      ok: false,
      error: { kind: "api", code: "network", message: "Network error" },
    });

    render(
      <OnboardingProvider>
        <Probe />
      </OnboardingProvider>,
    );
    await waitFor(() => expect(context.loadError).not.toBeNull());

    // Real progress on the server, older than the seed but never superseded.
    mockGetOnboarding.mockResolvedValue({
      ok: true,
      value: {
        userId: "user-a",
        status: "in_progress",
        path: "coach",
        currentPage: "train",
        completedPages: ["welcome", "profile", "role", "habits"],
        skippedPages: [],
        intentKeys: [],
        updatedAt: "2026-09-01T12:00:00.000Z",
      },
    });
    await act(async () => {
      mockNetInfoListeners.forEach((listener) => listener(true));
    });

    await waitFor(() => expect(context.state?.currentPage).toBe("train"));
    expect(context.state?.path).toBe("coach");
    expect(mockUpdateOnboarding).not.toHaveBeenCalled();
  });

  it("retries the read when the connection comes back", async () => {
    // A seed suppresses the error wall, so its Retry button is unreachable in
    // exactly this case. Without this the user is stuck in a replayed journey
    // for the rest of the session.
    mockIsConnected = false;
    mockGetOnboarding.mockResolvedValueOnce({
      ok: false,
      error: { kind: "api", code: "network", message: "Network error" },
    });

    render(
      <OnboardingProvider>
        <Probe />
      </OnboardingProvider>,
    );
    await waitFor(() => expect(context.loadError).not.toBeNull());
    expect(mockGetOnboarding).toHaveBeenCalledTimes(1);

    mockGetOnboarding.mockResolvedValue({
      ok: true,
      value: {
        userId: "user-a",
        status: "completed",
        path: "athlete",
        currentPage: "recommendation",
        intentKeys: [],
        updatedAt: "2026-09-06T12:00:00.000Z",
      },
    });
    await act(async () => {
      mockNetInfoListeners.forEach((listener) => listener(true));
    });

    await waitFor(() => expect(context.state?.status).toBe("completed"));
    expect(mockGetOnboarding).toHaveBeenCalledTimes(2);
  });

  it("does not seed a fresh journey when the server read fails without a cache", async () => {
    const failure = new Error("onboarding unavailable");
    mockGetOnboarding.mockResolvedValueOnce({ ok: false, error: failure });

    render(
      <OnboardingProvider>
        <Probe />
      </OnboardingProvider>,
    );

    await waitFor(() => expect(context.isLoading).toBe(false));
    expect(context.state).toBeNull();
    expect(context.loadError).toBe(failure);
    expect(mockCache.has("user-a")).toBe(false);
  });

  it("retries a failed initial read and clears the blocking error", async () => {
    const failure = new Error("onboarding unavailable");
    let resolveRetry!: (value: { ok: true; value: null }) => void;
    mockGetOnboarding
      .mockResolvedValueOnce({ ok: false, error: failure })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveRetry = resolve;
          }),
      );

    render(
      <OnboardingProvider>
        <Probe />
      </OnboardingProvider>,
    );

    await waitFor(() => expect(context.loadError).toBe(failure));
    act(() => context.retryLoad());

    await waitFor(() => expect(context.isLoading).toBe(true));
    expect(context.state).toBeNull();
    expect(context.loadError).toBeNull();

    act(() => resolveRetry({ ok: true, value: null }));
    await waitFor(() => expect(context.isLoading).toBe(false));
    expect(context.loadError).toBeNull();
    expect(context.state).toMatchObject({
      userId: "user-a",
      currentPage: "welcome",
      status: "in_progress",
    });
    expect(mockGetOnboarding).toHaveBeenCalledTimes(2);
  });

  it("persists page completion locally and remotely before advancing", async () => {
    render(
      <OnboardingProvider>
        <Probe />
      </OnboardingProvider>,
    );
    await waitFor(() => expect(context.isLoading).toBe(false));

    await act(async () => {
      await context.completePage("welcome");
    });

    expect(context.state?.currentPage).toBe("profile");
    expect(context.state?.completedPages).toContain("welcome");
    expect(mockUpdateOnboarding).toHaveBeenCalledWith(
      expect.objectContaining({ currentPage: "profile" }),
    );
    expect(mockTrackAnalyticsEvent).toHaveBeenCalledWith({
      name: "onboarding_page_completed",
      properties: { page: "welcome" },
    });
  });

  it("serializes rapid selection and Continue writes without regressing state", async () => {
    let resolveFirst!: (value: {
      ok: true;
      value: Record<string, unknown>;
    }) => void;
    const inputs: Record<string, unknown>[] = [];
    mockUpdateOnboarding.mockImplementation((input) => {
      inputs.push(input);
      if (inputs.length === 1) {
        return new Promise((resolve) => {
          resolveFirst = resolve;
        });
      }
      return Promise.resolve({
        ok: true,
        value: {
          userId: "user-a",
          ...input,
          updatedAt: "2026-09-01T12:00:02.000Z",
        },
      });
    });
    render(
      <OnboardingProvider>
        <Probe />
      </OnboardingProvider>,
    );
    await waitFor(() => expect(context.isLoading).toBe(false));

    let selection!: Promise<void>;
    let continuation!: Promise<unknown>;
    act(() => {
      selection = context.setIntentChoice(
        "nutrition",
        "nutrition_photo_estimate",
      );
      continuation = context.completePage("nutrition");
    });

    expect(context.state).toMatchObject({
      currentPage: "train",
      intentKeys: expect.arrayContaining(["nutrition_photo_estimate"]),
    });
    await waitFor(() => expect(mockUpdateOnboarding).toHaveBeenCalledTimes(1));

    resolveFirst({
      ok: true,
      value: {
        userId: "user-a",
        ...inputs[0],
        updatedAt: "2026-09-01T12:00:01.000Z",
      },
    });
    await waitFor(() => expect(mockUpdateOnboarding).toHaveBeenCalledTimes(2));
    await act(async () => {
      await Promise.all([selection, continuation]);
    });

    expect(inputs[1]).toMatchObject({
      currentPage: "train",
      intentKeys: expect.arrayContaining(["nutrition_photo_estimate"]),
    });
    expect(context.state).toMatchObject({
      currentPage: "train",
      intentKeys: expect.arrayContaining(["nutrition_photo_estimate"]),
    });
  });

  it("makes Welcome dismissal terminal", async () => {
    render(
      <OnboardingProvider>
        <Probe />
      </OnboardingProvider>,
    );
    await waitFor(() => expect(context.isLoading).toBe(false));

    await act(async () => {
      await context.dismissJourney();
    });
    expect(context.state?.status).toBe("dismissed");
    expect(context.state?.dismissedAt).not.toBeNull();
  });

  it("records and tracks recommendation Skip before terminal completion", async () => {
    render(
      <OnboardingProvider>
        <Probe />
      </OnboardingProvider>,
    );
    await waitFor(() => expect(context.isLoading).toBe(false));

    await act(async () => {
      await context.skipPage("recommendation");
      await context.completeJourney();
    });

    expect(context.state?.skippedPages).toContain("recommendation");
    expect(context.state?.completedPages).not.toContain("recommendation");
    expect(context.state?.status).toBe("completed");
    expect(mockTrackAnalyticsEvent).toHaveBeenCalledWith({
      name: "onboarding_page_skipped",
      properties: { page: "recommendation" },
    });
  });

  it("sends camelCase, non-sensitive analytics properties", async () => {
    render(
      <OnboardingProvider>
        <Probe />
      </OnboardingProvider>,
    );
    await waitFor(() => expect(context.isLoading).toBe(false));

    await act(async () => {
      await context.setIntentChoice("nutrition", "nutrition_photo_estimate");
    });
    expect(mockTrackAnalyticsEvent).toHaveBeenCalledWith({
      name: "onboarding_intent_changed",
      properties: { intentKey: "nutrition_photo_estimate" },
    });
  });

  it("withholds the previous account state while a new account loads", async () => {
    let resolveSecond!: (value: { ok: true; value: null }) => void;
    mockGetOnboarding
      .mockResolvedValueOnce({ ok: true, value: null })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecond = resolve;
          }),
      );
    const view = render(
      <OnboardingProvider>
        <Probe />
      </OnboardingProvider>,
    );
    await waitFor(() => expect(context.state?.userId).toBe("user-a"));

    mockUserId = "user-b";
    view.rerender(
      <OnboardingProvider>
        <Probe />
      </OnboardingProvider>,
    );
    expect(context.state).toBeNull();
    expect(context.isLoading).toBe(true);

    resolveSecond({ ok: true, value: null });
    await waitFor(() => expect(context.state?.userId).toBe("user-b"));
  });

  it("ignores a previous account's update response after identity changes", async () => {
    let resolveUpdate!: (value: {
      ok: true;
      value: Record<string, unknown>;
    }) => void;
    mockUpdateOnboarding.mockImplementationOnce(
      (input) =>
        new Promise((resolve) => {
          resolveUpdate = (value) => resolve(value);
        }),
    );
    const view = render(
      <OnboardingProvider>
        <Probe />
      </OnboardingProvider>,
    );
    await waitFor(() => expect(context.state?.userId).toBe("user-a"));
    let completion!: Promise<unknown>;
    act(() => {
      completion = context.completePage("welcome");
    });
    await waitFor(() => expect(mockUpdateOnboarding).toHaveBeenCalledTimes(1));

    mockUserId = "user-b";
    mockGetOnboarding.mockResolvedValueOnce({ ok: true, value: null });
    view.rerender(
      <OnboardingProvider>
        <Probe />
      </OnboardingProvider>,
    );
    resolveUpdate({
      ok: true,
      value: {
        ...(mockCache.get("user-a") as Record<string, unknown>),
        userId: "user-a",
      },
    });
    await act(async () => {
      await completion;
    });
    await waitFor(() => expect(context.state?.userId).toBe("user-b"));
  });

  describe("the language and health steps (PER-242)", () => {
    const saved = (over: Record<string, unknown>) => ({
      userId: "user-a",
      version: 1,
      currentPage: "welcome",
      completedPages: ["welcome"],
      skippedPages: [],
      status: "in_progress",
      path: "athlete",
      coachClientBand: null,
      coachTrainsSelf: null,
      intentKeys: [],
      completedAt: null,
      dismissedAt: null,
      updatedAt: "2026-09-01T12:00:00.000Z",
      ...over,
    });
    let screenRerender: () => void;
    async function open(server: Record<string, unknown> | null = null) {
      mockGetOnboarding.mockResolvedValue({ ok: true, value: server });
      const app = () => (
        <OnboardingProvider>
          <Probe />
        </OnboardingProvider>
      );
      const view = render(app());
      screenRerender = () => view.rerender(app());
      await waitFor(() => expect(context.isLoading).toBe(false));
      await act(async () => {});
    }
    const run = async (step: () => Promise<unknown>) => {
      let result: unknown;
      await act(async () => {
        result = await step();
      });
      return result;
    };

    it("starts on language where there is one to choose, and can go back to it", async () => {
      mockExtra.appVariant = "staging";
      await open();
      expect(context.state?.currentPage).toBe("language");
      expect(await run(() => context.goBack())).toBe("language");
      expect(await run(() => context.completePage("language"))).toBe("welcome");
      expect(await run(() => context.goBack())).toBe("language");
    });

    it("leaves it out where there is nothing to choose", async () => {
      await open();
      expect(context.state?.currentPage).toBe("welcome");
      expect(await run(() => context.goBack())).toBe("welcome");
    });

    it("opens a journey saved on a page this app can't show on welcome", async () => {
      // Saved by a build with both languages, opened by one with English only.
      await open(saved({ currentPage: "language", completedPages: [] }));
      expect(context.state?.currentPage).toBe("welcome");
    });

    it("opens a cached page it doesn't know on welcome", async () => {
      mockGetOnboarding.mockReturnValue(new Promise(() => {}));
      mockCache.set("user-a", saved({ currentPage: "from-a-later-app" }));
      render(
        <OnboardingProvider>
          <Probe />
        </OnboardingProvider>,
      );
      await waitFor(() => expect(context.state?.currentPage).toBe("welcome"));
      await act(async () => {});
    });

    it.each(["athlete", "coach"])(
      "asks an %s for health data after the profile, and counts the step",
      async (path) => {
        mockHealth.isAvailable.mockResolvedValue(true);
        await open(saved({ currentPage: "profile", path }));
        expect(context.hasHealthStep).toBe(true);
        expect(await run(() => context.completePage("profile"))).toBe("health");
        expect(await run(() => context.skipPage("health"))).toBe("role");
        expect(mockUpdateOnboarding).toHaveBeenLastCalledWith(
          expect.objectContaining({
            currentPage: "role",
            skippedPages: ["health"],
          }),
        );
        expect(await run(() => context.goBack())).toBe("health");
      },
    );

    it("passes over health once it is connected, back as well as on", async () => {
      mockHealth.isAvailable.mockResolvedValue(true);
      await open(saved({ currentPage: "health" }));
      await run(() => context.completePage("health"));
      mockHealth.getPermissionStatus.mockResolvedValue({ steps: "granted" });
      expect(await run(() => context.goBack())).toBe("profile");
      expect(await run(() => context.completePage("profile"))).toBe("role");
      // The numbers don't change part-way.
      expect(context.hasHealthStep).toBe(true);
    });

    it("doesn't ask again after Connect on Android, which hides a refusal", async () => {
      mockHealth.isAvailable.mockResolvedValue(true);
      await open(saved({ currentPage: "health" }));
      await run(() => context.completePage("health"));
      // Still "not_determined", as Health Connect reports a refusal.
      expect(await run(() => context.goBack())).toBe("profile");
      expect(await run(() => context.completePage("profile"))).toBe("role");
    });

    it("moves on uncounted when the phone has nothing to ask", async () => {
      await open(saved({ currentPage: "health" }));
      await run(() => context.passHealth());
      expect(context.state).toMatchObject({
        currentPage: "role",
        skippedPages: [],
      });
      expect(context.hasHealthStep).toBe(false);
      expect(mockTrackAnalyticsEvent).not.toHaveBeenCalled();
      // Late, from further along, it does nothing.
      await run(() => context.completePage("role"));
      await run(() => context.passHealth());
      expect(context.state?.currentPage).toBe("habits");
    });

    it("ignores a save left over from the account before", async () => {
      await open(saved({ currentPage: "health" }));
      const before = context;
      const cached = mockCache.get("user-a");
      mockUserId = "user-b";
      mockGetOnboarding.mockResolvedValue({
        ok: true,
        value: saved({ userId: "user-b" }),
      });
      screenRerender();
      await waitFor(() => expect(context.state?.userId).toBe("user-b"));
      expect(await run(() => before.completePage("health"))).toBe("health");
      expect(await run(() => before.skipPage("health"))).toBe("health");
      expect(context.state).toMatchObject({
        userId: "user-b",
        currentPage: "welcome",
      });
      expect(mockCache.get("user-a")).toEqual(cached);
      expect(mockUpdateOnboarding).not.toHaveBeenCalled();
    });

    it("leaves health out on a phone without it", async () => {
      await open(saved({ currentPage: "profile" }));
      expect(context.hasHealthStep).toBe(false);
      expect(await run(() => context.completePage("profile"))).toBe("role");
      expect(await run(() => context.goBack())).toBe("profile");
    });

    it("doesn't move the next account when the phone answers late", async () => {
      await open(saved({ currentPage: "profile" }));
      let answer!: (available: boolean) => void;
      mockHealth.isAvailable.mockReturnValue(
        new Promise((resolve) => (answer = resolve)),
      );
      const leaving = context.completePage("profile");
      mockUserId = "user-b";
      mockGetOnboarding.mockResolvedValue({
        ok: true,
        value: saved({ userId: "user-b" }),
      });
      mockCache.delete("user-b");
      screenRerender();
      await act(async () => {
        answer(true);
        await leaving;
      });
      expect(mockUpdateOnboarding).not.toHaveBeenCalled();
      expect(context.state).toMatchObject({
        userId: "user-b",
        currentPage: "welcome",
      });
    });

    it.each(["completed", "dismissed"])(
      "never reopens a %s journey for the new steps",
      async (status) => {
        mockExtra.appVariant = "staging";
        mockHealth.isAvailable.mockResolvedValue(true);
        await open(saved({ status, currentPage: "recommendation" }));
        expect(context.state).toMatchObject({
          status,
          currentPage: "recommendation",
        });
        expect(mockHealth.isAvailable).not.toHaveBeenCalled();
        await run(() => context.completePage("profile"));
        expect(context.state?.status).toBe(status);
        expect(mockUpdateOnboarding).not.toHaveBeenCalled();
      },
    );
  });
});
