import { useT } from "@/lib/useT";
import { IconSearch } from "../ui/icons";
import { Dialog, Notice } from "../ui/parts";
import { MUSCLE_CHIPS, chipLabel, type MuscleChip } from "./exercises";

export interface ExerciseRow {
  id: string;
  name: string;
  detail: string;
  /** Already in this workout: shown, not pickable. */
  inWorkout: boolean;
}

export interface AddExercisesDialogProps {
  query: string;
  chip: MuscleChip;
  rows: ExerciseRow[] | null;
  selected: string[];
  error: string | null;
  onQuery: (q: string) => void;
  onChip: (c: MuscleChip) => void;
  onToggle: (id: string) => void;
  onAdd: () => void;
  onSuperset: () => void;
  onClose: () => void;
}

/** C12g Add exercises: the iPhone list as a dialog. */
export function AddExercisesDialog(p: AddExercisesDialogProps) {
  const t = useT();
  const n = p.selected.length;
  return (
    <Dialog title={t("webCoachTools:exercises.addTitle")} onClose={p.onClose}>
      <label className="search-field">
        <IconSearch size={16} />
        <span className="sr-only">{t("webCoachTools:exercises.search")}</span>
        <input
          type="search"
          className="fld"
          placeholder={t("webCoachTools:exercises.searchPlaceholder")}
          value={p.query}
          onChange={(e) => p.onQuery(e.target.value)}
        />
      </label>
      <div
        className="lib-chips"
        role="radiogroup"
        aria-label={t("webCoachTools:exercises.muscle")}
      >
        {MUSCLE_CHIPS.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={p.chip === c}
            className={p.chip === c ? "chip on" : "chip"}
            onClick={() => p.onChip(c)}
          >
            {chipLabel(c)}
          </button>
        ))}
      </div>
      {p.error && <Notice tone="error">{p.error}</Notice>}
      <div
        className="lib-dlg-list"
        role="group"
        aria-label={t("webCoachTools:exercises.list")}
      >
        {p.rows === null ? (
          <p className="sub" role="status">
            {t("common:loadingEllipsis")}
          </p>
        ) : p.rows.length === 0 ? (
          <p className="hint">{t("webCoachTools:exercises.noMatch")}</p>
        ) : (
          p.rows.map((r) => (
            <label
              key={r.id}
              className="lib-pick"
              aria-disabled={r.inWorkout || undefined}
            >
              <input
                type="checkbox"
                className="pick"
                checked={r.inWorkout || p.selected.includes(r.id)}
                disabled={r.inWorkout}
                onChange={() => p.onToggle(r.id)}
              />
              <span className="tx" style={{ flex: 1 }}>
                <span className="n">{r.name}</span>
                <span className="s">
                  {[
                    r.detail,
                    r.inWorkout ? t("webCoachTools:exercises.alreadyIn") : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
            </label>
          ))
        )}
      </div>
      <div className="footer-bar" style={{ justifyContent: "space-between" }}>
        <span className="sub">
          {t("webCoachTools:exercises.selected", { count: n })}
        </span>
        <span style={{ display: "flex", gap: 8 }}>
          <button
            type="button"
            className="btn ghost sm"
            disabled={n < 2}
            onClick={p.onSuperset}
          >
            {t("webCoachTools:exercises.superset")}
          </button>
          <button
            type="button"
            className="btn v sm"
            disabled={n === 0}
            onClick={p.onAdd}
          >
            {t("webCoachTools:exercises.add")}
          </button>
        </span>
      </div>
    </Dialog>
  );
}
