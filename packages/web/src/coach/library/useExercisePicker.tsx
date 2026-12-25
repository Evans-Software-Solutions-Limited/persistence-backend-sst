import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useT } from "@/lib/useT";
import { COACH_NETWORK_MODE, useOnline } from "../hooks/coachQueries";
import { AddExercisesDialog, type ExerciseRow } from "./AddExercisesDialog";
import { useLibraryApi } from "./api";
import {
  exerciseDetail,
  muscleIdsFor,
  nameMap,
  type MuscleChip,
} from "./exercises";
import { libraryKeys, useEquipment, useMuscleGroups } from "./queries";
import {
  newExercise,
  nextSupersetGroup,
  type BuilderExercise,
} from "./workoutBuilder";

const SEARCH_DELAY_MS = 300;

/** What is typed in a search, once the typing pauses. */
export function useSearchText(query: string): string {
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(
      () => setDebounced(query.trim()),
      SEARCH_DELAY_MS,
    );
    return () => window.clearTimeout(timer);
  }, [query]);
  return debounced;
}

/**
 * C12g Add exercises, for the Library's builder and one client's workout.
 * `onAdd` gets the picked exercises, 3 sets of 10 each.
 */
export function useExercisePicker(
  exercisesNow: readonly BuilderExercise[],
  onAdd: (added: BuilderExercise[]) => void,
): { start: () => void; dialog: ReactNode } {
  const t = useT();
  const api = useLibraryApi();
  const online = useOnline();
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState("");
  const debounced = useSearchText(query);
  const [chip, setChip] = useState<MuscleChip>("All");
  const [picked, setPicked] = useState<string[]>([]);
  const muscles = useMuscleGroups();
  const equipment = useEquipment();
  const muscleIds = muscleIdsFor(chip, muscles.data);
  const exercises = useQuery({
    queryKey: libraryKeys.exercises(debounced, muscleIds.join(",")),
    queryFn: () => api.exercises(debounced, muscleIds),
    networkMode: COACH_NETWORK_MODE,
    enabled: picking && (chip === "All" || !!muscles.data),
    staleTime: 60_000,
  });

  const muscleNames = nameMap(muscles.data);
  const kitNames = nameMap(equipment.data);
  const inWorkout = new Set(exercisesNow.map((e) => e.exerciseId));
  const rows: ExerciseRow[] | null = exercises.data
    ? exercises.data.map((ex) => ({
        id: ex.id,
        name: ex.name,
        detail: exerciseDetail(ex, muscleNames, kitNames),
        inWorkout: inWorkout.has(ex.id),
      }))
    : exercises.isError
      ? []
      : null;

  function addPicked(superset: boolean) {
    const group = superset ? nextSupersetGroup(exercisesNow) : null;
    onAdd(
      picked
        .map((id) => rows?.find((r) => r.id === id))
        .filter((r): r is ExerciseRow => !!r)
        .map((r) => newExercise(r.id, r.name, r.detail, group)),
    );
    setPicking(false);
    setPicked([]);
    setQuery("");
  }

  return {
    start: () => setPicking(true),
    dialog: picking && (
      <AddExercisesDialog
        query={query}
        chip={chip}
        rows={rows}
        selected={picked}
        error={
          exercises.isError
            ? online
              ? t("webCoachTools:exercises.loadFailed")
              : t("webCoachTools:exercises.offline")
            : null
        }
        onQuery={setQuery}
        onChip={setChip}
        onToggle={(id) =>
          setPicked(
            picked.includes(id)
              ? picked.filter((p) => p !== id)
              : [...picked, id],
          )
        }
        onAdd={() => addPicked(false)}
        onSuperset={() => addPicked(true)}
        onClose={() => {
          setPicking(false);
          setPicked([]);
        }}
      />
    ),
  };
}
