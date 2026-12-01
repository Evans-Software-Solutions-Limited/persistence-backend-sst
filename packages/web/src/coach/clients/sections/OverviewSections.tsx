import { Link } from "react-router";
import type { FormResponse } from "../../api/types";
import { compareRows, shortDate } from "../../lib/forms";
import { PhotoTile } from "../../photos/PhotosTab";
import { dateLabel, photoFor } from "../../photos/lib";
import { POSES, POSE_LABEL, type ClientPhotoSet } from "../../photos/types";
import { FrameSection, type SectionLink } from "../frame";
import {
  bodyView,
  habitTarget,
  hours,
  monthOf,
  num,
  sessionsLine,
  signed,
  volume,
} from "./lib";
import { SectionLine, Stat, WeekStrip, type SectionState } from "./parts";
import { stateLine } from "./stateLine";
import type {
  BodyTrendPoint,
  ClientDetailSlice,
  HabitsWeek,
  TrainingWeek,
} from "./types";

/**
 * PER-159: the C3 Overview sections on the web (K2a / C3a), each filling a
 * PER-151 slot: Training · last 7 days, Body, Habits · 7 days, Coach notes,
 * Latest check-in and Progress photos. Pure: the container reads and passes
 * each section's state.
 */

interface Common {
  clientFirst: string;
}

/** Training · last 7 days: sessions, the week strip, volume, time, PRs. */
export function OverviewTrainingSection({
  state,
  clientFirst,
  link,
}: Common & { state: SectionState<TrainingWeek>; link: SectionLink }) {
  const line = stateLine(state, { what: "training", clientFirst });
  return (
    <FrameSection id="last-7-days" title="Training · last 7 days" link={link}>
      {line ??
        (state.kind === "ready" && (
          <TrainingWeekBody week={state.data} clientFirst={clientFirst} />
        ))}
    </FrameSection>
  );
}

function TrainingWeekBody({
  week,
  clientFirst,
}: {
  week: TrainingWeek;
  clientFirst: string;
}) {
  const sessions = sessionsLine(week);
  if (week.totals.workouts === 0)
    return (
      <SectionLine>
        No workouts from {clientFirst} in the last 7 days
        {sessions.of != null ? ` (target ${sessions.of} a week)` : ""}.
      </SectionLine>
    );
  return (
    <>
      <WeekStrip week={week} />
      <div className="strip" style={{ margin: "8px 0" }}>
        <Stat value={sessions.value} of={sessions.of} label="Sessions" />
        <Stat value={volume(week.totals.volumeKg)} label="Volume" />
        <Stat value={hours(week.totals.durationSeconds)} label="Time" />
        <Stat value={String(week.prs)} label={week.prs === 1 ? "PR" : "PRs"} />
      </div>
    </>
  );
}

/** Body: the latest weight and its week change, body fat, the goal target. */
export function BodySection({
  state,
  clientFirst,
}: Common & {
  state: SectionState<{
    goal: ClientDetailSlice["goal"];
    trend: BodyTrendPoint[];
  }>;
}) {
  const line = stateLine(state, { what: "body data", clientFirst });
  if (line || state.kind !== "ready")
    return (
      <FrameSection id="body" title="Body">
        {line}
      </FrameSection>
    );
  const b = bodyView(state.data.goal, state.data.trend);
  return (
    <FrameSection id="body" title="Body">
      {b.weightKg == null ? (
        <SectionLine>No weigh-ins from {clientFirst} yet.</SectionLine>
      ) : (
        <>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
            <span className="big-num">{num(b.weightKg)}</span>
            <span className="sub">kg</span>
            {b.weekChangeKg != null && (
              <span className="sub">{signed(b.weekChangeKg)} this week</span>
            )}
          </div>
          {b.bodyFat != null && (
            <div className="row">
              <span className="tx n">Body fat</span>
              <span className="sub">{num(b.bodyFat)} %</span>
            </div>
          )}
          {b.targetKg != null && (
            <div className="row">
              <span className="tx n">Target</span>
              <span className="sub">
                {num(b.targetKg)} kg
                {b.targetDate ? ` by ${monthOf(b.targetDate)}` : ""}
              </span>
            </div>
          )}
        </>
      )}
    </FrameSection>
  );
}

/** Habits · 7 days: each habit, its target and the days done of 7. */
export function HabitsSection({
  state,
  clientFirst,
  settingsHref,
}: Common & { state: SectionState<HabitsWeek>; settingsHref: string }) {
  const line = stateLine(state, {
    what: "habits",
    clientFirst,
    off: `Habits are switched off for ${clientFirst}.`,
    settingsHref,
  });
  return (
    <FrameSection id="habits" title="Habits · 7 days">
      {line ??
        (state.kind === "ready" &&
          (state.data.habits.length === 0 ? (
            <SectionLine>{clientFirst} has no habits set.</SectionLine>
          ) : (
            state.data.habits.map((h) => {
              const target = habitTarget(h);
              return (
                <div key={h.goalId} className="row">
                  <span className="tx">
                    <span className="n">
                      {h.label}
                      {target && <span className="sub"> {target}</span>}
                    </span>
                  </span>
                  <span className="sub" aria-label={`${h.daysDone} of 7 days`}>
                    {h.daysDone} / 7
                  </span>
                </div>
              );
            })
          )))}
    </FrameSection>
  );
}

/** Coach notes: this coach's latest notes (private to them). */
export function NotesSection({
  state,
  clientFirst,
}: Common & { state: SectionState<ClientDetailSlice["notes"]> }) {
  const line = stateLine(state, { what: "notes", clientFirst });
  return (
    <FrameSection id="notes" title="Coach notes">
      {line ??
        (state.kind === "ready" &&
          (state.data.length === 0 ? (
            <SectionLine>No notes on {clientFirst} yet.</SectionLine>
          ) : (
            state.data.slice(0, 2).map((n) => (
              <p
                key={n.id}
                className="sub"
                style={{ margin: "4px 0 8px", color: "var(--ink-2)" }}
              >
                {n.content}
              </p>
            ))
          )))}
    </FrameSection>
  );
}

/** Latest check-in: the newest response's first answers, with Review. */
export function CheckInSection({
  state,
  clientFirst,
  link,
  settingsHref,
}: Common & {
  state: SectionState<FormResponse[]>;
  link: SectionLink;
  settingsHref: string;
}) {
  const line = stateLine(state, {
    what: "check-ins",
    clientFirst,
    off: `Check-ins are switched off for ${clientFirst}.`,
    settingsHref,
  });
  if (line || state.kind !== "ready")
    return (
      <FrameSection id="check-in" title="Latest check-in" link={link}>
        {line}
      </FrameSection>
    );
  const history = [...state.data].sort((a, b) =>
    b.submittedAt.localeCompare(a.submittedAt),
  );
  const latest = history[0];
  if (!latest)
    return (
      <FrameSection id="check-in" title="Latest check-in" link={link}>
        <SectionLine>No check-ins from {clientFirst} yet.</SectionLine>
      </FrameSection>
    );
  const earlier =
    history.find(
      (r) => r.formId === latest.formId && r.submittedAt < latest.submittedAt,
    ) ?? null;
  const rows = compareRows(latest, earlier)
    .filter((r) => r.now)
    .slice(0, 4);
  return (
    <FrameSection id="check-in" title="Latest check-in" link={link}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span className="sub" style={{ flex: 1 }}>
          {latest.title} · {shortDate(latest.submittedAt)}
        </span>
        {!latest.reviewedAt && <span className="pl plV">New</span>}
      </div>
      {rows.map(({ q, now, trend }) => (
        <div key={q.id} className="row">
          <span className="tx n">{q.prompt}</span>
          <span className="sub">
            {now}
            {trend && (
              <>
                {" "}
                <span aria-hidden="true">{trend === "up" ? "↑" : "↓"}</span>
                <span className="sr-only">
                  {trend === "up" ? "up" : "down"} from before
                </span>
              </>
            )}
          </span>
        </div>
      ))}
      <Link className="btn v sm" to={link.to} style={{ marginTop: 10 }}>
        Review check-in
      </Link>
    </FrameSection>
  );
}

/** Why the server won't show the photos, as the Photos tab words it. */
export type PhotosRefusal = "photos_off" | "not_shared" | "ended";

/** Progress photos: the latest set's front, side and back, with Compare. */
export function PhotosSection({
  state,
  clientFirst,
  link,
  settingsHref,
  refusal,
}: Common & {
  state: SectionState<ClientPhotoSet[]>;
  link: SectionLink;
  settingsHref: string;
  refusal: PhotosRefusal | null;
}) {
  const latest = state.kind === "ready" ? state.data[0] : undefined;
  const title = latest
    ? `Progress photos · ${dateLabel(latest.takenOn)}`
    : "Progress photos";
  const refused =
    refusal === "not_shared"
      ? `${clientFirst} hasn't shared progress photos with you.`
      : refusal === "ended"
        ? `Coaching with ${clientFirst} has ended.`
        : null;
  const line =
    refused != null ? (
      <SectionLine>{refused}</SectionLine>
    ) : (
      stateLine(state, {
        what: "photos",
        clientFirst,
        off: `Progress photos are switched off for ${clientFirst}.`,
        settingsHref,
      })
    );
  return (
    <FrameSection id="photos" title={title} link={link}>
      {line ??
        (latest ? (
          <div style={{ display: "flex", gap: 8, margin: "6px 0 8px" }}>
            {POSES.map((pose) => (
              <PhotoTile
                key={pose}
                photo={photoFor(latest, pose)}
                label={POSE_LABEL[pose]}
                width="33%"
                height={120}
                radius={8}
              />
            ))}
          </div>
        ) : (
          <SectionLine>No progress photos from {clientFirst} yet.</SectionLine>
        ))}
    </FrameSection>
  );
}
