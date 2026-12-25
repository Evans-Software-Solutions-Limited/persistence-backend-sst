import { useState } from "react";
import { useLanguage } from "@/lib/useT";
import { useExerciseNames } from "./queries";
import type { WorkoutExercise } from "./types";
import { withNames, type BuilderExercise } from "./workoutBuilder";

/**
 * The draft's exercises, named in the language on screen. The language can
 * change while a builder is open: the saved workout is read again then, and
 * exercises added since are read one by one.
 */
export function useDraftNames(
  draft: BuilderExercise[],
  saved: readonly WorkoutExercise[] | undefined,
): BuilderExercise[] {
  const language = useLanguage();
  const [openedIn] = useState(language);
  const [switched, setSwitched] = useState(false);
  if (language !== openedIn && !switched) setSwitched(true);
  const names = new Map(
    (saved ?? []).flatMap((ex) =>
      ex.exercise ? [[ex.exerciseId, ex.exercise.name]] : [],
    ),
  );
  const addedNames = useExerciseNames(
    switched
      ? [
          ...new Set(
            draft
              .filter((ex) => !ex.unnamed && !names.has(ex.exerciseId))
              .map((ex) => ex.exerciseId),
          ),
        ]
      : [],
  );
  return switched
    ? withNames(draft, new Map([...names, ...addedNames]))
    : draft;
}
