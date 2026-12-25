import { useMemo } from "react";
import type { ExerciseNameOf } from "@/domain/services/chatLink.service";
import { useAdapters } from "./useAdapters";
import { useExerciseNames } from "./useExerciseNames";

/** Exercise names in the reader's language, from this phone's library. */
export function useExerciseNameOf(): ExerciseNameOf {
  const { storage } = useAdapters();
  const names = useExerciseNames();
  return useMemo(() => {
    void names;
    let byId: Map<string, string> | null = null;
    return (id) => {
      byId ??= new Map(storage.getCachedExercises().map((e) => [e.id, e.name]));
      return byId.get(id);
    };
  }, [storage, names]);
}
