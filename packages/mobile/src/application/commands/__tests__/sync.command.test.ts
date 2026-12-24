import { setCurrentLanguage } from "@persistence/i18n";
import {
  processSyncQueue,
  purgeUnrecordableSessionRecords,
} from "../sync.command";
import {
  preferenceGivenUp,
  type OrderedPreference,
} from "../profile-preference-queue";
import {
  updateProfileCommand,
  type UpdateProfileInput,
} from "../update-profile.command";
import { configureHabitCommand } from "../configure-habit.command";
import { toggleHabitDayCommand } from "../toggle-habit.command";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import type { Exercise } from "@/domain/models/exercise";
import type { MealprintPreferences } from "@/domain/models/mealprint";
import { captureSyncFailure } from "@/lib/sentry";
import { withSyncTimes } from "@/domain/services/programmeOrder.service";

jest.mock("@/lib/sentry", () => ({ captureSyncFailure: jest.fn() }));

// Wed 2026-06-10 — deterministic clock for the offline configure→tap→drain
// residual-fix scenario (nextMondayISO needs a fixed "now").
const now = new Date("2026-06-10T12:00:00.000Z");

const customExercise = (id: string, name = "My Lift"): Exercise => ({
  id,
  name,
  description: null,
  instructions: null,
  category: "strength",
  difficulty: "intermediate",
  primaryMuscleGroups: ["chest"],
  secondaryMuscleGroups: [],
  equipment: ["barbell"],
  videoUrl: null,
  thumbnailUrl: null,
  isCustom: true,
  createdBy: "me",
});

// Mock global fetch
const mockFetch = jest.fn();
(globalThis as Record<string, unknown>).fetch = mockFetch;

/**
 * A clock far enough ahead that a failed entry's backoff window has opened.
 *
 * `markMutationFailed` now stamps `next_attempt_at` (base 5s, growing with the
 * attempt number), so a second drain in the same tick correctly declines to
 * re-send. Tests that mean "retried on a LATER drain" pass this rather than
 * sleeping. Using the real clock instead would silently assert the old
 * no-backoff behaviour.
 */
const AFTER_BACKOFF = { now: () => Date.now() + 10 * 60_000 };

/**
 * PER-132: queued food logs replay through `POST /nutrition/entries/batch`.
 * A fetch reply that answers every batched entry with `entryId`.
 */
const batchReply =
  (entryId: string) => async (_url: string, opts: { body: string }) => {
    const { entries } = JSON.parse(opts.body) as {
      entries: { clientRequestId: string }[];
    };
    return {
      ok: true,
      json: async () => ({
        data: {
          results: entries.map((e) => ({
            clientRequestId: e.clientRequestId,
            entry: { id: entryId },
          })),
        },
      }),
    };
  };

describe("processSyncQueue", () => {
  let storage: InMemoryStorageAdapter;
  let auth: InMemoryAuthAdapter;

  beforeEach(() => {
    storage = new InMemoryStorageAdapter();
    void storage.initialize();
    auth = new InMemoryAuthAdapter();
    mockFetch.mockReset();
    jest.mocked(captureSyncFailure).mockClear();
  });

  it("returns zero counts when queue is empty", async () => {
    const result = await processSyncQueue(storage, auth, "https://api.test");
    expect(result).toEqual({
      processed: 0,
      succeeded: 0,
      failed: 0,
      blocked: 0,
    });
  });

  it("processes pending mutations successfully", async () => {
    storage.enqueueMutation({
      entityType: "workout",
      entityId: "w1",
      operation: "create",
      payload: { name: "Push Day" },
      endpoint: "/workouts",
      method: "POST",
    });

    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: { id: "w1" } }),
    });

    const result = await processSyncQueue(storage, auth, "https://api.test");
    expect(result).toEqual({
      processed: 1,
      succeeded: 1,
      failed: 0,
      blocked: 0,
    });
    expect(mockFetch).toHaveBeenCalledWith(
      "https://api.test/workouts",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("does not dispatch a newer template preference while an older one is unresolved", async () => {
    for (const showTemplateWorkouts of [false, true]) {
      storage.enqueueMutation({
        entityType: "profile",
        entityId: "user-1",
        operation: "update",
        payload: { showTemplateWorkouts },
        endpoint: "/profile",
        method: "PATCH",
      });
    }
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      text: async () => "temporary failure",
    });

    const first = await processSyncQueue(storage, auth, "https://api.test");

    expect(first).toMatchObject({ processed: 1, failed: 1 });
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(JSON.parse(mockFetch.mock.calls[0][1].body)).toEqual({
      showTemplateWorkouts: false,
    });

    mockFetch
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: true });
    const retry = await processSyncQueue(
      storage,
      auth,
      "https://api.test",
      AFTER_BACKOFF,
    );

    expect(retry).toMatchObject({ processed: 2, succeeded: 2 });
    expect(
      mockFetch.mock.calls.slice(1).map((call) => JSON.parse(call[1].body)),
    ).toEqual([
      { showTemplateWorkouts: false },
      { showTemplateWorkouts: true },
    ]);
  });

  it.each([
    ["food market", { nutritionMarket: "de-DE" }, { nutritionMarket: "en-GB" }],
    ["language", { language: "de" }, { language: "en" }],
  ] as const)(
    "never lets an older %s arrive after a newer one (PER-246)",
    async (_, first, second) => {
      const choose = (patch: typeof first | typeof second) =>
        updateProfileCommand({ storage, userId: "user-1" }, patch);
      let failOlder!: (response: unknown) => void;
      mockFetch.mockImplementationOnce(
        () => new Promise((resolve) => (failOlder = resolve)),
      );
      choose(first);
      const older = processSyncQueue(storage, auth, "https://api.test");
      for (let i = 0; i < 10 && mockFetch.mock.calls.length === 0; i++)
        await Promise.resolve();

      // Picked while the first is on its way; the app's other drain runs at once.
      choose(second);
      await processSyncQueue(storage, auth, "https://api.test");
      expect(mockFetch).toHaveBeenCalledTimes(1);

      failOlder({ ok: false, status: 500, text: async () => "slow" });
      await older;
      mockFetch.mockResolvedValue({ ok: true });
      await processSyncQueue(storage, auth, "https://api.test", AFTER_BACKOFF);
      expect(
        mockFetch.mock.calls.map((call) => JSON.parse(call[1].body)),
      ).toEqual([first, first, second]);
    },
  );

  describe.each([
    ["food market", "nutritionMarket", "de-DE", { language: "de" }],
    ["language", "language", "de", { nutritionMarket: "de-DE" }],
  ] as const)(
    "a refused %s picked again while another change waits (PER-246)",
    (_, name, value, other) => {
      const pick = { [name]: value };
      const change = (patch: UpdateProfileInput) =>
        updateProfileCommand({ storage, userId: "user-1" }, patch);
      const queue = () =>
        storage
          .getQueuedEntriesForEntity("profile", "user-1")
          .map((entry) => JSON.parse(entry.payload));
      const givenUp = () => preferenceGivenUp(storage, "user-1", name, value);
      const refusal = {
        ok: false,
        status: 400,
        text: async () => "unsupported field",
      };
      /** What the account holds: every change the server accepted, in order. */
      let account: Record<string, unknown>;
      const accept = async (_url: string, init: { body: string }) => {
        Object.assign(account, JSON.parse(init.body));
        return { ok: true };
      };
      beforeEach(() => {
        account = {};
      });

      it("leaves no refused copy behind when the waiting change is newer", async () => {
        mockFetch.mockResolvedValueOnce(refusal);
        change(pick);
        await processSyncQueue(storage, auth, "https://api.test");
        expect(givenUp()).toBe(true);

        change({ fullName: "Offline" });
        change(pick);
        expect(queue()).toEqual([{ fullName: "Offline", ...pick }]);

        mockFetch.mockImplementation(accept);
        await processSyncQueue(storage, auth, "https://api.test");
        expect(queue()).toEqual([]);
        expect(givenUp()).toBe(false);
        expect(account).toEqual({ fullName: "Offline", ...pick });
      });

      it("leaves none when the waiting change is older than the refused one", async () => {
        // The name is on its way while the pick is made, and then fails.
        let failName!: (response: unknown) => void;
        mockFetch.mockImplementationOnce(
          () => new Promise((resolve) => (failName = resolve)),
        );
        change({ fullName: "Older" });
        const first = processSyncQueue(storage, auth, "https://api.test");
        for (let i = 0; i < 10 && mockFetch.mock.calls.length === 0; i++)
          await Promise.resolve();
        change(pick);
        mockFetch.mockResolvedValueOnce(refusal);
        await processSyncQueue(storage, auth, "https://api.test");
        failName({ ok: false, status: 500, text: async () => "slow" });
        await first;
        expect(queue()).toEqual([{ fullName: "Older" }, pick]);

        change(pick);
        mockFetch.mockImplementation(accept);
        await processSyncQueue(
          storage,
          auth,
          "https://api.test",
          AFTER_BACKOFF,
        );
        expect(queue()).toEqual([]);
        expect(givenUp()).toBe(false);
        expect(account).toEqual({ fullName: "Older", ...pick });
      });

      it("keeps the other setting a refused change also held", async () => {
        mockFetch.mockResolvedValueOnce(refusal);
        change({ ...pick, ...other });
        await processSyncQueue(storage, auth, "https://api.test");
        change({ fullName: "Offline" });
        change(pick);
        mockFetch.mockImplementation(accept);
        await processSyncQueue(storage, auth, "https://api.test");
        expect(account).toEqual({ fullName: "Offline", ...pick });

        // Still listed as failed, and still there to send again.
        const failed = storage.getFailedExhaustedEntries();
        expect(failed.map((e) => JSON.parse(e.payload))).toEqual([other]);
        const [[otherName, otherValue]] = Object.entries(other);
        expect(
          preferenceGivenUp(
            storage,
            "user-1",
            otherName as OrderedPreference,
            otherValue,
          ),
        ).toBe(true);
        change(other);
        await processSyncQueue(storage, auth, "https://api.test");
        expect(account).toEqual({ fullName: "Offline", ...pick, ...other });
        expect(queue()).toEqual([]);
      });
    },
  );

  it("doesn't hold a food market back for an unrelated profile choice", async () => {
    for (const payload of [
      { showTemplateWorkouts: false },
      { nutritionMarket: "de-DE" },
    ])
      storage.enqueueMutation({
        entityType: "profile",
        entityId: "user-1",
        operation: "update",
        payload,
        endpoint: "/profile",
        method: "PATCH",
      });
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      text: async () => "temporary failure",
    });
    mockFetch.mockResolvedValueOnce({ ok: true });
    expect(
      await processSyncQueue(storage, auth, "https://api.test"),
    ).toMatchObject({ succeeded: 1, failed: 1 });
  });

  it("prevents a manually retried terminal preference from reversing newer intent", async () => {
    updateProfileCommand(
      { storage, userId: "user-1" },
      { fullName: "Recover me", showTemplateWorkouts: false },
    );
    const [older] = storage.getPendingMutations();
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 400,
      text: async () => "unsupported field",
    });
    await processSyncQueue(storage, auth, "https://api.test");
    expect(storage.getFailedExhaustedEntries()[0].status).toBe(
      "permanently_failed",
    );

    updateProfileCommand(
      { storage, userId: "user-1" },
      { showTemplateWorkouts: true },
    );
    mockFetch.mockResolvedValueOnce({ ok: true });

    const result = await processSyncQueue(storage, auth, "https://api.test");

    expect(result).toMatchObject({ processed: 1, succeeded: 1 });
    expect(JSON.parse(mockFetch.mock.calls[1][1].body)).toEqual({
      showTemplateWorkouts: true,
    });

    storage.resetFailedEntries([older.id]);
    mockFetch.mockResolvedValueOnce({ ok: true });
    await processSyncQueue(storage, auth, "https://api.test");

    expect(JSON.parse(mockFetch.mock.calls[2][1].body)).toEqual({
      fullName: "Recover me",
    });
  });

  it("neutralises older preference that becomes terminal after newer intent is queued", async () => {
    updateProfileCommand(
      { storage, userId: "user-1" },
      { fullName: "Retry me", showTemplateWorkouts: false },
    );
    const [older] = storage.getPendingMutations();

    let resolveOlder!: (response: {
      ok: boolean;
      status: number;
      text: () => Promise<string>;
    }) => void;
    mockFetch.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveOlder = resolve;
        }),
    );
    const olderDrain = processSyncQueue(storage, auth, "https://api.test");
    for (let i = 0; i < 10 && mockFetch.mock.calls.length === 0; i++) {
      await Promise.resolve();
    }
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(storage.getMutationById(older.id)?.status).toBe("in_flight");

    updateProfileCommand(
      { storage, userId: "user-1" },
      { showTemplateWorkouts: true },
    );
    resolveOlder({
      ok: false,
      status: 400,
      text: async () => "unsupported field",
    });
    await olderDrain;

    mockFetch.mockResolvedValueOnce({ ok: true });
    await processSyncQueue(storage, auth, "https://api.test");
    expect(JSON.parse(mockFetch.mock.calls[1][1].body)).toEqual({
      showTemplateWorkouts: true,
    });

    storage.resetFailedEntries([older.id]);
    mockFetch.mockResolvedValueOnce({ ok: true });
    await processSyncQueue(storage, auth, "https://api.test");
    expect(JSON.parse(mockFetch.mock.calls[2][1].body)).toEqual({
      fullName: "Retry me",
    });
  });

  it("reports a terminal sync failure to Sentry once the retry budget is exhausted", async () => {
    storage.enqueueMutation({
      entityType: "session",
      entityId: "local-s1",
      operation: "create",
      payload: { clientSessionId: "local-s1" },
      endpoint: "/sessions/record",
      method: "POST",
    });
    // Every attempt 500s.
    mockFetch.mockResolvedValue({
      ok: false,
      status: 500,
      text: async () => "boom",
    });

    // Attempts 1 and 2 fail but stay retryable — no capture yet. Each later
    // drain passes AFTER_BACKOFF because a failure now stamps a retry window;
    // draining again in the same tick would (correctly) skip the entry.
    await processSyncQueue(storage, auth, "https://api.test");
    expect(captureSyncFailure).not.toHaveBeenCalled();
    await processSyncQueue(storage, auth, "https://api.test", AFTER_BACKOFF);
    expect(captureSyncFailure).not.toHaveBeenCalled();

    // Attempt 3 exhausts max_retries (default 3) → the entry is now silently
    // stuck, so it's reported exactly once.
    await processSyncQueue(storage, auth, "https://api.test", AFTER_BACKOFF);
    expect(captureSyncFailure).toHaveBeenCalledTimes(1);
    expect(captureSyncFailure).toHaveBeenCalledWith(
      expect.objectContaining({
        endpoint: "/sessions/record",
        entityType: "session",
        operation: "create",
      }),
    );

    // Once terminal it drops out of the drain — no repeat captures.
    await processSyncQueue(storage, auth, "https://api.test", AFTER_BACKOFF);
    expect(captureSyncFailure).toHaveBeenCalledTimes(1);
  });

  it("marks a permanent 4xx as permanently_failed on the FIRST attempt, reports once, never retries", async () => {
    storage.enqueueMutation({
      entityType: "nutrition_entry",
      entityId: "local-e1",
      operation: "create",
      payload: { recipeId: "r1", mealSlot: "dinner", servings: 1 },
      endpoint: "/nutrition/entries",
      method: "POST",
    });
    const id = storage.getPendingMutations()[0].id;
    mockFetch.mockResolvedValue({
      ok: false,
      status: 400,
      text: async () => "macros_required_for_custom_entry",
    });

    const result = await processSyncQueue(storage, auth, "https://api.test");

    expect(result.failed).toBe(1);
    // Terminal immediately — no retry budget burned, gone from the drain pool.
    expect(storage.getPendingMutations()).toHaveLength(0);
    const exhausted = storage.getFailedExhaustedEntries();
    expect(exhausted).toHaveLength(1);
    expect(exhausted[0].id).toBe(id);
    expect(exhausted[0].status).toBe("permanently_failed");
    expect(exhausted[0].retryCount).toBe(0); // never incremented
    expect(captureSyncFailure).toHaveBeenCalledTimes(1);

    // A second drain must NOT re-attempt it (no second fetch, no repeat report).
    mockFetch.mockClear();
    await processSyncQueue(storage, auth, "https://api.test");
    expect(mockFetch).not.toHaveBeenCalled();
    expect(captureSyncFailure).toHaveBeenCalledTimes(1);
  });

  // ── The phantom create ─────────────────────────────────────────────
  //
  // `createWorkoutCommand` is optimistic twice over: it writes the workout
  // into the caches AND bumps `quota.used`, both betting the POST lands.
  // Nothing used to undo either bet when the create died, so a workout that
  // never reached the server stayed on screen looking synced and kept counting
  // against the cap — a free user locked out at "4 of 3" over a list the
  // server saw as 3, being asked to upgrade for a workout that existed nowhere
  // but this cache.
  describe("a dead workout create reconciles its optimistic row", () => {
    const seedCreatedWorkout = (workoutId: string) => {
      // The post-create cache state `createWorkoutCommand` leaves behind:
      // 3 owned workouts on a free tier's limit of 3, the third being the
      // optimistic one, and `used` already bumped to 3.
      storage.cacheWorkoutsList(
        "test-user",
        "mine",
        [
          { id: workoutId, name: "Fourth" } as never,
          { id: "w-server-1", name: "One" } as never,
        ],
        { used: 3, limit: 3 },
      );
      storage.cacheWorkoutDetail("test-user", {
        id: workoutId,
        name: "Fourth",
      } as never);
      storage.enqueueMutation({
        entityType: "workout",
        entityId: workoutId,
        operation: "create",
        payload: { name: "Fourth" },
        endpoint: "/workouts",
        method: "POST",
      });
    };

    beforeEach(async () => {
      await auth.signInWithEmail("test@example.com", "password");
    });

    it("removes the row and gives the quota bump back on a permanent 4xx", async () => {
      seedCreatedWorkout("local-w4");
      mockFetch.mockResolvedValue({
        ok: false,
        status: 400,
        text: async () => "invalid payload",
      });

      await processSyncQueue(storage, auth, "https://api.test");

      const mine = storage.getCachedWorkoutsList("test-user", "mine");
      expect(mine?.workouts.map((w) => w.id)).toEqual(["w-server-1"]);
      // Back to the server's own count, which is what `quota` means.
      expect(mine?.quota).toEqual({ used: 2, limit: 3 });
      expect(
        storage.getCachedWorkoutDetail("test-user", "local-w4"),
      ).toBeNull();
      // NOT destroyed: the create's payload is still on the queue, listed by
      // /sync-failed with a Retry that re-POSTs it verbatim.
      const exhausted = storage.getFailedExhaustedEntries();
      expect(exhausted).toHaveLength(1);
      expect(JSON.parse(exhausted[0].payload)).toEqual({ name: "Fourth" });
    });

    it("reconciles when a 402 blocks the create, so the cap it reports is the server's", async () => {
      seedCreatedWorkout("local-w4");
      mockFetch.mockResolvedValue({
        ok: false,
        status: 402,
        text: async () =>
          JSON.stringify({
            code: "ENTITLEMENT_DENIED",
            feature: "create_workout",
            reason: "limit",
            current_tier: "free",
            upgrade_to: "premium",
            upgrade_price_monthly: 16.99,
          }),
      });

      const result = await processSyncQueue(storage, auth, "https://api.test");

      expect(result.blocked).toBe(1);
      const mine = storage.getCachedWorkoutsList("test-user", "mine");
      expect(mine?.workouts.map((w) => w.id)).toEqual(["w-server-1"]);
      expect(mine?.quota).toEqual({ used: 2, limit: 3 });
      // Still recoverable — useAutoRetryOnUpgrade re-sends it on upgrade.
      expect(storage.getBlockedEntries()).toHaveLength(1);
    });

    it("reconciles when an OFFLINE create exhausts the deferral ceiling", async () => {
      // The route a create enqueued with no connection actually takes: every
      // drain defers on a transport throw until MAX_TRANSPORT_DEFERRALS, and
      // only then charges the budget. It never raises a SyncHttpError, so this
      // terminal transition is a different branch from the 4xx one above — and
      // it was the branch left uncovered.
      seedCreatedWorkout("local-w4");
      mockFetch.mockRejectedValue(new TypeError("Network request failed"));

      // MAX_TRANSPORT_DEFERRALS (12) drains defer without charging; from then
      // on every drain charges the budget, so maxRetries (3) more exhaust it.
      // Each drain needs the clock past the previous backoff window.
      for (let attempt = 0; attempt < 12 + 3; attempt += 1) {
        await processSyncQueue(storage, auth, "https://api.test", {
          now: () => Date.now() + (attempt + 1) * 10 * 60_000,
        });
      }

      expect(storage.getFailedExhaustedEntries()).toHaveLength(1);
      const mine = storage.getCachedWorkoutsList("test-user", "mine");
      expect(mine?.workouts.map((w) => w.id)).toEqual(["w-server-1"]);
      expect(mine?.quota).toEqual({ used: 2, limit: 3 });
    });

    it("leaves a coach-authored create's library row and the mine quota consistent", async () => {
      // A `?ctx=coach` create is written ONLY to the coach library — it never
      // enters the `mine` slice — yet it still took a `mine`-quota bump,
      // because the server counts every row the user created. #442 flagged
      // that asymmetry as a hazard for any delete path reaching such a row;
      // this reconciliation is that path.
      storage.cacheWorkoutsList("test-user", "mine", [], {
        used: 3,
        limit: 3,
      });
      storage.cacheCoachWorkoutLibrary("test-user", [
        { id: "local-c1", name: "For a client" } as never,
      ]);
      storage.enqueueMutation({
        entityType: "workout",
        entityId: "local-c1",
        operation: "create",
        payload: { name: "For a client", showInOwnerLibrary: false },
        endpoint: "/workouts",
        method: "POST",
      });
      mockFetch.mockResolvedValue({
        ok: false,
        status: 400,
        text: async () => "invalid payload",
      });

      await processSyncQueue(storage, auth, "https://api.test");

      expect(storage.getCachedCoachWorkoutLibrary("test-user")).toEqual([]);
      expect(storage.getCachedWorkoutsList("test-user", "mine")?.quota).toEqual(
        { used: 2, limit: 3 },
      );
    });

    // ⚠ The property that matters most, and the one the other cases can't
    // prove: an ORDINARY deferral (below the ceiling) must leave everything
    // alone. This is the single commonest path through the reconcile code —
    // every drain while offline takes it — and a wrong boolean out of
    // `deferOrCharge` would make every offline create flicker out of existence.
    it("leaves the row and the quota UNTOUCHED on an ordinary deferral", async () => {
      seedCreatedWorkout("local-w4");
      mockFetch.mockRejectedValue(new TypeError("Network request failed"));

      await processSyncQueue(storage, auth, "https://api.test");

      const mine = storage.getCachedWorkoutsList("test-user", "mine");
      expect(mine?.workouts.map((w) => w.id)).toEqual([
        "local-w4",
        "w-server-1",
      ]);
      expect(mine?.quota).toEqual({ used: 3, limit: 3 });
      expect(
        storage.getCachedWorkoutDetail("test-user", "local-w4"),
      ).not.toBeNull();
      // Still retryable — deferral does not charge the budget.
      expect(storage.getFailedExhaustedEntries()).toHaveLength(0);
    });

    // The symmetric half: a revived create puts the workout (and the count)
    // back, rather than leaving both missing until the next network refresh —
    // which would wave a capped user who just paid straight into a server 402.
    it("restores the workout and the quota when a dead create later lands", async () => {
      seedCreatedWorkout("local-w4");
      mockFetch.mockResolvedValue({
        ok: false,
        status: 400,
        text: async () => "invalid payload",
      });
      await processSyncQueue(storage, auth, "https://api.test");
      expect(storage.getCachedWorkoutsList("test-user", "mine")?.quota).toEqual(
        { used: 2, limit: 3 },
      );

      // The user taps Retry on /sync-failed, and this time it lands.
      const failed = storage.getFailedExhaustedEntries();
      storage.resetFailedEntries([failed[0].id]);
      mockFetch.mockReset();
      mockFetch.mockResolvedValue({
        ok: true,
        status: 201,
        json: async () => ({
          data: { id: "w-server-4", name: "Fourth", showInOwnerLibrary: true },
        }),
        text: async () => "",
      });

      await processSyncQueue(storage, auth, "https://api.test");

      const mine = storage.getCachedWorkoutsList("test-user", "mine");
      expect(mine?.workouts.map((w) => w.id)).toEqual([
        "w-server-4",
        "w-server-1",
      ]);
      expect(mine?.quota).toEqual({ used: 3, limit: 3 });
      expect(
        storage.getCachedWorkoutDetail("test-user", "w-server-4"),
      ).not.toBeNull();
    });

    // ⚠ The coach-library branch of the restore, and the double-insert it can
    // cause. `CoachWorkoutLibraryContainer` writes ONLY the library slice — no
    // detail splatter — so after a library refresh brings the server row back,
    // the detail cache is still empty under both ids. Guarding on the detail
    // cache alone would prepend a SECOND copy and push `quota.used` one ABOVE
    // the server's real count, tripping the total-cap lock a workout early.
    it("does not double-insert a coach-authored workout already back in the library", async () => {
      storage.cacheWorkoutsList("test-user", "mine", [], {
        used: 2,
        limit: 3,
      });
      // The library refresh has already merged the server row back in, with no
      // detail row alongside it.
      storage.cacheCoachWorkoutLibrary("test-user", [
        { id: "w-server-c1", name: "For a client" } as never,
      ]);
      storage.enqueueMutation({
        entityType: "workout",
        entityId: "local-c1",
        operation: "create",
        payload: { name: "For a client", showInOwnerLibrary: false },
        endpoint: "/workouts",
        method: "POST",
      });
      mockFetch.mockResolvedValue({
        ok: true,
        status: 201,
        json: async () => ({
          data: {
            id: "w-server-c1",
            name: "For a client",
            showInOwnerLibrary: false,
          },
        }),
        text: async () => "",
      });

      await processSyncQueue(storage, auth, "https://api.test");

      expect(storage.getCachedCoachWorkoutLibrary("test-user")).toHaveLength(1);
      expect(storage.getCachedWorkoutsList("test-user", "mine")?.quota).toEqual(
        { used: 2, limit: 3 },
      );
    });

    it("restores a coach-authored workout to the LIBRARY, not to mine", async () => {
      storage.cacheWorkoutsList("test-user", "mine", [], {
        used: 2,
        limit: 3,
      });
      storage.cacheCoachWorkoutLibrary("test-user", []);
      storage.enqueueMutation({
        entityType: "workout",
        entityId: "local-c1",
        operation: "create",
        payload: { name: "For a client", showInOwnerLibrary: false },
        endpoint: "/workouts",
        method: "POST",
      });
      mockFetch.mockResolvedValue({
        ok: true,
        status: 201,
        json: async () => ({
          data: {
            id: "w-server-c1",
            name: "For a client",
            showInOwnerLibrary: false,
          },
        }),
        text: async () => "",
      });

      await processSyncQueue(storage, auth, "https://api.test");

      expect(
        storage.getCachedCoachWorkoutLibrary("test-user")?.map((w) => w.id),
      ).toEqual(["w-server-c1"]);
      // Never enters `mine`, but the quota bump DOES live on `mine` — the
      // invariant `removeCachedWorkout` documents.
      expect(
        storage.getCachedWorkoutsList("test-user", "mine")?.workouts,
      ).toEqual([]);
      expect(storage.getCachedWorkoutsList("test-user", "mine")?.quota).toEqual(
        { used: 3, limit: 3 },
      );
    });

    it("does NOT double-insert on an ordinary first-attempt success", async () => {
      // The optimistic row is present and the id swap has just rewritten it, so
      // the restore must stand down.
      seedCreatedWorkout("local-w4");
      mockFetch.mockResolvedValue({
        ok: true,
        status: 201,
        json: async () => ({
          data: { id: "w-server-4", name: "Fourth", showInOwnerLibrary: true },
        }),
        text: async () => "",
      });

      await processSyncQueue(storage, auth, "https://api.test");

      const mine = storage.getCachedWorkoutsList("test-user", "mine");
      expect(mine?.workouts.map((w) => w.id)).toEqual([
        "w-server-4",
        "w-server-1",
      ]);
      // Unchanged: the create already counted it at enqueue time.
      expect(mine?.quota).toEqual({ used: 3, limit: 3 });
    });

    it("leaves a dead workout EDIT's cached row alone", async () => {
      // An edit never moved the count, and its cached row is last-known-good
      // server state rather than a fabrication — removing it would delete a
      // real workout from the user's list over a failed rename.
      storage.cacheWorkoutsList(
        "test-user",
        "mine",
        [{ id: "w-server-1", name: "One" } as never],
        { used: 1, limit: 3 },
      );
      storage.enqueueMutation({
        entityType: "workout",
        entityId: "w-server-1",
        operation: "update",
        payload: { name: "Renamed" },
        endpoint: "/workouts/w-server-1",
        method: "PUT",
      });
      mockFetch.mockResolvedValue({
        ok: false,
        status: 400,
        text: async () => "invalid payload",
      });

      await processSyncQueue(storage, auth, "https://api.test");

      const mine = storage.getCachedWorkoutsList("test-user", "mine");
      expect(mine?.workouts.map((w) => w.id)).toEqual(["w-server-1"]);
      expect(mine?.quota).toEqual({ used: 1, limit: 3 });
    });
  });

  it("keeps 401 retryable (transient auth blip), not permanently_failed", async () => {
    storage.enqueueMutation({
      entityType: "workout",
      entityId: "w1",
      operation: "create",
      payload: { name: "Push" },
      endpoint: "/workouts",
      method: "POST",
    });
    mockFetch.mockResolvedValue({
      ok: false,
      status: 401,
      text: async () => "unauthorized",
    });

    await processSyncQueue(storage, auth, "https://api.test");

    expect(storage.getPendingMutations()).toHaveLength(1);
    expect(storage.getPendingMutations()[0].status).toBe("failed");
    expect(storage.getFailedExhaustedEntries()).toHaveLength(0);
    expect(captureSyncFailure).not.toHaveBeenCalled();
  });

  it("swaps a queued log's local recipeId when the recipe create flushes, so the log hits the real recipe", async () => {
    // Offline batch: a recipe create + a log referencing its local id are both
    // queued. FIFO: the recipe create flushes first and swaps the log's ref.
    storage.enqueueMutation({
      entityType: "recipe",
      entityId: "local-r1",
      operation: "create",
      payload: { name: "Curry", servings: 4 },
      endpoint: "/recipes",
      method: "POST",
    });
    storage.enqueueMutation({
      entityType: "nutrition_entry",
      entityId: "local-e1",
      operation: "create",
      payload: { recipeId: "local-r1", mealSlot: "dinner", servings: 1 },
      endpoint: "/nutrition/entries",
      method: "POST",
    });

    const sentRecipeIds: unknown[] = [];
    mockFetch.mockImplementation(async (url: string, opts) => {
      const body = JSON.parse((opts as { body: string }).body);
      if (url.endsWith("/recipes")) {
        return { ok: true, json: async () => ({ data: { id: "srv-r1" } }) };
      }
      // The log (now in a batch): capture whatever recipeId it carried — must
      // be the swapped server id, never the local one, or the server would 404.
      for (const e of body.entries) sentRecipeIds.push(e.recipeId);
      return batchReply("srv-e1")(url, opts as { body: string });
    });

    const result = await processSyncQueue(storage, auth, "https://api.test");

    expect(result.succeeded).toBe(2);
    expect(sentRecipeIds).toEqual(["srv-r1"]);
    expect(storage.getPendingMutations()).toHaveLength(0);
    expect(storage.getFailedExhaustedEntries()).toHaveLength(0);
  });

  it("keeps a 4xx on a log still referencing an unsynced local recipe id RETRYABLE (deferred), not permanently_failed", async () => {
    // The recipe create hasn't succeeded yet (e.g. it failed this drain), so
    // the log still points at the local id and 404s — that's deferred, not a
    // permanent failure, so the next drain (after the swap lands) can succeed.
    storage.enqueueMutation({
      entityType: "nutrition_entry",
      entityId: "local-e1",
      operation: "create",
      payload: { recipeId: "local-r1", mealSlot: "dinner", servings: 1 },
      endpoint: "/nutrition/entries",
      method: "POST",
    });
    mockFetch.mockResolvedValue({
      ok: false,
      status: 400,
      text: async () => "recipe_not_found",
    });

    await processSyncQueue(storage, auth, "https://api.test");

    const pending = storage.getPendingMutations();
    expect(pending).toHaveLength(1);
    expect(pending[0].status).toBe("failed");
    expect(storage.getFailedExhaustedEntries()).toHaveLength(0);
    expect(captureSyncFailure).not.toHaveBeenCalled();
  });

  it("keeps 429 (and other transient statuses) on the retryable path", async () => {
    storage.enqueueMutation({
      entityType: "nutrition_entry",
      entityId: "local-e2",
      operation: "create",
      payload: { foodId: "f1", mealSlot: "lunch", servings: 1 },
      endpoint: "/nutrition/entries",
      method: "POST",
    });
    mockFetch.mockResolvedValue({
      ok: false,
      status: 429,
      text: async () => "rate limited",
    });

    await processSyncQueue(storage, auth, "https://api.test");

    // Still retryable: back in the pending pool with a burned retry, NOT
    // permanently_failed, and no premature terminal report.
    expect(storage.getPendingMutations()).toHaveLength(1);
    expect(storage.getPendingMutations()[0].status).toBe("failed");
    expect(storage.getFailedExhaustedEntries()).toHaveLength(0);
    expect(captureSyncFailure).not.toHaveBeenCalled();
  });

  it("resetFailedEntries reopens a permanently_failed entry so a fix can resurrect it", async () => {
    storage.enqueueMutation({
      entityType: "nutrition_entry",
      entityId: "local-e3",
      operation: "create",
      payload: { recipeId: "r1", mealSlot: "dinner", servings: 1 },
      endpoint: "/nutrition/entries",
      method: "POST",
    });
    const id = storage.getPendingMutations()[0].id;
    // The batch is refused, so the log falls back to a single send, which is
    // refused too.
    mockFetch.mockResolvedValue({
      ok: false,
      status: 400,
      text: async () => "bad",
    });
    await processSyncQueue(storage, auth, "https://api.test");
    expect(storage.getFailedExhaustedEntries()[0].status).toBe(
      "permanently_failed",
    );

    // Simulate the Retry CTA after an app/server fix — now the POST succeeds.
    storage.resetFailedEntries([id]);
    mockFetch.mockImplementationOnce(batchReply("e3"));
    const result = await processSyncQueue(storage, auth, "https://api.test");
    expect(result.succeeded).toBe(1);
    expect(storage.getFailedExhaustedEntries()).toHaveLength(0);
  });

  it("swaps a local workout id to the server id when its create flushes", async () => {
    const localWorkoutId = "local-1784398059991-45kx3l";
    const serverWorkoutId = "11111111-1111-4111-8111-111111111111";
    storage.enqueueMutation({
      entityType: "workout",
      entityId: localWorkoutId,
      operation: "create",
      payload: { name: "Leg Day" },
      endpoint: "/workouts",
      method: "POST",
    });
    const swapSpy = jest.spyOn(storage, "swapLocalWorkoutId");

    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: { id: serverWorkoutId } }),
    });

    const result = await processSyncQueue(storage, auth, "https://api.test");
    expect(result.succeeded).toBe(1);
    expect(swapSpy).toHaveBeenCalledWith(localWorkoutId, serverWorkoutId);
  });

  it("re-points a queued session record's workoutId after the workout create flushes", async () => {
    // The real-world stuck-session bug: a workout created offline (local id) and
    // a session recorded against it before the create synced. Both are queued;
    // the session payload froze the local workoutId at enqueue time.
    const localWorkoutId = "local-1784398059991-45kx3l";
    const serverWorkoutId = "22222222-2222-4222-8222-222222222222";
    storage.enqueueMutation({
      entityType: "workout",
      entityId: localWorkoutId,
      operation: "create",
      payload: { name: "Leg Day" },
      endpoint: "/workouts",
      method: "POST",
    });
    storage.enqueueMutation({
      entityType: "session",
      entityId: "local-sess-1",
      operation: "create",
      payload: {
        clientSessionId: "local-sess-1",
        workoutId: localWorkoutId,
        name: "Leg Day",
      },
      endpoint: "/sessions/record",
      method: "POST",
    });

    // Only flush the workout create this drain (the session's snapshot payload
    // is corrected in storage; it sends the server id on the next drain — same
    // eventual-consistency contract as the exercise/nutrition swaps).
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: { id: serverWorkoutId } }),
    });
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      text: async () => "workout not yet reconciled",
    });
    await processSyncQueue(storage, auth, "https://api.test");

    // The queued session record now carries the SERVER workout id.
    const sessionEntry = storage
      .getPendingMutations()
      .find((e) => e.entityType === "session");
    expect(sessionEntry).toBeDefined();
    expect(JSON.parse(sessionEntry!.payload).workoutId).toBe(serverWorkoutId);
  });

  it("does not swap when the workout create response omits an id", async () => {
    storage.enqueueMutation({
      entityType: "workout",
      entityId: "local-x",
      operation: "create",
      payload: { name: "x" },
      endpoint: "/workouts",
      method: "POST",
    });
    const swapSpy = jest.spyOn(storage, "swapLocalWorkoutId");
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: {} }),
    });

    const result = await processSyncQueue(storage, auth, "https://api.test");
    expect(result.succeeded).toBe(1);
    expect(swapSpy).not.toHaveBeenCalled();
  });

  it("tolerates an unparseable workout create response (id-swap is best-effort)", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    storage.enqueueMutation({
      entityType: "workout",
      entityId: "local-y",
      operation: "create",
      payload: { name: "y" },
      endpoint: "/workouts",
      method: "POST",
    });
    const swapSpy = jest.spyOn(storage, "swapLocalWorkoutId");
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => {
        throw new Error("not json");
      },
    });

    const result = await processSyncQueue(storage, auth, "https://api.test");
    // The create still succeeded server-side, so the entry completes; only the
    // best-effort swap was skipped.
    expect(result.succeeded).toBe(1);
    expect(swapSpy).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("resets the preferences cache to the server's merged column on flush", async () => {
    // optimistic value pre-flush
    storage.cacheNotificationPreferences({ goal_milestone: false });
    storage.enqueueMutation({
      entityType: "notification-preferences",
      operation: "update",
      payload: { goal_milestone: false },
      endpoint: "/notifications/preferences",
      method: "POST",
    });

    // server echoes the FULL merged column (RETURNING), reconciled
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        data: { goal_milestone: false, workout_assigned: true },
      }),
    });

    const result = await processSyncQueue(storage, auth, "https://api.test");
    expect(result.succeeded).toBe(1);
    expect(storage.getCachedNotificationPreferences()).toEqual({
      goal_milestone: false,
      workout_assigned: true,
    });
  });

  it("does not clobber a still-queued toggle when an earlier one flushes (Inspector #13)", async () => {
    // Two separate toggles queued (simulating one made while the first was
    // mid-flush, so they didn't coalesce). Optimistic cache has both.
    storage.cacheNotificationPreferences({
      workout_assigned: false,
      goal_milestone: false,
    });
    storage.enqueueMutation({
      entityType: "notification-preferences",
      operation: "update",
      payload: { workout_assigned: false },
      endpoint: "/notifications/preferences",
      method: "POST",
    });
    storage.enqueueMutation({
      entityType: "notification-preferences",
      operation: "update",
      payload: { goal_milestone: false },
      endpoint: "/notifications/preferences",
      method: "POST",
    });

    // Only the FIRST POST gets a response; its merged column doesn't yet
    // reflect the second toggle (still queued).
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: { workout_assigned: false } }),
    });

    await processSyncQueue(storage, auth, "https://api.test");

    // The second toggle's optimistic value survives the first's capture.
    expect(storage.getCachedNotificationPreferences()).toMatchObject({
      workout_assigned: false,
      goal_milestone: false,
    });
  });

  it("keeps the optimistic preferences value when the response carries no data", async () => {
    storage.cacheNotificationPreferences({ goal_milestone: false });
    storage.enqueueMutation({
      entityType: "notification-preferences",
      operation: "update",
      payload: { goal_milestone: false },
      endpoint: "/notifications/preferences",
      method: "POST",
    });

    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({}), // no `data` key
    });

    const result = await processSyncQueue(storage, auth, "https://api.test");
    expect(result.succeeded).toBe(1);
    expect(storage.getCachedNotificationPreferences()).toEqual({
      goal_milestone: false,
    });
  });

  it("keeps the optimistic preferences value if the response capture fails", async () => {
    storage.cacheNotificationPreferences({ goal_milestone: false });
    storage.enqueueMutation({
      entityType: "notification-preferences",
      operation: "update",
      payload: { goal_milestone: false },
      endpoint: "/notifications/preferences",
      method: "POST",
    });

    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => {
        throw new Error("not json");
      },
    });

    const result = await processSyncQueue(storage, auth, "https://api.test");
    // POST succeeded → entry completes; cache keeps its optimistic value
    expect(result.succeeded).toBe(1);
    expect(storage.getCachedNotificationPreferences()).toEqual({
      goal_milestone: false,
    });
  });

  // ─── Mealprint preferences (spec-26 T-0.6) ────────────────────────────────

  const MEALPRINT_ROW: MealprintPreferences = {
    userId: "user-1",
    dietaryPatterns: ["vegan"],
    avoidAllergens: ["peanuts"],
    avoidFoods: ["olives"],
    likedFoods: ["tofu"],
    mealsPerDay: 4,
    effortLevel: "balanced",
    locale: "en-GB",
    updatedAt: "2026-08-03T12:00:00.000Z",
    isDefault: false,
  };

  function queueMealprintWrite(overrides: Record<string, unknown> = {}) {
    storage.enqueueMutation({
      entityType: "nutrition_preferences",
      entityId: "user-1",
      operation: "update",
      payload: { mealsPerDay: 4, ...overrides },
      endpoint: "/nutrition/preferences",
      method: "PUT",
    });
  }

  it("adopts the server's NORMALISED preferences row on flush", async () => {
    // The handler lowercases and accent-strips the free-text lists on write, so the
    // response is not byte-identical to the submitted body — and those strings are
    // matched against candidate names at generation time, so the device must not
    // keep disagreeing with the server about them.
    storage.cacheMealprintPreferences("user-1", {
      ...MEALPRINT_ROW,
      avoidFoods: ["Olives"],
    });
    queueMealprintWrite();
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: MEALPRINT_ROW }),
    });

    const result = await processSyncQueue(storage, auth, "https://api.test");
    expect(result.succeeded).toBe(1);
    expect(storage.getCachedMealprintPreferences("user-1")?.avoidFoods).toEqual(
      ["olives"],
    );
  });

  it("does NOT clobber a still-queued preferences write when an earlier one flushes", async () => {
    // Each write is a full replacement, so adopting THIS response would revert the
    // optimistic state of the later edit — the user would watch their newest change
    // disappear until that entry flushed too.
    storage.cacheMealprintPreferences("user-1", {
      ...MEALPRINT_ROW,
      mealsPerDay: 6,
    });
    queueMealprintWrite({ mealsPerDay: 4 });
    queueMealprintWrite({ mealsPerDay: 6 });

    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: { ...MEALPRINT_ROW, mealsPerDay: 4 } }),
    });

    await processSyncQueue(storage, auth, "https://api.test");
    expect(storage.getCachedMealprintPreferences("user-1")?.mealsPerDay).toBe(
      6,
    );
  });

  it("⚠ REFUSES a body that is not a preferences row, rather than poisoning the cache", async () => {
    // An unreadable echo replacing a good row with one whose arrays are undefined
    // makes `summarisePreferences` throw on `.filter` — the Fuel Targets screen
    // would crash rather than degrade. The optimistic row is already correct.
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    storage.cacheMealprintPreferences("user-1", MEALPRINT_ROW);
    queueMealprintWrite();
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: {} }),
    });

    const result = await processSyncQueue(storage, auth, "https://api.test");
    expect(result.succeeded).toBe(1);
    expect(storage.getCachedMealprintPreferences("user-1")).toEqual(
      MEALPRINT_ROW,
    );
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("refuses a NON-OBJECT body too, not just an object missing fields", async () => {
    // `data: null` and `data: "ok"` reach the same guard by a different branch —
    // and a `typeof value !== "object"` check that is never exercised is exactly
    // the kind of guard that gets "simplified" away later.
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    for (const data of [null, "ok", 42]) {
      storage.cacheMealprintPreferences("user-1", MEALPRINT_ROW);
      queueMealprintWrite();
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data }),
      });
      await processSyncQueue(storage, auth, "https://api.test");
      expect(storage.getCachedMealprintPreferences("user-1")).toEqual(
        MEALPRINT_ROW,
      );
    }
    warn.mockRestore();
  });

  it("keeps the optimistic row when the response body cannot be parsed", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    storage.cacheMealprintPreferences("user-1", MEALPRINT_ROW);
    queueMealprintWrite();
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => {
        throw new Error("not json");
      },
    });

    const result = await processSyncQueue(storage, auth, "https://api.test");
    // The PUT succeeded server-side, so the entry still completes.
    expect(result.succeeded).toBe(1);
    expect(storage.getCachedMealprintPreferences("user-1")).toEqual(
      MEALPRINT_ROW,
    );
    warn.mockRestore();
  });

  it("swaps a custom exercise's local id to the server id on create success", async () => {
    storage.saveCustomExercise(customExercise("local-abc"));
    storage.enqueueMutation({
      entityType: "exercise",
      entityId: "local-abc",
      operation: "create",
      payload: { name: "My Lift" },
      endpoint: "/exercises",
      method: "POST",
    });

    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: { id: "server-xyz" } }),
    });

    const result = await processSyncQueue(storage, auth, "https://api.test");
    expect(result.succeeded).toBe(1);

    // The optimistic local row is re-keyed to the server id, so a later edit
    // PATCHes the real resource instead of 404ing on /exercises/local-abc.
    expect(storage.getCachedExercise("local-abc")).toBeNull();
    expect(storage.getCachedExercise("server-xyz")?.id).toBe("server-xyz");
  });

  it("completes the create even if the response carries no usable id (no swap, no throw)", async () => {
    storage.saveCustomExercise(customExercise("local-def"));
    storage.enqueueMutation({
      entityType: "exercise",
      entityId: "local-def",
      operation: "create",
      payload: { name: "My Lift" },
      endpoint: "/exercises",
      method: "POST",
    });

    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => {
        throw new Error("not JSON");
      },
    });

    const result = await processSyncQueue(storage, auth, "https://api.test");
    expect(result.succeeded).toBe(1);
    // No id to swap to → the local row is left intact for the next refresh.
    expect(storage.getCachedExercise("local-def")?.id).toBe("local-def");
  });

  it("swaps a nutrition entry's local id on create success: re-keys the cached day + re-points a queued delete (in-flight-create race)", async () => {
    const date = "2026-06-10";
    const localId = "local-nabc";
    const serverId = "server-nxyz";
    storage.cacheFuelToday("u1", date, {
      date,
      targets: null,
      consumed: { kcal: 90, proteinG: 1, carbsG: 23, fatG: 0, waterCups: 0 },
      remainingKcal: 0,
      entriesBySlot: {
        breakfast: [
          {
            id: localId,
            userId: "u1",
            foodId: null,
            recipeId: null,
            mealId: null,
            mealSlot: "breakfast",
            servings: 1,
            kcal: 90,
            proteinG: 1,
            carbsG: 23,
            fatG: 0,
            loggedAt: `${date}T12:00:00.000Z`,
            loggedByUserId: null,
            aiEstimated: false,
            aiConfidence: null,
            customName: "Banana",
          },
        ],
        lunch: [],
        snack: [],
        dinner: [],
      },
    });
    storage.enqueueMutation({
      entityType: "nutrition_entry",
      entityId: localId,
      operation: "create",
      payload: { customName: "Banana" },
      endpoint: "/nutrition/entries",
      method: "POST",
    });
    // A swipe-delete queued against the local id while the create was in flight.
    storage.enqueueMutation({
      entityType: "nutrition_entry",
      entityId: localId,
      operation: "delete",
      payload: {},
      endpoint: `/nutrition/entries/${localId}`,
      method: "DELETE",
    });

    mockFetch
      .mockImplementationOnce(batchReply(serverId))
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { id: serverId, deleted: true } }),
      });

    const result = await processSyncQueue(storage, auth, "https://api.test");
    expect(result.succeeded).toBe(2);
    // The cached entry is re-keyed to the server id…
    expect(
      storage.getCachedFuelToday("u1", date)?.entriesBySlot.breakfast[0]?.id,
    ).toBe(serverId);
    // …and the queued DELETE is re-pointed to the REAL id, never the doomed
    // local one. NOTE: this drain sends the DELETE to serverId because the
    // in-memory adapter's getPendingMutations returns live object references, so
    // the swap's endpoint rewrite is seen by the already-snapshotted entry. In
    // production (SQLite returns fresh row copies) a same-drain DELETE would 404
    // once against the local id, but the swap has ALREADY corrected the DB row's
    // endpoint, so the next drain retries against serverId and succeeds — no
    // permanent orphan either way. This asserts the swap re-points the queued
    // mutation + re-keys the cache; the cross-drain self-heal is inherent.
    expect(mockFetch).toHaveBeenCalledWith(
      `https://api.test/nutrition/entries/${serverId}`,
      expect.objectContaining({ method: "DELETE" }),
    );
    expect(mockFetch).not.toHaveBeenCalledWith(
      `https://api.test/nutrition/entries/${localId}`,
      expect.anything(),
    );
  });

  it("does not swap when the create response omits a server id", async () => {
    storage.saveCustomExercise(customExercise("local-ghi"));
    storage.enqueueMutation({
      entityType: "exercise",
      entityId: "local-ghi",
      operation: "create",
      payload: { name: "My Lift" },
      endpoint: "/exercises",
      method: "POST",
    });

    // Well-formed JSON, but no data.id — nothing to swap to.
    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({}) });

    const result = await processSyncQueue(storage, auth, "https://api.test");
    expect(result.succeeded).toBe(1);
    expect(storage.getCachedExercise("local-ghi")?.id).toBe("local-ghi");
  });

  it("does not swap a non-create exercise mutation (e.g. an edit PATCH)", async () => {
    storage.saveCustomExercise(customExercise("server-1", "Renamed"));
    storage.enqueueMutation({
      entityType: "exercise",
      entityId: "server-1",
      operation: "update",
      payload: { name: "Renamed" },
      endpoint: "/exercises/server-1",
      method: "PATCH",
    });

    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: { id: "server-1" } }),
    });

    const result = await processSyncQueue(storage, auth, "https://api.test");
    expect(result.succeeded).toBe(1);
    // Row untouched — the create-only swap branch must not fire for a PATCH.
    expect(storage.getCachedExercise("server-1")?.name).toBe("Renamed");
  });

  it("marks failed mutations and increments retry count", async () => {
    storage.enqueueMutation({
      entityType: "workout",
      entityId: "w1",
      operation: "create",
      payload: {},
      endpoint: "/workouts",
      method: "POST",
    });

    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      text: async () => "Internal Server Error",
    });

    const result = await processSyncQueue(storage, auth, "https://api.test");
    expect(result).toEqual({
      processed: 1,
      succeeded: 0,
      failed: 1,
      blocked: 0,
    });

    const stats = storage.getSyncStats();
    expect(stats.failed).toBe(1);
  });

  it("sends auth token when available", async () => {
    await auth.signInWithEmail("test@example.com", "password");

    storage.enqueueMutation({
      entityType: "workout",
      entityId: "w1",
      operation: "update",
      payload: { name: "Pull Day" },
      endpoint: "/workouts/w1",
      method: "PATCH",
    });

    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({}) });

    await processSyncQueue(storage, auth, "https://api.test");

    expect(mockFetch).toHaveBeenCalledWith(
      "https://api.test/workouts/w1",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer test-token",
        }),
      }),
    );
  });

  it("does not send body for DELETE requests", async () => {
    storage.enqueueMutation({
      entityType: "workout",
      entityId: "w1",
      operation: "delete",
      payload: {},
      endpoint: "/workouts/w1",
      method: "DELETE",
    });

    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({}) });

    await processSyncQueue(storage, auth, "https://api.test");

    expect(mockFetch).toHaveBeenCalledWith(
      "https://api.test/workouts/w1",
      expect.objectContaining({ method: "DELETE", body: undefined }),
    );
  });

  it("processes multiple entries in FIFO order", async () => {
    storage.enqueueMutation({
      entityType: "workout",
      entityId: "w1",
      operation: "create",
      payload: { name: "First" },
      endpoint: "/workouts",
      method: "POST",
    });
    storage.enqueueMutation({
      entityType: "workout",
      entityId: "w2",
      operation: "create",
      payload: { name: "Second" },
      endpoint: "/workouts",
      method: "POST",
    });

    mockFetch
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) });

    const result = await processSyncQueue(storage, auth, "https://api.test");
    expect(result).toEqual({
      processed: 2,
      succeeded: 2,
      failed: 0,
      blocked: 0,
    });
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("fetches token per-entry (not once for all)", async () => {
    const getTokenSpy = jest.spyOn(auth, "getAccessToken");
    await auth.signInWithEmail("test@example.com", "password");

    storage.enqueueMutation({
      entityType: "workout",
      entityId: "w1",
      operation: "create",
      payload: {},
      endpoint: "/workouts",
      method: "POST",
    });
    storage.enqueueMutation({
      entityType: "workout",
      entityId: "w2",
      operation: "create",
      payload: {},
      endpoint: "/workouts",
      method: "POST",
    });

    mockFetch
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) });

    await processSyncQueue(storage, auth, "https://api.test");

    // Token should be fetched once per entry, not once globally
    expect(getTokenSpy).toHaveBeenCalledTimes(2);
    getTokenSpy.mockRestore();
  });

  it("asks for a finished workout's records in the language on screen (PER-246)", async () => {
    const send = async (endpoint: string) => {
      storage.enqueueMutation({
        entityType: "session",
        entityId: "local-1",
        operation: "create",
        payload: { status: "completed" },
        endpoint,
        method: "POST",
      });
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { id: "server-1" } }),
      });
      await processSyncQueue(storage, auth, "https://api.test");
      return mockFetch.mock.calls.at(-1)![0];
    };
    expect(await send("/sessions/record")).toBe(
      "https://api.test/sessions/record",
    );
    setCurrentLanguage("de");
    try {
      expect(await send("/sessions/record")).toBe(
        "https://api.test/sessions/record?lang=de",
      );
      expect(await send("/other")).toBe("https://api.test/other");
    } finally {
      setCurrentLanguage("en");
    }
  });

  it("captures POST /sessions/record response into the record-response cache slot (M3 Phase 3b cache-and-subscribe)", async () => {
    // Sign in so auth.getSession() returns a userId; the cache slot
    // is keyed by userId (single-active-session invariant).
    await auth.signInWithEmail("user-1@example.com", "password");
    const session = await auth.getSession();
    if (!session.ok || !session.value) throw new Error("seed failed");
    const userId = session.value.userId;

    storage.enqueueMutation({
      entityType: "session",
      entityId: "local-1",
      operation: "create",
      payload: { status: "completed" },
      endpoint: "/sessions/record",
      method: "POST",
    });

    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        data: {
          id: "server-1",
          personalRecords: [
            {
              exerciseId: "ex-bench",
              exerciseName: "Bench Press",
              recordType: "1rm",
              newValue: 137.4,
              previousValue: 120,
              setId: "set-1",
            },
          ],
          workoutsThisMonth: 12,
        },
      }),
    });

    const result = await processSyncQueue(storage, auth, "https://api.test");
    expect(result).toEqual({
      processed: 1,
      succeeded: 1,
      failed: 0,
      blocked: 0,
    });

    // Cache slot populated with the augmented response.
    const cached = storage.getRecordResponse(userId);
    expect(cached).not.toBeNull();
    expect(cached?.localSessionId).toBe("local-1");
    expect(cached?.workoutsThisMonth).toBe(12);
    expect(cached?.personalRecords).toHaveLength(1);
    expect(cached?.personalRecords[0]?.previousValue).toBe(120);
    expect(cached?.personalRecords[0]?.newValue).toBe(137.4);
  });

  it("moves the finished workout's training log to its server id so its records match (PER-141, Inspector Brad #541)", async () => {
    await auth.signInWithEmail("user-1@example.com", "password");
    const session = await auth.getSession();
    if (!session.ok || !session.value) throw new Error("seed failed");
    const userId = session.value.userId;
    storage.saveTrainingLogEntry(userId, {
      id: "local-1",
      userId,
      workoutId: null,
      name: "Upper A",
      status: "completed",
      startedAt: "2026-10-26T07:10:00.000Z",
      completedAt: "2026-10-26T08:10:00.000Z",
      notes: null,
      exercises: [],
    });
    storage.enqueueMutation({
      entityType: "session",
      entityId: "local-1",
      operation: "create",
      payload: { status: "completed" },
      endpoint: "/sessions/record",
      method: "POST",
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        data: { id: "server-1", personalRecords: [], workoutsThisMonth: 3 },
      }),
    });

    await processSyncQueue(storage, auth, "https://api.test");

    expect(storage.getTrainingLogEntry(userId, "local-1")).toBeNull();
    expect(storage.getTrainingLogEntry(userId, "server-1")?.name).toBe(
      "Upper A",
    );
  });

  it("caches workoutsThisMonth=null (not 0) when the server response omits or nulls the field (Inspector Brad PR #62 regression)", async () => {
    // The medium-severity "fabricated zero" bug: pre-fix, `?? 0`
    // landed a literal 0 in the cache when the field was missing.
    // The Summary screen would then render "You've completed 0
    // workouts this month" immediately after the user finished a
    // workout. Post-fix, missing/null fields stay null in the cache
    // so the presenter falls back to the em-dash + "Keep the
    // momentum going!" subtitle, exactly as it does pre-server.
    await auth.signInWithEmail("user-1@example.com", "password");
    const session = await auth.getSession();
    if (!session.ok || !session.value) throw new Error("seed failed");
    const userId = session.value.userId;

    storage.enqueueMutation({
      entityType: "session",
      entityId: "local-1",
      operation: "create",
      payload: {},
      endpoint: "/sessions/record",
      method: "POST",
    });

    // Response body OMITS workoutsThisMonth entirely — simulates
    // a deploy skew where the backend hasn't rolled out the field
    // yet, or a partial response-shape regression.
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        data: {
          id: "server-1",
          personalRecords: [],
          // workoutsThisMonth intentionally absent.
        },
      }),
    });

    await processSyncQueue(storage, auth, "https://api.test");
    expect(storage.getRecordResponse(userId)?.workoutsThisMonth).toBeNull();

    // Same expectation when the field is present but null.
    storage.enqueueMutation({
      entityType: "session",
      entityId: "local-2",
      operation: "create",
      payload: {},
      endpoint: "/sessions/record",
      method: "POST",
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        data: {
          id: "server-2",
          personalRecords: [],
          workoutsThisMonth: null,
        },
      }),
    });
    await processSyncQueue(storage, auth, "https://api.test");
    expect(storage.getRecordResponse(userId)?.workoutsThisMonth).toBeNull();
  });

  it("does NOT touch the record-response cache for unrelated endpoints (workouts, sets, etc.)", async () => {
    await auth.signInWithEmail("user-1@example.com", "password");
    const session = await auth.getSession();
    const userId = session.ok && session.value ? session.value.userId : "";

    storage.enqueueMutation({
      entityType: "workout",
      entityId: "w-1",
      operation: "create",
      payload: { name: "Push Day" },
      endpoint: "/workouts",
      method: "POST",
    });

    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: { id: "w-1" } }),
    });

    await processSyncQueue(storage, auth, "https://api.test");
    expect(storage.getRecordResponse(userId)).toBeNull();
  });

  it("swallows a malformed /sessions/record response body without failing the queue entry", async () => {
    // The mutation already succeeded server-side (response.ok was
    // true); we just couldn't parse the body. Don't fail the queue
    // entry — the Summary screen falls back to local prediction.
    const warnSpy = jest
      .spyOn(console, "warn")
      .mockImplementation(() => undefined);

    await auth.signInWithEmail("user-1@example.com", "password");
    storage.enqueueMutation({
      entityType: "session",
      entityId: "local-1",
      operation: "create",
      payload: { status: "completed" },
      endpoint: "/sessions/record",
      method: "POST",
    });

    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => {
        throw new Error("invalid JSON");
      },
    });

    const result = await processSyncQueue(storage, auth, "https://api.test");
    // Queue entry still marked completed — server accepted the POST.
    expect(result).toEqual({
      processed: 1,
      succeeded: 1,
      failed: 0,
      blocked: 0,
    });
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("[sync] /sessions/record"),
      expect.any(Error),
    );
    warnSpy.mockRestore();
  });

  it("skips entries another concurrent drain has already claimed (Inspector Brad PR #62 race fix)", async () => {
    // Two drains race for the same queue. Drain A claims and is
    // mid-fetch when Drain B picks up the same entries from its
    // own `getPendingMutations()` snapshot. With the row-conditional
    // `markMutationInFlight`, Drain B's claim returns false, the
    // entry is skipped, and the POST fires exactly once. Pre-fix,
    // the unconditional UPDATE let both drains process the same
    // entry → duplicate POSTs → duplicate session rows server-side
    // (`recordSession` has no idempotency key).
    storage.enqueueMutation({
      entityType: "workout",
      entityId: "w-1",
      operation: "create",
      payload: { name: "Push Day" },
      endpoint: "/workouts",
      method: "POST",
    });

    // Simulate Drain A having already claimed the entry — we just
    // flip its status manually rather than racing two real drains
    // (deterministic + faster).
    const entries = storage.getPendingMutations();
    expect(entries).toHaveLength(1);
    const claimed = storage.markMutationInFlight(entries[0].id);
    expect(claimed).toBe(true);
    // Second claim of the SAME entry must return false — this is
    // what stops Drain B from re-firing the POST.
    expect(storage.markMutationInFlight(entries[0].id)).toBe(false);

    // Drain B runs now and must NOT fire a fetch for the
    // already-claimed entry.
    const result = await processSyncQueue(storage, auth, "https://api.test");
    expect(mockFetch).not.toHaveBeenCalled();
    // Drain B's processed count reflects entries IT owned — 0
    // here, since Drain A owns the only entry.
    expect(result).toEqual({
      processed: 0,
      succeeded: 0,
      failed: 0,
      blocked: 0,
    });
  });

  it("a claimed-then-failed entry can be re-claimed on the next drain (retry path stays open)", async () => {
    // The conditional claim allows `pending` OR `failed` — so a
    // first drain that fails the fetch leaves the entry in a
    // re-claimable state for the next drain. Without `failed` in
    // the WHERE clause, retries would be silently stuck in_flight
    // forever.
    storage.enqueueMutation({
      entityType: "workout",
      entityId: "w-1",
      operation: "create",
      payload: {},
      endpoint: "/workouts",
      method: "POST",
    });

    mockFetch
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        text: async () => "Internal Server Error",
      })
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) });

    const first = await processSyncQueue(storage, auth, "https://api.test");
    expect(first).toEqual({
      processed: 1,
      succeeded: 0,
      failed: 1,
      blocked: 0,
    });

    // Entry is now `failed` — second drain must pick it up again.
    const second = await processSyncQueue(
      storage,
      auth,
      "https://api.test",
      AFTER_BACKOFF,
    );
    expect(second).toEqual({
      processed: 1,
      succeeded: 1,
      failed: 0,
      blocked: 0,
    });
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  // -- M10.6: 402 + ENTITLEMENT_DENIED handling --

  it("marks entries blocked_entitlement on 402 + ENTITLEMENT_DENIED and continues the drain (AC 12.1)", async () => {
    // Two entries — first hits 402 with a structured entitlement body,
    // second succeeds. The blocked entry must not abort the loop; the
    // second POST must still fire and land.
    storage.enqueueMutation({
      entityType: "workout",
      entityId: "w-blocked",
      operation: "create",
      payload: { name: "Over-limit workout" },
      endpoint: "/workouts",
      method: "POST",
    });
    storage.enqueueMutation({
      entityType: "session",
      entityId: "s-ok",
      operation: "update",
      payload: { status: "completed" },
      endpoint: "/sessions/s-ok",
      method: "PATCH",
    });

    mockFetch
      .mockResolvedValueOnce({
        ok: false,
        status: 402,
        text: async () =>
          JSON.stringify({
            code: "ENTITLEMENT_DENIED",
            error: "Subscription does not include this feature",
            feature: "create_workout",
            current_tier: "premium",
            upgrade_to: "premium",
            upgrade_price_monthly: 12.99,
          }),
      })
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) });

    const result = await processSyncQueue(storage, auth, "https://api.test");
    expect(result).toEqual({
      processed: 2,
      succeeded: 1,
      failed: 0,
      blocked: 1,
    });

    // The blocked entry now sits in `blocked_entitlement` with its
    // verdict captured. It is NOT in `getPendingMutations` — the
    // worker won't retry on the next drain.
    const blockedEntries = storage.getBlockedEntries();
    expect(blockedEntries).toHaveLength(1);
    expect(blockedEntries[0].entityId).toBe("w-blocked");
    expect(blockedEntries[0].entitlementVerdict).toEqual(
      expect.objectContaining({
        feature: "create_workout",
        currentTier: "premium",
        upgradeTo: "premium",
        upgradePriceMonthly: 12.99,
        blockedAt: expect.any(String),
      }),
    );
    expect(storage.getPendingMutations()).toHaveLength(0);
    expect(storage.getSyncStats().blocked).toBe(1);
  });

  it("carries the wire body's `reason` onto the captured verdict (server backstop for the over-limit RECORD lock)", async () => {
    // A record against an owned template synced while the client-side gate
    // was stale — the server's `evaluateWorkoutTotalCapLock` 402 backstop
    // fires. `reason: 'workout_limit_exceeded'` on the captured verdict is
    // what lets `SyncBlockedBannerMount` route to the dedicated resolution
    // screen instead of the generic blocked-entries list.
    storage.enqueueMutation({
      entityType: "session",
      entityId: "s-over-limit",
      operation: "create",
      payload: { status: "completed" },
      endpoint: "/sessions/record",
      method: "POST",
    });

    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 402,
      text: async () =>
        JSON.stringify({
          code: "ENTITLEMENT_DENIED",
          error: "Subscription does not include this feature",
          feature: "create_workout",
          reason: "workout_limit_exceeded",
          current_tier: "free",
          upgrade_to: "premium",
          upgrade_price_monthly: 12.99,
        }),
    });

    await processSyncQueue(storage, auth, "https://api.test");

    const blockedEntries = storage.getBlockedEntries();
    expect(blockedEntries).toHaveLength(1);
    expect(blockedEntries[0].entitlementVerdict).toEqual(
      expect.objectContaining({
        feature: "create_workout",
        reason: "workout_limit_exceeded",
        currentTier: "free",
        upgradeTo: "premium",
        upgradePriceMonthly: 12.99,
      }),
    );
  });

  it("falls through to the generic failed path on 402 with a malformed body (AC 12.6)", async () => {
    // 402 status BUT the body isn't a recognisable ENTITLEMENT_DENIED
    // envelope — we never fabricate a verdict from a partial parse.
    // Entry must end up in `failed`, not `blocked_entitlement`.
    storage.enqueueMutation({
      entityType: "workout",
      entityId: "w-1",
      operation: "create",
      payload: {},
      endpoint: "/workouts",
      method: "POST",
    });

    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 402,
      text: async () => "<html>Payment Required</html>",
    });

    const result = await processSyncQueue(storage, auth, "https://api.test");
    expect(result).toEqual({
      processed: 1,
      succeeded: 0,
      failed: 1,
      blocked: 0,
    });
    expect(storage.getBlockedEntries()).toHaveLength(0);
    expect(storage.getSyncStats().failed).toBe(1);
  });

  it("non-402 errors are never classified as blocked_entitlement (AC 12.6)", async () => {
    // 5xx → failed. Validation 400 → failed. None of them touch the
    // blocked pool.
    for (const status of [400, 500, 503]) {
      storage.enqueueMutation({
        entityType: "workout",
        operation: "create",
        payload: {},
        endpoint: "/workouts",
        method: "POST",
      });
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status,
        text: async () => `HTTP ${status}`,
      });
    }
    await processSyncQueue(storage, auth, "https://api.test");
    expect(storage.getBlockedEntries()).toHaveLength(0);
    expect(storage.getSyncStats().failed).toBeGreaterThan(0);
  });

  it("blocked entries are skipped on subsequent flushes (AC 12.2)", async () => {
    storage.enqueueMutation({
      entityType: "workout",
      operation: "create",
      payload: {},
      endpoint: "/workouts",
      method: "POST",
    });
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 402,
      text: async () =>
        JSON.stringify({
          code: "ENTITLEMENT_DENIED",
          feature: "create_workout",
          current_tier: "free",
          upgrade_to: "premium",
          upgrade_price_monthly: 4.99,
        }),
    });
    await processSyncQueue(storage, auth, "https://api.test");
    expect(storage.getSyncStats().blocked).toBe(1);

    // Second drain — must not see the blocked entry. fetch is not
    // called again.
    mockFetch.mockReset();
    const second = await processSyncQueue(
      storage,
      auth,
      "https://api.test",
      AFTER_BACKOFF,
    );
    expect(mockFetch).not.toHaveBeenCalled();
    expect(second).toEqual({
      processed: 0,
      succeeded: 0,
      failed: 0,
      blocked: 0,
    });
  });

  it("unblocked entry re-enters the queue and re-fires the POST (path is reversible)", async () => {
    storage.enqueueMutation({
      entityType: "workout",
      operation: "create",
      payload: {},
      endpoint: "/workouts",
      method: "POST",
    });
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 402,
      text: async () =>
        JSON.stringify({
          code: "ENTITLEMENT_DENIED",
          feature: "create_workout",
          current_tier: "premium",
          upgrade_to: "premium",
          upgrade_price_monthly: 12.99,
        }),
    });
    await processSyncQueue(storage, auth, "https://api.test");
    const blockedEntries = storage.getBlockedEntries();
    expect(blockedEntries).toHaveLength(1);

    storage.unblockEntries([blockedEntries[0].id]);
    expect(storage.getBlockedEntries()).toHaveLength(0);
    expect(storage.getPendingMutations()).toHaveLength(1);

    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({}) });
    const result = await processSyncQueue(storage, auth, "https://api.test");
    expect(result).toEqual({
      processed: 1,
      succeeded: 1,
      failed: 0,
      blocked: 0,
    });
  });

  it("18-habit-setup: a flushed SELF habit_config PUT swaps the optimistic local- goalId for the server one", async () => {
    // Optimistic first-enable wrote a local- goalId into the config cache.
    storage.upsertHabitConfig("u1", {
      category: "water",
      enabled: true,
      goalId: "local-abc",
      assignedByCoach: false,
      assignedByName: null,
      locked: false,
      targetValue: 2,
      unit: "l",
      period: "daily",
      completionRule: "value_gte",
      daysPerWeek: 5,
      tolerancePct: null,
      pending: null,
    });
    storage.enqueueMutation({
      entityType: "habit_config",
      entityId: "u1:water",
      operation: "update",
      payload: { targetValue: 2, daysPerWeek: 5 },
      endpoint: "/users/me/habits/water/config",
      method: "PUT",
    });

    // The PUT echoes the server config with the REAL goalId.
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        data: {
          category: "water",
          enabled: true,
          goalId: "server-goal-xyz",
          assignedByCoach: false,
          assignedByName: null,
          locked: false,
          targetValue: 2,
          unit: "l",
          period: "daily",
          completionRule: "value_gte",
          daysPerWeek: 5,
          tolerancePct: null,
          pending: null,
        },
      }),
    });

    await processSyncQueue(storage, auth, "https://api.test");

    const cached = storage.getHabitConfigs("u1");
    expect(cached).toHaveLength(1); // de-duped on category
    expect(cached[0].goalId).toBe("server-goal-xyz");
  });

  it("residual fix: airplane-mode configure-Water → tap today → drain swaps the local goalId onto the QUEUED completion POST + re-keys the cache", async () => {
    // Airplane mode: configure Water (offline first-enable → local- goalId),
    // then immediately tap today's grid cell — BOTH enqueue independently and
    // neither has drained yet.
    configureHabitCommand(
      { storage, userId: "u1", idFactory: () => "abc", now: () => now },
      { category: "water", targetValue: 2, daysPerWeek: 5 },
    );
    const localGoalId = storage.getHabitConfigs("u1")[0].goalId!;
    expect(localGoalId).toBe("local-abc");

    toggleHabitDayCommand(
      { storage, userId: "u1", idFactory: () => "def" },
      { goalId: localGoalId, day: "2026-06-10", done: true, value: 2 },
    );

    // Sanity: the completion cache + queue are seeded under the LOCAL id
    // before the drain runs.
    expect(
      storage.getCachedHabitCompletions("u1", { goalId: localGoalId }),
    ).toHaveLength(1);
    const preDrainQueue = storage.getPendingMutations();
    expect(preDrainQueue).toHaveLength(2); // config PUT + completion POST
    expect(
      (JSON.parse(preDrainQueue[1].payload) as { goalId: string }).goalId,
    ).toBe(localGoalId);

    // Connectivity restored: the drain flushes BOTH queued mutations, FIFO.
    // 1) the config PUT — echoes the server's real goalId.
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        data: {
          category: "water",
          enabled: true,
          goalId: "server-goal-water",
          assignedByCoach: false,
          assignedByName: null,
          locked: false,
          targetValue: 2,
          unit: "l",
          period: "daily",
          completionRule: "value_gte",
          daysPerWeek: 5,
          tolerancePct: null,
          pending: null,
        },
      }),
    });
    // 2) the completion POST — succeeds now that its payload carries the
    // real goalId (the config-PUT reconcile rewrote it in-flight).
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: { id: "completion-1" } }),
    });

    const result = await processSyncQueue(storage, auth, "https://api.test");
    expect(result).toEqual({
      processed: 2,
      succeeded: 2,
      failed: 0,
      blocked: 0,
    });

    // The completion POST that actually went out over the wire carried the
    // SERVER goalId, not the stale local one.
    const completionCall = mockFetch.mock.calls[1];
    expect(completionCall[0]).toBe("https://api.test/habit-completions");
    const sentBody = JSON.parse(
      (completionCall[1] as { body: string }).body,
    ) as { goalId: string };
    expect(sentBody.goalId).toBe("server-goal-water");

    // The cache row is re-keyed too — no stale row lingers under the local
    // id, and the real one is queryable by the server goalId.
    expect(
      storage.getCachedHabitCompletions("u1", { goalId: localGoalId }),
    ).toHaveLength(0);
    const rekeyed = storage.getCachedHabitCompletions("u1", {
      goalId: "server-goal-water",
    });
    expect(rekeyed).toHaveLength(1);
    expect(rekeyed[0].value).toBe(2);
  });

  it("residual fix: the reconcile also rewrites a queued DELETE's payload AND its query-string endpoint", async () => {
    configureHabitCommand(
      { storage, userId: "u1", idFactory: () => "abc", now: () => now },
      { category: "water", targetValue: 2, daysPerWeek: 5 },
    );
    const localGoalId = storage.getHabitConfigs("u1")[0].goalId!;

    // Tap on, then immediately tap off (un-toggle) before the drain — the
    // optimistic cache never sees the "on" state land, but the DELETE is
    // still queued (mirrors a fast double-tap while offline).
    toggleHabitDayCommand(
      { storage, userId: "u1", idFactory: () => "def" },
      { goalId: localGoalId, day: "2026-06-10", done: false },
    );

    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        data: {
          category: "water",
          enabled: true,
          goalId: "server-goal-water",
          assignedByCoach: false,
          assignedByName: null,
          locked: false,
          targetValue: 2,
          unit: "l",
          period: "daily",
          completionRule: "value_gte",
          daysPerWeek: 5,
          tolerancePct: null,
          pending: null,
        },
      }),
    });
    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({}) });

    await processSyncQueue(storage, auth, "https://api.test");

    const deleteCall = mockFetch.mock.calls[1];
    expect(deleteCall[0]).toBe(
      "https://api.test/habit-completions?goalId=server-goal-water&date=2026-06-10",
    );
  });

  it("18-habit-setup: a COACH habit_config PUT does NOT mutate any local config cache", async () => {
    storage.enqueueMutation({
      entityType: "habit_config",
      entityId: "client-9:water",
      operation: "update",
      payload: { targetValue: 2 },
      endpoint: "/trainers/me/clients/client-9/habits/water/config",
      method: "PUT",
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: { category: "water", goalId: "g" } }),
    });

    await processSyncQueue(storage, auth, "https://api.test");
    // The reconcile only fires for `/users/me/habits/...` (self); a coach write
    // targets the client's data, which the coach device never caches.
    expect(storage.getHabitConfigs("client-9")).toHaveLength(0);
  });

  // -- Exercise catalogue reference resolution --------------------------------
  //
  // The shipped 422: `POST /exercises` bodies carried muscle-group and equipment
  // ENUM MEMBERS where the API validates catalogue UUIDs. The drain now
  // translates them immediately before the send.

  const CHEST_ID = "3f2504e0-4f89-41d3-9a0c-0305e82c3311";
  const BARBELL_ID = "3f2504e0-4f89-41d3-9a0c-0305e82c3312";

  function seedCatalogue(): void {
    storage.cacheReferenceList("muscle_groups", [
      { id: CHEST_ID, name: "Chest", displayName: null },
    ]);
    storage.cacheReferenceList("equipment", [
      { id: BARBELL_ID, name: "Barbell", displayName: null },
    ]);
  }

  function enqueueExerciseCreate(): void {
    storage.enqueueMutation({
      entityType: "exercise",
      entityId: "local-1",
      operation: "create",
      payload: {
        name: "My Lift",
        primary_muscles: ["chest"],
        equipment_required: ["barbell"],
      },
      endpoint: "/exercises",
      method: "POST",
    });
  }

  it("resolves enum members to catalogue uuids in the sent body", async () => {
    seedCatalogue();
    enqueueExerciseCreate();
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: { id: "server-ex-1" } }),
    });

    const result = await processSyncQueue(storage, auth, "https://api.test");

    expect(result.succeeded).toBe(1);
    const sent = JSON.parse(mockFetch.mock.calls[0][1].body as string);
    expect(sent.primary_muscles).toEqual([CHEST_ID]);
    expect(sent.equipment_required).toEqual([BARBELL_ID]);
  });

  it("DEFERS (retryable) rather than sending when the catalogue is not cached", async () => {
    // No seedCatalogue(). Sending the enum-shaped body would 422, and a 422 is
    // classified permanent — which is exactly how the user's exercise got
    // stranded. It must stay retryable instead.
    enqueueExerciseCreate();

    const result = await processSyncQueue(storage, auth, "https://api.test");

    expect(mockFetch).not.toHaveBeenCalled();
    expect(result.failed).toBe(1);
    const pending = storage.getPendingMutations();
    expect(pending).toHaveLength(1);
    expect(pending[0].status).toBe("failed");
    expect(pending[0].errorMessage).toContain("muscle_groups");
  });

  it("sends successfully on the next drain once the catalogue arrives", async () => {
    enqueueExerciseCreate();
    await processSyncQueue(storage, auth, "https://api.test");
    expect(mockFetch).not.toHaveBeenCalled();

    seedCatalogue();
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: { id: "server-ex-1" } }),
    });
    // The deferral counted as a failure, so the entry carries a retry window.
    const result = await processSyncQueue(
      storage,
      auth,
      "https://api.test",
      AFTER_BACKOFF,
    );

    expect(result.succeeded).toBe(1);
    const sent = JSON.parse(mockFetch.mock.calls[0][1].body as string);
    expect(sent.primary_muscles).toEqual([CHEST_ID]);
  });

  it("defers an unmappable member instead of sending a shortened array", async () => {
    storage.cacheReferenceList("muscle_groups", [
      { id: CHEST_ID, name: "Chest", displayName: null },
    ]);
    // Catalogue present but missing the equipment row.
    storage.cacheReferenceList("equipment", [
      { id: BARBELL_ID, name: "Something Else", displayName: null },
    ]);
    enqueueExerciseCreate();

    const result = await processSyncQueue(storage, auth, "https://api.test");

    expect(mockFetch).not.toHaveBeenCalled();
    expect(result.failed).toBe(1);
    expect(storage.getPendingMutations()[0].errorMessage).toContain("barbell");
  });

  it("leaves a non-exercise payload byte-identical", async () => {
    // The verbatim-flush rule still holds for every other entity type.
    const payload = { name: "Leg Day", exercises: [] };
    storage.enqueueMutation({
      entityType: "workout",
      entityId: "local-w1",
      operation: "create",
      payload,
      endpoint: "/workouts",
      method: "POST",
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: { id: "server-w1" } }),
    });

    await processSyncQueue(storage, auth, "https://api.test");

    expect(mockFetch.mock.calls[0][1].body).toBe(JSON.stringify(payload));
  });

  it("passes a malformed stored payload through untouched", async () => {
    // Not our job to validate history; the server's rejection is the right
    // place for that to surface. Must not crash the drain.
    storage.enqueueMutation({
      entityType: "exercise",
      entityId: "local-bad",
      operation: "create",
      payload: "not json at all",
      endpoint: "/exercises",
      method: "POST",
    });
    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({}) });

    const result = await processSyncQueue(storage, auth, "https://api.test");
    expect(result.succeeded).toBe(1);
  });
});

// PER-83: shipped builds queued `POST /sessions/record` with `exercises: []`
// for a discarded empty Quick Workout. The server 422s that body every time, so
// the entry exhausted, sat in /sync-failed, and re-fired on every reconnect.
describe("unrecordable empty session records (PER-83)", () => {
  let storage: InMemoryStorageAdapter;
  let auth: InMemoryAuthAdapter;

  const emptyRecord = (clientSessionId: string) => ({
    clientSessionId,
    workoutId: null,
    name: "Quick Workout",
    startedAt: "2026-09-21T18:50:17.000Z",
    completedAt: "2026-09-21T18:50:31.000Z",
    status: "cancelled",
    totalDurationSeconds: 14,
    exercises: [],
  });

  const enqueueRecord = (
    entityId: string,
    payload: unknown,
    endpoint = "/sessions/record",
  ) =>
    storage.enqueueMutation({
      entityType: "session",
      entityId,
      operation: "create",
      payload,
      endpoint,
      method: "POST",
    });

  const idFor = (entityId: string) =>
    storage
      .getUncompletedMutations()
      .find((entry) => entry.entityId === entityId)!.id;

  beforeEach(() => {
    storage = new InMemoryStorageAdapter();
    void storage.initialize();
    auth = new InMemoryAuthAdapter();
    mockFetch.mockReset();
  });

  it("drops an exhausted empty record so the failed-sync banner clears, and never re-POSTs it", async () => {
    enqueueRecord("local-empty", emptyRecord("local-empty"));
    const id = idFor("local-empty");
    for (let i = 0; i < 3; i++) {
      storage.markMutationInFlight(id);
      storage.markMutationFailed(
        id,
        'HTTP 422: {"code":"VALIDATION","message":"Expected array length to be greater or equal to 1"}',
      );
    }
    expect(storage.getFailedExhaustedEntries()).toHaveLength(1);

    await processSyncQueue(storage, auth, "https://api.test");

    expect(storage.getFailedExhaustedEntries()).toHaveLength(0);
    expect(storage.getUncompletedMutations()).toHaveLength(0);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("drops the empty record on a manual Retry instead of re-sending the identical body", async () => {
    enqueueRecord("local-empty", emptyRecord("local-empty"));
    const id = idFor("local-empty");
    storage.markMutationPermanentlyFailed(id, "HTTP 422");
    storage.resetFailedEntries([id]);

    await processSyncQueue(storage, auth, "https://api.test");

    expect(mockFetch).not.toHaveBeenCalled();
    expect(storage.getUncompletedMutations()).toHaveLength(0);
  });

  it("drops the on-behalf form too, but keeps every sendable entry and the in-flight one", () => {
    enqueueRecord(
      "local-coach",
      emptyRecord("local-coach"),
      "/trainers/me/clients/client-9/sessions/record",
    );
    enqueueRecord("local-real", {
      ...emptyRecord("local-real"),
      exercises: [{ exerciseId: "ex-1", sortOrder: 0, sets: [] }],
    });
    enqueueRecord("local-flying", emptyRecord("local-flying"));
    storage.markMutationInFlight(idFor("local-flying"));
    storage.enqueueMutation({
      entityType: "session",
      entityId: "local-bad",
      operation: "create",
      payload: "not json",
      endpoint: "/sessions/record",
      method: "POST",
    });
    storage.enqueueMutation({
      entityType: "workout",
      entityId: "w1",
      operation: "create",
      payload: { name: "Push", exercises: [] },
      endpoint: "/workouts",
      method: "POST",
    });

    expect(purgeUnrecordableSessionRecords(storage)).toBe(1);

    expect(
      storage
        .getUncompletedMutations()
        .map((entry) => entry.entityId)
        .sort(),
    ).toEqual(["local-bad", "local-flying", "local-real", "w1"]);
  });

  it("a purge failure does not stop the ordinary drain", async () => {
    enqueueRecord("local-real", {
      ...emptyRecord("local-real"),
      exercises: [{ exerciseId: "ex-1", sortOrder: 0, sets: [] }],
    });
    const spy = jest
      .spyOn(storage, "getUncompletedMutations")
      .mockImplementationOnce(() => {
        throw new Error("cache broken");
      });
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: { id: "s1" } }),
    });

    const result = await processSyncQueue(storage, auth, "https://api.test");

    expect(result.succeeded).toBe(1);
    expect(error).toHaveBeenCalled();
    spy.mockRestore();
    error.mockRestore();
  });
});

describe("session sync time for Train's Next (PER-140, #598)", () => {
  it("notes when /sessions/record lands, as the session takes its server id", async () => {
    const storage = new InMemoryStorageAdapter();
    void storage.initialize();
    const auth = new InMemoryAuthAdapter();
    mockFetch.mockReset();
    storage.enqueueMutation({
      entityType: "session",
      entityId: "local-next-1",
      operation: "create",
      payload: { clientSessionId: "local-next-1", workoutId: "w-1" },
      endpoint: "/sessions/record",
      method: "POST",
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: { id: "srv-next-1", personalRecords: [] } }),
    });
    const before = Date.now();

    await processSyncQueue(storage, auth, "https://api.test");

    const [noted] = withSyncTimes([
      { id: "srv-next-1", workoutId: "w-1", completedAt: null },
    ]);
    expect(Date.parse(noted!.syncedAt!)).toBeGreaterThanOrEqual(before);
    // When the POST left the phone, for reads sent while it was in flight.
    expect(Date.parse(noted!.syncSentAt!)).toBeGreaterThanOrEqual(before);
    expect(Date.parse(noted!.syncSentAt!)).toBeLessThanOrEqual(
      Date.parse(noted!.syncedAt!),
    );
  });

  it("keeps the FIRST dispatch across a replay: the lost-response attempt may have saved it", async () => {
    const storage = new InMemoryStorageAdapter();
    void storage.initialize();
    const auth = new InMemoryAuthAdapter();
    mockFetch.mockReset();
    storage.enqueueMutation({
      entityType: "session",
      entityId: "local-replay-1",
      operation: "create",
      payload: { clientSessionId: "local-replay-1", workoutId: "w-1" },
      endpoint: "/sessions/record",
      method: "POST",
    });
    const first = Date.now();
    // Attempt 1 reaches the server; only its response is lost.
    mockFetch.mockRejectedValueOnce(new Error("connection reset"));
    await processSyncQueue(storage, auth, "https://api.test");
    await new Promise((r) => setTimeout(r, 10));
    const replayAt = Date.now();
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        data: { id: "srv-replay-1", personalRecords: [] },
      }),
    });
    await processSyncQueue(storage, auth, "https://api.test", AFTER_BACKOFF);

    expect(mockFetch).toHaveBeenCalledTimes(2);
    const [noted] = withSyncTimes([
      { id: "srv-replay-1", workoutId: "w-1", completedAt: null },
    ]);
    expect(Date.parse(noted!.syncSentAt!)).toBeGreaterThanOrEqual(first);
    expect(Date.parse(noted!.syncSentAt!)).toBeLessThan(replayAt);
  });
});
