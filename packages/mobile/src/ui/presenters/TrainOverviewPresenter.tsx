import { t as translate } from "@persistence/i18n";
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
import { firstName } from "@/domain/models/myCoaching";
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
import { useT } from "@/ui/hooks/useT";
import { displayLocale, plainNumber } from "@/shared/utils";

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
  const t = useT();
  const sequence = isSequenceProgramme(activeProgramme);
  const showOrder = sequence || inOrder.length > 0;
  const coach = coaching
    ? firstName(coaching.coachName).trim() || t("train:trainHub.yourCoachMid")
    : null;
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
          <SectionHeading title={t("train:workout.overview.activeProgramme")} />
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
          title={t("train:workout.overview.noUpcomingTitle")}
          body={t("train:workout.overview.noUpcomingBody")}
          testID="train-workouts-empty"
        />
      ) : null}

      {habits.length > 0 ? (
        <PlanHabits
          title={
            coachsHabits
              ? t("train:workout.overview.habitsFrom", { name: coach })
              : t("train:workout.overview.yourTargets")
          }
          note={coachsHabits ? null : t("train:workout.overview.targetsNote")}
          habits={habits}
          hits={habitHits}
          onManage={coaching ? onManageHabits : undefined}
        />
      ) : coaching ? (
        <CoachingEmpty
          title={t("train:workout.overview.noHabitsTitle")}
          body={t("train:workout.overview.noHabitsBody")}
          testID="train-habits-empty"
        />
      ) : null}

      {target ? (
        <View gap={6} testID="train-nutrition-target">
          <SectionHeading title={t("train:workout.overview.nutritionTarget")} />
          <FlatRow
            first
            title={t("train:workout.overview.kcalADay", {
              kcal: target.dailyKcal.toLocaleString(displayLocale("en-GB")),
            })}
            detail={t("train:workout.overview.macros", {
              protein: plainNumber(target.proteinG),
              carbs: plainNumber(target.carbsG),
              fat: plainNumber(target.fatG),
            })}
            leading={<RowIcon icon={IconApple} tone="gold" />}
            onPress={onOpenNutrition}
            testID="train-nutrition-open"
          />
        </View>
      ) : coaching ? (
        <CoachingEmpty
          title={t("train:workout.overview.noNutritionTitle")}
          body={t("train:workout.overview.noNutritionBody")}
          testID="train-nutrition-empty"
        />
      ) : null}

      {coaching?.activeGoal ? (
        <PlanGoal goal={coaching.activeGoal} />
      ) : coaching ? (
        <CoachingEmpty
          title={t("train:workout.overview.noGoalTitle")}
          body={t("train:workout.overview.noGoalBody")}
          testID="train-goal-empty"
        />
      ) : null}

      {mealPlan}

      {coach && coaching?.visibleBriefs.length ? (
        <PlanNotes
          coachMention={coach}
          coachName={coaching.coachName}
          notes={coaching.visibleBriefs}
        />
      ) : coaching ? (
        <CoachingEmpty
          title={t("train:workout.overview.noBriefsTitle")}
          body={t("train:workout.overview.noBriefsBody")}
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
      ? translate("train:workout.overview.weekOngoing", { week: p.week })
      : translate("train:workout.overview.week", {
          week: p.week,
          total: p.totalWeeks,
        }),
    left > 0
      ? translate("train:workout.overview.weeksLeft", { count: left })
      : null,
    p.assignedByName
      ? translate("train:workout.overview.assignedByCoach", {
          name: p.assignedByName,
        })
      : null,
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
