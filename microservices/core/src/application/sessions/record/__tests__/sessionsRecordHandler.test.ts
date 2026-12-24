/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const sessionMocks = {
  recordSession: vi.fn(),
  hasExistingSessionForClient: vi.fn(),
};
const prMocks = {
  recordPRsForSession: vi.fn(),
  getPersonalRecordsForSessionReplay: vi.fn(),
};
const workoutMocks = { getById: vi.fn() };

// Hoisted so the vi.mock factory below can reference it (factories
// run at module-load time, BEFORE the top-level `const` initialisers).
// Widened verdict type so per-test deny overrides typecheck.
const assertEntitlementMock = vi.hoisted(() =>
  vi.fn<
    (
      userId: string,
      feature: string,
    ) => Promise<
      | { allowed: true }
      | {
          allowed: false;
          reason:
            | "tier"
            | "limit"
            | "cancelled"
            | "expired"
            | "workout_limit_exceeded";
          currentTier: string;
          upgradeTo: string | null;
          upgradePriceMonthly: number | null;
        }
    >
  >(async () => ({ allowed: true })),
);

// Same widened-verdict shape as `assertEntitlementMock` — the over-limit
// RECORD lock (Part 2) that runs BEFORE `canSkipGate` can short-circuit.
// Default allow-all; per-test overrides via `mockResolvedValueOnce`.
const evaluateWorkoutTotalCapLockMock = vi.hoisted(() =>
  vi.fn<
    (userId: string) => Promise<
      | { allowed: true }
      | {
          allowed: false;
          reason:
            | "tier"
            | "limit"
            | "cancelled"
            | "expired"
            | "workout_limit_exceeded";
          currentTier: string;
          upgradeTo: string | null;
          upgradePriceMonthly: number | null;
        }
    >
  >(async () => ({ allowed: true })),
);

vi.mock("@persistence/api-utils/auth/supabaseAuth", () => ({
  getAuthUser: vi.fn(async (authHeader: string | undefined) => {
    if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
    return {
      sub: "test-user-id",
      email: "test@example.com",
      email_verified: true,
      iat: 0,
      exp: 9999999999,
    };
  }),
  requireAuth: vi.fn((ctx: any) => {
    if (!ctx.user) {
      ctx.set.status = 401;
      return { message: "Unauthorized" };
    }
  }),
  getUser: vi.fn((ctx) => ctx.user || { sub: "test-user-id" }),
}));

vi.mock("../../../repositories/sessionRepository", () => ({
  SessionRepository: vi.fn().mockImplementation(function () {
    return sessionMocks;
  }),
}));

vi.mock("../../../repositories/personalRecordsRepository", () => ({
  PersonalRecordsRepository: vi.fn().mockImplementation(function () {
    return prMocks;
  }),
}));

// PER-117: the coach-event hook (its own behaviour is tested on PGlite in
// coaching/events/__tests__).
const coachEventHook = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("../../../coaching/events/writers", () => ({
  safeRecordWorkoutCompleted: coachEventHook,
}));

// Mock WorkoutRepository so the M10.5-sweep-#2 ownership check in the
// handler can resolve. The handler skips the entitlement gate ONLY when
// the referenced workout is owned by the caller — `getById` returns the
// workout if visible (including ownership), else null. Tests dial in
// per-case.
vi.mock("../../../repositories/workoutRepository", () => ({
  WorkoutRepository: vi.fn().mockImplementation(function () {
    return workoutMocks;
  }),
}));

// Mock the entitlement helper so handler tests don't hit live DB. The
// real EntitlementError class is re-exported so the handler's
// `throw new EntitlementError(...)` reaches the error handler's
// `instanceof EntitlementError` check.
vi.mock("../../../entitlement/assertEntitlement", async () => {
  const actual = await vi.importActual<
    typeof import("../../../entitlement/assertEntitlement")
  >("../../../entitlement/assertEntitlement");
  return {
    ...actual,
    assertEntitlement: assertEntitlementMock,
    evaluateWorkoutTotalCapLock: evaluateWorkoutTotalCapLockMock,
  };
});

const validBody = {
  workoutId: "workout-1",
  name: "Push Day",
  startedAt: "2026-05-04T10:00:00.000Z",
  completedAt: "2026-05-04T11:00:00.000Z",
  status: "completed",
  totalDurationSeconds: 3600,
  userNotes: "felt strong",
  exercises: [
    {
      exerciseId: "ex-1",
      sortOrder: 1,
      supersetGroup: null,
      isSubstituted: false,
      sets: [
        {
          setNumber: 1,
          reps: 5,
          weightKg: 100,
          isCompleted: true,
          completedAt: "2026-05-04T10:05:00.000Z",
        },
      ],
    },
  ],
};

describe("sessionsRecordHandler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Re-establish allow-all default after clearAllMocks (which blanks
    // the impl). Tests that need a deny verdict override per-call via
    // mockResolvedValueOnce.
    assertEntitlementMock.mockResolvedValue({ allowed: true });
    evaluateWorkoutTotalCapLockMock.mockResolvedValue({ allowed: true });
    // Default to "not a replay" so existing tests exercise the normal
    // (non-bypass) gate path. Per-test overrides via mockResolvedValueOnce.
    sessionMocks.hasExistingSessionForClient.mockResolvedValue(false);
    // Default to "workout owned by the calling user" so existing tests
    // using validBody (workoutId: "workout-1") continue to skip the gate.
    // Per-test overrides via mockResolvedValueOnce.
    workoutMocks.getById.mockResolvedValue({
      id: "workout-1",
      createdBy: "test-user-id",
      name: "Push Day",
    });
    sessionMocks.recordSession.mockResolvedValue({
      id: "server-session-1",
      userId: "test-user-id",
      workoutId: "workout-1",
      name: "Push Day",
      status: "completed",
      startedAt: new Date(),
      completedAt: new Date(),
      createdAt: new Date(),
      exercises: [
        {
          id: "server-ex-1",
          sessionId: "server-session-1",
          exerciseId: "ex-1",
          sortOrder: 1,
          supersetGroup: null,
          isSubstituted: false,
          originalExerciseId: null,
          notes: null,
          sets: [
            {
              id: "server-set-1",
              sessionExerciseId: "server-ex-1",
              setNumber: 1,
              reps: 5,
              weightKg: "100.00",
              isCompleted: true,
              isPersonalRecord: false,
              completedAt: new Date(),
            },
          ],
        },
      ],
      // Augmented fields surfaced to the mobile Summary screen — the
      // handler is a thin pass-through, so these flow into `data:
      // recorded` unchanged.
      personalRecords: [],
      workoutsThisMonth: 0,
    });
    // `recordPRsForSession` now returns the list of surfaced PRs; the
    // handler wires it through as a thin closure into recordSession.
    prMocks.recordPRsForSession.mockResolvedValue([]);
  });

  it("requires authentication", async () => {
    const { sessionsRecordHandler } = await import("../sessionsRecordHandler");
    const response = await sessionsRecordHandler.handle(
      new Request("http://localhost/sessions/record", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validBody),
      }),
    );
    expect(response.status).toBe(401);
  });

  it("returns 201 with the recorded session on success", async () => {
    const { sessionsRecordHandler } = await import("../sessionsRecordHandler");
    const response = await sessionsRecordHandler.handle(
      new Request("http://localhost/sessions/record", {
        method: "POST",
        headers: {
          authorization: "Bearer token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(validBody),
      }),
    );
    expect(response.status).toBe(201);
    const body = (await response.json()) as { data: { id: string } };
    expect(body.data.id).toBe("server-session-1");
    // PER-117: one call per completed record, with the server's session id.
    expect(coachEventHook).toHaveBeenCalledTimes(1);
    expect(coachEventHook).toHaveBeenCalledWith(
      "test-user-id",
      "server-session-1",
    );
  });

  it("accepts the installed app's duplicated 1-10 difficulty payload", async () => {
    const { sessionsRecordHandler } = await import("../sessionsRecordHandler");
    const response = await sessionsRecordHandler.handle(
      new Request("http://localhost/sessions/record", {
        method: "POST",
        headers: {
          authorization: "Bearer token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...validBody,
          sessionRating: 10,
          difficultyRanking: 10,
        }),
      }),
    );

    expect(response.status).toBe(201);
    expect(sessionMocks.recordSession).toHaveBeenCalledWith(
      "test-user-id",
      expect.objectContaining({
        sessionRating: 10,
        difficultyRanking: 10,
      }),
      expect.any(Function),
      expect.any(Function),
      undefined,
      expect.any(Function),
    );
  });

  it("rejects an out-of-range difficulty before opening the repository", async () => {
    const { sessionsRecordHandler } = await import("../sessionsRecordHandler");
    const response = await sessionsRecordHandler.handle(
      new Request("http://localhost/sessions/record", {
        method: "POST",
        headers: {
          authorization: "Bearer token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ...validBody, difficultyRanking: 11 }),
      }),
    );

    expect(response.status).toBe(422);
    expect(sessionMocks.recordSession).not.toHaveBeenCalled();
  });

  // Sentry PERSISTENCE-BACKEND-8 / PERSISTENCE-MOBILE-2: `weight_kg` is
  // numeric(6,2) and `distance_meters` numeric(8,2). An oversized value used
  // to 500 (Postgres overflow), then (PR #510) 422 — either way the whole
  // finished workout could never sync. Since 10 Nov the record route takes
  // the workout and the repository saves the impossible value as blank
  // (`storableSetValue`), so nothing else in the workout is lost.
  describe("set value bounds (numeric column precision)", () => {
    const bodyWithSet = (set: Record<string, unknown>) => ({
      ...validBody,
      exercises: [
        {
          ...validBody.exercises[0],
          sets: [{ ...validBody.exercises[0].sets[0], ...set }],
        },
      ],
    });
    const postRecord = async (set: Record<string, unknown>) => {
      const { sessionsRecordHandler } =
        await import("../sessionsRecordHandler");
      return sessionsRecordHandler.handle(
        new Request("http://localhost/sessions/record", {
          method: "POST",
          headers: {
            authorization: "Bearer token",
            "Content-Type": "application/json",
          },
          body: JSON.stringify(bodyWithSet(set)),
        }),
      );
    };

    it.each([
      ["weightKg above numeric(6,2)", { weightKg: 10000 }],
      ["weightKg string above numeric(6,2)", { weightKg: "10000" }],
      ["negative weightKg", { weightKg: -1 }],
      ["weightKg with a non-numeric string", { weightKg: "heavy" }],
      ["empty weightKg string", { weightKg: "" }],
      [
        "weightKg string that rounds across the precision cap",
        { weightKg: "9999.995" },
      ],
      [
        "weightKg string with three decimals (column scale is 2)",
        { weightKg: "9999.999" },
      ],
      ["distanceMeters above numeric(8,2)", { distanceMeters: 1000000 }],
      [
        "distanceMeters string that rounds across the precision cap",
        { distanceMeters: "999999.995" },
      ],
      [
        "distanceMeters string above numeric(8,2)",
        { distanceMeters: "1000000.5" },
      ],
      ["negative distanceMeters", { distanceMeters: -5 }],
      ["the production 35532 kg set", { weightKg: 35532 }],
      ["impossible reps", { reps: 100000000 }],
      ["an impossible duration", { durationSeconds: 100000000 }],
    ])("records the workout anyway for %s", async (_label, set) => {
      const response = await postRecord(set);
      expect(response.status).toBe(201);
      expect(sessionMocks.recordSession).toHaveBeenCalledTimes(1);
    });

    it.each([
      ["weightKg at the column maximum", { weightKg: 9999.99 }],
      ["weightKg string at the column maximum", { weightKg: "9999.99" }],
      [
        "weightKg number with extra scale under the maximum",
        { weightKg: 123.456 },
      ],
      [
        "fractional weightKg string without a leading digit",
        { weightKg: ".5" },
      ],
      ["zero weightKg", { weightKg: 0 }],
      ["null weightKg", { weightKg: null }],
      ["distanceMeters at the column maximum", { distanceMeters: 999999.99 }],
      ["distanceMeters string", { distanceMeters: "42195.5" }],
      ["null distanceMeters", { distanceMeters: null }],
    ])("accepts %s", async (_label, set) => {
      const response = await postRecord(set);
      expect(response.status).toBe(201);
      expect(sessionMocks.recordSession).toHaveBeenCalledTimes(1);
    });
  });

  it("forwards the userId from JWT (never the body) to recordSession", async () => {
    const { sessionsRecordHandler } = await import("../sessionsRecordHandler");
    await sessionsRecordHandler.handle(
      new Request("http://localhost/sessions/record", {
        method: "POST",
        headers: {
          authorization: "Bearer token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...validBody,
          // Attempt to spoof userId in the body — handler must ignore
          // the body field entirely and use the JWT-derived sub.
          userId: "ATTACKER-SPOOFED-USER",
        }),
      }),
    );
    expect(sessionMocks.recordSession).toHaveBeenCalledWith(
      "test-user-id",
      expect.objectContaining({ name: "Push Day" }),
      expect.any(Function),
      // Programme completion-linking hook — wired because validBody
      // references a workout template (specs/19-programs).
      expect.any(Function),
      // `options` — the self path doesn't stamp `loggedByUserId` / an
      // audit hook.
      undefined,
      // M13 sync-hardening (Cluster 1a Task 1): the replay-reconstruction
      // callback wired to PersonalRecordsRepository.getPersonalRecordsForSessionReplay.
      expect.any(Function),
    );
  });

  it("rejects payloads with empty exercises array (minItems: 1)", async () => {
    const { sessionsRecordHandler } = await import("../sessionsRecordHandler");
    const response = await sessionsRecordHandler.handle(
      new Request("http://localhost/sessions/record", {
        method: "POST",
        headers: {
          authorization: "Bearer token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ...validBody, exercises: [] }),
      }),
    );
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(response.status).toBeLessThan(500);
  });

  it("rejects payloads with an unknown status value via the body schema", async () => {
    const { sessionsRecordHandler } = await import("../sessionsRecordHandler");
    const response = await sessionsRecordHandler.handle(
      new Request("http://localhost/sessions/record", {
        method: "POST",
        headers: {
          authorization: "Bearer token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ...validBody, status: "in_progress" }),
      }),
    );
    // Bulk-record only accepts terminal statuses (completed | cancelled);
    // a session that's still in-progress shouldn't be flushed yet.
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(response.status).toBeLessThan(500);
  });

  it("threads the PR-detection function so the repo runs it inside its tx", async () => {
    const { sessionsRecordHandler } = await import("../sessionsRecordHandler");
    await sessionsRecordHandler.handle(
      new Request("http://localhost/sessions/record", {
        method: "POST",
        headers: {
          authorization: "Bearer token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(validBody),
      }),
    );
    // The third arg to recordSession is the injected PR-detection
    // callback. Calling it should invoke prMocks.recordPRsForSession.
    const passedCallback = sessionMocks.recordSession.mock.calls[0]?.[2];
    expect(typeof passedCallback).toBe("function");
    const fakeTx = { fake: "tx" };
    await passedCallback("test-user-id", "server-session-1", fakeTx);
    expect(prMocks.recordPRsForSession).toHaveBeenCalledWith(
      "test-user-id",
      "server-session-1",
      fakeTx,
      "en",
    );
  });

  it("threads the M13 replay-reconstruction function so a replay reconstructs personalRecords via the repo", async () => {
    const { sessionsRecordHandler } = await import("../sessionsRecordHandler");
    await sessionsRecordHandler.handle(
      new Request("http://localhost/sessions/record", {
        method: "POST",
        headers: {
          authorization: "Bearer token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(validBody),
      }),
    );
    // 6th arg to recordSession is the injected replay-reconstruction
    // callback (Cluster 1a Task 1) — calling it should invoke
    // prMocks.getPersonalRecordsForSessionReplay.
    const passedCallback = sessionMocks.recordSession.mock.calls[0]?.[5];
    expect(typeof passedCallback).toBe("function");
    const fakeTx = { fake: "tx" };
    await passedCallback("test-user-id", "server-session-1", fakeTx);
    expect(prMocks.getPersonalRecordsForSessionReplay).toHaveBeenCalledWith(
      "test-user-id",
      "server-session-1",
      fakeTx,
      "en",
    );
  });

  it("accepts a status: cancelled payload (discard flow)", async () => {
    const { sessionsRecordHandler } = await import("../sessionsRecordHandler");
    const response = await sessionsRecordHandler.handle(
      new Request("http://localhost/sessions/record", {
        method: "POST",
        headers: {
          authorization: "Bearer token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...validBody,
          status: "cancelled",
          completedAt: null,
        }),
      }),
    );
    expect(response.status).toBe(201);
    // A discarded workout tells no coach anything (PER-117).
    expect(coachEventHook).not.toHaveBeenCalled();
  });

  // ─── Entitlement gate (M10.5) ─────────────────────────────────────
  //
  // Gate runs ONLY for a `workoutId` the caller doesn't own. Their own
  // template already used its slot, and a session with no `workoutId` uses
  // none (PER-69); the over-limit lock below still covers both.
  //
  // Spec: specs/11-payments-subscriptions/requirements.md AC 9.4
  describe("entitlement gate", () => {
    async function buildAppWithErrorHandler() {
      const { default: Elysia } = await import("elysia");
      const { coreErrorHandler } =
        await import("../../../../shared/errorHandler");
      const { sessionsRecordHandler } =
        await import("../sessionsRecordHandler");
      return new Elysia().use(coreErrorHandler).use(sessionsRecordHandler);
    }

    const atLimit = {
      allowed: false,
      reason: "limit",
      currentTier: "free",
      upgradeTo: "premium",
      upgradePriceMonthly: 7.99,
    } as const;

    // Same exercises payload, but no workoutId — a workout started empty.
    const freshBody = {
      name: "Ad-hoc squat session",
      startedAt: validBody.startedAt,
      completedAt: validBody.completedAt,
      status: validBody.status,
      exercises: validBody.exercises,
    };

    it.each([
      ["omitted", {}],
      ["null", { workoutId: null }],
    ])(
      "saves a workout started empty for a Free user at the limit (workoutId %s, PER-69)",
      async (_label, extra) => {
        assertEntitlementMock.mockResolvedValue(atLimit);
        const app = await buildAppWithErrorHandler();
        const response = await app.handle(
          new Request("http://localhost/sessions/record", {
            method: "POST",
            headers: {
              authorization: "Bearer token",
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ ...freshBody, ...extra }),
          }),
        );
        expect(response.status).toBe(201);
        expect(sessionMocks.recordSession.mock.calls[0]?.[0]).toBe(
          "test-user-id",
        );
        expect(evaluateWorkoutTotalCapLockMock).toHaveBeenCalledWith(
          "test-user-id",
        );
      },
    );

    it("still refuses a workout started empty when the caller is over the limit", async () => {
      evaluateWorkoutTotalCapLockMock.mockResolvedValueOnce({
        ...atLimit,
        reason: "workout_limit_exceeded",
      });
      const app = await buildAppWithErrorHandler();
      const response = await app.handle(
        new Request("http://localhost/sessions/record", {
          method: "POST",
          headers: {
            authorization: "Bearer token",
            "Content-Type": "application/json",
          },
          body: JSON.stringify(freshBody),
        }),
      );
      expect(response.status).toBe(402);
      expect(sessionMocks.recordSession).not.toHaveBeenCalled();
    });

    it("SKIPS the gate when workoutId is set AND owned by the caller (recording against own template)", async () => {
      // validBody has workoutId: "workout-1". Default mock returns the
      // workout with `createdBy: "test-user-id"` — owned by the caller.
      // The user paid the workout-count slot when they created the
      // template, so no new gate call.
      const { sessionsRecordHandler } =
        await import("../sessionsRecordHandler");
      const response = await sessionsRecordHandler.handle(
        new Request("http://localhost/sessions/record", {
          method: "POST",
          headers: {
            authorization: "Bearer token",
            "Content-Type": "application/json",
          },
          body: JSON.stringify(validBody),
        }),
      );
      expect(response.status).toBe(201);
      expect(assertEntitlementMock).not.toHaveBeenCalled();
    });

    it("402s an owned adapted workout after Loadout entitlement loss", async () => {
      workoutMocks.getById.mockResolvedValueOnce({
        id: "workout-1",
        createdBy: "test-user-id",
        variationKind: "loadout",
        name: "Hotel setup",
      });
      assertEntitlementMock.mockResolvedValueOnce({
        allowed: false,
        reason: "expired",
        currentTier: "free",
        upgradeTo: "premium_plus",
        upgradePriceMonthly: 19.99,
      });
      const app = await buildAppWithErrorHandler();

      const response = await app.handle(
        new Request("http://localhost/sessions/record", {
          method: "POST",
          headers: {
            authorization: "Bearer token",
            "Content-Type": "application/json",
          },
          body: JSON.stringify(validBody),
        }),
      );

      expect(response.status).toBe(402);
      expect(assertEntitlementMock).toHaveBeenCalledWith(
        "test-user-id",
        "loadout",
      );
      expect(sessionMocks.recordSession).not.toHaveBeenCalled();
    });

    it("RUNS the gate when workoutId is set but the workout is owned by ANOTHER user (Inspector Brad PR #72 high-severity find — sweep #2)", async () => {
      // Regression: previously, ANY non-null workoutId bypassed the
      // gate — a free-tier user at cap could send some-other-user's
      // workout UUID (a public/shared workout) and the session insert
      // would land without an entitlement check. The FK on
      // workout_sessions.workout_id is uncorrelated with user_id, so
      // foreign workoutIds succeed at insert time.
      //
      // After the fix: the handler asserts ownership via
      // WorkoutRepository.getById + createdBy === userId. A workout
      // visible to the user (e.g., a public template) but owned by
      // someone else does NOT skip the gate.
      workoutMocks.getById.mockResolvedValueOnce({
        id: "workout-shared-public",
        createdBy: "different-user-id", // NOT the caller
        name: "Public workout",
      });

      const { sessionsRecordHandler } =
        await import("../sessionsRecordHandler");
      await sessionsRecordHandler.handle(
        new Request("http://localhost/sessions/record", {
          method: "POST",
          headers: {
            authorization: "Bearer token",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            ...validBody,
            workoutId: "workout-shared-public",
          }),
        }),
      );

      expect(assertEntitlementMock).toHaveBeenCalledWith(
        "test-user-id",
        "create_workout",
      );
    });

    it("RUNS the gate when workoutId references a workout that doesn't exist or isn't visible (getById returns null)", async () => {
      // Same vector as above but for the "user discovered a UUID
      // that doesn't exist or that they can't see" case. getById
      // returns null on either condition — the gate still runs.
      workoutMocks.getById.mockResolvedValueOnce(null);

      const { sessionsRecordHandler } =
        await import("../sessionsRecordHandler");
      await sessionsRecordHandler.handle(
        new Request("http://localhost/sessions/record", {
          method: "POST",
          headers: {
            authorization: "Bearer token",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            ...validBody,
            workoutId: "workout-unknown-uuid",
          }),
        }),
      );

      expect(assertEntitlementMock).toHaveBeenCalledWith(
        "test-user-id",
        "create_workout",
      );
    });

    it("returns 402 with the spec body when assertEntitlement denies on another user's workout", async () => {
      workoutMocks.getById.mockResolvedValueOnce({
        id: "workout-1",
        createdBy: "different-user-id",
      });
      assertEntitlementMock.mockResolvedValueOnce(atLimit);

      const app = await buildAppWithErrorHandler();
      const response = await app.handle(
        new Request("http://localhost/sessions/record", {
          method: "POST",
          headers: {
            authorization: "Bearer token",
            "Content-Type": "application/json",
          },
          body: JSON.stringify(validBody),
        }),
      );
      expect(response.status).toBe(402);
      const body = (await response.json()) as Record<string, unknown>;
      expect(body).toMatchObject({
        code: "ENTITLEMENT_DENIED",
        feature: "create_workout",
        reason: "limit",
        current_tier: "free",
        upgrade_to: "premium",
        upgrade_price_monthly: 7.99,
      });
    });

    it("does NOT call recordSession when the gate denies", async () => {
      workoutMocks.getById.mockResolvedValueOnce({
        id: "workout-1",
        createdBy: "different-user-id",
      });
      assertEntitlementMock.mockResolvedValueOnce(atLimit);
      const app = await buildAppWithErrorHandler();
      await app.handle(
        new Request("http://localhost/sessions/record", {
          method: "POST",
          headers: {
            authorization: "Bearer token",
            "Content-Type": "application/json",
          },
          body: JSON.stringify(validBody),
        }),
      );
      expect(sessionMocks.recordSession).not.toHaveBeenCalled();
    });
  });

  // ─── Over-limit RECORD lock (Part 2 — anti-trial-abuse backstop) ──
  //
  // Runs UNCONDITIONALLY, BEFORE the `canSkipGate` ownership check above
  // can short-circuit — that's the entire point. Free tier = 3 workouts
  // TOTAL; a user strictly OVER that total is locked out of recording
  // ANY session, owned-template or not, until they delete down to ≤3 or
  // upgrade.
  describe("over-limit RECORD lock", () => {
    async function buildAppWithErrorHandler() {
      const { default: Elysia } = await import("elysia");
      const { coreErrorHandler } =
        await import("../../../../shared/errorHandler");
      const { sessionsRecordHandler } =
        await import("../sessionsRecordHandler");
      return new Elysia().use(coreErrorHandler).use(sessionsRecordHandler);
    }

    it("REVERT-VERIFY: denies a record against an OWNED template when the caller is over the free workout-total limit — previously this path SKIPPED assertEntitlement via canSkipGate and always succeeded (the trial-abuse bypass this closes)", async () => {
      // validBody references workoutId: 'workout-1', owned by the caller
      // (default mock) — canSkipGate would be true. The lock runs first
      // and denies before canSkipGate is even evaluated.
      evaluateWorkoutTotalCapLockMock.mockResolvedValueOnce({
        allowed: false,
        reason: "workout_limit_exceeded",
        currentTier: "free",
        upgradeTo: "premium",
        upgradePriceMonthly: 7.99,
      });

      const app = await buildAppWithErrorHandler();
      const response = await app.handle(
        new Request("http://localhost/sessions/record", {
          method: "POST",
          headers: {
            authorization: "Bearer token",
            "Content-Type": "application/json",
          },
          body: JSON.stringify(validBody),
        }),
      );

      expect(response.status).toBe(402);
      const body = (await response.json()) as Record<string, unknown>;
      expect(body).toMatchObject({
        code: "ENTITLEMENT_DENIED",
        feature: "create_workout",
        reason: "workout_limit_exceeded",
        current_tier: "free",
        upgrade_to: "premium",
        upgrade_price_monthly: 7.99,
      });
      // The ownership-based skip never got a chance to run.
      expect(assertEntitlementMock).not.toHaveBeenCalled();
      expect(sessionMocks.recordSession).not.toHaveBeenCalled();
    });

    it("checks the over-limit lock even when workoutId is owned by the caller (runs BEFORE canSkipGate, not just on the fresh-workout path)", async () => {
      const { sessionsRecordHandler } =
        await import("../sessionsRecordHandler");
      await sessionsRecordHandler.handle(
        new Request("http://localhost/sessions/record", {
          method: "POST",
          headers: {
            authorization: "Bearer token",
            "Content-Type": "application/json",
          },
          body: JSON.stringify(validBody),
        }),
      );
      expect(evaluateWorkoutTotalCapLockMock).toHaveBeenCalledWith(
        "test-user-id",
      );
    });

    it("allows a record against an owned template when the caller is exactly AT the limit (not over)", async () => {
      // Default mock already resolves { allowed: true } — this pins the
      // "at exactly the limit is fine" boundary explicitly rather than
      // relying on the beforeEach default alone.
      evaluateWorkoutTotalCapLockMock.mockResolvedValueOnce({
        allowed: true,
      });

      const response = await (
        await import("../sessionsRecordHandler")
      ).sessionsRecordHandler.handle(
        new Request("http://localhost/sessions/record", {
          method: "POST",
          headers: {
            authorization: "Bearer token",
            "Content-Type": "application/json",
          },
          body: JSON.stringify(validBody),
        }),
      );

      expect(response.status).toBe(201);
      expect(sessionMocks.recordSession).toHaveBeenCalled();
    });

    it("calls the over-limit lock with the JWT-derived userId, never a body-supplied one (same spoof-resistance as the ownership check)", async () => {
      const { sessionsRecordHandler } =
        await import("../sessionsRecordHandler");
      await sessionsRecordHandler.handle(
        new Request("http://localhost/sessions/record", {
          method: "POST",
          headers: {
            authorization: "Bearer token",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            ...validBody,
            userId: "ATTACKER-SPOOFED-USER",
          }),
        }),
      );
      expect(evaluateWorkoutTotalCapLockMock).toHaveBeenCalledWith(
        "test-user-id",
      );
      expect(evaluateWorkoutTotalCapLockMock).not.toHaveBeenCalledWith(
        "ATTACKER-SPOOFED-USER",
      );
    });
  });

  // ─── Replay bypass (Inspector Brad local sweep, LOW finding) ──────
  //
  // A retry of an ambiguously-failed flush (server committed, ack lost)
  // must never be gated a second time — the entitlement cost was already
  // resolved at the ORIGINAL commit. Gating the retry can 402 an
  // already-saved session into a phantom `blocked_entitlement` entry.
  describe("replay bypass", () => {
    it("REVERT-VERIFY: a replay (hasExistingSessionForClient=true) bypasses BOTH the over-limit lock and the create_workout gate entirely", async () => {
      // Before the fix: evaluateWorkoutTotalCapLock ran unconditionally on
      // every record. After the fix: the replay short-circuit runs first
      // and neither gate is ever consulted — proven below via
      // `not.toHaveBeenCalled()`, not by queuing a deny value (a queued
      // `mockResolvedValueOnce` this test's assertions prove is NEVER
      // consumed would otherwise sit in the mock's queue and leak into
      // the next test that DOES call it).
      sessionMocks.hasExistingSessionForClient.mockResolvedValueOnce(true);

      const { sessionsRecordHandler } =
        await import("../sessionsRecordHandler");
      const response = await sessionsRecordHandler.handle(
        new Request("http://localhost/sessions/record", {
          method: "POST",
          headers: {
            authorization: "Bearer token",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            ...validBody,
            clientSessionId: "local-session-abc",
          }),
        }),
      );

      expect(response.status).toBe(201);
      expect(sessionMocks.hasExistingSessionForClient).toHaveBeenCalledWith(
        "test-user-id",
        "local-session-abc",
      );
      expect(evaluateWorkoutTotalCapLockMock).not.toHaveBeenCalled();
      expect(assertEntitlementMock).not.toHaveBeenCalled();
      expect(sessionMocks.recordSession).toHaveBeenCalled();
    });

    it("does NOT check for a replay when clientSessionId is omitted (legacy caller) — falls through to the normal gate", async () => {
      const { sessionsRecordHandler } =
        await import("../sessionsRecordHandler");
      const response = await sessionsRecordHandler.handle(
        new Request("http://localhost/sessions/record", {
          method: "POST",
          headers: {
            authorization: "Bearer token",
            "Content-Type": "application/json",
          },
          body: JSON.stringify(validBody), // no clientSessionId
        }),
      );

      expect(response.status).toBe(201);
      expect(sessionMocks.hasExistingSessionForClient).not.toHaveBeenCalled();
    });

    it("runs the normal gates when hasExistingSessionForClient resolves false (genuine first record with a clientSessionId)", async () => {
      sessionMocks.hasExistingSessionForClient.mockResolvedValueOnce(false);

      const { sessionsRecordHandler } =
        await import("../sessionsRecordHandler");
      await sessionsRecordHandler.handle(
        new Request("http://localhost/sessions/record", {
          method: "POST",
          headers: {
            authorization: "Bearer token",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            ...validBody,
            clientSessionId: "local-session-fresh",
          }),
        }),
      );

      expect(evaluateWorkoutTotalCapLockMock).toHaveBeenCalledWith(
        "test-user-id",
      );
    });

    it("calls hasExistingSessionForClient with the JWT-derived userId, never a body-supplied one", async () => {
      sessionMocks.hasExistingSessionForClient.mockResolvedValueOnce(false);

      const { sessionsRecordHandler } =
        await import("../sessionsRecordHandler");
      await sessionsRecordHandler.handle(
        new Request("http://localhost/sessions/record", {
          method: "POST",
          headers: {
            authorization: "Bearer token",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            ...validBody,
            clientSessionId: "local-session-spoof-check",
            userId: "ATTACKER-SPOOFED-USER",
          }),
        }),
      );

      expect(sessionMocks.hasExistingSessionForClient).toHaveBeenCalledWith(
        "test-user-id",
        "local-session-spoof-check",
      );
    });
  });
});
