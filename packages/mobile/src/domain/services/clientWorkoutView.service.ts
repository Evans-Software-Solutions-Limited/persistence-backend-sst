import { currentLanguage, formatDate, t } from "@persistence/i18n";
import type {
  ClientRef,
  ClientWorkout,
  ClientWorkoutChange,
  ClientWorkoutError,
  FinishedExercise,
  FinishedWorkout,
  LoggedSet,
  WorkoutChangeScope,
} from "@/domain/models/clientWorkout";
import { fixedNumber } from "@/shared/utils/locale";
import { kgToLb, weightInUnit, type WeightUnit } from "@/shared/utils/units";
import { plainNumber } from "@/shared/utils";
import { rangeLabel } from "./setTargets.service";
import type { DraftExercise } from "./clientWorkoutDraft.service";
import { notSharedLine } from "@/domain/models/coachSharing";
import { firstName } from "./coachQuickEdit.service";

/**
 * PER-262 (canvas C14): how the coach's workout screens word what they show.
 * Pure.
 */

export type LoggedRun = {
  /** "20 kg"; null for the client's own body. */
  weight: string | null;
  sets: { text: string; short: boolean }[];
};

/** A set's reps, or its time; null when it has neither. */
function setText(s: LoggedSet): string | null {
  if (s.reps !== null) return String(s.reps);
  return s.durationSeconds
    ? t("coach:quickEdit.seconds", { number: s.durationSeconds })
    : null;
}

/** Sets in a row at one weight, so "92.5 kg" is written once. */
export function loggedRuns(
  sets: readonly LoggedSet[],
  unit: WeightUnit,
): LoggedRun[] {
  const runs: LoggedRun[] = [];
  for (const s of sets) {
    const text = setText(s);
    if (text === null) continue;
    const weight = s.weightKg
      ? `${plainNumber(weightInUnit(s.weightKg, unit))} ${unit}`
      : null;
    const set = { text, short: s.belowPlan };
    const last = runs[runs.length - 1];
    if (last && last.weight === weight) last.sets.push(set);
    else runs.push({ weight, sets: [set] });
  }
  return runs;
}

/** "92.5 kg × 8, 6, 6, 5"; two weights read "60 kg × 8 · 50 kg × 8". */
export function setsText(
  sets: readonly LoggedSet[],
  unit: WeightUnit,
): string | null {
  const runs = loggedRuns(sets, unit);
  if (runs.length === 0) return null;
  return runs
    .map((r) => {
      const list = r.sets.map((x) => x.text).join(", ");
      return r.weight === null
        ? // A time already says what it is ("45s").
          /^\d+$/.test(r.sets[0]!.text)
          ? t("coach:quickEdit.reps", { reps: list })
          : list
        : `${r.weight} × ${list}`;
    })
    .join(" · ");
}

/** "Cable curl becomes Incline DB curl", or "3 changes" for several. */
export function changesLine(changes: readonly ClientWorkoutChange[]): string {
  const only = changes.length === 1 ? changes[0]! : null;
  if (!only) return t("coach:clientWorkout.changes", { count: changes.length });
  switch (only.kind) {
    case "swapped":
      return t("coach:clientWorkout.becomes", {
        from: only.from.name,
        to: only.to.name,
      });
    case "added":
      return t("coach:sections.added", { name: only.name });
    case "removed":
      return t("coach:sections.removed", { name: only.name });
    case "edited":
      return t("coach:clientWorkout.edited", { name: only.name });
    case "reordered":
      return t("coach:clientWorkout.reordered");
  }
}

/** One difference from the Library copy: "Cable curl → Incline DB curl". */
export function differenceLine(change: ClientWorkoutChange): string {
  return change.kind === "swapped"
    ? `${change.from.name} → ${change.to.name}`
    : changesLine([change]);
}

/** "Sam, Jade, Dan and Bo". */
export function nameList(clients: readonly ClientRef[]): string {
  const names = clients.map((c) => firstName(c.name) ?? c.name);
  const last = names.pop() ?? "";
  return names.length > 0
    ? t("coach:words.listEnd", { start: names.join(", "), last })
    : last;
}

export type SaveOption = {
  scope: WorkoutChangeScope;
  title: string;
  detail: string;
  /** False when it can't be picked; `detail` then says why. */
  enabled: boolean;
};

/**
 * The three choices of C14e, "from now on" first and already picked. One that
 * can't be used is left out, except "Everyone" for a client on their own
 * version: that one says why, because the coach can change it.
 */
export function saveOptions(
  read: Pick<ClientWorkout, "workout" | "reach">,
  name: string,
): SaveOption[] {
  const workout = read.workout.name;
  const { fromNowOn, nextTime, everyone } = read.reach;
  const options: SaveOption[] = [];
  if (fromNowOn.available)
    options.push({
      scope: "client",
      title: t("coach:clientWorkout.save.client", { name }),
      detail: t("coach:clientWorkout.save.clientDetail", { name, workout }),
      enabled: true,
    });
  if (nextTime.available)
    options.push({
      scope: "next",
      title: t("coach:clientWorkout.save.next", { name }),
      detail: t("coach:clientWorkout.save.nextDetail"),
      enabled: true,
    });
  if (everyone.available || everyone.reason === "client_has_own_version")
    options.push({
      scope: "everyone",
      title: t("coach:clientWorkout.save.everyone", { workout }),
      detail: everyone.available
        ? everyoneDetail(everyone.changes, everyone.keepsOwn)
        : t("coach:quickEdit.ownVersionNamed", { name }),
      enabled: everyone.available,
    });
  return options;
}

function everyoneDetail(
  changes: readonly ClientRef[],
  keeps: readonly ClientRef[],
): string {
  return [
    t("coach:clientWorkout.save.everyoneDetail", {
      count: changes.length,
      names: nameList(changes),
    }),
    ...(keeps.length > 0
      ? [
          t("coach:clientWorkout.save.keeps", {
            count: keeps.length,
            names: nameList(keeps),
          }),
        ]
      : []),
  ].join(" ");
}

export type AlsoSwapOption = {
  /** `fromExerciseId:workoutId`. */
  id: string;
  title: string;
  detail: string;
};

/**
 * One swap per exercise: a workout can have the same one twice, and the other
 * workouts can only take one replacement for it.
 */
function firstSwaps(changes: readonly ClientWorkoutChange[]) {
  const swaps = changes.filter((c) => c.kind === "swapped");
  return swaps.filter(
    (c, i) =>
      swaps.findIndex((x) => x.from.exerciseId === c.from.exerciseId) === i,
  );
}

/** "Swap it in Sam's Upper A too", for each other workout with the exercise. */
export function alsoSwapOptions(
  read: Pick<ClientWorkout, "otherWorkouts">,
  changes: readonly ClientWorkoutChange[],
  name: string,
): AlsoSwapOption[] {
  return firstSwaps(changes).flatMap((c) =>
    read.otherWorkouts
      .filter((w) => w.exerciseIds.includes(c.from.exerciseId))
      .map((w) => ({
        id: `${c.from.exerciseId}:${w.workoutId}`,
        title: t("coach:clientWorkout.save.alsoIn", {
          name,
          workout: w.name,
        }),
        detail: t("coach:clientWorkout.save.alsoInDetail", {
          exercise: c.from.name,
        }),
      })),
  );
}

/** The ticked swaps as the save sends them, one entry per exercise. */
export function alsoSwapInput(
  read: Pick<ClientWorkout, "otherWorkouts">,
  changes: readonly ClientWorkoutChange[],
  ticked: readonly string[],
): { fromExerciseId: string; toExerciseId: string; workoutIds: string[] }[] {
  return firstSwaps(changes).flatMap((c) => {
    const workoutIds = read.otherWorkouts
      .filter(
        (w) =>
          w.exerciseIds.includes(c.from.exerciseId) &&
          ticked.includes(`${c.from.exerciseId}:${w.workoutId}`),
      )
      .map((w) => w.workoutId);
    return workoutIds.length > 0
      ? [
          {
            fromExerciseId: c.from.exerciseId,
            toExerciseId: c.to.exerciseId,
            workoutIds,
          },
        ]
      : [];
  });
}

/** The save button: "Save for Sam", or "Change for 4 clients". */
export function saveLabel(
  scope: WorkoutChangeScope,
  name: string,
  reach: number,
): string {
  return scope === "everyone"
    ? t("coach:clientWorkout.save.changeFor", { count: reach })
    : t("coach:clientWorkout.save.saveFor", { name });
}

/** Who hears about it, and what never changes. */
export function saveNote(
  scope: WorkoutChangeScope,
  name: string,
  reach: number,
): string {
  const who =
    scope === "everyone" && reach !== 1
      ? t("coach:clientWorkout.save.allNotified", { count: reach })
      : t("coach:clientWorkout.save.notified", { name });
  return `${who} ${t("coach:clientWorkout.save.neverChange")}`;
}

/** "Thu 23 Oct": finished workouts keep their dates. */
export function finishedDay(iso: string): string {
  return formatDate(new Date(iso), currentLanguage(), {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).replace(/,/g, "");
}

export type FinishedStat = { value: string; unit: string; label: string };

/** Time, Sets, Lifted and Effort; Effort only when the client gave one. */
export function finishedStats(
  w: Pick<
    FinishedWorkout,
    "durationSeconds" | "volumeKg" | "effort" | "setsDone"
  >,
  unit: WeightUnit,
): FinishedStat[] {
  const lifted =
    unit === "lb"
      ? { value: plainNumber(Math.round(kgToLb(w.volumeKg))), unit: "lb" }
      : w.volumeKg >= 1000
        ? { value: fixedNumber(w.volumeKg / 1000, 1), unit: "t" }
        : { value: plainNumber(Math.round(w.volumeKg)), unit: "kg" };
  return [
    {
      value: String(Math.round(w.durationSeconds / 60)),
      unit: t("coach:clientWorkout.finished.min"),
      label: t("coach:clientWorkout.finished.time"),
    },
    {
      value: String(w.setsDone),
      unit: "",
      label: t("coach:clientWorkout.finished.sets"),
    },
    { ...lifted, label: t("coach:clientWorkout.finished.lifted") },
    ...(w.effort !== null
      ? [
          {
            value: plainNumber(w.effort),
            unit: "/10",
            label: t("coach:clientWorkout.finished.effort"),
          },
        ]
      : []),
  ];
}

export type FinishedRow = {
  key: string;
  name: string;
  runs: LoggedRun[];
  /** "Planned 12, 12"; null when the plan isn't known. */
  planned: string | null;
  /** "Was Cable curl", when the client swapped it themself. */
  insteadOf: string | null;
  note: string | null;
};

export function finishedRow(
  e: FinishedExercise,
  index: number,
  unit: WeightUnit,
): FinishedRow {
  const planned = (e.planned ?? []).flatMap((p) =>
    p.reps !== null
      ? [rangeLabel(p.reps, p.repsMax ?? p.reps)]
      : p.durationSeconds
        ? [t("coach:quickEdit.seconds", { number: p.durationSeconds })]
        : [],
  );
  return {
    key: `${e.exerciseId}-${index}`,
    name: e.name,
    runs: loggedRuns(e.sets, unit),
    planned:
      planned.length > 0
        ? t("coach:clientWorkout.finished.planned", {
            reps: planned.join(", "),
          })
        : null,
    insteadOf: e.insteadOf
      ? t("coach:clientWorkout.was", { name: e.insteadOf.name })
      : null,
    note: e.notes,
  };
}

/** One row of the open workout (C14b, C14f). */
export type WorkoutRow = {
  key: string;
  name: string;
  /** "8, 6, 6, 5 · Rest 2:30". */
  planned: string;
  /** "Last 92.5 kg × 8, 6, 6, 5", or "Was Cable curl" for a swapped one. */
  detail: { text: string; tone: "last" | "short" | "was" } | null;
  /** Differs from what's saved, or from the Library copy. */
  changed: boolean;
};

/** What the client did on an exercise the last time, if they shared it. */
export function lastTimeOf(
  read: Pick<ClientWorkout, "lastTime">,
  exerciseId: string,
): FinishedExercise | null {
  return (
    read.lastTime.session?.exercises.find((e) => e.exerciseId === exerciseId) ??
    null
  );
}

export function workoutRow(
  d: DraftExercise,
  p: {
    read: Pick<ClientWorkout, "lastTime" | "differences">;
    /** The same exercise before this edit; null for an added one. */
    saved: DraftExercise | null;
    edited: boolean;
    planned: string;
    unit: WeightUnit;
  },
): WorkoutRow {
  const difference = p.read.differences.find(
    (c) =>
      (c.kind === "swapped" && c.to.exerciseId === d.exerciseId) ||
      ((c.kind === "added" || c.kind === "edited") &&
        c.exerciseId === d.exerciseId),
  );
  const was =
    p.saved && p.saved.exerciseId !== d.exerciseId
      ? p.saved.name
      : difference?.kind === "swapped"
        ? difference.from.name
        : null;
  const last = lastTimeOf(p.read, d.exerciseId);
  const lastSets = last ? setsText(last.sets, p.unit) : null;
  return {
    key: d.key,
    name: d.name,
    planned: p.planned,
    detail: was
      ? { text: t("coach:clientWorkout.was", { name: was }), tone: "was" }
      : lastSets
        ? {
            text: t("coach:clientWorkout.last", { sets: lastSets }),
            tone: last!.sets.some((s) => s.belowPlan) ? "short" : "last",
          }
        : null,
    changed: p.edited || difference !== undefined,
  };
}

/** The client's version against the Library copy (C14f). */
export function versionLines(
  read: Pick<ClientWorkout, "version" | "differences" | "library">,
): string[] {
  if (read.version === "library" || read.library === null) return [];
  const only = read.differences.length === 1 ? read.differences[0]! : null;
  return only?.kind === "swapped"
    ? [t("coach:clientWorkout.swappedHere", { name: only.from.name })]
    : [
        t("coach:clientWorkout.different"),
        ...read.differences.map(differenceLine),
      ];
}

/** Why the workout couldn't be read. */
export type OpenProblem = "gone" | "refused" | "offline" | "failed";

export function openProblem(
  e: Pick<ClientWorkoutError, "code" | "status" | "serverCode">,
): OpenProblem {
  if (e.code === "network" || e.code === "timeout") return "offline";
  if (e.serverCode === "workout_not_on_plan") return "gone";
  if (e.status === 403) return "refused";
  return "failed";
}

/**
 * Not their client any more, so nothing of theirs is kept. Any other refusal,
 * such as the training plan switched off, can be undone.
 */
export const clientLeft = (e: Pick<ClientWorkoutError, "serverCode">) =>
  e.serverCode === "not_your_client" || e.serverCode === "account_deleted";

/** A read the server refused, in one line. */
export function refusedLine(
  serverCode: string | undefined,
  name: string,
): string {
  switch (serverCode) {
    case "training_plan_off":
    case "workout_logging_off":
      return t("coach:clientWorkout.off", { name });
    case "not_shared":
      return notSharedLine(name);
    default:
      return t("coach:quickEdit.error.notClient");
  }
}
