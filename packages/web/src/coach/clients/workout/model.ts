import { currentLanguage, t } from "@persistence/i18n";
import { displayLocale } from "@/lib/locale";
import { shortDate } from "../../lib/forms";
import { clockTime, firstName } from "../../lib/people";
import type { LibraryExercise } from "../../library/types";
import {
  rangeText,
  shownName,
  toWorkoutInput,
  type BuilderExercise,
} from "../../library/workoutBuilder";
import { changeLine } from "./changeLine";
import { dayMonth, num } from "../sections/lib";
import type {
  ClientWorkoutDetail,
  ClientWorkoutRow,
  FinishedExercise,
  FinishedSet,
  NamedClient,
  PlannedSet,
  WorkoutChange,
} from "./types";

/** PER-262: what the C13 screens work out and how they word it. Pure. */

/** What an exercise prescribes, without its place or its superset. */
function prescription(ex: BuilderExercise): string {
  const [input] = toWorkoutInput({
    name: "",
    description: "",
    visibility: "private",
    showInOwnerLibrary: false,
    exercises: [ex],
  }).exercises;
  // The server compares trimmed notes: a stray space isn't a change.
  const notes = ex.notes?.trim() || null;
  return JSON.stringify({ ...input, notes, supersetGroup: null });
}

/**
 * What the coach changed since the workout was opened. An exercise keeps its
 * key through a swap, so a swap reads as one change and swapping back reads
 * as none.
 */
export function draftChanges(
  base: readonly BuilderExercise[],
  draft: readonly BuilderExercise[],
): WorkoutChange[] {
  const before = new Map(base.map((ex) => [ex.key, ex]));
  const now = new Set(draft.map((ex) => ex.key));
  const out: WorkoutChange[] = [];
  for (const ex of draft) {
    const was = before.get(ex.key);
    const name = shownName(ex);
    if (!was) out.push({ kind: "added", exerciseId: ex.exerciseId, name });
    else if (was.exerciseId !== ex.exerciseId)
      out.push({
        kind: "swapped",
        fromExerciseId: was.exerciseId,
        fromName: shownName(was),
        toExerciseId: ex.exerciseId,
        toName: name,
      });
    else if (prescription(was) !== prescription(ex))
      out.push({ kind: "edited", exerciseId: ex.exerciseId, name, fields: [] });
  }
  for (const ex of base)
    if (!now.has(ex.key))
      out.push({
        kind: "removed",
        exerciseId: ex.exerciseId,
        name: shownName(ex),
      });
  const kept = (list: readonly BuilderExercise[]) =>
    list.map((ex) => ex.key).filter((k) => before.has(k) && now.has(k));
  if (kept(base).join() !== kept(draft).join()) out.push({ kind: "reordered" });
  return out;
}

/** The "Was …" pill: what this exercise replaced, now or in an earlier save. */
export function wasName(
  ex: BuilderExercise,
  base: readonly BuilderExercise[],
  differences: readonly WorkoutChange[],
): string | null {
  const was = base.find((b) => b.key === ex.key);
  if (!was) return null;
  if (was.exerciseId !== ex.exerciseId) return shownName(was);
  for (const d of differences)
    if (d.kind === "swapped" && d.toExerciseId === ex.exerciseId)
      return d.fromName;
  return null;
}

/** "Upper B · Cable curl becomes Incline DB curl", under the save question. */
export function changeSummary(
  workoutName: string,
  changes: readonly WorkoutChange[],
): string {
  return [
    workoutName,
    ...changes.map((c) =>
      c.kind === "swapped"
        ? t("webCoachTools:clientWorkout.becomes", {
            from: c.fromName,
            to: c.toName,
          })
        : changeLine(c),
    ),
  ].join(" · ");
}

/** "Sam, Jade, Dan and Bo", as the language joins a list. */
export function joined(names: readonly string[]): string {
  return new Intl.ListFormat(displayLocale("en-GB"), {
    type: "conjunction",
  }).format(names);
}

/**
 * First names, as the design has them. Two clients with the same first name
 * get their full names, so the coach can tell who is meant.
 */
export function clientNames(
  clients: readonly NamedClient[],
  among: readonly NamedClient[] = clients,
): string {
  const seen = new Map<string, number>();
  for (const c of among) {
    const first = firstName(c.name);
    seen.set(first, (seen.get(first) ?? 0) + 1);
  }
  return joined(
    clients.map((c) => {
      const first = firstName(c.name);
      return (seen.get(first) ?? 0) > 1 ? c.name : first;
    }),
  );
}

/** One "Swap it in Sam's Upper A too" tick (C13d). */
export interface AlsoOption {
  key: string;
  fromExerciseId: string;
  fromName: string;
  toExerciseId: string;
  workoutId: string;
  workoutName: string;
}

/** The other workouts of this client that hold an exercise swapped out here. */
export function alsoOptions(
  changes: readonly WorkoutChange[],
  others: ClientWorkoutDetail["otherWorkouts"],
): AlsoOption[] {
  const out = new Map<string, AlsoOption>();
  for (const c of changes) {
    if (c.kind !== "swapped") continue;
    for (const w of others) {
      if (!w.exerciseIds.includes(c.fromExerciseId)) continue;
      const key = `${c.fromExerciseId}:${w.workoutId}`;
      if (out.has(key)) continue;
      out.set(key, {
        key,
        fromExerciseId: c.fromExerciseId,
        fromName: c.fromName,
        toExerciseId: c.toExerciseId,
        workoutId: w.workoutId,
        workoutName: w.name,
      });
    }
  }
  return [...out.values()];
}

/**
 * Close matches first (C13c): the most muscles shared with the exercise
 * being swapped out, then the fewest others.
 */
export function closestFirst(
  list: readonly LibraryExercise[],
  muscles: readonly string[],
): LibraryExercise[] {
  const wanted = new Set(muscles);
  const score = (ex: LibraryExercise) => {
    const own = ex.primaryMuscles ?? [];
    const shared = own.filter((m) => wanted.has(m)).length;
    return shared * 100 - (own.length - shared);
  };
  return [...list].sort((a, b) => score(b) - score(a));
}

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** What a set was apart from its weight: reps, else a time or a distance. */
function setAmount(s: FinishedSet): string {
  if (s.reps !== null) return `${s.reps}`;
  if (s.durationSeconds !== null) return clock(s.durationSeconds);
  if (s.distanceMeters !== null) return `${num(s.distanceMeters)} m`;
  return "–";
}

/** "92.5 × 8", or "8" with no weight (C13h). */
export function setText(s: FinishedSet): string {
  return s.weightKg ? `${num(s.weightKg)} × ${setAmount(s)}` : setAmount(s);
}

/**
 * "92.5 kg × 8, 6, 6, 5" (C13b). Sets at the same weight in a row share it;
 * a change of weight starts a new group.
 */
export function lastTimeText(sets: readonly FinishedSet[]): string {
  const groups: { kg: number; amounts: string[] }[] = [];
  for (const s of sets) {
    const kg = s.weightKg ?? 0;
    const last = groups[groups.length - 1];
    if (last && last.kg === kg) last.amounts.push(setAmount(s));
    else groups.push({ kg, amounts: [setAmount(s)] });
  }
  return groups
    .map((g) =>
      g.kg ? `${num(g.kg)} kg × ${g.amounts.join(", ")}` : g.amounts.join(", "),
    )
    .join(" · ");
}

/** "8, 6, 6, 5" or "8–10, 8–10"; null when the plan can't be known. */
export function plannedText(planned: PlannedSet[] | null): string | null {
  if (!planned || planned.length === 0) return null;
  return planned
    .map((p) =>
      p.reps !== null
        ? rangeText({ min: p.reps, max: p.repsMax ?? p.reps })
        : p.durationSeconds !== null
          ? clock(p.durationSeconds)
          : "–",
    )
    .join(", ");
}

export const fellShort = (ex: Pick<FinishedExercise, "sets">) =>
  ex.sets.some((s) => s.belowPlan);

/** "11:40" today, "23 Oct, 11:40" before that. */
export function askedAt(iso: string, now = new Date()): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const time = clockTime(at.getTime());
  return at.toDateString() === now.toDateString()
    ? time
    : `${dayMonth(iso)}, ${time}`;
}

/** "Thursday 23 October", on the coach's own day. */
export function longDay(iso: string): string {
  return new Date(iso)
    .toLocaleDateString(displayLocale("en-GB"), {
      weekday: "long",
      day: "numeric",
      month: "long",
    })
    .replace(/^(\w+), (?=\d)/, displayLocale("en") === "en" ? "$1 " : "$1, ");
}

const DAY_MS = 86_400_000;

/** "Sunday 18:40" in the last week, "Sun 26 Oct, 18:40" before that. */
export function dayAndTime(iso: string, now = new Date()): string {
  const at = new Date(iso);
  const time = clockTime(at.getTime());
  if (now.getTime() - at.getTime() >= 6 * DAY_MS)
    return `${shortDate(iso)}, ${time}`;
  const day = at.toLocaleDateString(displayLocale("en-GB"), {
    weekday: "long",
  });
  return `${day} ${time}`;
}

/**
 * "Weekly check-in" after a name reads "Sam's weekly check-in". Only in
 * English, and only for words like that: "Monday" and "PAR-Q" keep theirs.
 */
export function titleAfterName(title: string): string {
  return currentLanguage() === "en" &&
    /^(Daily|Weekly|Fortnightly|Monthly)\b/.test(title)
    ? title[0]!.toLowerCase() + title.slice(1)
    : title;
}

/**
 * Whether a check-in and the one before it read as "This week" and "Last
 * week" (C13i): a weekly one from the last 7 days, and about a week apart.
 */
export function weekHeads(
  r: { trigger: string; submittedAt: string },
  before: { submittedAt: string } | null,
  now = new Date(),
): { now: boolean; before: boolean } {
  const at = new Date(r.submittedAt).getTime();
  const isNow = r.trigger === "weekly" && now.getTime() - at < 7 * DAY_MS;
  const gap = before ? at - new Date(before.submittedAt).getTime() : 0;
  return {
    now: isNow,
    before: isNow && gap >= 3 * DAY_MS && gap <= 11 * DAY_MS,
  };
}

/**
 * The client's workouts from Next on (C13i): each programme starts at its
 * next workout and wraps round, then single workouts.
 */
export function fromNextOn(
  rows: readonly ClientWorkoutRow[],
): ClientWorkoutRow[] {
  const groups = new Map<string, ClientWorkoutRow[]>();
  for (const w of rows) {
    const id = w.programme?.programmeAssignmentId ?? "";
    groups.set(id, [...(groups.get(id) ?? []), w]);
  }
  const singles = groups.get("") ?? [];
  groups.delete("");
  return [
    ...[...groups.values()].flatMap((g) => {
      const at = Math.max(
        0,
        g.findIndex((w) => w.isNext),
      );
      return [...g.slice(at), ...g.slice(0, at)];
    }),
    ...singles,
  ];
}

/**
 * A programme's or a single workout's row in the client's list. The
 * programme names the Library copy; the row knows the version they do.
 */
export function clientWorkoutRow(
  rows: readonly ClientWorkoutRow[] | undefined,
  programmeAssignmentId: string | null,
  { workoutId }: { workoutId: string },
): ClientWorkoutRow | undefined {
  return rows?.find(
    (r) =>
      (r.programme?.programmeAssignmentId ?? null) === programmeAssignmentId &&
      (r.workoutId === workoutId || r.libraryWorkoutId === workoutId),
  );
}
