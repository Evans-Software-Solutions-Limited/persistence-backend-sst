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
 * The ids one workout goes by: the client's copy and the Library's. The
 * client's copy gets a new id when they're given their own version, so a
 * change made before that is found by the Library's.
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
  queue = next;
  return next;
}

export const keptClientWorkouts = {
  /** By any id the workout goes by. */
  read: (userId: string, clientId: string, ids: readonly string[]) =>
    inTurn(
      async () =>
        ((await slot.read(userId)) ?? []).find((k) =>
          isFor(k, clientId, ids),
        ) ?? null,
    ),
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
