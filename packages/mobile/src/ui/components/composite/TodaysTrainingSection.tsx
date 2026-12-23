import { currentLanguage, t as translate } from "@persistence/i18n";
import { View } from "@tamagui/core";
import { IconDumbbell } from "@/ui/components/icons";
import { FlatRow, RowIcon, SectionHeading } from "./Flat";
import type { TodaysTrainingItem } from "@/domain/models/progress";
import { displayLocale } from "@/shared/utils";
import { useT } from "@/ui/hooks/useT";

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
  if (assignedByType === "personal_trainer")
    return translate("train:home.training.setByCoach");
  if (assignedByType === "physiotherapist")
    return translate("train:home.training.fromPhysio");
  return null;
}

/**
 * The NAMED attribution line. A physio keeps a role-neutral
 * "Set by" (so "Set by Jane Doe"); a PT / unknown assigner reads "Set by
 * Coach".
 */
function namedAttribution(
  assignedByType: TodaysTrainingItem["assignedByType"],
  name: string,
): string {
  return assignedByType === "physiotherapist"
    ? translate("train:home.training.setByName", { name })
    : translate("train:home.training.setByCoachName", { name });
}

/** Short due label: Today / Overdue / the ISO date. Null due → no label. */
function dueLabel(dueDate: string | null, todayISO: string): string | null {
  if (!dueDate) return null;
  if (dueDate === todayISO) return translate("train:home.training.today");
  if (dueDate < todayISO) return translate("train:home.training.overdue");
  // English shows the stored date, as before.
  if (currentLanguage() === "en") return dueDate;
  return new Date(`${dueDate}T00:00:00`).toLocaleDateString(displayLocale(), {
    day: "numeric",
    month: "short",
  });
}

export function TodaysTrainingSection({
  items,
  onOpenWorkout,
  todayISO = new Date().toISOString().slice(0, 10),
  testID,
}: TodaysTrainingSectionProps) {
  const t = useT();
  if (items.length === 0) return null;
  return (
    <View gap={6} testID={testID}>
      <SectionHeading title={t("train:home.training.title")} />
      <View>
        {items.map((item, i) => {
          // Only attribute when the assigner is currently classified as a
          // coach/physio (assignedByType set): a former coach whose role
          // reverted to `user` attributes on neither path.
          const by =
            item.assignedByType && item.assignedByName
              ? namedAttribution(item.assignedByType, item.assignedByName)
              : attributionLabel(item.assignedByType);
          const minutes =
            item.estimatedDurationMinutes != null
              ? t("train:count.minutes", {
                  number: item.estimatedDurationMinutes,
                })
              : null;
          const name = item.name ?? t("train:home.training.workout");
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
