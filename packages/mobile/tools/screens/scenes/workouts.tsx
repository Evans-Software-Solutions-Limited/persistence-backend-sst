import { useState } from "react";
import { ScrollView, View } from "react-native";

import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { AdapterProvider } from "@/ui/hooks/useAdapters";

import type { Workout, WorkoutExercise } from "@/domain/models/workout";
import type { WorkoutVariationSummary } from "@/domain/models/loadout";
import { buildWorkoutSummary } from "@/domain/services/workoutSummary";
import { CompactReorderRow } from "@/ui/components/workouts/CompactReorderRow";
import { ActiveSessionPresenter } from "@/ui/presenters/ActiveSessionPresenter";
import { TogetherStartRow } from "@/ui/presenters/TogetherStartRow";
import { WorkoutDetailPresenter } from "@/ui/presenters/WorkoutDetailPresenter";
import { WorkoutDetailsPresenter } from "@/ui/presenters/WorkoutDetailsPresenter";
import { WorkoutFormBody } from "@/ui/presenters/WorkoutFormBody";
import type { Scene } from ".";
import { loggingExercises } from "./train";

const noop = () => undefined;

const NAMES = [
  "Back Squat",
  "Romanian Deadlift",
  "Leg Press",
  "Walking Lunge",
  "Standing Calf Raise",
];

const planned = (i: number, group: number | null): WorkoutExercise => ({
  id: `we-${i}`,
  exerciseId: `ex-${i}`,
  sortOrder: i,
  supersetGroup: group,
  targetSets: 3,
  targetRepsMin: 8,
  targetRepsMax: 10,
  targetDurationSeconds: null,
  restSeconds: 60,
  notes: null,
  exercise: {
    id: `ex-${i}`,
    name: NAMES[i]!,
    category: "strength",
    difficultyLevel: "intermediate",
    videoUrl: null,
    thumbnailUrl: null,
  },
});

const workout: Workout = {
  id: "w",
  name: "Lower Body B",
  description: "Slow on the way down.",
  createdBy: "me",
  visibility: "private",
  estimatedDurationMinutes: 55,
  showInOwnerLibrary: true,
  exercises: NAMES.map((_, i) => planned(i, i === 2 || i === 3 ? 1 : null)),
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
};

const setup = (id: string, name: string, swapCount: number) =>
  ({
    id,
    name,
    description: null,
    parentWorkoutId: "w",
    variationKind: "loadout",
    sourceGymId: null,
    sourceGymName: name,
    sourceEquipmentTypeIds: null,
    estimatedDurationMinutes: 55,
    swapCount,
    createdAt: null,
    updatedAt: null,
  }) satisfies WorkoutVariationSummary;

export function OpenWorkout({ coach = false }: { coach?: boolean }) {
  const together = {
    detail: "Nearby or Online",
    onStart: noop,
    flat: true,
  };
  return (
    <WorkoutDetailPresenter
      workout={workout}
      history={
        coach
          ? null
          : {
              completedCount: 6,
              lastCompletedAt: "2026-12-13T09:00:00Z",
              avgDurationSeconds: 3120,
              lastSession: {
                completedAt: "2026-12-13T09:00:00Z",
                totalVolumeKg: 8420,
                durationSeconds: 3060,
              },
            }
      }
      isHistoryLoading={false}
      muscles={["Quadriceps", "Glutes", "Hamstrings"]}
      equipmentLabel="Barbell"
      isOwner={!coach}
      isLoading={false}
      error={null}
      onClose={noop}
      onEdit={noop}
      onStartWorkout={noop}
      onExercisePress={noop}
      togetherEntry={<TogetherStartRow {...together} />}
      showLoadout
      loadoutVariations={
        coach ? [] : [setup("a", "Hotel gym", 3), setup("b", "Home", 0)]
      }
      onOpenLoadout={noop}
      onOpenVariation={noop}
      askCoach={coach ? { label: "Ask Ellie about this", onPress: noop } : null}
      changedBy={
        new Map(
          coach
            ? [
                ["ex-1", "Changed by Ellie"],
                ["ex-3", "Changed by Ellie"],
              ]
            : [],
        )
      }
    />
  );
}

const NO_SET_EDITOR = {
  onSetName: noop,
  onSetDescription: noop,
  onSetVisibility: noop,
  onSetShowInOwnerLibrary: noop,
  onAddExerciseTap: noop,
  onClosePicker: noop,
  onAddExercises: noop,
  onAddSuperset: noop,
  onRemoveExercise: noop,
  onExerciseConfigChange: noop,
  onSubmit: noop,
  onCancel: noop,
};

export function Editor({
  coach = false,
  broken = false,
}: {
  coach?: boolean;
  broken?: boolean;
}) {
  // The exercise picker, closed here, asks for these.
  const [adapters] = useState(
    () =>
      ({
        api: new InMemoryApiAdapter(),
        auth: new InMemoryAuthAdapter(),
        storage: new InMemoryStorageAdapter(),
        netInfo: new InMemoryNetInfoAdapter(true),
      }) as never,
  );
  return (
    <AdapterProvider adapters={adapters}>
      <WorkoutFormBody
        {...NO_SET_EDITOR}
        formState={{
          name: "Lower Body B",
          description: "Slow on the way down.",
          visibility: "private",
          showInOwnerLibrary: !coach,
          exercises: NAMES.map((exercise_name, i) => ({
            id: `f-${i}`,
            exercise_id: `ex-${i}`,
            exercise_name,
            sort_order: i,
            target_sets: i === 2 ? 2 : 3,
            target_reps_min: 5,
            target_reps_max: 8,
            rest_seconds: 150,
            superset_group: i === 2 || i === 3 ? 1 : null,
            set_reps:
              broken && i === 1
                ? [
                    { min: 0, max: 8 },
                    { min: 8, max: 8 },
                  ]
                : null,
          })),
        }}
        isSubmitting={false}
        hasAttemptedSubmit={broken}
        submitError={null}
        pickerVisible={false}
        isCoachContext={coach}
        onReorderExercise={noop}
        headerTitle="Edit Workout"
        backTestID="back"
        saveLabel="Update workout"
        ownerToggleSub="Keep this workout in your own library. It stays assignable to clients either way."
        lastTimeHints={{ "ex-0": "Last time 120 kg × 5, 5, 5" }}
        collapsedByDefault={
          new Set(broken ? ["f-0", "f-4"] : ["f-1", "f-3", "f-4"])
        }
      />
    </AdapterProvider>
  );
}

/** Reorder mode's rows, laid out by hand: Chrome has no drag. */
export function ReorderRows() {
  const rows = [
    ["Back Squat"],
    ["Romanian Deadlift"],
    ["Leg Press", "Walking Lunge"],
    ["Standing Calf Raise"],
    ["Barbell Bench Press Close Grip", "Chest-supported Dumbbell Row"],
  ];
  return (
    <View style={{ padding: 16, paddingTop: 80 }}>
      {rows.map((names, i) => (
        <CompactReorderRow
          key={names[0]}
          exerciseNames={names}
          position={i + 1}
          total={rows.length}
          onMove={noop}
          {...{ lifted: i === 1 || i === 4 }}
        />
      ))}
    </View>
  );
}

const details = () => {
  const exercises = loggingExercises(3).map((e) => ({
    ...e,
    sets: e.sets.filter((s) => s.isCompleted),
  }));
  return buildWorkoutSummary(
    {
      id: "s",
      userId: "me",
      workoutId: null,
      name: "Lower Body B",
      status: "completed",
      startedAt: "2026-12-13T09:00:00Z",
      completedAt: "2026-12-13T09:52:00Z",
      notes: null,
      exercises,
    },
    3120,
    [
      {
        exerciseId: "ex-0",
        exerciseName: "Bench press",
        recordType: "max_weight",
        newValue: 80,
        previousValue: 77.5,
        setId: "se-0-s1",
      },
    ],
  );
};

export function LoggingForClient() {
  const exercises = loggingExercises(2).map((e, i) =>
    i === 0 ? { ...e, exerciseName: "Running", category: "cardio" } : e,
  ) as ReturnType<typeof loggingExercises>;
  return (
    <ActiveSessionPresenter
      sessionName="Lower Body B"
      startedAt="2026-12-16T08:20:00.000Z"
      exercises={exercises}
      previousSetsByExercise={{}}
      templateByExercise={{ "ex-0": { restSeconds: 90, category: "cardio" } }}
      restTimer={{
        isActive: false,
        remainingSeconds: 0,
        totalSeconds: 0,
        progress: 0,
        onSkip: noop,
        onDismiss: noop,
      }}
      retroactive
      retrospectiveCompletedAt="2026-12-15T09:00:00.000Z"
      retrospectiveDurationSeconds={2700}
      onRetrospectiveDateChange={noop}
      onRetrospectiveDurationChange={noop}
      activityEnvironment="outdoor"
      onActivityEnvironmentChange={noop}
      onLocationNameChange={noop}
      onReorderExercise={noop}
      onLogSet={noop}
      onUpdateSet={noop}
      onRemoveSet={noop}
      onOpenNotes={noop}
      onOpenSupersetNotes={noop}
      onSubstitute={noop}
      onRemoveExercise={noop}
      onTapExercise={noop}
      onLogSupersetSet={noop}
      onRemoveSupersetSet={noop}
      onAddExercise={noop}
      onAddExerciseToSuperset={noop}
      onStartRest={noop}
      onMinimize={noop}
      onDiscard={noop}
      onFinish={noop}
    />
  );
}

export const workoutScenes: Record<string, Scene> = {
  "open-workout": { render: () => <OpenWorkout /> },
  "open-workout-coach": { render: () => <OpenWorkout coach /> },
  "workout-editor": { render: () => <Editor /> },
  "workout-editor-error": { render: () => <Editor broken /> },
  "workout-editor-coach": { coach: true, render: () => <Editor coach /> },
  "workout-reorder": { render: () => <ReorderRows /> },
  "workout-details": {
    render: () => (
      <WorkoutDetailsPresenter
        model={details()}
        recordsCount={1}
        rating={8}
        onBack={noop}
        onShare={noop}
      />
    ),
  },
  "logging-for-client": { coach: true, render: () => <LoggingForClient /> },
  "lobby-strip": {
    render: () => (
      <ScrollView style={{ paddingTop: 80 }}>
        <TogetherStartRow detail="Nearby or Online" onStart={noop} />
      </ScrollView>
    ),
  },
};
