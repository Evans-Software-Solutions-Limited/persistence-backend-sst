import { currentLanguage, t } from "@persistence/i18n";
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

/** "4th" in English, "4." in German. */
const position = (n: number) =>
  currentLanguage() === "en" ? ordinal(n) : `${n}.`;

/** "4th of 4 sessions"; a met week "4 of 4 sessions". */
export function workoutLine(w: ExpectedWorkout): string {
  if (w.target !== null && w.done !== null) {
    return w.status === "done"
      ? t("webCoach:expected.doneOf", { done: w.done, count: w.target })
      : t("webCoach:expected.nthOf", {
          nth: position(w.done + 1),
          count: w.target,
        });
  }
  const parts = [w.programmeName];
  if (w.done !== null) {
    parts.push(t("webCoach:expected.lastSeven", { count: w.done }));
  }
  return parts.filter(Boolean).join(" · ");
}

export function workoutRow(w: ExpectedWorkout): ExpectedRow {
  return {
    key: "workout",
    kind: "workout",
    title: w.name ?? t("webCoach:say.training"),
    line: workoutLine(w),
    status:
      w.status === "done"
        ? { label: t("webCoach:say.done"), tone: "ok" }
        : { label: t("webCoach:expected.notYet"), tone: "idle" },
  };
}

/** "Sent Sat 1 Nov · reminder Mon 09:00", "Next Sun 09:00", "Sun 10:14". */
export function formLine(f: ExpectedForm): string {
  switch (f.status) {
    case "outstanding":
    case "overdue": {
      const sent = f.sentAt
        ? t("webCoach:expected.sent", { date: shortDate(f.sentAt) })
        : "";
      const then = f.reminderAt
        ? t("webCoach:expected.reminder", { time: dayTime(f.reminderAt) })
        : f.dueAt
          ? t("webCoach:expected.due", { time: dayTime(f.dueAt) })
          : "";
      return [sent, then].filter(Boolean).join(" · ");
    }
    case "notSent":
      return f.nextSendAt
        ? t("webCoach:expected.next", { time: dayTime(f.nextSendAt) })
        : "";
    case "done":
      return f.doneAt ? dayTime(f.doneAt) : "";
  }
}

const FORM_STATUS = {
  outstanding: { labelKey: "webCoach:expected.outstanding", tone: "warn" },
  overdue: { labelKey: "webCoach:expected.overdue", tone: "warn" },
  notSent: { labelKey: "webCoach:expected.notSent", tone: "idle" },
  done: { labelKey: "webCoach:say.done", tone: "ok" },
} as const satisfies Record<
  ExpectedForm["status"],
  { labelKey: string; tone: ExpectedTone }
>;

export function formRow(f: ExpectedForm): ExpectedRow {
  const { labelKey, tone } = FORM_STATUS[f.status];
  return {
    key: `form-${f.formId}`,
    kind: "form",
    title: f.title,
    line: formLine(f),
    status: { label: t(labelKey), tone },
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
