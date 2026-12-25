import { t as translate } from "@persistence/i18n";
import { Text, View } from "@tamagui/core";
import { useT } from "@/ui/hooks/useT";
import type { AthleteCoachingAssignment } from "@/domain/models/clientRelationship";
import { FlatRow, RowIcon, SectionHeading } from "@/ui/components/composite";
import { IconTarget } from "@/ui/components/icons";
import { displayLocale, plainNumber } from "@/shared/utils";

type Goal = NonNullable<AthleteCoachingAssignment["activeGoal"]>;

/** "By 31 March", with the year once it isn't this one. */
export function goalDateLabel(
  targetDate: string | null,
  now: Date,
): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(targetDate ?? "");
  if (!m) return null;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(year, month - 1, day).toLocaleDateString(
    displayLocale("en-GB"),
    {
      day: "numeric",
      month: "long",
      ...(year === now.getFullYear() ? {} : { year: "numeric" }),
    },
  );
  return translate("train:trainPlan.goal.by", { date });
}

/**
 * How far along, 0 to 1. Null when a number is missing, or when now is past
 * the target: a goal to come down (body weight) looks the same as one that's
 * been beaten, so a bar would guess.
 */
export function goalProgress(
  goal: Pick<Goal, "currentValue" | "targetValue">,
): number | null {
  const { currentValue: now, targetValue: target } = goal;
  if (now === null || target === null || target <= 0) return null;
  if (now < 0 || now > target) return null;
  return now / target;
}

/** The goal in Train › Plan (PER-247, canvas T3). */
export function PlanGoal(p: { goal: Goal; now?: Date }) {
  const t = useT();
  const { goal } = p;
  const progress = goalProgress(goal);
  const unit = goal.unit ? ` ${goal.unit}` : "";
  return (
    <View gap={6} testID="train-active-goal">
      <SectionHeading title={t("train:trainPlan.goal.title")} />
      <View>
        <FlatRow
          first
          title={goal.title}
          detail={goalDateLabel(goal.targetDate, p.now ?? new Date())}
          leading={<RowIcon icon={IconTarget} />}
          trailing={
            goal.currentValue !== null && goal.targetValue !== null ? (
              <Text
                fontFamily="$mono"
                fontSize={13}
                color="$text2"
                testID="train-goal-numbers"
              >
                {`${plainNumber(goal.currentValue)} / ${plainNumber(goal.targetValue)}${unit}`}
              </Text>
            ) : null
          }
        />
        {progress !== null ? (
          <View
            height={4}
            marginLeft={48}
            marginBottom={12}
            borderRadius={9999}
            overflow="hidden"
            backgroundColor="$surface3"
            testID="train-goal-bar"
          >
            <View
              height={4}
              borderRadius={9999}
              backgroundColor="$primaryLine"
              style={{ width: `${Math.round(progress * 100)}%` }}
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}
