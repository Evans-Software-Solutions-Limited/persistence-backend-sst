import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { useNavigate, useParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { t as translate } from "@persistence/i18n";
import { applyServerErrors, messageAt } from "@/lib/form";
import { useT } from "@/lib/useT";
import { isCoachApiError, newIdempotencyKey } from "../api/coachApi";
import { COACH_NETWORK_MODE, useOnline } from "../hooks/coachQueries";
import { LoadError, Loading } from "../ui/parts";
import { useLibraryApi } from "./api";
import { programmesUsing } from "./programmes";
import {
  libraryKeys,
  refreshWorkouts,
  useProgrammeDetails,
  useProgrammes,
} from "./queries";
import type { CoachWorkout } from "./types";
import { useDraftNames } from "./useDraftNames";
import { useExercisePicker } from "./useExercisePicker";
import { WorkoutBuilder } from "./WorkoutBuilder";
import {
  emptyWorkout,
  moveExercise,
  removeExercise,
  sameWorkout,
  toWorkoutInput,
  workoutValues,
  type WorkoutValues,
} from "./workoutBuilder";
import {
  workoutErrors,
  workoutLimitMessage,
  workoutResolver,
  workoutServerField,
  workoutServerFields,
  type WorkoutErrors,
} from "./workoutForm";

const workoutSaveFailedMessage = () =>
  translate("webCoachTools:workoutBuilder.saveFailed");
const offlineSaveMessage = () =>
  translate("webCoachTools:programmeBuilder.offlineStays");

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
  const t = useT();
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
  const draft = form.watch();
  const values: WorkoutValues = {
    ...draft,
    exercises: useDraftNames(draft.exercises, saved.data?.exercises),
  };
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

  useEffect(() => {
    if (online) setNotice(null);
  }, [online]);
  // C12g Add exercises.
  const picker = useExercisePicker(values.exercises, (added) => {
    set("exercises", [...values.exercises, ...added]);
    if (added[0]) setOpenKey(added[0].key);
  });

  if (!isNew && !base) {
    if (saved.isError) {
      return (
        <LoadError
          message={
            isCoachApiError(saved.error) && saved.error.status === 404
              ? t("webCoachTools:workoutBuilder.notInLibrary")
              : t("webCoachTools:workoutBuilder.loadFailed")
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
      if (applyServerErrors(e, form.setError, workoutServerFields())) return;
      const field =
        isCoachApiError(e) && e.status === 400 && e.code
          ? workoutServerField(e.code)
          : null;
      if (field) {
        form.setError(field.field, { type: "server", message: field.message });
        return;
      }
      if (isCoachApiError(e) && e.offline) setNotice(offlineSaveMessage());
      else if (isCoachApiError(e) && e.status === 402)
        setError(workoutLimitMessage());
      else if (isCoachApiError(e) && e.status === 404) {
        setError(t("webCoachTools:workoutBuilder.gone"));
      } else setError(workoutSaveFailedMessage());
    } finally {
      setBusy(false);
    }
  }

  return (
    <WorkoutBuilder
      isNew={isNew}
      back={
        embedded
          ? { onBack: leave, label: embedded.backLabel }
          : { to: backTo, label: t("webCoachTools:say.workouts") }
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
      onAddExercise={picker.start}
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
      {picker.dialog}
    </WorkoutBuilder>
  );
}
