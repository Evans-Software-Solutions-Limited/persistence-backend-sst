import type { ReactNode } from "react";
import { Link } from "react-router";
import { useT } from "@/lib/useT";
import { num, volumeParts } from "../sections/lib";
import { EditorHead } from "./ClientWorkoutEditor";
import { fellShort, longDay, plannedText, setText } from "./model";
import type { WorkoutLink } from "./openClientWorkout";
import type { FinishedExercise, FinishedWorkout as Finished } from "./types";

export interface FinishedWorkoutViewProps {
  clientFirst: string;
  trainingHref: string;
  messagesHref: string;
  workout: Finished;
  /** "Change this workout"; null once it has left their plan. */
  change: WorkoutLink | null;
  strip: ReactNode;
}

/** C13h A finished workout: every set, planned against done. */
export function FinishedWorkoutView(p: FinishedWorkoutViewProps) {
  const t = useT();
  const w = p.workout;
  const name = p.clientFirst;
  const lifted = volumeParts(w.volumeKg);
  const day = longDay(w.completedAt);
  const figures: [string, string, string][] = [
    [
      String(Math.round(w.durationSeconds / 60)),
      "min",
      t("webCoachTools:clientWorkout.time"),
    ],
    [String(w.setsDone), "", t("webCoachTools:clientWorkout.sets")],
    [lifted.value, lifted.unit, t("webCoachTools:clientWorkout.lifted")],
  ];
  if (w.effort !== null)
    figures.push([
      num(w.effort),
      "/10",
      t("webCoachTools:clientWorkout.effort"),
    ]);
  return (
    <>
      <EditorHead
        clientFirst={name}
        trainingHref={p.trainingHref}
        title={w.name}
        sub={
          w.loggedBy === "coach"
            ? t("webCoachTools:clientWorkout.doneByCoach", { day })
            : t("webCoachTools:clientWorkout.doneBy", { day, name })
        }
      >
        <Link className="btn ghost sm" to={p.messagesHref}>
          {t("webCoachTools:clientWorkout.message", { name })}
        </Link>
        {p.change && (
          <Link className="btn v sm" {...p.change}>
            {t("webCoachTools:clientWorkout.changeThis")}
          </Link>
        )}
      </EditorHead>
      {p.strip}
      <div
        className="strip"
        style={{
          gridTemplateColumns: `repeat(${figures.length}, minmax(0, 1fr))`,
        }}
      >
        {figures.map(([value, unit, label]) => (
          <div key={label}>
            <b>
              {value}
              {unit && <i>{unit}</i>}
            </b>
            <span>{label}</span>
          </div>
        ))}
      </div>
      {w.notes && (
        <p className="cw-said">
          <Said by={w.loggedBy} name={name} text={w.notes} />
        </p>
      )}
      <ul className="cw-done">
        {w.exercises.map((ex, i) => (
          <Exercise
            key={`${ex.exerciseId}-${i}`}
            ex={ex}
            by={w.loggedBy}
            name={name}
          />
        ))}
      </ul>
      <p className="hint">
        {w.exercises.some(fellShort) && (
          <>
            <span className="cw-short">
              {t("webCoachTools:clientWorkout.orange")}
            </span>{" "}
            {t("webCoachTools:clientWorkout.orangeMeans")}{" "}
          </>
        )}
        {t("webCoachTools:clientWorkout.inKg")}
      </p>
    </>
  );
}

/** A note, as the client's words only when the client wrote it. */
function Said({
  by,
  name,
  text,
}: {
  by: Finished["loggedBy"];
  name: string;
  text: string;
}) {
  const t = useT();
  return by === "client"
    ? t("webCoachTools:clientWorkout.said", { name, text })
    : t("webCoachTools:clientWorkout.quote", { text });
}

function Exercise({
  ex,
  by,
  name,
}: {
  ex: FinishedExercise;
  by: Finished["loggedBy"];
  name: string;
}) {
  const t = useT();
  const planned = plannedText(ex.planned);
  return (
    <li>
      <div className="cw-done-row">
        <div className="cw-done-n">
          <span className="cw-done-name">
            <b>{ex.name}</b>
            {ex.insteadOf && (
              <span className="pl plV">
                {t("webCoachTools:clientWorkout.was", {
                  name: ex.insteadOf.name,
                })}
              </span>
            )}
          </span>
          {planned && (
            <span className="hint mono">
              {t("webCoachTools:clientWorkout.planned", { line: planned })}
            </span>
          )}
        </div>
        <ol className="cw-sets">
          {ex.sets.map((s) => (
            <li
              key={s.setNumber}
              className={
                s.isPersonalRecord
                  ? "mono gold"
                  : s.belowPlan
                    ? "mono cw-short"
                    : "mono"
              }
            >
              {setText(s)}
              {s.isPersonalRecord && (
                <span className="sr-only">
                  {` ${t("webCoach:trainingSection.pr")}`}
                </span>
              )}
              {s.belowPlan && (
                <span className="sr-only">
                  {`, ${t("webCoachTools:clientWorkout.fewerThanPlanned")}`}
                </span>
              )}
            </li>
          ))}
        </ol>
      </div>
      {ex.notes && (
        <p className="cw-said">
          <Said by={by} name={name} text={ex.notes} />
        </p>
      )}
    </li>
  );
}
