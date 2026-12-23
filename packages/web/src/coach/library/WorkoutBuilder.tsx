import {
  Fragment,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { useT } from "@/lib/useT";
import {
  IconChevronDown,
  IconGrip,
  IconPlus,
  IconUp,
  IconX,
} from "../ui/icons";
import { BackLink, Dialog, Notice, Toggle } from "../ui/parts";
import { clientsLabel, type WorkoutUse } from "./programmes";
import type { WorkoutVisibility } from "./types";
import {
  MAX_REPS,
  MAX_SETS,
  REST_STEP,
  addSet,
  removeSet,
  repsOf,
  restLabel,
  sameRepsForAll,
  setRepsBound,
  setsLine,
  shownName,
  stepRepsBound,
  stepRest,
  supersetLetters,
  supersetRuns,
  type BuilderExercise,
  type WorkoutValues,
} from "./workoutBuilder";
import type { WorkoutErrors } from "./workoutForm";
import "./library.css";

export interface WorkoutBuilderProps {
  isNew: boolean;
  back: { to: string; label: string } | { onBack: () => void; label: string };
  values: WorkoutValues;
  openKey: string | null;
  /** Shown only after Save was pressed, or while a field is wrong (S9). */
  errors: WorkoutErrors;
  uses: WorkoutUse[];
  offline: boolean;
  busy: boolean;
  notice: string | null;
  error: string | null;
  discardAsk: boolean;
  onName: (v: string) => void;
  onDescription: (v: string) => void;
  onVisibility: (v: WorkoutVisibility) => void;
  onShowInOwnerLibrary: (v: boolean) => void;
  onToggle: (key: string) => void;
  onExercise: (index: number, next: BuilderExercise) => void;
  onRemoveExercise: (index: number) => void;
  /** Reorder (C12f): the arrows, the grip's arrow keys, and drag and drop. */
  onMoveExercise: (from: number, to: number) => void;
  onAddExercise: () => void;
  onCancel: () => void;
  onSave: () => void;
  onKeepEditing: () => void;
  onDiscard: () => void;
  /** C12g, rendered over the builder. */
  children?: ReactNode;
}

const VISIBILITY = [
  [
    "private",
    "webCoachTools:workoutBuilder.private",
    "webCoachTools:workoutBuilder.onlyYou",
  ],
  [
    "friends",
    "webCoachTools:workoutBuilder.friends",
    "webCoachTools:workoutBuilder.yourCircle",
  ],
] as const;
const PUBLIC = [
  "public",
  "webCoachTools:workoutBuilder.public",
  "webCoachTools:workoutBuilder.anyone",
] as const;

/** C12f Workout builder with the C5 set editor, S7 and S9. */
export function WorkoutBuilder(p: WorkoutBuilderProps) {
  const t = useT();
  const v = p.values;
  const letters = supersetLetters(v.exercises);
  const [reorder, setReorder] = useState(false);
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const options =
    v.visibility === "public" ? [...VISIBILITY, PUBLIC] : VISIBILITY;
  const drag = { dragging, over, setDragging, setOver };
  const card = (i: number) => {
    const ex = v.exercises[i]!;
    return (
      <ExerciseCard
        {...p}
        key={ex.key}
        ex={ex}
        index={i}
        count={v.exercises.length}
        letter={
          ex.supersetGroup === null
            ? null
            : (letters.get(ex.supersetGroup) ?? null)
        }
        open={p.openKey === ex.key}
        error={p.errors.byExercise[i] ?? null}
        reorder={reorder}
        drag={drag}
      />
    );
  };
  return (
    <>
      {"to" in p.back ? (
        <BackLink to={p.back.to} label={p.back.label} />
      ) : (
        <button
          type="button"
          className="back-link lk quiet"
          onClick={p.back.onBack}
        >
          ← {p.back.label}
        </button>
      )}
      <header className="lib-head">
        <div>
          <h1 className="h1">
            {p.isNew
              ? t("webCoachTools:workoutBuilder.createTitle")
              : t("webCoachTools:workoutBuilder.editTitle")}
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
            : t("webCoachTools:workoutBuilder.save")}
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
        <section aria-labelledby="ex-h" className="lib-list">
          <div className="lib-list-head">
            <h2 className="eb" id="ex-h">
              {t("webCoachTools:workoutBuilder.exercisesCount", {
                number: v.exercises.length,
              })}
            </h2>
            {v.exercises.length > 1 && (
              <button
                type="button"
                className="lk"
                style={{ minHeight: 32 }}
                aria-pressed={reorder}
                onClick={() => setReorder(!reorder)}
              >
                {reorder
                  ? t("common:done")
                  : t("webCoachTools:workoutBuilder.reorder")}
              </button>
            )}
          </div>
          {v.exercises.length === 0 && (
            <p className="hint">
              {t("webCoachTools:workoutBuilder.noExercises")}
            </p>
          )}
          {supersetRuns(v.exercises).map((run) =>
            run.grouped ? (
              <div
                key={v.exercises[run.start]!.key}
                className="lib-ssgroup"
                role="group"
                aria-label={t("webCoachTools:workoutBuilder.superset", {
                  letter:
                    letters.get(v.exercises[run.start]!.supersetGroup!) ?? "",
                })}
              >
                {run.indexes.map(card)}
              </div>
            ) : (
              card(run.start)
            ),
          )}
          {p.errors.exercises && (
            <span className="err" role="alert">
              {p.errors.exercises}
            </span>
          )}
          <button type="button" className="lib-dash" onClick={p.onAddExercise}>
            <IconPlus size={16} />
            {t("webCoachTools:workoutBuilder.addExercise")}
          </button>
        </section>
        <aside className="lib-side">
          <div>
            <label className="fl" htmlFor="w-name">
              {t("webCoachTools:workoutBuilder.nameLabel")}
            </label>
            <input
              id="w-name"
              className="fld"
              placeholder={t("webCoachTools:workoutBuilder.namePlaceholder")}
              value={v.name}
              aria-invalid={!!p.errors.name}
              onChange={(e) => p.onName(e.target.value)}
            />
            {p.errors.name && <span className="err">{p.errors.name}</span>}
          </div>
          <div>
            <label className="fl" htmlFor="w-desc">
              {t("webCoachTools:workoutBuilder.description")}
              <span className="sub">
                {t("webCoachTools:workoutBuilder.optional")}
              </span>
            </label>
            <textarea
              id="w-desc"
              className="fld"
              rows={3}
              placeholder={t(
                "webCoachTools:workoutBuilder.descriptionPlaceholder",
              )}
              value={v.description}
              onChange={(e) => p.onDescription(e.target.value)}
            />
          </div>
          <div>
            <span className="fl" id="vis-l">
              {t("webCoachTools:workoutBuilder.visibility")}
            </span>
            <div className="seg" role="radiogroup" aria-labelledby="vis-l">
              {options.map(([value, title, sub]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={v.visibility === value}
                  onClick={() => p.onVisibility(value)}
                >
                  {t(title)} · {t(sub)}
                </button>
              ))}
            </div>
          </div>
          <div className="row">
            <span className="tx">
              <span className="n">
                {t("webCoachTools:workoutBuilder.showInMine")}
              </span>
              <span className="s" style={{ whiteSpace: "normal" }}>
                {t("webCoachTools:workoutBuilder.showInMineHint")}
              </span>
            </span>
            <Toggle
              checked={v.showInOwnerLibrary}
              label={t("webCoachTools:workoutBuilder.showInMine")}
              onChange={p.onShowInOwnerLibrary}
            />
          </div>
          <div>
            <h3 className="st" style={{ margin: 0 }}>
              {t("webCoachTools:workoutBuilder.howSetsWork")}
            </h3>
            <p className="hint" style={{ margin: "4px 0 0" }}>
              {t("webCoachTools:workoutBuilder.howSetsWorkHint", {
                sets: MAX_SETS,
                reps: MAX_REPS,
              })}
            </p>
          </div>
          {p.uses.length > 0 && (
            <div>
              <h3 className="st" style={{ margin: 0 }}>
                {t("webCoachTools:workouts.inProgrammes")}
              </h3>
              {p.uses.map((u) => (
                <div
                  key={u.programmeId}
                  className="row"
                  style={{ padding: "9px 0" }}
                >
                  <span className="tx">
                    <span className="n">{u.name}</span>
                  </span>
                  <span className="mono hint">{clientsLabel(u.clients)}</span>
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>
      {p.children}
      {p.discardAsk && (
        <Dialog
          title={t("webCoachTools:programmeBuilder.discardTitle")}
          onClose={p.onKeepEditing}
        >
          <p className="sub" style={{ margin: 0 }}>
            {t("webCoachTools:workoutBuilder.discardBody")}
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

interface DragState {
  dragging: number | null;
  over: number | null;
  setDragging: (i: number | null) => void;
  setOver: (i: number | null) => void;
}

function ExerciseCard(
  p: WorkoutBuilderProps & {
    ex: BuilderExercise;
    index: number;
    count: number;
    letter: string | null;
    open: boolean;
    error: string | null;
    reorder: boolean;
    drag: DragState;
  },
) {
  const t = useT();
  const { ex, index, drag } = p;
  const change = (next: BuilderExercise) => p.onExercise(index, next);
  const reps = repsOf(ex);
  const closedLine = `${setsLine(ex)} · ${t("webCoachTools:workoutBuilder.restLine", { time: restLabel(ex.restSeconds) })}`;
  const name = shownName(ex);

  function onGripKey(e: KeyboardEvent) {
    if (e.key === "ArrowUp" && index > 0) {
      e.preventDefault();
      p.onMoveExercise(index, index - 1);
    } else if (e.key === "ArrowDown" && index < p.count - 1) {
      e.preventDefault();
      p.onMoveExercise(index, index + 1);
    }
  }
  // The grip is the handle: the card is draggable only while it is held, so
  // the reps inputs inside keep normal mouse selection (Inspector Brad, #651).
  const [held, setHeld] = useState(false);
  const dragProps = {
    draggable: held,
    onDragStart: (e: DragEvent) => {
      // A text drag from an input bubbles here too; only the grip moves cards.
      if (!held) return;
      drag.setDragging(index);
      e.dataTransfer.effectAllowed = "move";
    },
    onDragOver: (e: DragEvent) => {
      e.preventDefault();
      drag.setOver(index);
    },
    onDragEnd: () => {
      setHeld(false);
      drag.setDragging(null);
      drag.setOver(null);
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      if (drag.dragging !== null && drag.dragging !== index) {
        p.onMoveExercise(drag.dragging, index);
      }
      drag.setDragging(null);
      drag.setOver(null);
    },
  };

  return (
    <div
      className="lib-xcard"
      data-open={p.open || undefined}
      data-dragging={drag.dragging === index || undefined}
      data-over={
        drag.over === index && drag.dragging !== index ? true : undefined
      }
      {...dragProps}
    >
      <div className="lib-card-head">
        <button
          type="button"
          className="lib-grip"
          aria-label={t("webCoachTools:workoutBuilder.moveGrip", {
            name,
            number: index + 1,
            total: p.count,
          })}
          onKeyDown={onGripKey}
          onPointerDown={() => {
            setHeld(true);
            // Let go wherever the pointer is released, not only on the grip
            // (a mouse has no implicit capture), #651.
            window.addEventListener("pointerup", () => setHeld(false), {
              once: true,
            });
          }}
          onPointerCancel={() => setHeld(false)}
        >
          <IconGrip size={16} />
        </button>
        <button
          type="button"
          className="tx"
          aria-expanded={p.open}
          onClick={() => p.onToggle(ex.key)}
        >
          <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <b>{name}</b>
            {p.letter && (
              <span className="lib-sspl">
                {t("webCoachTools:workoutBuilder.supersetBadge", {
                  letter: p.letter,
                })}
              </span>
            )}
          </span>
          <span className={p.open ? "hint" : "hint mono"}>
            {p.open ? ex.detail || closedLine : closedLine}
          </span>
        </button>
        {p.reorder && (
          <>
            <button
              type="button"
              className="lib-round"
              aria-label={t("webCoachTools:programmeBuilder.moveUp", { name })}
              disabled={index === 0}
              onClick={() => p.onMoveExercise(index, index - 1)}
            >
              <IconUp size={16} />
            </button>
            <button
              type="button"
              className="lib-round"
              aria-label={t("webCoachTools:programmeBuilder.moveDown", {
                name,
              })}
              disabled={index === p.count - 1}
              onClick={() => p.onMoveExercise(index, index + 1)}
            >
              <span
                style={{ display: "inline-flex", transform: "rotate(180deg)" }}
              >
                <IconUp size={16} />
              </span>
            </button>
          </>
        )}
        <span className="lib-chevron" aria-hidden="true" data-open={p.open}>
          <IconChevronDown size={16} />
        </span>
        <button
          type="button"
          className="lib-round"
          aria-label={t("webCoachTools:programmeBuilder.removeNamed", { name })}
          onClick={() => p.onRemoveExercise(index)}
        >
          <IconX size={16} />
        </button>
      </div>
      {p.open && (
        <div
          role="group"
          aria-label={t("webCoachTools:workoutBuilder.setsFor", { name })}
          style={{ marginTop: 8 }}
        >
          {reps.map((r, si) => (
            <div key={si} className="lib-setrow">
              <span className="mono">
                {t("webCoachTools:workoutBuilder.setNumber", {
                  number: si + 1,
                })}
              </span>
              <span className="hint" aria-hidden="true">
                {t("webCoachTools:workoutBuilder.reps")}
              </span>
              {(["min", "max"] as const).map((bound) => {
                const value = r[bound];
                const input = (
                  <input
                    key={bound}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={MAX_REPS}
                    aria-label={
                      bound === "min"
                        ? t("webCoachTools:workoutBuilder.repsFrom", {
                            number: si + 1,
                          })
                        : t("webCoachTools:workoutBuilder.repsTo", {
                            number: si + 1,
                          })
                    }
                    aria-invalid={
                      value < 1 ||
                      value > MAX_REPS ||
                      r.max < r.min ||
                      undefined
                    }
                    value={value}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                        e.preventDefault();
                        change(
                          stepRepsBound(
                            ex,
                            si,
                            bound,
                            e.key === "ArrowUp" ? 1 : -1,
                          ),
                        );
                      }
                    }}
                    onChange={(e) =>
                      change(
                        setRepsBound(
                          ex,
                          si,
                          bound,
                          e.target.valueAsNumber,
                          true,
                        ),
                      )
                    }
                  />
                );
                return bound === "min" ? (
                  input
                ) : (
                  <Fragment key="max">
                    <span className="hint" aria-hidden="true">
                      –
                    </span>
                    {input}
                  </Fragment>
                );
              })}
              {reps.length > 1 ? (
                <button
                  type="button"
                  className="lib-sbtn bare"
                  aria-label={t("webCoachTools:workoutBuilder.removeSet", {
                    number: si + 1,
                  })}
                  onClick={() => change(removeSet(ex, si))}
                >
                  <IconX size={14} />
                </button>
              ) : (
                <span />
              )}
            </div>
          ))}
          {p.error && (
            <span className="err" role="alert">
              {p.error}
            </span>
          )}
          <div className="lib-tools">
            <button
              type="button"
              className="chip"
              disabled={reps.length >= MAX_SETS}
              onClick={() => change(addSet(ex))}
            >
              <IconPlus size={14} />
              {t("webCoachTools:workoutBuilder.addSet")}
            </button>
            <button
              type="button"
              className="chip"
              onClick={() => change(sameRepsForAll(ex))}
            >
              {t("webCoachTools:workoutBuilder.sameReps")}
            </button>
            <span style={{ flex: 1 }} />
            <span
              className="hint"
              style={{ marginRight: 4 }}
              id={`rest-${ex.key}`}
            >
              {t("webCoachTools:workoutBuilder.rest")}
            </span>
            <span
              role="group"
              aria-labelledby={`rest-${ex.key}`}
              style={{ display: "inline-flex", alignItems: "center", gap: 8 }}
            >
              <button
                type="button"
                className="lib-sbtn"
                aria-label={t("webCoachTools:workoutBuilder.lessRest")}
                disabled={ex.restSeconds !== null && ex.restSeconds <= 0}
                onClick={() => change(stepRest(ex, -REST_STEP))}
              >
                −
              </button>
              <span className="lib-rest">{restLabel(ex.restSeconds)}</span>
              <button
                type="button"
                className="lib-sbtn"
                aria-label={t("webCoachTools:workoutBuilder.moreRest")}
                onClick={() => change(stepRest(ex, REST_STEP))}
              >
                +
              </button>
            </span>
          </div>
        </div>
      )}
      {!p.open && p.error && (
        <span className="err" role="alert">
          {p.error}
        </span>
      )}
    </div>
  );
}
