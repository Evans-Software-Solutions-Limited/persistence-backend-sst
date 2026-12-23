import { View } from "@tamagui/core";
import { IconDumbbell } from "@/ui/components/icons";
import { FlatRow, RowIcon, SectionHeading } from "./Flat";
import type { TodaysTrainingItem } from "@/domain/models/progress";

/**
 * <TodaysTrainingSection> — "Today's training" in Train › Plan (M16; flat
 * since PER-247): each dated or single assigned workout, with who set it. A
 * programme with no dates has its own section.
 *
 * Renders null when empty. Pure presentational.
 */

export type TodaysTrainingSectionProps = {
  items: TodaysTrainingItem[];
  onOpenWorkout: (workoutId: string) => void;
  /** Injected today (YYYY-MM-DD) for deterministic due-label tests. */
  todayISO?: string;
  /** Wrapper testID (e.g. "train-todays-training"). */
  testID?: string;
};

/** Who set it, when the trainer's name isn't known. */
function attributionLabel(
  assignedByType: TodaysTrainingItem["assignedByType"],
): string | null {
  if (assignedByType === "personal_trainer") return "Set by coach";
  if (assignedByType === "physiotherapist") return "From physio";
  return null;
}

/**
 * Leading copy for the NAMED attribution line. A physio keeps a role-neutral
 * "Set by" (so "Set by Jane Doe"); a PT / unknown assigner reads "Set by
 * Coach".
 */
function attributionPrefix(
  assignedByType: TodaysTrainingItem["assignedByType"],
): string {
  return assignedByType === "physiotherapist" ? "Set by" : "Set by Coach";
}

/** Short due label: Today / Overdue / the ISO date. Null due → no label. */
function dueLabel(dueDate: string | null, todayISO: string): string | null {
  if (!dueDate) return null;
  if (dueDate === todayISO) return "Today";
  if (dueDate < todayISO) return "Overdue";
  return dueDate;
}

export function TodaysTrainingSection({
  items,
  onOpenWorkout,
  todayISO = new Date().toISOString().slice(0, 10),
  testID,
}: TodaysTrainingSectionProps) {
  if (items.length === 0) return null;
  return (
    <View gap={6} testID={testID}>
      <SectionHeading title="Today's training" />
      <View>
        {items.map((item, i) => {
          // Only attribute when the assigner is currently classified as a
          // coach/physio (assignedByType set): a former coach whose role
          // reverted to `user` attributes on neither path.
          const by =
            item.assignedByType && item.assignedByName
              ? `${attributionPrefix(item.assignedByType)} ${item.assignedByName}`
              : attributionLabel(item.assignedByType);
          const minutes =
            item.estimatedDurationMinutes != null
              ? `${item.estimatedDurationMinutes} min`
              : null;
          const name = item.name ?? "Workout";
          return (
            <FlatRow
              key={item.assignmentId ?? item.workoutId}
              first={i === 0}
              title={name}
              detail={
                [by, minutes, dueLabel(item.dueDate, todayISO)]
                  .filter(Boolean)
                  .join(" · ") || null
              }
              leading={
                <RowIcon
                  icon={IconDumbbell}
                  tone={item.assignedByType ? "trainer" : "neutral"}
                />
              }
              onPress={() => onOpenWorkout(item.workoutId)}
              testID={`todays-training-${item.workoutId}`}
            />
          );
        })}
      </View>
    </View>
  );
}
