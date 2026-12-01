import { useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import type {
  AdherenceByArea,
  ClientAdherence,
  RosterClient,
} from "../api/types";
import { useCalendarApi } from "../calendar/api";
import {
  COACH_NETWORK_MODE,
  coachKeys,
  useCoachApi,
  useOnline,
} from "../hooks/coachQueries";
import {
  NOT_TRACKED,
  areaFigures,
  areaLabel,
  calorieFigure,
  calorieSub,
  nextSession,
  nextSessionLine,
  trainingFigure,
  trainingStatus,
  weightLine,
} from "../lib/adherence";
import { calorieLine } from "../lib/mealPlans";
import { clockTime } from "../lib/people";
import { FrameSection } from "./frame";

/**
 * PER-127: per-area adherence on the coach web (C8 column, C3 "This week"
 * band, C8a expanded row). Every figure is the server's (PER-114); areas are
 * never blended, and only tracked areas show.
 */

/** C8 Adherence column: one line per tracked area, or "Not tracked". */
export function AdherenceCell({
  byArea,
}: {
  byArea: AdherenceByArea | null | undefined;
}) {
  const figures = areaFigures(byArea);
  if (figures === null) return <span className="hint">–</span>;
  if (figures.length === 0) {
    return <span className="hint">{NOT_TRACKED}</span>;
  }
  return (
    <span className="adh" aria-label={areaLabel(figures)}>
      {figures.map((f) => (
        <span key={f.area} aria-hidden="true">
          {f.area} <b className="mono">{f.value}</b>
        </span>
      ))}
    </span>
  );
}

// ─── C3 "This week" band (C10f) ─────────────────────────────────────────────

export interface ThisWeekBandProps {
  report: ClientAdherence | null;
  /** True before the first answer. */
  loading: boolean;
  error: string | null;
  /** Offline: when the figures were read ("09:14"). */
  offlineAsOf: string | null;
  settingsHref: string;
}

export function ThisWeekBand(p: ThisWeekBandProps) {
  const r = p.report;
  return (
    <FrameSection id="this-week" title="This week">
      {p.offlineAsOf && (
        <p className="hint" style={{ margin: "2px 0 6px" }}>
          Offline · as of {p.offlineAsOf}
        </p>
      )}
      {!r ? (
        <p className="hint" style={{ margin: "2px 0 6px" }}>
          {p.loading ? "Loading…" : (p.error ?? "Nothing to show yet.")}
        </p>
      ) : !r.training && !r.calories ? (
        <p className="hint" style={{ margin: "2px 0 6px" }}>
          {NOT_TRACKED}. Choose what to track in{" "}
          <Link className="lk" to={p.settingsHref}>
            Settings
          </Link>
          .
        </p>
      ) : (
        <div className="week-band" role="list" aria-label="This week by area">
          {r.training && (
            <BandCell
              area="Training"
              value={trainingFigure(r.training)}
              status={trainingStatus(r.training.state)}
              sub={r.training.label}
            />
          )}
          {r.calories && (
            <BandCell
              area="Calories"
              value={calorieFigure(r.calories)}
              sub={calorieSub(r.calories)}
            />
          )}
        </div>
      )}
    </FrameSection>
  );
}

function BandCell({
  area,
  value,
  status,
  sub,
}: {
  area: string;
  value: string;
  status?: { text: string; tone: string };
  sub: string;
}) {
  return (
    <div className="week-cell" role="listitem">
      <span className="eb">{area}</span>
      <b className="mono">{value}</b>
      {status && <span className={`pl ${status.tone}`}>{status.text}</span>}
      <span className="hint">{sub}</span>
    </div>
  );
}

/** The band on a client's Overview, from `GET …/adherence?window=7d`. */
export function ThisWeekBandContainer({ client }: { client: RosterClient }) {
  const api = useCoachApi();
  const online = useOnline();
  const q = useQuery({
    queryKey: coachKeys.clientAdherence(client.id),
    queryFn: () => api.clientAdherence(client.id),
    networkMode: COACH_NETWORK_MODE,
    retry: false,
  });
  return (
    <ThisWeekBand
      report={q.data ?? null}
      loading={q.isPending}
      error={
        online
          ? "We couldn’t load this week."
          : "You’re offline. This week loads when you’re back online."
      }
      offlineAsOf={
        !online && q.data && q.dataUpdatedAt ? clockTime(q.dataUpdatedAt) : null
      }
      settingsHref={`/coach/clients/${client.id}/settings`}
    />
  );
}

// ─── C8a expanded row ──────────────────────────────────────────────────────

/** "This week": each tracked area's full line, from the roster. */
export function RowThisWeek({
  byArea,
}: {
  byArea: AdherenceByArea | null | undefined;
}) {
  const t = byArea?.training;
  const c = byArea?.calories;
  return (
    <FrameSection id="row-this-week" title="This week">
      {!byArea ? (
        <p className="hint" style={{ margin: "2px 0 6px" }}>
          Nothing to show yet.
        </p>
      ) : !t && !c ? (
        <p className="hint" style={{ margin: "2px 0 6px" }}>
          {NOT_TRACKED}
        </p>
      ) : (
        <div className="kv" style={{ marginTop: 4 }}>
          {t && (
            <div>
              <span>Training</span>
              <b>{t.label}</b>
            </div>
          )}
          {c && (
            <div>
              <span>Calories</span>
              <b>{calorieLine(c) ?? "No days counted yet"}</b>
            </div>
          )}
        </div>
      )}
    </FrameSection>
  );
}

export interface RowFactsProps {
  /** "Thu 07:00 · Upper B"; null = none booked; undefined = not loaded. */
  nextSession: string | null | undefined;
  /** "82.4 kg · +0.4"; null = no weigh-ins; undefined = not loaded. */
  weight: string | null | undefined;
}

/** "Next session" and "Weight" lines under the expanded row. */
export function RowFacts({ nextSession: next, weight }: RowFactsProps) {
  return (
    <div className="kv" data-slot="row-facts">
      <div>
        <span>Next session</span>
        <b className="mono">
          {next === undefined ? "…" : (next ?? "None booked")}
        </b>
      </div>
      <div>
        <span>Weight</span>
        <b className="mono">
          {weight === undefined ? "…" : (weight ?? "No weigh-ins this week")}
        </b>
      </div>
    </div>
  );
}

const COULD_NOT_LOAD = "Couldn’t load";

/** How far ahead the expanded row looks for a booked session. */
export const NEXT_SESSION_DAYS = 28;

/** Reads the calendar (PER-123) and the client's weigh-ins for one row. */
export function RowFactsContainer({ clientId }: { clientId: string }) {
  const api = useCoachApi();
  const calendar = useCalendarApi();
  const [now] = useState(() => Date.now());
  const sessions = useQuery({
    queryKey: coachKeys.nextSessions,
    queryFn: () => {
      const from = new Date();
      const to = new Date(from.getTime() + NEXT_SESSION_DAYS * 86_400_000);
      return calendar.range(from.toISOString(), to.toISOString());
    },
    networkMode: COACH_NETWORK_MODE,
    retry: false,
  });
  const trend = useQuery({
    queryKey: coachKeys.clientBodyTrend(clientId),
    queryFn: () => api.clientBodyTrend(clientId),
    networkMode: COACH_NETWORK_MODE,
    retry: false,
  });
  let next: string | null | undefined;
  if (sessions.data) {
    const s = nextSession(sessions.data.sessions, clientId, now);
    next = s ? nextSessionLine(s) : null;
  } else if (sessions.isError) {
    next = COULD_NOT_LOAD;
  }
  let weight: string | null | undefined;
  if (trend.data) weight = weightLine(trend.data);
  else if (trend.isError) weight = COULD_NOT_LOAD;
  return <RowFacts nextSession={next} weight={weight} />;
}
