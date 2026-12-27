import type { Translate } from "@persistence/i18n";
import type { ReactNode } from "react";
import { ICON, PEOPLE, useScreenText } from "./data";
import { Glyph, Screen } from "./parts";
import { WORKOUTS, type Exercise, type WorkoutName } from "./workouts";

const REST = (t: Translate, seconds: number) =>
  t("marketing:screen.rest", { seconds });

function ExerciseTable({ exercise }: { exercise: Exercise }) {
  const { t, n } = useScreenText();
  const target = t("marketing:screen.target", {
    sets: exercise.sets.length,
    reps: exercise.reps,
  });
  return (
    <div className="ds-ex">
      <div className="ds-ex-head">
        <span className="ds-ex-icon">
          <Glyph d={ICON.dumbbell} size={16} color="#c2c2ce" />
        </span>
        <span className="ds-grow">
          <b>{t(exercise.name)}</b>
          <small>
            {exercise.owner
              ? `${t("marketing:screen.setsOf", { name: exercise.owner })} · ${target}`
              : target}
          </small>
        </span>
        <Glyph d={ICON.pencil} size={17} color="#8a8a98" />
        <Glyph d={ICON.swap} size={17} color="#8a8a98" />
        <Glyph d={ICON.bin} size={17} color="#f87171" />
      </div>
      <div className="ds-set ds-set-head">
        <span>{t("marketing:screen.set")}</span>
        <span>{t("marketing:screen.prev")}</span>
        <span>{t("marketing:screen.reps")}</span>
        <span>{t("marketing:screen.kg")}</span>
      </div>
      {exercise.sets.map(([lastReps, lastKg, reps, kg], i) => (
        <div className={`ds-set${i < exercise.done ? "" : " ds-todo"}`} key={i}>
          <span className="ds-no">{i + 1}</span>
          <span className="ds-last">
            {lastReps === null || lastKg === null
              ? "—"
              : t("marketing:screen.lastSet", {
                  reps: lastReps,
                  weight: n(lastKg),
                })}
          </span>
          <span className="ds-field">{reps}</span>
          <span className="ds-field">{kg === null ? "—" : n(kg)}</span>
          <Glyph d={ICON.close} size={12} color="#f87171" width={2} />
        </div>
      ))}
      <div className="ds-ex-foot">
        <span>
          <Glyph d={ICON.plus} size={12} width={2.4} />
          {t("marketing:screen.addSet")}
        </span>
        <span>
          <Glyph d={ICON.timer} size={13} />
          {REST(t, exercise.rest)}
        </span>
      </div>
    </div>
  );
}

/** Yourself in cyan, partners in blue, green and gold in seat order. */
function TogetherStrip({ workout }: { workout: WorkoutName }) {
  const { t } = useScreenText();
  const { seats = [], onePhone, host } = WORKOUTS[workout];
  const colors = ["#22d3ee", "#60a5fa", "#34d399", "#f5c518"];
  return (
    <div className="ds-strip">
      <span className="ds-seats">
        {seats.map((person, i) => (
          <span
            key={person}
            className={i === (onePhone ? 1 : 0) ? "on" : undefined}
            style={{ color: colors[i] }}
          >
            <i>{PEOPLE[person].initials}</i>
          </span>
        ))}
      </span>
      {onePhone ? (
        <span className="ds-sync plain">
          {t("marketing:screen.onePhonePeople", { number: seats.length })}
        </span>
      ) : seats.length > 1 ? (
        <span className="ds-sync">
          <i />
          {t("marketing:screen.inSync", { number: seats.length })}
        </span>
      ) : (
        <span className="ds-sync plain">
          {t("marketing:screen.waiting", { number: seats.length })}
        </span>
      )}
      {onePhone ? (
        <span className="ds-pill">{t("marketing:screen.partners")}</span>
      ) : (
        <>
          {host && (
            <span className="ds-pill">{t("marketing:screen.invite")}</span>
          )}
          <span className="ds-pill">
            {host ? t("marketing:screen.end") : t("marketing:screen.leave")}
          </span>
          <span className="ds-pill square">
            <Glyph d={ICON.cog} size={15} color="#c2c2ce" />
          </span>
        </>
      )}
    </div>
  );
}

/** A workout being logged (the app's ActiveSessionPresenter). */
export function WorkoutScreen({
  workout,
  sheet,
}: {
  workout: WorkoutName;
  /** A sheet open over the workout. */
  sheet?: ReactNode;
}) {
  const { t } = useScreenText();
  const { named, time, exercises, seats } = WORKOUTS[workout];
  return (
    <Screen>
      <div className="ds-bar">
        <Glyph d={ICON.down} size={22} color="#c2c2ce" />
        <span className="ds-bar-title">
          {t(named)}
          <b>{time}</b>
        </span>
        <span className="ds-bar-end">{t("marketing:screen.end")}</span>
      </div>
      {seats && <TogetherStrip workout={workout} />}
      {exercises.map((exercise) => (
        <ExerciseTable key={exercise.name} exercise={exercise} />
      ))}
      <div className="ds-add">
        <Glyph d={ICON.plus} size={16} width={2.4} />
        {t("marketing:screen.addExercise")}
      </div>
      <div className="ds-finish">
        <Glyph d={ICON.check} size={18} width={2.5} />
        {t("marketing:screen.finish")}
      </div>
      {sheet && (
        <>
          <div className="ds-scrim" />
          <div className="ds-sheet">
            <span className="ds-grip" />
            {sheet}
          </div>
        </>
      )}
    </Screen>
  );
}
