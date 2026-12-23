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
  areaFigures,
  areaLabel,
  areaName,
  bandCells,
  nextSession,
  nextSessionLine,
  notTracked,
  weightLine,
  type BandCell,
} from "../lib/adherence";
import { clockTime } from "../lib/people";
import { IconCheck, IconClock } from "../ui/icons";
import { areaTones } from "./roster";

/**
 * PER-127: per-area adherence on the coach web (C8 column, C3 "This week"
 * band, C8a expanded row). Every figure is the server's (PER-114); areas are
 * never blended, and only tracked areas show.
 */

/**
 * C8 Adherence column: one line per tracked area, or "Not tracked". PER-202:
 * each figure is coloured on its own (green met, amber behind), never one
 * blended score.
 */
export function AdherenceCell({
  byArea,
}: {
  byArea: AdherenceByArea | null | undefined;
}) {
  const figures = areaFigures(byArea);
  if (figures === null) return <span className="hint">–</span>;
  if (figures.length === 0) {
    return <span className="hint">{notTracked()}</span>;
  }
  const tones = areaTones(byArea);
  return (
    <span className="adh" aria-label={areaLabel(figures)}>
      {figures.map((f) => (
        <span key={f.area} aria-hidden="true">
          {areaName(f.area)}{" "}
          <b className="mono" data-tone={tones[f.area] ?? undefined}>
            {f.value}
          </b>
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
  /** Test seam: "now" for the day labels (defaults to when it mounted). */
  now?: number;
}

/**
 * PER-222 (C10f): the band leads Overview with no visible heading — Training,
 * Weekly check-in, Forms, Calories, Messages, each with its figure, a pill
 * (words and an icon, not colour alone) and a line. The heading stays for
 * screen readers.
 */
export function ThisWeekBand(p: ThisWeekBandProps) {
  const r = p.report;
  const [mountedAt] = useState(() => Date.now());
  const cells = r ? bandCells(r, p.now ?? mountedAt) : [];
  return (
    <section
      className="sec-block"
      aria-labelledby="slot-this-week-h"
      data-slot="this-week"
    >
      <h2 id="slot-this-week-h" className="sr-only">
        This week
      </h2>
      {p.offlineAsOf && (
        <p className="hint" style={{ margin: "2px 0 6px" }}>
          Offline · as of {p.offlineAsOf}
        </p>
      )}
      {!r ? (
        <p className="hint" style={{ margin: "2px 0 6px" }}>
          {p.loading ? "Loading…" : (p.error ?? "Nothing to show yet.")}
        </p>
      ) : cells.length === 0 ? (
        <p className="hint" style={{ margin: "2px 0 6px" }}>
          {notTracked()}. Choose what to track in{" "}
          <Link className="lk" to={p.settingsHref}>
            Settings
          </Link>
          .
        </p>
      ) : (
        <div
          className="week-band"
          role="list"
          aria-label="This week by area"
          style={{
            gridTemplateColumns: `repeat(${cells.length}, minmax(0, 1fr))`,
          }}
        >
          {cells.map((c) => (
            <BandCellView key={c.key} cell={c} />
          ))}
        </div>
      )}
    </section>
  );
}

function BandCellView({ cell }: { cell: BandCell }) {
  return (
    <div className="week-cell" role="listitem" data-cell={cell.key}>
      <span className="wk-area">{cell.area}</span>
      <b className="mono">
        {cell.value}
        {cell.of && <span className="wk-of">{cell.of}</span>}
      </b>
      {cell.status && (
        <span className={`pl ${cell.status.tone}`}>
          {cell.status.tone === "ok" ? (
            <IconCheck size={14} />
          ) : cell.status.tone === "warn" ? (
            <IconClock size={14} />
          ) : null}
          {cell.status.text}
        </span>
      )}
      <span className="wk-sub">{cell.sub}</span>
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

export interface RowFactsProps {
  /** "Thu 07:00 · Upper B"; null = none booked; undefined = not loaded. */
  nextSession: string | null | undefined;
  /** "82.4 kg · +0.4"; null = no weigh-ins; undefined = not loaded. */
  weight: string | null | undefined;
}

/**
 * "Next session" and "Weight" in the expanded row's right column (C8a). Each
 * is its own label/value row, so the label never runs into the value.
 */
export function RowFacts({ nextSession: next, weight }: RowFactsProps) {
  return (
    <div className="row-facts" data-slot="row-facts">
      <div className="kv">
        <span>Next session</span>
        <b className="mono">
          {next === undefined ? "…" : (next ?? "None booked")}
        </b>
      </div>
      <div className="kv">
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
