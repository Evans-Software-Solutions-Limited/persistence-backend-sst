import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { useNavigate, useParams } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { t as translate } from "@persistence/i18n";
import { applyServerErrors, fieldMessages } from "@/lib/form";
import { useT } from "@/lib/useT";
import { isCoachApiError } from "../api/coachApi";
import { useOnline } from "../hooks/coachQueries";
import { LoadError, Loading } from "../ui/parts";
import { useLibraryApi } from "./api";
import {
  ProgrammeBuilder,
  type AddWorkoutRow,
  type BuilderEntry,
} from "./ProgrammeBuilder";
import {
  emptyProgramme,
  entryKey,
  moveEntry,
  programmeResolver,
  programmeServerCodes,
  programmeServerFields,
  programmeValues,
  sameProgramme,
  toProgramInput,
  type ProgrammeValues,
} from "./programmeForm";
import { isLive, workoutLine, workoutsById } from "./programmes";
import {
  libraryKeys,
  refreshProgrammes,
  refreshWorkouts,
  useLibraryWorkouts,
  useProgramme,
} from "./queries";
import type { CoachWorkout } from "./types";
import { setCount } from "./workoutBuilder";
import { WorkoutBuilderContainer } from "./WorkoutBuilderContainer";

const saveFailedMessage = () =>
  translate("webCoachTools:programmeBuilder.saveFailed");
const offlineSaveMessage = () =>
  translate("webCoachTools:programmeBuilder.offlineStays");

const ERROR_KEYS = [
  "name",
  "description",
  "weeks",
  "daysPerWeek",
  "workouts",
] as const;

/**
 * C12c Programme builder (`/coach/library/programmes/new`,
 * `/:programId/edit`). Save sends the whole programme to the existing
 * create / update route. Offline, edits stay on the page and Save waits.
 * "Create a workout" (C12h) opens the workout builder in place, so the
 * programme's unsaved edits stay; the new workout joins the end.
 */
export function ProgrammeBuilderContainer() {
  const t = useT();
  const { programId } = useParams();
  const isNew = !programId;
  const api = useLibraryApi();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const online = useOnline();
  const detail = useProgramme(programId);
  const workouts = useLibraryWorkouts();

  // Only the first read seeds the form; later refetches don't reset edits.
  const [baseValues, setBaseValues] = useState<ProgrammeValues | null>(null);
  if (!isNew && detail.data && baseValues === null) {
    setBaseValues(programmeValues(detail.data));
  }
  const form = useForm<ProgrammeValues>({
    resolver: programmeResolver,
    mode: "onSubmit",
    reValidateMode: "onChange",
    defaultValues: emptyProgramme(),
    values: baseValues ?? undefined,
  });
  const values = form.watch();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [discardAsk, setDiscardAsk] = useState(false);
  const [adding, setAdding] = useState(false);
  const [addQuery, setAddQuery] = useState("");
  const [creating, setCreating] = useState(false);
  // Names for workouts made here before the list refetches.
  const [made, setMade] = useState<CoachWorkout[]>([]);

  useEffect(() => {
    if (online) setNotice(null);
  }, [online]);

  if (!isNew && !detail.data) {
    if (detail.isError) {
      return (
        <LoadError
          message={
            isCoachApiError(detail.error) && detail.error.status === 404
              ? t("webCoachTools:programmes.notInLibrary")
              : t("webCoachTools:programmes.loadFailed")
          }
          onRetry={() => void detail.refetch()}
        />
      );
    }
    return <Loading />;
  }

  const byId = workoutsById([...(workouts.data ?? []), ...made]);
  const namesFromDetail = new Map(
    (detail.data?.workouts ?? []).map((w) => [w.workoutId, w] as const),
  );
  const entries: BuilderEntry[] = values.workouts.map((e) => {
    const w = byId.get(e.workoutId);
    const fromDetail = namesFromDetail.get(e.workoutId);
    return {
      key: e.key,
      name: w?.name ?? fromDetail?.name ?? t("webCoachTools:say.workout"),
      line: workoutLine(
        w ? w.exercises.length : null,
        w?.estimatedDurationMinutes ??
          fromDetail?.estimatedDurationMinutes ??
          null,
      ),
    };
  });

  const q = addQuery.trim().toLowerCase();
  const addRows: AddWorkoutRow[] | null = adding
    ? (workouts.data ?? [])
        .filter((w) => !q || w.name.toLowerCase().includes(q))
        .map((w) => ({
          id: w.id,
          name: w.name,
          line: `${t("webCoachTools:programmes.exerciseCount", { count: w.exercises.length })} · ${t("webCoachTools:programmeBuilder.setCount", { count: setCount(w) })}`,
        }))
    : null;

  const dirty = isNew
    ? !sameProgramme(values, emptyProgramme())
    : !!baseValues && !sameProgramme(values, baseValues);
  const backTo = isNew
    ? "/coach/library/programmes"
    : `/coach/library/programmes/${programId}`;

  function set<K extends keyof ProgrammeValues>(
    key: K,
    value: ProgrammeValues[K],
  ) {
    form.setValue(key, value as never, {
      shouldDirty: true,
      shouldValidate: form.formState.isSubmitted,
    });
  }

  function addWorkout(workoutId: string) {
    set("workouts", [...values.workouts, { key: entryKey(), workoutId }]);
    setAdding(false);
    setAddQuery("");
  }

  async function save(valid: ProgrammeValues) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const input = toProgramInput(valid);
      const saved = isNew
        ? await api.createProgramme(input)
        : await api.updateProgramme(programId!, input);
      queryClient.setQueryData(libraryKeys.programme(saved.id), saved);
      await refreshProgrammes(queryClient);
      void navigate(`/coach/library/programmes/${saved.id}`);
    } catch (e) {
      const code = isCoachApiError(e) ? e.code : null;
      const mapped = code ? programmeServerCodes()[code] : undefined;
      if (mapped) {
        form.setError(mapped.field, {
          type: "server",
          message: mapped.message,
        });
        return;
      }
      if (applyServerErrors(e, form.setError, programmeServerFields())) return;
      if (isCoachApiError(e) && e.offline) setNotice(offlineSaveMessage());
      else if (isCoachApiError(e) && e.status === 404) {
        setError(t("webCoachTools:programmeBuilder.gone"));
      } else setError(saveFailedMessage());
    } finally {
      setBusy(false);
    }
  }

  if (creating) {
    return (
      <WorkoutBuilderContainer
        embedded={{
          backLabel: values.name.trim() || t("webCoachTools:say.programme"),
          onCancel: () => setCreating(false),
          onSaved: (w) => {
            setMade((m) => [...m, w]);
            setCreating(false);
            set("workouts", [
              ...form.getValues("workouts"),
              { key: entryKey(), workoutId: w.id },
            ]);
            void refreshWorkouts(queryClient);
          },
        }}
      />
    );
  }

  return (
    <ProgrammeBuilder
      isNew={isNew}
      backTo={backTo}
      backLabel={
        isNew
          ? t("webCoachTools:say.programmes")
          : (detail.data?.name ?? t("webCoachTools:say.programme"))
      }
      values={values}
      entries={entries}
      errors={fieldMessages(form.formState.errors, ERROR_KEYS)}
      clients={(detail.data?.assignments ?? []).filter(isLive).map((a) => ({
        initials: a.clientInitials,
        name: a.clientName,
      }))}
      offline={!online}
      busy={busy}
      notice={notice}
      error={error}
      discardAsk={discardAsk}
      addRows={addRows}
      addQuery={addQuery}
      onName={(v) => set("name", v)}
      onDescription={(v) => set("description", v)}
      onDuration={(v) => set("duration", v)}
      onWeeks={(v) => set("weeks", v)}
      onDays={(v) => set("daysPerWeek", v)}
      onMove={(from, to) =>
        set("workouts", moveEntry(values.workouts, from, to))
      }
      onRemove={(i) =>
        set(
          "workouts",
          values.workouts.filter((_, j) => j !== i),
        )
      }
      onOpenAdd={() => setAdding(true)}
      onCloseAdd={() => {
        setAdding(false);
        setAddQuery("");
      }}
      onAddQuery={setAddQuery}
      onAddWorkout={addWorkout}
      onCreateWorkout={() => {
        setAdding(false);
        setCreating(true);
      }}
      onCancel={() => {
        if (dirty) setDiscardAsk(true);
        else void navigate(backTo);
      }}
      onSave={() => void form.handleSubmit(save)()}
      onKeepEditing={() => setDiscardAsk(false)}
      onDiscard={() => {
        setDiscardAsk(false);
        void navigate(backTo);
      }}
    />
  );
}
