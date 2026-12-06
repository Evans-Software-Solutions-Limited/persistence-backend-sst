import type { TrainingAdherence } from "../../adherence/computeAdherence";
import type {
  ClientFormDTO,
  ClientFormRuleDTO,
} from "../forms/requestsRepository";
import { effectiveTrigger } from "../forms/generators";
import { effectiveStatus } from "../forms/requestsRepository";
import { reminderList } from "../scheduler/jobs/formRequests";
import {
  addDays,
  localDateIn,
  mondayOf,
  safeTimeZone,
  zonedInstant,
} from "../scheduler/zonedTime";

/**
 * PER-221 (C10f): "Expected this week" on the coach web client Overview.
 *
 * Programme work has no dates (product rule), so "this week" is the same
 * rolling week the This week band uses:
 *  - Training: the client's sessions in the last 7 days against the coach's
 *    sessions-per-week target (the band's own figure), and the Next workout
 *    in programme order. "4th of 4 sessions", never a weekday.
 *  - Forms: one row per form. A sent form not answered yet is Outstanding
 *    (Overdue once past its due time, while it can still be answered late).
 *    Otherwise, for a weekly or daily rule: Done when this period's send
 *    (since the rule's latest scheduled time) was answered, else "Not sent
 *    yet" with the next send. Otherwise a form answered in the last 7 days
 *    is Done.
 *
 * Pure: the handler reads, this decides.
 */

export const EXPECTED_DAYS = 7;
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

export type ExpectedWorkoutStatus = "notYet" | "done";

export interface ExpectedWorkoutDTO {
  /** Next in programme order; null with no sequence programme. */
  name: string | null;
  programmeName: string | null;
  /** Sessions in the last 7 days; null when training isn't tracked. */
  done: number | null;
  /** Sessions per week; null with no target (or not tracked). */
  target: number | null;
  status: ExpectedWorkoutStatus;
}

export type ExpectedFormStatus = "outstanding" | "overdue" | "notSent" | "done";

export interface ExpectedFormDTO {
  formId: string;
  title: string;
  status: ExpectedFormStatus;
  /** Outstanding / overdue: when it went out, and when it's due. */
  sentAt: string | null;
  dueAt: string | null;
  /** Outstanding: the next reminder still to go out. */
  reminderAt: string | null;
  /** Not sent yet: when the rule next sends it. */
  nextSendAt: string | null;
  /** Done: when it was answered. */
  doneAt: string | null;
}

export interface ExpectedWeekDTO {
  workout: ExpectedWorkoutDTO | null;
  forms: ExpectedFormDTO[];
  asOf: string;
}

/** The open request behind a form's `pendingRequestId`. */
export interface PendingRequestRow {
  id: string;
  scheduleId: string | null;
  status: string;
  sentAt: Date;
  dueAt: Date | null;
  remindersSent: number;
}

export interface NextWorkout {
  workoutName: string;
  programmeName: string;
}

/**
 * The training row. Tracked with a target: "Nth of M sessions", Done once
 * the week's target is met. Not tracked (or no target): the Next workout
 * alone. Neither a target nor a Next workout: no row.
 */
export function workoutModel(
  training: TrainingAdherence | null,
  next: NextWorkout | null,
): ExpectedWorkoutDTO | null {
  const target = training?.target ?? null;
  if (target === null && !next) return null;
  const done = training ? training.done : null;
  const met = target !== null && done !== null && done >= target;
  return {
    // A met week reads "Training · Done", not a workout that isn't done.
    name: met ? null : (next?.workoutName ?? null),
    programmeName: met ? null : (next?.programmeName ?? null),
    done,
    target,
    status: met ? "done" : "notYet",
  };
}

/**
 * The next instant a weekly or daily rule sends, in the athlete's zone (the
 * scheduler sends at their local time). Null for any other trigger.
 */
export function nextSendAt(
  trigger: string,
  rule: { weekday: number | null; timeLocal: string | null },
  tz: string,
  now: Date,
): Date | null {
  return sendTimes(trigger, rule, tz, now)?.next ?? null;
}

/**
 * The period a weekly or daily rule is in: when it last sent (or should
 * have, at or before `now`) and when it next sends. Null for any other
 * trigger.
 */
export function sendTimes(
  trigger: string,
  rule: { weekday: number | null; timeLocal: string | null },
  tz: string,
  now: Date,
): { last: Date; next: Date } | null {
  if (!rule.timeLocal) return null;
  const zone = safeTimeZone(tz);
  const today = localDateIn(now, zone);
  let date: string;
  let step: number;
  if (trigger === "daily") {
    date = today;
    step = 1;
  } else if (trigger === "weekly" && rule.weekday) {
    date = addDays(mondayOf(today), rule.weekday - 1);
    step = 7;
  } else {
    return null;
  }
  const at = zonedInstant(date, rule.timeLocal, zone);
  return at <= now
    ? {
        last: at,
        next: zonedInstant(addDays(date, step), rule.timeLocal, zone),
      }
    : {
        last: zonedInstant(addDays(date, -step), rule.timeLocal, zone),
        next: at,
      };
}

/** This client's rule: the per-client override wins (C10j). */
function effectiveRule(rule: ClientFormRuleDTO) {
  const o = rule.override;
  return {
    trigger: effectiveTrigger({ trigger: rule.trigger }, o),
    weekday: typeof o?.weekday === "number" ? o.weekday : rule.weekday,
    timeLocal: typeof o?.timeLocal === "string" ? o.timeLocal : rule.timeLocal,
    reminders: reminderList(
      Array.isArray(o?.reminders) ? o.reminders : rule.reminders,
    ),
  };
}

const running = (r: ClientFormRuleDTO) =>
  r.status === "active" &&
  (r.clientStatus === null || r.clientStatus === "active");

/** The next reminder not yet sent whose time is still ahead. */
export function nextReminderAt(
  request: Pick<PendingRequestRow, "sentAt" | "remindersSent">,
  reminders: { afterHours: number }[],
  now: Date,
): Date | null {
  for (let i = request.remindersSent; i < reminders.length; i += 1) {
    const at = new Date(
      request.sentAt.getTime() + reminders[i]!.afterHours * HOUR_MS,
    );
    if (at > now) return at;
  }
  return null;
}

const iso = (d: Date | null) => (d ? d.toISOString() : null);

function formRow(
  form: ClientFormDTO,
  pending: PendingRequestRow | undefined,
  tz: string,
  now: Date,
): ExpectedFormDTO | null {
  const base = {
    formId: form.form.id,
    title: form.form.title,
    sentAt: null,
    dueAt: null,
    reminderAt: null,
    nextSendAt: null,
    doneAt: null,
  };
  // Inspector Brad, #634: an older request still answerable late (with no
  // due time, forever) stays the form's pending one. Once a later send was
  // answered, that answer wins: the old request doesn't make it Overdue.
  // Only an overdue one: a request still on time (say from another rule,
  // like on_join) stays Outstanding.
  const superseded =
    pending !== undefined &&
    effectiveStatus(pending, now) === "missed" &&
    supersededByAnswer(form, pending);
  if (pending && !superseded) {
    const overdue = effectiveStatus(pending, now) === "missed";
    const rule = form.rules.find((r) => r.scheduleId === pending.scheduleId);
    const reminderAt =
      !overdue && rule && running(rule)
        ? nextReminderAt(pending, effectiveRule(rule).reminders, now)
        : null;
    return {
      ...base,
      status: overdue ? "overdue" : "outstanding",
      sentAt: pending.sentAt.toISOString(),
      dueAt: iso(pending.dueAt),
      reminderAt: iso(reminderAt),
    };
  }
  const done = { ...base, status: "done" as const, doneAt: form.lastDoneAt };
  if (form.form.archivedAt === null) {
    const horizon = now.getTime() + EXPECTED_DAYS * DAY_MS;
    let next: Date | null = null;
    // The current period starts at the latest scheduled send of any rule.
    let periodStart: Date | null = null;
    for (const rule of form.rules.filter(running)) {
      const r = effectiveRule(rule);
      const times = sendTimes(r.trigger, r, tz, now);
      if (!times) continue;
      if (!periodStart || times.last > periodStart) periodStart = times.last;
      if (times.next.getTime() <= horizon && (!next || times.next < next)) {
        next = times.next;
      }
    }
    if (next) {
      // Inspector Brad, #634: a repeating form answered after this period's
      // send is Done; "Not sent yet" only when nothing has gone out this
      // period, or what went out has no answer (and isn't open any more).
      if (answeredThisPeriod(form, periodStart!)) return done;
      return { ...base, status: "notSent", nextSendAt: iso(next) };
    }
  }
  if (
    form.lastDoneAt &&
    Date.parse(form.lastDoneAt) > now.getTime() - EXPECTED_DAYS * DAY_MS
  ) {
    return done;
  }
  return null;
}

/** The open request is older than the latest send, which was answered. */
function supersededByAnswer(
  form: ClientFormDTO,
  pending: PendingRequestRow,
): boolean {
  if (!form.lastSentAt || !form.lastDoneAt) return false;
  const latest = Date.parse(form.lastSentAt);
  return (
    pending.sentAt.getTime() < latest && Date.parse(form.lastDoneAt) >= latest
  );
}

/** The latest send is in the current period and was answered after it. */
function answeredThisPeriod(form: ClientFormDTO, periodStart: Date): boolean {
  if (!form.lastSentAt || !form.lastDoneAt) return false;
  const sent = Date.parse(form.lastSentAt);
  return sent >= periodStart.getTime() && Date.parse(form.lastDoneAt) >= sent;
}

const ORDER: Record<ExpectedFormStatus, number> = {
  overdue: 0,
  outstanding: 0,
  notSent: 1,
  done: 2,
};

/** Open first (oldest sent first), then the next sends, then done. */
function compareForms(a: ExpectedFormDTO, b: ExpectedFormDTO): number {
  if (ORDER[a.status] !== ORDER[b.status]) {
    return ORDER[a.status] - ORDER[b.status];
  }
  if (a.status === "notSent") return a.nextSendAt!.localeCompare(b.nextSendAt!);
  if (a.status === "done") return b.doneAt!.localeCompare(a.doneAt!);
  return a.sentAt!.localeCompare(b.sentAt!);
}

export function expectedWeekModel(input: {
  training: TrainingAdherence | null;
  next: NextWorkout | null;
  forms: ClientFormDTO[];
  pending: Map<string, PendingRequestRow>;
  timeZone: string;
  now: Date;
}): ExpectedWeekDTO {
  const forms: ExpectedFormDTO[] = [];
  for (const form of input.forms) {
    const pending = form.pendingRequestId
      ? input.pending.get(form.pendingRequestId)
      : undefined;
    const row = formRow(form, pending, input.timeZone, input.now);
    if (row) forms.push(row);
  }
  return {
    workout: workoutModel(input.training, input.next),
    forms: forms.sort(compareForms),
    asOf: input.now.toISOString(),
  };
}
