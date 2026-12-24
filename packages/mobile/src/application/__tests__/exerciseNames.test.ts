import { setCurrentLanguage } from "@persistence/i18n";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { Exercise } from "@/domain/models/exercise";
import type { WorkoutSession } from "@/domain/models/session";
import type { Workout } from "@/domain/models/workout";
import { withExerciseNames } from "../exerciseNames";

const USER = "user-1";
const AT = "2026-12-01T10:00:00.000Z";

const row = (over: Partial<Exercise> = {}): Exercise => ({
  id: "squat",
  name: "Back Squat",
  description: null,
  instructions: null,
  category: "strength",
  difficulty: "intermediate",
  primaryMuscleGroups: [],
  secondaryMuscleGroups: [],
  equipment: [],
  videoUrl: null,
  thumbnailUrl: null,
  isCustom: false,
  createdBy: null,
  ...over,
});
const GERMAN = row({ name: "Kniebeuge", nameEn: "Back Squat" });
const OWN = row({
  id: "own",
  name: "My Press",
  isCustom: true,
  createdBy: USER,
});

const session = (names: Record<string, string>): WorkoutSession => ({
  id: "s1",
  userId: USER,
  workoutId: null,
  name: "Leg day",
  status: "in_progress",
  startedAt: AT,
  completedAt: null,
  notes: null,
  exercises: Object.entries(names).map(([exerciseId, exerciseName], i) => ({
    id: `se-${exerciseId}`,
    sessionId: "s1",
    exerciseId,
    exerciseName,
    sortOrder: i,
    supersetGroup: null,
    isSubstituted: false,
    originalExerciseId: null,
    notes: null,
    sets: [],
  })),
});
const workout = (name: string) =>
  ({
    id: "w1",
    name: "Leg day",
    description: null,
    createdBy: USER,
    visibility: "private",
    estimatedDurationMinutes: 45,
    showInOwnerLibrary: true,
    createdAt: AT,
    updatedAt: AT,
    exercises: [
      { id: "we1", exerciseId: "squat", exercise: { id: "squat", name } },
    ],
  }) as unknown as Workout;
const record = (exerciseName: string, exerciseId = "squat") =>
  ({
    id: `pr-${exerciseId}`,
    userId: USER,
    exerciseId,
    exerciseName,
    recordType: "1rm",
    value: 100,
    unit: "kg",
    achievedAt: AT,
  }) as never;

function open(library: Exercise[], synced?: "de") {
  const inner = new InMemoryStorageAdapter();
  void inner.initialize();
  inner.cacheExercises(library);
  if (synced) inner.setLastSyncedAt("exercises:de", AT);
  return { inner, storage: withExerciseNames(inner) };
}
const names = (s: WorkoutSession | null) =>
  s?.exercises.map((e) => e.exerciseName);

afterEach(() => setCurrentLanguage("en"));

describe("a phone that has only been in English", () => {
  it("gets and saves exactly what it did before", () => {
    const { inner, storage } = open([row({ name: "Renamed Squat" })]);
    const lookUp = jest.spyOn(inner, "getCachedExercise");
    const saved = session({ squat: "Back Squat" });
    const write = jest.spyOn(inner, "cacheActiveSession");
    storage.cacheActiveSession(USER, saved);
    expect(write.mock.calls[0]![1]).toBe(saved);
    expect(storage.getActiveSession(USER)).toEqual(
      inner.getActiveSession(USER),
    );
    storage.cacheWorkoutDetail(USER, workout("Back Squat"));
    expect(storage.getCachedWorkoutDetail(USER, "w1")).toEqual(
      inner.getCachedWorkoutDetail(USER, "w1"),
    );
    expect(lookUp).not.toHaveBeenCalled();
  });
});

describe("in German", () => {
  beforeEach(() => setCurrentLanguage("de"));

  it("shows saved English names in German, everywhere they are kept", () => {
    const { inner, storage } = open([GERMAN], "de");
    inner.cacheActiveSession(USER, session({ squat: "Back Squat" }));
    inner.cachePersonalRecords(USER, [record("Back Squat")]);
    inner.cacheWorkoutDetail(USER, workout("Back Squat"));
    inner.cacheYouRemote(USER, "recap:month", {
      top: [{ exerciseId: "squat", exerciseName: "Back Squat" }],
    });
    expect(names(storage.getActiveSession(USER))).toEqual(["Kniebeuge"]);
    expect(storage.getPersonalRecords(USER)[0]!.exerciseName).toBe("Kniebeuge");
    const saved = storage.getCachedWorkoutDetail(USER, "w1")!.workout;
    expect(saved.exercises[0]!.exercise!.name).toBe("Kniebeuge");
    // The workout's own name is somebody's words.
    expect(saved.name).toBe("Leg day");
    expect(storage.getCachedYouRemote(USER, "recap:month")!.payload).toEqual({
      top: [{ exerciseId: "squat", exerciseName: "Kniebeuge" }],
    });
  });

  it("saves a session in English, and carries that name for sharing", () => {
    const { inner, storage } = open([GERMAN, OWN], "de");
    storage.cacheActiveSession(
      USER,
      session({ squat: "Kniebeuge", own: "My Press" }),
    );
    expect(names(inner.getActiveSession(USER))).toEqual([
      "Back Squat",
      "My Press",
    ]);
    const shown = storage.getActiveSession(USER)!;
    expect(shown.exercises.map((e) => e.exerciseNameEn)).toEqual([
      "Back Squat",
      undefined,
    ]);
    // Saving what was read keeps the extra name out of the database.
    const write = jest.spyOn(inner, "saveTrainingLogEntry");
    storage.saveTrainingLogEntry(USER, shown);
    const written = write.mock.calls[0]![1];
    expect(names(written)).toEqual(["Back Squat", "My Press"]);
    expect("exerciseNameEn" in written.exercises[0]!).toBe(false);
  });

  it("translates the training log", () => {
    const { inner, storage } = open([GERMAN], "de");
    inner.saveTrainingLogEntry(USER, {
      ...session({ squat: "Back Squat" }),
      status: "completed",
      completedAt: AT,
    });
    expect(storage.getTrainingLog(USER).map(names)).toEqual([["Kniebeuge"]]);
    expect(names(storage.getTrainingLogEntry(USER, "s1"))).toEqual([
      "Kniebeuge",
    ]);
  });

  it("keeps the saved name when the library can't answer", () => {
    // Offline since the change: the library is still English, and the server
    // had already sent one name in German.
    const { inner, storage } = open([row(), OWN]);
    inner.cachePersonalRecords(USER, [
      record("Kniebeuge"),
      record("My Press", "own"),
      record("Deleted Lift", "gone"),
    ]);
    expect(
      storage
        .getPersonalRecords(USER)
        .map((r) => r.exerciseName)
        .sort(),
    ).toEqual(["Deleted Lift", "Kniebeuge", "My Press"]);
  });

  it("never shows a blank name", () => {
    const { inner, storage } = open(
      [row({ name: "  ", nameEn: "Back Squat" })],
      "de",
    );
    inner.cachePersonalRecords(USER, [record("Back Squat")]);
    expect(storage.getPersonalRecords(USER)[0]!.exerciseName).toBe(
      "Back Squat",
    );
  });

  it("uses new names as soon as the library is replaced", () => {
    const { inner, storage } = open([row()]);
    inner.cachePersonalRecords(USER, [record("Back Squat")]);
    const shown = () => storage.getPersonalRecords(USER)[0]!.exerciseName;
    expect(shown()).toBe("Back Squat");
    storage.cacheExercises([GERMAN]);
    expect(shown()).toBe("Kniebeuge");
  });
});

it("back in English, names saved in German read in English again", () => {
  const { inner, storage } = open([GERMAN], "de");
  inner.cachePersonalRecords(USER, [record("Kniebeuge")]);
  // Before the library has been fetched again, then after.
  expect(storage.getPersonalRecords(USER)[0]!.exerciseName).toBe("Back Squat");
  storage.cacheExercises([row()]);
  expect(storage.getPersonalRecords(USER)[0]!.exerciseName).toBe("Back Squat");
});

it("leaves an empty cache empty", () => {
  const { storage } = open([GERMAN], "de");
  setCurrentLanguage("de");
  expect(storage.getActiveSession(USER)).toBeNull();
  expect(storage.getCachedWorkoutDetail(USER, "none")).toBeNull();
});
