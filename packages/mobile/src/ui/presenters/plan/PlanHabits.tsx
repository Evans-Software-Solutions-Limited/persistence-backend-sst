import { t as translate } from "@persistence/i18n";
import { Text, View } from "@tamagui/core";
import { useT } from "@/ui/hooks/useT";
import {
  HABIT_CATEGORY_META,
  formatTarget,
  type HabitConfig,
} from "@/domain/models/habit-config";
import {
  SectionHeading,
  useFlatHairline,
} from "@/ui/components/composite/Flat";
import { toneTokens } from "@/ui/components/foundation/tones";

/**
 * The habits part of Train › Plan (PER-247, canvas T2): each habit's target
 * and a bar with one segment per target day, filled by the days hit this week
 * in the habits grid.
 */

/** Days hit this week by goal id; null when this phone doesn't know them. */
export type HabitHits = (habit: HabitConfig) => number | null;

/** "2.5 L / day", "4× / week", "10,000 / day", "8 h / night", "2,400 kcal". */
export function habitTargetLabel(h: HabitConfig): string {
  const number = formatTarget(h.category, h.targetValue);
  switch (h.category) {
    case "water":
      return translate("train:trainPlan.habits.perDayLitres", { number });
    case "gym":
      return translate("train:trainPlan.habits.perWeek", { number });
    case "steps":
      return translate("train:trainPlan.habits.perDay", { number });
    case "sleep":
      return translate("train:trainPlan.habits.perNight", { number });
    case "calories":
      return translate("train:trainPlan.habits.kcal", { number });
  }
}

/** How many days (or gym sessions) a week the habit asks for. */
export function habitWeekTarget(h: HabitConfig): number {
  return h.category === "gym"
    ? Math.round(h.targetValue)
    : (h.daysPerWeek ?? 7);
}

const WEEK_LINE = {
  gym: "train:trainPlan.habits.sessions",
  sleep: "train:trainPlan.habits.nights",
  water: "train:trainPlan.habits.days",
  steps: "train:trainPlan.habits.days",
  calories: "train:trainPlan.habits.days",
} as const satisfies Record<HabitConfig["category"], string>;

/** "3 of 4 sessions this week", "1 of 1 day this week". */
function weekLine(h: HabitConfig, hits: number, of: number): string {
  return translate(WEEK_LINE[h.category], { count: of, hits });
}

export function PlanHabits(p: {
  title: string;
  /** A line under the heading, or null. */
  note?: string | null;
  habits: readonly HabitConfig[];
  hits: HabitHits;
  onManage?: () => void;
}) {
  const t = useT();
  return (
    <View gap={6} testID="train-targets-card">
      <SectionHeading
        title={p.title}
        meta={t("train:trainPlan.habits.thisWeek")}
        link={
          p.onManage
            ? {
                label: t("train:trainPlan.habits.manage"),
                accessibilityLabel: t("train:trainPlan.habits.manageLabel"),
                onPress: p.onManage,
                testID: "train-habits-manage",
              }
            : null
        }
      />
      {p.note ? (
        <Text fontFamily="$body" fontSize={12} lineHeight={17} color="$text3">
          {p.note}
        </Text>
      ) : null}
      <View>
        {p.habits.map((h, i) => (
          <HabitBar
            key={h.category}
            habit={h}
            hits={p.hits(h)}
            first={i === 0}
          />
        ))}
      </View>
    </View>
  );
}

function HabitBar(p: {
  habit: HabitConfig;
  hits: number | null;
  first: boolean;
}) {
  const t = useT();
  const hairline = useFlatHairline();
  const { habit, hits } = p;
  const name = t(`reference:habit.${habit.category}`);
  const meta = HABIT_CATEGORY_META[habit.category];
  const colour = toneTokens(meta.tone).line;
  const of = habitWeekTarget(habit);
  const footer = hits === null ? null : weekLine(habit, hits, of);
  return (
    <View
      gap={6}
      paddingVertical={11}
      borderTopWidth={p.first ? 0 : 1}
      style={{ borderTopColor: hairline }}
      accessible
      accessibilityLabel={[name, habitTargetLabel(habit), footer]
        .filter(Boolean)
        .join(", ")}
      testID={`train-target-${habit.category}`}
    >
      <View flexDirection="row" alignItems="center" gap={8}>
        <View
          width={10}
          height={10}
          borderRadius={3}
          backgroundColor={colour}
        />
        <Text
          flex={1}
          fontFamily="$display"
          fontWeight="600"
          fontSize={14}
          lineHeight={18}
          color="$text"
        >
          {name}
        </Text>
        <Text fontFamily="$mono" fontSize={12} lineHeight={16} color="$text2">
          {habitTargetLabel(habit)}
        </Text>
      </View>
      {hits !== null ? (
        <View flexDirection="row" gap={3}>
          {Array.from({ length: of }, (_, i) => (
            <View
              key={i}
              flex={1}
              height={6}
              borderRadius={3}
              backgroundColor={i < hits ? colour : "$surface3"}
              testID={`train-target-${habit.category}-${i < hits ? "hit" : "open"}`}
            />
          ))}
        </View>
      ) : null}
      {footer ? (
        <Text fontFamily="$body" fontSize={11.5} lineHeight={15} color="$text3">
          {footer}
        </Text>
      ) : null}
    </View>
  );
}
