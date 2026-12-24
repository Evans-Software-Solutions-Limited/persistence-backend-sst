import { t as translate } from "@persistence/i18n";
import { Text, View } from "@tamagui/core";
import {
  FlatRow,
  PlayButton,
  RowIcon,
  SectionHeading,
} from "@/ui/components/composite";
import { IconDumbbell } from "@/ui/components/icons";
import type {
  ActiveProgramme,
  TodaysTrainingItem,
} from "@/domain/models/progress";
import {
  minutesLabel,
  programmeWeek,
} from "@/domain/services/programmeOrder.service";
import { useT } from "@/ui/hooks/useT";

/**
 * <ProgrammeInOrderPresenter> — a programme with no dates in Train › Plan
 * (PER-140; PER-247, canvas T1): the programme's name and week, then Next and
 * the workouts after it, each with its own Start. Nothing here names a day.
 *
 * Pure presentational: the container works out the order (cached rows plus
 * workouts this phone finished since they were read).
 */

const PLACES = [
  "train:workout.programme.next",
  "train:workout.programme.second",
  "train:workout.programme.third",
  "train:workout.programme.fourth",
] as const;

export type ProgrammeInOrderProps = {
  programme: ActiveProgramme | null;
  /** The coach who set it; names the section when the programme isn't known. */
  coachName: string | null;
  /** Open workouts in programme order; the first is Next. */
  inOrder: TodaysTrainingItem[];
  /** Every workout is done, on the server or on this phone. */
  allDone?: boolean;
  onStart: (workoutId: string) => void;
  onOpenWorkout: (workoutId: string) => void;
  onOpenProgramme?: () => void;
  /** How many exercises Next has, once read; null leaves the count out. */
  nextExerciseCount?: number | null;
};

/** "Next · 7 exercises · about 55 min", "2nd · about 60 min". */
export function placeLine(
  place: string,
  row: Pick<TodaysTrainingItem, "estimatedDurationMinutes">,
  exerciseCount: number | null,
): string {
  const count = exerciseCount
    ? translate("train:count.exercises", { count: exerciseCount })
    : null;
  return [place, count, minutesLabel(row.estimatedDurationMinutes)]
    .filter(Boolean)
    .join(" · ");
}

/** "week 6 of 12", or "week 3" without an end. */
export function weekLabel(programme: ActiveProgramme): string {
  const w = programmeWeek(programme);
  return w.of === null
    ? translate("train:workout.programme.week", { week: w.week })
    : translate("train:workout.programme.weekOf", {
        week: w.week,
        total: w.of,
      });
}

export function ProgrammeInOrderPresenter({
  programme,
  coachName,
  inOrder,
  allDone = false,
  onStart,
  onOpenWorkout,
  onOpenProgramme,
  nextExerciseCount = null,
}: ProgrammeInOrderProps) {
  const t = useT();
  const title =
    programme?.name ??
    (coachName
      ? t("train:workout.programme.from", { name: coachName.split(/\s+/)[0] })
      : t("train:workout.programme.yourWorkouts"));
  return (
    <View gap={6} testID="train-programme-order">
      <SectionHeading
        title={title}
        meta={programme ? weekLabel(programme) : null}
        link={
          onOpenProgramme && programme
            ? {
                label: t("train:workout.programme.allWorkouts"),
                tone: "trainer",
                onPress: onOpenProgramme,
                testID: "train-programme-open",
              }
            : null
        }
      />
      {inOrder.length > 0 ? (
        <View>
          {inOrder.slice(0, PLACES.length).map((row, i) => {
            const name = row.name ?? t("train:workout.fallbackName");
            return (
              <FlatRow
                key={
                  row.assignmentId ?? `${row.workoutId}-${row.sequenceIndex}`
                }
                first={i === 0}
                title={name}
                detail={placeLine(
                  t(PLACES[i]!),
                  row,
                  i === 0 ? nextExerciseCount : null,
                )}
                leading={<RowIcon icon={IconDumbbell} tone="trainer" />}
                trailing={
                  <PlayButton
                    tone="trainer"
                    label={t("train:workout.start", { name })}
                    onPress={() => onStart(row.workoutId)}
                  />
                }
                onPress={() => onOpenWorkout(row.workoutId)}
                testID={`train-programme-row-${i}`}
              />
            );
          })}
        </View>
      ) : (
        <Text
          fontFamily="$body"
          fontSize={13}
          lineHeight={18}
          color="$text2"
          paddingVertical={8}
          testID="train-programme-empty"
        >
          {allDone
            ? t("train:workout.programme.allDone")
            : t("train:workout.programme.offline")}
        </Text>
      )}
    </View>
  );
}
