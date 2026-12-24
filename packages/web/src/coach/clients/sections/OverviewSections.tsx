import type { ReactNode } from "react";
import { Link } from "react-router";
import { useT } from "@/lib/useT";
import type { FormResponse } from "../../api/types";
import { compareRows, shortDate } from "../../lib/forms";
import { useTranslatedText } from "../../ui/useTranslatedText";
import { PhotoTile } from "../../photos/PhotosTab";
import { dateLabel, photoFor } from "../../photos/lib";
import { POSES, POSE_KEY, type ClientPhotoSet } from "../../photos/types";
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
  const t = useT();
  const line = stateLine(state, { what: "training", clientFirst });
  // The map has its own read and states: it shows unless the week is known
  // to be empty (that line says it all).
  const empty = state.kind === "ready" && state.data.totals.workouts === 0;
  return (
    <FrameSection
      id="last-7-days"
      title={t("webCoach:overview.trainingTitle")}
      link={link}
    >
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
  const t = useT();
  const sessions = sessionsLine(week);
  if (week.totals.workouts === 0)
    return (
      <SectionLine>
        {sessions.of != null
          ? t("webCoach:overview.noWorkoutsTarget", {
              name: clientFirst,
              target: sessions.of,
            })
          : t("webCoach:overview.noWorkouts", { name: clientFirst })}
      </SectionLine>
    );
  const vol = volumeParts(week.totals.volumeKg);
  return (
    <>
      <div className="ov-figs">
        <BigFigure
          value={sessions.value}
          unit={
            sessions.of != null
              ? t("webCoach:overview.ofSessionsUnit", {
                  count: week.sessionsTarget!,
                })
              : t("webCoach:overview.sessionsUnit", {
                  count: week.totals.workouts,
                })
          }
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
      </div>
      <DayDots week={week} />
    </>
  );
}

/** "82.4 kg", "4 /4 sessions": the K2a 30px figure with its small unit. */
export function BigFigure({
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
export function DayDots({ week }: { week: TrainingWeek }) {
  const t = useT();
  return (
    <ol className="ov-days" aria-label={t("webCoach:overview.last7Days")}>
      {week.days.map((d) => {
        const state = d.record
          ? "record"
          : d.sessions.length > 0
            ? "trained"
            : "rest";
        const what =
          d.sessions.length > 0
            ? d.sessions.map((s) => s.name).join(", ")
            : t("webCoach:overview.rest");
        return (
          <li
            key={d.date}
            data-state={state}
            title={`${weekday(d.date)}: ${what}`}
          >
            <span aria-hidden="true">{weekdayLetter(d.date)}</span>
            <span className="sr-only">
              {weekday(d.date)}: {what}
              {d.record ? t("webCoach:overview.aRecord") : ""}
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
  const t = useT();
  const title =
    status === "ready" && programmes.length > 0
      ? t("webCoach:overview.programmesCount", { number: programmes.length })
      : t("webCoach:say.programmes");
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
          {t("webCoach:overview.assign")}
        </button>
      </div>
      {status === "loading" ? (
        <SectionLine>{t("common:loadingEllipsis")}</SectionLine>
      ) : status === "error" ? (
        <SectionLine
          action={
            <button type="button" className="lk" onClick={onRetry}>
              {t("common:tryAgain")}
            </button>
          }
        >
          {fallbackLine
            ? t("webCoach:overview.programmesFailedAfter", {
                line: fallbackLine,
                name: clientFirst,
              })
            : t("webCoach:overview.programmesFailed", { name: clientFirst })}
        </SectionLine>
      ) : programmes.length === 0 ? (
        <SectionLine>
          {t("webCoach:overview.noProgramme", { name: clientFirst })}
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
                  aria-label={t("webCoach:overview.progress", { name: p.name })}
                  aria-valuemin={0}
                  aria-valuemax={p.week.of ?? 0}
                  aria-valuenow={p.week.week}
                  aria-valuetext={t("webCoach:overview.weekOf", {
                    week: p.week.week,
                    of: p.week.of!,
                  })}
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
  const t = useT();
  const line = stateLine(state, { what: "body data", clientFirst });
  if (line || state.kind !== "ready")
    return (
      <FrameSection id="body" title={t("webCoach:say.body")} link={link}>
        {line}
      </FrameSection>
    );
  const b = bodyView(state.data.goal, state.data.trend);
  const points = weighIns(state.data.trend);
  const pace = paceOf(b);
  return (
    <FrameSection id="body" title={t("webCoach:say.body")} link={link}>
      {b.weightKg == null ? (
        <SectionLine>
          {t("webCoach:body.noWeighIns", { name: clientFirst })}
        </SectionLine>
      ) : (
        <>
          <div className="ov-figrow">
            <BigFigure
              value={num(b.weightKg)}
              unit={t("webCoach:body.kgUnit")}
              label={t("webCoach:body.kg", { kg: num(b.weightKg) })}
            />
            {b.weekChangeKg != null && (
              <span
                className={`pl ${pace === "on" ? "ok" : pace === "behind" ? "warn" : "idle"}`}
              >
                {pace === "on"
                  ? t("webCoach:body.onPace", {
                      change: signed(b.weekChangeKg),
                    })
                  : pace === "behind"
                    ? t("webCoach:body.behindPace", {
                        change: signed(b.weekChangeKg),
                      })
                    : t("webCoach:body.thisWeek", {
                        change: signed(b.weekChangeKg),
                      })}
              </span>
            )}
          </div>
          <WeightSpark points={points} targetKg={b.targetKg} />
          {b.bodyFat != null && (
            <KeyValue
              k={t("webCoach:body.bodyFat")}
              v={`${num(b.bodyFat)} %`}
            />
          )}
          {b.targetKg != null && (
            <KeyValue
              k={t("webCoach:body.target")}
              v={
                b.targetDate
                  ? t("webCoach:body.targetBy", {
                      kg: num(b.targetKg),
                      month: monthOf(b.targetDate),
                    })
                  : t("webCoach:body.kg", { kg: num(b.targetKg) })
              }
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
  const t = useT();
  const g = sparkGeometry(points, targetKg);
  if (!g) return null;
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const ends = {
    from: num(first.kg),
    fromDate: dayMonth(first.date),
    to: num(last.kg),
    toDate: dayMonth(last.date),
  };
  const label =
    targetKg != null
      ? t("webCoach:body.chartTarget", { ...ends, target: num(targetKg) })
      : t("webCoach:body.chart", ends);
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
            {t("webCoach:body.targetLine", { kg: num(targetKg!) })}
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
export function KeyValue({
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
  const t = useT();
  const line = stateLine(state, {
    what: "habits",
    clientFirst,
    off: t("webCoach:overview.habitsOff", { name: clientFirst }),
    settingsHref,
  });
  return (
    <FrameSection
      id="habits"
      title={t("webCoach:overview.habitsTitle")}
      link={link}
    >
      {line ??
        (state.kind === "ready" &&
          (state.data.habits.length === 0 ? (
            <SectionLine>
              {t("webCoach:overview.noHabits", { name: clientFirst })}
            </SectionLine>
          ) : (
            state.data.habits.map((h) => {
              const target = habitTarget(h);
              return (
                <KeyValue
                  key={h.goalId}
                  k={target ? `${h.label} ${target}` : h.label}
                  v={`${h.daysDone} / 7`}
                  tone={habitTone(h.daysDone)}
                  label={t("webCoach:overview.ofDays", { done: h.daysDone })}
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
  const t = useT();
  const line = stateLine(state, { what: "notes", clientFirst });
  return (
    <FrameSection
      id="notes"
      title={t("webCoach:overview.coachNotes")}
      link={link}
    >
      {line ??
        (state.kind === "ready" &&
          (state.data.length === 0 ? (
            <SectionLine>
              {t("webCoach:overview.noNotes", { name: clientFirst })}
            </SectionLine>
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

/** One answer, with the line under it while it is translated (PER-246). */
function AnswerLine({
  row: { q, now, trend, nowTranslation, nowTyped },
  clientId,
}: {
  clientId: string;
  row: ReturnType<typeof compareRows>[number];
}) {
  const t = useT();
  const { texts, line } = useTranslatedText(
    [{ original: now, translation: nowTranslation, typed: nowTyped }],
    clientId,
    "under end",
  );
  return (
    <>
      <KeyValue
        k={q.prompt}
        // K2a: a drop since the last check-in reads amber (sleep 6.5 h ↓).
        tone={trend === "down" ? "low" : null}
        v={
          <>
            {texts[0]}
            {trend && (
              <>
                {" "}
                <span aria-hidden="true">{trend === "up" ? "↑" : "↓"}</span>
                <span className="sr-only">
                  {trend === "up"
                    ? t("webCoach:overview.upFromBefore")
                    : t("webCoach:overview.downFromBefore")}
                </span>
              </>
            )}
          </>
        }
      />
      {line}
    </>
  );
}

/** Latest check-in: the newest response's first answers, with Review. */
export function CheckInSection({
  state,
  clientId,
  clientFirst,
  link,
  settingsHref,
}: Common & {
  state: SectionState<FormResponse[]>;
  clientId: string;
  link: SectionLink;
  settingsHref: string;
}) {
  const t = useT();
  const line = stateLine(state, {
    what: "check-ins",
    clientFirst,
    off: t("webCoach:overview.checkInsOff", { name: clientFirst }),
    settingsHref,
  });
  if (line || state.kind !== "ready")
    return (
      <FrameSection
        id="check-in"
        title={t("webCoach:overview.latestCheckIn")}
        link={link}
      >
        {line}
      </FrameSection>
    );
  const history = [...state.data].sort((a, b) =>
    b.submittedAt.localeCompare(a.submittedAt),
  );
  const latest = history[0];
  if (!latest)
    return (
      <FrameSection
        id="check-in"
        title={t("webCoach:overview.latestCheckIn")}
        link={link}
      >
        <SectionLine>
          {t("webCoach:overview.noCheckIns", { name: clientFirst })}
        </SectionLine>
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
    <FrameSection
      id="check-in"
      title={t("webCoach:overview.latestCheckIn")}
      link={link}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span className="sub" style={{ flex: 1 }}>
          {latest.title} · {shortDate(latest.submittedAt)}
        </span>
        {!latest.reviewedAt && (
          <span className="pl plV">{t("webCoach:overview.new")}</span>
        )}
      </div>
      {rows.map((row) => (
        <AnswerLine
          key={`${latest.id}-${row.q.id}`}
          row={row}
          clientId={clientId}
        />
      ))}
      <Link className="btn v sm ov-review" to={link.to}>
        {t("webCoach:overview.reviewCheckIn")}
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
  const t = useT();
  const latest = state.kind === "ready" ? state.data[0] : undefined;
  const title = latest
    ? t("webCoach:overview.photosOn", { date: dateLabel(latest.takenOn) })
    : t("webCoach:say.progressPhotos");
  const refused =
    refusal === "not_shared"
      ? t("webCoach:overview.photosNotShared", { name: clientFirst })
      : refusal === "ended"
        ? t("webCoach:overview.coachingEnded", { name: clientFirst })
        : null;
  const line =
    refused != null ? (
      <SectionLine>{refused}</SectionLine>
    ) : (
      stateLine(state, {
        what: "photos",
        clientFirst,
        off: t("webCoach:overview.photosOff", { name: clientFirst }),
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
                label={t(POSE_KEY[pose])}
                width="min(82px, calc((100% - 16px) / 3))"
                height={108}
                radius={12}
              />
            ))}
          </div>
        ) : (
          <SectionLine>
            {t("webCoach:overview.noPhotos", { name: clientFirst })}
          </SectionLine>
        ))}
    </FrameSection>
  );
}
