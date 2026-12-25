import type { ClientWorkout } from "@/domain/models/clientWorkout";
import type { DraftExercise } from "@/domain/services/clientWorkoutDraft.service";
import { accountSlot } from "./account-slot";

/**
 * PER-262 (canvas C14l): changes a coach made with no signal, kept on the phone
 * until they save or drop them. Nothing here is ever sent by itself: the
 * workout may have moved on, so the coach saves it when they're back.
 */
export type KeptClientWorkout = {
  clientId: string;
  /**
   * The id the screen was opened with. After going back to the Library copy
   * it's the removed version's, which a list read before then still has.
   */
  openedId?: string;
  /** The workout as it was read, with the revision the change was made on. */
  read: ClientWorkout;
  week: number | null;
  exercises: DraftExercise[];
};

/** The most changes kept at once; the oldest goes first. */
const MAX_KEPT = 20;

const slot = accountSlot<KeptClientWorkout[]>(
  "persistence.coach.client-workouts.v1",
  (value) =>
    Array.isArray(value)
      ? (value as Partial<KeptClientWorkout>[]).filter(
          (k): k is KeptClientWorkout =>
            typeof k?.clientId === "string" &&
            typeof k.read?.revision === "string" &&
            typeof k.read.workout?.id === "string" &&
            Array.isArray(k.exercises),
        )
      : null,
);

/** Which of a client's workouts is meant. */
export type WorkoutRef = {
  ids: readonly string[];
  /** Null for a single workout; left out when it isn't known. */
  programmeAssignmentId?: string | null;
};

/**
 * The client's copy and the Library's. The client's copy gets a new id when
 * they're given their own version, so a change made before that is found by
 * the Library's, within the same programme: the same Library workout in
 * another programme can have a version of its own.
 */
export const workoutRef = (read: ClientWorkout): Required<WorkoutRef> => ({
  ids: [read.workout.id, ...(read.library ? [read.library.workoutId] : [])],
  programmeAssignmentId: read.programme?.programmeAssignmentId ?? null,
});

function isFor(k: KeptClientWorkout, clientId: string, ref: WorkoutRef) {
  if (k.clientId !== clientId) return false;
  if (k.read.workout.id === ref.ids[0]) return true;
  const own = workoutRef(k.read);
  return (
    own.ids.some((id) => ref.ids.includes(id)) &&
    (ref.programmeAssignmentId === undefined ||
      ref.programmeAssignmentId === own.programmeAssignmentId)
  );
}

// One at a time: each write reads the list first, so two must not overlap.
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(run: () => Promise<T>): Promise<T> {
  const next = queue.then(run);
  queue = next;
  return next;
}

export const keptClientWorkouts = {
  /**
   * By any id the workout goes by. When the workout couldn't be read, so its
   * other ids aren't known, also by the id the screen was opened with. That
   * one only finds a change: it never decides what's replaced or dropped.
   */
  read: (userId: string, clientId: string, ref: WorkoutRef) =>
    inTurn(async () => {
      const all = (await slot.read(userId)) ?? [];
      const opened = (k: KeptClientWorkout) =>
        ref.programmeAssignmentId === undefined &&
        k.clientId === clientId &&
        k.openedId !== undefined &&
        ref.ids.includes(k.openedId);
      return (
        all.find(
          (k) => k.clientId === clientId && k.read.workout.id === ref.ids[0],
        ) ??
        all.find((k) => isFor(k, clientId, ref)) ??
        all.find(opened) ??
        null
      );
    }),
  keep: (userId: string, value: KeptClientWorkout) =>
    inTurn(async () => {
      const others = ((await slot.read(userId)) ?? []).filter(
        (k) => !isFor(k, value.clientId, workoutRef(value.read)),
      );
      await slot.write(userId, [...others, value].slice(-MAX_KEPT));
    }),
  drop: (userId: string, clientId: string, ref: WorkoutRef) =>
    inTurn(async () => {
      const all = (await slot.read(userId)) ?? [];
      const others = all.filter((k) => !isFor(k, clientId, ref));
      if (others.length !== all.length) await slot.write(userId, others);
    }),
  clear: () => inTurn(() => slot.clear()),
};
