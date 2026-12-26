import { useId, useState } from "react";
import { Link } from "react-router";
import { useT } from "@/lib/useT";
import { IconChevron } from "../../ui/icons";
import { FrameSection } from "../frame";
import {
  changeText,
  changeWhen,
  type ChangeProgramme,
  dayLabel,
  dayMonth,
  hours,
  minutes,
  recordValue,
  sessionsLine,
  volume,
  volumeParts,
} from "./lib";
import { BigFigure, DayDots } from "./OverviewSections";
import { SectionLine, type SectionState } from "./parts";
import { stateLine } from "./stateLine";
import type { WorkoutLink } from "../workout/openClientWorkout";
import "../workout/clientWorkout.css";
import type { ClientDetailSlice, CoachChanges, TrainingWeek } from "./types";

/**
 * PER-159: the C3.1 Training tab sections on the web (C3.1a / K3a), each
 * filling a PER-151 slot: Last 7 days, Records and Coach changes.
 * PER-204 matches them to K3a: headline numbers, day circles and plain
 * session rows with a PR pill; coach changes as "Wk 6 · …" lines.
 */

interface Common {
  clientFirst: string;
}

/**
 * Last 7 days (K3a): "4/4 · 18.6 t · 4:05 h", the M–S circles (violet
 * trained, gold a record), then each workout, newest first: "Fri 24 ·
 * Lower B · 58 min · 5.1 t" and a PR pill on a session with a record.
 */
export function LastSevenDaysSection({
  state,
  clientFirst,
  linkFor,
}: Common & {
  state: SectionState<TrainingWeek>;
  /** PER-262: each finished workout opens (C13h). */
  linkFor: (session: TrainingWeek["sessions"][number]) => WorkoutLink;
}) {
  const t = useT();
  const line = stateLine(state, { what: "training", clientFirst });
  if (line || state.kind !== "ready")
    return (
      <FrameSection
        id="last-7-days"
        title={t("webCoach:trainingSection.last7Days")}
      >
        {line}
      </FrameSection>
    );
  const week = state.data;
  if (week.totals.workouts === 0)
    return (
      <FrameSection
        id="last-7-days"
        title={t("webCoach:trainingSection.last7Days")}
      >
        <SectionLine>
          {t("webCoach:overview.noWorkouts", { name: clientFirst })}
        </SectionLine>
      </FrameSection>
    );
  const sessions = sessionsLine(week);
  const vol = volumeParts(week.totals.volumeKg);
  const time = hours(week.totals.durationSeconds).replace(/ h$/, "");
  return (
    <FrameSection
      id="last-7-days"
      title={t("webCoach:trainingSection.last7Days")}
    >
      <div className="ov-figs t7-figs">
        <BigFigure
          value={sessions.value}
          unit={sessions.of != null ? `/${sessions.of}` : ""}
          label={
            sessions.of != null
              ? t("webCoach:overview.ofSessions", {
                  done: sessions.value,
                  count: week.sessionsTarget!,
                })
              : t("webCoach:overview.sessions", { count: week.totals.workouts })
          }
        />
        <BigFigure
          value={vol.value}
          unit={vol.unit}
          label={
            vol.unit === "t"
              ? t("webCoach:overview.tonnesLifted", { value: vol.value })
              : t("webCoach:overview.lifted", {
                  value: vol.value,
                  unit: vol.unit,
                })
          }
        />
        <BigFigure
          value={time}
          unit="h"
          label={t("webCoach:trainingSection.hoursLabel", { time })}
        />
      </div>
      <div className="t7-days">
        <DayDots week={week} />
      </div>
      <ol className="t7-list" aria-label={t("webCoach:say.workouts")}>
        {week.sessions.map((s) => (
          <li key={s.id} className="t7-row link">
            <Link className="cw-open" {...linkFor(s)}>
              <span className="mono t7-d">{dayLabel(s.date)}</span>
              <b className="t7-n">{s.name}</b>
              <span className="t7-s">
                {minutes(s.durationSeconds)} · {volume(s.volumeKg)}
              </span>
              {s.record && (
                <span className="pl gold">
                  {t("webCoach:trainingSection.pr")}
                </span>
              )}
              <IconChevron size={16} />
            </Link>
          </li>
        ))}
      </ol>
    </FrameSection>
  );
}

/** Records: the client's recent personal records, newest first. */
export function RecordsSection({
  state,
  clientFirst,
}: Common & { state: SectionState<ClientDetailSlice["prs"]> }) {
  const t = useT();
  const line = stateLine(state, { what: "records", clientFirst });
  return (
    <FrameSection id="records" title={t("webCoach:trainingSection.records")}>
      {line ??
        (state.kind === "ready" &&
          (state.data.length === 0 ? (
            <SectionLine>
              {t("webCoach:trainingSection.noRecords", { name: clientFirst })}
            </SectionLine>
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

const NO_PROGRAMMES: readonly ChangeProgramme[] = [];

/** K3a shows the three newest changes; "All" opens the rest. */
export const COACH_CHANGES_SHOWN = 3;

/**
 * Coach changes (K3a): what this coach changed in the client's training,
 * newest first, as "Wk 6 · Mobility programme added" for a dated
 * programme, or the day for a sequence one (see {@link changeWhen}).
 * `programmes` are the client's live programmes.
 */
export function CoachChangesSection({
  state,
  clientFirst,
  programmes = NO_PROGRAMMES,
}: Common & {
  state: SectionState<CoachChanges>;
  programmes?: readonly ChangeProgramme[];
}) {
  const t = useT();
  const [all, setAll] = useState(false);
  const headingId = "slot-coach-changes-h";
  const listId = useId();
  const line = stateLine(state, { what: "coach changes", clientFirst });
  const changes = state.kind === "ready" ? state.data.changes : [];
  const more = changes.length > COACH_CHANGES_SHOWN;
  const shown = all ? changes : changes.slice(0, COACH_CHANGES_SHOWN);
  return (
    <section
      className="sec-block"
      aria-labelledby={headingId}
      data-slot="coach-changes"
    >
      <div className="cc-head">
        <h2 id={headingId} className="st" style={{ margin: 0 }}>
          {t("webCoach:trainingSection.coachChanges")}
        </h2>
        {more && (
          <button
            type="button"
            className="lk"
            aria-expanded={all}
            aria-controls={listId}
            onClick={() => setAll((a) => !a)}
          >
            {all
              ? t("webCoach:trainingSection.fewer")
              : t("webCoach:trainingSection.all")}
          </button>
        )}
      </div>
      {line ??
        (changes.length === 0 ? (
          <SectionLine>
            {t("webCoach:trainingSection.noChanges", { name: clientFirst })}
          </SectionLine>
        ) : (
          <ul className="cc-list" id={listId}>
            {shown.map((c, i) => (
              <li key={`${c.at}-${i}`}>
                {changeWhen(c.at, programmes)} · {changeText(c)}
              </li>
            ))}
          </ul>
        ))}
    </section>
  );
}
