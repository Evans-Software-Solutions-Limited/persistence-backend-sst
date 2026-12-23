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

/**
 * <ProgrammeInOrderPresenter> — a programme with no dates in Train › Plan
 * (PER-140; PER-247, canvas T1): the programme's name and week, then Next and
 * the workouts after it, each with its own Start. Nothing here names a day.
 *
 * Pure presentational: the container works out the order (cached rows plus
 * workouts this phone finished since they were read).
 */

const PLACES = ["Next", "2nd", "3rd", "4th"] as const;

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
    ? `${exerciseCount} ${exerciseCount === 1 ? "exercise" : "exercises"}`
    : null;
  return [place, count, minutesLabel(row.estimatedDurationMinutes)]
    .filter(Boolean)
    .join(" · ");
}

/** "week 6 of 12", or "week 3" without an end. */
export function weekLabel(programme: ActiveProgramme): string {
  const w = programmeWeek(programme);
  return w.of === null ? `week ${w.week}` : `week ${w.week} of ${w.of}`;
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
  const title =
    programme?.name ??
    (coachName ? `From ${coachName.split(/\s+/)[0]}` : "Your workouts");
  return (
    <View gap={6} testID="train-programme-order">
      <SectionHeading
        title={title}
        meta={programme ? weekLabel(programme) : null}
        link={
          onOpenProgramme && programme
            ? {
                label: "All workouts",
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
            const name = row.name ?? "Workout";
            return (
              <FlatRow
                key={
                  row.assignmentId ?? `${row.workoutId}-${row.sequenceIndex}`
                }
                first={i === 0}
                title={name}
                detail={placeLine(
                  PLACES[i]!,
                  row,
                  i === 0 ? nextExerciseCount : null,
                )}
                leading={<RowIcon icon={IconDumbbell} tone="trainer" />}
                trailing={
                  <PlayButton
                    tone="trainer"
                    label={`Start ${name}`}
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
            ? "You've done every workout in this programme."
            : "Your next workout shows here when you're back online."}
        </Text>
      )}
    </View>
  );
}
