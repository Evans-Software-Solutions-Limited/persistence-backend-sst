import type { ComponentProps } from "react";
import { ScrollView } from "react-native";
import { muscleCredit } from "@persistence/training-metrics";

import type { Exercise } from "@/domain/models/exercise";
import type { PersonalRecord } from "@/domain/models/record";
import type { ApiError } from "@/shared/errors";
import {
  buildWorkoutSummary,
  muscleShare,
  type SummaryRecord,
} from "@/domain/services/workoutSummary";
import { bodyMapShading, monthCells } from "@/domain/services/youPage";
import { ExerciseCard } from "@/ui/components/exercises/ExerciseCard/ExerciseCard";
import { IconFlame } from "@/ui/components/icons";
import { AchievementsPresenter } from "@/ui/presenters/AchievementsPresenter";
import { CreateExercisePresenter } from "@/ui/presenters/CreateExercisePresenter";
import { ExerciseDetailPresenter } from "@/ui/presenters/ExerciseDetailPresenter";
import { ExerciseEditorPresenter } from "@/ui/presenters/ExerciseEditorPresenter";
import { ExerciseHistoryPresenter } from "@/ui/presenters/ExerciseHistoryPresenter";
import { ExerciseListPresenter } from "@/ui/presenters/ExerciseListPresenter";
import { exerciseRecordCards } from "@/ui/presenters/exerciseRecordCards";
import { FilterAxisDetailPresenter } from "@/ui/presenters/FilterAxisDetailPresenter";
import {
  exerciseHistoryView,
  exerciseWorkoutView,
} from "@/ui/presenters/history/exerciseHistoryView";
import { HistoryPresenter } from "@/ui/presenters/HistoryPresenter";
import { RecapPresenter, type RecapPage } from "@/ui/presenters/RecapPresenter";
import { SessionSummaryPresenter } from "@/ui/presenters/SessionSummaryPresenter";
import type { Scene } from ".";
import { libraryExercises, loggingExercises } from "./train";

const noop = () => undefined;
const failed = { code: "server", message: "Try again." } as unknown as ApiError;

// ── Finish ──────────────────────────────────────────────────────────────────
const NAMES = [
  "Barbell Back Squat",
  "Romanian Deadlift",
  "Walking Lunge",
  "Leg Extension",
  "Lying Hamstring Curl",
  "Standing Calf Raise",
  "Hip Thrust",
];
const model = buildWorkoutSummary(
  {
    id: "s",
    userId: "me",
    workoutId: null,
    name: "Lower Body B",
    status: "completed",
    startedAt: "2026-10-23T12:00:00.000Z",
    completedAt: "2026-10-23T12:52:00.000Z",
    notes: null,
    exercises: loggingExercises(7).map((e, i) => ({
      ...e,
      exerciseName: NAMES[i]!,
      supersetGroup: null,
      sets: e.sets.slice(0, 2).map((s) => ({ ...s, weightKg: 100 - i * 9 })),
    })),
  },
  3120,
);
const record = (exerciseName: string, newValue: number): SummaryRecord => ({
  exerciseId: exerciseName,
  exerciseName,
  recordType: "max_weight",
  newValue,
  previousValue: newValue - 2.5,
});
const ONE = [record("Barbell Back Squat", 65)];
const MANY = [
  ...ONE,
  record("Hip Thrust", 90),
  record("Leg Extension", 55),
  record("Walking Lunge", 20),
];
const together = {
  self: "Mia",
  names: ["Brad", "Tom", "Ines"],
  connection: "Nearby" as const,
};

const summary = (
  initialPage: number,
  over: Partial<ComponentProps<typeof SessionSummaryPresenter>> = {},
): Scene => ({
  render: () => (
    <SessionSummaryPresenter
      model={model}
      muscles={muscleShare([
        { primary: ["quadriceps"], secondary: ["glutes"], completedSets: 6 },
        { primary: ["hamstrings"], secondary: ["glutes"], completedSets: 4 },
      ])}
      records={ONE}
      workoutsThisMonth={9}
      rating={8}
      initialPage={initialPage}
      onDetails={noop}
      onContinue={noop}
      onClose={noop}
      onShare={noop}
      {...over}
    />
  ),
});

// ── Recap ───────────────────────────────────────────────────────────────────
const shading = bodyMapShading(
  muscleCredit([
    { primary: ["back"], secondary: ["biceps"], completedSets: 8 },
    { primary: ["chest"], secondary: [], completedSets: 3 },
  ]),
  "Muscle balance",
  true,
);
const PAGES: Record<string, RecapPage> = {
  totals: {
    kind: "big",
    id: "totals",
    eyebrow: "This week",
    big: "4",
    unit: "workouts",
    sub: "1 more than last week",
    trio: [
      { value: "24.1 t", label: "Volume" },
      { value: "4h 05m", label: "Time" },
      { value: "6 wk", label: "Streak" },
    ],
  },
  muscles: {
    kind: "muscles",
    id: "muscles",
    eyebrow: "This week · muscle balance",
    shading,
    rows: [
      { label: "Back", share: 22 },
      { label: "Arms", share: 10 },
      { label: "Core", share: 6 },
      { label: "Calves", share: 3 },
    ],
  },
  lifts: {
    kind: "list",
    id: "lifts",
    eyebrow: "This week · top lifts",
    lifts: [
      {
        key: "s",
        rank: "1",
        name: "Back squat",
        detail: "120 kg × 7 · Mon",
        value: "148.0 kg",
        gold: true,
      },
      {
        key: "b",
        rank: "2",
        name: "Bench press",
        detail: "80 kg × 5 · Tue",
        value: "93.3 kg",
        gold: false,
      },
    ],
  },
  records: {
    kind: "big",
    id: "records",
    eyebrow: "This week · records",
    big: "2",
    unit: "PRs",
    sub: "",
    trio: [{ value: "142.5", label: "Squat" }],
    gold: true,
  },
};
const recap = (page: keyof typeof PAGES): Scene => ({
  render: () => (
    <RecapPresenter
      period="week"
      pages={[
        PAGES[page]!,
        ...Object.values(PAGES).filter((x) => x !== PAGES[page]),
      ]}
      gender="male"
      onPeriod={noop}
      onClose={noop}
      onShare={noop}
    />
  ),
});

// ── History ─────────────────────────────────────────────────────────────────
const calendar = (trained: boolean): Scene => ({
  render: () => (
    <HistoryPresenter
      monthTitle="October 2026"
      cells={monthCells(
        2026,
        9,
        new Set(["2026-10-26", "2026-10-22", "2026-10-20"]),
        new Date(2026, 9, 27, 12),
      )}
      selectedKey={trained ? "2026-10-26" : "2026-10-25"}
      canGoNext={!trained}
      day={{
        key: trained ? "2026-10-26" : "2026-10-25",
        title: trained ? "Mon 26 October" : "Sun 25 October",
        status: trained ? "Training day" : "Rest day",
        trained,
        shading: trained
          ? shading
          : bodyMapShading(muscleCredit([]), "No muscles worked", true),
        gender: "male",
        musclesText: trained ? "Back, chest, arms" : "Nothing trained",
        summary: trained ? "1 workout · 58 min · 7.2 t" : "Rest day",
        workoutsTitle: "1 workout",
        workouts: trained
          ? [
              {
                id: "w1",
                time: "07:10",
                name: "Upper A",
                detail: "58 min · 7.2 t · 22 sets",
                accessibilityLabel: "Upper A",
              },
            ]
          : [],
        values: [
          { label: "Calories", value: "2,341 / 2,501", good: false },
          { label: "Water", value: "8 cups ✓", good: true },
        ],
      }}
      onBack={noop}
      onPrevMonth={noop}
      onNextMonth={noop}
      onSelectDay={noop}
      onOpenWorkout={noop}
    />
  ),
});

const pr = (recordType: string, value: number): PersonalRecord =>
  ({
    id: recordType,
    userId: "me",
    exerciseId: "e",
    exerciseName: "Bench Press",
    recordType,
    value,
    achievedAt: "2026-08-02T12:00:00.000Z",
    sessionId: null,
    setId: null,
  }) as PersonalRecord;

const achievements = (
  over: Partial<ComponentProps<typeof AchievementsPresenter>>,
): Scene => ({
  render: () => (
    <AchievementsPresenter
      milestones={[]}
      earnedCount={0}
      achievements={[
        {
          id: "ua1",
          achievementId: "a1",
          name: "Workout Streak",
          description: "Trained 4 weeks in a row.",
          category: "streak",
          requirements: null,
          unlockedAt: "2026-06-01T00:00:00.000Z",
        },
      ]}
      prHistory={[pr("1rm", 85), { ...pr("max_weight", 102.5), id: "2" }]}
      isLoading={false}
      isRefreshing={false}
      error={null}
      onRefresh={noop}
      {...over}
    />
  ),
});

// ── Exercise ────────────────────────────────────────────────────────────────
const bench: Exercise = {
  ...libraryExercises(1)[0]!,
  name: "Bench press",
  description: "A pressing movement that works the chest.",
  instructions: "Lie on the bench with your eyes under the bar.",
  videoUrl: "https://example.com/v.mp4",
  ...{
    primaryMuscleGroupLabels: ["Chest"],
    secondaryMuscleGroupLabels: ["Triceps"],
    equipmentLabels: ["Barbell"],
  },
};
const cards = exerciseRecordCards(
  [pr("max_weight", 102.5), pr("max_volume", 800)],
  {
    estimateKg: 117.2,
    source: { weightKg: 92.5, reps: 8, completedAt: "2026-12-22T12:00:00Z" },
  },
  "kg",
);
const detail = (
  over: Partial<ComponentProps<typeof ExerciseDetailPresenter>>,
): Scene => ({
  render: () => (
    <ExerciseDetailPresenter
      exercise={bench}
      isLoading={false}
      error={null}
      isOwner
      onClose={noop}
      onEdit={noop}
      onOpenVideo={noop}
      onRetry={noop}
      records={cards}
      recordsStatus="ready"
      isFocused={false}
      onViewHistory={noop}
      {...over}
    />
  ),
});
const edit = (
  over: Partial<ComponentProps<typeof ExerciseEditorPresenter>>,
): Scene => ({
  render: () => (
    <ExerciseEditorPresenter
      exercise={bench}
      isLoading={false}
      error={null}
      isOwner
      onClose={noop}
      onSave={async () => undefined}
      onRetry={noop}
      {...over}
    />
  ),
});

const METRICS = ["weight", "reps", "estimate", "volume"] as const;
const points = Array.from({ length: 12 }, (_, i) => {
  const day = `2026-${i < 6 ? "11" : "12"}-${String((i % 6) * 4 + 2).padStart(2, "0")}`;
  return {
    sessionId: day,
    startedAt: `${day}T12:00:00.000Z`,
    day,
    weightKg: 85 + i,
    reps: 8,
    estimatedOneRepMaxKg: 105 + i,
    volumeKg: 700 + i * 9,
    bestDistanceMeters: null,
    distanceMeters: null,
    durationSeconds: null,
  };
});
const exerciseHistory = (
  over: Partial<ComponentProps<typeof ExerciseHistoryPresenter>>,
): Scene => ({
  render: () => (
    <ExerciseHistoryPresenter
      exerciseName="Bench press"
      status="ready"
      saved={null}
      metrics={METRICS}
      metric="weight"
      onMetricChange={noop}
      range="3m"
      onRangeChange={noop}
      weightUnit="kg"
      view={exerciseHistoryView(points, {
        metric: "weight",
        weightUnit: "kg",
        range: "3m",
        now: new Date(2026, 11, 25, 9),
      })}
      facts={[
        { key: "h", label: "Heaviest weight", value: "102.5 kg" },
        { key: "w", label: "Workouts", value: "38" },
      ]}
      workouts={["Upper B", "Upper A"].map((name, w) =>
        exerciseWorkoutView(
          {
            id: name,
            name,
            startedAt: "2026-12-22T12:00:00.000Z",
            day: "2026-12-22",
            sets: [0, 1, 2].map((i) => ({
              id: `${w}${i}`,
              weightKg: 92.5 + i,
              reps: 8,
              estimatedOneRepMaxKg: 117.2,
              volumeKg: 740,
              durationSeconds: null,
              distanceMeters: null,
            })),
          },
          METRICS,
          "kg",
        ),
      )}
      openingId={null}
      hasMore={false}
      isLoadingMore={false}
      moreFailed={false}
      isRefreshing={false}
      onBack={noop}
      onRefresh={noop}
      onLoadMore={noop}
      onOpenWorkout={noop}
      {...over}
    />
  ),
});

const list = (
  over: Partial<ComponentProps<typeof ExerciseListPresenter>>,
): Scene => ({
  render: () => (
    <ExerciseListPresenter
      currentUserId="me"
      exercises={[]}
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
      {...over}
    />
  ),
});

export const finishScenes: Record<string, Scene> = {
  "finish-totals": summary(0),
  "finish-muscles": summary(1),
  "finish-exercises": summary(2),
  "finish-volume": summary(3),
  "finish-record": summary(4),
  "finish-records": summary(4, { records: MANY }),
  "finish-together": summary(5, { together }),
  "finish-easy": summary(0, { rating: 2, onContinue: undefined }),
  "recap-totals": recap("totals"),
  "recap-muscles": recap("muscles"),
  "recap-lifts": recap("lifts"),
  "recap-records": recap("records"),
  "calendar-trained": calendar(true),
  "calendar-rest": calendar(false),
  achievements: achievements({
    milestones: [
      {
        label: "1w",
        earned: true,
        tone: "ember",
        icon: <IconFlame size={20} />,
      },
      {
        label: "2w",
        earned: false,
        tone: "primary",
        icon: <IconFlame size={20} />,
      },
    ],
    earnedCount: 1,
  }),
  "achievements-empty": achievements({ achievements: [], prHistory: [] }),
  "achievements-error": achievements({
    achievements: [],
    prHistory: [],
    error: failed,
  }),
  "exercise-page": detail({}),
  "exercise-page-estimate": detail({ records: cards.slice(-1) }),
  "exercise-page-bare": detail({
    exercise: { ...bench, videoUrl: null },
    records: [],
    recordsStatus: "error",
  }),
  "exercise-page-loading": detail({ exercise: null, isLoading: true }),
  "exercise-page-error": detail({ exercise: null, error: failed }),
  "exercise-page-missing": detail({ exercise: null }),
  "exercise-create": {
    render: () => (
      <CreateExercisePresenter onClose={noop} onSave={async () => undefined} />
    ),
  },
  "exercise-edit": edit({}),
  "exercise-edit-locked": edit({ isOwner: false }),
  "exercise-edit-error": edit({ exercise: null, error: failed }),
  "exercise-edit-missing": edit({ exercise: null }),
  "exercise-history": exerciseHistory({}),
  "exercise-history-saved": exerciseHistory({
    saved: "offline",
    hasMore: true,
    moreFailed: true,
  }),
  "exercise-history-empty": exerciseHistory({ status: "empty" }),
  "exercise-history-error": exerciseHistory({ status: "error" }),
  "exercise-history-loading": exerciseHistory({ status: "loading" }),
  "exercise-levels": {
    render: () => (
      <ScrollView style={{ paddingTop: 80, paddingHorizontal: 16 }}>
        {(["beginner", "intermediate", "advanced", "expert"] as const).map(
          (difficulty, i) => (
            <ExerciseCard
              key={difficulty}
              exercise={{
                ...bench,
                difficulty,
                videoUrl: i === 1 ? bench.videoUrl : null,
              }}
              mine={i === 0}
              first={i === 0}
              onPress={noop}
            />
          ),
        )}
      </ScrollView>
    ),
  },
  "exercise-list-stale": list({
    exercises: libraryExercises(3),
    isStale: true,
    lastSyncedAt: "2026-12-01T00:00:00Z",
    now: () => Date.parse("2026-12-04T00:00:00Z"),
  }),
  "exercise-list-empty": list({ hasAnyFilter: true }),
  "exercise-list-error": list({ loadError: "Could not load exercises." }),
  "exercise-list-loading": list({ showSkeleton: true }),
  "exercise-filter": {
    render: () => (
      <FilterAxisDetailPresenter
        items={["Barbell", "Dumbbells", "Kettlebell"].map((label, i) => ({
          key: label,
          label,
          sublabel: i ? undefined : "Free weights",
        }))}
        selectedKeys={["Barbell"]}
        onToggle={noop}
        searchable
        searchValue=""
        onSearchChange={noop}
      />
    ),
  },
};
