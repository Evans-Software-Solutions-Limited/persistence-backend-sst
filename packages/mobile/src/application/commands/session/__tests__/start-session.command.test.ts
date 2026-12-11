import { startSessionCommand } from "../start-session.command";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { Workout } from "@/domain/models/workout";

const buildWorkout = (overrides: Partial<Workout> = {}): Workout => ({
  id: "wk-1",
  name: "Push Day",
  description: null,
  createdBy: "user-1",
  visibility: "private",
  estimatedDurationMinutes: 45,
  showInOwnerLibrary: overrides.showInOwnerLibrary ?? true,
  exercises: [
    {
      id: "we-1",
      exerciseId: "ex-bench",
      sortOrder: 0,
      supersetGroup: null,
      targetSets: 3,
      targetRepsMin: 8,
      targetRepsMax: 12,
      targetDurationSeconds: null,
      restSeconds: 90,
      notes: null,
      exercise: null,
    },
  ],
  createdAt: "2026-04-28T00:00:00Z",
  updatedAt: "2026-04-28T00:00:00Z",
  ...overrides,
});

describe("startSessionCommand", () => {
  let storage: InMemoryStorageAdapter;
  let nextId = 0;
  const generateId = () => `id-${++nextId}`;
  const now = () => new Date("2026-05-05T10:00:00.000Z");

  beforeEach(() => {
    storage = new InMemoryStorageAdapter();
    nextId = 0;
  });

  it("creates an in_progress session from a workout template + caches it", () => {
    const result = startSessionCommand(
      { storage, generateId, userId: "user-1", now },
      { workout: buildWorkout() },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.workoutId).toBe("wk-1");
    expect(result.value.status).toBe("in_progress");
    expect(result.value.exercises).toHaveLength(1);
    expect(storage.getActiveSession("user-1")?.id).toBe(result.value.id);
  });

  it("persists Loadout provenance independently of the parent relationship", () => {
    const result = startSessionCommand(
      { storage, generateId, userId: "user-1", now },
      {
        workout: buildWorkout({
          parentWorkoutId: null,
          variationKind: "loadout",
        }),
      },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.templateVariationKind).toBe("loadout");
    expect(storage.getActiveSession("user-1")?.templateVariationKind).toBe(
      "loadout",
    );
  });

  it("stamps the coach on-behalf client onto the session so it persists in SQLite (M18 Start-live)", () => {
    const result = startSessionCommand(
      { storage, generateId, userId: "coach-1", now },
      {
        workout: buildWorkout(),
        withClient: { id: "client-9", name: "Jordan", initials: "JB" },
      },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.withClient).toEqual({
      id: "client-9",
      name: "Jordan",
      initials: "JB",
    });
    // Round-trips through the cache (the existence authority).
    expect(storage.getActiveSession("coach-1")?.withClient?.id).toBe(
      "client-9",
    );
  });

  it("leaves withClient null for a normal athlete session", () => {
    const result = startSessionCommand(
      { storage, generateId, userId: "user-1", now },
      { workout: buildWorkout() },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.withClient).toBeNull();
  });

  it("creates a Quick Start (empty) session when no workout supplied", () => {
    const result = startSessionCommand({
      storage,
      generateId,
      userId: "user-1",
      now,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.workoutId).toBeNull();
    expect(result.value.templateVariationKind).toBeNull();
    expect(result.value.exercises).toEqual([]);
    expect(result.value.name).toBe("Quick Workout");
  });

  it("seeds a retrospective session on the previous local day", () => {
    const result = startSessionCommand(
      { storage, generateId, userId: "user-1", now },
      { retrospective: true },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const completed = new Date(result.value.retrospectiveCompletedAt!);
    expect(completed.getFullYear()).toBe(2026);
    expect(completed.getMonth()).toBe(4);
    expect(completed.getDate()).toBe(4);
    expect(completed.getHours()).toBe(12);
    expect(result.value.retrospectiveDurationSeconds).toBe(3600);
    // Keep the live-session age anchor at the moment this flow was opened.
    // Finalisation derives the historical workout start from duration.
    expect(result.value.startedAt).toBe(now().toISOString());
  });

  it("invalidates the dashboard cache (M2 learning #3)", () => {
    const spy = jest.spyOn(storage, "invalidateDashboard");
    startSessionCommand({ storage, generateId, userId: "user-1", now });
    expect(spy).toHaveBeenCalledWith("user-1");
  });

  it("idempotent guard: returns ACTIVE_SESSION_EXISTS when one is already in progress", () => {
    const first = startSessionCommand(
      { storage, generateId, userId: "user-1", now },
      { workout: buildWorkout() },
    );
    expect(first.ok).toBe(true);

    const second = startSessionCommand(
      { storage, generateId, userId: "user-1", now },
      { workout: buildWorkout({ name: "Pull Day" }) },
    );
    expect(second.ok).toBe(false);
    if (second.ok) return;
    expect(second.error.code).toBe("ACTIVE_SESSION_EXISTS");
    expect(second.error.existing.workoutId).toBe("wk-1");
  });

  it("isolates by userId: User B's start does not see User A's session", () => {
    startSessionCommand(
      { storage, generateId, userId: "user-A", now },
      { workout: buildWorkout() },
    );
    const result = startSessionCommand(
      { storage, generateId, userId: "user-B", now },
      { workout: buildWorkout() },
    );
    expect(result.ok).toBe(true);
  });

  it("does not enqueue any sync mutation (sets flush only on Finish)", () => {
    startSessionCommand(
      { storage, generateId, userId: "user-1", now },
      { workout: buildWorkout() },
    );
    expect(storage.getPendingMutations()).toEqual([]);
  });

  it("falls back to new Date() when no clock is provided", () => {
    const before = Date.now();
    const result = startSessionCommand(
      { storage, generateId, userId: "user-1" },
      { workout: buildWorkout() },
    );
    const after = Date.now();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const startedMs = Date.parse(result.value.startedAt);
    expect(startedMs).toBeGreaterThanOrEqual(before);
    expect(startedMs).toBeLessThanOrEqual(after);
  });
  describe("pre-fill (Brad, 11 Dec: targets are never entered values)", () => {
    const rangedWorkout = () =>
      buildWorkout({
        exercises: [
          {
            ...buildWorkout().exercises[0]!,
            setTargets: [
              { reps: 8, repsMax: 10 },
              { reps: 8, repsMax: 10 },
              { reps: 6 },
            ],
            exercise: {
              id: "ex-bench",
              name: "Bench Press",
              category: "strength",
              difficultyLevel: "intermediate",
              videoUrl: null,
              thumbnailUrl: null,
            },
          },
        ],
      });

    it("an exercise with no completed history and a rep-range target starts with empty inputs", () => {
      const result = startSessionCommand(
        { storage, generateId, userId: "user-1", now },
        { workout: rangedWorkout() },
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const sets = result.value.exercises[0]!.sets;
      expect(sets).toHaveLength(3);
      expect(sets.map((s) => [s.reps, s.weightKg])).toEqual([
        [null, null],
        [null, null],
        [null, null],
      ]);
    });

    it("an exercise with completed history pre-fills each set's last reps", () => {
      storage.upsertRecentSets("user-1", [
        {
          exerciseId: "ex-bench",
          setNumber: 1,
          weightKg: 80,
          reps: 9,
          recordedAt: "2026-05-01T10:00:00.000Z",
        },
        {
          exerciseId: "ex-bench",
          setNumber: 2,
          weightKg: 80,
          reps: 7,
          recordedAt: "2026-05-01T10:00:00.000Z",
        },
      ]);
      const result = startSessionCommand(
        { storage, generateId, userId: "user-1", now },
        { workout: rangedWorkout() },
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const sets = result.value.exercises[0]!.sets;
      // Set 3 was never completed, so it stays empty rather than taking
      // its target; the weight is never pre-filled.
      expect(sets.map((s) => s.reps)).toEqual([9, 7, null]);
      expect(sets.every((s) => s.weightKg === null)).toBe(true);
    });

    it("another user's history never pre-fills", () => {
      storage.upsertRecentSets("user-2", [
        {
          exerciseId: "ex-bench",
          setNumber: 1,
          weightKg: 80,
          reps: 9,
          recordedAt: "2026-05-01T10:00:00.000Z",
        },
      ]);
      const result = startSessionCommand(
        { storage, generateId, userId: "user-1", now },
        { workout: rangedWorkout() },
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.exercises[0]!.sets[0]!.reps).toBeNull();
    });

    it("a coach running a client's session gets no pre-fill from the coach's own lifts", () => {
      storage.upsertRecentSets("coach-1", [
        {
          exerciseId: "ex-bench",
          setNumber: 1,
          weightKg: 120,
          reps: 5,
          recordedAt: "2026-05-01T10:00:00.000Z",
        },
      ]);
      const result = startSessionCommand(
        { storage, generateId, userId: "coach-1", now },
        {
          workout: rangedWorkout(),
          withClient: { id: "client-9", name: "Jordan", initials: "JB" },
        },
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(
        result.value.exercises[0]!.sets.every((s) => s.reps === null),
      ).toBe(true);
    });
  });
});
