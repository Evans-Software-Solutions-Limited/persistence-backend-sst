import type { ComponentProps } from "react";
import type { Exercise } from "@/domain/models/exercise";
import type { ExerciseSet, SessionExercise } from "@/domain/models/session";
import { ActiveSessionPresenter } from "@/ui/presenters/ActiveSessionPresenter";
import { ExerciseListPresenter } from "@/ui/presenters/ExerciseListPresenter";
import type { Scene } from ".";

const noop = () => undefined;

const set = (exercise: string, i: number): ExerciseSet =>
  ({
    id: `${exercise}-s${i}`,
    sessionExerciseId: exercise,
    setNumber: i + 1,
    reps: i < 2 ? 8 : null,
    weightKg: i < 2 ? 80 : null,
    durationSeconds: null,
    distanceMeters: null,
    isCompleted: i < 2,
  }) as unknown as ExerciseSet;

const exercise = (i: number, group: number | null): SessionExercise => ({
  id: `se-${i}`,
  sessionId: "s",
  exerciseId: `ex-${i}`,
  exerciseName: ["Bench press", "Row", "Squat", "Curl"][i % 4]!,
  sortOrder: i,
  supersetGroup: group,
  isSubstituted: false,
  originalExerciseId: null,
  notes: i === 0 ? "Elbows in" : null,
  sets: [0, 1, 2, 3].map((n) => set(`se-${i}`, n)),
});

export const loggingExercises = (count: number) =>
  Array.from({ length: count }, (_, i) =>
    exercise(i, i === 1 || i === 2 ? 1 : null),
  );

export function Logging({
  exercises,
  ...rest
}: { exercises: SessionExercise[] } & Partial<
  ComponentProps<typeof ActiveSessionPresenter>
>) {
  return (
    <ActiveSessionPresenter
      sessionName="Push day"
      startedAt="2026-12-16T08:20:00.000Z"
      exercises={exercises}
      previousSetsByExercise={{}}
      templateByExercise={{}}
      restTimer={{
        isActive: false,
        remainingSeconds: 0,
        totalSeconds: 0,
        progress: 0,
        onSkip: noop,
        onDismiss: noop,
      }}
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
      {...rest}
    />
  );
}

export const libraryExercises = (count: number): Exercise[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `ex-${i}`,
    name: `Exercise ${i}`,
    description: null,
    instructions: null,
    category: "strength",
    difficulty: "intermediate",
    primaryMuscleGroups: ["quadriceps"],
    secondaryMuscleGroups: [],
    equipment: ["barbell"],
    videoUrl: null,
    thumbnailUrl: null,
    isCustom: i % 5 === 0,
    createdBy: i % 5 === 0 ? "me" : null,
  }));

export function Library({ exercises }: { exercises: Exercise[] }) {
  return (
    <ExerciseListPresenter
      currentUserId="me"
      exercises={exercises}
      searchInput=""
      selectedQuickFilters={["all"]}
      hasAdvancedFilters={false}
      hasAnyFilter={false}
      lastSyncedAt={null}
      isStale={false}
      isRefreshing={false}
      showSkeleton={false}
      loadError={null}
      onSearchChange={noop}
      onToggleQuickFilter={noop}
      onOpenFilterModal={noop}
      onClearFilters={noop}
      onRefresh={noop}
      onSelectExercise={noop}
      onCreateExercise={noop}
    />
  );
}

export const trainScenes: Record<string, Scene> = {
  logging: { render: () => <Logging exercises={loggingExercises(4)} /> },
  "exercise-library": {
    render: () => <Library exercises={libraryExercises(12)} />,
  },
};
