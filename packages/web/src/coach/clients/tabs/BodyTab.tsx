import { useState } from "react";
import { useForm } from "react-hook-form";
import { applyServerErrors } from "@/lib/form";
import { useRewriteNumbers } from "@/lib/useRewriteNumbers";
import { isCoachApiError } from "../../api/coachApi";
import { Dialog, Notice } from "../../ui/parts";
import { stateLine } from "../sections/stateLine";
import type { SectionState } from "../sections/parts";
import { SectionLine } from "../sections/parts";
import { dayMonth, monthOf, num, signed, type Pace } from "../sections/lib";
import {
  EMPTY_MEASUREMENT,
  MEASUREMENT_FIELDS,
  MEASUREMENT_SERVER_FIELDS,
  measurementResolver,
  weightResolver,
  type MeasurementFormValues,
} from "./forms";
import { chartGeometry, measureValue, weekText, type MeasureRow } from "./lib";
import type { Measurement } from "./types";
import "./tabs.css";

/**
 * PER-218: the client's Body tab on the web (C3.5a). Left, the latest
 * weight with its week change against the goal, the weight line to the
 * dashed target and Start / Now / Target / weeks logged. Right, every
 * measurement (Now, Week, Start), History, and Log weight / Add
 * measurement for the client. Pure: the container reads and saves.
 */

export interface BodyHero {
  weightKg: number | null;
  weekChangeKg: number | null;
  pace: Pace | null;
  points: { date: string; kg: number }[];
  targetKg: number | null;
  targetDate: string | null;
  weeks: number;
}

export interface BodyTable {
  rows: MeasureRow[];
  latestAt: string | null;
  history: Measurement[];
}

export type MeasureDialog = "weight" | "measurement" | null;

export function BodyTabView({
  clientFirst,
  coachFirst,
  hero,
  table,
  dialog,
  onOpen,
  onClose,
  onSave,
}: {
  clientFirst: string;
  /** "by Ellie" in the footnote; null while the profile loads. */
  coachFirst: string | null;
  hero: SectionState<BodyHero>;
  table: SectionState<BodyTable>;
  dialog: MeasureDialog;
  onOpen: (d: Exclude<MeasureDialog, null>) => void;
  onClose: () => void;
  /** Throws when the API refuses; resolves when saved. */
  onSave: (values: MeasurementFormValues) => Promise<void>;
}) {
  const [history, setHistory] = useState(false);
  return (
    <div className="ctab-grid body-grid">
      <section aria-label="Weight">
        <HeroBlock hero={hero} clientFirst={clientFirst} />
      </section>
      <section aria-labelledby="measure-head">
        <div className="ctab-head">
          <h2 id="measure-head" className="eb">
            Measurements
            {table.kind === "ready" && table.data.latestAt
              ? ` · ${dayMonth(table.data.latestAt)}`
              : ""}
          </h2>
          {table.kind === "ready" && table.data.history.length > 0 && (
            <button
              type="button"
              className="lk ctab-lk"
              aria-expanded={history}
              onClick={() => setHistory((v) => !v)}
            >
              {history ? "Hide history" : "History"}
            </button>
          )}
        </div>
        {stateLine(table, { what: "measurements", clientFirst }) ??
          (table.kind === "ready" &&
            (table.data.rows.length === 0 ? (
              <SectionLine>No measurements from {clientFirst} yet.</SectionLine>
            ) : (
              <MeasureTable rows={table.data.rows} />
            )))}
        {history && table.kind === "ready" && (
          <HistoryList rows={table.data.history} />
        )}
        <div className="body-actions">
          <button
            type="button"
            className="btn v sm"
            onClick={() => onOpen("weight")}
          >
            Log weight for {clientFirst}
          </button>
          <button
            type="button"
            className="btn sm ghost"
            onClick={() => onOpen("measurement")}
          >
            Add measurement
          </button>
        </div>
        <span className="body-foot">
          Logged by you shows as “by {coachFirst ?? "you"}” in {clientFirst}’s
          history (audited).
        </span>
      </section>
      {dialog && (
        <MeasurementDialog
          kind={dialog}
          clientFirst={clientFirst}
          onClose={onClose}
          onSave={onSave}
        />
      )}
    </div>
  );
}

function HeroBlock({
  hero,
  clientFirst,
}: {
  hero: SectionState<BodyHero>;
  clientFirst: string;
}) {
  const line = stateLine(hero, { what: "weight", clientFirst });
  if (line || hero.kind !== "ready") return <>{line}</>;
  const h = hero.data;
  if (h.weightKg == null)
    return <SectionLine>No weigh-ins from {clientFirst} yet.</SectionLine>;
  const first = h.points[0];
  return (
    <>
      <div className="body-hero">
        <b className="mono body-big" aria-label={`${num(h.weightKg)} kg`}>
          {num(h.weightKg)}
        </b>
        <span className="body-unit" aria-hidden="true">
          kg
        </span>
        <span style={{ flex: 1 }} />
        {h.weekChangeKg != null && (
          <span className={`pl ${h.pace === "behind" ? "warn" : "ok"}`}>
            {signed(h.weekChangeKg)} this week
            {h.pace === "on"
              ? " · on pace"
              : h.pace === "behind"
                ? " · behind pace"
                : ""}
          </span>
        )}
      </div>
      <WeightChart points={h.points} targetKg={h.targetKg} />
      <div className="strip body-strip">
        <div>
          <b className="mono">{first ? num(first.kg) : "—"}</b>
          <span>Start{first ? ` · ${dayMonth(first.date)}` : ""}</span>
        </div>
        <div>
          <b className="mono" style={{ color: "var(--cyan)" }}>
            {num(h.weightKg)}
          </b>
          <span>Now</span>
        </div>
        <div>
          <b className="mono">{h.targetKg != null ? num(h.targetKg) : "—"}</b>
          <span>Target{h.targetDate ? ` · ${monthOf(h.targetDate)}` : ""}</span>
        </div>
        <div>
          <b className="mono">
            {h.weeks}
            <i>wk</i>
          </b>
          <span>Logged weekly</span>
        </div>
      </div>
    </>
  );
}

/** The C3.5a weight line (cyan) and the dashed violet target. */
function WeightChart({
  points,
  targetKg,
}: {
  points: { date: string; kg: number }[];
  targetKg: number | null;
}) {
  const g = chartGeometry(points, targetKg);
  if (!g) return null;
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const label = `Weight from ${num(first.kg)} kg on ${dayMonth(first.date)} to ${num(last.kg)} kg on ${dayMonth(last.date)}${
    targetKg != null ? `, target ${num(targetKg)} kg` : ""
  }`;
  return (
    <svg
      className="body-chart"
      viewBox="0 0 640 220"
      width="100%"
      height="220"
      role="img"
      aria-label={label}
    >
      {g.targetY != null && (
        <>
          <line
            x1="0"
            x2="640"
            y1={g.targetY}
            y2={g.targetY}
            stroke="#a78bfa"
            strokeDasharray="3 3"
          />
          <text
            x="638"
            y={Math.max(10, g.targetY - 4)}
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
      <text x="4" y="218" fontSize="9.5" fill="#8a8a98">
        {dayMonth(first.date)}
      </text>
      <text x="636" y="218" textAnchor="end" fontSize="9.5" fill="#8a8a98">
        {dayMonth(last.date)}
      </text>
    </svg>
  );
}

function MeasureTable({ rows }: { rows: MeasureRow[] }) {
  return (
    <table className="body-table">
      <thead>
        <tr>
          <th scope="col">Measure</th>
          <th scope="col">Now</th>
          <th scope="col">Week</th>
          <th scope="col">Start</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key}>
            <th scope="row">{r.label}</th>
            <td className="mono now">{measureValue(r.now, r.unit)}</td>
            <td
              className="mono"
              data-tone={r.week != null && r.week > 0 ? "up" : undefined}
            >
              {weekText(r.week)}
            </td>
            <td className="mono muted">{num(r.start)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Every measurement read, newest first: the day and what was taken. */
function HistoryList({ rows }: { rows: Measurement[] }) {
  return (
    <ol className="body-history" aria-label="Measurement history">
      {rows.map((m) => {
        const parts = MEASUREMENT_FIELDS.flatMap((f) => {
          const v = m[f.name];
          return v == null || v === ""
            ? []
            : [`${f.label} ${num(Number(v))} ${f.unit}`];
        });
        return (
          <li key={m.id}>
            <span className="mono">
              {m.measuredAt ? dayMonth(m.measuredAt) : "—"}
            </span>
            <span>{parts.join(" · ") || "—"}</span>
          </li>
        );
      })}
    </ol>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <span className="err" id={id}>
      {message}
    </span>
  ) : null;
}

/** Log weight (the weight alone) or Add measurement (any field). */
function MeasurementDialog({
  kind,
  clientFirst,
  onClose,
  onSave,
}: {
  kind: Exclude<MeasureDialog, null>;
  clientFirst: string;
  onClose: () => void;
  onSave: (values: MeasurementFormValues) => Promise<void>;
}) {
  const [error, setError] = useState<string | null>(null);
  const form = useForm<MeasurementFormValues>({
    resolver: kind === "weight" ? weightResolver : measurementResolver,
    defaultValues: EMPTY_MEASUREMENT,
  });
  useRewriteNumbers((inNewLanguage) =>
    MEASUREMENT_FIELDS.forEach((f) =>
      form.setValue(f.name, inNewLanguage(form.getValues(f.name))),
    ),
  );
  const { errors, isSubmitting } = form.formState;
  const fields =
    kind === "weight"
      ? MEASUREMENT_FIELDS.filter((f) => f.name === "weightKg")
      : MEASUREMENT_FIELDS;

  const submit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await onSave(values);
    } catch (e) {
      if (applyServerErrors(e, form.setError, MEASUREMENT_SERVER_FIELDS))
        return;
      setError(
        isCoachApiError(e) && e.offline
          ? "You're offline. Try again when you're back online."
          : isCoachApiError(e)
            ? e.message
            : "We couldn't save that. Try again.",
      );
    }
  });

  return (
    <Dialog
      title={
        kind === "weight" ? `Log weight for ${clientFirst}` : "Add measurement"
      }
      onClose={onClose}
    >
      <form noValidate onSubmit={(e) => void submit(e)} className="body-form">
        {error && <Notice tone="error">{error}</Notice>}
        <div className={kind === "weight" ? undefined : "body-form-grid"}>
          {fields.map((f) => {
            const id = `measure-${f.name}`;
            const message = errors[f.name]?.message;
            return (
              <div key={f.name}>
                <label className="fl" htmlFor={id}>
                  {f.label} ({f.unit})
                </label>
                <input
                  id={id}
                  className="fld"
                  inputMode="decimal"
                  autoComplete="off"
                  aria-invalid={!!message}
                  aria-describedby={message ? `${id}-err` : undefined}
                  {...form.register(f.name)}
                />
                <FieldError id={`${id}-err`} message={message} />
              </div>
            );
          })}
        </div>
        <span className="hint">
          Saved to {clientFirst}’s history as logged by you.
        </span>
        <div className="body-form-actions">
          <button type="button" className="btn sm ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn v sm" disabled={isSubmitting}>
            {isSubmitting ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
