import { View } from "react-native";

import type { ApiError } from "@/shared/errors";
import type { SessionExercise } from "@/domain/models/session";
import type { Workout } from "@/domain/models/workout";
import { ActiveSupersetRow } from "@/ui/components/session/ActiveSupersetRow/ActiveSupersetRow";
import { RestTimerDisplay } from "@/ui/components/session/RestTimerDisplay/RestTimerDisplay";
import { SessionHeader } from "@/ui/components/session/SessionHeader/SessionHeader";
import { AIFailsafePresenter } from "@/ui/presenters/AIFailsafePresenter";
import { AthleteProgramPresenter } from "@/ui/presenters/AthleteProgramPresenter";
import { EndConfirmDialogPresenter } from "@/ui/presenters/EndConfirmDialogPresenter";
import { TrainerBannerPresenter } from "@/ui/presenters/TrainerBannerPresenter";
import { WorkoutEditorPresenter } from "@/ui/presenters/WorkoutEditorPresenter";
import { WorkoutsListPresenter } from "@/ui/presenters/WorkoutsListPresenter";
import type { Scene } from ".";
import { loggingExercises } from "./train";

const noop = () => undefined;
const failed = { code: "server", message: "Try again." } as unknown as ApiError;

const superset = (): SessionExercise[] =>
  loggingExercises(3)
    .slice(1)
    .map((e, i) => ({ ...e, notes: i === 0 ? "Slow down" : null }));

const headerAndSuperset = (withNotes: boolean) => (
  <View style={{ flex: 1, paddingTop: 60 }}>
    <SessionHeader
      sessionName="Lower Body B"
      startedAt="2026-12-16T08:20:00.000Z"
      clock={() => Date.parse("2026-12-16T08:52:10.000Z")}
      onMinimize={noop}
      onEnd={noop}
    />
    <ActiveSupersetRow
      supersetGroup={1}
      exercises={superset().map((e) => ({
        ...e,
        notes: withNotes ? e.notes : null,
      }))}
      previousSetsByExercise={{
        "se-1": {
          1: { weightKg: 77.5, reps: 8 },
          2: { weightKg: 77.5, reps: 8 },
        },
      }}
      templateByExercise={{ "se-1": { restSeconds: 90 } }}
      onLogSupersetSet={noop}
      onUpdateSet={noop}
      onRemoveSupersetSet={noop}
      onStartRest={noop}
      onSubstitute={noop}
      onRemoveExercise={noop}
      onOpenSupersetNotes={noop}
      onAddExerciseToSuperset={noop}
    />
  </View>
);

const workout = (id: string, name: string): Workout => ({
  id,
  name,
  description: null,
  createdBy: "me",
  visibility: "private",
  estimatedDurationMinutes: 55,
  showInOwnerLibrary: true,
  exercises: [],
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
});
const row = (id: string, name: string) => ({
  workout: workout(id, name),
  detail: "4 exercises · about 55 min",
});

const library = (
  over: Partial<Parameters<typeof WorkoutsListPresenter>[0]>,
) => (
  <WorkoutsListPresenter
    isInitialLoading={false}
    error={null}
    isRefreshing={false}
    assigned={[row("a", "Lower Body B")]}
    assignedFrom="from Jordan"
    mine={[row("b", "Push A"), row("c", "Pull B")]}
    templates={[row("d", "Full Body Beginner")]}
    userWorkoutLimit={3}
    isAtLimit
    currentUserId="me"
    onStartEmpty={noop}
    onCreate={noop}
    onLogPast={noop}
    onUpgrade={noop}
    onOpen={noop}
    onStart={noop}
    onLongPress={noop}
    onRetry={noop}
    onRefresh={noop}
    {...over}
  />
);

const editor = (over: { isLoading: boolean; loadError: ApiError | null }) => (
  <WorkoutEditorPresenter
    {...over}
    formState={{
      name: "",
      description: "",
      visibility: "private",
      showInOwnerLibrary: true,
      exercises: [],
    }}
    isSubmitting={false}
    hasAttemptedSubmit={false}
    submitError={null}
    pickerVisible={false}
    isCoachContext={false}
    onSetName={noop}
    onSetDescription={noop}
    onSetVisibility={noop}
    onSetShowInOwnerLibrary={noop}
    onAddExerciseTap={noop}
    onClosePicker={noop}
    onAddExercises={noop}
    onAddSuperset={noop}
    onRemoveExercise={noop}
    onExerciseConfigChange={noop}
    onSubmit={noop}
    onCancel={noop}
    onGoBackFromError={noop}
  />
);

const program = (
  over: Partial<Parameters<typeof AthleteProgramPresenter>[0]>,
) => (
  <AthleteProgramPresenter
    program={{
      id: "p",
      name: "Strength block",
      description: "Eight weeks of lower and upper days.",
      durationWeeks: 8,
      daysPerWeek: 4,
      workoutCount: 2,
      status: "started",
      startDate: "2026-12-01",
      endDate: null,
      week: 3,
      workouts: ["Lower Body B", "Upper Body A"].map((name, i) => ({
        id: `pw-${i}`,
        workoutId: `w-${i}`,
        position: i,
        name,
        estimatedDurationMinutes: i ? null : 55,
      })),
    }}
    isLoading={false}
    isRefreshing={false}
    error={null}
    onRefresh={noop}
    onBack={noop}
    onOpenWorkout={noop}
    {...over}
  />
);

export const loggingScenes: Record<string, Scene> = {
  "log-superset": { render: () => headerAndSuperset(true) },
  "log-superset-plain": { render: () => headerAndSuperset(false) },
  "log-rest": {
    render: () => (
      <RestTimerDisplay
        isActive
        remainingSeconds={74}
        totalSeconds={90}
        progress={0.2}
        onSkip={noop}
        onDismiss={noop}
      />
    ),
  },
  "log-end": {
    render: () => (
      <EndConfirmDialogPresenter
        elapsed="32:10"
        onKeepGoing={noop}
        onEnd={noop}
      />
    ),
  },
  "log-discard": {
    render: () => (
      <EndConfirmDialogPresenter
        elapsed="32:10"
        variant="discard"
        onKeepGoing={noop}
        onEnd={noop}
      />
    ),
  },
  "log-coach-banner": {
    coach: true,
    render: () => (
      <View style={{ paddingTop: 80 }}>
        <TrainerBannerPresenter
          withClient={{ initials: "JH", name: "Jo Hart" }}
          retroactive
        />
        <TrainerBannerPresenter
          withClient={{ initials: "SP", name: "Sam Patel" }}
        />
      </View>
    ),
  },
  "train-library": { render: () => library({}) },
  "train-program": { render: () => program({}) },
  "train-program-error": {
    render: () => program({ program: null, error: failed }),
  },
  "editor-loading": {
    render: () => editor({ isLoading: true, loadError: null }),
  },
  "editor-failed": {
    render: () => editor({ isLoading: false, loadError: failed }),
  },
  "ai-failsafe": {
    render: () => (
      <AIFailsafePresenter onDismiss={noop} onBuildManually={noop} />
    ),
  },
};
