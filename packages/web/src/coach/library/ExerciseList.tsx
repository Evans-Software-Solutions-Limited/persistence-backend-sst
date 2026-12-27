import {
  Fragment,
  useId,
  useState,
  type DragEvent,
  type KeyboardEvent,
} from "react";
import { useT } from "@/lib/useT";
import {
  IconChevronDown,
  IconGrip,
  IconPencil,
  IconPlus,
  IconSwap,
  IconUp,
  IconX,
} from "../ui/icons";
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
} from "./workoutBuilder";
import type { WorkoutErrors } from "./workoutForm";
import "./library.css";

export interface ExerciseListProps {
  exercises: BuilderExercise[];
  openKey: string | null;
  errors: WorkoutErrors;
  onToggle: (key: string) => void;
  onExercise: (index: number, next: BuilderExercise) => void;
  onRemoveExercise: (index: number) => void;
  /** Reorder (C12f): the arrows, the grip's arrow keys, and drag and drop. */
  onMoveExercise: (from: number, to: number) => void;
  onAddExercise: () => void;
  /** PER-262: one client's workout (C13b, C13g). Absent in the Library. */
  forClient?: ForClient;
}

/** What the cards gain when the workout is one client's. */
export interface ForClient {
  /** What the exercise replaced, for the "Was …" pill; else null. */
  wasName: (ex: BuilderExercise) => string | null;
  onSwap: (index: number) => void;
}

/**
 * The exercise cards with the C5 set editor: the Library's workout builder
 * (C12f) and one client's workout (C13b, PER-262) share them.
 */
export function ExerciseList(p: ExerciseListProps) {
  const t = useT();
  const letters = supersetLetters(p.exercises);
  const [reorder, setReorder] = useState(false);
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const drag = { dragging, over, setDragging, setOver };
  const card = (i: number) => {
    const ex = p.exercises[i]!;
    return (
      <ExerciseCard
        {...p}
        key={ex.key}
        ex={ex}
        index={i}
        count={p.exercises.length}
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
    <section aria-labelledby="ex-h" className="lib-list">
      <div className="lib-list-head">
        <h2 className="eb" id="ex-h">
          {t("webCoachTools:workoutBuilder.exercisesCount", {
            number: p.exercises.length,
          })}
        </h2>
        {p.exercises.length > 1 && (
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
      {p.exercises.length === 0 && (
        <p className="hint">{t("webCoachTools:workoutBuilder.noExercises")}</p>
      )}
      {supersetRuns(p.exercises).map((run) =>
        run.grouped ? (
          <div
            key={p.exercises[run.start]!.key}
            className="lib-ssgroup"
            role="group"
            aria-label={t("webCoachTools:workoutBuilder.superset", {
              letter: letters.get(p.exercises[run.start]!.supersetGroup!) ?? "",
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
  );
}

/** The server's limit on an exercise's note. */
const MAX_NOTE = 2000;

interface DragState {
  dragging: number | null;
  over: number | null;
  setDragging: (i: number | null) => void;
  setOver: (i: number | null) => void;
}

function ExerciseCard(
  p: ExerciseListProps & {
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
  const was = p.forClient?.wasName(ex) ?? null;
  const noteId = useId();
  // Once shown, the note stays while it's emptied and written again.
  const [noting, setNoting] = useState(!!ex.notes);
  const [justAdded, setJustAdded] = useState(false);
  const showNote = !!p.forClient && (noting || !!ex.notes);
  // C13g: exact numbers have − and +; ranges keep their two fields. Settled
  // when the card is first drawn: half-typed, a range can read as one number.
  const [ranged] = useState(() => reps.some((r) => r.min !== r.max));
  const exact = !!p.forClient && !ranged;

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
            {was && (
              <span className="pl plV">
                {t("webCoachTools:clientWorkout.was", { name: was })}
              </span>
            )}
          </span>
          <span className={p.open && !p.forClient ? "hint" : "hint mono"}>
            {p.open && !p.forClient ? ex.detail || closedLine : closedLine}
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
        {p.forClient ? (
          <button
            type="button"
            className="chip cw-swap"
            aria-label={t("webCoachTools:clientWorkout.swapNamed", { name })}
            onClick={() => p.forClient!.onSwap(index)}
          >
            <IconSwap size={16} />
            {t("webCoachTools:clientWorkout.swap")}
          </button>
        ) : (
          <span className="lib-chevron" aria-hidden="true" data-open={p.open}>
            <IconChevronDown size={16} />
          </span>
        )}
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
          {reps.map((r, si) => {
            return (
              <div
                key={si}
                className={exact ? "lib-setrow exact" : "lib-setrow"}
              >
                <span className="mono">
                  {t("webCoachTools:workoutBuilder.setNumber", {
                    number: si + 1,
                  })}
                </span>
                <span className="hint" aria-hidden="true">
                  {t("webCoachTools:workoutBuilder.reps")}
                </span>
                {exact && (
                  <button
                    type="button"
                    className="lib-sbtn"
                    aria-label={t("webCoachTools:clientWorkout.fewerReps", {
                      number: si + 1,
                    })}
                    disabled={r.min <= 1}
                    onClick={() => change(stepRepsBound(ex, si, "min", -1))}
                  >
                    −
                  </button>
                )}
                {(exact ? (["min"] as const) : (["min", "max"] as const)).map(
                  (bound) => {
                    const value = r[bound];
                    const input = (
                      <input
                        key={bound}
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={MAX_REPS}
                        aria-label={
                          exact
                            ? t("webCoachTools:clientWorkout.repsForSet", {
                                number: si + 1,
                              })
                            : bound === "min"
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
                  },
                )}
                {exact && (
                  <button
                    type="button"
                    className="lib-sbtn"
                    aria-label={t("webCoachTools:clientWorkout.moreReps", {
                      number: si + 1,
                    })}
                    disabled={r.max >= MAX_REPS}
                    onClick={() => change(stepRepsBound(ex, si, "min", 1))}
                  >
                    +
                  </button>
                )}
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
            );
          })}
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
            {!p.forClient ? (
              <button
                type="button"
                className="chip"
                onClick={() => change(sameRepsForAll(ex))}
              >
                {t("webCoachTools:workoutBuilder.sameReps")}
              </button>
            ) : (
              !showNote && (
                <button
                  type="button"
                  className="chip"
                  onClick={() => {
                    setNoting(true);
                    setJustAdded(true);
                  }}
                >
                  <IconPencil size={14} />
                  {t("webCoachTools:clientWorkout.addNote")}
                </button>
              )
            )}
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
          {showNote && (
            <div className="cw-note">
              <label className="fl" htmlFor={noteId}>
                {t("webCoachTools:clientWorkout.note")}
              </label>
              <textarea
                id={noteId}
                className="fld"
                rows={2}
                maxLength={MAX_NOTE}
                autoFocus={justAdded}
                onBlur={() => setJustAdded(false)}
                value={ex.notes ?? ""}
                onChange={(e) =>
                  change({ ...ex, notes: e.target.value || null })
                }
              />
            </div>
          )}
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
