import { useMemo, useState } from "react";
import { TRAINING_LOG_TABLES } from "@/adapters/storage/tables";
import type { ChatExercise, ChatLink } from "@/domain/models/chat";
import {
  finishedLink,
  finishedWorkouts,
  workoutLink,
  type CoachWorkout,
  type FinishedWorkout,
} from "@/domain/services/askAboutWorkout.service";
import { finishedLine } from "@/domain/services/chatLink.service";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useCacheRevision } from "@/ui/hooks/useCacheRevision";
import { useExerciseNames } from "@/ui/hooks/useExerciseNames";
import { useT } from "@/ui/hooks/useT";
import { useWorkoutExercises } from "@/ui/hooks/useWorkoutExercises";
import {
  AskWorkoutSheetPresenter,
  type AskWorkoutSection,
  type AskWorkoutStep,
} from "@/ui/presenters/chat/AskWorkoutSheetPresenter";

/** `ask`: the coach's workouts and finished ones. `share`: finished only. */
export type AskWorkoutMode = "ask" | "share";

type Picked =
  | { from: "coach"; workout: CoachWorkout }
  | { from: "finished"; workout: FinishedWorkout };

/** Finished workouts older than this aren't offered. */
const FINISHED_DAYS = 60;
const NO_EXERCISES: ChatExercise[] = [];

/**
 * <AskWorkoutContainer> — picking the workout an athlete's message is about
 * (PER-262, C15b, C15c, C15i, C15j). Mount it afresh (a new `key`) each time
 * it opens, so it starts at the list with "The whole workout" picked.
 *
 * Finished workouts come from this phone's training log.
 */
export function AskWorkoutContainer(p: {
  visible: boolean;
  mode: AskWorkoutMode;
  /** The coach's first name, or null when they have none yet. */
  coachName: string | null;
  workouts: readonly CoachWorkout[];
  isLoading: boolean;
  onPick(link: ChatLink): void;
  onClose(): void;
}) {
  const t = useT();
  const { storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const revision = useCacheRevision(TRAINING_LOG_TABLES);
  const names = useExerciseNames();
  const [picked, setPicked] = useState<Picked | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  const finished = useMemo(() => {
    void revision;
    void names;
    if (!userId) return [];
    const from = new Date();
    from.setDate(from.getDate() - FINISHED_DAYS);
    return finishedWorkouts(
      storage.getTrainingLog(userId, { from: from.toISOString() }),
    );
  }, [storage, userId, revision, names]);

  const offered = p.mode === "ask" ? p.workouts : [];
  const exercisesOf = useWorkoutExercises(
    offered.map((w) => w.id),
    p.visible,
  );

  const sections = offered.reduce<AskWorkoutSection[]>((all, w, i) => {
    const count = exercisesOf.get(w.id)?.length ?? 0;
    const row = {
      key: `coach-${w.id}`,
      name: w.name,
      isNext: i === 0,
      line:
        i === 0
          ? count > 0
            ? t("together:chat.workout.next", { count })
            : t("together:chat.workout.nextOnly")
          : count > 0
            ? t("together:chat.workout.exercises", { count })
            : null,
    };
    const last = all[all.length - 1];
    const title = w.programme ?? t("together:chat.picker.workouts");
    if (last?.title === title)
      return [...all.slice(0, -1), { ...last, rows: [...last.rows, row] }];
    return [...all, { key: `coach-${all.length}`, title, rows: [row] }];
  }, []);
  if (finished.length > 0) {
    sections.push({
      key: "finished",
      title: t("together:chat.workout.finished"),
      rows: finished.map((w) => ({
        key: `finished-${w.id}`,
        name: w.name,
        line: finishedLine(w, false),
      })),
    });
  }

  const exercises = !picked
    ? NO_EXERCISES
    : picked.from === "finished"
      ? picked.workout.exercises
      : (exercisesOf.get(picked.workout.id) ?? NO_EXERCISES);

  const step: AskWorkoutStep = picked
    ? {
        kind: "exercises",
        workout: picked.workout.name,
        exercises,
        selected,
      }
    : sections.length > 0
      ? { kind: "workouts", sections }
      : p.mode === "ask" && p.isLoading
        ? { kind: "loading" }
        : {
            kind: "none",
            body:
              p.mode === "share"
                ? null
                : p.coachName
                  ? t("together:chat.workout.noneBody", { name: p.coachName })
                  : t("together:chat.workout.noneBodyCoach"),
          };

  const pickWorkout = (key: string) => {
    const done = finished.find((w) => key === `finished-${w.id}`);
    if (done && p.mode === "share") {
      p.onPick(finishedLink(done, null));
      return;
    }
    const workout = offered.find((w) => key === `coach-${w.id}`);
    if (done) setPicked({ from: "finished", workout: done });
    else if (workout) setPicked({ from: "coach", workout });
    setSelected(null);
  };

  const add = () => {
    if (!picked) return;
    const exercise = exercises.find((e) => e.id === selected) ?? null;
    p.onPick(
      picked.from === "finished"
        ? finishedLink(picked.workout, exercise)
        : workoutLink(picked.workout, exercise),
    );
  };

  return (
    <AskWorkoutSheetPresenter
      visible={p.visible}
      step={step}
      onClose={p.onClose}
      onPickWorkout={pickWorkout}
      onSelectExercise={setSelected}
      onAdd={add}
    />
  );
}
