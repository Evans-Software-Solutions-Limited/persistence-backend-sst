import { FrameSection } from "../frame";
import {
  changeText,
  dayLabel,
  dayMonth,
  hours,
  minutes,
  recordValue,
  sessionsLine,
  volume,
} from "./lib";
import { SectionLine, Stat, WeekStrip, type SectionState } from "./parts";
import { stateLine } from "./stateLine";
import type { ClientDetailSlice, CoachChanges, TrainingWeek } from "./types";

/**
 * PER-159: the C3.1 Training tab sections on the web (C3.1a / K3a), each
 * filling a PER-151 slot: Last 7 days, Records and Coach changes. Pure.
 */

interface Common {
  clientFirst: string;
}

/** Last 7 days: the week strip, each workout, then sessions, volume, time. */
export function LastSevenDaysSection({
  state,
  clientFirst,
}: Common & { state: SectionState<TrainingWeek> }) {
  const line = stateLine(state, { what: "training", clientFirst });
  if (line || state.kind !== "ready")
    return (
      <FrameSection id="last-7-days" title="Last 7 days">
        {line}
      </FrameSection>
    );
  const week = state.data;
  const sessions = sessionsLine(week);
  return (
    <FrameSection id="last-7-days" title="Last 7 days">
      {week.totals.workouts === 0 ? (
        <SectionLine>
          No workouts from {clientFirst} in the last 7 days.
        </SectionLine>
      ) : (
        <>
          <WeekStrip week={week} />
          {week.sessions.map((s) => (
            <div key={s.id} className="row">
              <span className="tx">
                <span className="n">
                  {dayLabel(s.date)} · {s.name}
                </span>
                <span className="s">
                  {minutes(s.durationSeconds)} · {volume(s.volumeKg)} · {s.sets}{" "}
                  {s.sets === 1 ? "set" : "sets"}
                </span>
              </span>
              {s.record ? (
                <span className="pl gold">Record</span>
              ) : (
                <span className="pl ok">Done</span>
              )}
            </div>
          ))}
        </>
      )}
      <div className="strip" style={{ margin: "8px 0" }}>
        <Stat value={sessions.value} of={sessions.of} label="Sessions" />
        <Stat value={volume(week.totals.volumeKg)} label="Volume" />
        <Stat value={hours(week.totals.durationSeconds)} label="Time" />
      </div>
    </FrameSection>
  );
}

/** Records: the client's recent personal records, newest first. */
export function RecordsSection({
  state,
  clientFirst,
}: Common & { state: SectionState<ClientDetailSlice["prs"]> }) {
  const line = stateLine(state, { what: "records", clientFirst });
  return (
    <FrameSection id="records" title="Records">
      {line ??
        (state.kind === "ready" &&
          (state.data.length === 0 ? (
            <SectionLine>No records from {clientFirst} yet.</SectionLine>
          ) : (
            state.data.map((r, i) => (
              <div key={`${r.exerciseName}-${r.type}-${i}`} className="row">
                <span className="tx">
                  <span className="n">{r.exerciseName}</span>
                </span>
                <span className="gold" style={{ fontWeight: 600 }}>
                  {recordValue(r.type, r.value)}
                </span>
                {r.achievedAt && (
                  <span className="sub">{dayMonth(r.achievedAt)}</span>
                )}
              </div>
            ))
          )))}
    </FrameSection>
  );
}

/** Coach changes: what this coach changed in the client's training. */
export function CoachChangesSection({
  state,
  clientFirst,
}: Common & { state: SectionState<CoachChanges> }) {
  const line = stateLine(state, { what: "coach changes", clientFirst });
  return (
    <FrameSection id="coach-changes" title="Coach changes">
      {line ??
        (state.kind === "ready" &&
          (state.data.changes.length === 0 ? (
            <SectionLine>
              {`You haven't changed ${clientFirst}'s training yet.`}
            </SectionLine>
          ) : (
            state.data.changes.map((c, i) => (
              <div key={`${c.at}-${i}`} className="row">
                <span className="tx">
                  <span className="n">{changeText(c)}</span>
                </span>
                <span className="sub">{dayMonth(c.at)}</span>
              </div>
            ))
          )))}
    </FrameSection>
  );
}
