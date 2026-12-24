import type { WorkoutSession } from "@/domain/models/session";
import type {
  PartnerPreviousRow,
  SendWorkoutBody,
  SentWorkoutStatus,
} from "@/domain/ports/onePhone.port";
import type { TogetherSharedSnapshot } from "@/domain/ports/togetherShared.port";

/**
 * One-phone partner logging, the athlete's side (PER-254). A live session sits
 * beside the athlete's own workout and holds what they log for up to three
 * partners. It never touches the athlete's own sets.
 */
export const MAX_ONE_PHONE_PARTNERS = 3;
const MAX_ROWS = 100;
const MAX_NAME = 120;

/** A training partner as this phone last saw them. */
export interface OnePhonePerson {
  userId: string;
  displayName: string | null;
  avatarUrl: string | null;
}
export interface OnePhoneContact extends OnePhonePerson {
  /** Do they let me see their previous numbers? */
  sharesPrevious: boolean;
}
export interface OnePhoneRow {
  setId: string;
  reps: number | null;
  weightKg: number | null;
}
export interface OnePhonePartner extends OnePhoneContact {
  /** Set rows per planned exercise. */
  rows: Record<string, OnePhoneRow[]>;
  previous: PartnerPreviousRow[];
  /** Exercises whose previous numbers have been read. */
  previousFor: string[];
  rating: number | null;
  /** Unticked mid-workout: hidden and never sent, but nothing logged is lost. */
  removed?: boolean;
}
export interface OnePhoneExercise {
  planExerciseId: string;
  sessionExerciseId: string;
  exerciseId: string;
  name: string;
  targetSets: number;
}
export interface OnePhoneLive {
  clientWorkoutId: string;
  localSessionId: string;
  name: string;
  startedAt: string;
  partners: OnePhonePartner[];
  exercises: OnePhoneExercise[];
  own: { rating: number; notes: string } | null;
  /** Set just before the athlete's own workout is saved, so a crash between the two is recoverable. */
  finishingAt?: string;
}
/** `unsent` is in the outbox; the rest is the server's answer. */
export type OnePhoneSendStatus = "unsent" | SentWorkoutStatus;
export interface OnePhoneSentPartner extends OnePhonePerson {
  status: OnePhoneSendStatus;
  key: string;
  /** What to send; gone once it has been. */
  body: SendWorkoutBody | null;
  /** The server answered and isn't taking it yet: access ended, or too many waiting. */
  held?: boolean;
  /** When to ask the server again after it refused (ms). */
  retryAt?: number;
  /** They had it and turned it down, rather than it never reaching them. */
  declined?: boolean;
  serverId: string | null;
  expiresAt: string | null;
  resolvedAt: string | null;
}
export interface OnePhoneSentWorkout {
  clientWorkoutId: string;
  localSessionId: string;
  startedAt: string;
  partners: OnePhoneSentPartner[];
}

type Uuid = () => string;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Partners are logged in weight and reps, so only lifts can be logged for them. */
const loggable = (e: {
  exerciseId: string;
  category?: string | null;
  supersetGroup: number | null;
}) =>
  UUID.test(e.exerciseId) &&
  (e.category == null || e.category === "strength") &&
  e.supersetGroup === null;

/** The same workouts Train together takes: lifts only, no supersets. */
export function canLogForPartners(
  exercises: readonly {
    exerciseId: string;
    category?: string | null;
    supersetGroup: number | null;
  }[],
): boolean {
  return (
    exercises.length > 0 &&
    exercises.length <= MAX_ROWS &&
    exercises.every(loggable)
  );
}

const emptyRow = (uuid: Uuid): OnePhoneRow => ({
  setId: uuid(),
  reps: null,
  weightKg: null,
});
export const isLogged = (
  row: OnePhoneRow,
): row is { setId: string; reps: number; weightKg: number } =>
  row.reps !== null && row.weightKg !== null;
export const hasLoggedSets = (partner: OnePhonePartner) =>
  Object.values(partner.rows).some((rows) => rows.some(isLogged));
/** Partners in this workout now, in the order they were picked. */
export const activePartners = (live: OnePhoneLive) =>
  live.partners.filter((p) => !p.removed);

const withRows = (
  partner: OnePhonePartner,
  exercises: readonly OnePhoneExercise[],
  uuid: Uuid,
): OnePhonePartner => {
  const missing = exercises.filter((e) => !partner.rows[e.planExerciseId]);
  if (!missing.length) return partner;
  return {
    ...partner,
    rows: {
      ...partner.rows,
      ...Object.fromEntries(
        missing.map((e) => [
          e.planExerciseId,
          Array.from({ length: e.targetSets }, () => emptyRow(uuid)),
        ]),
      ),
    },
  };
};

/**
 * Follows the athlete's own exercise list: one added or swapped in appears for
 * every partner, and one taken out goes unless a partner already logged on it.
 * Returns the same object when nothing changed.
 */
export function followWorkout(
  live: OnePhoneLive,
  session: WorkoutSession,
  uuid: Uuid,
): OnePhoneLive {
  const current = session.exercises
    .filter((e) => !e.isSubstituted && loggable(e))
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map(
      (e) =>
        live.exercises.find(
          (x) => x.sessionExerciseId === e.id && x.exerciseId === e.exerciseId,
        ) ?? {
          planExerciseId: uuid(),
          sessionExerciseId: e.id,
          exerciseId: e.exerciseId,
          name: e.exerciseNameEn ?? e.exerciseName,
          targetSets: Math.min(MAX_ROWS, Math.max(1, e.sets.length)),
        },
    );
  const kept = live.exercises.filter(
    (x) =>
      !current.includes(x) &&
      live.partners.some((p) => p.rows[x.planExerciseId]?.some(isLogged)),
  );
  const exercises = [...current, ...kept].slice(0, MAX_ROWS);
  const partners = live.partners.map((p) => withRows(p, exercises, uuid));
  const same =
    exercises.length === live.exercises.length &&
    exercises.every((e, i) => e === live.exercises[i]) &&
    partners.every((p, i) => p === live.partners[i]);
  return same ? live : { ...live, exercises, partners };
}

export function startOnePhone(
  session: WorkoutSession,
  partners: readonly OnePhoneContact[],
  uuid: Uuid,
): OnePhoneLive {
  return followWorkout(
    choosePartners(
      {
        clientWorkoutId: uuid(),
        localSessionId: session.id,
        name: session.name,
        startedAt: session.startedAt,
        partners: [],
        exercises: [],
        own: null,
      },
      partners,
      uuid,
    ),
    session,
    uuid,
  );
}

/** Who is in the workout from now on. Someone ticked again gets their sets back. */
export function choosePartners(
  live: OnePhoneLive,
  chosen: readonly OnePhoneContact[],
  uuid: Uuid,
): OnePhoneLive {
  const next = chosen.slice(0, MAX_ONE_PHONE_PARTNERS).map((c) => {
    const known = live.partners.find((p) => p.userId === c.userId);
    const partner: OnePhonePartner = known
      ? { ...known, ...c, removed: false }
      : { ...c, rows: {}, previous: [], previousFor: [], rating: null };
    return withRows(partner, live.exercises, uuid);
  });
  const left = live.partners
    .filter((p) => !next.some((n) => n.userId === p.userId))
    .map((p) => ({ ...p, removed: true }));
  return { ...live, partners: [...next, ...left] };
}

const changePartner = (
  live: OnePhoneLive,
  userId: string,
  change: (partner: OnePhonePartner) => OnePhonePartner,
): OnePhoneLive => ({
  ...live,
  partners: live.partners.map((p) => (p.userId === userId ? change(p) : p)),
});

const within = (n: number | null, max: number) =>
  n === null ? null : Math.min(max, Math.max(0, n));
export const editRow = (
  live: OnePhoneLive,
  userId: string,
  setId: string,
  typed: Pick<OnePhoneRow, "reps" | "weightKg">,
) => {
  // A number the server would refuse could never be sent.
  const values = {
    reps: within(typed.reps, 10_000),
    weightKg: within(typed.weightKg, 9_999.99),
  };
  return changePartner(live, userId, (p) => ({
    ...p,
    rows: Object.fromEntries(
      Object.entries(p.rows).map(([id, rows]) => [
        id,
        rows.map((r) => (r.setId === setId ? { ...r, ...values } : r)),
      ]),
    ),
  }));
};
export const addRow = (
  live: OnePhoneLive,
  userId: string,
  planExerciseId: string,
  uuid: Uuid,
) =>
  changePartner(live, userId, (p) => {
    const rows = p.rows[planExerciseId] ?? [];
    return rows.length >= MAX_ROWS
      ? p
      : {
          ...p,
          rows: { ...p.rows, [planExerciseId]: [...rows, emptyRow(uuid)] },
        };
  });
export const ratePartner = (
  live: OnePhoneLive,
  userId: string,
  rating: number | null,
) => changePartner(live, userId, (p) => ({ ...p, rating }));
/** A read's answer; numbers someone has stopped sharing go. */
export const setPrevious = (
  live: OnePhoneLive,
  userId: string,
  read: { exerciseIds: readonly string[]; values: PartnerPreviousRow[] } | null,
) =>
  changePartner(live, userId, (p) =>
    read
      ? {
          ...p,
          sharesPrevious: true,
          previous: [
            ...p.previous.filter(
              (row) => !read.exerciseIds.includes(row.exerciseId),
            ),
            ...read.values,
          ],
          previousFor: [...new Set([...p.previousFor, ...read.exerciseIds])],
        }
      : { ...p, sharesPrevious: false, previous: [], previousFor: [] },
  );
/** Exercises whose previous numbers this partner allows but we haven't read. */
export const previousToRead = (live: OnePhoneLive, partner: OnePhonePartner) =>
  partner.sharesPrevious && !partner.removed
    ? [...new Set(live.exercises.map((e) => e.exerciseId))].filter(
        (id) => !partner.previousFor.includes(id),
      )
    : [];

/**
 * The live session as the shipped partner view reads it: every athlete's data
 * comes from this phone, and the athlete may fill in all of it.
 */
export function onePhoneSnapshot(
  live: OnePhoneLive,
  accountId: string,
): TogetherSharedSnapshot {
  const partners = activePartners(live);
  const plan = {
    name: live.name,
    exercises: live.exercises.map((e, order) => ({
      planExerciseId: e.planExerciseId,
      exerciseId: e.exerciseId,
      order,
      targetSets: e.targetSets,
    })),
  };
  return {
    progress: [],
    plan,
    profiles: Object.fromEntries(
      partners.map((p) => [p.userId, p.displayName ?? ""]),
    ),
    deliveries: [],
    planHash: null,
    athletePlans: Object.fromEntries(partners.map((p) => [p.userId, plan])),
    athletes: partners.map((p) => ({
      userId: p.userId,
      revision: 0,
      restEndsAt: null,
      exercises: Object.fromEntries(
        live.exercises.map((e) => [
          e.planExerciseId,
          {
            exerciseId: e.exerciseId,
            skipped: false,
            sets: (p.rows[e.planExerciseId] ?? []).map((r) =>
              isLogged(r)
                ? { ...r, completed: true }
                : { setId: r.setId, reps: 0, weightKg: 0, completed: false },
            ),
          },
        ]),
      ),
    })),
    previous: Object.fromEntries(
      partners.map((p) => [
        p.userId,
        p.previous.map((r) => ({ ...r, recordedAt: Date.parse(r.recordedAt) })),
      ]),
    ),
    grants: partners.map((p) => ({
      ownerId: p.userId,
      recipientId: accountId,
      version: 1,
      consent: { numbers: true, prev: p.sharesPrevious, logging: true },
    })),
    closures: [],
    delegated: [],
  };
}
/** Rows with only reps or only a weight, which the partner view shows as drafts. */
export function halfFilled(partner: OnePhonePartner) {
  return Object.fromEntries(
    Object.values(partner.rows)
      .flat()
      .filter((r) => !isLogged(r) && (r.reps !== null || r.weightKg !== null))
      .map((r) => [r.setId, { reps: r.reps, weightKg: r.weightKg, base: "" }]),
  );
}

/** The finished workout's outbox: one entry for each partner with a logged set. */
export function toSentWorkout(
  live: OnePhoneLive,
  times: { startedAt: string; completedAt: string },
  uuid: Uuid,
): OnePhoneSentWorkout | null {
  const partners = activePartners(live).filter(hasLoggedSets);
  if (!partners.length) return null;
  const plan = {
    name: live.name.trim().slice(0, MAX_NAME) || "Workout",
    exercises: live.exercises.map((e, order) => ({
      planExerciseId: e.planExerciseId,
      exerciseId: e.exerciseId,
      order,
      targetSets: e.targetSets,
    })),
  };
  return {
    clientWorkoutId: live.clientWorkoutId,
    localSessionId: live.localSessionId,
    startedAt: times.startedAt,
    partners: partners.map((p) => ({
      userId: p.userId,
      displayName: p.displayName,
      avatarUrl: p.avatarUrl,
      status: "unsent" as const,
      key: uuid(),
      serverId: null,
      expiresAt: null,
      resolvedAt: null,
      body: {
        recipientId: p.userId,
        clientWorkoutId: live.clientWorkoutId,
        startedAt: times.startedAt,
        completedAt: times.completedAt,
        plan,
        execution: {
          exercises: live.exercises.map((e) => ({
            planExerciseId: e.planExerciseId,
            skipped: false,
            sets: (p.rows[e.planExerciseId] ?? [])
              .filter(isLogged)
              .map(({ setId, reps, weightKg }) => ({
                setId,
                reps,
                weightKg,
                completed: true,
              })),
          })),
        },
        ratings: { difficultyRanking: p.rating, overallRpe: p.rating },
      },
    })),
  };
}

/** What to show for one partner now: a wait whose time has run out has expired. */
export function shownStatus(
  partner: Pick<OnePhoneSentPartner, "status" | "expiresAt">,
  now: number,
): OnePhoneSendStatus {
  return partner.status === "waiting" &&
    partner.expiresAt !== null &&
    Date.parse(partner.expiresAt) <= now
    ? "expired"
    : partner.status;
}
