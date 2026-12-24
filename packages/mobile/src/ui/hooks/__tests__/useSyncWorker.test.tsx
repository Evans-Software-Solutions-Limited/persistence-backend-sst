import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { AppState } from "react-native";
import * as syncCommandModule from "@/application/commands/sync.command";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import { liveFormResponseIds } from "@/application/commands/athleteForms.command";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import {
  SYNC_RECONNECT_DEBOUNCE_MS,
  useSyncWorker,
} from "@/ui/hooks/useSyncWorker";

const mockFetch = jest.fn();
(globalThis as Record<string, unknown>).fetch = mockFetch;

jest.mock("@/adapters/api", () => ({
  ...jest.requireActual("@/adapters/api"),
  getApiBaseUrl: () => "https://api.test",
}));

function makeAdapters(
  storage: InMemoryStorageAdapter,
  auth: InMemoryAuthAdapter,
  session: AuthSession | null,
  netInfo: InMemoryNetInfoAdapter = new InMemoryNetInfoAdapter(),
): Adapters {
  const wrappedAuth = {
    ...auth,
    // Fire the auth-state callback synchronously at registration —
    // see SwapExercisePopover.test.tsx for the full rationale (CI
    // flake from deferred-via-setTimeout setState racing with test-
    // library polling).
    onAuthStateChange: (cb: (s: AuthSession | null) => void) => {
      cb(session);
      return () => {};
    },
    getSession: jest.fn(async () => ok(session)),
    getAccessToken: jest.fn(async () => "test-token"),
  } as unknown as Adapters["auth"];
  return {
    api: new InMemoryApiAdapter(),
    auth: wrappedAuth,
    storage,
    health: {} as Adapters["health"],
    notifications: {} as Adapters["notifications"],
    netInfo,
  };
}

function wrap(adapters: Adapters) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <AdapterProvider adapters={adapters}>{children}</AdapterProvider>;
  };
}

const session: AuthSession = {
  accessToken: "t",
  refreshToken: "r",
  userId: "user-1",
  email: "u@example.com",
  expiresAt: Date.now() + 60_000,
};

describe("useSyncWorker", () => {
  beforeEach(() => {
    mockFetch.mockReset();
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("does NOT flush when there is no session", () => {
    const storage = new InMemoryStorageAdapter();
    void storage.initialize();
    storage.enqueueMutation({
      entityType: "workout",
      entityId: "w1",
      operation: "create",
      payload: { name: "Push Day" },
      endpoint: "/workouts",
      method: "POST",
    });
    const auth = new InMemoryAuthAdapter();
    const adapters = makeAdapters(storage, auth, null);

    renderHook(() => useSyncWorker(), { wrapper: wrap(adapters) });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("flushes the queue once on mount when authenticated", async () => {
    const storage = new InMemoryStorageAdapter();
    void storage.initialize();
    storage.enqueueMutation({
      entityType: "workout",
      entityId: "w1",
      operation: "create",
      payload: { name: "Push Day" },
      endpoint: "/workouts",
      method: "POST",
    });
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({}) });

    const auth = new InMemoryAuthAdapter();
    const adapters = makeAdapters(storage, auth, session);

    renderHook(() => useSyncWorker(), { wrapper: wrap(adapters) });

    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));
    expect(mockFetch).toHaveBeenCalledWith(
      "https://api.test/workouts",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("re-flushes when AppState transitions to active", async () => {
    const storage = new InMemoryStorageAdapter();
    void storage.initialize();
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({}) });
    const auth = new InMemoryAuthAdapter();
    const adapters = makeAdapters(storage, auth, session);

    // Capture the AppState listener so we can trigger it.
    let activeListener: ((s: string) => void) | null = null;
    const addEventSpy = jest
      .spyOn(AppState, "addEventListener")
      .mockImplementation((event, cb) => {
        if (event === "change") {
          activeListener = cb as (s: string) => void;
        }
        return { remove: jest.fn() } as unknown as ReturnType<
          typeof AppState.addEventListener
        >;
      });

    renderHook(() => useSyncWorker(), { wrapper: wrap(adapters) });

    // Mount-flush completes (queue empty here, so 0 fetches).
    await waitFor(() => expect(addEventSpy).toHaveBeenCalled());
    expect(mockFetch).toHaveBeenCalledTimes(0);

    // Enqueue then simulate foreground.
    storage.enqueueMutation({
      entityType: "workout",
      entityId: "w2",
      operation: "create",
      payload: { name: "Pull Day" },
      endpoint: "/workouts",
      method: "POST",
    });
    activeListener!("active");

    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));
  });

  it("does not double-flush when triggered concurrently", async () => {
    const storage = new InMemoryStorageAdapter();
    void storage.initialize();
    storage.enqueueMutation({
      entityType: "workout",
      entityId: "w1",
      operation: "create",
      payload: { name: "Push Day" },
      endpoint: "/workouts",
      method: "POST",
    });
    // Hold the first fetch open so the second mount fires while it's
    // still in flight.
    let resolveFirst: (() => void) | null = null;
    mockFetch.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFirst = () => resolve({ ok: true, json: async () => ({}) });
        }),
    );
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({}) });

    const auth = new InMemoryAuthAdapter();
    const adapters = makeAdapters(storage, auth, session);

    let activeListener: ((s: string) => void) | null = null;
    jest.spyOn(AppState, "addEventListener").mockImplementation((event, cb) => {
      if (event === "change") activeListener = cb as (s: string) => void;
      return { remove: jest.fn() } as unknown as ReturnType<
        typeof AppState.addEventListener
      >;
    });

    renderHook(() => useSyncWorker(), { wrapper: wrap(adapters) });

    // Trigger a foreground transition before the mount-flush settles.
    await waitFor(() => expect(activeListener).not.toBeNull());
    activeListener!("active");

    // Resolve the first flush so reentrancy clears.
    resolveFirst!();
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));
  });

  // ── M13 sync-hardening — flush coalescing (do/while reflush loop) ─────────
  it("coalesces a concurrent flush request into ONE additional processSyncQueue pass", async () => {
    const storage = new InMemoryStorageAdapter();
    void storage.initialize();
    storage.enqueueMutation({
      entityType: "workout",
      entityId: "w1",
      operation: "create",
      payload: { name: "Push Day" },
      endpoint: "/workouts",
      method: "POST",
    });

    // Hold the mount-flush's fetch open so a concurrent trigger arrives
    // while pass #1 is still draining.
    let resolveFirst: (() => void) | null = null;
    mockFetch.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFirst = () => resolve({ ok: true, json: async () => ({}) });
        }),
    );
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({}) });

    const auth = new InMemoryAuthAdapter();
    const adapters = makeAdapters(storage, auth, session);
    const processSpy = jest.spyOn(syncCommandModule, "processSyncQueue");

    let activeListener: ((s: string) => void) | null = null;
    jest.spyOn(AppState, "addEventListener").mockImplementation((event, cb) => {
      if (event === "change") activeListener = cb as (s: string) => void;
      return { remove: jest.fn() } as unknown as ReturnType<
        typeof AppState.addEventListener
      >;
    });

    renderHook(() => useSyncWorker(), { wrapper: wrap(adapters) });

    // Mount-flush starts pass #1 (its fetch is held open).
    await waitFor(() => expect(processSpy).toHaveBeenCalledTimes(1));

    // A second flush request arrives WHILE pass #1 is still in flight —
    // pre-M13 this was a plain no-op; now it must be recorded and re-run
    // once pass #1 finishes (so a just-resurrected entry isn't stranded
    // until the next foreground/reconnect trigger).
    activeListener!("active");

    // Let pass #1 complete.
    resolveFirst!();

    // Pass #2 runs automatically — the queue is empty by the time it
    // runs (the one entry already completed in pass #1), so it fires no
    // additional fetch; the assertion is on the processSyncQueue call
    // count, not on fetch.
    await waitFor(() => expect(processSpy).toHaveBeenCalledTimes(2));
    // Only one HTTP request was ever needed for the one queued entry.
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("with no concurrent trigger, flush runs processSyncQueue exactly once (no infinite reflush loop)", async () => {
    const storage = new InMemoryStorageAdapter();
    void storage.initialize();
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({}) });
    const auth = new InMemoryAuthAdapter();
    const adapters = makeAdapters(storage, auth, session);
    const processSpy = jest.spyOn(syncCommandModule, "processSyncQueue");

    renderHook(() => useSyncWorker(), { wrapper: wrap(adapters) });

    await waitFor(() => expect(processSpy).toHaveBeenCalledTimes(1));
    // Give the do/while loop room to spin again if it incorrectly looped
    // — `reflushRef` was never set, so it must not.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(processSpy).toHaveBeenCalledTimes(1);
  });

  it("does not spin while a newer template preference waits behind a backed-off one", async () => {
    const storage = new InMemoryStorageAdapter();
    void storage.initialize();
    for (const showTemplateWorkouts of [false, true]) {
      storage.enqueueMutation({
        entityType: "profile",
        entityId: session.userId,
        operation: "update",
        payload: { showTemplateWorkouts },
        endpoint: "/profile",
        method: "PATCH",
      });
    }
    const [older] = storage.getPendingMutations();
    expect(storage.markMutationInFlight(older.id)).toBe(true);
    storage.markMutationFailed(older.id, "temporary failure");

    const auth = new InMemoryAuthAdapter();
    const adapters = makeAdapters(storage, auth, session);
    const processSpy = jest.spyOn(syncCommandModule, "processSyncQueue");

    renderHook(() => useSyncWorker(), { wrapper: wrap(adapters) });

    await waitFor(() => expect(processSpy).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(processSpy).toHaveBeenCalledTimes(1);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  // ── M13 sync-hardening — reconnect-triggered resurrect + flush ────────────
  describe("NetInfo reconnect (M13 sync-hardening)", () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });
    afterEach(() => {
      jest.useRealTimers();
    });

    /** Let the mount-flush + the isConnected() probe settle before toggling. */
    async function settleMount() {
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
    }

    it("does NOT flush on a non-active AppState transition (e.g. background)", async () => {
      const storage = new InMemoryStorageAdapter();
      void storage.initialize();
      mockFetch.mockResolvedValue({ ok: true, json: async () => ({}) });
      const auth = new InMemoryAuthAdapter();
      const netInfo = new InMemoryNetInfoAdapter(true);
      const adapters = makeAdapters(storage, auth, session, netInfo);

      let listener: ((s: string) => void) | null = null;
      jest
        .spyOn(AppState, "addEventListener")
        .mockImplementation((event, cb) => {
          if (event === "change") listener = cb as (s: string) => void;
          return { remove: jest.fn() } as unknown as ReturnType<
            typeof AppState.addEventListener
          >;
        });

      renderHook(() => useSyncWorker(), { wrapper: wrap(adapters) });
      await settleMount();
      mockFetch.mockClear();

      storage.enqueueMutation({
        entityType: "workout",
        entityId: "w1",
        operation: "create",
        payload: { name: "Push Day" },
        endpoint: "/workouts",
        method: "POST",
      });

      act(() => listener!("background"));
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it("swallows an isConnected() probe rejection without breaking subsequent reconnect handling", async () => {
      const storage = new InMemoryStorageAdapter();
      void storage.initialize();
      mockFetch.mockResolvedValue({ ok: true, json: async () => ({}) });
      const auth = new InMemoryAuthAdapter();
      const netInfo = new InMemoryNetInfoAdapter(true);
      jest
        .spyOn(netInfo, "isConnected")
        .mockRejectedValue(new Error("probe failed"));
      const adapters = makeAdapters(storage, auth, session, netInfo);

      renderHook(() => useSyncWorker(), { wrapper: wrap(adapters) });
      await settleMount();
      mockFetch.mockClear();

      storage.enqueueMutation({
        entityType: "workout",
        entityId: "w1",
        operation: "create",
        payload: { name: "Push Day" },
        endpoint: "/workouts",
        method: "POST",
      });

      // The subscribe stream still drives reconnect handling correctly
      // even though the probe rejected — its first callback seeds the
      // ref (prev was still null, since the rejected probe never set it).
      act(() => netInfo.setConnected(false));
      act(() => netInfo.setConnected(true));
      act(() => {
        jest.advanceTimersByTime(SYNC_RECONNECT_DEBOUNCE_MS);
      });
      await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));
    });

    it("a late-resolving probe does NOT clobber a fresher value the subscribe stream already produced", async () => {
      const storage = new InMemoryStorageAdapter();
      void storage.initialize();
      mockFetch.mockResolvedValue({ ok: true, json: async () => ({}) });
      const auth = new InMemoryAuthAdapter();
      const netInfo = new InMemoryNetInfoAdapter(true);
      let resolveProbe: ((connected: boolean) => void) | null = null;
      jest.spyOn(netInfo, "isConnected").mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveProbe = resolve;
          }),
      );
      const adapters = makeAdapters(storage, auth, session, netInfo);

      renderHook(() => useSyncWorker(), { wrapper: wrap(adapters) });
      // Mount-flush settles, but the probe is still pending.
      await act(async () => {
        await Promise.resolve();
      });

      // The subscribe stream fires FIRST (seeds prev=false), before the
      // probe resolves.
      act(() => netInfo.setConnected(false));

      // NOW the stale probe resolves with a DIFFERENT value (true). The
      // `subscribeFired` guard must stop it from overwriting the ref.
      await act(async () => {
        resolveProbe!(true);
        await Promise.resolve();
      });

      mockFetch.mockClear();
      storage.enqueueMutation({
        entityType: "workout",
        entityId: "w1",
        operation: "create",
        payload: { name: "Push Day" },
        endpoint: "/workouts",
        method: "POST",
      });

      // If the stale probe HAD clobbered the ref to `true`, this
      // setConnected(true) would look like a no-op repeat (true → true)
      // and never fire. Because the guard held, the ref is still `false`
      // from the subscribe stream, so this is a genuine false→true
      // transition.
      act(() => netInfo.setConnected(true));
      act(() => {
        jest.advanceTimersByTime(SYNC_RECONNECT_DEBOUNCE_MS);
      });
      await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));
    });

    it("triggers a flush on a false→true reconnect transition, without an AppState event", async () => {
      const storage = new InMemoryStorageAdapter();
      void storage.initialize();
      mockFetch.mockResolvedValue({ ok: true, json: async () => ({}) });
      const auth = new InMemoryAuthAdapter();
      const netInfo = new InMemoryNetInfoAdapter(true);
      const adapters = makeAdapters(storage, auth, session, netInfo);

      renderHook(() => useSyncWorker(), { wrapper: wrap(adapters) });
      await settleMount();
      mockFetch.mockClear();

      // Enqueue AFTER mount so only the reconnect flush (not the mount
      // flush) can be responsible for sending it.
      storage.enqueueMutation({
        entityType: "workout",
        entityId: "w1",
        operation: "create",
        payload: { name: "Push Day" },
        endpoint: "/workouts",
        method: "POST",
      });

      act(() => netInfo.setConnected(false));
      act(() => netInfo.setConnected(true));
      act(() => {
        jest.advanceTimersByTime(SYNC_RECONNECT_DEBOUNCE_MS);
      });

      await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));
      expect(mockFetch).toHaveBeenCalledWith(
        "https://api.test/workouts",
        expect.objectContaining({ method: "POST" }),
      );
    });

    it("does NOT flush on a true→false (going offline) transition", async () => {
      const storage = new InMemoryStorageAdapter();
      void storage.initialize();
      mockFetch.mockResolvedValue({ ok: true, json: async () => ({}) });
      const auth = new InMemoryAuthAdapter();
      const netInfo = new InMemoryNetInfoAdapter(true);
      const adapters = makeAdapters(storage, auth, session, netInfo);

      renderHook(() => useSyncWorker(), { wrapper: wrap(adapters) });
      await settleMount();
      mockFetch.mockClear();

      storage.enqueueMutation({
        entityType: "workout",
        entityId: "w1",
        operation: "create",
        payload: { name: "Push Day" },
        endpoint: "/workouts",
        method: "POST",
      });

      act(() => netInfo.setConnected(false));
      act(() => {
        jest.advanceTimersByTime(SYNC_RECONNECT_DEBOUNCE_MS);
      });

      expect(mockFetch).not.toHaveBeenCalled();
    });

    it("resets exhausted entries ONCE on reconnect, then drains them", async () => {
      const storage = new InMemoryStorageAdapter();
      void storage.initialize();
      storage.enqueueMutation({
        entityType: "session",
        entityId: "s1",
        operation: "create",
        payload: { name: "Push Day" },
        endpoint: "/sessions/record",
        method: "POST",
      });
      const entryId = storage.getPendingMutations()[0].id;
      // Simulate 3 prior offline-caused failures — exhausts the retry
      // budget, which strands the entry (invisible to getPendingMutations
      // forever, pre-M13).
      storage.markMutationFailed(entryId, "e1");
      storage.markMutationFailed(entryId, "e2");
      storage.markMutationFailed(entryId, "e3");
      expect(storage.getFailedExhaustedEntries()).toHaveLength(1);
      expect(storage.getPendingMutations()).toHaveLength(0);

      mockFetch.mockResolvedValue({ ok: true, json: async () => ({}) });
      const auth = new InMemoryAuthAdapter();
      const netInfo = new InMemoryNetInfoAdapter(true);
      const adapters = makeAdapters(storage, auth, session, netInfo);

      renderHook(() => useSyncWorker(), { wrapper: wrap(adapters) });
      await settleMount();
      mockFetch.mockClear();

      act(() => netInfo.setConnected(false));
      act(() => netInfo.setConnected(true));
      act(() => {
        jest.advanceTimersByTime(SYNC_RECONNECT_DEBOUNCE_MS);
      });

      await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));
      expect(mockFetch).toHaveBeenCalledWith(
        "https://api.test/sessions/record",
        expect.objectContaining({ method: "POST" }),
      );
      // Reset + successful drain — no longer exhausted, no longer pending.
      expect(storage.getFailedExhaustedEntries()).toHaveLength(0);
      expect(storage.getPendingMutations()).toHaveLength(0);
    });

    it("resurrects an exhausted ON-BEHALF session-record entry (coach Start-live) on reconnect", async () => {
      const storage = new InMemoryStorageAdapter();
      void storage.initialize();
      storage.enqueueMutation({
        entityType: "session",
        entityId: "s1",
        operation: "create",
        payload: { name: "Push Day" },
        endpoint: "/trainers/me/clients/client-9/sessions/record",
        method: "POST",
      });
      const entryId = storage.getPendingMutations()[0].id;
      storage.markMutationFailed(entryId, "e1");
      storage.markMutationFailed(entryId, "e2");
      storage.markMutationFailed(entryId, "e3");
      expect(storage.getFailedExhaustedEntries()).toHaveLength(1);

      mockFetch.mockResolvedValue({ ok: true, json: async () => ({}) });
      const auth = new InMemoryAuthAdapter();
      const netInfo = new InMemoryNetInfoAdapter(true);
      const adapters = makeAdapters(storage, auth, session, netInfo);

      renderHook(() => useSyncWorker(), { wrapper: wrap(adapters) });
      await settleMount();
      mockFetch.mockClear();

      act(() => netInfo.setConnected(false));
      act(() => netInfo.setConnected(true));
      act(() => {
        jest.advanceTimersByTime(SYNC_RECONNECT_DEBOUNCE_MS);
      });

      await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));
      expect(mockFetch).toHaveBeenCalledWith(
        "https://api.test/trainers/me/clients/client-9/sessions/record",
        expect.objectContaining({ method: "POST" }),
      );
      expect(storage.getFailedExhaustedEntries()).toHaveLength(0);
    });

    it("resurrects only the entries the SERVER can dedup, not every exhausted one", async () => {
      // The rule is "a replay must be recognisable as the same logical request",
      // and the set that satisfies it GREW: `/sessions/record` has had
      // `client_session_id` since M13, and workout + exercise creates now carry
      // `client_request_id` with the same (created_by, key) unique-index
      // treatment. A nutrition create still has no server-side key column, so
      // auto-re-POSTing it could duplicate a row that actually committed — it
      // stays for an explicit, user-acknowledged Retry on /sync-failed.
      const storage = new InMemoryStorageAdapter();
      void storage.initialize();

      const exhaust = (id: number) => {
        storage.markMutationFailed(id, "e1");
        storage.markMutationFailed(id, "e2");
        storage.markMutationFailed(id, "e3");
      };
      const enqueueAndExhaust = (
        entityType: string,
        endpoint: string,
      ): number => {
        storage.enqueueMutation({
          entityType,
          entityId: `${entityType}-1`,
          operation: "create",
          payload: { name: "Push Day" },
          endpoint,
          method: "POST",
        });
        const id = storage.getPendingMutations().slice(-1)[0].id;
        exhaust(id);
        return id;
      };

      const sessionEntryId = enqueueAndExhaust("session", "/sessions/record");
      const workoutEntryId = enqueueAndExhaust("workout", "/workouts");
      const nutritionEntryId = enqueueAndExhaust(
        "nutrition_entry",
        "/nutrition/entries",
      );

      expect(storage.getFailedExhaustedEntries()).toHaveLength(3);

      const resetSpy = jest.spyOn(storage, "resetFailedEntries");
      mockFetch.mockResolvedValue({ ok: true, json: async () => ({}) });
      const auth = new InMemoryAuthAdapter();
      const netInfo = new InMemoryNetInfoAdapter(true);
      const adapters = makeAdapters(storage, auth, session, netInfo);

      renderHook(() => useSyncWorker(), { wrapper: wrap(adapters) });
      await settleMount();
      mockFetch.mockClear();

      act(() => netInfo.setConnected(false));
      act(() => netInfo.setConnected(true));
      act(() => {
        jest.advanceTimersByTime(SYNC_RECONNECT_DEBOUNCE_MS);
      });

      await waitFor(() =>
        expect(resetSpy).toHaveBeenCalledWith([sessionEntryId, workoutEntryId]),
      );
      // Both replay-safe entries went out; the nutrition one did not.
      const sentUrls = mockFetch.mock.calls.map((c) => c[0]);
      expect(sentUrls).toContain("https://api.test/sessions/record");
      expect(sentUrls).toContain("https://api.test/workouts");
      expect(sentUrls).not.toContain("https://api.test/nutrition/entries");
      const stillExhausted = storage.getFailedExhaustedEntries();
      expect(stillExhausted).toHaveLength(1);
      expect(stillExhausted[0].id).toBe(nutritionEntryId);
    });

    it("never resurrects a PERMANENTLY_FAILED create, however replay-safe its endpoint", async () => {
      // `getFailedExhaustedEntries` returns permanently_failed entries alongside
      // budget-exhausted ones, so widening the replay-safe filter by endpoint alone
      // swept them up. That state exists precisely to mean "a re-send of the
      // identical request can never turn into a 2xx" — a 400 for
      // targetRepsMin > targetRepsMax, or an exercise naming a catalogue member that
      // will never exist. Resurrecting it re-POSTs the identical body on every
      // reconnect for the life of the install, and the row leaves
      // getFailedExhaustedEntries between the reset and the re-failure, so the
      // /sync-failed banner flickers each time.
      const storage = new InMemoryStorageAdapter();
      void storage.initialize();
      storage.enqueueMutation({
        entityType: "workout",
        entityId: "w-rejected",
        operation: "create",
        payload: { name: "Rejected" },
        endpoint: "/workouts",
        method: "POST",
      });
      const id = storage.getPendingMutations().slice(-1)[0].id;
      storage.markMutationPermanentlyFailed(id, "HTTP 400: bad reps range");

      const resetSpy = jest.spyOn(storage, "resetFailedEntries");
      mockFetch.mockResolvedValue({ ok: true, json: async () => ({}) });
      const auth = new InMemoryAuthAdapter();
      const netInfo = new InMemoryNetInfoAdapter(true);
      const adapters = makeAdapters(storage, auth, session, netInfo);

      renderHook(() => useSyncWorker(), { wrapper: wrap(adapters) });
      await settleMount();
      mockFetch.mockClear();
      resetSpy.mockClear();

      act(() => netInfo.setConnected(false));
      act(() => netInfo.setConnected(true));
      act(() => {
        jest.advanceTimersByTime(SYNC_RECONNECT_DEBOUNCE_MS);
      });
      // Let the resurrect+flush run to completion — the assertions below are all
      // negative, so there is no positive signal to wait on.
      await settleMount();

      // Never reset, never re-sent, still terminal and still reviewable.
      expect(resetSpy).not.toHaveBeenCalledWith([id]);
      expect(mockFetch).not.toHaveBeenCalled();
      const terminal = storage.getFailedExhaustedEntries();
      expect(terminal).toHaveLength(1);
      expect(terminal[0].status).toBe("permanently_failed");
    });

    it("PER-130: revives an athlete's form response exhausted offline, and it sends once (Inspector Brad, #571)", async () => {
      // A form sent offline climbs the 12-deferral + 3-retry ladder and dies;
      // the server dedups a replay on its Idempotency-Key (submitResponse
      // reads the stored response under the row lock, before the closed
      // check), so it's safe to revive on reconnect.
      const storage = new InMemoryStorageAdapter();
      void storage.initialize();
      storage.enqueueMutation({
        entityType: "form_response",
        entityId: "user-1:req-1",
        operation: "create",
        payload: { answers: { energy: 4 } },
        endpoint: "/users/me/form-requests/req-1/response",
        method: "POST",
      });
      const id = storage.getPendingMutations().slice(-1)[0].id;
      storage.markMutationFailed(id, "e1");
      storage.markMutationFailed(id, "e2");
      storage.markMutationFailed(id, "e3");
      expect(liveFormResponseIds(storage, "user-1").size).toBe(0);

      // The send is held open, so the revived row can be seen live.
      let release: (v: unknown) => void = () => {};
      mockFetch.mockImplementation(
        (url: string) =>
          new Promise((resolve) => {
            if (!url.includes("/form-requests/")) {
              resolve({ ok: true, json: async () => ({}) });
              return;
            }
            release = resolve;
          }),
      );
      const auth = new InMemoryAuthAdapter();
      const netInfo = new InMemoryNetInfoAdapter(true);
      const adapters = makeAdapters(storage, auth, session, netInfo);
      renderHook(() => useSyncWorker(), { wrapper: wrap(adapters) });
      await settleMount();
      mockFetch.mockClear();

      act(() => netInfo.setConnected(false));
      act(() => netInfo.setConnected(true));
      act(() => {
        jest.advanceTimersByTime(SYNC_RECONNECT_DEBOUNCE_MS);
      });

      // Revived and live again: the form shows as waiting.
      await waitFor(() =>
        expect(liveFormResponseIds(storage, "user-1").has("req-1")).toBe(true),
      );
      await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));
      expect(mockFetch.mock.calls[0][0]).toBe(
        "https://api.test/users/me/form-requests/req-1/response",
      );
      expect(
        mockFetch.mock.calls[0][1].headers["Idempotency-Key"],
      ).toBeTruthy();

      await act(async () => {
        release({
          ok: true,
          status: 201,
          json: async () => ({ data: { id: "r" } }),
          text: async () => "{}",
        });
      });
      await waitFor(() =>
        expect(storage.getUncompletedMutations()).toEqual([]),
      );
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it("PER-247: revives a dismissal that ran out of tries, and sends it", async () => {
      const storage = new InMemoryStorageAdapter();
      void storage.initialize();
      storage.enqueueMutation({
        entityType: "form_dismissal",
        entityId: "user-1:req-1",
        operation: "update",
        payload: {},
        endpoint: "/users/me/form-requests/req-1/dismiss",
        method: "POST",
      });
      const id = storage.getPendingMutations().slice(-1)[0].id;
      for (const e of ["e1", "e2", "e3"]) storage.markMutationFailed(id, e);
      mockFetch.mockResolvedValue({ ok: true, json: async () => ({}) });
      const netInfo = new InMemoryNetInfoAdapter(true);
      const adapters = makeAdapters(
        storage,
        new InMemoryAuthAdapter(),
        session,
        netInfo,
      );
      renderHook(() => useSyncWorker(), { wrapper: wrap(adapters) });
      await settleMount();
      mockFetch.mockClear();
      act(() => netInfo.setConnected(false));
      act(() => netInfo.setConnected(true));
      act(() => {
        jest.advanceTimersByTime(SYNC_RECONNECT_DEBOUNCE_MS);
      });
      await waitFor(() =>
        expect(mockFetch.mock.calls.map((c) => c[0])).toEqual([
          "https://api.test/users/me/form-requests/req-1/dismiss",
        ]),
      );
    });

    it("PER-130: never revives a form response refused for good (400) or one the athlete discarded", async () => {
      const storage = new InMemoryStorageAdapter();
      void storage.initialize();
      const add = (req: string) => {
        storage.enqueueMutation({
          entityType: "form_response",
          entityId: `user-1:${req}`,
          operation: "create",
          payload: { answers: {} },
          endpoint: `/users/me/form-requests/${req}/response`,
          method: "POST",
        });
        return storage.getPendingMutations().slice(-1)[0].id;
      };
      const refused = add("req-400");
      storage.markMutationPermanentlyFailed(refused, "HTTP 400: bad");
      const discarded = add("req-gone");
      storage.markMutationFailed(discarded, "e1");
      storage.markMutationFailed(discarded, "e2");
      storage.markMutationFailed(discarded, "e3");
      storage.discardEntries([discarded]);

      const resetSpy = jest.spyOn(storage, "resetFailedEntries");
      mockFetch.mockResolvedValue({ ok: true, json: async () => ({}) });
      const auth = new InMemoryAuthAdapter();
      const netInfo = new InMemoryNetInfoAdapter(true);
      const adapters = makeAdapters(storage, auth, session, netInfo);
      renderHook(() => useSyncWorker(), { wrapper: wrap(adapters) });
      await settleMount();
      mockFetch.mockClear();
      resetSpy.mockClear();

      act(() => netInfo.setConnected(false));
      act(() => netInfo.setConnected(true));
      act(() => {
        jest.advanceTimersByTime(SYNC_RECONNECT_DEBOUNCE_MS);
      });
      await settleMount();

      for (const call of resetSpy.mock.calls) {
        expect(call[0]).not.toContain(refused);
        expect(call[0]).not.toContain(discarded);
      }
      expect(mockFetch).not.toHaveBeenCalled();
      expect(liveFormResponseIds(storage, "user-1").size).toBe(0);
      expect(storage.getFailedExhaustedEntries().map((e) => e.status)).toEqual([
        "permanently_failed",
      ]);
    });

    it("does NOT re-arm a RESOLUTION deferral, which connectivity says nothing about", async () => {
      // Resetting every deferred entry re-created the hole MAX_TRANSPORT_DEFERRALS
      // was invented to close. An exercise naming a catalogue entry that does not
      // yet exist defers with kind 'resolution'; zeroing its counters on every
      // reconnect meant it could never reach the ceiling — no banner, no review row,
      // never sent, and lost on reinstall. Real trigger population: the
      // `machine` → "Machine" mapping needs a migration applied by hand to prod, so
      // every exercise saved with the Machine option before that lands is this case.
      const storage = new InMemoryStorageAdapter();
      void storage.initialize();
      storage.enqueueMutation({
        entityType: "exercise",
        entityId: "local-ex-unresolvable",
        operation: "create",
        payload: { name: "Machine Press" },
        endpoint: "/exercises",
        method: "POST",
      });
      const id = storage.getPendingMutations().slice(-1)[0].id;
      storage.markMutationDeferred(
        id,
        "No catalogue entry for: x",
        "resolution",
      );
      storage.markMutationDeferred(
        id,
        "No catalogue entry for: x",
        "resolution",
      );

      mockFetch.mockResolvedValue({ ok: true, json: async () => ({}) });
      const auth = new InMemoryAuthAdapter();
      const netInfo = new InMemoryNetInfoAdapter(true);
      const adapters = makeAdapters(storage, auth, session, netInfo);

      renderHook(() => useSyncWorker(), { wrapper: wrap(adapters) });
      await settleMount();

      act(() => netInfo.setConnected(false));
      act(() => netInfo.setConnected(true));
      act(() => {
        jest.advanceTimersByTime(SYNC_RECONNECT_DEBOUNCE_MS);
      });
      await settleMount();

      // Counter preserved, so it still converges on the ceiling and still becomes
      // visible to the user instead of being postponed forever.
      const [entry] = storage.getPendingMutations();
      expect(entry.deferCount).toBe(2);
      expect(entry.deferKind).toBe("resolution");
    });

    it("leaves an EXHAUSTED resolution-deferred create in /sync-failed on reconnect", async () => {
      // The `deferred` filter excludes `resolution`, but the `replaySafe` filter
      // silently undid it: `resetFailedEntries` zeroes retry_count, defer_count AND
      // defer_kind, so an entry that had just climbed the full 12-deferral +
      // 3-retry ladder into /sync-failed was dropped back to `pending` on the next
      // connectivity blip — visible only in the window between exhausting and the
      // next transition, which on a phone that moves is potentially never.
      const storage = new InMemoryStorageAdapter();
      void storage.initialize();
      storage.enqueueMutation({
        entityType: "exercise",
        entityId: "local-ex-unresolvable",
        operation: "create",
        payload: { name: "Machine Press" },
        endpoint: "/exercises",
        method: "POST",
      });
      const id = storage.getPendingMutations().slice(-1)[0].id;
      // Climb the ladder: free deferrals, then the charged attempts that exhaust it.
      for (let i = 0; i < 12; i++) {
        storage.markMutationDeferred(id, "No catalogue entry", "resolution");
      }
      storage.markMutationFailed(id, "No catalogue entry");
      storage.markMutationFailed(id, "No catalogue entry");
      storage.markMutationFailed(id, "No catalogue entry");
      expect(storage.getFailedExhaustedEntries()).toHaveLength(1);

      mockFetch.mockResolvedValue({ ok: true, json: async () => ({}) });
      const auth = new InMemoryAuthAdapter();
      const netInfo = new InMemoryNetInfoAdapter(true);
      const adapters = makeAdapters(storage, auth, session, netInfo);

      renderHook(() => useSyncWorker(), { wrapper: wrap(adapters) });
      await settleMount();
      mockFetch.mockClear();

      act(() => netInfo.setConnected(false));
      act(() => netInfo.setConnected(true));
      act(() => {
        jest.advanceTimersByTime(SYNC_RECONNECT_DEBOUNCE_MS);
      });
      await settleMount();

      // Still reviewable, still not re-sent. `defer_kind` survives
      // markMutationFailed untouched, which is what makes it readable here.
      expect(storage.getFailedExhaustedEntries()).toHaveLength(1);
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it("resurrects a create's exhausted DELETE sibling with it, not the create alone", async () => {
      // A create and a follow-up delete against its local id climb the ladder in
      // lockstep and exhaust on the same pass. `replaySafe` matches only the create
      // (`operation === "create"`), so resetting it alone re-POSTed the create with
      // nothing left to undo it — a workout the user created and then deleted offline
      // was CREATED on the server by the reconnect, absent locally, and reappeared on
      // the next list refresh consuming a quota slot. Strictly worse than doing
      // nothing.
      const storage = new InMemoryStorageAdapter();
      void storage.initialize();
      const exhaust = (id: number) => {
        storage.markMutationFailed(id, "e1");
        storage.markMutationFailed(id, "e2");
        storage.markMutationFailed(id, "e3");
      };
      storage.enqueueMutation({
        entityType: "workout",
        entityId: "local-w9",
        operation: "create",
        payload: { name: "Push" },
        endpoint: "/workouts",
        method: "POST",
      });
      const createId = storage.getPendingMutations().slice(-1)[0].id;
      storage.enqueueMutation({
        entityType: "workout",
        entityId: "local-w9",
        operation: "delete",
        payload: {},
        endpoint: "/workouts/local-w9",
        method: "DELETE",
      });
      const deleteId = storage.getPendingMutations().slice(-1)[0].id;
      exhaust(createId);
      exhaust(deleteId);
      expect(storage.getFailedExhaustedEntries()).toHaveLength(2);

      const resetSpy = jest.spyOn(storage, "resetFailedEntries");
      mockFetch.mockResolvedValue({ ok: true, json: async () => ({}) });
      const auth = new InMemoryAuthAdapter();
      const netInfo = new InMemoryNetInfoAdapter(true);
      const adapters = makeAdapters(storage, auth, session, netInfo);

      renderHook(() => useSyncWorker(), { wrapper: wrap(adapters) });
      await settleMount();

      act(() => netInfo.setConnected(false));
      act(() => netInfo.setConnected(true));
      act(() => {
        jest.advanceTimersByTime(SYNC_RECONNECT_DEBOUNCE_MS);
      });

      await waitFor(() => expect(resetSpy).toHaveBeenCalled());
      const resetIds = resetSpy.mock.calls[0][0] as readonly number[];
      expect([...resetIds].sort()).toEqual([createId, deleteId].sort());
    });

    it("does not re-arm a RESOLUTION-deferred sibling when resurrecting a create", async () => {
      // The sibling union took any `failed` sibling, with no deferKind check, while
      // the two filters above it both exclude `resolution` — so it silently reopened
      // the hole they exist to close. Reachable: a create exhausted by transport
      // deferrals (so it qualifies for replaySafe) with a follow-up PATCH naming an
      // unresolvable catalogue member, which `canRewriteWithoutReplayingKey` refuses
      // to coalesce into the dispatched create and which is therefore a sibling.
      const storage = new InMemoryStorageAdapter();
      void storage.initialize();
      const exhaust = (id: number) => {
        storage.markMutationFailed(id, "e1");
        storage.markMutationFailed(id, "e2");
        storage.markMutationFailed(id, "e3");
      };
      storage.enqueueMutation({
        entityType: "exercise",
        entityId: "local-ex-7",
        operation: "create",
        payload: { name: "Lift" },
        endpoint: "/exercises",
        method: "POST",
      });
      const createId = storage.getPendingMutations().slice(-1)[0].id;
      storage.markMutationDeferred(createId, "offline", "transport");
      exhaust(createId);

      storage.enqueueMutation({
        entityType: "exercise",
        entityId: "local-ex-7",
        operation: "update",
        payload: { name: "Renamed" },
        endpoint: "/exercises/local-ex-7",
        method: "PATCH",
      });
      const patchId = storage.getPendingMutations().slice(-1)[0].id;
      storage.markMutationDeferred(patchId, "No catalogue entry", "resolution");
      exhaust(patchId);

      const resetSpy = jest.spyOn(storage, "resetFailedEntries");
      mockFetch.mockResolvedValue({ ok: true, json: async () => ({}) });
      const auth = new InMemoryAuthAdapter();
      const netInfo = new InMemoryNetInfoAdapter(true);
      const adapters = makeAdapters(storage, auth, session, netInfo);

      renderHook(() => useSyncWorker(), { wrapper: wrap(adapters) });
      await settleMount();

      act(() => netInfo.setConnected(false));
      act(() => netInfo.setConnected(true));
      act(() => {
        jest.advanceTimersByTime(SYNC_RECONNECT_DEBOUNCE_MS);
      });

      await waitFor(() => expect(resetSpy).toHaveBeenCalled());
      const resetIds = resetSpy.mock.calls[0][0] as readonly number[];
      // The create is resurrected; the resolution-deferred PATCH stays reviewable.
      expect(resetIds).toContain(createId);
      expect(resetIds).not.toContain(patchId);
    });

    it("restores the budget-free run of still-queued deferred entries on reconnect", async () => {
      // Without this, an offline stretch of only ~90–120s (12 free deferrals at a
      // 5s window, then 3 charged attempts) exhausted an offline-created row
      // during ordinary use — a commute, a basement gym — leaving the user a
      // sync-failure banner to clear by hand. A reconnect is precisely the new
      // information whose absence caused those deferrals. It also clears
      // `nextAttemptAt`, so the flush that follows actually sends now rather than
      // waiting out a window set while there was no network.
      const storage = new InMemoryStorageAdapter();
      void storage.initialize();
      storage.enqueueMutation({
        entityType: "workout",
        entityId: "w-deferred",
        operation: "create",
        payload: { name: "Push Day" },
        endpoint: "/workouts",
        method: "POST",
      });
      const id = storage.getPendingMutations().slice(-1)[0].id;
      storage.markMutationDeferred(id, "Network request failed", "transport");
      storage.markMutationDeferred(id, "Network request failed", "transport");
      expect(storage.getPendingMutations()[0].deferCount).toBe(2);

      mockFetch.mockResolvedValue({ ok: true, json: async () => ({}) });
      const auth = new InMemoryAuthAdapter();
      const netInfo = new InMemoryNetInfoAdapter(true);
      const adapters = makeAdapters(storage, auth, session, netInfo);

      renderHook(() => useSyncWorker(), { wrapper: wrap(adapters) });
      await settleMount();

      act(() => netInfo.setConnected(false));
      act(() => netInfo.setConnected(true));
      act(() => {
        jest.advanceTimersByTime(SYNC_RECONNECT_DEBOUNCE_MS);
      });

      await waitFor(() =>
        expect(mockFetch).toHaveBeenCalledWith(
          "https://api.test/workouts",
          expect.objectContaining({ method: "POST" }),
        ),
      );
    });

    it("debounces rapid toggles — only flushes once for a burst of transitions", async () => {
      const storage = new InMemoryStorageAdapter();
      void storage.initialize();
      mockFetch.mockResolvedValue({ ok: true, json: async () => ({}) });
      const auth = new InMemoryAuthAdapter();
      const netInfo = new InMemoryNetInfoAdapter(true);
      const adapters = makeAdapters(storage, auth, session, netInfo);

      renderHook(() => useSyncWorker(), { wrapper: wrap(adapters) });
      await settleMount();
      mockFetch.mockClear();

      storage.enqueueMutation({
        entityType: "workout",
        entityId: "w1",
        operation: "create",
        payload: { name: "Push Day" },
        endpoint: "/workouts",
        method: "POST",
      });

      // A burst: offline/online flip-flop twice in quick succession, each
      // well inside the debounce window.
      act(() => netInfo.setConnected(false));
      act(() => netInfo.setConnected(true)); // transition #1 — starts the timer
      act(() => netInfo.setConnected(false));
      act(() => netInfo.setConnected(true)); // transition #2 — resets the timer

      act(() => {
        jest.advanceTimersByTime(SYNC_RECONNECT_DEBOUNCE_MS);
      });

      await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));
      // Give any (incorrect) second-fire timer a chance to land.
      act(() => {
        jest.advanceTimersByTime(SYNC_RECONNECT_DEBOUNCE_MS);
      });
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it("a persistently-failing mutation re-exhausts on later drains instead of resurrecting in a loop", async () => {
      const storage = new InMemoryStorageAdapter();
      void storage.initialize();
      storage.enqueueMutation({
        entityType: "session",
        entityId: "s1",
        operation: "create",
        payload: { name: "Push Day" },
        endpoint: "/sessions/record",
        method: "POST",
      });
      const entryId = storage.getPendingMutations()[0].id;
      storage.markMutationFailed(entryId, "e1");
      storage.markMutationFailed(entryId, "e2");
      storage.markMutationFailed(entryId, "e3");
      expect(storage.getFailedExhaustedEntries()).toHaveLength(1);

      // The server keeps genuinely rejecting this mutation — resurrect is
      // NOT a magic fix for a real rejection, only for connectivity blips.
      mockFetch.mockResolvedValue({
        ok: false,
        status: 500,
        text: async () => "boom",
      });
      const auth = new InMemoryAuthAdapter();
      const netInfo = new InMemoryNetInfoAdapter(true);
      const adapters = makeAdapters(storage, auth, session, netInfo);

      let activeListener: ((s: string) => void) | null = null;
      jest
        .spyOn(AppState, "addEventListener")
        .mockImplementation((event, cb) => {
          if (event === "change") activeListener = cb as (s: string) => void;
          return { remove: jest.fn() } as unknown as ReturnType<
            typeof AppState.addEventListener
          >;
        });

      renderHook(() => useSyncWorker(), { wrapper: wrap(adapters) });
      await settleMount();
      mockFetch.mockClear();

      // Reconnect: resets the exhausted entry, then attempt #1 (post-reset)
      // fails — retry_count goes 0 → 1, NOT yet re-exhausted.
      act(() => netInfo.setConnected(false));
      act(() => netInfo.setConnected(true));
      act(() => {
        jest.advanceTimersByTime(SYNC_RECONNECT_DEBOUNCE_MS);
      });
      await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));
      expect(storage.getFailedExhaustedEntries()).toHaveLength(0);

      // Two more ordinary foreground drains burn the rest of the retry
      // budget — the resurrect logic never re-fires on its own (no second
      // reconnect transition occurred), so this proves it doesn't loop.
      //
      // The clock is advanced past each failure's backoff window first. Without
      // that the drain would (correctly) decline to re-send, which is the whole
      // point of the backoff — a burst of foreground transitions must no longer
      // burn the retry budget in seconds. Fake timers move `Date.now()` too, so
      // advancing here is what makes these "later" drains.
      act(() => {
        jest.advanceTimersByTime(60_000);
      });
      await act(async () => {
        activeListener!("active");
        await Promise.resolve();
      });
      await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(2));

      act(() => {
        jest.advanceTimersByTime(60_000);
      });
      await act(async () => {
        activeListener!("active");
        await Promise.resolve();
      });
      await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(3));

      // Re-exhausted — surfaces again for the /sync-failed review UI
      // (Task 3) instead of vanishing or spinning forever.
      const exhausted = storage.getFailedExhaustedEntries();
      expect(exhausted).toHaveLength(1);
      expect(exhausted[0].id).toBe(entryId);
    });

    it("logs and swallows an unexpected flush-level throw (shell-level failure, not a per-entry one)", async () => {
      const storage = new InMemoryStorageAdapter();
      void storage.initialize();
      const consoleSpy = jest
        .spyOn(console, "error")
        .mockImplementation(() => {});
      // Simulate a shell-level failure — e.g. a corrupt DB read — that
      // `processSyncQueue` itself throws, OUTSIDE its own per-entry
      // try/catch (which only guards the fetch, not the initial read).
      jest.spyOn(storage, "getPendingMutations").mockImplementation(() => {
        throw new Error("db read failed");
      });
      const auth = new InMemoryAuthAdapter();
      const netInfo = new InMemoryNetInfoAdapter(true);
      const adapters = makeAdapters(storage, auth, session, netInfo);

      renderHook(() => useSyncWorker(), { wrapper: wrap(adapters) });

      await waitFor(() =>
        expect(consoleSpy).toHaveBeenCalledWith(
          "[useSyncWorker] flush failed:",
          expect.any(Error),
        ),
      );
      consoleSpy.mockRestore();
    });

    it("logs and continues when the reconnect resurrect step itself throws", async () => {
      const storage = new InMemoryStorageAdapter();
      void storage.initialize();
      mockFetch.mockResolvedValue({ ok: true, json: async () => ({}) });
      const consoleSpy = jest
        .spyOn(console, "error")
        .mockImplementation(() => {});
      const auth = new InMemoryAuthAdapter();
      const netInfo = new InMemoryNetInfoAdapter(true);
      const adapters = makeAdapters(storage, auth, session, netInfo);

      renderHook(() => useSyncWorker(), { wrapper: wrap(adapters) });
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
      mockFetch.mockClear();

      // Fail ONLY the resurrect step's read — the ordinary flush right
      // after it must still run (best-effort — a resurrect bug never
      // blocks the normal drain).
      jest
        .spyOn(storage, "getFailedExhaustedEntries")
        .mockImplementation(() => {
          throw new Error("exhausted-read failed");
        });
      storage.enqueueMutation({
        entityType: "workout",
        entityId: "w1",
        operation: "create",
        payload: { name: "Push Day" },
        endpoint: "/workouts",
        method: "POST",
      });

      act(() => netInfo.setConnected(false));
      act(() => netInfo.setConnected(true));
      act(() => {
        jest.advanceTimersByTime(SYNC_RECONNECT_DEBOUNCE_MS);
      });

      await waitFor(() =>
        expect(consoleSpy).toHaveBeenCalledWith(
          "[useSyncWorker] reconnect resurrect failed:",
          expect.any(Error),
        ),
      );
      // The ordinary flush after the failed resurrect step still fires.
      await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));
      consoleSpy.mockRestore();
    });

    it("clears a pending debounce timer on unmount instead of firing after the effect tears down", async () => {
      const storage = new InMemoryStorageAdapter();
      void storage.initialize();
      mockFetch.mockResolvedValue({ ok: true, json: async () => ({}) });
      const auth = new InMemoryAuthAdapter();
      const netInfo = new InMemoryNetInfoAdapter(true);
      const adapters = makeAdapters(storage, auth, session, netInfo);

      const { unmount } = renderHook(() => useSyncWorker(), {
        wrapper: wrap(adapters),
      });
      await settleMount();
      mockFetch.mockClear();

      storage.enqueueMutation({
        entityType: "workout",
        entityId: "w1",
        operation: "create",
        payload: { name: "Push Day" },
        endpoint: "/workouts",
        method: "POST",
      });

      // Start a reconnect transition (arms the debounce timer) then
      // unmount BEFORE it fires.
      act(() => netInfo.setConnected(false));
      act(() => netInfo.setConnected(true));
      unmount();

      // Advancing timers past the debounce window must NOT trigger the
      // resurrect+flush — the effect's cleanup cleared the pending timer.
      act(() => {
        jest.advanceTimersByTime(SYNC_RECONNECT_DEBOUNCE_MS);
      });
      expect(mockFetch).not.toHaveBeenCalled();
    });
  });
});
