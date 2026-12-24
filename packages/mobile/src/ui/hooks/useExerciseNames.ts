import { useExerciseLibrary } from "./useExerciseLibrary";
import { useLanguage } from "./useT";

/**
 * Changes when saved exercise names may read differently (PER-246): the
 * language changed, or the exercise library was updated. Storage translates
 * names as they are read, so a screen that is open adds this to what its read
 * depends on, and reads again.
 */
export function useExerciseNames(): string {
  const language = useLanguage();
  const revision = useExerciseLibrary((s) => s.revision);
  return `${language}:${revision}`;
}
