import type { ReactNode } from "react";
import { IconChevronDown, IconPlus, IconUp, IconX } from "../ui/icons";
import { BackLink, Dialog, Notice, Toggle } from "../ui/parts";
import { usageLine, type WorkoutUse } from "./programmes";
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
  setReps,
  setsLine,
  stepReps,
  stepRest,
  supersetLetters,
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
  onMoveExercise: (index: number, by: -1 | 1) => void;
  onAddExercise: () => void;
  onCancel: () => void;
  onSave: () => void;
  onKeepEditing: () => void;
  onDiscard: () => void;
  /** C12g, rendered over the builder. */
  children?: ReactNode;
}

const VISIBILITY: [WorkoutVisibility, string, string][] = [
  ["private", "Private", "Only you"],
  ["friends", "Friends", "Your circle"],
];

/** C12f Workout builder with the C5 set editor, S7 and S9. */
export function WorkoutBuilder(p: WorkoutBuilderProps) {
  const v = p.values;
  const letters = supersetLetters(v.exercises);
  const options =
    v.visibility === "public"
      ? [
          ...VISIBILITY,
          ["public", "Public", "Anyone"] as [WorkoutVisibility, string, string],
        ]
      : VISIBILITY;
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
          <p className="eb" style={{ margin: 0 }}>
            Workouts
          </p>
          <h1 className="h1">{p.isNew ? "Create workout" : "Edit workout"}</h1>
        </div>
        <button type="button" className="btn ghost sm" onClick={p.onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="btn v sm"
          onClick={p.onSave}
          disabled={p.busy || p.offline}
        >
          {p.busy ? "Saving…" : "Save workout"}
        </button>
      </header>
      {p.offline && (
        <Notice tone="info">
          You’re offline. Your changes stay here; save when you’re back online.
        </Notice>
      )}
      {p.notice && <Notice tone="info">{p.notice}</Notice>}
      {p.error && <Notice tone="error">{p.error}</Notice>}
      <div className="lib-split">
        <section aria-labelledby="ex-h">
          <h2 className="h2" id="ex-h">
            Exercises · {v.exercises.length}
          </h2>
          {v.exercises.length === 0 && (
            <p className="hint">No exercises added</p>
          )}
          {v.exercises.map((ex, i) => (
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
            />
          ))}
          {p.errors.exercises && (
            <span className="err" role="alert">
              {p.errors.exercises}
            </span>
          )}
          <button
            type="button"
            className="lk"
            style={{ marginTop: 10 }}
            onClick={p.onAddExercise}
          >
            <IconPlus size={16} />
            Add exercise
          </button>
        </section>
        <aside className="lib-side">
          <div>
            <label className="fl" htmlFor="w-name">
              Workout name *
            </label>
            <input
              id="w-name"
              className="fld"
              placeholder="e.g. Upper Body"
              value={v.name}
              aria-invalid={!!p.errors.name}
              onChange={(e) => p.onName(e.target.value)}
            />
            {p.errors.name && <span className="err">{p.errors.name}</span>}
          </div>
          <div>
            <label className="fl" htmlFor="w-desc">
              Description <span className="sub">optional</span>
            </label>
            <textarea
              id="w-desc"
              className="fld"
              rows={3}
              placeholder="Optional notes — tempo, focus, coaching cues…"
              value={v.description}
              onChange={(e) => p.onDescription(e.target.value)}
            />
          </div>
          <div>
            <span className="fl" id="vis-l">
              Visibility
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
                  {title} · {sub}
                </button>
              ))}
            </div>
          </div>
          <div className="row">
            <span className="tx">
              <span className="n">Show in my workouts</span>
              <span className="s" style={{ whiteSpace: "normal" }}>
                Keep this workout in your own library. Off by default — it stays
                assignable to clients either way.
              </span>
            </span>
            <Toggle
              checked={v.showInOwnerLibrary}
              label="Show in my workouts"
              onChange={p.onShowInOwnerLibrary}
            />
          </div>
          <div>
            <h3 className="fl">How sets work</h3>
            <p className="hint" style={{ margin: 0 }}>
              Each set has its own reps. Weight is never prescribed: clients log
              it, and see last time’s weights as a hint. 1–{MAX_SETS} sets, 1–
              {MAX_REPS} reps.
            </p>
          </div>
          {p.uses.length > 0 && (
            <div>
              <h3 className="fl">In programmes</h3>
              {p.uses.map((u) => (
                <div key={u.programmeId} className="row">
                  <span className="tx">
                    <span className="n">{u.name}</span>
                    <span className="s">{usageLine(u)}</span>
                  </span>
                </div>
              ))}
              <p className="hint" style={{ margin: 0 }}>
                Changes apply to each client's next workout onward.
              </p>
            </div>
          )}
        </aside>
      </div>
      {p.children}
      {p.discardAsk && (
        <Dialog title="Discard your changes?" onClose={p.onKeepEditing}>
          <p className="sub" style={{ margin: 0 }}>
            Your edits to this workout won’t be saved.
          </p>
          <div className="footer-bar">
            <button
              type="button"
              className="btn ghost sm"
              onClick={p.onKeepEditing}
            >
              Keep editing
            </button>
            <button type="button" className="btn dang sm" onClick={p.onDiscard}>
              Discard
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}

function ExerciseCard(
  p: WorkoutBuilderProps & {
    ex: BuilderExercise;
    index: number;
    count: number;
    letter: string | null;
    open: boolean;
    error: string | null;
  },
) {
  const { ex, index } = p;
  const change = (next: BuilderExercise) => p.onExercise(index, next);
  const reps = repsOf(ex);
  return (
    <div className="lib-card">
      <div className="lib-card-head">
        <button
          type="button"
          className="tx"
          aria-expanded={p.open}
          onClick={() => p.onToggle(ex.key)}
        >
          <span className="n" style={{ font: "600 15px/20px var(--font)" }}>
            {ex.name}
            {p.letter && <span className="lib-ss">SUPERSET {p.letter}</span>}
          </span>
          <span
            className="s"
            style={{ font: "400 12px/16px var(--font)", color: "var(--muted)" }}
          >
            {p.open
              ? ex.detail
              : `${setsLine(ex)} · Rest ${restLabel(ex.restSeconds)}`}
          </span>
        </button>
        <button
          type="button"
          className="ibtn"
          aria-label={`Move ${ex.name} up`}
          disabled={index === 0}
          onClick={() => p.onMoveExercise(index, -1)}
        >
          <IconUp size={16} />
        </button>
        <button
          type="button"
          className="ibtn"
          aria-label={`Move ${ex.name} down`}
          disabled={index === p.count - 1}
          onClick={() => p.onMoveExercise(index, 1)}
        >
          <span style={{ display: "inline-flex", transform: "rotate(180deg)" }}>
            <IconUp size={16} />
          </span>
        </button>
        <button
          type="button"
          className="ibtn danger"
          aria-label={`Remove ${ex.name}`}
          onClick={() => p.onRemoveExercise(index)}
        >
          <IconX size={16} />
        </button>
        <span
          aria-hidden="true"
          style={{
            display: "inline-flex",
            transform: p.open ? "rotate(180deg)" : undefined,
          }}
        >
          <IconChevronDown size={16} />
        </span>
      </div>
      {p.open && (
        <div role="group" aria-label={`Sets for ${ex.name}`}>
          {reps.map((r, si) => (
            <div key={si} className="lib-set">
              <span>Set {si + 1}</span>
              <span className="fl" style={{ margin: 0 }} aria-hidden="true">
                Reps
              </span>
              <div className="lib-stepper">
                <button
                  type="button"
                  className="ibtn"
                  aria-label={`Fewer reps, set ${si + 1}`}
                  disabled={r <= 1}
                  onClick={() => change(stepReps(ex, si, -1))}
                >
                  −
                </button>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={MAX_REPS}
                  aria-label={`Reps, set ${si + 1}`}
                  aria-invalid={r < 1 || r > MAX_REPS || undefined}
                  value={r}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                      e.preventDefault();
                      change(stepReps(ex, si, e.key === "ArrowUp" ? 1 : -1));
                    }
                  }}
                  onChange={(e) =>
                    change(setReps(ex, si, e.target.valueAsNumber, true))
                  }
                />
                <button
                  type="button"
                  className="ibtn"
                  aria-label={`More reps, set ${si + 1}`}
                  disabled={r >= MAX_REPS}
                  onClick={() => change(stepReps(ex, si, 1))}
                >
                  +
                </button>
              </div>
              {reps.length > 1 && (
                <button
                  type="button"
                  className="ibtn"
                  aria-label={`Remove set ${si + 1}`}
                  onClick={() => change(removeSet(ex, si))}
                >
                  <IconX size={14} />
                </button>
              )}
            </div>
          ))}
          {p.error && (
            <span className="err" role="alert">
              {p.error}
            </span>
          )}
          <div className="lib-set-tools">
            <button
              type="button"
              className="lk"
              disabled={reps.length >= MAX_SETS}
              onClick={() => change(addSet(ex))}
            >
              <IconPlus size={14} />
              Add set
            </button>
            <button
              type="button"
              className="lk quiet"
              onClick={() => change(sameRepsForAll(ex))}
            >
              Same reps for all
            </button>
            <span style={{ flex: 1 }} />
            <span className="fl" style={{ margin: 0 }} id={`rest-${ex.key}`}>
              Rest
            </span>
            <div
              className="lib-stepper"
              role="group"
              aria-labelledby={`rest-${ex.key}`}
            >
              <button
                type="button"
                className="ibtn"
                aria-label="Less rest"
                disabled={ex.restSeconds !== null && ex.restSeconds <= 0}
                onClick={() => change(stepRest(ex, -REST_STEP))}
              >
                −
              </button>
              <span className="val">{restLabel(ex.restSeconds)}</span>
              <button
                type="button"
                className="ibtn"
                aria-label="More rest"
                onClick={() => change(stepRest(ex, REST_STEP))}
              >
                +
              </button>
            </div>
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
