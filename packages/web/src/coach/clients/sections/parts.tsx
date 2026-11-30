import type { ReactNode } from "react";
import type { TrainingWeek } from "./types";
import { stripRecord, weekday } from "./lib";

/**
 * PER-159: what a section shows. `off` is its C3.9 switch; `error` covers a
 * failed or offline read (the web keeps no offline copy).
 */
export type SectionState<T> =
  | { kind: "loading" }
  | { kind: "off" }
  | { kind: "error"; offline: boolean; retry: () => void }
  | { kind: "ready"; data: T };

/** A section's one-line state: loading, switched off, failed, empty. */
export function SectionLine({
  children,
  action,
}: {
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <p className="hint" style={{ margin: "2px 0 6px" }}>
      {children}
      {action && <> {action}</>}
    </p>
  );
}

/** A stat strip cell: "18.6 t" over "VOLUME". */
export function Stat({
  value,
  of,
  label,
}: {
  value: string;
  of?: string | null;
  label: string;
}) {
  return (
    <div>
      <b>
        {value}
        {of != null && <i>/{of}</i>}
      </b>
      <span>{label}</span>
    </div>
  );
}

/**
 * The 7-day strip (C3a, C3.1a): each day's weekday, its workouts (or
 * "Rest") and its record in gold.
 */
export function WeekStrip({ week }: { week: TrainingWeek }) {
  return (
    <ol className="wk7" aria-label="Last 7 days">
      {week.days.map((d) => (
        <li key={d.date} data-trained={d.sessions.length > 0}>
          <span className="wk7-d">{weekday(d.date)}</span>
          <span className="wk7-n">
            {d.sessions.length > 0
              ? d.sessions.map((s) => s.name).join(", ")
              : "Rest"}
          </span>
          {d.record && (
            <span className="wk7-r gold">{stripRecord(d.record)}</span>
          )}
        </li>
      ))}
    </ol>
  );
}
