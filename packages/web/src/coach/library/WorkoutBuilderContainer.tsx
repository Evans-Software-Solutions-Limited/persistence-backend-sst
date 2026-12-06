import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { useNavigate, useParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { applyServerErrors, messageAt } from "@/lib/form";
import { isCoachApiError, newIdempotencyKey } from "../api/coachApi";
import { COACH_NETWORK_MODE, useOnline } from "../hooks/coachQueries";
import { LoadError, Loading } from "../ui/parts";
import { AddExercisesDialog, type ExerciseRow } from "./AddExercisesDialog";
import { useLibraryApi } from "./api";
import {
  exerciseDetail,
  muscleIdsFor,
  nameMap,
  type MuscleChip,
} from "./exercises";
import { programmesUsing } from "./programmes";
import {
  libraryKeys,
  refreshWorkouts,
  useEquipment,
  useMuscleGroups,
  useProgrammeDetails,
  useProgrammes,
} from "./queries";
import type { CoachWorkout } from "./types";
import { WorkoutBuilder } from "./WorkoutBuilder";
import {
  emptyWorkout,
  moveExercise,
  newExercise,
  nextSupersetGroup,
  removeExercise,
  sameWorkout,
  toWorkoutInput,
  workoutValues,
  type WorkoutValues,
} from "./workoutBuilder";
import {
  WORKOUT_SERVER_FIELDS,
  workoutErrors,
  workoutResolver,
  workoutServerField,
  type WorkoutErrors,
} from "./workoutForm";

const SEARCH_DELAY_MS = 300;
export const WORKOUT_SAVE_FAILED =
  "Couldn’t save. Your changes are still here — try again.";
const OFFLINE_SAVE =
  "You’re offline. Your changes stay here; save when you’re back online.";
export const WORKOUT_LIMIT =
  "Your plan’s workout limit is reached, so this workout can’t be saved.";

export interface EmbeddedBuilder {
  backLabel: string;
  onCancel: () => void;
  onSaved: (workout: CoachWorkout) => void;
}

/**
 * C12f Workout builder (`/coach/library/workouts/new`, `/:workoutId/edit`),
 * or in place inside the programme builder (C12h "Create a workout").
 * Save goes through react-hook-form; the set editor's rules are in
 * `workoutBuilder.ts`. Offline, edits stay on the page (S7).
 */
export function WorkoutBuilderContainer({
  embedded,
}: {
  embedded?: EmbeddedBuilder;
}) {
  const { workoutId: routeId } = useParams();
  const workoutId = embedded ? undefined : routeId;
  const isNew = !workoutId;
  const api = useLibraryApi();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const online = useOnline();

  const saved = useQuery({
    queryKey: libraryKeys.workout(workoutId ?? ""),
    queryFn: () => api.workout(workoutId!),
    networkMode: COACH_NETWORK_MODE,
    enabled: !isNew,
  });
  const programmes = useProgrammes(!isNew);
  const details = useProgrammeDetails(
    isNew ? [] : (programmes.data ?? []).map((p) => p.id),
  );

  const [base, setBase] = useState<WorkoutValues | null>(null);
  if (!isNew && saved.data && base === null) setBase(workoutValues(saved.data));

  const form = useForm<WorkoutValues>({
    resolver: workoutResolver,
    defaultValues: emptyWorkout(),
    values: base ?? undefined,
  });
  const values = form.watch();
  // C12f opens the first exercise's set editor until the coach picks one.
  const [chosenKey, setOpenKey] = useState<string | null | undefined>(
    undefined,
  );
  const openKey =
    chosenKey === undefined ? (values.exercises[0]?.key ?? null) : chosenKey;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [discardAsk, setDiscardAsk] = useState(false);
  const key = useRef(newIdempotencyKey());

  // C12g Add exercises.
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [chip, setChip] = useState<MuscleChip>("All");
  const [picked, setPicked] = useState<string[]>([]);
  useEffect(() => {
    const t = window.setTimeout(
      () => setDebounced(query.trim()),
      SEARCH_DELAY_MS,
    );
    return () => window.clearTimeout(t);
  }, [query]);
  useEffect(() => {
    if (online) setNotice(null);
  }, [online]);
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

  if (!isNew && !base) {
    if (saved.isError) {
      return (
        <LoadError
          message={
            isCoachApiError(saved.error) && saved.error.status === 404
              ? "This workout isn’t in your library."
              : "Couldn’t load this workout. Check your connection and try again."
          }
          onRetry={() => void saved.refetch()}
        />
      );
    }
    return <Loading />;
  }

  const submitted = form.formState.isSubmitted;
  const live = workoutErrors(values);
  const server = form.formState.errors;
  const errors: WorkoutErrors = {
    name: (submitted ? live.name : undefined) ?? messageAt(server, "name"),
    exercises:
      (submitted ? live.exercises : undefined) ??
      messageAt(server, "exercises"),
    byExercise: { ...live.byExercise },
  };
  values.exercises.forEach((_, i) => {
    const m = messageAt(server, `exercises.${i}`);
    if (m && !errors.byExercise[i]) errors.byExercise[i] = m;
  });

  const dirty = isNew
    ? !sameWorkout(values, emptyWorkout())
    : !!base && !sameWorkout(values, base);
  const backTo = workoutId
    ? `/coach/library/workouts?workout=${workoutId}`
    : "/coach/library/workouts";

  function set<K extends keyof WorkoutValues>(k: K, v: WorkoutValues[K]) {
    form.clearErrors(k);
    form.setValue(k, v as never, { shouldDirty: true });
  }

  function leave() {
    if (embedded) embedded.onCancel();
    else void navigate(backTo);
  }

  async function save(valid: WorkoutValues) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const input = toWorkoutInput(valid);
      const result = workoutId
        ? await api.updateWorkout(workoutId, input)
        : await api.createWorkout(input, key.current);
      queryClient.setQueryData(libraryKeys.workout(result.id), result);
      await refreshWorkouts(queryClient);
      if (embedded) embedded.onSaved(result);
      else void navigate(`/coach/library/workouts?workout=${result.id}`);
    } catch (e) {
      if (applyServerErrors(e, form.setError, WORKOUT_SERVER_FIELDS)) return;
      const field =
        isCoachApiError(e) && e.status === 400 && e.code
          ? workoutServerField(e.code)
          : null;
      if (field) {
        form.setError(field.field, { type: "server", message: field.message });
        return;
      }
      if (isCoachApiError(e) && e.offline) setNotice(OFFLINE_SAVE);
      else if (isCoachApiError(e) && e.status === 402) setError(WORKOUT_LIMIT);
      else if (isCoachApiError(e) && e.status === 404) {
        setError("This workout isn’t in your library any more.");
      } else setError(WORKOUT_SAVE_FAILED);
    } finally {
      setBusy(false);
    }
  }

  const muscleNames = nameMap(muscles.data);
  const kitNames = nameMap(equipment.data);
  const inWorkout = new Set(values.exercises.map((e) => e.exerciseId));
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
    const group = superset ? nextSupersetGroup(values.exercises) : null;
    const added = picked
      .map((id) => rows?.find((r) => r.id === id))
      .filter((r): r is ExerciseRow => !!r)
      .map((r) => newExercise(r.id, r.name, r.detail, group));
    set("exercises", [...values.exercises, ...added]);
    if (added[0]) setOpenKey(added[0].key);
    setPicking(false);
    setPicked([]);
    setQuery("");
  }

  return (
    <WorkoutBuilder
      isNew={isNew}
      back={
        embedded
          ? { onBack: leave, label: embedded.backLabel }
          : { to: backTo, label: "Workouts" }
      }
      values={values}
      openKey={openKey}
      errors={errors}
      uses={workoutId ? programmesUsing(workoutId, details) : []}
      offline={!online}
      busy={busy}
      notice={notice}
      error={error}
      discardAsk={discardAsk}
      onName={(v) => set("name", v)}
      onDescription={(v) => set("description", v)}
      onVisibility={(v) => set("visibility", v)}
      onShowInOwnerLibrary={(v) => set("showInOwnerLibrary", v)}
      onToggle={(k) => setOpenKey(openKey === k ? null : k)}
      onExercise={(i, next) =>
        set(
          "exercises",
          values.exercises.map((ex, j) => (j === i ? next : ex)),
        )
      }
      onRemoveExercise={(i) =>
        set("exercises", removeExercise(values.exercises, i))
      }
      onMoveExercise={(from, to) =>
        set("exercises", moveExercise(values.exercises, from, to))
      }
      onAddExercise={() => setPicking(true)}
      onCancel={() => {
        if (dirty) setDiscardAsk(true);
        else leave();
      }}
      onSave={() => void form.handleSubmit(save)()}
      onKeepEditing={() => setDiscardAsk(false)}
      onDiscard={() => {
        setDiscardAsk(false);
        leave();
      }}
    >
      {picking && (
        <AddExercisesDialog
          query={query}
          chip={chip}
          rows={rows}
          selected={picked}
          error={
            exercises.isError
              ? online
                ? "Couldn’t load exercises. Try again."
                : "You’re offline. Exercises load when you’re back online."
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
      )}
    </WorkoutBuilder>
  );
}
