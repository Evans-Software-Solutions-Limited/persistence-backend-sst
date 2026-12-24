import { t } from "@persistence/i18n";
import { weekday } from "./sections/lib";
import type { TrainingWeek } from "./sections/types";

/**
 * PER-202 (C8a): the days behind the expanded row's THIS WEEK strip, Monday
 * to Sunday of the client's current week. Read from the same `training-week`
 * endpoint as the client's Overview (PER-159), which covers the client's
 * last 7 local days, so every day of this week up to today is in it. It
 * shows what was logged; it is not an adherence figure.
 */

export type RowDayState = "done" | "record" | "rest" | "upcoming";

export interface RowDay {
  date: string;
  /** "Mon". */
  day: string;
  state: RowDayState;
  /** "Upper A", "Upper A +1", "Rest", or "" for a day still to come. */
  label: string;
}

/** `YYYY-MM-DD` plus `n` days, with no time-zone shift. */
function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + n)).toISOString().slice(0, 10);
}

/** Monday to Sunday of the week holding `week.to` (the client's today). */
export function rowWeekDays(week: TrainingWeek): RowDay[] {
  const [y, m, d] = week.to.split("-").map(Number);
  const dow = new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay();
  const monday = addDays(week.to, -((dow + 6) % 7));
  const byDate = new Map(week.days.map((day) => [day.date, day]));
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(monday, i);
    const day = byDate.get(date);
    if (date > week.to) {
      return { date, day: weekday(date), state: "upcoming", label: "" };
    }
    const sessions = day?.sessions ?? [];
    if (sessions.length === 0) {
      return {
        date,
        day: weekday(date),
        state: "rest",
        label: t("webCoach:clients.rest"),
      };
    }
    const more = sessions.length > 1 ? ` +${sessions.length - 1}` : "";
    return {
      date,
      day: weekday(date),
      state: day?.record ? "record" : "done",
      label: `${sessions[0]!.name}${more}`,
    };
  });
}
