import { useState } from "react";
import { useForm } from "react-hook-form";
import { applyServerErrors } from "@/lib/form";
import { useT } from "@/lib/useT";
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
  measurementResolver,
  measurementServerFields,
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
  const t = useT();
  const [history, setHistory] = useState(false);
  return (
    <div className="ctab-grid body-grid">
      <section aria-label={t("webCoach:say.weight")}>
        <HeroBlock hero={hero} clientFirst={clientFirst} />
      </section>
      <section aria-labelledby="measure-head">
        <div className="ctab-head">
          <h2 id="measure-head" className="eb">
            {table.kind === "ready" && table.data.latestAt
              ? t("webCoach:body.measurementsOn", {
                  date: dayMonth(table.data.latestAt),
                })
              : t("webCoach:body.measurements")}
          </h2>
          {table.kind === "ready" && table.data.history.length > 0 && (
            <button
              type="button"
              className="lk ctab-lk"
              aria-expanded={history}
              onClick={() => setHistory((v) => !v)}
            >
              {history
                ? t("webCoach:body.hideHistory")
                : t("webCoach:body.history")}
            </button>
          )}
        </div>
        {stateLine(table, { what: "measurements", clientFirst }) ??
          (table.kind === "ready" &&
            (table.data.rows.length === 0 ? (
              <SectionLine>
                {t("webCoach:body.noMeasurements", { name: clientFirst })}
              </SectionLine>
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
            {t("webCoach:body.logWeightFor", { name: clientFirst })}
          </button>
          <button
            type="button"
            className="btn sm ghost"
            onClick={() => onOpen("measurement")}
          >
            {t("webCoach:body.addMeasurement")}
          </button>
        </div>
        <span className="body-foot">
          {coachFirst != null
            ? t("webCoach:body.footnoteCoach", {
                coach: coachFirst,
                name: clientFirst,
              })
            : t("webCoach:body.footnoteYou", { name: clientFirst })}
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
  const t = useT();
  const line = stateLine(hero, { what: "weight", clientFirst });
  if (line || hero.kind !== "ready") return <>{line}</>;
  const h = hero.data;
  if (h.weightKg == null)
    return (
      <SectionLine>
        {t("webCoach:body.noWeighIns", { name: clientFirst })}
      </SectionLine>
    );
  const first = h.points[0];
  return (
    <>
      <div className="body-hero">
        <b
          className="mono body-big"
          aria-label={t("webCoach:body.kg", { kg: num(h.weightKg) })}
        >
          {num(h.weightKg)}
        </b>
        <span className="body-unit" aria-hidden="true">
          {t("webCoach:body.kgUnit")}
        </span>
        <span style={{ flex: 1 }} />
        {h.weekChangeKg != null && (
          <span className={`pl ${h.pace === "behind" ? "warn" : "ok"}`}>
            {h.pace === "on"
              ? t("webCoach:body.thisWeekOnPace", {
                  change: signed(h.weekChangeKg),
                })
              : h.pace === "behind"
                ? t("webCoach:body.thisWeekBehindPace", {
                    change: signed(h.weekChangeKg),
                  })
                : t("webCoach:body.thisWeek", {
                    change: signed(h.weekChangeKg),
                  })}
          </span>
        )}
      </div>
      <WeightChart points={h.points} targetKg={h.targetKg} />
      <div className="strip body-strip">
        <div>
          <b className="mono">{first ? num(first.kg) : "—"}</b>
          <span>
            {first
              ? t("webCoach:body.startOn", { date: dayMonth(first.date) })
              : t("webCoach:body.start")}
          </span>
        </div>
        <div>
          <b className="mono" style={{ color: "var(--cyan)" }}>
            {num(h.weightKg)}
          </b>
          <span>{t("webCoach:body.now")}</span>
        </div>
        <div>
          <b className="mono">{h.targetKg != null ? num(h.targetKg) : "—"}</b>
          <span>
            {h.targetDate
              ? t("webCoach:body.targetMonth", {
                  month: monthOf(h.targetDate),
                })
              : t("webCoach:body.target")}
          </span>
        </div>
        <div>
          <b className="mono">
            {h.weeks}
            <i>{t("webCoach:body.weeksUnit")}</i>
          </b>
          <span>{t("webCoach:body.loggedWeekly")}</span>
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
  const t = useT();
  const g = chartGeometry(points, targetKg);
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
  const t = useT();
  return (
    <table className="body-table">
      <thead>
        <tr>
          <th scope="col">{t("webCoach:body.measure")}</th>
          <th scope="col">{t("webCoach:body.now")}</th>
          <th scope="col">{t("webCoach:body.week")}</th>
          <th scope="col">{t("webCoach:body.start")}</th>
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
  const t = useT();
  return (
    <ol className="body-history" aria-label={t("webCoach:body.historyLabel")}>
      {rows.map((m) => {
        const parts = MEASUREMENT_FIELDS.flatMap((f) => {
          const v = m[f.name];
          return v == null || v === ""
            ? []
            : [`${t(f.labelKey)} ${num(Number(v))} ${f.unit}`];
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
  const t = useT();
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
      if (applyServerErrors(e, form.setError, measurementServerFields()))
        return;
      setError(
        isCoachApiError(e) && e.offline
          ? t("webCoach:say.offlineRetry")
          : isCoachApiError(e)
            ? e.message
            : t("webCoach:say.saveThatFailed"),
      );
    }
  });

  return (
    <Dialog
      title={
        kind === "weight"
          ? t("webCoach:body.logWeightFor", { name: clientFirst })
          : t("webCoach:body.addMeasurement")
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
                  {t(f.labelKey)} ({f.unit})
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
          {t("webCoach:body.savedTo", { name: clientFirst })}
        </span>
        <div className="body-form-actions">
          <button type="button" className="btn sm ghost" onClick={onClose}>
            {t("common:cancel")}
          </button>
          <button type="submit" className="btn v sm" disabled={isSubmitting}>
            {isSubmitting ? t("webCoach:say.saving") : t("webCoach:say.save")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
