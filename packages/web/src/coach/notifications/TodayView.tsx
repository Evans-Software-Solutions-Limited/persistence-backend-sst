import { Link } from "react-router";
import { useT } from "@/lib/useT";
import { IconPlus } from "../ui/icons";
import { Avatar, Notice, OfflineBanner } from "../ui/parts";
import type {
  ScheduleRow,
  StripCell,
  TodayFilterId,
  TodayRowView,
  WeekRow,
} from "./lib";

/**
 * C2a · Today (web), K1a · Balanced pass (PER-200): a "Today" title, the
 * strip, one queue of what needs the coach with filter chips (the action on
 * the first or hovered row), today's schedule with a Calendar link and,
 * under it, This week (PER-223).
 */

export interface TodayRow extends TodayRowView {
  eventId: string;
  name: string;
  initials: string;
  href: string | null;
  time: string;
  unread: boolean;
}

export interface TodayViewProps {
  dateLabel: string;
  cells: StripCell[];
  filters: { id: TodayFilterId; label: string; count: number }[];
  filter: TodayFilterId;
  rows: TodayRow[];
  schedule: ScheduleRow[];
  /** K1a This week (PER-223); null when the server sent none. */
  week: WeekRow[] | null;
  busyId: string | null;
  offlineAsOf: string | null;
  error: string | null;
  onFilter: (id: TodayFilterId) => void;
  onFollow: (eventId: string, href: string) => void;
  onDone: (eventId: string) => void;
}

function RowAction({
  row,
  disabled,
  onFollow,
  onDone,
}: {
  row: TodayRow;
  disabled: boolean;
  onFollow: TodayViewProps["onFollow"];
  onDone: TodayViewProps["onDone"];
}) {
  const t = useT();
  const a = row.action;
  if (a.kind === "link") {
    return (
      <Link
        to={a.href}
        className="btn v xs"
        aria-label={t("webCoach:today.actionFor", {
          action: a.label,
          name: row.name,
          label: row.label,
        })}
        onClick={() => onFollow(row.eventId, a.href)}
      >
        {a.label}
      </Link>
    );
  }
  return (
    <button
      type="button"
      className="act"
      disabled={disabled}
      aria-label={t("webCoach:today.markDone", {
        name: row.name,
        label: row.label,
      })}
      onClick={() => onDone(row.eventId)}
    >
      {disabled ? t("webCoach:say.saving") : a.label}
    </button>
  );
}

export function TodayView(p: TodayViewProps) {
  const t = useT();
  const offline = p.offlineAsOf !== null;
  return (
    <>
      {/* K1a: the date over a "Today" title. The Calendar link sits in the
          Schedule today heading; the calendar page keeps its Queue |
          Calendar tabs (C4a). */}
      <header className="nt-head">
        <div style={{ flex: 1 }}>
          <span className="sub nt-date">{p.dateLabel}</span>
          <h1 className="nt-title">{t("webCoach:say.today")}</h1>
        </div>
        <Link to="/coach/clients/new" className="btn v sm">
          <IconPlus size={16} />
          {t("webCoach:today.inviteClient")}
        </Link>
      </header>
      {offline && (
        <OfflineBanner subject={t("webCoach:say.today")} asOf={p.offlineAsOf} />
      )}
      {p.error && <Notice tone="error">{p.error}</Notice>}

      <div
        className="strip nt-strip"
        style={{
          gridTemplateColumns: `repeat(${p.cells.length}, minmax(0, 1fr))`,
        }}
      >
        {p.cells.map((c) => (
          <div key={c.key} className={c.tone ? `nt-${c.tone}` : undefined}>
            <b>
              {c.value}
              {c.of && <i>{c.of}</i>}
            </b>
            <span>{c.label}</span>
          </div>
        ))}
      </div>

      <div className="nt-grid">
        <section className="nt-sec" aria-labelledby="needs-h">
          <div className="nt-sec-head">
            <h2 id="needs-h" className="st">
              {t("webCoach:today.needsYou")}
            </h2>
            <div
              className="nt-chips"
              role="group"
              aria-label={t("webCoach:today.show")}
            >
              {p.filters.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`chip${p.filter === f.id ? " on" : ""}`}
                  aria-pressed={p.filter === f.id}
                  onClick={() => p.onFilter(f.id)}
                >
                  {f.label} <b className="mono">{f.count}</b>
                </button>
              ))}
            </div>
          </div>
          {p.rows.length === 0 ? (
            <div className="nt-empty" role="status">
              <b>{t("webCoach:today.allClear")}</b>
              <span>{t("webCoach:today.nothingNeeds")}</span>
            </div>
          ) : (
            <ul className="nt-list" aria-label={t("webCoach:today.queue")}>
              {p.rows.map((r) => (
                <li key={r.eventId} className="nt-qrow">
                  <Avatar initials={r.initials} size={38} seed={r.name} />
                  <span className="nt-qtx">
                    <span className="nt-qtop">
                      {r.href ? (
                        <Link to={r.href} className="nt-name">
                          {r.name}
                        </Link>
                      ) : (
                        <b className="nt-name">{r.name}</b>
                      )}
                      <span className={`nt-kind ${r.tone}`}>{r.label}</span>
                      {r.unread && (
                        <span className="sr-only">
                          {t("webCoach:notifications.isNew")}
                        </span>
                      )}
                    </span>
                    {r.facts && <span className="nt-facts">{r.facts}</span>}
                  </span>
                  {/* K1a: the time on the right; the action shows on the
                      first row and on a hovered or focused row (CSS), and
                      stays in the DOM for keyboard and screen readers. */}
                  <span className="nt-qend">
                    <span className="mono nt-time">{r.time}</span>
                    <span className="nt-qact">
                      <RowAction
                        row={r}
                        disabled={p.busyId === r.eventId}
                        onFollow={p.onFollow}
                        onDone={p.onDone}
                      />
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* K1a: Schedule today and This week stack in the right column. */}
        <div className="nt-side">
          <section className="nt-sec" aria-labelledby="schedule-h">
            <div className="nt-sec-head">
              <h2 id="schedule-h" className="st">
                {t("webCoach:today.scheduleToday")}
              </h2>
              <Link to="/coach/today/calendar" className="nt-link">
                {t("webCoach:calendar.title")}
              </Link>
            </div>
            {p.schedule.length === 0 ? (
              <p className="sub" style={{ margin: 0 }}>
                {t("webCoach:today.nothingBooked")}
              </p>
            ) : (
              <ul className="nt-list" aria-label={t("webCoach:today.schedule")}>
                {p.schedule.map((s) => (
                  <li key={s.id} className="nt-srow">
                    <span className="mono nt-stime">{s.time}</span>
                    <span className="nt-qtx">
                      <b className={`nt-name${s.own ? " own" : ""}`}>
                        {s.title}
                      </b>
                      <span className="nt-facts">{s.sub}</span>
                    </span>
                    {s.state === "done" && (
                      <span className="pl idle">{t("webCoach:say.done")}</span>
                    )}
                    {s.state === "next" && (
                      <span className="pl plV">{t("webCoach:today.next")}</span>
                    )}
                    {s.own && s.state === null && (
                      <span className="pl plC">{t("webCoach:today.you")}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {p.week && (
            <section className="nt-sec" aria-labelledby="week-h">
              <div className="nt-sec-head">
                <h2 id="week-h" className="st">
                  {t("webCoach:today.thisWeek")}
                </h2>
              </div>
              <dl className="nt-week">
                {p.week.map((w) => (
                  <div key={w.key} className="nt-wrow">
                    <dt>{w.label}</dt>
                    <dd className={`mono${w.tone ? ` ${w.tone}` : ""}`}>
                      {w.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
