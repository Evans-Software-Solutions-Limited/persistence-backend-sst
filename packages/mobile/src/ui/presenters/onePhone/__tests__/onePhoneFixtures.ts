import type { SessionExercise, WorkoutSession } from "@/domain/models/session";
import type {
  OnePhoneApi,
  SentWorkout,
  WaitingWorkout,
} from "@/domain/ports/onePhone.port";

export const ME = "11111111-1111-4111-8111-111111111111";
export const SENDER = "22222222-2222-4222-8222-222222222222";
export const WORKOUT = "33333333-3333-4333-8333-333333333333";
export const HISTORY = "44444444-4444-4444-8444-444444444444";
const id = (n: number) => `${String(n).repeat(8)}-5555-4555-8555-555555555555`;
export const SQUAT = id(5);
export const HINGE = id(6);
export const PLAN_SQUAT = id(7);
export const PLAN_HINGE = id(8);
export const SETS = ["a", "b", "c"].map(
  (c) => `${c.repeat(8)}-5555-4555-8555-555555555555`,
);
/** Local clock times, so labels read the same in any time zone. */
export const at = (day: number, hour: number, minute = 0, second = 0) =>
  new Date(2026, 11, day, hour, minute, second).toISOString();
export const NOW = new Date(2026, 11, 18, 15, 0).getTime();

export const bradley = {
  userId: SENDER,
  displayName: "Bradley Evans",
  avatarUrl: null,
};
export const waitingRow = (
  over: Partial<WaitingWorkout> = {},
): WaitingWorkout => ({
  id: WORKOUT,
  sender: bradley,
  workoutName: "Lower Body B",
  startedAt: at(17, 18, 5),
  completedAt: at(17, 18, 57, 8),
  receivedAt: at(17, 19, 2),
  expiresAt: at(19, 19, 2),
  ...over,
});
export type WaitingDetail = SentWorkout & {
  workout: NonNullable<SentWorkout["workout"]>;
};
export const waitingDetail = (over: Partial<SentWorkout> = {}): WaitingDetail =>
  ({
    ...waitingRow(),
    status: "waiting",
    historyId: null,
    canSave: true,
    overlap: null,
    workout: {
      plan: {
        name: "Lower Body B",
        exercises: [
          {
            planExerciseId: PLAN_SQUAT,
            exerciseId: SQUAT,
            order: 0,
            targetSets: 2,
          },
          {
            planExerciseId: PLAN_HINGE,
            exerciseId: HINGE,
            order: 1,
            targetSets: 1,
          },
        ],
      },
      execution: {
        exercises: [
          {
            planExerciseId: PLAN_HINGE,
            skipped: false,
            sets: [{ setId: SETS[2], reps: 10, weightKg: 50, completed: true }],
          },
          {
            planExerciseId: PLAN_SQUAT,
            skipped: false,
            sets: [
              { setId: SETS[0], reps: 8, weightKg: 70, completed: true },
              { setId: SETS[1], reps: 6, weightKg: 72.5, completed: true },
            ],
          },
        ],
      },
      exercises: {
        [SQUAT]: {
          name: "Back Squat",
          category: "strength",
          primaryMuscles: ["quads"],
          thumbnailUrl: null,
        },
        [HINGE]: {
          name: "Romanian Deadlift",
          category: null,
          primaryMuscles: [],
          thumbnailUrl: null,
        },
      },
      ratings: { difficultyRanking: 6, overallRpe: 6 },
    },
    ...over,
  }) as WaitingDetail;
export const settledDetail = (
  status: "saved" | "not_saved" | "expired",
): SentWorkout =>
  ({
    ...waitingDetail(),
    status,
    workout: null,
    historyId: status === "saved" ? HISTORY : null,
  }) as SentWorkout;

export const ok = <T>(value: T) => ({ ok: true as const, value });
export const refuse = (togetherCode?: string, code = "server") => ({
  ok: false as const,
  error: { kind: "api", code, message: "no", togetherCode } as never,
});
const mock = <K extends keyof OnePhoneApi>(answer: OnePhoneApi[K]) =>
  jest.fn(answer as never) as unknown as jest.MockedFunction<OnePhoneApi[K]>;
export function fakeApi(): jest.Mocked<OnePhoneApi> {
  return {
    send: mock<"send">(async () =>
      ok({
        id: WORKOUT,
        status: "waiting" as const,
        expiresAt: at(19, 19, 2),
        resolvedAt: null,
      }),
    ),
    sentStatus: mock<"sentStatus">(async () => ok([])),
    previousValues: mock<"previousValues">(async (ownerId) =>
      ok({ ownerId, values: [] }),
    ),
    waiting: mock<"waiting">(async () => ok([waitingRow()])),
    read: mock<"read">(async () => ok<SentWorkout>(waitingDetail())),
    accept: mock<"accept">(async () =>
      ok({
        id: WORKOUT,
        status: "saved" as const,
        historyId: HISTORY,
        offerPreviousNumbers: false,
      }),
    ),
    decline: mock<"decline">(async () =>
      ok({ id: WORKOUT, status: "not_saved" as const }),
    ),
    settings: mock<"settings">(async () =>
      ok({
        partnersCanLogForMe: true,
        muted: [{ person: bradley, mutedSince: at(9, 12) }],
      }),
    ),
    setPartnersCanLog: mock<"setPartnersCanLog">(
      async (_key, partnersCanLogForMe) => ok({ partnersCanLogForMe }),
    ),
    setMuted: mock<"setMuted">(async (userId, _key, muted) =>
      ok({ userId, muted }),
    ),
    previousNumbers: mock<"previousNumbers">(async () =>
      ok([
        {
          person: bradley,
          allowed: false,
          allowedSince: null,
          sharesWithMe: true,
        },
      ]),
    ),
    setPreviousNumbers: mock<"setPreviousNumbers">(
      async (userId, _key, allowed) =>
        ok({ userId, allowed, allowedSince: allowed ? at(17, 12) : null }),
    ),
  };
}

/** PER-254, the athlete's side. */
export const contact = (
  n: number,
  displayName: string,
  sharesPrevious = false,
) => ({
  userId: `${String(n).repeat(8)}-6666-4666-8666-666666666666`,
  displayName,
  avatarUrl: null,
  sharesPrevious,
});
export const jo = contact(1, "Jo Hart", true);
export const sam = contact(2, "Sam Patel");
export const kemi = contact(3, "Kemi Obi", true);
export const alex = contact(4, "Alex Morgan");
let minted = 0;
export const mintUuid = () =>
  `00000000-0000-4000-8000-${String(++minted).padStart(12, "0")}`;
const ownExercise = (
  id: string,
  exerciseId: string,
  exerciseName: string,
  sortOrder: number,
  sets: [number | null, number | null][],
): SessionExercise => ({
  id,
  sessionId: "local-1",
  exerciseId,
  exerciseName,
  sortOrder,
  supersetGroup: null,
  isSubstituted: false,
  originalExerciseId: null,
  notes: null,
  sets: sets.map(([weightKg, reps], i) => ({
    id: `${id}-${i}`,
    sessionExerciseId: id,
    setNumber: i + 1,
    weightKg,
    reps,
    rpe: null,
    durationSeconds: null,
    distanceMeters: null,
    isCompleted: weightKg !== null,
    completedAt: weightKg === null ? null : at(17, 18, 20),
  })),
});
/** The athlete's own open workout: two lifts, two and one sets. */
export const ownSession = (
  over: Partial<WorkoutSession> = {},
): WorkoutSession => ({
  id: "local-1",
  userId: ME,
  workoutId: "w1",
  name: "Lower Body B",
  status: "in_progress",
  startedAt: at(17, 18, 5),
  completedAt: null,
  notes: null,
  exercises: [
    ownExercise("e1", SQUAT, "Back Squat", 0, [
      [100, 6],
      [100, 5],
    ]),
    ownExercise("e2", HINGE, "Romanian Deadlift", 1, [[80, 10]]),
  ],
  ...over,
});
