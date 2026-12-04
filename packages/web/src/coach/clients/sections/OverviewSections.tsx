import type { ReactNode } from "react";
import { Link } from "react-router";
import type { FormResponse } from "../../api/types";
import { compareRows, shortDate } from "../../lib/forms";
import { PhotoTile } from "../../photos/PhotosTab";
import { dateLabel, photoFor } from "../../photos/lib";
import { POSES, POSE_LABEL, type ClientPhotoSet } from "../../photos/types";
import { FrameSection, type SectionLink } from "../frame";
import {
  overviewProgrammeLine,
  programmeProgress,
  type ClientProgramme,
} from "../programmes";
import {
  bodyView,
  dayMonth,
  habitTarget,
  habitTone,
  monthOf,
  num,
  paceOf,
  sessionsLine,
  signed,
  sparkGeometry,
  volumeParts,
  weekday,
  weekdayLetter,
  weighIns,
} from "./lib";
import { SectionLine, type SectionState } from "./parts";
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

/**
 * Training · last 7 days (K2a): "4/4 sessions · 18.6 t", the M–S days
 * (violet trained, gold a record), then `map`: PER-142's small Worked map
 * with its top three muscles and the gold PR line.
 */
export function OverviewTrainingSection({
  state,
  clientFirst,
  link,
  map,
}: Common & {
  state: SectionState<TrainingWeek>;
  link: SectionLink;
  map?: ReactNode;
}) {
  const line = stateLine(state, { what: "training", clientFirst });
  // The map has its own read and states: it shows unless the week is known
  // to be empty (that line says it all).
  const empty = state.kind === "ready" && state.data.totals.workouts === 0;
  return (
    <FrameSection id="last-7-days" title="Training · last 7 days" link={link}>
      {line ??
        (state.kind === "ready" && (
          <TrainingWeekBody week={state.data} clientFirst={clientFirst} />
        ))}
      {!empty && map}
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
  const vol = volumeParts(week.totals.volumeKg);
  return (
    <>
      <div className="ov-figs">
        <BigFigure
          value={sessions.value}
          unit={sessions.of != null ? `/${sessions.of} sessions` : "sessions"}
          label={
            sessions.of != null
              ? `${sessions.value} of ${sessions.of} sessions`
              : `${sessions.value} sessions`
          }
        />
        <BigFigure
          value={vol.value}
          unit={vol.unit}
          label={`${vol.value} ${vol.unit === "t" ? "tonnes" : vol.unit} lifted`}
        />
      </div>
      <DayDots week={week} />
    </>
  );
}

/** "82.4 kg", "4 /4 sessions": the K2a 30px figure with its small unit. */
function BigFigure({
  value,
  unit,
  label,
}: {
  value: string;
  unit: string;
  label: string;
}) {
  return (
    <b className="mono ov-big" aria-label={label}>
      <span aria-hidden="true">{value}</span>
      <span className="ov-unit" aria-hidden="true">
        {unit}
      </span>
    </b>
  );
}

/** The seven days as circles: violet trained, gold a record, grey rest. */
function DayDots({ week }: { week: TrainingWeek }) {
  return (
    <ol className="ov-days" aria-label="Last 7 days">
      {week.days.map((d) => {
        const state = d.record
          ? "record"
          : d.sessions.length > 0
            ? "trained"
            : "rest";
        const what =
          d.sessions.length > 0
            ? d.sessions.map((s) => s.name).join(", ")
            : "rest";
        return (
          <li
            key={d.date}
            data-state={state}
            title={`${weekday(d.date)}: ${what}`}
          >
            <span aria-hidden="true">{weekdayLetter(d.date)}</span>
            <span className="sr-only">
              {weekday(d.date)}: {what}
              {d.record ? ", a record" : ""}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Programmes · 2 (K2a): each programme in bold with "Week 6 of 12 · next
 * Upper B" and, on the first, its progress bar. Assign opens the same flow
 * as the header's.
 */
export function ProgrammesSection({
  status,
  programmes,
  clientFirst,
  fallbackLine,
  onAssign,
  onRetry,
}: Common & {
  status: "loading" | "error" | "ready";
  programmes: ClientProgramme[];
  /** The roster's programme, while the list can't be read. */
  fallbackLine: string | null;
  onAssign: () => void;
  onRetry: () => void;
}) {
  const title =
    status === "ready" && programmes.length > 0
      ? `Programmes · ${programmes.length}`
      : "Programmes";
  const headingId = "slot-programmes-h";
  return (
    <section
      className="sec-block"
      aria-labelledby={headingId}
      data-slot="programmes"
    >
      <div className="ov-head">
        <h2 id={headingId} className="st" style={{ margin: 0 }}>
          {title}
        </h2>
        <button type="button" className="lk" onClick={onAssign}>
          Assign
        </button>
      </div>
      {status === "loading" ? (
        <SectionLine>Loading…</SectionLine>
      ) : status === "error" ? (
        <SectionLine
          action={
            <button type="button" className="lk" onClick={onRetry}>
              Try again
            </button>
          }
        >
          {fallbackLine
            ? `${fallbackLine}. We couldn't load ${clientFirst}'s programmes.`
            : `We couldn't load ${clientFirst}'s programmes.`}
        </SectionLine>
      ) : programmes.length === 0 ? (
        <SectionLine>
          {clientFirst} isn&apos;t on a programme from you.
        </SectionLine>
      ) : (
        programmes.map((p, i) => {
          const progress = i === 0 ? programmeProgress(p) : null;
          return (
            <div key={p.assignmentId} className="ov-prog" data-first={i === 0}>
              <b className="ov-prog-name">{p.name}</b>
              <span className="ov-line">{overviewProgrammeLine(p)}</span>
              {progress != null && (
                <span
                  className="ov-bar"
                  role="progressbar"
                  aria-label={`${p.name} progress`}
                  aria-valuemin={0}
                  aria-valuemax={p.week.of ?? 0}
                  aria-valuenow={p.week.week}
                  aria-valuetext={`Week ${p.week.week} of ${p.week.of}`}
                >
                  <span style={{ width: `${Math.round(progress * 100)}%` }} />
                </span>
              )}
            </div>
          );
        })
      )}
    </section>
  );
}

/**
 * Body (K2a): the latest weight with "+0.4 · on pace", the weight line
 * against the dashed target, body fat and the goal target.
 */
export function BodySection({
  state,
  clientFirst,
  link,
}: Common & {
  state: SectionState<{
    goal: ClientDetailSlice["goal"];
    trend: BodyTrendPoint[];
  }>;
  /** The Body tab, once it's on the web (PER-218). */
  link?: SectionLink;
}) {
  const line = stateLine(state, { what: "body data", clientFirst });
  if (line || state.kind !== "ready")
    return (
      <FrameSection id="body" title="Body" link={link}>
        {line}
      </FrameSection>
    );
  const b = bodyView(state.data.goal, state.data.trend);
  const points = weighIns(state.data.trend);
  const pace = paceOf(b, points[points.length - 1]?.date ?? null);
  return (
    <FrameSection id="body" title="Body" link={link}>
      {b.weightKg == null ? (
        <SectionLine>No weigh-ins from {clientFirst} yet.</SectionLine>
      ) : (
        <>
          <div className="ov-figrow">
            <BigFigure
              value={num(b.weightKg)}
              unit="kg"
              label={`${num(b.weightKg)} kg`}
            />
            {b.weekChangeKg != null && (
              <span
                className={`pl ${pace === "on" ? "ok" : pace === "behind" ? "warn" : "idle"}`}
              >
                {signed(b.weekChangeKg)}
                {pace === "on"
                  ? " · on pace"
                  : pace === "behind"
                    ? " · behind pace"
                    : " this week"}
              </span>
            )}
          </div>
          <WeightSpark points={points} targetKg={b.targetKg} />
          {b.bodyFat != null && (
            <KeyValue k="Body fat" v={`${num(b.bodyFat)} %`} />
          )}
          {b.targetKg != null && (
            <KeyValue
              k="Target"
              v={`${num(b.targetKg)} kg${b.targetDate ? ` by ${monthOf(b.targetDate)}` : ""}`}
            />
          )}
        </>
      )}
    </FrameSection>
  );
}

/** The weight line (cyan) and the dashed violet target, first and last day. */
function WeightSpark({
  points,
  targetKg,
}: {
  points: { date: string; kg: number }[];
  targetKg: number | null;
}) {
  const g = sparkGeometry(points, targetKg);
  if (!g) return null;
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const label = `Weight from ${num(first.kg)} kg on ${dayMonth(first.date)} to ${num(last.kg)} kg on ${dayMonth(last.date)}${
    targetKg != null ? `, target ${num(targetKg)} kg` : ""
  }`;
  return (
    <svg
      className="ov-spark"
      viewBox="0 0 300 70"
      width="100%"
      height="70"
      role="img"
      aria-label={label}
    >
      {g.targetY != null && (
        <>
          <line
            x1="0"
            x2="300"
            y1={g.targetY}
            y2={g.targetY}
            stroke="#a78bfa"
            strokeDasharray="3 3"
          />
          <text
            x="298"
            y={Math.max(8, g.targetY - 4)}
            textAnchor="end"
            fontSize="9.5"
            fill="#c4b5fd"
          >
            Target {num(targetKg!)}
          </text>
        </>
      )}
      <path
        d={g.path}
        fill="none"
        stroke="#22d3ee"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx={g.last.x} cy={g.last.y} r="4" fill="#22d3ee" />
      <text x="4" y="68" fontSize="9.5" fill="#8a8a98">
        {dayMonth(first.date)}
      </text>
      <text x="296" y="68" textAnchor="end" fontSize="9.5" fill="#8a8a98">
        {dayMonth(last.date)}
      </text>
    </svg>
  );
}

/** A K2a key / value line: muted key, mono value (coloured by `tone`). */
function KeyValue({
  k,
  v,
  tone,
  label,
}: {
  k: ReactNode;
  v: ReactNode;
  tone?: "good" | "low" | null;
  label?: string;
}) {
  return (
    <div className="ov-kv">
      <span>{k}</span>
      <span className="mono" data-tone={tone ?? undefined} aria-label={label}>
        {v}
      </span>
    </div>
  );
}

/** Habits · 7 days: each habit, its target and the days done of 7. */
export function HabitsSection({
  state,
  clientFirst,
  settingsHref,
  link,
}: Common & {
  state: SectionState<HabitsWeek>;
  settingsHref: string;
  /** The Habits tab, once it's on the web (PER-218). */
  link?: SectionLink;
}) {
  const line = stateLine(state, {
    what: "habits",
    clientFirst,
    off: `Habits are switched off for ${clientFirst}.`,
    settingsHref,
  });
  return (
    <FrameSection id="habits" title="Habits · 7 days" link={link}>
      {line ??
        (state.kind === "ready" &&
          (state.data.habits.length === 0 ? (
            <SectionLine>{clientFirst} has no habits set.</SectionLine>
          ) : (
            state.data.habits.map((h) => {
              const target = habitTarget(h);
              return (
                <KeyValue
                  key={h.goalId}
                  k={target ? `${h.label} ${target}` : h.label}
                  v={`${h.daysDone} / 7`}
                  tone={habitTone(h.daysDone)}
                  label={`${h.daysDone} of 7 days`}
                />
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
  link,
}: Common & {
  state: SectionState<ClientDetailSlice["notes"]>;
  /** The Notes tab, once it's on the web (PER-218). */
  link?: SectionLink;
}) {
  const line = stateLine(state, { what: "notes", clientFirst });
  return (
    <FrameSection id="notes" title="Coach notes" link={link}>
      {line ??
        (state.kind === "ready" &&
          (state.data.length === 0 ? (
            <SectionLine>No notes on {clientFirst} yet.</SectionLine>
          ) : (
            state.data.slice(0, 2).map((n) => (
              <p key={n.id} className="ov-note">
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
        <KeyValue
          key={q.id}
          k={q.prompt}
          // K2a: a drop since the last check-in reads amber (sleep 6.5 h ↓).
          tone={trend === "down" ? "low" : null}
          v={
            <>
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
            </>
          }
        />
      ))}
      <Link className="btn v sm ov-review" to={link.to}>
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
          // PER-203: three K2a tiles that stay inside the column.
          <div className="ov-photos">
            {POSES.map((pose) => (
              <PhotoTile
                key={pose}
                photo={photoFor(latest, pose)}
                label={POSE_LABEL[pose]}
                width="min(82px, calc((100% - 16px) / 3))"
                height={108}
                radius={12}
              />
            ))}
          </div>
        ) : (
          <SectionLine>No progress photos from {clientFirst} yet.</SectionLine>
        ))}
    </FrameSection>
  );
}
