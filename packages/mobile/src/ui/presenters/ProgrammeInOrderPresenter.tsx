import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { Btn, Card } from "@/ui/components/foundation";
import { IconChevronR } from "@/ui/components/icons";
import type {
  ActiveProgramme,
  TodaysTrainingItem,
} from "@/domain/models/progress";
import {
  minutesLabel,
  programmeWeek,
} from "@/domain/services/programmeOrder.service";

/**
 * <ProgrammeInOrderPresenter> — the athlete's coach programme on Train (C2f,
 * PER-140): it sits in place, in violet, with no dates. The card leads with
 * Next ("Upper B", then C2f's day line with Next in place of the day:
 * "Next · 7 exercises · about 55 min", then "Start Upper B"), then the next few
 * workouts in programme order. Past dates are fine elsewhere; nothing here
 * names a day.
 *
 * Pure presentational: the container works out the order (cached rows plus
 * workouts this phone finished since they were read).
 */

/** How many workouts after Next the card lists. */
export const THEN_COUNT = 3;

export type ProgrammeInOrderProps = {
  programme: ActiveProgramme | null;
  /** The coach who set it, for "From Ellie"; null for "set by you". */
  coachName: string | null;
  /** Open workouts in programme order; the first is Next. */
  inOrder: TodaysTrainingItem[];
  onStart: (workoutId: string) => void;
  onOpenWorkout: (workoutId: string) => void;
  onOpenProgramme?: () => void;
  /** How many exercises Next has, once read; null leaves the count out. */
  nextExerciseCount?: number | null;
};

/**
 * C2f's day line, with Next in place of the day (PER-184; no dates on
 * assigned work): "Next · 7 exercises · about 55 min".
 */
export function nextLine(
  next: Pick<TodaysTrainingItem, "estimatedDurationMinutes">,
  exerciseCount: number | null,
): string {
  const parts = ["Next"];
  if (exerciseCount) {
    parts.push(
      `${exerciseCount} ${exerciseCount === 1 ? "exercise" : "exercises"}`,
    );
  }
  const minutes = minutesLabel(next.estimatedDurationMinutes);
  if (minutes) parts.push(minutes);
  return parts.join(" · ");
}

/** "From Ellie · Lean bulk · week 6 of 12". */
export function programmeHeading(
  programme: ActiveProgramme | null,
  coachName: string | null,
): string {
  const parts: string[] = [];
  if (coachName) parts.push(`From ${coachName.split(/\s+/)[0]}`);
  if (programme) {
    const w = programmeWeek(programme);
    parts.push(programme.name);
    parts.push(w.of === null ? `week ${w.week}` : `week ${w.week} of ${w.of}`);
  }
  return parts.join(" · ");
}

export function ProgrammeInOrderPresenter({
  programme,
  coachName,
  inOrder,
  onStart,
  onOpenWorkout,
  onOpenProgramme,
  nextExerciseCount = null,
}: ProgrammeInOrderProps) {
  const next = inOrder[0] ?? null;
  const then = inOrder.slice(1, 1 + THEN_COUNT);
  const more = Math.max(0, inOrder.length - 1 - THEN_COUNT);
  const nextName = next?.name ?? "Workout";
  const allDone = programme != null && programme.nextAssignmentId === null;
  return (
    <Card pad={16} radius={16} accent="trainer" testID="train-programme-order">
      <Text
        fontFamily="$body"
        fontWeight="600"
        fontSize={12}
        color="$accentTrainer"
        testID="train-programme-heading"
      >
        {programmeHeading(programme, coachName)}
      </Text>
      {next ? (
        <View marginTop={8} gap={4} testID="train-programme-next">
          <Text
            fontFamily="$display"
            fontWeight="700"
            fontSize={20}
            color="$text"
          >
            {nextName}
          </Text>
          <Text
            fontFamily="$body"
            fontSize={12.5}
            color="$text3"
            testID="train-programme-next-line"
          >
            {nextLine(next, nextExerciseCount)}
          </Text>
          <View marginTop={8}>
            <Btn
              variant="filled"
              tone="trainer"
              onPress={() => onStart(next.workoutId)}
              testID="train-programme-start"
            >
              {`Start ${nextName}`}
            </Btn>
          </View>
        </View>
      ) : (
        <Text
          fontFamily="$body"
          fontSize={13}
          color="$text2"
          marginTop={8}
          testID="train-programme-empty"
        >
          {allDone
            ? "You've done every workout in this programme."
            : "Your next workout shows here when you're back online."}
        </Text>
      )}
      {then.length > 0 ? (
        <View marginTop={14} testID="train-programme-then">
          <Text fontFamily="$body" fontSize={11.5} color="$text3">
            Then, in order
          </Text>
          {then.map((row) => (
            <Pressable
              key={row.assignmentId ?? `${row.workoutId}-${row.sequenceIndex}`}
              onPress={() => onOpenWorkout(row.workoutId)}
              accessibilityRole="button"
              accessibilityLabel={`Open ${row.name ?? "workout"}`}
              testID={`train-programme-then-${row.sequenceIndex}`}
              style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
            >
              <View
                flexDirection="row"
                alignItems="center"
                gap={10}
                paddingVertical={10}
                borderTopWidth={1}
                borderColor="$border"
              >
                <Text
                  flex={1}
                  fontFamily="$display"
                  fontWeight="600"
                  fontSize={14}
                  color="$text"
                  numberOfLines={1}
                >
                  {row.name ?? "Workout"}
                </Text>
                {minutesLabel(row.estimatedDurationMinutes) ? (
                  <Text fontFamily="$body" fontSize={11} color="$text3">
                    {minutesLabel(row.estimatedDurationMinutes)}
                  </Text>
                ) : null}
                <IconChevronR size={14} color="#8A8A98" />
              </View>
            </Pressable>
          ))}
          {more > 0 ? (
            <Text
              fontFamily="$body"
              fontSize={11.5}
              color="$text3"
              testID="train-programme-more"
            >
              {`+${more} more after these`}
            </Text>
          ) : null}
        </View>
      ) : null}
      {onOpenProgramme && programme ? (
        <Pressable
          onPress={onOpenProgramme}
          accessibilityRole="link"
          hitSlop={12}
          testID="train-programme-open"
        >
          <Text
            marginTop={12}
            fontFamily="$body"
            fontWeight="600"
            fontSize={13}
            color="$accentTrainer"
          >
            See the whole programme
          </Text>
        </Pressable>
      ) : null}
    </Card>
  );
}
