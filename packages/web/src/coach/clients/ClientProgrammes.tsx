import { useId } from "react";
import type { CoachClientAssignment, ProgramSummary } from "../library/types";
import { Dialog, Notice } from "../ui/parts";
import {
  assignedLine,
  minutesLine,
  singleWorkoutMeta,
  type ClientProgramme,
} from "./programmes";

/**
 * C3.1a Programmes on the web (PER-140), filling PER-151's `programmes`
 * slot: every programme from this coach as an open block listing its
 * workouts in programme order with Next (no weekdays or start dates), then
 * the single workouts. "+ Assign" picks a programme, then opens PER-152's
 * Assign dialog with this client picked.
 */
export interface ClientProgrammesViewProps {
  status: "loading" | "error" | "ready";
  programmes: ClientProgramme[];
  singles: CoachClientAssignment[];
  /** The roster's programme line while the order can't be read. */
  fallbackLine: string;
  onAssign: () => void;
  onRetry: () => void;
}

function stateLabel(state: ClientProgramme["workouts"][number]["state"]) {
  if (state === "next") return <strong className="cp-next">Next</strong>;
  if (state === "done") return "Done";
  return null;
}

export function ClientProgrammesView(p: ClientProgrammesViewProps) {
  const headingId = useId();
  return (
    <section
      className="sec-block"
      aria-labelledby={headingId}
      data-slot="programmes"
    >
      <div className="cp-headrow">
        <h2 id={headingId} className="st" style={{ margin: 0 }}>
          Programmes
        </h2>
        <button type="button" className="lk" onClick={p.onAssign}>
          + Assign
        </button>
      </div>
      {p.status === "loading" ? (
        <p className="sub" role="status" style={{ margin: "4px 0 8px" }}>
          Loading programmes…
        </p>
      ) : p.status === "error" ? (
        <>
          <p className="sub" style={{ margin: "4px 0 4px" }}>
            {p.fallbackLine}
          </p>
          <Notice tone="error">
            <span style={{ flex: 1 }}>
              We couldn’t load the programme order.
            </span>
            <button type="button" className="btn xs ghost" onClick={p.onRetry}>
              Try again
            </button>
          </Notice>
        </>
      ) : (
        <>
          <span className="hint">
            {assignedLine(p.programmes.length, p.singles.length)}
          </span>
          {p.programmes.length === 0 && (
            <p className="sub" style={{ margin: "8px 0" }}>
              No programme yet.
            </p>
          )}
          {p.programmes.map((prog) => (
            <div
              key={prog.assignmentId}
              className="cp-prog"
              aria-label={prog.name}
              role="group"
            >
              <div className="cp-title">
                <span className="n">{prog.name}</span>
                <span className="s">{prog.line}</span>
              </div>
              <ol className="cp-list">
                {prog.workouts.map((w) => {
                  const state = stateLabel(w.state);
                  const minutes = minutesLine(w.estimatedDurationMinutes);
                  return (
                    <li key={w.key} className="row">
                      <span className="tx">
                        <span className="n">{w.name}</span>
                        {(minutes || state) && (
                          <span className="s">
                            {minutes}
                            {minutes && state ? " · " : ""}
                            {state}
                          </span>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </div>
          ))}
          <h3 className="st cp-sub">Single workouts</h3>
          {p.singles.length === 0 ? (
            <p className="hint">No single workouts.</p>
          ) : (
            <ul className="cp-list">
              {p.singles.map((a) => (
                <li key={a.assignmentId} className="row">
                  <span className="tx">
                    <span className="n">{a.name ?? "Workout"}</span>
                    <span className="s">{singleWorkoutMeta(a)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

/** Step one of "+ Assign": which programme (then PER-152's dialog). */
export function PickProgrammeDialog({
  clientFirst,
  programmes,
  selected,
  fieldError,
  onPick,
  onNext,
  onClose,
}: {
  clientFirst: string;
  /** null while the list loads. */
  programmes: ProgramSummary[] | null;
  selected: string;
  fieldError: string | null;
  onPick: (id: string) => void;
  onNext: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog title="Assign programme" onClose={onClose}>
      <span className="sub" style={{ marginTop: -8 }}>
        For {clientFirst}. It runs in order with Next. No start date.
      </span>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onNext();
        }}
        style={{ display: "flex", flexDirection: "column", gap: 12 }}
      >
        <fieldset style={{ border: 0, margin: 0, padding: 0 }}>
          <legend className="fl">Programme</legend>
          <div
            className="lib-dlg-list"
            role="radiogroup"
            aria-label="Programme"
          >
            {programmes === null ? (
              <p className="sub">Loading…</p>
            ) : programmes.length === 0 ? (
              <p className="hint">
                No programmes with workouts yet. Build one in Library.
              </p>
            ) : (
              programmes.map((prog) => (
                <label key={prog.id} className="lib-pick">
                  <input
                    type="radio"
                    className="pick"
                    name="programme"
                    checked={selected === prog.id}
                    onChange={() => onPick(prog.id)}
                  />
                  <span className="tx" style={{ flex: 1 }}>
                    <span className="n">{prog.name}</span>
                    <span className="s">
                      {prog.durationWeeks === null
                        ? "Ongoing"
                        : `${prog.durationWeeks} wk`}{" "}
                      · {prog.daysPerWeek} a week
                    </span>
                  </span>
                </label>
              ))
            )}
          </div>
          {fieldError && (
            <span className="err" role="alert">
              {fieldError}
            </span>
          )}
        </fieldset>
        <div className="footer-bar">
          <button type="button" className="btn ghost sm" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn v sm">
            Next
          </button>
        </div>
      </form>
    </Dialog>
  );
}
