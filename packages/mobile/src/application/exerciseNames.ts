import { currentLanguage, SUPPORTED_LANGUAGES } from "@persistence/i18n";
import type { Exercise } from "@/domain/models/exercise";
import type { WorkoutSession } from "@/domain/models/session";
import type { StoragePort } from "@/domain/ports/storage.port";
import { exerciseSyncKey } from "@/application/queries/exercises.query";

/**
 * Exercise names in the language on screen (PER-246).
 *
 * Workouts, sessions and records are saved on the phone with a copy of each
 * exercise's name. They are looked up again by exercise ID as they are read,
 * in the exercise library, which `refreshExerciseCache` keeps in the language
 * on screen. A name the library can't answer for stays as it was saved: an
 * exercise someone made themselves, one since deleted, or one not downloaded.
 * So a name is never blank.
 *
 * What is saved doesn't change with the language. A session is written with
 * the English names, whatever was on screen when it was logged.
 */

type Row = Pick<Exercise, "name" | "nameEn"> | null;

/** The built-in exercise's name to show, or null to keep the saved one. */
function shownName(row: Row): string | null {
  if (!row) return null;
  // An English library can't tell what the saved name should be in German.
  if (currentLanguage() !== "en") return (row.nameEn && row.name) || null;
  return row.nameEn || row.name || null;
}

type Named = {
  exerciseId?: unknown;
  exerciseName?: unknown;
  name?: unknown;
  exercise?: unknown;
};

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null;

/**
 * Every exercise in `value` with its name from `nameOf`: `exerciseName` or
 * `name` beside an `exerciseId`, and a workout row's `exercise.name`. The same
 * object comes back when nothing changed.
 */
function rename<T>(value: T, nameOf: (id: string) => string | null): T {
  if (Array.isArray(value)) {
    const next = value.map((v) => rename(v, nameOf));
    return next.some((v, i) => v !== value[i]) ? (next as T) : value;
  }
  if (!isObject(value)) return value;
  const changed: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    const next = isObject(child) ? rename(child, nameOf) : child;
    if (next !== child) changed[key] = next;
  }
  const row = value as Named;
  if (typeof row.exerciseId === "string") {
    const name = nameOf(row.exerciseId);
    if (name) {
      for (const key of ["exerciseName", "name"] as const)
        if (typeof row[key] === "string" && row[key] !== name)
          changed[key] = name;
      if (isObject(row.exercise) && row.exercise.name !== name)
        changed.exercise = { ...row.exercise, name };
    }
  }
  return Object.keys(changed).length > 0 ? { ...value, ...changed } : value;
}

/** Reads that answer with exercise names saved earlier. */
const NAMED_READS = [
  "getTrainingLogRecords",
  "getRecordResponse",
  "getPersonalRecords",
  "getCachedWorkoutsList",
  "getCachedWorkoutDetail",
  "getCachedCoachWorkoutLibrary",
  "getCachedHome",
  "getCachedDashboard",
  "getCachedYouRemote",
  "getCachedCoachClientTraining",
] as const satisfies readonly (keyof StoragePort)[];

const SESSION_READS = [
  "getActiveSession",
  "getLatestSession",
  "getTrainingLog",
  "getTrainingLogEntry",
] as const satisfies readonly (keyof StoragePort)[];

const SESSION_WRITES = [
  "cacheActiveSession",
  "saveTrainingLogEntry",
] as const satisfies readonly (keyof StoragePort)[];

/** Writes that change the library a name is looked up in. */
const LIBRARY_WRITES = [
  "cacheExercises",
  "saveCustomExercise",
  "removeCachedExercise",
  "swapLocalExerciseId",
  "clearAll",
] as const satisfies readonly (keyof StoragePort)[];

type Method = (...args: unknown[]) => unknown;

/**
 * The app's storage with exercise names in the language on screen. Nothing is
 * looked up on a phone that has only ever been in English.
 */
export function withExerciseNames(storage: StoragePort): StoragePort {
  let otherLanguageUsed = false;
  const inUse = () =>
    (otherLanguageUsed ||= SUPPORTED_LANGUAGES.some(
      (l) =>
        l !== "en" &&
        (l === currentLanguage() ||
          storage.getLastSyncedAt(exerciseSyncKey(l)) !== null),
    ));

  // Lists hold the same exercises many times over.
  const rows = new Map<string, Row>();
  const builtIn = (id: string): Row => {
    let row = rows.get(id);
    if (row === undefined) {
      const found = storage.getCachedExercise(id);
      row =
        found && !found.isCustom
          ? { name: found.name.trim(), nameEn: found.nameEn?.trim() }
          : null;
      rows.set(id, row);
    }
    return row;
  };

  const show = <T>(value: T): T =>
    rename(value, (id) => shownName(builtIn(id)));
  /** Each exercise also carries its English name, for what is sent to others. */
  const showSession = (session: WorkoutSession): WorkoutSession => {
    const shown = show(session);
    return {
      ...shown,
      exercises: shown.exercises.map((e) => {
        const row = builtIn(e.exerciseId);
        const english = row && (row.nameEn || row.name);
        return english && english !== e.exerciseName
          ? { ...e, exerciseNameEn: english }
          : e;
      }),
    };
  };
  const saveSession = (session: WorkoutSession): WorkoutSession => ({
    ...session,
    exercises: session.exercises.map(({ exerciseNameEn: _, ...e }) => {
      const row = builtIn(e.exerciseId);
      return {
        ...e,
        exerciseName: (row && (row.nameEn || row.name)) || e.exerciseName,
      };
    }),
  });

  const overrides = new Map<string, Method>();
  const call = (name: keyof StoragePort, args: unknown[]) =>
    (storage[name] as Method).apply(storage, args);
  for (const name of NAMED_READS)
    overrides.set(name, (...args) => {
      const value = call(name, args);
      return inUse() ? show(value) : value;
    });
  for (const name of SESSION_READS)
    overrides.set(name, (...args) => {
      const value = call(name, args) as
        | WorkoutSession
        | WorkoutSession[]
        | null;
      if (!value || !inUse()) return value;
      return Array.isArray(value) ? value.map(showSession) : showSession(value);
    });
  for (const name of SESSION_WRITES)
    overrides.set(name, (userId, session) =>
      call(name, [
        userId,
        inUse() ? saveSession(session as WorkoutSession) : session,
      ]),
    );
  for (const name of LIBRARY_WRITES)
    overrides.set(name, (...args) => {
      rows.clear();
      return call(name, args);
    });

  return new Proxy(storage, {
    get(target, property) {
      const override =
        typeof property === "string" ? overrides.get(property) : undefined;
      if (override) return override;
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}
