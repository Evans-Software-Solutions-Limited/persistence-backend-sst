import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useT } from "@/lib/useT";
import { COACH_NETWORK_MODE, useOnline } from "../../hooks/coachQueries";
import { useLibraryApi } from "../../library/api";
import { exerciseDetail, nameMap } from "../../library/exercises";
import {
  libraryKeys,
  useEquipment,
  useMuscleGroups,
} from "../../library/queries";
import { useSearchText } from "../../library/useExercisePicker";
import {
  restLabel,
  setsLine,
  shownName,
  type BuilderExercise,
} from "../../library/workoutBuilder";
import { closestFirst } from "./model";
import { SwapExerciseDialog, type SwapRow } from "./SwapExerciseDialog";

const lines = (text: string | null | undefined) =>
  (text ?? "")
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

/**
 * C13c Swap an exercise. The close matches are the Library's exercises for
 * the same main muscles; a search looks through all of them.
 */
export function useSwapExercise({
  exercises,
  clientFirst,
  doneExerciseIds,
  onSwap,
}: {
  exercises: readonly BuilderExercise[];
  clientFirst: string;
  doneExerciseIds: readonly string[] | undefined;
  onSwap: (
    index: number,
    to: { id: string; name: string; detail: string },
  ) => void;
}): { start: (index: number) => void; dialog: ReactNode } {
  const t = useT();
  const api = useLibraryApi();
  const online = useOnline();
  // By key: the list can't change under the dialog, but an index could.
  const [key, setKey] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const search = useSearchText(query);
  const muscles = useMuscleGroups();
  const equipment = useEquipment();

  const index = exercises.findIndex((ex) => ex.key === key);
  const from = index >= 0 ? exercises[index]! : null;
  const current = useQuery({
    queryKey: libraryKeys.exercise(from?.exerciseId ?? ""),
    queryFn: () => api.exercise(from!.exerciseId),
    networkMode: COACH_NETWORK_MODE,
    enabled: from !== null,
    staleTime: 60_000,
    // Without it the whole Library is listed, so don't keep the coach waiting.
    retry: false,
  });
  const works = current.data?.primaryMuscles ?? [];
  const close = search === "" && works.length > 0;
  const muscleIds = close ? works : [];
  const list = useQuery({
    queryKey: libraryKeys.exercises(search, muscleIds.join(",")),
    queryFn: () => api.exercises(search, muscleIds),
    networkMode: COACH_NETWORK_MODE,
    enabled: from !== null && (search !== "" || !current.isPending),
    staleTime: 60_000,
  });

  function shut() {
    setKey(null);
    setQuery("");
    setPicked(null);
  }

  const muscleNames = nameMap(muscles.data);
  const kitNames = nameMap(equipment.data);
  const inWorkout = new Set(exercises.map((ex) => ex.exerciseId));
  const done = new Set(doneExerciseIds ?? []);
  const rows: SwapRow[] | null = list.data
    ? (close ? closestFirst(list.data, works) : list.data)
        .filter((ex) => ex.id !== from?.exerciseId)
        .map((ex) => ({
          id: ex.id,
          name: ex.name,
          detail: exerciseDetail(ex, muscleNames, kitNames),
          inWorkout: inWorkout.has(ex.id),
          doneBefore: done.has(ex.id),
          about: [...lines(ex.description), ...lines(ex.instructions)],
        }))
    : list.isError
      ? []
      : null;
  // One picked and then searched away isn't on screen: it can't be swapped in.
  const choice = rows?.find((r) => r.id === picked && !r.inWorkout) ?? null;

  return {
    start: (i) => setKey(exercises[i]?.key ?? null),
    dialog: from && (
      <SwapExerciseDialog
        name={shownName(from)}
        clientFirst={clientFirst}
        carries={`${setsLine(from)} · ${t("webCoachTools:workoutBuilder.restLine", { time: restLabel(from.restSeconds) })}`}
        query={query}
        close={close || (search === "" && current.isPending)}
        rows={rows}
        picked={choice?.id ?? null}
        error={
          list.isError
            ? online
              ? t("webCoachTools:exercises.loadFailed")
              : t("webCoachTools:exercises.offline")
            : null
        }
        onQuery={setQuery}
        onPick={setPicked}
        onSwap={() => {
          if (choice)
            onSwap(index, {
              id: choice.id,
              name: choice.name,
              detail: choice.detail,
            });
          shut();
        }}
        onClose={shut}
      />
    ),
  };
}
