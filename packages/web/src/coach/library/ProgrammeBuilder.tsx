import { useState, type KeyboardEvent } from "react";
import { PROGRAM_LIMITS } from "@persistence/form-limits";
import { useT } from "@/lib/useT";
import { IconGrip, IconPlus, IconSearch, IconUp, IconX } from "../ui/icons";
import { Avatar, BackLink, Dialog, Notice } from "../ui/parts";
import { builderNote, runsLine } from "./programmes";
import type { ProgrammeValues } from "./programmeForm";
import "./library.css";

export interface BuilderEntry {
  key: string;
  name: string;
  line: string;
}

export interface AddWorkoutRow {
  id: string;
  name: string;
  line: string;
}

export interface ProgrammeBuilderProps {
  isNew: boolean;
  backTo: string;
  backLabel: string;
  values: ProgrammeValues;
  entries: BuilderEntry[];
  errors: Partial<Record<keyof ProgrammeValues, string>>;
  clients: { initials: string; name: string }[];
  offline: boolean;
  busy: boolean;
  notice: string | null;
  error: string | null;
  discardAsk: boolean;
  /** C12h: null when closed. */
  addRows: AddWorkoutRow[] | null;
  addQuery: string;
  onName: (v: string) => void;
  onDescription: (v: string) => void;
  onDuration: (v: "fixed" | "ongoing") => void;
  onWeeks: (v: number) => void;
  onDays: (v: number) => void;
  onMove: (from: number, to: number) => void;
  onRemove: (index: number) => void;
  onOpenAdd: () => void;
  onCloseAdd: () => void;
  onAddQuery: (q: string) => void;
  onAddWorkout: (workoutId: string) => void;
  onCreateWorkout: () => void;
  onCancel: () => void;
  onSave: () => void;
  onKeepEditing: () => void;
  onDiscard: () => void;
}

const L = PROGRAM_LIMITS;

/** C12c Programme builder, C12h, S8, S13 and S14. */
export function ProgrammeBuilder(p: ProgrammeBuilderProps) {
  const t = useT();
  const v = p.values;
  const preview = p.entries.slice(
    0,
    Math.max(1, Math.min(p.entries.length, 8)),
  );
  return (
    <>
      <BackLink to={p.backTo} label={p.backLabel} />
      <header className="lib-head">
        <div>
          <p className="eb" style={{ margin: 0 }}>
            {p.isNew
              ? t("webCoachTools:programmes.new")
              : t("webCoachTools:programmeBuilder.editEyebrow")}
          </p>
          <h1 className="h1">
            {v.name.trim() || t("webCoachTools:programmes.new")}
          </h1>
        </div>
        <button type="button" className="btn ghost sm" onClick={p.onCancel}>
          {t("common:cancel")}
        </button>
        <button
          type="button"
          className="btn v sm"
          onClick={p.onSave}
          disabled={p.busy || p.offline}
        >
          {p.busy
            ? t("webCoachTools:say.saving")
            : p.isNew
              ? t("webCoachTools:programmeBuilder.create")
              : t("webCoachTools:programmeBuilder.saveChanges")}
        </button>
      </header>
      {p.offline && (
        <Notice tone="info">
          {t("webCoachTools:programmeBuilder.offlineStays")}
        </Notice>
      )}
      {p.notice && <Notice tone="info">{p.notice}</Notice>}
      {p.error && <Notice tone="error">{p.error}</Notice>}
      <div className="lib-split">
        <section style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div>
            <label className="fl" htmlFor="prog-name">
              {t("webCoachTools:programmeBuilder.name")}
            </label>
            <input
              id="prog-name"
              className="fld"
              placeholder={t("webCoachTools:programmeBuilder.namePlaceholder")}
              value={v.name}
              aria-invalid={!!p.errors.name}
              aria-describedby={p.errors.name ? "prog-name-err" : undefined}
              onChange={(e) => p.onName(e.target.value)}
            />
            {p.errors.name && (
              <span className="err" id="prog-name-err">
                {p.errors.name}
              </span>
            )}
          </div>
          <div>
            <label className="fl" htmlFor="prog-desc">
              {t("webCoachTools:programmeBuilder.description")}
            </label>
            <textarea
              id="prog-desc"
              className="fld"
              rows={2}
              placeholder={t(
                "webCoachTools:programmeBuilder.descriptionPlaceholder",
              )}
              value={v.description}
              aria-invalid={!!p.errors.description}
              onChange={(e) => p.onDescription(e.target.value)}
            />
            {p.errors.description ? (
              <span className="err">{p.errors.description}</span>
            ) : (
              <span className="hint">
                {t("webCoachTools:programmeBuilder.descriptionPlaceholder")}
              </span>
            )}
          </div>
          <div style={{ display: "flex", gap: 24, flexWrap: "wrap" }}>
            <div>
              <span className="fl" id="dur-l">
                {t("webCoachTools:programmeBuilder.duration")}
              </span>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <div className="seg" role="radiogroup" aria-labelledby="dur-l">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={v.duration === "fixed"}
                    onClick={() => p.onDuration("fixed")}
                  >
                    {t("webCoachTools:programmeBuilder.fixedWeeks")}
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={v.duration === "ongoing"}
                    onClick={() => p.onDuration("ongoing")}
                  >
                    {t("webCoachTools:say.ongoing")}
                  </button>
                </div>
                {v.duration === "fixed" && (
                  <label className="lib-stepper">
                    <input
                      type="number"
                      inputMode="numeric"
                      aria-label={t(
                        "webCoachTools:programmeBuilder.weeksLabel",
                      )}
                      min={L.minWeeks}
                      max={L.maxWeeks}
                      value={Number.isNaN(v.weeks) ? "" : v.weeks}
                      aria-invalid={!!p.errors.weeks}
                      onChange={(e) => p.onWeeks(e.target.valueAsNumber)}
                    />
                    <span className="sub">
                      {t("webCoachTools:programmeBuilder.weeksUnit")}
                    </span>
                  </label>
                )}
              </div>
              {p.errors.weeks && <span className="err">{p.errors.weeks}</span>}
            </div>
            <div>
              <span className="fl" id="days-l">
                {t("webCoachTools:programmeBuilder.daysPerWeek")}
              </span>
              <div
                className="lib-stepper"
                role="group"
                aria-labelledby="days-l"
              >
                <button
                  type="button"
                  className="ibtn"
                  aria-label={t("webCoachTools:programmeBuilder.fewerDays")}
                  disabled={v.daysPerWeek <= L.minDaysPerWeek}
                  onClick={() => p.onDays(v.daysPerWeek - 1)}
                >
                  −
                </button>
                <span className="val" aria-live="polite">
                  {v.daysPerWeek}
                </span>
                <button
                  type="button"
                  className="ibtn"
                  aria-label={t("webCoachTools:programmeBuilder.moreDays")}
                  disabled={v.daysPerWeek >= L.maxDaysPerWeek}
                  onClick={() => p.onDays(v.daysPerWeek + 1)}
                >
                  +
                </button>
              </div>
              {p.errors.daysPerWeek ? (
                <span className="err">{p.errors.daysPerWeek}</span>
              ) : (
                <span className="hint">
                  {t("webCoachTools:programmeBuilder.daysHint")}
                </span>
              )}
            </div>
          </div>
          <OrderList {...p} />
        </section>
        <aside className="lib-side" aria-labelledby="runs-h">
          <h2 className="h2" id="runs-h">
            {t("webCoachTools:programmeBuilder.howItRuns")}
          </h2>
          <span className="hint">
            {t("webCoachTools:programmeBuilder.howItRunsHint")}
          </span>
          {p.entries.length === 0 ? (
            <p className="hint">
              {t("webCoachTools:programmeBuilder.addToSee")}
            </p>
          ) : (
            <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {preview.map((e, i) => (
                <li key={e.key} className="row">
                  <span className="lib-num">{i + 1}</span>
                  <span className="tx">
                    <span className="n">{e.name}</span>
                  </span>
                  {i === 0 && (
                    <span className="lib-next">
                      {t("webCoachTools:programmes.next")}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          )}
          {p.entries.length > 0 && (
            <span className="hint">
              {runsLine(
                v.duration === "ongoing" ? null : v.weeks || null,
                v.daysPerWeek,
              )}
            </span>
          )}
          {!p.isNew && (
            <>
              <span className="fl" style={{ marginTop: 8 }}>
                {t("webCoachTools:programmeBuilder.clientsOnItCount", {
                  number: p.clients.length,
                })}
              </span>
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                {p.clients.map((c) => (
                  <span key={c.name} title={c.name}>
                    <Avatar initials={c.initials} seed={c.name} size={28} />
                  </span>
                ))}
              </div>
            </>
          )}
        </aside>
      </div>
      {p.addRows !== null && <AddWorkoutDialog {...p} rows={p.addRows} />}
      {p.discardAsk && (
        <Dialog
          title={t("webCoachTools:programmeBuilder.discardTitle")}
          onClose={p.onKeepEditing}
        >
          <p className="sub" style={{ margin: 0 }}>
            {t("webCoachTools:programmeBuilder.discardBody")}
          </p>
          <div className="footer-bar">
            <button
              type="button"
              className="btn ghost sm"
              onClick={p.onKeepEditing}
            >
              {t("webCoachTools:programmeBuilder.keepEditing")}
            </button>
            <button type="button" className="btn dang sm" onClick={p.onDiscard}>
              {t("webCoachTools:programmeBuilder.discard")}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}

function OrderList(p: ProgrammeBuilderProps) {
  const t = useT();
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const n = p.entries.length;

  function onKey(e: KeyboardEvent, index: number) {
    if (e.key === "ArrowUp" && index > 0) {
      e.preventDefault();
      p.onMove(index, index - 1);
    } else if (e.key === "ArrowDown" && index < n - 1) {
      e.preventDefault();
      p.onMove(index, index + 1);
    }
  }

  return (
    <section aria-labelledby="wo-h">
      <div style={{ display: "flex", alignItems: "baseline", gap: 12 }}>
        <h2 className="h2" id="wo-h" style={{ flex: 1 }}>
          {t("webCoachTools:programmes.workoutsInOrder")}
        </h2>
        {n > 1 && (
          <span className="hint">{t("webCoachTools:programmes.cycle")}</span>
        )}
      </div>
      <ol
        aria-label={t("webCoachTools:programmes.workoutsInOrder")}
        style={{ listStyle: "none", margin: 0, padding: 0 }}
      >
        {p.entries.map((e, i) => (
          <li
            key={e.key}
            className="lib-order-row"
            draggable
            data-dragging={dragging === i || undefined}
            data-over={over === i && dragging !== i ? true : undefined}
            onDragStart={(ev) => {
              setDragging(i);
              ev.dataTransfer.effectAllowed = "move";
            }}
            onDragOver={(ev) => {
              ev.preventDefault();
              setOver(i);
            }}
            onDragEnd={() => {
              setDragging(null);
              setOver(null);
            }}
            onDrop={(ev) => {
              ev.preventDefault();
              if (dragging !== null) p.onMove(dragging, i);
              setDragging(null);
              setOver(null);
            }}
          >
            <button
              type="button"
              className="lib-grip"
              aria-label={t("webCoachTools:programmeBuilder.moveGrip", {
                name: e.name,
                number: i + 1,
                total: n,
              })}
              onKeyDown={(ev) => onKey(ev, i)}
            >
              <IconGrip size={16} />
            </button>
            <span className="lib-num">{i + 1}</span>
            <span className="tx" style={{ flex: 1, minWidth: 0 }}>
              <span className="n" style={{ display: "block" }}>
                {e.name}
              </span>
              <span className="s">{e.line}</span>
            </span>
            <button
              type="button"
              className="ibtn"
              aria-label={t("webCoachTools:programmeBuilder.moveUp", {
                name: e.name,
              })}
              disabled={i === 0}
              onClick={() => p.onMove(i, i - 1)}
            >
              <IconUp size={16} />
            </button>
            <button
              type="button"
              className="ibtn"
              aria-label={t("webCoachTools:programmeBuilder.moveDown", {
                name: e.name,
              })}
              disabled={i === n - 1}
              onClick={() => p.onMove(i, i + 1)}
            >
              <span
                style={{ display: "inline-flex", transform: "rotate(180deg)" }}
              >
                <IconUp size={16} />
              </span>
            </button>
            <button
              type="button"
              className="ibtn danger"
              aria-label={t("webCoachTools:programmeBuilder.removeNamed", {
                name: e.name,
              })}
              onClick={() => p.onRemove(i)}
            >
              <IconX size={16} />
            </button>
          </li>
        ))}
      </ol>
      {p.errors.workouts && (
        <span className="err" role="alert">
          {p.errors.workouts}
        </span>
      )}
      <button
        type="button"
        className="lk"
        style={{ marginTop: 8 }}
        onClick={p.onOpenAdd}
        disabled={n >= L.maxWorkouts}
      >
        <IconPlus size={16} />
        {t("webCoachTools:programmeBuilder.addWorkout")}
      </button>
      <p className="hint">{builderNote()}</p>
    </section>
  );
}

function AddWorkoutDialog(
  p: ProgrammeBuilderProps & { rows: AddWorkoutRow[] },
) {
  const t = useT();
  return (
    <Dialog
      title={t("webCoachTools:programmeBuilder.addTitle")}
      onClose={p.onCloseAdd}
    >
      <span className="sub" style={{ marginTop: -8 }}>
        {t("webCoachTools:programmeBuilder.addHint")}
      </span>
      <label className="search-field">
        <IconSearch size={16} />
        <span className="sr-only">
          {t("webCoachTools:programmeBuilder.searchWorkouts")}
        </span>
        <input
          type="search"
          className="fld"
          placeholder={t("webCoachTools:programmeBuilder.searchWorkouts")}
          value={p.addQuery}
          onChange={(e) => p.onAddQuery(e.target.value)}
        />
      </label>
      <div
        className="lib-dlg-list"
        role="list"
        aria-label={t("webCoachTools:programmeBuilder.yourWorkouts")}
      >
        {p.rows.length === 0 ? (
          <p className="hint">
            {p.addQuery
              ? t("webCoachTools:programmeBuilder.noMatch")
              : t("webCoachTools:programmeBuilder.noneYet")}
          </p>
        ) : (
          p.rows.map((r) => (
            <div key={r.id} className="row" role="listitem">
              <span className="tx">
                <span className="n">{r.name}</span>
                <span className="s">{r.line}</span>
              </span>
              <button
                type="button"
                className="act"
                aria-label={t("webCoachTools:programmeBuilder.addNamed", {
                  name: r.name,
                })}
                onClick={() => p.onAddWorkout(r.id)}
              >
                {t("webCoachTools:programmeBuilder.add")}
              </button>
            </div>
          ))
        )}
      </div>
      <div className="footer-bar" style={{ justifyContent: "space-between" }}>
        <span className="sub">
          {t("webCoachTools:programmeBuilder.notInLibrary")}
        </span>
        <button
          type="button"
          className="btn ghost sm"
          onClick={p.onCreateWorkout}
        >
          <IconPlus size={16} />
          {t("webCoachTools:programmeBuilder.createWorkout")}
        </button>
      </div>
    </Dialog>
  );
}
