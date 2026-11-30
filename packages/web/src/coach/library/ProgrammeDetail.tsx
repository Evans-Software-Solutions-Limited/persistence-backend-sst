import { useState } from "react";
import { IconChevronDown, IconCopy, IconPlus } from "../ui/icons";
import { Avatar, BackLink, Dialog, Notice, OfflineBanner } from "../ui/parts";
import {
  cycleLine,
  isLive,
  progressLine,
  REMOVE_NOTE,
  totalWorkouts,
  workoutLine,
} from "./programmes";
import type {
  CoachWorkout,
  ProgramAssignmentEntry,
  ProgramDetail as Detail,
} from "./types";
import { exerciseLine } from "./workoutBuilder";
import "./library.css";

export interface ProgrammeDetailProps {
  programme: Detail;
  workouts: ReadonlyMap<string, CoachWorkout>;
  offlineAsOf: string | null;
  error: string | null;
  removing: ProgramAssignmentEntry | null;
  removeBusy: boolean;
  onEdit: () => void;
  onAssign: () => void;
  onDuplicate: () => void;
  /** A copy is being made: Duplicate waits for it. */
  duplicating: boolean;
  onOpenWorkout: (workoutId: string) => void;
  onAskRemove: (assignmentId: string) => void;
  onCancelRemove: () => void;
  onConfirmRemove: () => void;
}

/** C12b Programme detail, S15 and S16. No dates or weekdays. */
export function ProgrammeDetail(p: ProgrammeDetailProps) {
  const prog = p.programme;
  const offline = p.offlineAsOf !== null;
  const total = totalWorkouts(prog);
  const live = prog.assignments.filter(isLive);
  const ordered = [...prog.workouts].sort((a, b) => a.position - b.position);
  const [open, setOpen] = useState<string | null>(ordered[0]?.id ?? null);
  return (
    <>
      <BackLink to="/coach/library/programmes" label="Programmes" />
      <header className="lib-head">
        <div>
          <h1 className="h1">{prog.name}</h1>
          {prog.description && <span className="sub">{prog.description}</span>}
        </div>
        <button
          type="button"
          className="btn sm"
          onClick={p.onDuplicate}
          disabled={offline || p.duplicating}
        >
          <IconCopy size={16} />
          Duplicate
        </button>
        <button
          type="button"
          className="btn sm"
          onClick={p.onEdit}
          disabled={offline}
        >
          Edit
        </button>
        <button
          type="button"
          className="btn v sm"
          onClick={p.onAssign}
          disabled={offline}
        >
          <IconPlus size={16} />
          Assign
        </button>
      </header>
      {offline && <OfflineBanner subject={prog.name} asOf={p.offlineAsOf} />}
      {p.error && <Notice tone="error">{p.error}</Notice>}
      <div
        className="strip"
        style={{
          gridTemplateColumns: `repeat(${total === null ? 3 : 4}, minmax(0, 1fr))`,
        }}
      >
        <div>
          <b>
            {prog.durationWeeks === null ? (
              "Ongoing"
            ) : (
              <>
                {prog.durationWeeks}
                <i>wk</i>
              </>
            )}
          </b>
          <span>Length</span>
        </div>
        <div>
          <b>{prog.daysPerWeek}</b>
          <span>A week</span>
        </div>
        {total !== null && (
          <div>
            <b>{total}</b>
            <span>Workouts in all</span>
          </div>
        )}
        <div>
          <b>{live.length}</b>
          <span>{live.length === 1 ? "Client on it" : "Clients on it"}</span>
        </div>
      </div>
      <div className="lib-split">
        <section aria-labelledby="order-h">
          <div style={{ display: "flex", alignItems: "baseline", gap: 12 }}>
            <h2 className="h2" id="order-h" style={{ flex: 1 }}>
              Workouts in order
            </h2>
            {!offline && (
              <button type="button" className="lk" onClick={p.onEdit}>
                Edit order
              </button>
            )}
          </div>
          <span className="hint">
            Clients do these in this order. Next moves on when one is done. No
            dates or weekdays.
          </span>
          {ordered.length === 0 && (
            <p className="hint">
              No workouts yet. Add one in Edit before you assign it.
            </p>
          )}
          {ordered.map((entry, i) => {
            const w = p.workouts.get(entry.workoutId);
            const expanded = open === entry.id;
            return (
              <div key={entry.id}>
                <div className="row">
                  <span className="lib-num">{i + 1}</span>
                  <button
                    type="button"
                    className="tx lk quiet"
                    style={{ textAlign: "left" }}
                    aria-expanded={expanded}
                    onClick={() => setOpen(expanded ? null : entry.id)}
                  >
                    <span className="n">{entry.name}</span>
                    <span className="s">
                      {workoutLine(
                        w ? w.exercises.length : null,
                        entry.estimatedDurationMinutes,
                      )}
                    </span>
                  </button>
                  <span
                    aria-hidden="true"
                    style={{
                      display: "inline-flex",
                      transform: expanded ? "rotate(180deg)" : undefined,
                    }}
                  >
                    <IconChevronDown size={16} />
                  </span>
                </div>
                {expanded && (
                  <div className="lib-sub">
                    {w ? (
                      [...w.exercises]
                        .sort((a, b) => a.sortOrder - b.sortOrder)
                        .map((ex) => (
                          <p key={ex.id}>
                            <span>{ex.exercise?.name ?? "Exercise"}</span>
                            <span>{exerciseLine(ex)}</span>
                          </p>
                        ))
                    ) : (
                      <span className="hint">
                        Exercises load with your workouts.
                      </span>
                    )}
                    {w && (
                      <button
                        type="button"
                        className="lk"
                        onClick={() => p.onOpenWorkout(entry.workoutId)}
                      >
                        Open {entry.name}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          {ordered.length > 0 && (
            <p className="hint">{cycleLine(prog, ordered.length)}</p>
          )}
        </section>
        <section className="lib-side" aria-labelledby="on-h">
          <div style={{ display: "flex", alignItems: "baseline", gap: 12 }}>
            <h2 className="h2" id="on-h" style={{ flex: 1 }}>
              Clients on it
            </h2>
            {!offline && (
              <button type="button" className="lk" onClick={p.onAssign}>
                Assign
              </button>
            )}
          </div>
          <span className="hint">Where each client is up to.</span>
          {live.length === 0 ? (
            <p className="hint">No one is on this programme yet.</p>
          ) : (
            live.map((a) => (
              <div key={a.id} className="row">
                <Avatar initials={a.clientInitials} seed={a.clientName} />
                <span className="tx">
                  <span className="n">{a.clientName || "Client"}</span>
                  <span className="s">{progressLine(a)}</span>
                </span>
                <button
                  type="button"
                  className="lk danger"
                  onClick={() => p.onAskRemove(a.id)}
                  disabled={offline}
                  aria-label={`Remove ${a.clientName || "client"} from this programme`}
                >
                  Remove
                </button>
              </div>
            ))
          )}
          <span className="hint">{REMOVE_NOTE}</span>
        </section>
      </div>
      {p.removing && (
        <Dialog
          title={`Remove ${p.removing.clientName || "this client"}?`}
          onClose={p.onCancelRemove}
        >
          <p className="sub" style={{ margin: 0 }}>
            {REMOVE_NOTE}
          </p>
          <div className="footer-bar">
            <button
              type="button"
              className="btn ghost sm"
              onClick={p.onCancelRemove}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn dang sm"
              onClick={p.onConfirmRemove}
              disabled={p.removeBusy}
            >
              {p.removeBusy ? "Removing…" : "Remove"}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
