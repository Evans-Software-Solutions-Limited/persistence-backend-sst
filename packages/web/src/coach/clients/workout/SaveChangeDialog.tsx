import { useEffect, useRef } from "react";
import { useT } from "@/lib/useT";
import { IconCheck } from "../../ui/icons";
import { ModalDialog } from "./ModalDialog";
import { clientNames, type AlsoOption } from "./model";
import type { NamedClient, SaveReach } from "./types";

export interface SaveChangeDialogProps {
  clientFirst: string;
  workoutName: string;
  /** "Upper B · Cable curl becomes Incline DB curl". */
  summary: string;
  options: SaveReach[];
  reach: SaveReach;
  everyone: { changes: NamedClient[]; keepsOwn: NamedClient[] };
  also: AlsoOption[];
  ticked: string[];
  error: string | null;
  busy: boolean;
  onReach: (r: SaveReach) => void;
  onAlso: (key: string, on: boolean) => void;
  onSave: () => void;
  onBack: () => void;
}

/** C13d and C13e: who gets this change? */
export function SaveChangeDialog(p: SaveChangeDialogProps) {
  const t = useT();
  const name = p.clientFirst;
  const workout = p.workoutName;
  const { changes, keepsOwn } = p.everyone;
  // Save is disabled while it's out, which drops the keyboard's focus from the
  // dialog. Refused and still open, it goes back.
  const save = useRef<HTMLButtonElement>(null);
  const wasBusy = useRef(p.busy);
  useEffect(() => {
    if (wasBusy.current && !p.busy) save.current?.focus();
    wasBusy.current = p.busy;
  }, [p.busy]);
  const all = [...changes, ...keepsOwn];
  const words: Record<SaveReach, [string, string]> = {
    from_now_on: [
      t("webCoachTools:clientWorkout.fromNowOn", { name }),
      t("webCoachTools:clientWorkout.fromNowOnHint", { name, workout }),
    ],
    next_time: [
      t("webCoachTools:clientWorkout.nextTime", { name }),
      t("webCoachTools:clientWorkout.nextTimeHint"),
    ],
    everyone: [
      t("webCoachTools:clientWorkout.everyone", { workout }),
      [
        t("webCoachTools:clientWorkout.everyoneHint", {
          count: changes.length,
          names: clientNames(changes, all),
        }),
        keepsOwn.length > 0
          ? t("webCoachTools:clientWorkout.keep", {
              count: keepsOwn.length,
              names: clientNames(keepsOwn, all),
            })
          : "",
      ]
        .filter(Boolean)
        .join(" "),
    ],
  };
  const forAll = p.reach === "everyone";
  return (
    <ModalDialog
      title={t("webCoachTools:clientWorkout.whoTitle")}
      onClose={p.onBack}
    >
      <span className="sub cw-dlg-sub">{p.summary}</span>
      <form
        className="cw-form"
        onSubmit={(e) => {
          e.preventDefault();
          p.onSave();
        }}
      >
        <fieldset className="cw-reach" disabled={p.busy}>
          <legend className="sr-only">
            {t("webCoachTools:clientWorkout.whoTitle")}
          </legend>
          {p.options.map((r) => (
            <label key={r}>
              <input
                type="radio"
                className="pick"
                name="reach"
                checked={p.reach === r}
                onChange={() => p.onReach(r)}
              />
              <span className="cw-tx">
                <span className="n">{words[r][0]}</span>
                <span className="s">{words[r][1]}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {!forAll &&
          p.also.map((o) => (
            <label key={o.key} className="cw-also">
              <span className="pick-wrap">
                <input
                  type="checkbox"
                  disabled={p.busy}
                  checked={p.ticked.includes(o.key)}
                  onChange={(e) => p.onAlso(o.key, e.target.checked)}
                />
                <span className="pick-box" aria-hidden="true">
                  <IconCheck size={14} />
                </span>
              </span>
              <span className="cw-tx">
                <span className="n">
                  {t("webCoachTools:clientWorkout.alsoSwap", {
                    name,
                    workout: o.workoutName,
                  })}
                </span>
                <span className="s">
                  {t("webCoachTools:clientWorkout.alsoSwapHint", {
                    exercise: o.fromName,
                  })}
                </span>
              </span>
            </label>
          ))}
        <p className="hint cw-tell" role="status">
          {forAll && changes.length > 1
            ? t("webCoachTools:clientWorkout.notifyAll", {
                number: changes.length,
              })
            : t("webCoachTools:clientWorkout.notifyOne", {
                name: forAll && changes[0] ? clientNames(changes) : name,
              })}
        </p>
        {p.error && (
          <span className="err" role="alert">
            {p.error}
          </span>
        )}
        <div className="footer-bar cw-foot">
          <button
            type="button"
            className="btn ghost sm"
            disabled={p.busy}
            onClick={p.onBack}
          >
            {t("webCoachTools:clientWorkout.back")}
          </button>
          <button
            ref={save}
            type="submit"
            className="btn v sm"
            disabled={p.busy}
          >
            {p.busy
              ? t("webCoachTools:say.saving")
              : forAll
                ? t("webCoachTools:clientWorkout.changeFor", {
                    count: changes.length,
                  })
                : t("webCoachTools:clientWorkout.saveFor", { name })}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
