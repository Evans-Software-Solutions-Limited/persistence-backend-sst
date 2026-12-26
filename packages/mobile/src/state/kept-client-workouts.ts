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

/**
 * Every id a workout goes by: the client's copy and the Library's. The server
 * holds one workout per client for these, whichever programme it's in, and
 * the client's copy gets a new id when they're given their own version.
 */
export const workoutIds = (read: ClientWorkout): string[] => [
  read.workout.id,
  ...(read.library ? [read.library.workoutId] : []),
];

const isFor = (
  k: KeptClientWorkout,
  clientId: string,
  ids: readonly string[],
) => k.clientId === clientId && workoutIds(k.read).some((x) => ids.includes(x));

// One at a time: each write reads the list first, so two must not overlap.
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(run: () => Promise<T>): Promise<T> {
  const next = queue.then(run);
  // One that fails doesn't stop the ones after it.
  queue = next.catch(() => {});
  return next;
}

export const keptClientWorkouts = {
  /**
   * By any id the workout goes by, or else by the one the screen was opened
   * with. That one only finds a change: it never decides what's replaced or
   * dropped.
   */
  read: (userId: string, clientId: string, ids: readonly string[]) =>
    inTurn(async () => {
      const all = ((await slot.read(userId)) ?? []).filter(
        (k) => k.clientId === clientId,
      );
      return (
        all.find((k) => k.read.workout.id === ids[0]) ??
        all.find((k) => isFor(k, clientId, ids)) ??
        all.find((k) => k.openedId !== undefined && ids.includes(k.openedId)) ??
        null
      );
    }),
  keep: (userId: string, value: KeptClientWorkout) =>
    inTurn(async () => {
      const others = ((await slot.read(userId)) ?? []).filter(
        (k) => !isFor(k, value.clientId, workoutIds(value.read)),
      );
      await slot.write(userId, [...others, value].slice(-MAX_KEPT));
    }),
  drop: (userId: string, clientId: string, ids: readonly string[]) =>
    inTurn(async () => {
      const all = (await slot.read(userId)) ?? [];
      const others = all.filter((k) => !isFor(k, clientId, ids));
      if (others.length !== all.length) await slot.write(userId, others);
    }),
  clear: () => inTurn(() => slot.clear()),
};
