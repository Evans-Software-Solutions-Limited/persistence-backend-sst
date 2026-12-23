import type { ReactNode } from "react";
import { RefreshControl, ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";
import {
  FlatRow,
  RowIcon,
  SectionHeading,
  TodaysTrainingSection,
} from "@/ui/components/composite";
import { IconApple, IconDumbbell } from "@/ui/components/icons";
import { coachMention, firstName } from "@/domain/models/myCoaching";
import type {
  ActiveProgramme,
  TodaysTrainingItem,
} from "@/domain/models/progress";
import type { HabitConfig } from "@/domain/models/habit-config";
import { isSequenceProgramme } from "@/domain/services/programmeOrder.service";
import { ProgrammeInOrderPresenter } from "@/ui/presenters/ProgrammeInOrderPresenter";
import { PlanGoal } from "@/ui/presenters/plan/PlanGoal";
import { PlanHabits, type HabitHits } from "@/ui/presenters/plan/PlanHabits";
import { PlanNotes } from "@/ui/presenters/plan/PlanNotes";

/**
 * <TrainOverviewPresenter> — the training part of Train › Plan (M16; flat
 * since PER-247, canvas T1 to T3): the programme, today's training, habits,
 * nutrition target, goal, meal plan and notes.
 *
 * PER-140: a programme with no dates (`sequence`) shows in programme order
 * with Next (<ProgrammeInOrderPresenter>), and its workouts leave "Today's
 * training", which keeps dated (older) and single workouts. Those, and the
 * sections a coach hasn't filled in yet, aren't on the canvas and keep their
 * copy.
 *
 * Pure presentational; the container wires the cache-first Home payload + habit
 * configs.
 */

export type TrainOverviewPresenterProps = {
  activeProgramme?: ActiveProgramme | null;
  /** Dated and single workouts ("Today's training"). */
  todaysTraining: TodaysTrainingItem[];
  /**
   * PER-140: the programme's open workouts in programme order, Next first
   * (already net of workouts this phone finished offline).
   */
  inOrder?: TodaysTrainingItem[];
  /** Start Next (PER-140). Falls back to opening the workout. */
  onStartWorkout?: (workoutId: string) => void;
  /** Enabled habits the athlete should aim for — informative targets display. */
  habits?: HabitConfig[];
  isRefreshing: boolean;
  onRefresh: () => void;
  onOpenWorkout: (workoutId: string) => void;
  onOpenProgramme?: () => void;
  /** Injected today (YYYY-MM-DD) for deterministic due-label tests. */
  todayISO?: string;
  coaching?: {
    coachName: string;
    coachRole: string | null;
    nutritionTarget: import("@/domain/models/nutrition").NutritionTarget | null;
    activeGoal: import("@/domain/models/clientRelationship").AthleteCoachingAssignment["activeGoal"];
    visibleBriefs: import("@/domain/models/clientRelationship").AthleteCoachingAssignment["visibleBriefs"];
    assignmentLoaded: boolean;
  } | null;
  /** PER-184: Next's exercise count for C2f's day line, once read. */
  nextExerciseCount?: number | null;
  /** PER-242: a section of the coach's page, which scrolls and refreshes. */
  embedded?: boolean;
  /** Every workout of a programme with no dates is done. */
  allDone?: boolean;
  /** Days hit this week, for the habit bars. */
  habitHits?: HabitHits;
  onManageHabits?: () => void;
  onOpenNutrition?: () => void;
  /** The coach's meal plan, between the goal and the notes. */
  mealPlan?: ReactNode;
};

export function TrainOverviewPresenter({
  activeProgramme = null,
  todaysTraining,
  inOrder = [],
  onStartWorkout,
  habits = [],
  isRefreshing,
  onRefresh,
  onOpenWorkout,
  onOpenProgramme,
  todayISO,
  coaching = null,
  nextExerciseCount = null,
  embedded = false,
  allDone = false,
  habitHits = () => null,
  onManageHabits,
  onOpenNutrition,
  mealPlan = null,
}: TrainOverviewPresenterProps) {
  const sequence = isSequenceProgramme(activeProgramme);
  const showOrder = sequence || inOrder.length > 0;
  const coach = coaching ? coachMention(firstName(coaching.coachName)) : null;
  // Only the coach's own habits are "from" them; a set with any of the
  // athlete's own keeps the plain heading.
  const coachsHabits =
    coaching !== null &&
    habits.every(
      (h) =>
        h.assignedByCoach &&
        (!h.assignedByName || h.assignedByName === coaching.coachName),
    );
  const target = coaching?.nutritionTarget ?? null;
  const content = (
    <View
      paddingHorizontal={embedded ? 0 : 16}
      paddingTop={embedded ? 0 : 4}
      gap={14}
      testID="train-overview"
    >
      {/* PER-140: a programme with no dates, in order with Next. */}
      {showOrder ? (
        <ProgrammeInOrderPresenter
          programme={sequence ? activeProgramme : null}
          coachName={coaching?.coachName ?? null}
          inOrder={inOrder}
          allDone={allDone}
          onStart={onStartWorkout ?? onOpenWorkout}
          onOpenWorkout={onOpenWorkout}
          onOpenProgramme={sequence ? onOpenProgramme : undefined}
          nextExerciseCount={nextExerciseCount}
        />
      ) : null}

      {/* Active (dated) programme — hidden when the athlete has no live plan. */}
      {activeProgramme && !sequence ? (
        <View gap={6} testID="train-active-programme">
          <SectionHeading title="Active programme" />
          <FlatRow
            first
            title={activeProgramme.name}
            detail={datedProgrammeLine(activeProgramme)}
            leading={<RowIcon icon={IconDumbbell} tone="trainer" />}
            onPress={onOpenProgramme}
            testID="train-programme-card"
          />
        </View>
      ) : null}

      <TodaysTrainingSection
        items={todaysTraining}
        onOpenWorkout={onOpenWorkout}
        todayISO={todayISO}
        testID="train-todays-training"
      />

      {coaching && todaysTraining.length === 0 && !showOrder ? (
        <CoachingEmpty
          title="No upcoming workouts"
          body="Your coach hasn't scheduled another workout yet."
          testID="train-workouts-empty"
        />
      ) : null}

      {habits.length > 0 ? (
        <PlanHabits
          title={coachsHabits ? `Habits from ${coach}` : "Your targets"}
          note={
            coachsHabits
              ? null
              : "What your coach has set for you to aim for each week."
          }
          habits={habits}
          hits={habitHits}
          onManage={coaching ? onManageHabits : undefined}
        />
      ) : coaching ? (
        <CoachingEmpty
          title="No habits assigned"
          body="Your coach hasn't set any habit targets yet."
          testID="train-habits-empty"
        />
      ) : null}

      {target ? (
        <View gap={6} testID="train-nutrition-target">
          <SectionHeading title="Nutrition target" />
          <FlatRow
            first
            title={`${target.dailyKcal.toLocaleString("en-GB")} kcal a day`}
            detail={`${target.proteinG} g protein · ${target.carbsG} g carbs · ${target.fatG} g fat`}
            leading={<RowIcon icon={IconApple} tone="gold" />}
            onPress={onOpenNutrition}
            testID="train-nutrition-open"
          />
        </View>
      ) : coaching ? (
        <CoachingEmpty
          title="No nutrition target"
          body="Your coach hasn't set a nutrition target yet."
          testID="train-nutrition-empty"
        />
      ) : null}

      {coaching?.activeGoal ? (
        <PlanGoal goal={coaching.activeGoal} />
      ) : coaching ? (
        <CoachingEmpty
          title="No active goal"
          body="Your coach hasn't assigned a goal yet."
          testID="train-goal-empty"
        />
      ) : null}

      {mealPlan}

      {coach && coaching?.visibleBriefs.length ? (
        <PlanNotes coachMention={coach} notes={coaching.visibleBriefs} />
      ) : coaching ? (
        <CoachingEmpty
          title="No coach briefs"
          body="Messages and plan notes your coach shares will appear here."
          testID="train-briefs-empty"
        />
      ) : null}
    </View>
  );
  if (embedded) return content;
  return (
    <ScrollView
      testID="train-overview-scroll"
      contentContainerStyle={{ paddingBottom: 140 }}
      refreshControl={
        <RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} />
      }
    >
      {content}
    </ScrollView>
  );
}

/** "Week 4 / 12 · 8 weeks remaining · Assigned by Coach Jane". */
function datedProgrammeLine(p: ActiveProgramme): string {
  const left = p.totalWeeks === null ? 0 : p.totalWeeks - p.week;
  return [
    p.totalWeeks === null
      ? `Week ${p.week} · Ongoing`
      : `Week ${p.week} / ${p.totalWeeks}`,
    left > 0 ? `${left} ${left === 1 ? "week" : "weeks"} remaining` : null,
    p.assignedByName ? `Assigned by Coach ${p.assignedByName}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

function CoachingEmpty({
  title,
  body,
  testID,
}: {
  title: string;
  body: string;
  testID: string;
}) {
  return (
    <View gap={2} testID={testID}>
      <SectionHeading title={title} />
      <Text fontFamily="$body" fontSize={13} lineHeight={18} color="$text3">
        {body}
      </Text>
    </View>
  );
}
