import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useForm } from "react-hook-form";
import type { Workout } from "@/domain/models/workout";
import type { SubstituteCandidate } from "@/domain/models/loadout";
import {
  NEW_EXERCISE_REPS,
  addSet,
  applyOptions,
  copyInput,
  editedExercises,
  firstName,
  restNotice,
  nextSession,
  quickEditErrorCode,
  quickEditErrorCopy,
  quickEditLine,
  restLabel,
  sameRepsForAll,
  setReps,
  setsLine,
  stepReps,
  type NextSession,
} from "@/domain/services/coachQuickEdit.service";
import { useAdapters } from "@/ui/hooks/useAdapters";
import {
  DEFAULT_SCOPE,
  quickEditAccepts,
  quickEditResolver,
  type QuickEditValues,
} from "@/ui/forms/quickEditForms";
import { AddExercisePopover } from "@/ui/components/workouts/AddExercisePopover";
import { EquipmentAwareSwapSheet } from "@/ui/components/workouts/EquipmentAwareSwapSheet";
import {
  CoachQuickEditPresenter,
  QuickEditSheet,
} from "@/ui/presenters/coach/CoachQuickEditPresenter";

/**
 * PER-214 (C5d, C5e): `/clients/[id]/quick-edit?programId=` — the coach's
 * Quick edit of the client's Next workout, opened from the Next hero on the
 * Training tab. Reads the programme detail (Next and the programme's own
 * workout) and Next's workout, online like the other coach screens.
 *
 * Each "Save change" makes one change with the existing endpoints (see
 * `coachQuickEdit.service`): a client-only copy swapped onto Next or onto
 * the rest of this client's programme, or an edit of the programme's own
 * workout in the Library. The page then reads both again, so the list shows
 * what the client now has.
 */

type Loaded =
  | { status: "loading" }
  | { status: "error" }
  | { status: "empty" }
  | { status: "ready"; next: NextSession; workout: Workout };

/**
 * What's open over the list. One at a time: the swap picker and the exercise
 * picker are sheets of their own, so the edit sheet steps aside for them.
 */
type Mode = "list" | "sheet" | "swap" | "add";

const EMPTY_VALUES: QuickEditValues = {
  exerciseId: "",
  exerciseName: "",
  reps: [],
  scope: DEFAULT_SCOPE,
};

const NEW_EXERCISE_REST = 90;

export function CoachQuickEditContainer() {
  const router = useRouter();
  const { id, programId, name } = useLocalSearchParams<{
    id: string;
    programId: string;
    name?: string;
  }>();
  const { api } = useAdapters();
  const clientName = name ?? null;

  const [loaded, setLoaded] = useState<Loaded>({ status: "loading" });
  const [reload, setReload] = useState(0);
  const request = useRef(0);

  useEffect(() => {
    if (!id || !programId) return;
    const mine = ++request.current;
    // A failed re-read after a save keeps what's on screen.
    const failed = () =>
      setLoaded((l) => (l.status === "ready" ? l : { status: "error" }));
    void (async () => {
      const detail = await api.getProgram(programId);
      if (mine !== request.current) return;
      if (!detail.ok) return failed();
      const next = nextSession([detail.value], id);
      if (!next) {
        setLoaded({ status: "empty" });
        return;
      }
      const workout = await api.getWorkout(next.workoutId);
      if (mine !== request.current) return;
      if (!workout.ok) return failed();
      setLoaded({ status: "ready", next, workout: workout.value });
    })();
  }, [api, id, programId, reload]);

  const form = useForm<QuickEditValues>({
    resolver: quickEditResolver,
    defaultValues: EMPTY_VALUES,
  });
  const values = form.watch();
  const rootError = form.formState.errors.root?.message ?? null;

  const [mode, setMode] = useState<Mode>("list");
  // The exercise being changed: an index, or null for a new one at the end.
  // `undefined` while nothing is being edited.
  const [editing, setEditing] = useState<number | null | undefined>(undefined);
  // Whether the swap picker returns to the sheet (opened from it).
  const swapFromSheet = useRef(false);
  const [saving, setSaving] = useState(false);
  // A save that only partly applied (a started Next kept its version).
  const [notice, setNotice] = useState<string | null>(null);

  const ready = loaded.status === "ready" ? loaded : null;
  const ordered = useMemo(
    () =>
      ready
        ? [...ready.workout.exercises].sort((a, b) => a.sortOrder - b.sortOrder)
        : [],
    [ready],
  );

  const startEdit = useCallback(
    (index: number) => {
      const we = ordered[index];
      if (!we) return false;
      form.reset({
        exerciseId: we.exerciseId,
        exerciseName: we.exercise?.name ?? "Exercise",
        reps: setReps(we),
        scope: DEFAULT_SCOPE,
      });
      setEditing(index);
      return true;
    },
    [ordered, form],
  );

  const onOpenExercise = useCallback(
    (index: number) => {
      if (startEdit(index)) setMode("sheet");
    },
    [startEdit],
  );

  // The row's swap icon goes straight to the picker; the pick then opens the
  // sheet so the coach chooses how far the swap goes.
  const onSwapExercise = useCallback(
    (index: number) => {
      if (!startEdit(index)) return;
      swapFromSheet.current = false;
      setMode("swap");
    },
    [startEdit],
  );

  // Each sheet's own dismiss (drag, backdrop) only counts while it's the one
  // open: closing a sheet in code to open another also calls its onClose.
  const onCloseSheet = useCallback(() => {
    setMode((m) => (m === "sheet" ? "list" : m));
  }, []);
  const onCloseSwap = useCallback(() => {
    setMode((m) =>
      m === "swap" ? (swapFromSheet.current ? "sheet" : "list") : m,
    );
  }, []);
  const onCloseAdd = useCallback(() => {
    setMode((m) => (m === "add" ? "list" : m));
  }, []);

  useEffect(() => {
    if (mode === "list") {
      setEditing(undefined);
      form.clearErrors();
    }
  }, [mode, form]);

  const onSheetSwap = useCallback(() => {
    swapFromSheet.current = true;
    setMode("swap");
  }, []);

  const onPickSubstitute = useCallback(
    (candidate: SubstituteCandidate) => {
      form.setValue("exerciseId", candidate.id);
      form.setValue("exerciseName", candidate.name);
      setMode("sheet");
    },
    [form],
  );

  const onAddExercises = useCallback(
    (picked: { id: string; name?: string }[]) => {
      const first = picked[0];
      if (!first) {
        setMode("list");
        return;
      }
      form.reset({
        exerciseId: first.id,
        exerciseName: first.name ?? "Exercise",
        reps: [...NEW_EXERCISE_REPS],
        scope: DEFAULT_SCOPE,
      });
      setEditing(null);
      setMode("sheet");
    },
    [form],
  );

  const onSave = useMemo(
    () =>
      form.handleSubmit(async (v) => {
        if (!ready || editing === undefined || !id) return;
        const { next, workout } = ready;
        setSaving(true);
        setNotice(null);
        let kept: { nextKept: boolean; keptDifferent: number } | null = null;
        const exercises = editedExercises(workout, {
          index: editing,
          exerciseId: v.exerciseId,
          reps: v.reps,
        });
        let error: {
          programCode?: string;
          status?: number;
          code: string;
        } | null = null;
        if (v.scope === "library") {
          const r = await api.updateWorkout(next.workoutId, { exercises });
          if (!r.ok) error = r.error;
        } else {
          const copy = await api.createWorkout(copyInput(workout, exercises));
          if (!copy.ok) {
            error = copy.error;
          } else if (v.scope === "session") {
            const r = await api.swapClientWorkoutAssignment(
              id,
              next.nextAssignmentId,
              { workoutId: copy.value.id },
            );
            if (!r.ok) error = r.error;
          } else {
            // The server works out which workouts move from Next's own row.
            const r = await api.swapClientProgrammeWorkout(
              id,
              next.programmeAssignmentId,
              {
                fromAssignmentId: next.nextAssignmentId,
                toWorkoutId: copy.value.id,
              },
            );
            if (!r.ok) error = r.error;
            else kept = r.value;
          }
          // A failed swap leaves the hidden copy in place on purpose: a lost
          // response can't tell us the swap didn't land, and deleting a
          // workout the client's rows already point at would take those rows
          // with it. Unused copies are left for a server-side clean-up.
        }
        setSaving(false);
        if (error) {
          form.setError("root", {
            message: quickEditErrorCopy(quickEditErrorCode(error)),
          });
          return;
        }
        setNotice(kept ? restNotice(clientName, kept) : null);
        setMode("list");
        setReload((n) => n + 1);
      }),
    [form, ready, editing, id, api, clientName],
  );

  const onBack = useCallback(() => {
    if (router.canGoBack()) router.back();
  }, [router]);

  const editingRow =
    editing !== undefined && editing !== null ? ordered[editing] : undefined;
  const restSeconds =
    editing === null ? NEW_EXERCISE_REST : (editingRow?.restSeconds ?? null);
  const existingIds = ordered.map((we) => we.exerciseId);
  const who = firstName(clientName);

  const sheets = ready ? (
    <>
      <QuickEditSheet
        visible={mode === "sheet"}
        onClose={onCloseSheet}
        exerciseName={values.exerciseName}
        subline={who ? `${who} sets the weight` : "They set the weight"}
        reps={values.reps}
        rest={restSeconds ? restLabel(restSeconds) : null}
        onStep={(set, delta) =>
          form.setValue(
            "reps",
            values.reps.map((r, i) => (i === set ? stepReps(r, delta) : r)),
          )
        }
        onAddSet={() => form.setValue("reps", addSet(values.reps))}
        onSameReps={() => form.setValue("reps", sameRepsForAll(values.reps))}
        onSwapExercise={onSheetSwap}
        options={applyOptions(ready.next, clientName)}
        scope={values.scope}
        onScope={(scope) => form.setValue("scope", scope)}
        onSave={() => void onSave()}
        canSave={quickEditAccepts(values)}
        saving={saving}
        error={rootError}
      />
      <EquipmentAwareSwapSheet
        visible={mode === "swap"}
        onClose={onCloseSwap}
        forExerciseId={mode === "swap" ? values.exerciseId : null}
        exerciseName={values.exerciseName}
        existingExerciseIds={existingIds}
        onSelect={onPickSubstitute}
        testID="quick-edit-swap-picker"
      />
      <AddExercisePopover
        visible={mode === "add"}
        onClose={onCloseAdd}
        onAddExercises={onAddExercises}
        onAddSuperset={onAddExercises}
        existingExerciseIds={existingIds}
      />
    </>
  ) : undefined;

  return (
    <CoachQuickEditPresenter
      status={loaded.status}
      clientName={clientName ?? "Client"}
      workoutName={ready?.next.workoutName ?? ""}
      line={ready ? quickEditLine(ready.next, ready.workout) : ""}
      rows={ordered.map((we) => ({
        key: we.id,
        name: we.exercise?.name ?? "Exercise",
        line: setsLine(we),
      }))}
      activeIndex={editing ?? null}
      notice={notice}
      onBack={onBack}
      onDone={onBack}
      onRetry={() => {
        setLoaded({ status: "loading" });
        setReload((n) => n + 1);
      }}
      onOpenExercise={onOpenExercise}
      onSwapExercise={onSwapExercise}
      onAddExercise={() => setMode("add")}
      sheet={sheets}
    />
  );
}
