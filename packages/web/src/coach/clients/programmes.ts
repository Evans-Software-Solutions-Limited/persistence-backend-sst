import { t } from "@persistence/i18n";
import { displayLocale } from "@/lib/locale";
import type {
  CoachClientAssignment,
  ProgramAssignmentEntry,
  ProgramDetail,
} from "../library/types";
import { LIVE_STATUSES } from "../library/programmes";

/**
 * C3.1 Programmes on the web (PER-140): the client's programmes from this
 * coach, each listing its workouts in programme order with Next, then the
 * single workouts. No weekdays or start dates (product rule, 17–18 Nov):
 * "Week 6 of 12 · 4 a week · workout 22 of 48", and each workout reads
 * Done, Next or nothing. A dated (1.2.0) assignment keeps its calendar week
 * and shows no Next. Same rules as the iPhone's
 * `coachClientProgrammes.service.ts`.
 *
 * Built from existing reads: the programme list, each live programme's
 * detail (its workouts, and each client's `next` from PER-152) and the
 * client's open workout assignments.
 */

export type ProgrammeWorkoutState = "done" | "next" | "later";

export interface ClientProgrammeWorkout {
  key: string;
  workoutId: string;
  name: string;
  estimatedDurationMinutes: number | null;
  /** Only for a sequence programme; null for a dated one. */
  state: ProgrammeWorkoutState | null;
}

export interface ClientProgramme {
  programmeId: string;
  assignmentId: string;
  name: string;
  line: string;
  sequence: boolean;
  /** PER-203: the client's week in it; `of` is null with no set length. */
  week: { week: number; of: number | null };
  /** PER-204: the assignment's start day (`YYYY-MM-DD`), for "Wk N". */
  startDate: string;
  workouts: ClientProgrammeWorkout[];
}

const weekText = ({ week, of }: { week: number; of: number | null }) =>
  of === null
    ? t("webCoach:clientProgrammes.week", { week })
    : t("webCoach:clientProgrammes.weekOf", { week, weeks: of });

const workoutCount = (count: number) =>
  t("webCoach:clientProgrammes.workouts", { count });

export function clientAssignment(
  detail: ProgramDetail,
  clientId: string,
): ProgramAssignmentEntry | null {
  return (
    detail.assignments.find(
      (a) => a.clientId === clientId && LIVE_STATUSES.has(a.status),
    ) ?? null
  );
}

/** "Week 6 of 12 · 4 a week · workout 22 of 48". */
export function programmeLine(
  detail: Pick<ProgramDetail, "daysPerWeek" | "durationWeeks" | "workouts">,
  a: ProgramAssignmentEntry,
): string {
  const sequence = a.scheduleMode === "sequence";
  const w = a.weekOfProgramme ?? {
    week: a.currentWeek,
    of: detail.durationWeeks,
  };
  const parts = [
    weekText(w),
    t("webCoach:clientProgrammes.perWeek", { count: detail.daysPerWeek }),
  ];
  if (sequence && a.next) {
    parts.push(
      a.next.of === null
        ? t("webCoach:clientProgrammes.workoutNumber", {
            number: a.next.number,
          })
        : t("webCoach:clientProgrammes.workoutNumberOf", {
            number: a.next.number,
            total: a.next.of,
          }),
    );
  } else if (sequence) {
    parts.push(t("webCoach:clientProgrammes.allDone"));
  } else {
    parts.push(workoutCount(detail.workouts.length));
  }
  return parts.join(" · ");
}

/**
 * Each workout's state in the current round: Next is the lowest workout not
 * done, so the ones before it are done; the ones after read nothing (they
 * may have been done out of order).
 */
export function workoutStates(
  cycleLength: number,
  a: ProgramAssignmentEntry,
): ProgrammeWorkoutState[] | null {
  if (a.scheduleMode !== "sequence") return null;
  if (!a.next) return Array.from({ length: cycleLength }, () => "done");
  const at = (a.next.number - 1) % Math.max(cycleLength, 1);
  return Array.from({ length: cycleLength }, (_, i) =>
    i < at ? "done" : i === at ? "next" : "later",
  );
}

export function clientProgrammes(
  details: readonly ProgramDetail[],
  clientId: string,
): ClientProgramme[] {
  const out: ClientProgramme[] = [];
  for (const d of details) {
    const a = clientAssignment(d, clientId);
    if (!a) continue;
    const ordered = [...d.workouts].sort((x, y) => x.position - y.position);
    const states = workoutStates(ordered.length, a);
    out.push({
      programmeId: d.id,
      assignmentId: a.id,
      name: d.name,
      line: programmeLine(d, a),
      sequence: a.scheduleMode === "sequence",
      week: a.weekOfProgramme ?? { week: a.currentWeek, of: d.durationWeeks },
      startDate: a.startDate,
      workouts: ordered.map((w, i) => ({
        key: w.id,
        workoutId: w.workoutId,
        name: w.name,
        estimatedDurationMinutes: w.estimatedDurationMinutes,
        state: states ? states[i]! : null,
      })),
    });
  }
  return out;
}

export function singleWorkouts(
  open: readonly CoachClientAssignment[],
): CoachClientAssignment[] {
  return open.filter((a) => !a.isProgrammeOccurrence);
}

/** "about 50 min" for a workout, or "". */
export function minutesLine(minutes: number | null): string {
  return minutes
    ? t("webCoach:clientProgrammes.about", { count: minutes })
    : "";
}

/** "Single workout · Any time"; an older dated one keeps its date. */
export function singleWorkoutMeta(a: CoachClientAssignment): string {
  if (!a.dueDate) return t("webCoach:clientProgrammes.singleAnyTime");
  const d = new Date(`${a.dueDate}T00:00:00Z`);
  const label = Number.isNaN(d.getTime())
    ? a.dueDate
    : d.toLocaleDateString(displayLocale("en-GB"), {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      });
  return t("webCoach:clientProgrammes.singleDue", { date: label });
}

/**
 * PER-203: the Overview card's line (K2a), "Week 6 of 12 · next Upper B".
 * No weekday or time: programme work has no dates (product rule), so Next
 * names the workout only.
 */
export function overviewProgrammeLine(p: ClientProgramme): string {
  const week = weekText(p.week);
  if (!p.sequence) return week;
  const next = p.workouts.find((w) => w.state === "next");
  return next
    ? t("webCoach:clientProgrammes.weekNextNamed", { week, name: next.name })
    : t("webCoach:clientProgrammes.weekAllDone", { week });
}

/** How far through its weeks a programme is, 0–1; null with no set length. */
export function programmeProgress(p: ClientProgramme): number | null {
  if (p.week.of === null || p.week.of <= 0) return null;
  return Math.min(1, Math.max(0, p.week.week / p.week.of));
}

/**
 * PER-204: a closed programme block's line (K3a), "Week 2 of 4 · 3 workouts
 * · next: Thoracic". The canvas adds "tomorrow"; programme work has no dates
 * (product rule), so Next names the workout only.
 */
export function collapsedProgrammeLine(p: ClientProgramme): string {
  const parts = [weekText(p.week), workoutCount(p.workouts.length)];
  if (p.sequence) {
    const next = p.workouts.find((w) => w.state === "next");
    parts.push(
      next
        ? t("webCoach:clientProgrammes.nextNamed", { name: next.name })
        : t("webCoach:clientProgrammes.allDone"),
    );
  }
  return parts.join(" · ");
}

/**
 * PER-204: a workout row's line in a programme block (K3a), "6 exercises ·
 * Next". The canvas's weekday and time ("Done Mon", "Next · Thu 07:00") are
 * left out: programme work has no dates. Until the exercise count is read,
 * the workout's length stands in ("about 60 min").
 */
export function programmeWorkoutLine(
  exerciseCount: number | null,
  minutes: number | null,
  state: ProgrammeWorkoutState | null,
  /** PER-262 (C13a): it comes right after Next. */
  afterNext = false,
): string {
  const parts: string[] = [];
  if (exerciseCount !== null)
    parts.push(
      t("webCoach:clientProgrammes.exercises", { count: exerciseCount }),
    );
  else if (minutes) parts.push(minutesLine(minutes));
  if (state === "next") parts.push(t("webCoach:clientProgrammes.next"));
  else if (state === "done") parts.push(t("webCoach:say.done"));
  else if (afterNext) parts.push(t("webCoachTools:clientWorkout.afterThat"));
  return parts.join(" · ");
}
