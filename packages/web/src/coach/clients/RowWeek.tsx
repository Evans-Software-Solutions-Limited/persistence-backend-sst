import { useQuery } from "@tanstack/react-query";
import { COACH_NETWORK_MODE } from "../hooks/coachQueries";
import { IconCheck, IconTrophy } from "../ui/icons";
import { sectionKeys, useSectionsApi } from "./sections/api";
import { weekday } from "./sections/lib";
import type { TrainingWeek } from "./sections/types";

/**
 * PER-202 (C8a): the expanded row's THIS WEEK strip — a circle per day,
 * Monday to Sunday of the client's current week: a green tick for a trained
 * day, a gold trophy for a day with a record, a dash for a rest day, and an
 * empty circle for a day still to come. The workout's name sits under it.
 *
 * Read from the same `training-week` endpoint as the client's Overview
 * (PER-159), which covers the client's last 7 local days, so every day of
 * this week up to today is in it. It shows what was logged; it is not an
 * adherence figure.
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
      return { date, day: weekday(date), state: "rest", label: "Rest" };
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

const STATE_WORDS: Record<RowDayState, string> = {
  done: "trained",
  record: "trained, new record",
  rest: "rest",
  upcoming: "to come",
};

export function RowWeek({
  days,
  status,
}: {
  days: RowDay[] | null;
  /** The line shown instead of the strip (loading or failed). */
  status?: string;
}) {
  return (
    <section className="rw" aria-labelledby="row-week-h" data-slot="row-week">
      <h3 id="row-week-h" className="eb">
        This week
      </h3>
      {days === null ? (
        <p className="hint">{status ?? "Loading…"}</p>
      ) : (
        <ol className="rw-days">
          {days.map((d) => (
            <li
              key={d.date}
              data-state={d.state}
              aria-label={
                d.state === "done" || d.state === "record"
                  ? `${d.day}: ${d.label}, ${STATE_WORDS[d.state]}`
                  : `${d.day}: ${STATE_WORDS[d.state]}`
              }
            >
              <span className="rw-d" aria-hidden="true">
                {d.day}
              </span>
              <span className="rw-c" aria-hidden="true">
                {d.state === "done" && <IconCheck size={16} />}
                {d.state === "record" && <IconTrophy size={16} />}
                {d.state === "rest" && "–"}
              </span>
              <span className="rw-n" aria-hidden="true">
                {d.label}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** Reads the client's training week for the open row only. */
export function RowWeekContainer({ clientId }: { clientId: string }) {
  const api = useSectionsApi();
  const q = useQuery({
    queryKey: sectionKeys.trainingWeek(clientId),
    queryFn: () => api.trainingWeek(clientId),
    networkMode: COACH_NETWORK_MODE,
    retry: false,
  });
  return (
    <RowWeek
      days={q.data ? rowWeekDays(q.data) : null}
      status={q.isError ? "Couldn’t load this week." : undefined}
    />
  );
}
