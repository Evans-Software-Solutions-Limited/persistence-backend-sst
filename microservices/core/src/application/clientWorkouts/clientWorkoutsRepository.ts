import { and, asc, eq, gte, inArray, ne, sql } from "drizzle-orm";
import {
  clientWorkouts,
  profiles,
  programWorkouts,
  trainerActionsAudit,
  workoutAssignments,
  workoutPrograms,
  workouts,
  workoutSessions,
} from "@persistence/db";
import { getDb } from "@persistence/db/client";
import { SUPPORTED_LANGUAGES, type Language } from "@persistence/i18n";
import { ExerciseRepository } from "../repositories/exerciseRepository";
import type { DbOrTx } from "../repositories/personalRecordsRepository";
import {
  WorkoutRepository,
  type CreateWorkoutExerciseInput,
  type WorkoutWithExercises,
} from "../repositories/workoutRepository";
import { builtInText } from "../workouts/shared/builtInWorkouts";
import { resolveWorkoutRepRange } from "../workouts/shared/repRange";
import type { WorkoutExerciseInputBody } from "../workouts/shared/schemas";
import {
  deriveFromSetTargets,
  hasSetTargets,
  indexStoredSetTargets,
  preservedSetTargets,
} from "../workouts/shared/setTargets";
import {
  clientsUsing,
  compareOpen,
  libraryWorkoutIdOf,
  loadClientPlan,
  nextOf,
  type ClientPlan,
  type NamedClient,
  type OpenWorkout,
  type PlanWorkout,
  type WorkoutVersion,
} from "./clientPlan";
import {
  lockCoachClient,
  registerClientCopy,
  retireVersion,
} from "./clientVersions";
import {
  doneExerciseIds,
  exerciseNames,
  lastFinished,
  readFinishedWorkout,
} from "./finishedWorkout";
import { diffPlans, type WorkoutChange } from "./planDiff";

/**
 * A coach changing one client's workout (PER-262). Every method is for a coach
 * the route has already checked is this client's; each query still names both.
 */

export type Reach = "from_now_on" | "next_time" | "everyone";
export type UnavailableReason =
  | "no_open_workout"
  | "client_has_own_version"
  | "not_your_workout"
  | "library_copy_deleted";

export interface AlsoSwap {
  fromExerciseId: string;
  toExerciseId: string;
  workoutIds: string[];
}

interface Who {
  trainerId: string;
  clientId: string;
  language: Language;
}

export interface SaveInput extends Who {
  workoutId: string;
  revision: string;
  reach: Reach;
  exercises: WorkoutExerciseInputBody[];
  alsoSwap: AlsoSwap[];
}

export interface SavedChange {
  changeId: string;
  workoutId: string;
  name: string;
  version: WorkoutVersion;
  changes: WorkoutChange[];
  alsoChanged: { workoutId: string; name: string }[];
  clientsChanged: NamedClient[];
  clientsKept: NamedClient[];
}

/** Who to tell, with the audit row each client's change is under. */
export interface ClientToTell {
  clientId: string;
  changeId: string;
}

export type SaveRefusal =
  | {
      code:
        | "not_your_client"
        | "workout_not_on_plan"
        | "workout_changed"
        | "no_own_version"
        | "no_changes"
        | "invalid_also_swap";
    }
  | { code: "reach_unavailable"; reason: UnavailableReason }
  | { code: "exercise_not_found"; exerciseIds: string[] };

export type SaveResult =
  | { ok: true; saved: SavedChange; tell: ClientToTell[] }
  | { ok: false; refusal: SaveRefusal };

/** Thrown inside the transaction, so nothing of a refused save is kept. */
class Refused extends Error {
  readonly refusal: SaveRefusal;
  constructor(refusal: SaveRefusal) {
    super(refusal.code);
    this.refusal = refusal;
  }
}
const refuse = (refusal: SaveRefusal): never => {
  throw new Refused(refusal);
};

/** Changes whenever the client's next one, or what's in it, does. */
export const revisionOf = (w: Pick<WorkoutWithExercises, "id" | "updatedAt">) =>
  `${w.id}.${w.updatedAt?.getTime() ?? 0}`;

const TRAINING_NOW_MS = 6 * 60 * 60_000;
const todayIso = () => new Date().toISOString().slice(0, 10);

type Exercises = CreateWorkoutExerciseInput[];

/** A stored plan as input for another workout. */
const asInput = (w: WorkoutWithExercises): Exercises =>
  w.exercises.map((e, i) => ({
    exerciseId: e.exerciseId,
    sortOrder: i,
    supersetGroup: e.supersetGroup,
    targetSets: e.targetSets,
    targetRepsMin: e.targetRepsMin,
    targetRepsMax: e.targetRepsMax,
    targetDurationSeconds: e.targetDurationSeconds,
    restSeconds: e.restSeconds,
    notes: e.notes,
    setTargets: e.setTargets?.map(exactReps) ?? null,
  }));

/** Says "one value, not a range" the way `sentByRangeAwareClient` reads it. */
const exactReps = (s: { reps: number; repsMax?: number | null }) => ({
  reps: s.reps,
  repsMax: s.repsMax ?? s.reps,
});

/**
 * A built-in workout is shown in the coach's language, and the editor sends its
 * notes back that way. One they didn't touch keeps the text it is stored with:
 * a copy is never translated again, whoever reads it.
 */
function storedNotes(opened: WorkoutWithExercises) {
  const shown = opened.exercises.flatMap(({ exerciseId, notes }) =>
    notes === null
      ? []
      : SUPPORTED_LANGUAGES.map((language) => ({
          exerciseId,
          notes,
          text: builtInText(notes, opened.createdBy, language).trim(),
        })),
  );
  return (exerciseId: string, sent: string | null | undefined) => {
    const text = sent?.trim();
    if (!sent || !text) return null;
    const same = shown.filter((s) => s.text === text);
    // The same exercise first; one swapped in has the note of the one it replaced.
    const from = same.find((s) => s.exerciseId === exerciseId) ?? same[0];
    return from?.notes ?? sent;
  };
}

/**
 * What was sent, in the order it was sent, to store. `opened` is as stored too,
 * not in the coach's language. Reps per set left out keep the ones
 * the coach was looking at, when the exercise and its totals are unchanged.
 */
export function normaliseExercises(
  sent: readonly WorkoutExerciseInputBody[],
  opened: WorkoutWithExercises,
): Exercises {
  const stored = indexStoredSetTargets(
    opened.exercises.map((e) => ({ ...e, setTargets: e.setTargets ?? [] })),
  );
  const notesOf = storedNotes(opened);
  return sent.map((e, i) => {
    const setTargets =
      e.setTargets === undefined
        ? preservedSetTargets(stored, {
            exerciseId: e.exerciseId,
            sortOrder: e.sortOrder,
            targetSets: e.targetSets ?? null,
            ...resolveWorkoutRepRange(e),
          })
        : hasSetTargets(e.setTargets)
          ? e.setTargets
          : null;
    return {
      ...e,
      sortOrder: i,
      supersetGroup: e.supersetGroup ?? null,
      restSeconds: e.restSeconds === undefined ? 90 : e.restSeconds,
      notes: notesOf(e.exerciseId, e.notes),
      setTargets: setTargets?.map(exactReps) ?? null,
    };
  });
}

/** The same exercises as the comparison reads stored ones. */
const compared = (list: Exercises) =>
  list.map((e) => ({
    exerciseId: e.exerciseId,
    supersetGroup: e.supersetGroup ?? null,
    targetSets: e.targetSets ?? null,
    ...resolveWorkoutRepRange(e),
    ...(hasSetTargets(e.setTargets) ? deriveFromSetTargets(e.setTargets) : {}),
    targetDurationSeconds: e.targetDurationSeconds ?? null,
    restSeconds: e.restSeconds ?? null,
    notes: e.notes ?? null,
    setTargets: e.setTargets ?? null,
  }));

/** The name as the coach sees it, for the answer only. */
const nameFor = (
  { language }: Pick<Who, "language">,
  { name, createdBy }: WorkoutWithExercises,
) => builtInText(name, createdBy, language);

/** The one to do first. A started one is already being done. */
const firstOpen = (rows: readonly OpenWorkout[]) =>
  rows
    .filter((r) => r.status === "assigned")
    .sort(compareOpen(todayIso()))[0] ?? null;

function whyNotEveryone(
  trainerId: string,
  item: PlanWorkout,
  library: WorkoutWithExercises | undefined,
): UnavailableReason | null {
  if (!library) return "library_copy_deleted";
  if (library.createdBy !== trainerId) return "not_your_workout";
  return item.version === "library" ? null : "client_has_own_version";
}

export class ClientWorkoutsRepository {
  private readonly workoutPlans = new WorkoutRepository();

  // ─── Read ────────────────────────────────────────────────────────────

  /** The client's workouts from this coach: programmes in order, then singles. */
  async list(who: Who, showHistory: boolean) {
    const db = getDb();
    const plan = await this.plan(db, who);
    const rows = [
      ...plan.programmes.flatMap((programme) => {
        const place = (id: string) => {
          const at = programme.cycle.indexOf(id);
          return at < 0 ? programme.cycle.length : at;
        };
        const items = [...plan.workouts.values()].flatMap((item) => {
          const open = item.open.filter(
            (r) => r.programmeAssignmentId === programme.programmeAssignmentId,
          );
          return open.length > 0 ||
            (programme.ongoing &&
              programme.cycle.includes(item.libraryWorkoutId))
            ? [this.listed(plan, item, open)]
            : [];
        });
        items.sort(
          (a, b) => place(a.libraryWorkoutId) - place(b.libraryWorkoutId),
        );
        const first = firstOpen(items.flatMap((i) => i.open));
        return items.map((item, i) => ({
          ...item,
          isNext: item.next !== null && item.next === first,
          programme: {
            programmeId: programme.programmeId,
            programmeAssignmentId: programme.programmeAssignmentId,
            name: programme.name,
            position: i + 1,
          },
        }));
      }),
      ...[...plan.workouts.values()].flatMap((item) => {
        const open = item.open.filter((r) => r.programmeAssignmentId === null);
        return open.length > 0
          ? [
              {
                ...this.listed(plan, item, open),
                isNext: false,
                programme: null,
              },
            ]
          : [];
      }),
    ];
    const plans = await this.workoutPlans.readPlans(
      db,
      [...new Set(rows.flatMap((r) => [r.workoutId, r.libraryWorkoutId]))],
      who.language,
    );
    const lastDone = new Map<
      string,
      { sessionId: string; completedAt: string }
    >();
    if (showHistory) {
      const copies = await this.copiesOf(
        db,
        who,
        rows.map((r) => r.libraryWorkoutId),
      );
      const done = await lastFinished(db, who.clientId, [...copies.keys()]);
      for (const d of done) {
        const library = copies.get(d.workoutId)!;
        if (!lastDone.has(library))
          lastDone.set(library, {
            sessionId: d.sessionId,
            completedAt: d.completedAt.toISOString(),
          });
      }
    }
    return rows.flatMap((r) => {
      const workout = plans.get(r.workoutId);
      if (!workout) return [];
      return [
        {
          workoutId: r.workoutId,
          libraryWorkoutId: this.hasLibraryCopy(plan, r)
            ? r.libraryWorkoutId
            : null,
          name: workout.name,
          exerciseCount: workout.exercises.length,
          version: r.version,
          programme: r.programme,
          nextAssignmentId: r.next?.assignmentId ?? null,
          isNext: r.isNext,
          openCount: r.open.length,
          lastDone: lastDone.get(r.libraryWorkoutId) ?? null,
        },
      ];
    });
  }

  /** One workout, ready to change. Null when it isn't on this client's plan. */
  async open(who: Who, workoutId: string, showHistory: boolean) {
    const db = getDb();
    const plan = await this.plan(db, who);
    const item = await this.find(db, who, plan, workoutId);
    if (!item) return null;
    const others = [...plan.workouts.values()].filter((o) => o !== item);
    const plans = await this.workoutPlans.readPlans(
      db,
      [
        ...new Set([
          item.workoutId,
          item.libraryWorkoutId,
          ...others.map((o) => o.workoutId),
        ]),
      ],
      who.language,
    );
    const workout = plans.get(item.workoutId);
    if (!workout) return null;
    const library = this.hasLibraryCopy(plan, item)
      ? plans.get(item.libraryWorkoutId)
      : undefined;
    // A copy keeps the stored text, so it is compared with that, not with a
    // built-in workout in the coach's language.
    const stored =
      library && item.version !== "library"
        ? (await this.workoutPlans.readPlans(db, [library.id], "en")).get(
            library.id,
          )
        : undefined;
    const [people, programmes, trainingNow, last, done] = await Promise.all([
      clientsUsing(db, who.trainerId, item.libraryWorkoutId),
      this.programmesWith(db, who.trainerId, item.libraryWorkoutId),
      showHistory && this.isTrainingNow(db, who, item.libraryWorkoutId),
      showHistory ? this.lastTime(db, who, item.libraryWorkoutId) : null,
      showHistory ? doneExerciseIds(db, who.clientId) : [],
    ]);
    const why = whyNotEveryone(who.trainerId, item, library);
    const sameProgramme = [...plan.workouts.values()].flatMap((o) =>
      o.open.filter(
        (r) =>
          item.next !== null &&
          r.programmeAssignmentId === item.next.programmeAssignmentId,
      ),
    );
    const available = (reason: UnavailableReason | null) => ({
      available: reason === null,
      reason,
    });
    return {
      revision: revisionOf(workout),
      workout,
      version: item.version,
      assignmentId: item.next?.assignmentId ?? null,
      isNext:
        item.next !== null &&
        item.programme !== null &&
        firstOpen(sameProgramme) === item.next,
      trainingNow,
      programme: item.programme && {
        programmeId: item.programme.programmeId,
        programmeAssignmentId: item.programme.programmeAssignmentId,
        name: item.programme.name,
      },
      library: library
        ? {
            workoutId: library.id,
            name: library.name,
            programmes,
            clientCount: people.changes.length + people.keepsOwn.length,
          }
        : null,
      differences: stored
        ? await this.diff(db, stored.exercises, workout.exercises, who)
        : [],
      reach: {
        fromNowOn: available(null),
        nextTime: available(item.next ? null : "no_open_workout"),
        everyone: { ...available(why), ...people },
      },
      otherWorkouts: others.flatMap((o) => {
        const w = plans.get(o.workoutId);
        return w
          ? [
              {
                workoutId: w.id,
                name: w.name,
                exerciseIds: [...new Set(w.exercises.map((e) => e.exerciseId))],
              },
            ]
          : [];
      }),
      doneExerciseIds: done,
      lastTime: {
        status: !showHistory ? "not_shared" : last ? "done" : "never",
        session: last && { ...last, currentWorkoutId: workout.id },
      },
    };
  }

  /** What "Change this workout" on a finished one opens, or null. */
  async currentWorkoutId(
    who: Who,
    workoutId: string | null,
  ): Promise<string | null> {
    if (!workoutId) return null;
    const db = getDb();
    const plan = await this.plan(db, who);
    return (await this.find(db, who, plan, workoutId))?.workoutId ?? null;
  }

  // ─── Save ────────────────────────────────────────────────────────────

  async save(input: SaveInput): Promise<SaveResult> {
    // Read before the transaction, which may hold the only connection.
    const unreadable = await new ExerciseRepository().findUnreadableExerciseIds(
      input.trainerId,
      [
        ...input.exercises.map((e) => e.exerciseId),
        ...input.alsoSwap.map((s) => s.toExerciseId),
      ],
    );
    return this.inOneGo((tx) => this.saveIn(tx, input, unreadable));
  }

  /** Give the client the Library copy again, now and from now on. */
  async useLibraryCopy(
    input: Who & { workoutId: string; revision: string },
  ): Promise<SaveResult> {
    return this.inOneGo(async (tx) => {
      const { trainerId, clientId } = input;
      const { plan, item, plans, opened } = await this.lockAndCheck(tx, input);
      if (item.version === "library") refuse({ code: "no_own_version" });
      const library = this.hasLibraryCopy(plan, item)
        ? plans.get(item.libraryWorkoutId)
        : undefined;
      if (!library)
        return refuse({
          code: "reach_unavailable",
          reason: "library_copy_deleted",
        });
      await retireVersion(tx, trainerId, clientId, library.id);
      await this.pointAt(
        tx,
        item.open.map((r) => r.assignmentId),
        library.id,
        library.id,
      );
      const changes = await this.diff(
        tx,
        opened.exercises,
        library.exercises,
        input,
      );
      const changeId = await this.audit(tx, input, clientId, {
        reach: "library_copy",
        libraryWorkoutId: library.id,
        fromWorkoutId: opened.id,
        toWorkoutId: library.id,
        workoutName: library.name,
        changes,
      });
      return {
        saved: {
          changeId,
          workoutId: library.id,
          name: nameFor(input, library),
          version: "library" as const,
          changes,
          alsoChanged: [],
          clientsChanged: await this.named(tx, clientId),
          clientsKept: [],
        },
        tell: [{ clientId, changeId }],
      };
    });
  }

  private async inOneGo(
    work: (tx: DbOrTx) => Promise<{ saved: SavedChange; tell: ClientToTell[] }>,
  ): Promise<SaveResult> {
    try {
      return { ok: true, ...(await getDb().transaction(work)) };
    } catch (err) {
      if (err instanceof Refused) return { ok: false, refusal: err.refusal };
      throw err;
    }
  }

  private async saveIn(tx: DbOrTx, input: SaveInput, unreadable: string[]) {
    const { trainerId, clientId, reach } = input;
    const { plan, item, plans, opened, others } = await this.lockAndCheck(
      tx,
      input,
      input.alsoSwap.flatMap((s) => s.workoutIds),
    );
    const library = this.hasLibraryCopy(plan, item)
      ? plans.get(item.libraryWorkoutId)
      : undefined;

    // An exercise already in the workout stays allowed, whoever made it.
    const known = new Set(
      [opened, library].flatMap(
        (w) => w?.exercises.map((e) => e.exerciseId) ?? [],
      ),
    );
    const missing = unreadable.filter((id) => !known.has(id));
    if (missing.length > 0)
      refuse({ code: "exercise_not_found", exerciseIds: missing });

    if (reach === "everyone") {
      const reason = whyNotEveryone(trainerId, item, library);
      if (reason) refuse({ code: "reach_unavailable", reason });
      if (input.alsoSwap.length > 0) refuse({ code: "invalid_also_swap" });
    }

    const exercises = normaliseExercises(input.exercises, opened);
    let changes = await this.diff(
      tx,
      opened.exercises,
      compared(exercises),
      input,
    );
    if (changes.length === 0 && reach === "from_now_on") {
      // "From now on" for what was a change to the next one only.
      const before = plans.get(
        plan.versions.get(item.libraryWorkoutId) ?? item.libraryWorkoutId,
      );
      if (before)
        changes = await this.diff(
          tx,
          before.exercises,
          compared(exercises),
          input,
        );
    }
    if (changes.length === 0) refuse({ code: "no_changes" });

    const main = await this.apply(tx, input, plan, item, opened, exercises);
    const swaps = this.alsoSwaps(input.alsoSwap, item, others, plans);

    const { changes: using, keepsOwn } =
      reach === "everyone"
        ? await clientsUsing(tx, trainerId, item.libraryWorkoutId)
        : { changes: await this.named(tx, clientId), keepsOwn: [] };
    const told = [...new Set([clientId, ...using.map((c) => c.clientId)])];
    const tell: ClientToTell[] = [];
    for (const id of told)
      tell.push({
        clientId: id,
        changeId: await this.audit(tx, input, id, {
          reach,
          libraryWorkoutId: item.libraryWorkoutId,
          fromWorkoutId: opened.id,
          toWorkoutId: main,
          workoutName: opened.name,
          changes,
        }),
      });

    const alsoChanged: SavedChange["alsoChanged"] = [];
    for (const { other, before, has, swapped } of swaps) {
      const after = swapped(before);
      let workoutId: string;
      const { scope } = other.next ?? { scope: null };
      if (reach === "from_now_on" && scope !== null && scope !== "ongoing") {
        // The next one has a change of its own, which stays a one-time change:
        // swap in that copy, and in the version the later ones use.
        const nextOnly = { ...input, reach: "next_time" as const };
        workoutId = await this.apply(tx, nextOnly, plan, other, before, after);
        const usual = plans.get(
          plan.versions.get(other.libraryWorkoutId) ?? other.libraryWorkoutId,
        );
        if (usual && usual.id !== before.id && has(usual))
          await this.apply(tx, input, plan, other, usual, swapped(usual), true);
      } else
        workoutId = await this.apply(tx, input, plan, other, before, after);
      await this.audit(tx, input, clientId, {
        reach,
        libraryWorkoutId: other.libraryWorkoutId,
        fromWorkoutId: before.id,
        toWorkoutId: workoutId,
        workoutName: before.name,
        changes: await this.diff(tx, before.exercises, compared(after), input),
      });
      alsoChanged.push({ workoutId, name: nameFor(input, before) });
    }

    const version: WorkoutVersion =
      reach === "everyone"
        ? "library"
        : reach === "next_time"
          ? "once"
          : "ongoing";
    return {
      saved: {
        changeId: tell[0]!.changeId,
        workoutId: main,
        name: nameFor(input, opened),
        version,
        changes,
        alsoChanged,
        clientsChanged: using,
        clientsKept: keepsOwn,
      },
      tell,
    };
  }

  /**
   * Lock what this save reads, then read it again. The client's changes are
   * taken one at a time (`lockCoachClient`); the workouts themselves too,
   * because a Library one is shared with other clients.
   */
  private async lockAndCheck(
    tx: DbOrTx,
    who: Who & { workoutId: string; revision: string },
    otherIds: string[] = [],
  ) {
    if (!(await lockCoachClient(tx, who.trainerId, who.clientId)))
      refuse({ code: "not_your_client" });
    const plan = await this.plan(tx, who);
    const item =
      (await this.find(tx, who, plan, who.workoutId)) ??
      refuse({ code: "workout_not_on_plan" });
    const others = new Map<string, PlanWorkout>();
    for (const id of new Set(otherIds))
      others.set(
        id,
        (await this.find(tx, who, plan, id)) ??
          refuse({ code: "invalid_also_swap" }),
      );
    const ids = [
      ...new Set(
        [item, ...others.values()].flatMap((i) => [
          i.workoutId,
          i.libraryWorkoutId,
          plan.versions.get(i.libraryWorkoutId) ?? i.workoutId,
        ]),
      ),
    ];
    await tx
      .select({ id: workouts.id })
      .from(workouts)
      .where(inArray(workouts.id, ids))
      .orderBy(asc(workouts.id))
      .for("no key update");
    // As stored: what is copied from here must not be in the coach's language.
    const plans = await this.workoutPlans.readPlans(tx, ids, "en");
    const opened = plans.get(item.workoutId);
    if (!opened || revisionOf(opened) !== who.revision)
      return refuse({ code: "workout_changed" });
    return { plan, item, plans, opened, others };
  }

  /** Each other workout with its exercises swapped, or refused. */
  private alsoSwaps(
    alsoSwap: readonly AlsoSwap[],
    item: PlanWorkout,
    others: ReadonlyMap<string, PlanWorkout>,
    plans: ReadonlyMap<string, WorkoutWithExercises>,
  ) {
    const byWorkout = new Map<PlanWorkout, Map<string, string>>();
    for (const swap of alsoSwap)
      for (const id of swap.workoutIds) {
        const other = others.get(id)!;
        const has = plans
          .get(other.workoutId)
          ?.exercises.some((e) => e.exerciseId === swap.fromExerciseId);
        if (other === item || !has || swap.fromExerciseId === swap.toExerciseId)
          refuse({ code: "invalid_also_swap" });
        const swaps = byWorkout.get(other) ?? new Map<string, string>();
        byWorkout.set(other, swaps.set(swap.fromExerciseId, swap.toExerciseId));
      }
    return [...byWorkout].map(([other, swaps]) => ({
      other,
      before: plans.get(other.workoutId)!,
      has: (workout: WorkoutWithExercises) =>
        workout.exercises.some((e) => swaps.has(e.exerciseId)),
      swapped: (workout: WorkoutWithExercises) =>
        asInput(workout).map((e) => ({
          ...e,
          exerciseId: swaps.get(e.exerciseId) ?? e.exerciseId,
        })),
    }));
  }

  /** Write one workout's new exercises where `reach` says. Returns its id. */
  private async apply(
    tx: DbOrTx,
    {
      trainerId,
      clientId,
      reach,
    }: Pick<SaveInput, "trainerId" | "clientId" | "reach">,
    plan: ClientPlan,
    item: PlanWorkout,
    opened: WorkoutWithExercises,
    exercises: Exercises,
    /** Leave a change to the next one only as it is. */
    keepNext = false,
  ): Promise<string> {
    const { libraryWorkoutId, next } = item;
    const change = async (id: string) => {
      await this.keepStarted(tx, trainerId, id);
      if (!(await this.workoutPlans.replacePlan(tx, trainerId, id, exercises)))
        refuse({ code: "workout_changed" });
      await tx
        .update(clientWorkouts)
        .set({ updatedAt: new Date() })
        .where(eq(clientWorkouts.workoutId, id));
      return id;
    };
    const copy = async (scope: "ongoing" | "once") => {
      const id = await this.workoutPlans.createHiddenCopy(
        tx,
        trainerId,
        { name: opened.name, description: opened.description },
        exercises,
      );
      await registerClientCopy(tx, {
        workoutId: id,
        trainerId,
        clientId,
        libraryWorkoutId,
        scope,
      });
      return id;
    };

    if (reach === "everyone") return change(libraryWorkoutId);

    if (reach === "next_time") {
      if (!next)
        return refuse({
          code: "reach_unavailable",
          reason: "no_open_workout",
        });
      if (next.scope === "once" && (await this.onlyFor(tx, next)))
        return change(next.workoutId);
      const id = await copy("once");
      await this.pointAt(tx, [next.assignmentId], id, libraryWorkoutId);
      return id;
    }

    const own = plan.versions.get(libraryWorkoutId);
    const id = own ? await change(own) : await copy("ongoing");
    // One changed "next time only" keeps its change, unless it's this one.
    await this.pointAt(
      tx,
      item.open
        .filter((r) => (r === next ? !keepNext : r.scope !== "once"))
        .map((r) => r.assignmentId),
      id,
      libraryWorkoutId,
    );
    return id;
  }

  /** Point open workouts at another version. One started or done stays. */
  private async pointAt(
    tx: DbOrTx,
    assignmentIds: string[],
    workoutId: string,
    libraryWorkoutId: string,
  ): Promise<void> {
    if (assignmentIds.length === 0) return;
    const { swappedFromWorkoutId } = workoutAssignments;
    await tx
      .update(workoutAssignments)
      .set({
        workoutId,
        // What the programme gave them first; empty once it is that again.
        swappedFromWorkoutId:
          workoutId === libraryWorkoutId
            ? sql`nullif(${swappedFromWorkoutId}, ${libraryWorkoutId})`
            : sql`coalesce(${swappedFromWorkoutId}, ${libraryWorkoutId})`,
      })
      .where(
        and(
          inArray(workoutAssignments.id, assignmentIds),
          eq(workoutAssignments.status, "assigned"),
          ne(workoutAssignments.workoutId, workoutId),
        ),
      );
  }

  /** A started workout keeps the exercises it was started with. */
  private async keepStarted(
    tx: DbOrTx,
    trainerId: string,
    workoutId: string,
  ): Promise<void> {
    const started = await tx
      .select({
        id: workoutAssignments.id,
        clientId: workoutAssignments.clientId,
      })
      .from(workoutAssignments)
      .where(
        and(
          eq(workoutAssignments.workoutId, workoutId),
          eq(workoutAssignments.trainerId, trainerId),
          eq(workoutAssignments.status, "started"),
        ),
      );
    if (started.length === 0) return;
    const now = (await this.workoutPlans.readPlans(tx, [workoutId], "en")).get(
      workoutId,
    )!;
    for (const row of started) {
      const id = await this.workoutPlans.createHiddenCopy(
        tx,
        trainerId,
        { name: now.name, description: now.description },
        asInput(now),
      );
      const libraryWorkoutId = await libraryWorkoutIdOf(
        tx,
        trainerId,
        row.clientId,
        workoutId,
      );
      await registerClientCopy(tx, {
        workoutId: id,
        trainerId,
        clientId: row.clientId,
        libraryWorkoutId,
        scope: "once",
      });
      await tx
        .update(workoutAssignments)
        .set({
          workoutId: id,
          swappedFromWorkoutId: sql`coalesce(${workoutAssignments.swappedFromWorkoutId}, ${libraryWorkoutId})`,
        })
        .where(eq(workoutAssignments.id, row.id));
    }
  }

  private async onlyFor(
    tx: DbOrTx,
    row: { assignmentId: string; workoutId: string },
  ): Promise<boolean> {
    const others = await tx
      .select({ id: workoutAssignments.id })
      .from(workoutAssignments)
      .where(
        and(
          eq(workoutAssignments.workoutId, row.workoutId),
          ne(workoutAssignments.id, row.assignmentId),
        ),
      )
      .limit(1);
    return others.length === 0;
  }

  private async audit(
    tx: DbOrTx,
    who: Who,
    clientId: string,
    payload: Record<string, unknown> & { toWorkoutId: string },
  ): Promise<string> {
    const [row] = await tx
      .insert(trainerActionsAudit)
      .values({
        trainerId: who.trainerId,
        clientId,
        actionType: "workout_swapped",
        targetTable: "workouts",
        targetRowId: payload.toWorkoutId,
        payload,
      })
      .returning({ id: trainerActionsAudit.id });
    return row!.id;
  }

  // ─── Shared reads ────────────────────────────────────────────────────

  private plan(db: DbOrTx, who: Who): Promise<ClientPlan> {
    return loadClientPlan(db, who.trainerId, who.clientId, todayIso());
  }

  private async find(
    db: DbOrTx,
    who: Who,
    plan: ClientPlan,
    workoutId: string,
  ): Promise<PlanWorkout | null> {
    const id = await libraryWorkoutIdOf(
      db,
      who.trainerId,
      who.clientId,
      workoutId,
    );
    return plan.workouts.get(id) ?? null;
  }

  /** One line of the list: `open` is what it has in this programme. */
  private listed(plan: ClientPlan, item: PlanWorkout, open: OpenWorkout[]) {
    const { libraryWorkoutId } = item;
    return {
      libraryWorkoutId,
      open,
      ...nextOf(libraryWorkoutId, open, plan.versions),
    };
  }

  /** False once the Library workout is deleted: a copy then stands for itself. */
  private hasLibraryCopy(
    plan: ClientPlan,
    item: Pick<PlanWorkout, "libraryWorkoutId" | "open">,
  ): boolean {
    const id = item.libraryWorkoutId;
    return (
      plan.versions.get(id) !== id &&
      !item.open.some((r) => r.workoutId === id && r.scope !== null)
    );
  }

  /** Every id these workouts have had for this client, to its Library id. */
  private async copiesOf(
    db: DbOrTx,
    who: Who,
    libraryIds: string[],
  ): Promise<Map<string, string>> {
    const found = new Map(libraryIds.map((id) => [id, id]));
    if (libraryIds.length === 0) return found;
    const rows = await db
      .select({
        workoutId: clientWorkouts.workoutId,
        libraryWorkoutId: clientWorkouts.libraryWorkoutId,
      })
      .from(clientWorkouts)
      .where(
        and(
          eq(clientWorkouts.trainerId, who.trainerId),
          eq(clientWorkouts.clientId, who.clientId),
          inArray(clientWorkouts.libraryWorkoutId, libraryIds),
        ),
      );
    for (const r of rows) found.set(r.workoutId, r.libraryWorkoutId!);
    return found;
  }

  private async programmesWith(
    db: DbOrTx,
    trainerId: string,
    workoutId: string,
  ) {
    return db
      .selectDistinct({
        programmeId: workoutPrograms.id,
        name: workoutPrograms.name,
      })
      .from(programWorkouts)
      .innerJoin(
        workoutPrograms,
        eq(workoutPrograms.id, programWorkouts.programId),
      )
      .where(
        and(
          eq(programWorkouts.workoutId, workoutId),
          eq(workoutPrograms.createdBy, trainerId),
        ),
      )
      .orderBy(asc(workoutPrograms.name));
  }

  /**
   * Best effort: the app keeps a workout on the phone until it's finished, so
   * the server only sees one started the older way.
   */
  private async isTrainingNow(
    db: DbOrTx,
    who: Who,
    libraryWorkoutId: string,
  ): Promise<boolean> {
    const copies = await this.copiesOf(db, who, [libraryWorkoutId]);
    const rows = await db
      .select({ id: workoutSessions.id })
      .from(workoutSessions)
      .where(
        and(
          eq(workoutSessions.userId, who.clientId),
          eq(workoutSessions.status, "in_progress"),
          inArray(workoutSessions.workoutId, [...copies.keys()]),
          gte(
            workoutSessions.startedAt,
            new Date(Date.now() - TRAINING_NOW_MS),
          ),
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  private async lastTime(db: DbOrTx, who: Who, libraryWorkoutId: string) {
    const copies = await this.copiesOf(db, who, [libraryWorkoutId]);
    const [last] = await lastFinished(db, who.clientId, [...copies.keys()]);
    if (!last) return null;
    return readFinishedWorkout(db, who.clientId, last.sessionId, who.language);
  }

  private async named(db: DbOrTx, clientId: string): Promise<NamedClient[]> {
    const rows = await db
      .select({ name: profiles.fullName })
      .from(profiles)
      .where(eq(profiles.id, clientId))
      .limit(1);
    return [{ clientId, name: rows[0]?.name ?? "" }];
  }

  private async diff(
    db: DbOrTx,
    before: Parameters<typeof diffPlans>[0],
    after: Parameters<typeof diffPlans>[1],
    { language }: Pick<Who, "language">,
  ): Promise<WorkoutChange[]> {
    const names = await exerciseNames(
      db,
      [...before, ...after].map((e) => e.exerciseId),
      language,
    );
    return diffPlans(before, after, (id) => names.get(id) ?? "");
  }
}
