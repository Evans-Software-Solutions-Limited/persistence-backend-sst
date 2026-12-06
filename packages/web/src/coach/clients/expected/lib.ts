import { dayTime, shortDate } from "../../lib/forms";
import type { ExpectedForm, ExpectedWorkout } from "../sections/types";

/**
 * PER-221 (C10f): the words on each "Expected this week" row. Programme
 * work has no dates (product rule), so the workout row never names a day:
 * the canvas's "Thu · 4th of 4 sessions" reads "4th of 4 sessions".
 */

export type ExpectedTone = "idle" | "warn" | "ok";

export interface ExpectedRow {
  key: string;
  kind: "workout" | "form";
  title: string;
  line: string;
  status: { label: string; tone: ExpectedTone };
}

/** 1 → "1st", 2 → "2nd", 11 → "11th", 23 → "23rd". */
export function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  const suffix = teen
    ? "th"
    : (({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ??
      "th");
  return `${n}${suffix}`;
}

const sessions = (n: number) => (n === 1 ? "session" : "sessions");

/** "4th of 4 sessions"; a met week "4 of 4 sessions". */
export function workoutLine(w: ExpectedWorkout): string {
  if (w.target !== null && w.done !== null) {
    return w.status === "done"
      ? `${w.done} of ${w.target} ${sessions(w.target)}`
      : `${ordinal(w.done + 1)} of ${w.target} ${sessions(w.target)}`;
  }
  const parts = [w.programmeName];
  if (w.done !== null) {
    parts.push(`${w.done} ${sessions(w.done)} in the last 7 days`);
  }
  return parts.filter(Boolean).join(" · ");
}

export function workoutRow(w: ExpectedWorkout): ExpectedRow {
  return {
    key: "workout",
    kind: "workout",
    title: w.name ?? "Training",
    line: workoutLine(w),
    status:
      w.status === "done"
        ? { label: "Done", tone: "ok" }
        : { label: "Not yet", tone: "idle" },
  };
}

/** "Sent Sat 1 Nov · reminder Mon 09:00", "Next Sun 09:00", "Sun 10:14". */
export function formLine(f: ExpectedForm): string {
  switch (f.status) {
    case "outstanding":
    case "overdue": {
      const sent = f.sentAt ? `Sent ${shortDate(f.sentAt)}` : "";
      const then = f.reminderAt
        ? `reminder ${dayTime(f.reminderAt)}`
        : f.dueAt
          ? `due ${dayTime(f.dueAt)}`
          : "";
      return [sent, then].filter(Boolean).join(" · ");
    }
    case "notSent":
      return f.nextSendAt ? `Next ${dayTime(f.nextSendAt)}` : "";
    case "done":
      return f.doneAt ? dayTime(f.doneAt) : "";
  }
}

const FORM_STATUS: Record<
  ExpectedForm["status"],
  { label: string; tone: ExpectedTone }
> = {
  outstanding: { label: "Outstanding", tone: "warn" },
  overdue: { label: "Overdue", tone: "warn" },
  notSent: { label: "Not sent yet", tone: "idle" },
  done: { label: "Done", tone: "ok" },
};

export function formRow(f: ExpectedForm): ExpectedRow {
  return {
    key: `form-${f.formId}`,
    kind: "form",
    title: f.title,
    line: formLine(f),
    status: FORM_STATUS[f.status],
  };
}

/** The workout first, then the forms in the server's order. */
export function expectedRows(week: {
  workout: ExpectedWorkout | null;
  forms: ExpectedForm[];
}): ExpectedRow[] {
  return [
    ...(week.workout ? [workoutRow(week.workout)] : []),
    ...week.forms.map(formRow),
  ];
}
