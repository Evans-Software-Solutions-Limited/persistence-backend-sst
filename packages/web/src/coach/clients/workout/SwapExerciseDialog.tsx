import { useId, useState } from "react";
import { useT } from "@/lib/useT";
import { IconSearch, IconX } from "../../ui/icons";
import { Notice } from "../../ui/parts";
import { ModalDialog } from "./ModalDialog";

export interface SwapRow {
  id: string;
  name: string;
  /** "Biceps · Dumbbell". */
  detail: string;
  /** Already in this workout: shown, not pickable. */
  inWorkout: boolean;
  doneBefore: boolean;
  /** How to do it, as paragraphs; none hides Details. */
  about: string[];
}

export interface SwapExerciseDialogProps {
  name: string;
  clientFirst: string;
  /** "2 sets · 12, 12 · Rest 1:00". */
  carries: string;
  query: string;
  /** The list is the close matches, not a search. */
  close: boolean;
  /** Null while it loads. */
  rows: SwapRow[] | null;
  picked: string | null;
  error: string | null;
  onQuery: (q: string) => void;
  onPick: (id: string) => void;
  onSwap: () => void;
  onClose: () => void;
}

/** C13c Swap an exercise: close matches first, and a search for the rest. */
export function SwapExerciseDialog(p: SwapExerciseDialogProps) {
  const t = useT();
  const headingId = useId();
  return (
    <ModalDialog
      title={t("webCoachTools:clientWorkout.swapTitle", { name: p.name })}
      onClose={p.onClose}
    >
      <button
        type="button"
        className="lib-round cw-x"
        aria-label={t("common:close")}
        onClick={p.onClose}
      >
        <IconX size={16} />
      </button>
      <span className="sub cw-dlg-sub">
        {t("webCoachTools:clientWorkout.carryOver", { line: p.carries })}
      </span>
      <label className="search-field">
        <IconSearch size={16} />
        <span className="sr-only">
          {t("webCoachTools:clientWorkout.searchAll")}
        </span>
        <input
          type="search"
          className="fld"
          placeholder={t("webCoachTools:clientWorkout.searchAll")}
          value={p.query}
          onChange={(e) => p.onQuery(e.target.value)}
        />
      </label>
      {p.error && <Notice tone="error">{p.error}</Notice>}
      <div>
        <h3 className={p.close ? "eb cw-eb" : "sr-only"} id={headingId}>
          {p.close
            ? t("webCoachTools:clientWorkout.sameMuscles")
            : t("webCoachTools:exercises.list")}
        </h3>
        <div
          className="lib-dlg-list"
          role="radiogroup"
          aria-labelledby={headingId}
        >
          {p.rows === null ? (
            <p className="sub" role="status">
              {t("common:loadingEllipsis")}
            </p>
          ) : p.rows.length === 0 ? (
            !p.error && (
              <p className="hint">{t("webCoachTools:exercises.noMatch")}</p>
            )
          ) : (
            p.rows.map((r) => <Row key={r.id} r={r} p={p} />)
          )}
        </div>
      </div>
      <div className="footer-bar cw-foot">
        <button type="button" className="btn ghost sm" onClick={p.onClose}>
          {t("common:cancel")}
        </button>
        <button
          type="button"
          className="btn v sm"
          disabled={p.picked === null}
          onClick={p.onSwap}
        >
          {t("webCoachTools:clientWorkout.swapExercise")}
        </button>
      </div>
    </ModalDialog>
  );
}

function Row({ r, p }: { r: SwapRow; p: SwapExerciseDialogProps }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const aboutId = useId();
  return (
    <div className="cw-pick">
      <div className="cw-pick-row">
        <label className="lib-pick" aria-disabled={r.inWorkout || undefined}>
          <input
            type="radio"
            className="pick"
            name="swap-to"
            checked={p.picked === r.id}
            disabled={r.inWorkout}
            onChange={() => p.onPick(r.id)}
          />
          <span className="cw-tx">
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
          {r.doneBefore && (
            <span className="pl idle">
              {t("webCoachTools:clientWorkout.didBefore", {
                name: p.clientFirst,
              })}
            </span>
          )}
        </label>
        {r.about.length > 0 && (
          <button
            type="button"
            className="lk"
            aria-label={t("webCoachTools:clientWorkout.detailsFor", {
              name: r.name,
            })}
            aria-expanded={open}
            aria-controls={aboutId}
            onClick={() => setOpen(!open)}
          >
            {t("webCoachTools:clientWorkout.details")}
          </button>
        )}
      </div>
      <div id={aboutId} className="cw-about" hidden={!open}>
        {r.about.map((line, i) => (
          <p key={i}>{line}</p>
        ))}
      </div>
    </div>
  );
}
