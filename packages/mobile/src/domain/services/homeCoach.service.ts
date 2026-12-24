import { t } from "@persistence/i18n";
import type {
  AthleteFormRequest,
  LocalFormState,
} from "@/domain/models/athleteForms";
import type { MyCoachSession } from "@/domain/models/coachCalendar";
import { firstName, type MyCoach } from "@/domain/models/myCoaching";
import type {
  ActiveProgramme,
  HomePayload,
  TodaysTrainingItem,
} from "@/domain/models/progress";
import { coachFormsView } from "./athleteForms.service";
import {
  KIND_LABEL,
  canAnswer,
  clock,
  lengthLabel,
  sameDay,
  upcomingSessions,
} from "./coachCalendar.service";
import type { HomePlan } from "./homeWorkoutCarousel";

/**
 * "From <coach>" on Home (PER-247, canvas H1 and H3), one section per coach:
 * the forms still to fill in and today's sessions, each with its action, or
 * one row that opens the plan when nothing is due. Pure; dates are read in
 * the phone's local time against `now`.
 */

export type HomeCoachForm = {
  kind: "form";
  id: string;
  title: string;
  detail: string;
  late: boolean;
};

export type HomeCoachSession = {
  kind: "session";
  id: string;
  title: string;
  detail: string;
  answer: "invited" | "accepted" | "declined";
  cancelled: boolean;
  canAnswer: boolean;
};

export type HomeCoachSection = {
  /** The coaching relationship, which the Coach tab opens on. */
  relationshipId: string;
  coachName: string;
  /** "From Jordan". */
  title: string;
  /** "2 due today", or null when none of the rows is for today. */
  due: string | null;
  items: (HomeCoachForm | HomeCoachSession)[];
  /** "Next in your plan: Lower Body B", or null without one. */
  next: string | null;
};

/** The coach's programme on this phone, if any. */
export type HomeCoachPlan = HomePlan & { trainerId: string };

/** True when a programme or workout was set by this coach. */
export function isFromCoach(
  work: Pick<ActiveProgramme, "assignedById" | "assignedByName">,
  coach: Pick<MyCoach, "trainerId" | "name">,
): boolean {
  return work.assignedById
    ? work.assignedById === coach.trainerId
    : !!work.assignedByName && work.assignedByName === coach.name;
}

/**
 * What the Home payload holds from this coach, for Home and Train › Plan
 * without the relationship read. Home mixes everyone's work, the athlete's own included,
 * so only what is known to be this coach's comes back. A name proves nothing
 * when another of the athlete's coaches (`others`) shares it.
 */
export function homeWorkFromCoach(
  home: Pick<HomePayload, "activeProgramme" | "todaysTraining"> | null,
  coach: Pick<MyCoach, "trainerId" | "name">,
  others: readonly Pick<MyCoach, "name">[],
): { programme: ActiveProgramme | null; rows: TodaysTrainingItem[] } {
  const nameIsTheirs = !others.some((c) => c.name === coach.name);
  const theirs = (
    p: Pick<ActiveProgramme, "assignedById" | "assignedByName">,
  ) => (!!p.assignedById || nameIsTheirs) && isFromCoach(p, coach);
  const active = home?.activeProgramme ?? null;
  const programme = active && theirs(active) ? active : null;
  // A row says who set it. One from an older API or cache doesn't: then a
  // `sequence` programme's Next goes with its programme, and the rest by name.
  const nextId = active?.nextAssignmentId ?? null;
  const rows = (home?.todaysTraining ?? []).filter((row) =>
    !row.assignedById && nextId !== null && row.assignmentId === nextId
      ? programme !== null
      : theirs(row),
  );
  return { programme, rows };
}

/** "In person · Studio A · Lower Body B", "Video call · 45 min". */
export function homeSessionDetail(s: MyCoachSession): string {
  const parts: string[] = [KIND_LABEL[s.kind]];
  if (s.kind === "in_person" && s.location) parts.push(s.location);
  parts.push(s.workout ? s.workout.name : lengthLabel(s.durationMin));
  return parts.join(" · ");
}

function formRow(
  request: AthleteFormRequest,
  due: { text: string; tone: string },
  now: Date,
): HomeCoachForm {
  const today =
    due.tone === "due" &&
    !!request.dueAt &&
    sameDay(new Date(request.dueAt), now);
  return {
    kind: "form",
    id: request.id,
    title: request.title,
    detail: `${today ? t("coach:homeCoach.dueToday") : due.text} · ${t("coach:words.questions", { count: request.version.questions.length })}`,
    late: due.tone === "late",
  };
}

function sessionRow(s: MyCoachSession, now: Date): HomeCoachSession {
  return {
    kind: "session",
    id: s.id,
    title: t("coach:homeCoach.sessionAt", {
      time: clock(new Date(s.startsAt)),
    }),
    detail: homeSessionDetail(s),
    answer: s.status === "cancelled" ? "invited" : s.status,
    cancelled: s.cancelledAt !== null,
    canAnswer: canAnswer(s, now),
  };
}

export function homeCoachSections(input: {
  coaches: readonly MyCoach[];
  requests: readonly AthleteFormRequest[];
  locals: readonly LocalFormState[];
  sessions: readonly MyCoachSession[];
  plans: readonly HomeCoachPlan[];
  now?: Date;
}): HomeCoachSection[] {
  const now = input.now ?? new Date();
  const byId = new Map(input.requests.map((r) => [r.id, r]));
  return input.coaches.map((coach) => {
    const toFill = coachFormsView({
      requests: input.requests,
      locals: input.locals,
      coachId: coach.trainerId,
      now,
    }).toFill;
    const forms = toFill.map((card) =>
      formRow(byId.get(card.requestId)!, card.due, now),
    );
    const sessions = upcomingSessions(input.sessions, now, coach.trainerId)
      .filter((s) => sameDay(new Date(s.startsAt), now))
      .map((s) => sessionRow(s, now));
    // A form with a later due date is listed but isn't due today.
    const formsToday = toFill.filter((card) => {
      const dueAt = byId.get(card.requestId)!.dueAt;
      return (
        card.due.tone === "late" || (!!dueAt && sameDay(new Date(dueAt), now))
      );
    }).length;
    const today =
      formsToday +
      sessions.filter((s) => !s.cancelled && s.answer !== "declined").length;
    const plan = input.plans.find((p) => p.trainerId === coach.trainerId);
    const next: TodaysTrainingItem | undefined = plan?.order[0];
    return {
      relationshipId: coach.relationshipId,
      coachName: coach.name,
      title: coach.name.trim()
        ? t("coach:homeCoach.from", { name: firstName(coach.name) })
        : t("coach:homeCoach.fromCoach"),
      due: today > 0 ? t("coach:homeCoach.countDue", { number: today }) : null,
      items: [...forms, ...sessions],
      next: next?.name ? t("coach:homeCoach.next", { name: next.name }) : null,
    };
  });
}
