/** @jest-environment node */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { withTogetherCloudWorkout } from "../../storage/withTogetherCloudWorkout";
import { InMemoryStorageAdapter } from "../../storage/__tests__/in-memory-storage.adapter";
import { TogetherCloudController, type CloudSocketLike } from "../cloudSession";
import { promoteCloudDraft } from "../cloudDraft";
import type {
  TogetherCloudApi,
  CloudSnapshot,
  CloudCommand,
} from "../../../domain/ports/togetherCloud.port";
import type { WorkoutSession } from "../../../domain/models/session";
import type { TogetherJournalDatabase } from "../../storage/togetherJournal";
import { ok, fail } from "../../../shared/errors/result";
const userId = randomUUID(),
  other = randomUUID(),
  exerciseId = randomUUID();
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v));
function draft(): WorkoutSession {
  return {
    id: "local-own",
    userId,
    name: "Squat",
    status: "in_progress",
    startedAt: "2026-10-04T09:00:00.000Z",
    completedAt: null,
    notes: "Keep notes",
    workoutId: null,
    exercises: [
      {
        id: "local-exercise",
        sessionId: "local-own",
        exerciseId,
        exerciseName: "Squat",
        category: "strength",
        sortOrder: 0,
        supersetGroup: null,
        isSubstituted: false,
        originalExerciseId: null,
        notes: null,
        sets: [
          {
            id: "local-set",
            sessionExerciseId: "local-exercise",
            setNumber: 1,
            weightKg: 25,
            reps: 8,
            rpe: null,
            durationSeconds: null,
            distanceMeters: null,
            isCompleted: false,
            completedAt: null,
          },
        ],
      },
    ],
  };
}
function adapter(db: DatabaseSync): TogetherJournalDatabase {
  return {
    execSync: (sql) => db.exec(sql),
    runSync: (sql, p) => db.prepare(sql).run(...p),
    getFirstSync: <T>(sql: string, p: (string | number | null)[]) =>
      (db.prepare(sql).get(...p) as T) ?? null,
    getAllSync: <T>(sql: string, p: (string | number | null)[]) =>
      db.prepare(sql).all(...p) as T[],
    withTransactionSync: (fn) => {
      db.exec("BEGIN");
      try {
        fn();
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
}
function snapshot(): CloudSnapshot {
  const { draft: d } = promoteCloudDraft(draft(), randomUUID);
  return {
    sessionId: randomUUID(),
    state: "active",
    sharingActive: true,
    continuation: null,
    hostId: userId,
    revision: 1,
    planVersion: 1,
    plan: d.plan,
    participants: [
      {
        userId,
        status: "active",
        ownRevision: 0,
        delegationGeneration: 0,
        allowPartnerLogging: false,
        execution: d.ownExecution,
        numbersAvailable: true,
        previousValuesAvailable: true,
        numbersConsent: { version: 0, recipientIds: [] },
        previousConsent: { version: 0, recipientIds: [] },
        exerciseCatalog: {
          [exerciseId]: {
            name: "Squat",
            category: "strength",
            primaryMuscles: [],
          },
        },
      },
    ],
    completion: {
      status: "active",
      historyId: null,
      ownRevision: 0,
      recoveryMayBePending: false,
    },
  };
}
describe("cloud authoritative personal checkpoint", () => {
  let directory: string | undefined;
  let db: DatabaseSync,
    api: TogetherCloudApi,
    controller: TogetherCloudController,
    server: CloudSnapshot;
  beforeEach(() => {
    db = new DatabaseSync(":memory:");
    server = snapshot();
    api = {
      create: jest.fn(async (_key, d) => {
        server.plan = copy(d.plan);
        server.participants[0].execution = copy(d.ownExecution);
        return ok({
          sessionId: server.sessionId,
          revision: server.revision,
          snapshot: copy(server),
        });
      }),
      snapshot: jest.fn(async () => ok(copy(server))),
      requests: jest.fn(async () => ok({ data: [], nextCursor: null })),
      command: jest.fn(async (_id, _key, c: CloudCommand) => {
        const p = server.participants[0];
        if (c.expectedVersion !== p.ownRevision)
          return fail({
            kind: "api",
            code: "server",
            message: "conflict",
            togetherCode: "VERSION_CONFLICT",
          });
        const op = c.operation as any;
        let e = p.execution!.exercises.find(
          (e) => e.planExerciseId === op.planExerciseId,
        );
        // The server opens an exercise on its first write, as the real one does.
        if (!e && op.planExerciseId) {
          e = { planExerciseId: op.planExerciseId, skipped: false, sets: [] };
          p.execution!.exercises.push(e);
        }
        if (op.type === "upsertSet") {
          const i = e!.sets.findIndex((s) => s.setId === op.set.setId);
          if (i >= 0) e!.sets[i] = op.set;
          else e!.sets.push(op.set);
        }
        if (op.type === "removeSet")
          e!.sets = e!.sets.filter((s) => s.setId !== op.setId);
        p.ownRevision++;
        server.revision++;
        return ok({
          commandId: c.commandId,
          revision: server.revision,
          event: { newVersion: p.ownRevision },
        });
      }),
      discard: jest.fn(async () => ok({ retired: true as const })),
      cancelJoin: jest.fn(async () => ok({ cancelled: true })),
      finish: jest.fn(async () => {
        server.participants[0].status = "saved";
        server.completion.status = "saved";
        return ok({ status: "saved", historyId: randomUUID() });
      }),
      join: jest.fn(async () =>
        ok({
          requestId: randomUUID(),
          sessionId: server.sessionId,
          status: "approved",
        }),
      ),
      joinStatus: jest.fn(async () =>
        ok({
          requestId: randomUUID(),
          sessionId: server.sessionId,
          status: "approved",
        }),
      ),
      review: jest.fn(async (_id, _key, body) => {
        server.participants[0].execution = copy(body.execution);
        server.participants[0].status = "saved";
        return ok({ status: "saved", historyId: randomUUID() });
      }),
    } as unknown as TogetherCloudApi;
    controller = new TogetherCloudController({
      api,
      db: adapter(db),
      randomUUID,
    });
    controller.setAccount(userId);
  });
  it("stops sharing through its durable outbox without finalizing the own draft", async () => {
    await controller.hostWorkout(draft());
    const before = controller.readDraft(userId)!;
    api.close = jest.fn();
    api.stopSharing = jest.fn(async () => {
      server.sharingActive = false;
      return ok({ stopped: true as const });
    });
    await controller.stopSharing();
    expect(api.stopSharing).toHaveBeenCalledWith(
      server.sessionId,
      expect.any(String),
    );
    expect(controller.readDraft(userId)).toMatchObject({
      id: before.id,
      status: "in_progress",
      exercises: before.exercises,
    });
    expect(api.finish).not.toHaveBeenCalled();
    expect(api.close).not.toHaveBeenCalled();
    expect(controller.getSnapshot().snapshot?.sharingActive).toBe(false);
  });
  it("keeps work when stop-sharing is unavailable", async () => {
    await controller.hostWorkout(draft());
    await expect(controller.stopSharing()).rejects.toThrow(
      "stop-sharing-unavailable",
    );
    expect(controller.readDraft(userId)?.status).toBe("in_progress");
  });
  afterEach(() => {
    controller.dispose();
    db.close();
    if (directory) {
      rmSync(directory, { recursive: true, force: true });
      directory = undefined;
    }
  });
  it("retires a pending cloud draft across restart, keeps the journal and suppresses an old unmarked personal mirror", async () => {
    const base = new InMemoryStorageAdapter();
    base.cacheActiveSession(userId, draft());
    jest
      .mocked(api.create)
      .mockResolvedValueOnce(
        fail({ kind: "api", code: "network", message: "offline" }),
      );
    await expect(controller.hostWorkout(draft())).rejects.toThrow();
    const stored = () =>
      JSON.parse(
        (
          db
            .prepare(
              "SELECT payload FROM together_cloud_workout WHERE account_id = ?",
            )
            .get(userId) as { payload: string }
        ).payload,
      );
    const journal = copy(stored().pending);
    expect(journal).toHaveLength(1);
    const stale = controller.readDraft(userId)!;
    expect(() => controller.discardDraft(other, stale.id)).toThrow(
      "cloud-account",
    );
    expect(() => controller.discardDraft(userId, "wrong-id")).toThrow(
      "cloud-missing-draft",
    );
    controller.discardDraft(userId, stale.id);
    controller.dispose();
    controller = new TogetherCloudController({
      api,
      db: adapter(db),
      randomUUID,
    });
    controller.setAccount(userId);
    const storage = withTogetherCloudWorkout(base, controller, base);
    expect(controller.readDraft(userId)?.status).toBe("cancelled");
    expect(storage.getActiveSession(userId)).toBeNull();
    expect(stored().pending).toEqual(journal);
    expect(() => controller.saveDraft(userId, stale)).toThrow(
      "cloud-workout-finished",
    );
    expect(() => storage.clearActiveSession(userId)).not.toThrow();
    storage.cacheActiveSession(userId, { ...draft(), id: "new-personal" });
    expect(storage.getActiveSession(userId)?.id).toBe("new-personal");
    expect(stored().pending).toEqual(journal);
  });

  it.each(["host", "join"])(
    "starts a new %s after discard and restart while preserving the old journal in an archive",
    async (mode) => {
      controller.dispose();
      db.close();
      directory = mkdtempSync(join(tmpdir(), "together-discard-"));
      const file = join(directory, "checkpoint.sqlite");
      db = new DatabaseSync(file);
      controller = new TogetherCloudController({
        api,
        db: adapter(db),
        randomUUID,
      });
      controller.setAccount(userId);
      jest
        .mocked(api.create)
        .mockResolvedValueOnce(
          fail({ kind: "api", code: "network", message: "offline" }),
        );
      await expect(controller.hostWorkout(draft())).rejects.toThrow();
      const before = JSON.parse(
        (
          db
            .prepare(
              "SELECT payload FROM together_cloud_workout WHERE account_id = ?",
            )
            .get(userId) as { payload: string }
        ).payload,
      );
      controller.discardDraft(userId, draft().id);
      controller.dispose();
      db.close();
      db = new DatabaseSync(file);
      controller = new TogetherCloudController({
        api,
        db: adapter(db),
        randomUUID,
      });
      controller.setAccount(userId);
      const next = { ...draft(), id: "next-workout" };
      next.exercises.forEach((exercise) => {
        exercise.sessionId = next.id;
      });
      if (mode === "host") await controller.hostWorkout(next);
      else await controller.join({ sessionId: server.sessionId }, next);
      expect(api.discard).toHaveBeenCalledWith(
        server.sessionId,
        expect.any(String),
      );
      expect(controller.readDraft(userId)?.id).toBe("next-workout");
      expect(controller.readDraft(userId)?.status).toBe("in_progress");
      const archive = JSON.parse(
        (
          db
            .prepare(
              "SELECT payload FROM together_cloud_workout_archive WHERE account_id = ? AND local_session_id = ?",
            )
            .get(userId, draft().id) as { payload: string }
        ).payload,
      );
      expect(archive.discarded).toBe(true);
      expect(archive.personal.status).toBe("cancelled");
      expect(archive.pending).toEqual(before.pending);
    },
  );

  it("keeps discard durable when remote retirement fails and retries the same key before new admission", async () => {
    await controller.hostWorkout(draft());
    controller.discardDraft(userId, draft().id);
    jest
      .mocked(api.discard)
      .mockResolvedValueOnce(
        fail({ kind: "api", code: "network", message: "offline" }),
      );
    const next = { ...draft(), id: "next" };
    next.exercises.forEach((e) => {
      e.sessionId = next.id;
    });
    await expect(controller.hostWorkout(next)).rejects.toThrow("network");
    expect(controller.readDraft(userId)).toMatchObject({
      id: draft().id,
      status: "cancelled",
    });
    expect(api.create).toHaveBeenCalledTimes(1);
    const retirementKey = jest.mocked(api.discard).mock.calls[0][1];
    controller.dispose();
    controller = new TogetherCloudController({
      api,
      db: adapter(db),
      randomUUID,
    });
    controller.setAccount(userId);
    await controller.hostWorkout(next);
    expect(api.discard).toHaveBeenLastCalledWith(
      server.sessionId,
      retirementKey,
    );
    expect(api.create).toHaveBeenCalledTimes(2);
    expect(api.finish).not.toHaveBeenCalled();
  });
  it("cancels a still-pending join without inventing an admitted membership", async () => {
    const pending = {
      requestId: randomUUID(),
      sessionId: server.sessionId,
      status: "pending" as const,
    };
    jest.mocked(api.join).mockResolvedValueOnce(ok(pending));
    jest.mocked(api.joinStatus).mockResolvedValueOnce(ok(pending));
    await controller.join({ sessionId: server.sessionId }, draft());
    controller.discardDraft(userId, draft().id);
    await controller.retry();
    expect(api.cancelJoin).toHaveBeenCalledWith(
      pending.requestId,
      expect.any(String),
    );
    expect(api.discard).not.toHaveBeenCalled();
  });
  it("does not admit or overwrite a different account after retirement responds late", async () => {
    await controller.hostWorkout(draft());
    controller.discardDraft(userId, draft().id);
    let release!: () => void;
    jest.mocked(api.discard).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve(ok({ retired: true }));
        }),
    );
    const next = { ...draft(), id: "next" };
    next.exercises.forEach((e) => {
      e.sessionId = next.id;
    });
    const starting = controller.hostWorkout(next);
    controller.setAccount(other);
    release();
    await expect(starting).rejects.toThrow("cloud-cancelled");
    expect(controller.readDraft(other)).toBeNull();
    expect(api.create).toHaveBeenCalledTimes(1);
    controller.setAccount(userId);
    expect(controller.readDraft(userId)?.status).toBe("cancelled");
  });
  it("coalesces concurrent retirement and admits only one replacement workout", async () => {
    await controller.hostWorkout(draft());
    controller.discardDraft(userId, draft().id);
    let release!: () => void;
    jest.mocked(api.discard).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve(ok({ retired: true }));
        }),
    );
    const next = { ...draft(), id: "next" };
    next.exercises.forEach((e) => {
      e.sessionId = next.id;
    });
    const first = controller.hostWorkout(next);
    const second = controller.hostWorkout(next);
    release();
    const results = await Promise.allSettled([first, second]);
    expect(results.map((r) => r.status).sort()).toEqual([
      "fulfilled",
      "rejected",
    ]);
    expect(api.discard).toHaveBeenCalledTimes(1);
    expect(api.create).toHaveBeenCalledTimes(2);
  });
  it("retires membership when pending join cancellation races host approval", async () => {
    jest.mocked(api.join).mockResolvedValueOnce(
      ok({
        requestId: randomUUID(),
        sessionId: server.sessionId,
        status: "pending",
      }),
    );
    jest.mocked(api.joinStatus).mockResolvedValueOnce(
      ok({
        requestId: randomUUID(),
        sessionId: server.sessionId,
        status: "pending",
      }),
    );
    await controller.join({ sessionId: server.sessionId }, draft());
    controller.discardDraft(userId, draft().id);
    jest.mocked(api.cancelJoin).mockResolvedValueOnce(
      fail({
        kind: "api",
        code: "server",
        togetherCode: "ALREADY_ADMITTED",
        message: "approved",
      }),
    );
    await controller.retry();
    expect(api.discard).toHaveBeenCalledWith(
      server.sessionId,
      expect.any(String),
    );
    expect(controller.readDraft(userId)?.status).toBe("cancelled");
    expect(api.finish).not.toHaveBeenCalled();
  });
  it("rolls back both archive and discard if the current checkpoint cannot be retired", async () => {
    await controller.hostWorkout(draft());
    db.exec(
      "CREATE TRIGGER fail_discard BEFORE UPDATE ON together_cloud_workout BEGIN SELECT RAISE(ABORT, 'disk failure'); END",
    );
    expect(() => controller.discardDraft(userId, draft().id)).toThrow(
      "disk failure",
    );
    expect(controller.readDraft(userId)?.status).toBe("in_progress");
    expect(
      db
        .prepare("SELECT count(*) AS n FROM together_cloud_workout_archive")
        .get(),
    ).toEqual({ n: 0 });
  });

  it("does not reactivate discarded local work when a newer server execution arrives", async () => {
    await controller.hostWorkout(draft());
    controller.discardDraft(userId, draft().id);
    server.participants[0].ownRevision++;
    server.revision++;
    server.participants[0].execution!.exercises[0].sets[0].reps = 99;
    await controller.retry();
    expect(controller.readDraft(userId)?.status).toBe("cancelled");
    const base = new InMemoryStorageAdapter();
    expect(
      withTogetherCloudWorkout(base, controller, base).getActiveSession(userId),
    ).toBeNull();
    const revived = {
      ...controller.readDraft(userId)!,
      status: "in_progress" as const,
    };
    expect(() => controller.saveDraft(userId, revived)).toThrow(
      "cloud-workout-finished",
    );
  });

  it("preserves prelogged complete personal snapshot and stable canonical IDs through partial/remove and finish", async () => {
    await controller.hostWorkout(draft());
    expect(controller.readDraft(userId)?.notes).toBe("Keep notes");
    const first = copy(server.participants[0].execution);
    controller.setActive(false);
    const edit = controller.readDraft(userId)!;
    edit.exercises[0].sets[0].reps = null;
    controller.saveDraft(userId, edit);
    expect(controller.readDraft(userId)?.exercises[0].sets[0].weightKg).toBe(
      25,
    );
    controller.setActive(true);
    await controller.resume(server.sessionId);
    // A half-typed row is no longer a logged set; the row itself stays shared.
    expect(server.participants[0].execution!.exercises[0].sets).toEqual([
      {
        setId: first!.exercises[0].sets[0].setId,
        reps: 0,
        weightKg: 0,
        completed: false,
      },
    ]);
    const restored = controller.readDraft(userId)!;
    restored.exercises[0].sets[0].reps = 9;
    controller.saveDraft(userId, restored);
    await controller.retry();
    expect(server.participants[0].execution!.exercises[0].sets[0].setId).toBe(
      first!.exercises[0].sets[0].setId,
    );
    await controller.finish(controller.reviewToken());
    expect(controller.readDraft(userId)?.status).toBe("completed");
  });
  it("a partner's fill-in on planned row 2 fills set 2 on the owner's phone, no extra set (TestFlight 31 Oct)", async () => {
    const d = draft();
    const row = d.exercises[0].sets[0];
    d.exercises[0].sets = [1, 2, 3].map((n) => ({
      ...row,
      id: `local-row-${n}`,
      setNumber: n,
      reps: null,
      weightKg: null,
    }));
    await controller.hostWorkout(d);
    await controller.retry();
    // Every planned row is shared, empty ones as never-completed rows.
    const shared = server.participants[0].execution!.exercises[0].sets;
    expect(shared.map((set) => set.completed)).toEqual([false, false, false]);
    // The partner fills the second row; the server updates it in place.
    shared[1] = { ...shared[1]!, reps: 8, weightKg: 60, completed: true };
    server.participants[0].ownRevision++;
    server.revision++;
    await controller.refresh();
    expect(
      controller
        .readDraft(userId)!
        .exercises[0].sets.map((set) => [set.id, set.reps, set.weightKg]),
    ).toEqual([
      ["local-row-1", null, null],
      ["local-row-2", 8, 60],
      ["local-row-3", null, null],
    ]);
  });
  it("deleting an empty row removes it for partners; adding one shares it (TestFlight 31 Oct)", async () => {
    const d = draft();
    const row = d.exercises[0].sets[0];
    d.exercises[0].sets = [1, 2].map((n) => ({
      ...row,
      id: `local-row-${n}`,
      setNumber: n,
      reps: null,
      weightKg: null,
    }));
    await controller.hostWorkout(d);
    await controller.retry();
    const [first, second] = server.participants[0].execution!.exercises[0].sets;
    const edit = controller.readDraft(userId)!;
    edit.exercises[0].sets.splice(0, 1);
    controller.saveDraft(userId, edit);
    await controller.retry();
    expect(
      server.participants[0].execution!.exercises[0].sets.map((s) => s.setId),
    ).toEqual([second!.setId]);
    const added = controller.readDraft(userId)!;
    added.exercises[0].sets.push({ ...row, id: "local-row-3", setNumber: 2 });
    added.exercises[0].sets[1]!.reps = null;
    added.exercises[0].sets[1]!.weightKg = null;
    controller.saveDraft(userId, added);
    await controller.retry();
    const after = server.participants[0].execution!.exercises[0].sets;
    expect(after).toHaveLength(2);
    expect(after[0]!.setId).toBe(second!.setId);
    expect(after.map((s) => s.completed)).toEqual([false, false]);
    expect(after.map((s) => s.setId)).not.toContain(first!.setId);
  });
  it("retains an exact outbox key after ambiguous delivery and account switch, and retries without duplicate sets", async () => {
    const original = api.create;
    let ambiguous = true;
    api.create = jest.fn(async (...args) => {
      const result = await original(...args);
      if (ambiguous) {
        ambiguous = false;
        return fail({
          kind: "api" as const,
          code: "network" as const,
          message: "lost response",
        });
      }
      return result;
    });
    await expect(controller.hostWorkout(draft())).rejects.toThrow("network");
    expect(controller.readDraft(userId)?.together?.transport).toBe("cloud");
    controller.setAccount(other);
    expect(controller.readDraft(userId)).toBeNull();
    controller.setAccount(userId);
    await controller.retry();
    const calls = (api.create as jest.Mock).mock.calls;
    expect(calls[0]).toEqual(calls[1]);
    expect(server.participants[0].execution!.exercises[0].sets).toHaveLength(1);
  });
  it("rejects stale review after a local edit and keeps unsupported full edits", async () => {
    await controller.hostWorkout(draft());
    const review = await controller.prepareReview();
    controller.setActive(false);
    const local = controller.readDraft(userId)!;
    local.exercises[0].sets[0].rpe = 8;
    controller.saveDraft(userId, local);
    controller.setActive(true);
    await controller.refresh();
    await expect(controller.finish(review.token)).rejects.toThrow(
      "cloud-review-stale",
    );
    expect(controller.readDraft(userId)?.exercises[0].sets[0].rpe).toBe(8);
    expect((await controller.prepareReview()).retainedLocalChanges).toBe(true);
    expect(api.finish).not.toHaveBeenCalled();
  });
  it("rejects unsupported promotion before mutation and different unfinished workout", async () => {
    const bad = draft();
    bad.exercises[0].sets[0].durationSeconds = 10;
    await expect(controller.hostWorkout(bad)).rejects.toThrow(
      "cloud-workout-unsupported",
    );
    expect(controller.readDraft(userId)).toBeNull();
    await controller.hostWorkout(draft());
    await expect(
      controller.hostWorkout({ ...draft(), id: "another" }),
    ).rejects.toThrow();
  });
  it("does not publish late responses into another account", async () => {
    let resolve!: (x: any) => void;
    api.create = jest.fn(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    const pending = controller.hostWorkout(draft());
    controller.setAccount(other);
    resolve(ok({ sessionId: server.sessionId, revision: 1, snapshot: server }));
    await expect(pending).rejects.toThrow("cloud-cancelled");
    expect(controller.getSnapshot().snapshot).toBeUndefined();
    expect(controller.readDraft(other)).toBeNull();
  });
  it("owns a guest personal draft before approval and projects prelogged sets after admission", async () => {
    const d = draft();
    server.hostId = other;
    server.participants[0].execution = {
      exercises: [
        {
          planExerciseId: server.plan.exercises[0].planExerciseId,
          skipped: false,
          sets: [],
        },
      ],
    };
    await controller.join({ sessionId: server.sessionId }, d);
    await controller.retry();
    expect(
      server.participants[0].execution!.exercises[0].sets[0],
    ).toMatchObject({ reps: 8, weightKg: 25 });
    expect(controller.readDraft(userId)?.startedAt).toBe(d.startedAt);
  });
  it("purges cached peer numbers when current consent disappears", async () => {
    await controller.hostWorkout(draft());
    server.participants.push({
      ...copy(server.participants[0]),
      userId: other,
      numbersConsent: undefined,
      previousConsent: undefined,
    });
    await controller.refresh();
    expect(
      controller.getSnapshot().snapshot?.participants[1].execution,
    ).not.toBeNull();
    server.participants[1].numbersAvailable = false;
    server.participants[1].execution = null;
    await controller.refresh();
    expect(
      controller.getSnapshot().snapshot?.participants[1].execution,
    ).toBeNull();
    controller.setActive(false);
    expect(controller.getSnapshot().snapshot).toBeUndefined();
  });
  it("persists atomically across real SQLite reopen without automatic network resume", async () => {
    await controller.hostWorkout(draft());
    controller.setActive(false);
    const local = controller.readDraft(userId)!;
    local.notes = "Offline durable";
    local.exercises[0].sets[0].weightKg = 31;
    controller.saveDraft(userId, local);
    controller.dispose();
    const before = (api.snapshot as jest.Mock).mock.calls.length;
    controller = new TogetherCloudController({
      api,
      db: adapter(db),
      randomUUID,
    });
    controller.setAccount(userId);
    expect(controller.readDraft(userId)?.notes).toBe("Offline durable");
    expect(controller.getSnapshot().phase).toBe("idle");
    expect(api.snapshot).toHaveBeenCalledTimes(before);
    await controller.resume(server.sessionId);
    expect(
      server.participants[0].execution!.exercises[0].sets[0].weightKg,
    ).toBe(31);
  });
  it("rolls back full personal edit when SQLite write fails", async () => {
    await controller.hostWorkout(draft());
    db.exec(
      `CREATE TRIGGER refuse BEFORE UPDATE ON together_cloud_workout BEGIN SELECT RAISE(ABORT,'disk full'); END`,
    );
    const local = controller.readDraft(userId)!;
    local.notes = "must not persist";
    expect(() => controller.saveDraft(userId, local)).toThrow("disk full");
    expect(controller.readDraft(userId)?.notes).toBe("Keep notes");
    expect(api.command).not.toHaveBeenCalled();
  });
  it("retains a pending admission until explicit cancellation and safely detaches full personal work", async () => {
    const requestId = randomUUID();
    api.join = jest.fn(async () =>
      ok({
        requestId,
        sessionId: server.sessionId,
        status: "pending" as const,
      }),
    );
    api.joinStatus = jest.fn(async () =>
      ok({
        requestId,
        sessionId: server.sessionId,
        status: "pending" as const,
      }),
    );
    api.cancelJoin = jest.fn(async () => ok({ cancelled: true }));
    await controller.join({ inviteToken: "opaque" }, draft());
    expect(controller.getSnapshot().phase).toBe("pending-approval");
    expect(() => controller.detachDraft(userId, () => {})).toThrow(
      "cloud-cannot-detach",
    );
    await controller.cancelJoin();
    expect(controller.getSnapshot().canDetachDraft).toBe(true);
    const detached = controller.detachDraft(userId, () => {});
    expect(detached.together).toBeUndefined();
    expect(detached.exercises[0].sets[0].reps).toBe(8);
    expect(controller.readDraft(userId)).toBeNull();
    expect(() => controller.detachDraft(other, () => {})).toThrow(
      "cloud-account",
    );
    await controller.hostWorkout(draft());
  });
  it("creates a canonical blank draft for deliberate join without an existing workout", async () => {
    server.hostId = other;
    server.participants[0].execution = { exercises: [] };
    server.plan.exercises[0].targetSets = 3;
    await controller.join({ sessionId: server.sessionId });
    await controller.retry();
    const own = controller.readDraft(userId)!;
    expect(own.exercises[0].exerciseId).toBe(exerciseId);
    // One empty row per planned set, as a Nearby guest and a template start
    // have; partners see those rows, not stand-ins (PER-60, TestFlight 31 Oct).
    expect(
      own.exercises[0].sets.map((s) => [s.setNumber, s.reps, s.weightKg]),
    ).toEqual([
      [1, null, null],
      [2, null, null],
      [3, null, null],
    ]);
    expect(own.together?.transport).toBe("cloud");
    expect(server.participants[0].execution!.exercises[0].sets).toEqual(
      [0, 1, 2].map(() => ({
        setId: expect.any(String),
        reps: 0,
        weightKg: 0,
        completed: false,
      })),
    );
  });
  it("a rejoin keeps the server's sets and adds no planned rows on top", async () => {
    server.hostId = other;
    server.plan.exercises[0].targetSets = 3;
    await controller.join({ sessionId: server.sessionId });
    const own = controller.readDraft(userId)!;
    expect(own.exercises[0].sets.map((s) => [s.reps, s.weightKg])).toEqual([
      [8, 25],
    ]);
  });
  it("retains offline own changes and explicitly saves reviewed private continuation", async () => {
    await controller.hostWorkout(draft());
    controller.setActive(false);
    const local = controller.readDraft(userId)!;
    local.exercises[0].sets[0].weightKg = 50;
    controller.saveDraft(userId, local);
    server.sharingActive = false;
    server.state = "closed";
    server.continuation = "solo";
    controller.setActive(true);
    await controller.refresh();
    const review = await controller.prepareReview();
    expect(review.execution.exercises[0].sets[0].weightKg).toBe(50);
    expect(review.omissions).toContain(
      "Notes and location remain on this device.",
    );
    await controller.reviewOwn(review.execution, review.token);
    expect(
      server.participants[0].execution!.exercises[0].sets[0].weightKg,
    ).toBe(50);
    expect(controller.readDraft(userId)?.status).toBe("completed");
  });
  it("mirrors delegated sets without deleting partial personal rows or notes", async () => {
    await controller.hostWorkout(draft());
    const own = server.participants[0].execution!.exercises[0];
    own.sets.push({
      setId: randomUUID(),
      weightKg: 30,
      reps: 4,
      completed: true,
    });
    server.participants[0].ownRevision++;
    server.revision++;
    await controller.refresh();
    expect(controller.readDraft(userId)?.exercises[0].sets).toHaveLength(2);
    expect(controller.readDraft(userId)?.notes).toBe("Keep notes");
  });
  it("requires account, current authority and matching draft for all personal writes", async () => {
    expect(() => controller.saveDraft(other, draft())).toThrow("cloud-account");
    expect(() => controller.saveDraft(userId, draft())).toThrow(
      "cloud-missing-draft",
    );
    await expect(controller.invite()).rejects.toThrow("cloud-not-admitted");
    await expect(controller.resume("not-uuid")).rejects.toThrow(
      "cloud-invalid-session",
    );
    await controller.hostWorkout(draft());
    await expect(controller.resume(randomUUID())).rejects.toThrow(
      "cloud-authority-conflict",
    );
    await expect(
      controller.join({ sessionId: randomUUID() }, draft()),
    ).rejects.toThrow("cloud-workout-exists");
    controller.setActive(false);
    await expect(controller.refresh()).rejects.toThrow("cloud-unavailable");
    controller.setAccount(null);
    expect(controller.readDraft(userId)).toBeNull();
  });
  it("serializes rapid consent changes by kind and keeps acknowledged versions during refresh", async () => {
    await controller.hostWorkout(draft());
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let first = true;
    api.consent = jest.fn(
      async (
        _id,
        _key,
        kind,
        body,
      ): ReturnType<TogetherCloudApi["consent"]> => {
        if (first) {
          first = false;
          await gate;
        }
        const field = kind === "numbers" ? "numbersConsent" : "previousConsent";
        const current = server.participants[0][field]!;
        if (body.expectedVersion !== current.version)
          return fail({
            kind: "api",
            code: "server",
            message: "conflict",
            togetherCode: "VERSION_CONFLICT",
          });
        server.participants[0][field] = {
          version: current.version + 1,
          recipientIds: body.recipientIds,
        };
        return ok({
          sessionId: server.sessionId,
          ownerId: userId,
          ...server.participants[0][field]!,
        });
      },
    );
    const allow = controller.numbersConsent([other]);
    const previous = controller.previousConsent([other]);
    const revoke = controller.numbersConsent([]);
    release();
    await Promise.all([allow, previous, revoke]);
    expect(
      (api.consent as jest.Mock).mock.calls.map((c) => [
        c[2],
        c[3].expectedVersion,
      ]),
    ).toEqual([
      ["numbers", 0],
      ["previous", 0],
      ["numbers", 1],
    ]);
    expect(server.participants[0].numbersConsent).toEqual({
      version: 2,
      recipientIds: [],
    });
    expect(controller.getSnapshot().pendingCount).toBe(0);

    let releasePoll!: (
      value: Awaited<ReturnType<TogetherCloudApi["snapshot"]>>,
    ) => void;
    (api.snapshot as jest.Mock).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          releasePoll = resolve;
        }),
    );
    const next = controller.numbersConsent([other]);
    for (let i = 0; i < 20 && !releasePoll; i++) await Promise.resolve();
    const stale = copy(server);
    const last = controller.numbersConsent([]);
    releasePoll(ok(stale));
    await Promise.all([next, last]);
    expect(
      (api.consent as jest.Mock).mock.calls
        .slice(-2)
        .map((c) => c[3].expectedVersion),
    ).toEqual([2, 3]);
    expect(server.participants[0].numbersConsent).toEqual({
      version: 4,
      recipientIds: [],
    });
  });
  it("does not count an applied pending own edit twice when polling wins the response race", async () => {
    await controller.hostWorkout(draft());
    const command = api.command;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let first = true;
    api.command = jest.fn(
      async (...args: Parameters<TogetherCloudApi["command"]>) => {
        const result = await command(...args);
        if (first) {
          first = false;
          await gate;
        }
        return result;
      },
    );
    const local = controller.readDraft(userId)!;
    local.exercises[0].sets[0].weightKg = 30;
    controller.saveDraft(userId, local);
    await controller.refresh();
    expect(controller.getSnapshot().snapshot!.participants[0].ownRevision).toBe(
      1,
    );
    const later = controller.readDraft(userId)!;
    later.exercises[0].sets[0].weightKg = 35;
    controller.saveDraft(userId, later);
    release();
    await controller.retry();
    expect(
      (api.command as jest.Mock).mock.calls.map((c) => c[2].expectedVersion),
    ).toEqual([0, 1]);
    expect(
      server.participants[0].execution!.exercises[0].sets[0].weightKg,
    ).toBe(35);
    expect(controller.readDraft(userId)!.exercises[0].sets[0].weightKg).toBe(
      35,
    );
    expect(controller.getSnapshot().pendingCount).toBe(0);
    expect(controller.getSnapshot().error).toBeUndefined();
  });
  it("does not count an applied pending consent twice when polling wins the response race", async () => {
    await controller.hostWorkout(draft());
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let first = true;
    api.consent = jest.fn(
      async (
        _id,
        _key,
        kind,
        body,
      ): ReturnType<TogetherCloudApi["consent"]> => {
        const field = kind === "numbers" ? "numbersConsent" : "previousConsent";
        const current = server.participants[0][field]!;
        if (body.expectedVersion !== current.version)
          return fail({
            kind: "api",
            code: "server",
            message: "conflict",
            togetherCode: "VERSION_CONFLICT",
          });
        const result = {
          version: current.version + 1,
          recipientIds: body.recipientIds,
        };
        server.participants[0][field] = result;
        if (first) {
          first = false;
          await gate;
        }
        return ok({ sessionId: server.sessionId, ownerId: userId, ...result });
      },
    );
    const allow = controller.numbersConsent([other]);
    await controller.refresh();
    expect(
      controller.getSnapshot().snapshot!.participants[0].numbersConsent!
        .version,
    ).toBe(1);
    const revoke = controller.numbersConsent([]);
    release();
    await Promise.all([allow, revoke]);
    expect(
      (api.consent as jest.Mock).mock.calls.map((c) => c[3].expectedVersion),
    ).toEqual([0, 1]);
    expect(server.participants[0].numbersConsent).toEqual({
      version: 2,
      recipientIds: [],
    });
    expect(controller.getSnapshot().pendingCount).toBe(0);
  });
  it.each(["network", "timeout"] as const)(
    "retains roster on %s while clearing partner values until fresh authority returns",
    async (code) => {
      server.participants.push({
        ...copy(server.participants[0]),
        userId: other,
        allowPartnerLogging: true,
      });
      await controller.hostWorkout(draft());
      const before = copy(controller.getSnapshot().snapshot!);
      (api.snapshot as jest.Mock).mockResolvedValueOnce(
        fail({ kind: "api", code, message: "offline" }),
      );
      await expect(controller.refresh()).rejects.toThrow(code);
      const state = controller.getSnapshot();
      expect(state.phase).toBe("reconnecting");
      expect(state.snapshot?.participants.map((p) => p.userId)).toEqual([
        userId,
        other,
      ]);
      expect(state.snapshot?.sharingActive).toBe(true);
      expect(state.snapshot?.participants[0].execution).toEqual(
        before.participants[0].execution,
      );
      expect(state.snapshot?.participants[1]).toMatchObject({
        execution: null,
        numbersAvailable: false,
        previousValuesAvailable: false,
        allowPartnerLogging: false,
        exerciseCatalog: {},
      });
      expect(state.previous).toEqual({});
      expect(state.requests).toEqual([]);
      await controller.refresh();
      expect(
        controller.getSnapshot().snapshot?.participants[1].execution,
      ).toEqual(before.participants[1].execution);
      (api.snapshot as jest.Mock).mockResolvedValueOnce(
        fail({ kind: "api", code: "forbidden", message: "denied" }),
      );
      await expect(controller.refresh()).rejects.toThrow("forbidden");
      expect(
        controller.getSnapshot().snapshot?.participants.map((p) => p.userId),
      ).toEqual([userId]);
    },
  );
  it("uses scoped consent/delegation and versioned host controls and clears PREV cache on refresh", async () => {
    await controller.hostWorkout(draft());
    api.invite = jest.fn(async () =>
      ok({
        tokenId: randomUUID(),
        token: "secret",
        expiresAt: "2026-10-06T00:00:00.000Z",
      }),
    );
    api.revokeInvite = jest.fn(async () => ok({ revoked: true }));
    api.decide = jest.fn(async () => ok(copy(server)));
    api.remove = jest.fn(async () =>
      ok({ removed: true, snapshot: copy(server) }),
    );
    api.delegation = jest.fn(async () => ok({ generation: 1, allowed: true }));
    api.consent = jest.fn(async (_id, _key, kind, body) => {
      server.participants[0][
        kind === "numbers" ? "numbersConsent" : "previousConsent"
      ] = {
        version: body.expectedVersion + 1,
        recipientIds: body.recipientIds,
      };
      return ok({
        sessionId: server.sessionId,
        ownerId: userId,
        version: body.expectedVersion + 1,
        recipientIds: body.recipientIds,
      });
    });
    api.visibility = jest.fn(async () => ok({ revision: server.revision }));
    api.friends = jest.fn(async () => ok({ data: [], nextCursor: null }));
    api.previous = jest.fn(async () =>
      ok({
        sessionId: server.sessionId,
        ownerId: userId,
        revision: server.revision,
        consentVersion: 0,
        planVersion: server.planVersion,
        ownRevision: server.participants[0].ownRevision,
        values: [],
      }),
    );
    const invite = await controller.invite();
    expect(invite.token).toBe("secret");
    await controller.revokeInvite(invite.tokenId);
    await controller.decide(randomUUID(), "reject");
    await controller.remove(other);
    await controller.delegation(true);
    await controller.numbersConsent([other]);
    await controller.previousConsent([other]);
    await controller.visibility("friends", "2026-10-06T00:00:00.000Z");
    await controller.friends();
    await controller.previous(userId);
    expect(controller.getSnapshot().previous[userId]).toBeDefined();
    await controller.refresh();
    expect(controller.getSnapshot().previous).toEqual({});
    await expect(controller.previous(other)).rejects.toThrow(
      "cloud-previous-forbidden",
    );
    expect((api.consent as jest.Mock).mock.calls.map((c) => c[2])).toEqual([
      "numbers",
      "previous",
    ]);
  });
  it("invalid response and stale PREV never keep partner derived data", async () => {
    await controller.hostWorkout(draft());
    api.previous = jest.fn(async () =>
      ok({
        sessionId: server.sessionId,
        ownerId: userId,
        revision: server.revision,
        consentVersion: 0,
        planVersion: 999,
        ownRevision: 0,
        values: [],
      }),
    );
    await expect(controller.previous(userId)).rejects.toThrow(
      "cloud-previous-stale",
    );
    api.snapshot = jest.fn(async () =>
      ok({ ...copy(server), participants: [] }),
    );
    await expect(controller.refresh()).rejects.toThrow(
      "cloud-invalid-response",
    );
    expect(controller.getSnapshot().snapshot?.participants).toHaveLength(1);
  });
  it("host close and guest leave use exactly the displayed acknowledged revision", async () => {
    await controller.hostWorkout(draft());
    api.close = jest.fn(async () =>
      ok({
        status: "pending" as const,
        historyId: null,
        revision: 2,
        ownRevision: 0,
        sharingActive: false as const,
        recoveryMayBePending: true as const,
        acknowledgedStateOnly: true as const,
        mode: "save_own" as const,
      }),
    );
    await controller.close("save_own", controller.reviewToken());
    expect(api.close).toHaveBeenCalledWith(
      server.sessionId,
      expect.any(String),
      {
        mode: "save_own",
        expectedRevision: server.revision,
        expectedOwnRevision: 0,
      },
    );
    await controller.leave(controller.reviewToken());
    expect(api.finish).toHaveBeenLastCalledWith(
      server.sessionId,
      expect.any(String),
      0,
      true,
    );
    expect(() =>
      controller.saveDraft(userId, controller.readDraft(userId)!),
    ).toThrow("cloud-workout-finished");
  });
  it("coalesces listeners/polling, ignores old snapshots and preserves current authority on cancellation", async () => {
    jest.useFakeTimers();
    const callback = jest.fn();
    const unsubscribe = controller.subscribe(callback);
    controller.subscribe(() => {
      throw Error("render");
    });
    await controller.hostWorkout(draft());
    expect(callback).toHaveBeenCalled();
    unsubscribe();
    const count = callback.mock.calls.length;
    controller.setAccount(userId);
    controller.setActive(true);
    await controller.publishOwnDraft();
    expect(callback).toHaveBeenCalledTimes(count);
    server.revision = -1;
    await expect(controller.refresh()).rejects.toThrow(
      "cloud-invalid-response",
    );
    server.revision = 0;
    await controller.refresh();
    expect(controller.getSnapshot().snapshot?.revision).toBe(1);
    server.revision = 1;
    await jest.advanceTimersByTimeAsync(5000);
    expect(api.snapshot).toHaveBeenCalled();
    controller.cancel();
    expect(controller.getSnapshot().phase).toBe("idle");
    expect(controller.readDraft(userId)).not.toBeNull();
    jest.useRealTimers();
  });
  it("does not issue a request from empty state and serializes duplicate refresh calls", async () => {
    await controller.refresh();
    expect(api.snapshot).not.toHaveBeenCalled();
    await expect(controller.publishOwnDraft()).rejects.toThrow(
      "cloud-missing-draft",
    );
    await controller.hostWorkout(draft());
    let resolve!: (value: any) => void;
    api.snapshot = jest.fn(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    const one = controller.refresh();
    const two = controller.refresh();
    resolve(ok(copy(server)));
    await Promise.all([one, two]);
    expect(api.snapshot).toHaveBeenCalledTimes(1);
  });
  it("keeps full incompatible guest plan after explicitly finishing only the reviewed server candidate", async () => {
    server.plan.exercises[0].exerciseId = randomUUID();
    await controller.join({ sessionId: server.sessionId }, draft());
    expect(controller.getSnapshot().error).toBe("cloud-plan-mismatch");
    expect(controller.readDraft(userId)?.exercises[0].exerciseId).toBe(
      exerciseId,
    );
    await expect(controller.publishOwnDraft()).rejects.toThrow(
      "cloud-plan-mismatch",
    );
    const review = await controller.prepareReview();
    expect(review.retainedLocalChanges).toBe(true);
    await controller.finish(review.token);
    expect(controller.readDraft(userId)?.status).toBe("in_progress");
    expect(controller.readDraft(userId)?.exercises[0].exerciseId).toBe(
      exerciseId,
    );
  });
  it("binds edits queued while host creation is in flight to the actual server identity", async () => {
    const original = api.create;
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    api.create = jest.fn(async (...args) => {
      await gate;
      return original(...args);
    });
    const hosting = controller.hostWorkout(draft());
    const local = controller.readDraft(userId)!;
    local.exercises[0].sets[0].weightKg = 29;
    controller.saveDraft(userId, local);
    release();
    await hosting;
    await controller.retry();
    expect(api.command).toHaveBeenCalledWith(
      server.sessionId,
      expect.any(String),
      expect.objectContaining({ expectedVersion: 0 }),
    );
    expect(
      server.participants[0].execution!.exercises[0].sets[0].weightKg,
    ).toBe(29);
  });
  it("sign-out late PREV never republishes scoped values", async () => {
    await controller.hostWorkout(draft());
    let resolve!: (value: any) => void;
    api.previous = jest.fn(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    const pending = controller.previous(userId);
    controller.setAccount(other);
    resolve(
      ok({
        sessionId: server.sessionId,
        ownerId: userId,
        revision: 1,
        consentVersion: 0,
        planVersion: 1,
        ownRevision: 0,
        values: [],
      }),
    );
    await expect(pending).rejects.toThrow("cloud-cancelled");
    expect(controller.getSnapshot().previous).toEqual({});
  });
  it("retains an acknowledged private edit when an older same-group-revision poll arrives", async () => {
    await controller.hostWorkout(draft());
    server.hostId = other;
    server.sharingActive = false;
    server.continuation = "solo";
    await controller.refresh();
    const stale = copy(server);
    let release!: (
      value: Awaited<ReturnType<TogetherCloudApi["snapshot"]>>,
    ) => void;
    (api.snapshot as jest.Mock).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const poll = controller.refresh();
    const command = api.command;
    api.command = jest.fn(async (...args) => {
      const result = await command(...args);
      server.revision = stale.revision;
      return result.ok
        ? ok({ ...result.value, revision: stale.revision })
        : result;
    });
    const local = controller.readDraft(userId)!;
    local.exercises[0].sets[0].weightKg = 55;
    controller.saveDraft(userId, local);
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(controller.getSnapshot().pendingCount).toBe(0);
    expect(server.participants[0].ownRevision).toBe(1);
    release(ok(stale));
    await poll;
    expect(controller.readDraft(userId)!.exercises[0].sets[0].weightKg).toBe(
      55,
    );
    await controller.refresh();
    expect(controller.getSnapshot().snapshot!.participants[0].ownRevision).toBe(
      1,
    );
    expect(controller.readDraft(userId)!.exercises[0].sets[0].weightKg).toBe(
      55,
    );
  });
  it("accepts a fresh workout after a completed session with a higher own revision", async () => {
    await controller.hostWorkout(draft());
    await controller.command({
      expectedVersion: 0,
      target: { kind: "execution" },
      operation: { type: "rest", endsAt: null },
    });
    server.participants[0].status = "saved";
    server.completion.status = "saved";
    await controller.refresh();
    expect(controller.readDraft(userId)!.status).toBe("completed");
    server = snapshot();
    const next = draft();
    next.id = "next-workout";
    next.exercises[0].sessionId = next.id;
    await controller.hostWorkout(next);
    expect(controller.getSnapshot().snapshot!.sessionId).toBe(server.sessionId);
    expect(controller.getSnapshot().snapshot!.participants[0].ownRevision).toBe(
      0,
    );
    expect(controller.readDraft(userId)!.id).toBe("next-workout");
  });
  it("preserves a personal substitution used as the promoted plan base", async () => {
    const personal = draft();
    const base = randomUUID();
    personal.exercises[0].originalExerciseId = exerciseId;
    personal.exercises[0].exerciseId = base;
    personal.exercises[0].exerciseName = "Substituted squat";
    personal.exercises[0].isSubstituted = true;
    await controller.hostWorkout(personal);
    expect(server.plan.exercises[0].exerciseId).toBe(base);
    expect(controller.readDraft(userId)!.exercises[0]).toMatchObject({
      exerciseId: base,
      originalExerciseId: exerciseId,
      isSubstituted: true,
    });
    const local = controller.readDraft(userId)!;
    local.exercises[0].sets[0].weightKg = 55;
    controller.saveDraft(userId, local);
    await controller.retry();
    expect(controller.getSnapshot().error).toBeUndefined();
    expect(
      server.participants[0].execution!.exercises[0].sets[0].weightKg,
    ).toBe(55);
  });
  it("versioned manual owner command refreshes into own draft", async () => {
    await controller.hostWorkout(draft());
    await controller.command({
      expectedVersion: 0,
      target: { kind: "execution" },
      operation: { type: "rest", endsAt: null },
    });
    expect(server.participants[0].ownRevision).toBe(1);
  });
  it("never accepts review execution different from the displayed personal candidate", async () => {
    await controller.hostWorkout(draft());
    const active = await controller.prepareReview();
    await expect(
      controller.reviewOwn(active.execution, active.token),
    ).rejects.toThrow("cloud-sharing-active");
    server.state = "closed";
    server.sharingActive = false;
    await controller.refresh();
    const review = await controller.prepareReview();
    await expect(
      controller.reviewOwn({ exercises: [] }, review.token),
    ).rejects.toThrow("cloud-review-stale");
    server.participants[0].status = "finalizing";
    await controller.refresh();
    const finalizing = await controller.prepareReview();
    await expect(
      controller.reviewOwn(finalizing.execution, finalizing.token),
    ).rejects.toThrow("cloud-finalizing");
  });
  it("rejects cross-account host inputs and preserves original personal snapshot while create is ambiguous", async () => {
    await expect(
      controller.hostWorkout({ ...draft(), userId: other }),
    ).rejects.toThrow("cloud-account");
    const d = promoteCloudDraft(draft(), randomUUID).draft;
    d.personalDraft!.userId = other;
    await expect(controller.host(d)).rejects.toThrow("cloud-account");
    await expect(
      controller.join(
        { sessionId: server.sessionId },
        { ...draft(), together: { sessionId: other, executionId: other } },
      ),
    ).rejects.toThrow("cloud-authority-conflict");
    await expect(controller.cancelJoin()).rejects.toThrow("cloud-not-pending");
    await controller.hostWorkout(draft());
    await expect(
      controller.host(promoteCloudDraft(draft(), randomUUID).draft),
    ).rejects.toThrow("cloud-workout-exists");
  });
  it("resumes server own results without deleting previously logged canonical sets", async () => {
    await controller.resume(server.sessionId);
    expect(controller.readDraft(userId)?.exercises[0].sets[0]).toMatchObject({
      reps: 8,
      weightKg: 25,
    });
    expect(api.command).not.toHaveBeenCalled();
  });
  it("direct canonical host creates a personal mirror and supports empty result retirement", async () => {
    const d = promoteCloudDraft(draft(), randomUUID).draft;
    delete d.personalDraft;
    d.ownExecution = { exercises: [] };
    await controller.host(d);
    expect(controller.readDraft(userId)?.notes).toBeNull();
    const review = await controller.prepareReview();
    // The planned row left empty stays on this device, as a host's does.
    expect(review.omissions).toEqual([
      "Incomplete sets remain on this device.",
    ]);
    server.participants[0].status = "finished_empty";
    server.completion.status = "finished_empty";
    await controller.refresh();
    expect(controller.readDraft(userId)?.status).toBe("cancelled");
  });
  it("keeps pending own edits before host approval and projects them only after admitted plan arrives", async () => {
    const requestId = randomUUID();
    api.join = jest.fn(async () =>
      ok({
        requestId,
        sessionId: server.sessionId,
        status: "pending" as const,
      }),
    );
    api.joinStatus = jest.fn(async () =>
      ok({
        requestId,
        sessionId: server.sessionId,
        status: "pending" as const,
      }),
    );
    await controller.join({ sessionId: server.sessionId }, draft());
    const local = controller.readDraft(userId)!;
    local.exercises[0].sets[0].reps = 11;
    controller.saveDraft(userId, local);
    await controller.retry();
    expect(api.command).not.toHaveBeenCalled();
    server.hostId = other;
    server.participants[0].execution = {
      exercises: [
        {
          planExerciseId: server.plan.exercises[0].planExerciseId,
          skipped: false,
          sets: [],
        },
      ],
    };
    api.joinStatus = jest.fn(async () =>
      ok({
        requestId,
        sessionId: server.sessionId,
        status: "approved" as const,
      }),
    );
    await controller.refresh();
    await controller.retry();
    expect(server.participants[0].execution!.exercises[0].sets[0].reps).toBe(
      11,
    );
  });
  it("definitive rejection can detach while missing server identity never becomes an admitted session", async () => {
    const requestId = randomUUID();
    api.join = jest.fn(async () =>
      ok({
        requestId,
        sessionId: server.sessionId,
        status: "pending" as const,
      }),
    );
    api.joinStatus = jest.fn(async () =>
      ok({
        requestId,
        sessionId: server.sessionId,
        status: "rejected" as const,
      }),
    );
    await expect(
      controller.join({ sessionId: server.sessionId }, draft()),
    ).rejects.toThrow("cloud-join-rejected");
    expect(controller.getSnapshot().canDetachDraft).toBe(true);
    expect(controller.detachDraft(userId, () => {}).notes).toBe("Keep notes");
  });
  it("a result still being recorded (RESULT_PENDING) keeps the start queued and sends it again (PER-248)", async () => {
    const create = api.create;
    api.create = jest.fn(async () =>
      fail({
        kind: "api" as const,
        code: "server" as const,
        status: 409,
        message: "pending",
        togetherCode: "RESULT_PENDING",
      }),
    );
    await expect(controller.hostWorkout(draft())).rejects.toThrow(
      "RESULT_PENDING",
    );
    expect(controller.getSnapshot().canDetachDraft).toBe(false);
    expect(controller.getSnapshot().pendingCount).toBeGreaterThan(0);
    api.create = create;
    await controller.retry();
    expect(api.create).toHaveBeenCalledTimes(1);
    expect(controller.getSnapshot().phase).toBe("active");
  });
  it.each([
    ["the first attempt", false],
    ["a retry after a lost reply", true],
  ])(
    "still being in another live session refuses hosting for good on %s (PER-248)",
    async (_label, lostFirst) => {
      const create = api.create;
      api.create = jest.fn(async () =>
        fail({
          kind: "api" as const,
          code: "server" as const,
          status: 409,
          message: "active session",
          togetherCode: "ACTIVE_SESSION_EXISTS",
        }),
      );
      if (lostFirst)
        jest
          .mocked(api.create)
          .mockResolvedValueOnce(
            fail({ kind: "api", code: "network", message: "lost" }),
          );
      await expect(controller.hostWorkout(draft())).rejects.toThrow(
        lostFirst ? "network" : "ACTIVE_SESSION_EXISTS",
      );
      if (lostFirst)
        await expect(controller.retry()).rejects.toThrow(
          "ACTIVE_SESSION_EXISTS",
        );
      const calls = jest.mocked(api.create).mock.calls.length;
      expect(controller.getSnapshot()).toMatchObject({
        phase: "unavailable",
        error: "ACTIVE_SESSION_EXISTS",
        canDetachDraft: true,
      });
      // Nothing is left to resend: Try again never repeats the refused create.
      await controller.retry();
      expect(api.create).toHaveBeenCalledTimes(calls);
      // The workout comes back whole, and hosting works once the other ends.
      expect(controller.detachDraft(userId, () => {}).notes).toBe("Keep notes");
      api.create = create;
      await controller.hostWorkout(draft());
      expect(controller.getSnapshot().phase).toBe("active");
    },
  );
  describe("Start after a dead attempt sends create (PER-248, PERSISTENCE-MOBILE-K)", () => {
    const refusal = (togetherCode: string, status = 409) =>
      fail({
        kind: "api" as const,
        code: "server" as const,
        status,
        message: togetherCode,
        togetherCode,
      });
    const next = () => {
      const d = draft();
      d.id = "next-workout";
      d.exercises[0].sessionId = d.id;
      return d;
    };
    it("a discarded and retired record is not retried: hosting sends create and goes active", async () => {
      jest
        .mocked(api.create)
        .mockResolvedValueOnce(
          fail({ kind: "api", code: "network", message: "offline" }),
        );
      await expect(controller.hostWorkout(draft())).rejects.toThrow();
      expect(controller.hasLiveAttempt(userId)).toBe(true);
      controller.discardDraft(userId, draft().id);
      // Retirement settles the old admission; afterwards nothing is left.
      await controller.retry();
      expect(api.discard).toHaveBeenCalledTimes(1);
      // The record still carries the old marker, which used to force retry.
      expect(controller.readDraft(userId)?.together).toBeDefined();
      expect(controller.hasLiveAttempt(userId)).toBe(false);
      const sent = jest.mocked(api.create).mock.calls.length;
      await controller.retry();
      expect(api.create).toHaveBeenCalledTimes(sent);
      expect(controller.getSnapshot().phase).toBe("idle");
      await controller.hostWorkout(next());
      expect(api.create).toHaveBeenCalledTimes(sent + 1);
      // A different workout replaces nothing.
      expect(jest.mocked(api.create).mock.calls.at(-1)![1]).not.toHaveProperty(
        "replacesSessionId",
      );
      expect(controller.getSnapshot().phase).toBe("active");
      expect(controller.readDraft(userId)).toMatchObject({
        id: "next-workout",
        status: "in_progress",
      });
      expect(api.discard).toHaveBeenCalledTimes(1);
    });
    it("a refused record keeps the athlete's logged sets and hosts the same workout again", async () => {
      const create = api.create;
      api.create = jest.fn(async () => refusal("ACTIVE_SESSION_EXISTS"));
      await expect(controller.hostWorkout(draft())).rejects.toThrow(
        "ACTIVE_SESSION_EXISTS",
      );
      // A set logged after the refusal stays on the device.
      const base = new InMemoryStorageAdapter();
      const storage = withTogetherCloudWorkout(base, controller, base);
      const logged = storage.getActiveSession(userId)!;
      logged.exercises[0].sets[0] = {
        ...logged.exercises[0].sets[0],
        weightKg: 100,
        reps: 5,
        isCompleted: true,
      };
      controller.saveDraft(userId, logged);
      const workout = storage.getActiveSession(userId)!;
      // The workout the screen holds still carries the refused attempt's marker.
      expect(workout.together?.transport).toBe("cloud");
      expect(controller.hasLiveAttempt(userId)).toBe(false);
      api.create = create;
      await controller.retry();
      expect(api.create).not.toHaveBeenCalled();
      // A different workout would drop the logged sets: refused.
      await expect(controller.hostWorkout(next())).rejects.toThrow(
        "cloud-workout-exists",
      );
      await controller.hostWorkout(workout);
      expect(api.create).toHaveBeenCalledTimes(1);
      // The refused start had no session: nothing to replace.
      expect(jest.mocked(api.create).mock.calls[0][1]).not.toHaveProperty(
        "replacesSessionId",
      );
      expect(controller.getSnapshot().phase).toBe("active");
      const hosted = controller.readDraft(userId)!;
      expect(hosted.id).toBe("local-own");
      expect(hosted.notes).toBe("Keep notes");
      expect(hosted.exercises[0].sets[0]).toMatchObject({
        weightKg: 100,
        reps: 5,
      });
      expect(server.participants[0].execution!.exercises[0].sets).toEqual([
        expect.objectContaining({ weightKg: 100, reps: 5 }),
      ]);
      expect(hosted.together?.sessionId).toBe(server.sessionId);
      expect(controller.hasLiveAttempt(userId)).toBe(true);
    });
    it("a first-attempt refusal with no personal draft hosts afresh", async () => {
      api.join = jest.fn(async () => refusal("SESSION_FULL"));
      await expect(
        controller.join({ sessionId: server.sessionId }),
      ).rejects.toThrow("SESSION_FULL");
      expect(controller.readDraft(userId)).toBeNull();
      expect(controller.hasLiveAttempt(userId)).toBe(false);
      await controller.hostWorkout(draft());
      expect(api.create).toHaveBeenCalledTimes(1);
      expect(controller.getSnapshot().phase).toBe("active");
    });
    const endJoin = async (
      status: "rejected" | "unavailable",
      personal?: WorkoutSession,
    ) => {
      const requestId = randomUUID();
      api.join = jest.fn(async () =>
        ok({
          requestId,
          sessionId: server.sessionId,
          status: "pending" as const,
        }),
      );
      api.joinStatus = jest.fn(async () =>
        ok({ requestId, sessionId: server.sessionId, status }),
      );
      await expect(
        controller.join({ sessionId: server.sessionId }, personal),
      ).rejects.toThrow(`cloud-join-${status}`);
    };
    it.each(["rejected", "unavailable"] as const)(
      "a join the server ended %s with no workout open is not live: Start hosts afresh",
      async (status) => {
        await endJoin(status);
        // The join had a session id, but this account was never admitted.
        expect(controller.hasLiveAttempt(userId)).toBe(false);
        expect(controller.readDraft(userId)).toBeNull();
        expect(controller.getSnapshot().canDetachDraft).toBe(false);
        server = snapshot();
        await controller.hostWorkout(draft());
        expect(api.create).toHaveBeenCalledTimes(1);
        expect(controller.getSnapshot().phase).toBe("active");
      },
    );
    it.each(["rejected", "unavailable"] as const)(
      "a join the server ended %s with a workout open is released, never hosted",
      async (status) => {
        await endJoin(status, draft());
        expect(controller.hasLiveAttempt(userId)).toBe(false);
        const marked = controller.readDraft(userId)!;
        expect(marked.together?.transport).toBe("cloud");
        // The guest asked to join, not to host: both ways in are refused.
        await expect(controller.hostWorkout(marked)).rejects.toThrow(
          "cloud-authority-conflict",
        );
        const { together: _marker, ...unmarked } = marked;
        await expect(controller.hostWorkout(unmarked)).rejects.toThrow(
          "cloud-workout-exists",
        );
        expect(api.create).not.toHaveBeenCalled();
        // It goes back to the athlete as a private personal workout.
        expect(controller.getSnapshot().canDetachDraft).toBe(true);
        const kept = jest.fn();
        const released = controller.detachDraft(userId, kept);
        expect(released.together).toBeUndefined();
        expect(released.notes).toBe("Keep notes");
        expect(kept).toHaveBeenCalledWith(released);
        expect(controller.readDraft(userId)).toBeNull();
        expect(controller.getSnapshot()).toMatchObject({
          phase: "idle",
          canDetachDraft: false,
        });
        expect(() => controller.detachDraft(userId, kept)).toThrow(
          "cloud-cannot-detach",
        );
        expect(api.create).not.toHaveBeenCalled();
        // A later Start of its own hosts normally.
        server = snapshot();
        await controller.hostWorkout(released);
        expect(api.create).toHaveBeenCalledTimes(1);
        expect(controller.getSnapshot().phase).toBe("active");
      },
    );
    it.each(["pending", "approved"] as const)(
      "a join still %s is live and is retried",
      async (status) => {
        api.join = jest.fn(async () =>
          ok({
            requestId: randomUUID(),
            sessionId: server.sessionId,
            status,
          }),
        );
        api.joinStatus = jest.fn(async () =>
          ok({ requestId: randomUUID(), sessionId: server.sessionId, status }),
        );
        await controller.join({ sessionId: server.sessionId }).catch(() => {});
        expect(controller.hasLiveAttempt(userId)).toBe(true);
        await expect(controller.hostWorkout(draft())).rejects.toThrow();
        expect(api.create).not.toHaveBeenCalled();
      },
    );
    it("a live attempt is retried and never hosted twice", async () => {
      jest
        .mocked(api.create)
        .mockResolvedValueOnce(
          fail({ kind: "api", code: "network", message: "offline" }),
        );
      await expect(controller.hostWorkout(draft())).rejects.toThrow();
      expect(controller.hasLiveAttempt(userId)).toBe(true);
      expect(controller.hasLiveAttempt(other)).toBe(false);
      await expect(controller.hostWorkout(next())).rejects.toThrow(
        "cloud-workout-exists",
      );
      await expect(
        controller.hostWorkout(controller.readDraft(userId)!),
      ).rejects.toThrow("cloud-authority-conflict");
      await controller.retry();
      expect(api.create).toHaveBeenCalledTimes(2);
      expect(controller.getSnapshot().phase).toBe("active");
      // Admitted: still live, so Start keeps retrying this session.
      expect(controller.hasLiveAttempt(userId)).toBe(true);
      await expect(controller.hostWorkout(next())).rejects.toThrow(
        "cloud-workout-exists",
      );
      await expect(
        controller.hostWorkout(controller.readDraft(userId)!),
      ).rejects.toThrow("cloud-authority-conflict");
      expect(api.create).toHaveBeenCalledTimes(2);
    });
    it("a finished session is not live; a workout marked by another transport is never hosted", async () => {
      await controller.hostWorkout(draft());
      server.participants[0].status = "saved";
      server.completion.status = "saved";
      await controller.refresh();
      expect(controller.readDraft(userId)?.status).toBe("completed");
      expect(controller.hasLiveAttempt(userId)).toBe(false);
      await expect(
        controller.hostWorkout({
          ...next(),
          together: { sessionId: "nearby", executionId: "nearby" },
        }),
      ).rejects.toThrow("cloud-authority-conflict");
    });
  });
  it("rejects foreign session and missing owner replies without replacing authoritative own draft", async () => {
    await controller.hostWorkout(draft());
    const original = server.sessionId;
    server.sessionId = randomUUID();
    await expect(controller.refresh()).rejects.toThrow(
      "cloud-authority-conflict",
    );
    server.sessionId = original;
    server.participants[0].userId = other;
    await expect(controller.refresh()).rejects.toThrow(
      "cloud-invalid-response",
    );
    expect(controller.readDraft(userId)?.userId).toBe(userId);
  });
  it("review detects incomplete sets and saved result amendments keep full local annotations", async () => {
    await controller.hostWorkout(draft());
    controller.setActive(false);
    const local = controller.readDraft(userId)!;
    local.exercises[0].sets[0].reps = null;
    controller.saveDraft(userId, local);
    controller.setActive(true);
    server.sharingActive = false;
    server.state = "closed";
    server.participants[0].status = "saved";
    await controller.refresh();
    const review = await controller.prepareReview();
    expect(review.omissions).toContain(
      "Incomplete sets remain on this device.",
    );
    await controller.reviewOwn(review.execution, review.token);
    expect(api.review).toHaveBeenCalledWith(
      server.sessionId,
      expect.any(String),
      expect.objectContaining({ execution: review.execution }),
    );
    expect(controller.readDraft(userId)?.status).toBe("completed");
  });
  it("refuses a fresh finish while a pending numeric edit is still unacknowledged", async () => {
    await controller.hostWorkout(draft());
    api.command = jest.fn(async () =>
      fail({
        kind: "api" as const,
        code: "network" as const,
        message: "offline",
      }),
    );
    const local = controller.readDraft(userId)!;
    local.exercises[0].sets[0].weightKg = 27;
    controller.saveDraft(userId, local);
    await expect(controller.retry()).rejects.toThrow("network");
    await expect(controller.finish(controller.reviewToken())).rejects.toThrow(
      "cloud-unsaved-work",
    );
    expect(controller.readDraft(userId)?.exercises[0].sets[0].weightKg).toBe(
      27,
    );
  });
  describe("Start again in the same workout after the session ended (PER-250)", () => {
    const logSet = () => {
      const local = controller.readDraft(userId)!;
      local.exercises[0].sets[0] = {
        ...local.exercises[0].sets[0],
        weightKg: 110,
        reps: 3,
        isCompleted: true,
      };
      controller.saveDraft(userId, local);
    };
    const startAgain = async (previous: string) => {
      const workout = controller.readDraft(userId)!;
      expect(workout.status).toBe("in_progress");
      expect(workout.together?.sessionId).toBe(previous);
      expect(controller.hasLiveAttempt(userId)).toBe(false);
      const held = server.participants[0]
        .execution!.exercises.flatMap((e) => e.sets)
        .filter((set) => set.completed)
        .map((set) => set.setId);
      server = snapshot();
      await controller.hostWorkout(workout);
      expect(api.create).toHaveBeenCalledTimes(2);
      // Each set the old session holds keeps its identity in the new one, so
      // the server can see it is carried over.
      const sent = jest
        .mocked(api.create)
        .mock.calls[1][1].ownExecution.exercises.flatMap((e) => e.sets)
        .filter((set) => set.completed)
        .map((set) => set.setId);
      for (const id of held) expect(sent).toContain(id);
      // The server settles the old session unrecorded: sets recorded once.
      expect(jest.mocked(api.create).mock.calls[1][1]).toMatchObject({
        replacesSessionId: previous,
      });
      expect(jest.mocked(api.create).mock.calls[0][1]).not.toHaveProperty(
        "replacesSessionId",
      );
      expect(controller.getSnapshot().phase).toBe("active");
      expect(controller.getSnapshot().snapshot!.sessionId).not.toBe(previous);
      const hosted = controller.readDraft(userId)!;
      expect(hosted.id).toBe("local-own");
      expect(hosted.together?.sessionId).toBe(server.sessionId);
      expect(server.participants[0].execution!.exercises[0].sets).toEqual([
        expect.objectContaining({ weightKg: 110, reps: 3 }),
      ]);
    };
    it.each([
      ["closed (End)", { state: "closed" as const, sharingActive: false }],
      [
        "expired",
        {
          sharingActive: false,
          endsAt: new Date(Date.now() - 60_000).toISOString(),
        },
      ],
      ["left (stop sharing)", { sharingActive: false }],
    ])(
      "a session the server reports %s is dead: Start hosts afresh with the logged sets",
      async (_label, ended) => {
        await controller.hostWorkout(draft());
        logSet();
        await controller.publishOwnDraft();
        const previous = server.sessionId;
        Object.assign(server, ended);
        await controller.refresh();
        expect(controller.getSnapshot().phase).toBe("private");
        await startAgain(previous);
      },
    );
    it("a session past its end on this device's clock is dead without asking the server", async () => {
      let clock = Date.now();
      controller.dispose();
      controller = new TogetherCloudController({
        api,
        db: adapter(db),
        randomUUID,
        now: () => clock,
      });
      controller.setAccount(userId);
      server.endsAt = new Date(clock + 4 * 3600_000).toISOString();
      await controller.hostWorkout(draft());
      logSet();
      await controller.publishOwnDraft();
      expect(controller.hasLiveAttempt(userId)).toBe(true);
      clock += 4 * 3600_000 + 1;
      const reads = jest.mocked(api.snapshot).mock.calls.length;
      await startAgain(server.sessionId);
      expect(api.snapshot).toHaveBeenCalledTimes(reads + 1);
    });
    it.each([
      ["sent", () => undefined, 1],
      [
        "refused for good",
        () =>
          jest.mocked(api.command).mockResolvedValueOnce(
            fail({
              kind: "api" as const,
              code: "server" as const,
              status: 403,
              message: "left",
              togetherCode: "FORBIDDEN",
            }),
          ),
        0,
      ],
    ])(
      "edits queued for an ended session are %s before Start hosts afresh",
      async (_label, answer, applied) => {
        await controller.hostWorkout(draft());
        const previous = server.sessionId;
        const send = jest.mocked(api.command).getMockImplementation()!;
        jest
          .mocked(api.command)
          .mockImplementation(async () =>
            fail({ kind: "api", code: "network", message: "offline" }),
          );
        logSet();
        await controller.publishOwnDraft().catch(() => {});
        expect(controller.getSnapshot().pendingCount).toBe(1);
        server.sharingActive = false;
        await controller.refresh();
        // Known ended, but the queued edit keeps it live until it is settled.
        expect(controller.hasLiveAttempt(userId)).toBe(true);
        // Offline: kept, and so is today's retry.
        expect(await controller.checkLiveAttempt(userId)).toBe(true);
        expect(controller.getSnapshot().pendingCount).toBe(1);
        jest.mocked(api.command).mockImplementation(send);
        answer();
        const logged = () =>
          server.participants[0].execution!.exercises.some((e) =>
            e.sets.some((set) => set.weightKg === 110),
          );
        expect(logged()).toBe(false);
        expect(await controller.checkLiveAttempt(userId)).toBe(false);
        expect(controller.getSnapshot().pendingCount).toBe(0);
        expect(logged()).toBe(applied === 1);
        expect(jest.mocked(api.command).mock.calls.at(-1)![0]).toBe(previous);
        await startAgain(previous);
      },
    );
    const refusedForGood = fail({
      kind: "api" as const,
      code: "server" as const,
      status: 403,
      message: "over",
      togetherCode: "FORBIDDEN",
    });
    const queue = (action: {
      method: string;
      args: unknown[];
      own?: boolean;
    }) => {
      const row = db
        .prepare(
          "SELECT payload FROM together_cloud_workout WHERE account_id = ?",
        )
        .get(userId) as { payload: string };
      const stored = JSON.parse(row.payload);
      stored.pending.push(action);
      db.prepare(
        "UPDATE together_cloud_workout SET payload = ? WHERE account_id = ?",
      ).run(JSON.stringify(stored), userId);
    };
    it.each([
      [
        "a plan edit",
        "command",
        (id: string) => [
          id,
          randomUUID(),
          {
            commandId: randomUUID(),
            expectedVersion: 0,
            target: { kind: "plan" },
            operation: { type: "rename" },
          },
        ],
      ],
      [
        "a partner-logging command",
        "command",
        (id: string) => [
          id,
          randomUUID(),
          {
            commandId: randomUUID(),
            expectedVersion: 0,
            target: { kind: "execution", athleteId: other },
            operation: { type: "rest", endsAt: null },
          },
        ],
      ],
      ["an invite", "invite", (id: string) => [id, randomUUID()]],
      ["a removal", "remove", (id: string) => [id, other, randomUUID(), 1]],
      ["stop sharing", "stopSharing", (id: string) => [id, randomUUID()]],
      ["a finish", "finish", (id: string) => [id, randomUUID(), 0, false]],
      [
        "a close",
        "close",
        (id: string) => [
          id,
          randomUUID(),
          { mode: "save_own", expectedRevision: 1, expectedOwnRevision: 0 },
        ],
      ],
    ] as const)(
      "%s the ended session refuses for good never holds Start: it hosts afresh",
      async (_label, method, args) => {
        await controller.hostWorkout(draft());
        logSet();
        await controller.publishOwnDraft();
        const previous = server.sessionId;
        (api as unknown as Record<string, jest.Mock>)[method] = jest.fn(
          async () => refusedForGood,
        );
        queue({ method, args: args(previous) as unknown as unknown[] });
        expect(controller.hasLiveAttempt(userId)).toBe(true);
        // Ended on the server; this device has not heard yet.
        server.sharingActive = false;
        expect(await controller.checkLiveAttempt(userId)).toBe(false);
        expect(
          (api as unknown as Record<string, jest.Mock>)[method],
        ).toHaveBeenCalledTimes(1);
        expect(controller.getSnapshot().pendingCount).toBe(0);
        await startAgain(previous);
      },
    );
    it("an ended session's queued action that cannot be sent (offline or 5xx) keeps today's retry", async () => {
      await controller.hostWorkout(draft());
      const previous = server.sessionId;
      server.sharingActive = false;
      await controller.refresh();
      expect(controller.hasLiveAttempt(userId)).toBe(false);
      (api as unknown as Record<string, jest.Mock>).invite = jest
        .fn()
        .mockResolvedValueOnce(
          fail({ kind: "api", code: "network", message: "offline" }),
        )
        .mockResolvedValueOnce(
          fail({
            kind: "api" as const,
            code: "server" as const,
            status: 503,
            message: "busy",
          }),
        )
        .mockResolvedValueOnce(refusedForGood);
      queue({ method: "invite", args: [previous, randomUUID()] });
      const queued = () =>
        JSON.parse(
          (
            db
              .prepare(
                "SELECT payload FROM together_cloud_workout WHERE account_id = ?",
              )
              .get(userId) as { payload: string }
          ).payload,
        ).pending.length;
      expect(await controller.checkLiveAttempt(userId)).toBe(true);
      expect(queued()).toBe(1);
      expect(await controller.checkLiveAttempt(userId)).toBe(true);
      expect(queued()).toBe(1);
      // Back online, refused for good: let go.
      expect(await controller.checkLiveAttempt(userId)).toBe(false);
      expect(queued()).toBe(0);
    });
    it("a session still open and shared stays live", async () => {
      await controller.hostWorkout(draft());
      await controller.refresh();
      expect(controller.hasLiveAttempt(userId)).toBe(true);
      await expect(
        controller.hostWorkout(controller.readDraft(userId)!),
      ).rejects.toThrow("cloud-authority-conflict");
    });
  });
  it("permission metadata missing from server never creates an implicit numeric consent", async () => {
    await controller.hostWorkout(draft());
    delete server.participants[0].numbersConsent;
    await controller.refresh();
    await expect(controller.numbersConsent([other])).rejects.toThrow(
      "cloud-invalid-response",
    );
  });
  it("rolls back failed personal detach handoff so the original draft stays accessible", async () => {
    const requestId = randomUUID();
    api.join = jest.fn(async () =>
      ok({
        requestId,
        sessionId: server.sessionId,
        status: "pending" as const,
      }),
    );
    api.joinStatus = jest.fn(async () =>
      ok({
        requestId,
        sessionId: server.sessionId,
        status: "rejected" as const,
      }),
    );
    await expect(
      controller.join({ sessionId: server.sessionId }, draft()),
    ).rejects.toThrow("cloud-join-rejected");
    expect(() =>
      controller.detachDraft(userId, () => {
        throw Error("personal disk full");
      }),
    ).toThrow("personal disk full");
    expect(controller.readDraft(userId)?.together?.transport).toBe("cloud");
    expect(controller.getSnapshot().canDetachDraft).toBe(true);
    const write = jest.fn();
    controller.detachDraft(userId, write);
    expect(write).toHaveBeenCalledWith(
      expect.objectContaining({ notes: "Keep notes" }),
    );
    expect(controller.readDraft(userId)).toBeNull();
  });
  it("reopens the SQLite file with stable own IDs and durable unacknowledged edits", async () => {
    controller.dispose();
    db.close();
    directory = mkdtempSync(join(tmpdir(), "together-cloud-"));
    const path = join(directory, "cloud.sqlite");
    db = new DatabaseSync(path);
    controller = new TogetherCloudController({
      api,
      db: adapter(db),
      randomUUID,
    });
    controller.setAccount(userId);
    await controller.hostWorkout(draft());
    controller.setActive(false);
    const local = controller.readDraft(userId)!;
    const marker = local.together;
    local.exercises[0].sets[0].weightKg = 45;
    controller.saveDraft(userId, local);
    controller.dispose();
    db.close();
    db = new DatabaseSync(path);
    controller = new TogetherCloudController({
      api,
      db: adapter(db),
      randomUUID,
    });
    controller.setAccount(other);
    expect(controller.readDraft(userId)).toBeNull();
    controller.setAccount(userId);
    expect(controller.readDraft(userId)?.together).toEqual(marker);
    expect(controller.readDraft(userId)?.exercises[0].sets[0].weightKg).toBe(
      45,
    );
    await controller.retry();
    expect(
      server.participants[0].execution!.exercises[0].sets[0].weightKg,
    ).toBe(45);
  });
  it("returns each mutation own result when another action is queued during the same drain", async () => {
    await controller.hostWorkout(draft());
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    api.invite = jest.fn(async () => {
      await gate;
      return ok({
        tokenId: other,
        token: "my-invite",
        expiresAt: "2026-10-06T00:00:00.000Z",
      });
    });
    api.delegation = jest.fn(async () => ok({ generation: 1, allowed: true }));
    const invite = controller.invite();
    const delegated = controller.delegation(true);
    release();
    expect((await invite).token).toBe("my-invite");
    await delegated;
  });
  it("explicitly saves only last supported sets while keeping a full unsupported draft active", async () => {
    await controller.hostWorkout(draft());
    controller.setActive(false);
    const local = controller.readDraft(userId)!;
    local.exercises[0].sets[0].rpe = 9;
    local.exercises[0].sets[0].weightKg = 77;
    controller.saveDraft(userId, local);
    controller.setActive(true);
    await controller.refresh();
    const review = await controller.prepareReview();
    expect(review.retainedLocalChanges).toBe(true);
    expect(review.execution.exercises[0].sets[0].weightKg).toBe(25);
    await controller.finish(review.token);
    expect(controller.readDraft(userId)?.status).toBe("in_progress");
    expect(controller.readDraft(userId)?.exercises[0].sets[0]).toMatchObject({
      weightKg: 77,
      rpe: 9,
    });
    await controller.refresh();
    expect(controller.readDraft(userId)?.exercises[0].sets[0].weightKg).toBe(
      77,
    );
  });
  it("preserves actual catalog category on remote-only drafts and guards late friend discovery", async () => {
    server.participants[0].exerciseCatalog[exerciseId].category = "cardio";
    server.participants[0].execution = { exercises: [] };
    await controller.resume(server.sessionId);
    expect(controller.readDraft(userId)?.exercises[0].category).toBe("cardio");
    expect((await controller.prepareReview()).retainedLocalChanges).toBe(true);
    let resolve!: (value: any) => void;
    api.friends = jest.fn(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    const search = controller.friends();
    controller.setAccount(other);
    resolve(ok({ data: [], nextCursor: null }));
    await expect(search).rejects.toThrow("cloud-cancelled");
  });
  it("waits for an invite queued during the previous drain tail refresh to actually complete", async () => {
    await controller.hostWorkout(draft());
    const originalSnapshot = api.snapshot;
    let releaseRefresh!: (value: unknown) => void;
    let refreshStarted!: () => void;
    const refreshEntered = new Promise<void>((r) => {
      refreshStarted = r;
    });
    api.snapshot = jest
      .fn()
      .mockImplementationOnce(() => {
        refreshStarted();
        return new Promise((resolve) => {
          releaseRefresh = resolve;
        });
      })
      .mockImplementation(originalSnapshot);
    const prior = controller.retry();
    await refreshEntered;
    let releaseInvite!: (
      value: Awaited<ReturnType<TogetherCloudApi["invite"]>>,
    ) => void;
    let inviteStarted!: () => void;
    const inviteEntered = new Promise<void>((r) => {
      inviteStarted = r;
    });
    api.invite = jest.fn(() => {
      inviteStarted();
      return new Promise((resolve) => {
        releaseInvite = resolve;
      });
    });
    let settled = false;
    const invite = controller.invite().then((value) => {
      settled = true;
      return value;
    });
    expect(api.invite).not.toHaveBeenCalled();
    releaseRefresh(ok(copy(server)));
    await inviteEntered;
    await prior;
    expect(settled).toBe(false);
    expect(controller.getSnapshot().pendingCount).toBe(1);
    releaseInvite(
      ok({
        tokenId: other,
        token: "tail-invite",
        expiresAt: "2026-10-06T00:00:00.000Z",
      }),
    );
    expect((await invite).token).toBe("tail-invite");
    expect(controller.getSnapshot().pendingCount).toBe(0);
  });
  it("propagates a command failure queued during tail refresh without premature success", async () => {
    await controller.hostWorkout(draft());
    const originalSnapshot = api.snapshot;
    let releaseRefresh!: (value: unknown) => void;
    let entered!: () => void;
    const refreshing = new Promise<void>((r) => {
      entered = r;
    });
    api.snapshot = jest
      .fn()
      .mockImplementationOnce(() => {
        entered();
        return new Promise((resolve) => {
          releaseRefresh = resolve;
        });
      })
      .mockImplementation(originalSnapshot);
    const prior = controller.retry();
    await refreshing;
    let releaseCommand!: (
      value: Awaited<ReturnType<TogetherCloudApi["command"]>>,
    ) => void;
    let sent!: () => void;
    const sending = new Promise<void>((r) => {
      sent = r;
    });
    api.command = jest.fn(() => {
      sent();
      return new Promise((resolve) => {
        releaseCommand = resolve;
      });
    });
    let settled = false;
    const command = controller
      .command({
        expectedVersion: 0,
        target: { kind: "execution", athleteId: userId },
        operation: { type: "rest", endsAt: null },
      })
      .then(
        () => {
          settled = true;
        },
        (error) => {
          settled = true;
          throw error;
        },
      );
    const failed = expect(command).rejects.toThrow("network");
    releaseRefresh(ok(copy(server)));
    await sending;
    await prior;
    expect(settled).toBe(false);
    releaseCommand(fail({ kind: "api", code: "network", message: "offline" }));
    await failed;
    expect(controller.getSnapshot().pendingCount).toBe(1);
  });
  it("drops a definitive stale control action and never retries it after restart", async () => {
    await controller.hostWorkout(draft());
    api.decide = jest.fn(async () =>
      fail({
        kind: "api" as const,
        code: "server" as const,
        message: "stale",
        togetherCode: "VERSION_CONFLICT",
      }),
    );
    await expect(controller.decide(other, "approve")).rejects.toThrow(
      "VERSION_CONFLICT",
    );
    expect(controller.getSnapshot().pendingCount).toBe(0);
    controller.dispose();
    controller = new TogetherCloudController({
      api,
      db: adapter(db),
      randomUUID,
    });
    controller.setAccount(userId);
    await controller.retry();
    expect(api.decide).toHaveBeenCalledTimes(1);
    api.invite = jest.fn(async () =>
      ok({
        tokenId: other,
        token: "fresh",
        expiresAt: "2026-10-06T00:00:00.000Z",
      }),
    );
    expect((await controller.invite()).token).toBe("fresh");
  });
  it.each(["finish", "close"] as const)(
    "preserves conflicting own edits and requires an explicit reviewed %s after refreshing authority",
    async (method) => {
      await controller.hostWorkout(draft());
      const original = api.command;
      let release!: (
        value: Awaited<ReturnType<TogetherCloudApi["command"]>>,
      ) => void;
      api.command = jest.fn(
        () =>
          new Promise((resolve) => {
            release = resolve;
          }),
      );
      const first = controller.readDraft(userId)!;
      first.exercises[0].sets[0].weightKg = 41;
      controller.saveDraft(userId, first);
      const second = controller.readDraft(userId)!;
      second.exercises[0].sets[0].weightKg = 42;
      controller.saveDraft(userId, second);
      const failed = expect(controller.retry()).rejects.toThrow(
        "VERSION_CONFLICT",
      );
      server.participants[0].ownRevision = 1;
      server.revision++;
      server.participants[0].execution!.exercises[0].sets[0].weightKg = 30;
      release(
        fail({
          kind: "api",
          code: "server",
          message: "stale",
          togetherCode: "VERSION_CONFLICT",
        }),
      );
      await failed;
      expect(controller.getSnapshot().pendingCount).toBe(0);
      expect(api.command).toHaveBeenCalledTimes(1);
      controller.dispose();
      controller = new TogetherCloudController({
        api,
        db: adapter(db),
        randomUUID,
      });
      controller.setAccount(userId);
      await controller.retry();
      expect(api.command).toHaveBeenCalledTimes(1);
      expect(controller.readDraft(userId)?.exercises[0].sets[0].weightKg).toBe(
        42,
      );
      const local = controller.readDraft(userId)!;
      local.notes = "Still logging locally";
      controller.saveDraft(userId, local);
      expect(controller.getSnapshot().pendingCount).toBe(0);
      api.command = jest.fn(original);
      api.close = jest.fn(async () =>
        ok({
          status: "saved",
          historyId: other,
          revision: server.revision,
          ownRevision: server.participants[0].ownRevision,
          sharingActive: false as const,
          recoveryMayBePending: true as const,
          acknowledgedStateOnly: true as const,
          mode: "save_own" as const,
        }),
      );
      const review = await controller.prepareReview();
      if (method === "finish") await controller.finish(review.token);
      else await controller.close("save_own", review.token);
      expect(api.command).toHaveBeenCalledWith(
        server.sessionId,
        expect.any(String),
        expect.objectContaining({ expectedVersion: 1 }),
      );
      expect(
        server.participants[0].execution!.exercises[0].sets[0].weightKg,
      ).toBe(42);
    },
  );
  it("retains an ambiguous owner operation with the identical idempotency key until its receipt is recovered", async () => {
    await controller.hostWorkout(draft());
    const original = api.command;
    let receipt: Awaited<ReturnType<TogetherCloudApi["command"]>>;
    api.command = jest.fn(async (...args) => {
      if (!receipt) {
        receipt = await original(...args);
        return fail({
          kind: "api" as const,
          code: "network" as const,
          message: "lost response",
        });
      }
      return receipt;
    });
    const local = controller.readDraft(userId)!;
    local.exercises[0].sets[0].weightKg = 44;
    controller.saveDraft(userId, local);
    await expect(controller.retry()).rejects.toThrow("network");
    expect(controller.getSnapshot().pendingCount).toBe(1);
    await controller.retry();
    expect((api.command as jest.Mock).mock.calls[0]).toEqual(
      (api.command as jest.Mock).mock.calls[1],
    );
    expect(server.participants[0].ownRevision).toBe(1);
    expect(controller.getSnapshot().pendingCount).toBe(0);
  });
  it("retains admitted authority after removal and completes the full own draft privately without solo detach", async () => {
    await controller.hostWorkout(draft());
    server.hostId = other;
    server.sharingActive = false;
    server.continuation = "solo";
    await controller.refresh();
    expect(controller.getSnapshot().phase).toBe("private");
    expect(() => controller.detachDraft(userId, () => {})).toThrow(
      "cloud-cannot-detach",
    );
    const local = controller.readDraft(userId)!;
    local.exercises[0].sets[0].weightKg = 46;
    controller.setActive(false);
    controller.saveDraft(userId, local);
    controller.setActive(true);
    await controller.refresh();
    const review = await controller.prepareReview();
    expect(review.execution.exercises[0].sets[0].weightKg).toBe(46);
    await controller.reviewOwn(review.execution, review.token);
    expect(controller.readDraft(userId)?.status).toBe("completed");
    expect(() => controller.detachDraft(userId, () => {})).toThrow(
      "cloud-cannot-detach",
    );
    expect(controller.readDraft(userId)?.together?.transport).toBe("cloud");
  });
  it("does not durably mutate a preview or notify storage subscribers, and commits retention only on explicit finish", async () => {
    await controller.hostWorkout(draft());
    controller.setActive(false);
    const local = controller.readDraft(userId)!;
    local.exercises[0].sets[0].rpe = 8;
    controller.saveDraft(userId, local);
    controller.setActive(true);
    await controller.refresh();
    const before = db
      .prepare("SELECT payload FROM together_cloud_workout WHERE account_id=?")
      .get(userId);
    const listener = jest.fn();
    const stop = controller.subscribe(listener);
    const first = await controller.prepareReview(),
      second = await controller.prepareReview();
    expect(first).toEqual(second);
    expect(first.retainedLocalChanges).toBe(true);
    expect(
      db
        .prepare(
          "SELECT payload FROM together_cloud_workout WHERE account_id=?",
        )
        .get(userId),
    ).toEqual(before);
    expect(listener).not.toHaveBeenCalled();
    stop();
    await controller.finish(first.token);
    const row = db
      .prepare("SELECT payload FROM together_cloud_workout WHERE account_id=?")
      .get(userId) as { payload: string };
    expect(JSON.parse(row.payload).retainedLocalChanges).toBe(true);
    expect(controller.readDraft(userId)?.exercises[0].sets[0].rpe).toBe(8);
  });
  it("does not prematurely clear PREV while consent is pending but fails closed on uncertainty and refetches after retry", async () => {
    await controller.hostWorkout(draft());
    api.previous = jest.fn(async () =>
      ok({
        sessionId: server.sessionId,
        ownerId: userId,
        revision: server.revision,
        consentVersion: 0,
        planVersion: server.planVersion,
        ownRevision: 0,
        values: [],
      }),
    );
    await controller.previous(userId);
    let release!: (
      value: Awaited<ReturnType<TogetherCloudApi["consent"]>>,
    ) => void;
    api.consent = jest.fn(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const pending = controller.numbersConsent([other]);
    const failed = expect(pending).rejects.toThrow("network");
    expect(controller.getSnapshot().previous[userId]).toBeDefined();
    release(fail({ kind: "api", code: "network", message: "timeout" }));
    await failed;
    expect(controller.getSnapshot().previous).toEqual({});
    api.consent = jest.fn(async () =>
      ok({
        sessionId: server.sessionId,
        ownerId: userId,
        version: 1,
        recipientIds: [other],
      }),
    );
    await controller.retry();
    await controller.previous(userId);
    expect(controller.getSnapshot().previous[userId]).toBeDefined();
  });
  it("rejects a stale finish once and retains the displayed full draft through the next authority refresh", async () => {
    await controller.hostWorkout(draft());
    const reviewed = await controller.prepareReview();
    server.participants[0].ownRevision = 1;
    server.revision++;
    server.participants[0].execution!.exercises[0].sets[0].weightKg = 33;
    api.finish = jest.fn(async () =>
      fail({
        kind: "api" as const,
        code: "server" as const,
        message: "stale",
        togetherCode: "VERSION_CONFLICT",
      }),
    );
    await expect(controller.finish(reviewed.token)).rejects.toThrow(
      "VERSION_CONFLICT",
    );
    expect(controller.getSnapshot().pendingCount).toBe(0);
    await controller.retry();
    expect(api.finish).toHaveBeenCalledTimes(1);
    expect(controller.readDraft(userId)?.exercises[0].sets[0].weightKg).toBe(
      25,
    );
    expect(controller.readDraft(userId)?.status).toBe("in_progress");
  });
  it.each(["active", "private"] as const)(
    "keeps canonical IDs stable for new sets added after conflict through %s completion",
    async (mode) => {
      await controller.hostWorkout(draft());
      server.participants[0].ownRevision = 1;
      server.revision++;
      const changed = controller.readDraft(userId)!;
      changed.exercises[0].sets[0].weightKg = 42;
      controller.saveDraft(userId, changed);
      await expect(controller.retry()).rejects.toThrow("VERSION_CONFLICT");
      await controller.retry();
      const callsBefore = (api.command as jest.Mock).mock.calls.length;
      const local = controller.readDraft(userId)!;
      local.exercises[0].sets.push({
        ...local.exercises[0].sets[0],
        id: "local-extra",
        setNumber: 2,
        weightKg: 48,
      });
      controller.saveDraft(userId, local);
      expect(controller.getSnapshot().pendingCount).toBe(0);
      expect(api.command).toHaveBeenCalledTimes(callsBefore);
      if (mode === "private") {
        server.sharingActive = false;
        server.continuation = "solo";
        await controller.refresh();
      }
      const first = await controller.prepareReview();
      expect(await controller.prepareReview()).toEqual(first);
      expect(first.execution.exercises[0].sets).toHaveLength(2);
      if (mode === "active") await controller.finish(first.token);
      else await controller.reviewOwn(first.execution, first.token);
      const completed = controller.readDraft(userId)!;
      expect(completed.status).toBe("completed");
      expect(completed.exercises[0].sets.map((set) => set.id)).toEqual([
        "local-set",
        "local-extra",
      ]);
      expect(completed.exercises[0].sets[1].weightKg).toBe(48);
      expect(controller.getSnapshot().pendingCount).toBe(0);
    },
  );
  it.each(["finish", "close", "private"] as const)(
    "refreshes conflict authority before immediate %s and requires the changed review again",
    async (method) => {
      await controller.hostWorkout(draft());
      if (method === "private") {
        server.sharingActive = false;
        server.continuation = "solo";
        await controller.refresh();
      }
      server.participants[0].ownRevision = 1;
      server.revision++;
      const local = controller.readDraft(userId)!;
      local.exercises[0].sets[0].weightKg = 49;
      controller.saveDraft(userId, local);
      await expect(controller.retry()).rejects.toThrow("VERSION_CONFLICT");
      const stale = await controller.prepareReview();
      const commit = (review: typeof stale) =>
        method === "finish"
          ? controller.finish(review.token)
          : method === "close"
            ? controller.close("save_own", review.token)
            : controller.reviewOwn(review.execution, review.token);
      api.close = jest.fn(async () =>
        ok({
          status: "saved" as const,
          historyId: randomUUID(),
          revision: server.revision,
          ownRevision: server.participants[0].ownRevision,
          sharingActive: false as const,
          recoveryMayBePending: true as const,
          acknowledgedStateOnly: true as const,
          mode: "save_own" as const,
        }),
      );
      const snapshots = api.snapshot;
      api.snapshot = jest.fn(async () =>
        fail({
          kind: "api" as const,
          code: "network" as const,
          message: "offline",
        }),
      );
      await expect(commit(stale)).rejects.toThrow("network");
      expect(api.command).toHaveBeenCalledTimes(1);
      expect(controller.getSnapshot().pendingCount).toBe(0);
      api.snapshot = snapshots;
      await expect(commit(stale)).rejects.toThrow("cloud-review-stale");
      expect(api.command).toHaveBeenCalledTimes(1);
      expect(controller.getSnapshot().pendingCount).toBe(0);
      const fresh = await controller.prepareReview();
      expect(fresh.execution).toEqual(stale.execution);
      expect(fresh.token).not.toBe(stale.token);
      await commit(fresh);
      expect(api.command).toHaveBeenLastCalledWith(
        server.sessionId,
        expect.any(String),
        expect.objectContaining({ expectedVersion: 1 }),
      );
      expect(controller.getSnapshot().pendingCount).toBe(0);
    },
  );
  it.each([false, true])(
    "does not reuse an in-flight poll for conflict authority (account change: %s)",
    async (changeAccount) => {
      await controller.hostWorkout(draft());
      const old = copy(server);
      server.participants[0].ownRevision = 1;
      server.revision++;
      const local = controller.readDraft(userId)!;
      local.exercises[0].sets[0].weightKg = 50;
      controller.saveDraft(userId, local);
      await expect(controller.retry()).rejects.toThrow("VERSION_CONFLICT");
      const shown = await controller.prepareReview();
      let release!: (
        v: Awaited<ReturnType<TogetherCloudApi["snapshot"]>>,
      ) => void;
      jest.mocked(api.snapshot).mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = resolve;
          }),
      );
      const poll = controller.refresh();
      const saving = controller.finish(shown.token);
      const rejected = expect(saving).rejects.toThrow(
        changeAccount ? "cloud-cancelled" : "cloud-review-stale",
      );
      const polled = changeAccount
        ? expect(poll).rejects.toThrow("cloud-cancelled")
        : poll;
      if (changeAccount) controller.setAccount(other);
      release(ok(old));
      await polled;
      await rejected;
      expect(api.command).toHaveBeenCalledTimes(1);
      expect(api.finish).not.toHaveBeenCalled();
    },
  );

  describe("Start checks the server before retrying a hosted session (PER-250)", () => {
    const hosted = async () => {
      await controller.hostWorkout(draft());
      expect(controller.hasLiveAttempt(userId)).toBe(true);
      return server.sessionId;
    };
    const hostsAfresh = async (previous: string) => {
      server = snapshot();
      await controller.hostWorkout(controller.readDraft(userId)!);
      expect(api.create).toHaveBeenCalledTimes(2);
      expect(controller.getSnapshot().snapshot!.sessionId).not.toBe(previous);
      expect(controller.getSnapshot().phase).toBe("active");
    };
    it("open, with this account active: still live, nothing marked", async () => {
      await hosted();
      expect(await controller.checkLiveAttempt(userId)).toBe(true);
      expect(controller.hasLiveAttempt(userId)).toBe(true);
    });
    it.each([
      ["closed", () => Object.assign(server, { state: "closed" })],
      [
        "expired or stopped",
        () => Object.assign(server, { sharingActive: false }),
      ],
      [
        "without this account as an active member",
        () => (server.participants[0].status = "finalizing"),
      ],
      [
        "without this account at all",
        () => (server.participants[0].userId = other),
      ],
      [
        "gone (404)",
        () =>
          jest.mocked(api.snapshot).mockResolvedValueOnce(
            fail({
              kind: "api" as const,
              code: "not_found" as const,
              status: 404,
              message: "gone",
              togetherCode: "NOT_FOUND",
            }),
          ),
      ],
    ])(
      "reported %s while this device still thinks it is live: marked dead, Start hosts afresh",
      async (_label, end) => {
        const previous = await hosted();
        end();
        expect(await controller.checkLiveAttempt(userId)).toBe(false);
        expect(controller.hasLiveAttempt(userId)).toBe(false);
        server.participants[0].userId = userId;
        await hostsAfresh(previous);
      },
    );
    it("offline or a failed read keeps today's retry, and says nothing", async () => {
      await hosted();
      const phase = controller.getSnapshot().phase;
      jest
        .mocked(api.snapshot)
        .mockResolvedValueOnce(
          fail({ kind: "api", code: "network", message: "offline" }),
        )
        .mockRejectedValueOnce(new Error("socket"))
        .mockResolvedValueOnce(
          fail({
            kind: "api" as const,
            code: "server" as const,
            status: 500,
            message: "boom",
          }),
        );
      for (let i = 0; i < 3; i++)
        expect(await controller.checkLiveAttempt(userId)).toBe(true);
      expect(controller.hasLiveAttempt(userId)).toBe(true);
      expect(controller.getSnapshot()).toMatchObject({
        phase,
        error: undefined,
      });
    });
    it("a slow read is abandoned after the timeout and keeps retry", async () => {
      await hosted();
      jest
        .mocked(api.snapshot)
        .mockImplementationOnce(() => new Promise(() => {}));
      const started = Date.now();
      expect(await controller.checkLiveAttempt(userId, 20)).toBe(true);
      expect(Date.now() - started).toBeLessThan(1000);
      expect(controller.hasLiveAttempt(userId)).toBe(true);
    });
    it("an account switch during the read changes nothing", async () => {
      await hosted();
      let answer!: (value: unknown) => void;
      jest
        .mocked(api.snapshot)
        .mockImplementationOnce(
          () => new Promise((resolve) => (answer = resolve)) as never,
        );
      const check = controller.checkLiveAttempt(userId);
      controller.setAccount(other);
      answer(ok({ ...copy(server), state: "closed" }));
      expect(await check).toBe(true);
      controller.setAccount(userId);
      expect(controller.hasLiveAttempt(userId)).toBe(true);
    });
    it("asks nothing for a dead record, an unadmitted start, or a joined session", async () => {
      const reads = () => jest.mocked(api.snapshot).mock.calls.length;
      expect(await controller.checkLiveAttempt(userId)).toBe(false);
      expect(await controller.checkLiveAttempt(other)).toBe(false);
      jest
        .mocked(api.create)
        .mockResolvedValueOnce(
          fail({ kind: "api", code: "network", message: "offline" }),
        );
      await expect(controller.hostWorkout(draft())).rejects.toThrow();
      const before = reads();
      // A pending create has no session to ask about: still retried.
      expect(await controller.checkLiveAttempt(userId)).toBe(true);
      expect(reads()).toBe(before);
    });
    it("a joined session is not checked with the server", async () => {
      await controller.join({ sessionId: server.sessionId });
      expect(controller.hasLiveAttempt(userId)).toBe(true);
      const before = jest.mocked(api.snapshot).mock.calls.length;
      server.state = "closed";
      expect(await controller.checkLiveAttempt(userId)).toBe(true);
      expect(api.snapshot).toHaveBeenCalledTimes(before);
    });
  });
  describe("online realtime socket (PER-64)", () => {
    type Socket = CloudSocketLike & { url: string; close: jest.Mock };
    let sockets: Socket[];
    let ticket: jest.Mock;
    const makeSocket = (url: string): CloudSocketLike => {
      const socket: Socket = {
        url,
        onopen: null,
        onmessage: null,
        onclose: null,
        onerror: null,
        close: jest.fn(),
      };
      sockets.push(socket);
      return socket;
    };
    const polls = () => jest.mocked(api.snapshot).mock.calls.length;
    beforeEach(() => {
      jest.useFakeTimers();
      sockets = [];
      ticket = jest.fn(async () =>
        ok({
          ticket: "tk",
          endpoint: "wss://ws.example/stage",
          expiresAt: "2026-10-14T00:01:00.000Z",
        }),
      );
      (api as { realtimeTicket?: unknown }).realtimeTicket = ticket;
      controller.dispose();
      controller = new TogetherCloudController({
        api,
        db: adapter(db),
        randomUUID,
        socket: makeSocket,
      });
      controller.setAccount(userId);
    });
    afterEach(() => {
      controller.dispose();
      jest.useRealTimers();
    });
    it("opens one socket per admission, refreshes on sync_required and polls slowly while open", async () => {
      await controller.hostWorkout(draft());
      await jest.advanceTimersByTimeAsync(0);
      expect(ticket).toHaveBeenCalledTimes(1);
      expect(ticket).toHaveBeenCalledWith(server.sessionId, expect.any(String));
      expect(sockets).toHaveLength(1);
      expect(sockets[0].url).toBe("wss://ws.example/stage?ticket=tk");
      sockets[0].onopen!();
      const before = polls();
      await jest.advanceTimersByTimeAsync(5000);
      expect(polls()).toBe(before);
      sockets[0].onmessage!({ data: '{"type":"sync_required"}' });
      await jest.advanceTimersByTimeAsync(0);
      expect(polls()).toBe(before + 1);
      sockets[0].onmessage!({ data: "not json" });
      sockets[0].onmessage!({ data: '{"type":"other"}' });
      sockets[0].onmessage!({ data: 42 });
      await jest.advanceTimersByTimeAsync(0);
      expect(polls()).toBe(before + 1);
      await jest.advanceTimersByTimeAsync(45_000);
      expect(polls()).toBe(before + 2);
      expect(ticket).toHaveBeenCalledTimes(1);
      expect(sockets).toHaveLength(1);
    });
    it("returns to the short poll and reconnects with backoff when the socket drops", async () => {
      await controller.hostWorkout(draft());
      await jest.advanceTimersByTimeAsync(0);
      sockets[0].onopen!();
      const before = polls();
      sockets[0].onclose!();
      await jest.advanceTimersByTimeAsync(999);
      expect(ticket).toHaveBeenCalledTimes(1);
      await jest.advanceTimersByTimeAsync(1);
      expect(ticket).toHaveBeenCalledTimes(2);
      expect(sockets).toHaveLength(2);
      await jest.advanceTimersByTimeAsync(4000);
      expect(polls()).toBe(before + 1);
      sockets[1].onerror!();
      await jest.advanceTimersByTimeAsync(1999);
      expect(ticket).toHaveBeenCalledTimes(2);
      await jest.advanceTimersByTimeAsync(1);
      expect(ticket).toHaveBeenCalledTimes(3);
      sockets[2].onopen!();
      sockets[2].onclose!();
      await jest.advanceTimersByTimeAsync(1000);
      expect(ticket).toHaveBeenCalledTimes(4);
    });
    it("closes the socket on cancel and never reconnects afterwards", async () => {
      await controller.hostWorkout(draft());
      await jest.advanceTimersByTimeAsync(0);
      sockets[0].onopen!();
      controller.cancel();
      expect(sockets[0].close).toHaveBeenCalledTimes(1);
      // Handlers are detached before close so a late close event cannot reconnect.
      expect(sockets[0].onclose).toBeNull();
      expect(sockets[0].onmessage).toBeNull();
      await jest.advanceTimersByTimeAsync(60_000);
      expect(ticket).toHaveBeenCalledTimes(1);
      expect(sockets).toHaveLength(1);
    });
    it("keeps the short poll and retries the ticket with backoff when the stage has no socket", async () => {
      ticket.mockImplementation(async () =>
        fail({
          kind: "api",
          code: "server",
          message: "unavailable",
          togetherCode: "UNAVAILABLE",
        }),
      );
      await controller.hostWorkout(draft());
      await jest.advanceTimersByTimeAsync(0);
      expect(ticket).toHaveBeenCalledTimes(1);
      expect(sockets).toHaveLength(0);
      const before = polls();
      await jest.advanceTimersByTimeAsync(5000);
      expect(polls()).toBe(before + 1);
      expect(ticket).toHaveBeenCalledTimes(3);
      controller.dispose();
      await jest.advanceTimersByTimeAsync(60_000);
      expect(ticket).toHaveBeenCalledTimes(3);
      expect(polls()).toBe(before + 1);
    });
  });
});

describe("sharing switches move on tap (PER-60)", () => {
  let db: DatabaseSync,
    api: TogetherCloudApi,
    controller: TogetherCloudController,
    server: CloudSnapshot;
  const consentApi = () =>
    jest.fn(
      async (
        _id: string,
        _key: string,
        kind: "numbers" | "previous",
        body: { expectedVersion: number; recipientIds: string[] },
      ): ReturnType<TogetherCloudApi["consent"]> => {
        const field = kind === "numbers" ? "numbersConsent" : "previousConsent";
        const current = server.participants[0][field]!;
        if (body.expectedVersion !== current.version)
          return fail({
            kind: "api",
            code: "server",
            message: "conflict",
            togetherCode: "VERSION_CONFLICT",
          });
        server.participants[0][field] = {
          version: current.version + 1,
          recipientIds: body.recipientIds,
        };
        return ok({
          sessionId: server.sessionId,
          ownerId: userId,
          ...server.participants[0][field]!,
        });
      },
    );
  const own = () =>
    controller
      .getSnapshot()
      .snapshot!.participants.find((p) => p.userId === userId)!;
  beforeEach(async () => {
    db = new DatabaseSync(":memory:");
    server = snapshot();
    api = {
      create: jest.fn(async (_key, d) => {
        server.plan = copy(d.plan);
        server.participants[0].execution = copy(d.ownExecution);
        return ok({
          sessionId: server.sessionId,
          revision: server.revision,
          snapshot: copy(server),
        });
      }),
      snapshot: jest.fn(async () => ok(copy(server))),
      requests: jest.fn(async () => ok({ data: [], nextCursor: null })),
      consent: consentApi(),
      delegation: jest.fn(async (_id, _key, allowed: boolean) => {
        server.participants[0].allowPartnerLogging = allowed;
        server.participants[0].delegationGeneration += 1;
        return ok({
          generation: server.participants[0].delegationGeneration,
          allowed,
        });
      }),
    } as unknown as TogetherCloudApi;
    controller = new TogetherCloudController({
      api,
      db: adapter(db),
      randomUUID,
    });
    controller.setAccount(userId);
    await controller.hostWorkout(draft());
  });
  afterEach(() => controller.dispose());

  it("shows a consent change immediately, keeps the acknowledged version, and does not flicker through ack and refresh", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const inner = api.consent as jest.Mock;
    api.consent = jest.fn(async (...args: unknown[]) => {
      await gate;
      return inner(...args);
    }) as unknown as TogetherCloudApi["consent"];
    const seen: string[][] = [];
    controller.subscribe(() =>
      seen.push([...own().numbersConsent!.recipientIds]),
    );
    const pending = controller.numbersConsent([other]);
    // Synchronous: the switch has already moved while the request is still
    // in flight, and the version is untouched until the server answers.
    expect(own().numbersConsent).toEqual({ version: 0, recipientIds: [other] });
    expect(controller.getSnapshot().pendingCount).toBe(1);
    release();
    await pending;
    expect(own().numbersConsent).toEqual({ version: 1, recipientIds: [other] });
    expect(controller.getSnapshot().pendingCount).toBe(0);
    // Every published state between tap and settle showed the intent.
    expect(seen.every((ids) => ids.includes(other))).toBe(true);
    expect(seen.length).toBeGreaterThan(0);
  });

  it("shows a delegation change immediately and holds it between acknowledgement and the refreshed snapshot", async () => {
    let releasePoll!: (
      value: Awaited<ReturnType<TogetherCloudApi["snapshot"]>>,
    ) => void;
    (api.snapshot as jest.Mock).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          releasePoll = resolve;
        }),
    );
    const pending = controller.delegation(true);
    expect(own().allowPartnerLogging).toBe(true);
    expect(own().delegationGeneration).toBe(0);
    for (let i = 0; i < 20 && !releasePoll; i++) await Promise.resolve();
    // Acknowledged by the server, refresh still in flight: the durable own
    // checkpoint carries the acknowledgement so the switch stays on.
    expect(api.delegation).toHaveBeenCalledTimes(1);
    expect(controller.getSnapshot().pendingCount).toBe(0);
    expect(own().allowPartnerLogging).toBe(true);
    expect(own().delegationGeneration).toBe(1);
    releasePoll(ok(copy(server)));
    await pending;
    expect(own().allowPartnerLogging).toBe(true);
    expect(controller.getSnapshot().phase).toBe("active");
  });

  it("reverts the switch and reports the code when the server definitively rejects a sharing change, keeping the session usable", async () => {
    api.consent = jest.fn(async () =>
      fail({
        kind: "api",
        code: "forbidden",
        message: "no",
        status: 403,
        togetherCode: "FORBIDDEN",
      }),
    ) as unknown as TogetherCloudApi["consent"];
    const pending = controller.previousConsent([other]);
    expect(own().previousConsent!.recipientIds).toEqual([other]);
    await expect(pending).rejects.toThrow("FORBIDDEN");
    expect(own().previousConsent).toEqual({ version: 0, recipientIds: [] });
    expect(controller.getSnapshot().pendingCount).toBe(0);
    expect(controller.getSnapshot().phase).toBe("active");
    expect(controller.getSnapshot().error).toBeUndefined();
    // The next change goes through normally.
    api.consent = consentApi();
    await controller.previousConsent([other]);
    expect(own().previousConsent).toEqual({
      version: 1,
      recipientIds: [other],
    });
  });

  it("drops a refused Who can join and says so, but keeps an offline one queued (PER-60)", async () => {
    api.visibility = jest.fn(async () =>
      fail({
        kind: "api",
        code: "forbidden",
        message: "no",
        status: 403,
        togetherCode: "FORBIDDEN",
      }),
    ) as unknown as TogetherCloudApi["visibility"];
    await expect(
      controller.visibility("friends", new Date().toISOString()),
    ).rejects.toThrow("cloud-visibility-refused");
    expect(controller.getSnapshot().pendingCount).toBe(0);
    expect(controller.getSnapshot().phase).toBe("active");
    api.visibility = jest.fn(async () =>
      fail({ kind: "api", code: "network", message: "offline" }),
    ) as unknown as TogetherCloudApi["visibility"];
    await expect(
      controller.visibility("friends", new Date().toISOString()),
    ).rejects.toThrow("network");
    expect(controller.getSnapshot().pendingCount).toBe(1);
    // Queued, so the host's choice is what the controller reports.
    expect(controller.getSnapshot().pendingVisibility).toBe("friends");
    // Refused on reconnect: dropped, and nothing of it is left to show.
    api.visibility = jest.fn(async () =>
      fail({
        kind: "api",
        code: "forbidden",
        message: "no",
        status: 403,
        togetherCode: "FORBIDDEN",
      }),
    ) as unknown as TogetherCloudApi["visibility"];
    await controller.retry().catch(() => {});
    expect(controller.getSnapshot().pendingCount).toBe(0);
    expect(controller.getSnapshot().pendingVisibility).toBeUndefined();
  });

  it("a refused admit is dropped and the host's own set queued after it still reaches the server (PER-60)", async () => {
    api.decide = jest.fn(async () =>
      fail({
        kind: "api",
        code: "server",
        message: "no",
        status: 400,
        togetherCode: "INVALID_SCHEMA",
      }),
    ) as unknown as TogetherCloudApi["decide"];
    api.command = jest.fn(async (_id, _key, c: CloudCommand) => {
      const p = server.participants[0];
      const op = c.operation as {
        planExerciseId: string;
        set: {
          setId: string;
          reps: number;
          weightKg: number;
          completed: boolean;
        };
      };
      const e = p.execution!.exercises.find(
        (x) => x.planExerciseId === op.planExerciseId,
      )!;
      e.sets = e.sets.map((set) => (set.setId === op.set.setId ? op.set : set));
      p.ownRevision++;
      server.revision++;
      return ok({
        commandId: c.commandId,
        revision: server.revision,
        event: { newVersion: p.ownRevision },
      });
    }) as unknown as TogetherCloudApi["command"];
    await expect(controller.decide(randomUUID(), "approve")).rejects.toThrow(
      "INVALID_SCHEMA",
    );
    // Dropped: nothing left to retry, and the session stays usable.
    expect(controller.getSnapshot().pendingCount).toBe(0);
    expect(controller.getSnapshot().phase).toBe("active");
    const edit = controller.readDraft(userId)!;
    edit.exercises[0].sets[0].reps = 12;
    controller.saveDraft(userId, edit);
    await controller.retry();
    expect(server.participants[0].execution!.exercises[0].sets[0].reps).toBe(
      12,
    );
    expect(api.decide).toHaveBeenCalledTimes(1);
    expect(controller.getSnapshot().pendingCount).toBe(0);
  });

  it("an admit that fails on the network stays queued and is sent on reconnect (PER-60)", async () => {
    api.decide = jest.fn(async () =>
      fail({ kind: "api", code: "network", message: "offline" }),
    ) as unknown as TogetherCloudApi["decide"];
    const requestId = randomUUID();
    await expect(controller.decide(requestId, "approve")).rejects.toThrow(
      "network",
    );
    expect(controller.getSnapshot().pendingCount).toBe(1);
    api.decide = jest.fn(async () =>
      ok(copy(server)),
    ) as unknown as TogetherCloudApi["decide"];
    await controller.retry();
    expect(api.decide).toHaveBeenCalledWith(
      server.sessionId,
      requestId,
      expect.any(String),
      expect.objectContaining({ decision: "approve" }),
    );
    expect(controller.getSnapshot().pendingCount).toBe(0);
  });

  it("an accepted Who can join is not called refused when the refresh after it fails (PER-60)", async () => {
    api.visibility = jest.fn(async () => ok({ revision: 1 }));
    const snapshot = api.snapshot;
    api.snapshot = jest.fn(async () =>
      fail({ kind: "api", code: "network", message: "offline" }),
    ) as unknown as TogetherCloudApi["snapshot"];
    // The server took it; only the closing refresh failed.
    await expect(
      controller.visibility("friends", new Date().toISOString()),
    ).resolves.toBeUndefined();
    expect(api.visibility).toHaveBeenCalled();
    expect(controller.getSnapshot().pendingCount).toBe(0);
    // Accepted, so it shows even though the refresh failed.
    expect(controller.getSnapshot().snapshot?.audience).toBe("friends");
    api.snapshot = snapshot;
    // A refresh from an older server that leaves audience out keeps it.
    await controller.refresh();
    expect(controller.getSnapshot().snapshot?.audience).toBe("friends");
    // A server that reports one wins.
    server.audience = "private";
    await controller.refresh();
    expect(controller.getSnapshot().snapshot?.audience).toBe("private");
    delete server.audience;
  });

  it("keeps the intent pending through a network fault and applies it on retry", async () => {
    const inner = api.consent as jest.Mock;
    api.consent = jest.fn(async () =>
      fail({ kind: "api", code: "network", message: "offline" }),
    ) as unknown as TogetherCloudApi["consent"];
    await expect(controller.numbersConsent([other])).rejects.toThrow("network");
    expect(controller.getSnapshot().phase).toBe("reconnecting");
    expect(controller.getSnapshot().pendingCount).toBe(1);
    expect(own().numbersConsent!.recipientIds).toEqual([other]);
    api.consent = inner as unknown as TogetherCloudApi["consent"];
    await controller.retry();
    expect(controller.getSnapshot().pendingCount).toBe(0);
    expect(own().numbersConsent).toEqual({ version: 1, recipientIds: [other] });
    expect(server.participants[0].numbersConsent!.recipientIds).toEqual([
      other,
    ]);
  });

  it("applies a later tap on top of an earlier pending one in the published snapshot", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const inner = api.consent as jest.Mock;
    let first = true;
    api.consent = jest.fn(async (...args: unknown[]) => {
      if (first) {
        first = false;
        await gate;
      }
      return inner(...args);
    }) as unknown as TogetherCloudApi["consent"];
    const on = controller.numbersConsent([other]);
    const off = controller.numbersConsent([]);
    expect(own().numbersConsent!.recipientIds).toEqual([]);
    expect(controller.getSnapshot().pendingCount).toBe(2);
    release();
    await Promise.all([on, off]);
    expect(own().numbersConsent).toEqual({ version: 2, recipientIds: [] });
  });
});
