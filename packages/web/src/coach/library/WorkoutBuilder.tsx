import type { ReactNode } from "react";
import { useT } from "@/lib/useT";
import { BackLink, Dialog, Notice, Toggle } from "../ui/parts";
import { ExerciseList } from "./ExerciseList";
import { clientsLabel, type WorkoutUse } from "./programmes";
import type { WorkoutVisibility } from "./types";
import {
  MAX_REPS,
  MAX_SETS,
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
  const options =
    v.visibility === "public" ? [...VISIBILITY, PUBLIC] : VISIBILITY;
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
        <ExerciseList
          exercises={v.exercises}
          openKey={p.openKey}
          errors={p.errors}
          onToggle={p.onToggle}
          onExercise={p.onExercise}
          onRemoveExercise={p.onRemoveExercise}
          onMoveExercise={p.onMoveExercise}
          onAddExercise={p.onAddExercise}
        />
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
