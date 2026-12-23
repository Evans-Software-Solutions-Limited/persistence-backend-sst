import { Text, View } from "@tamagui/core";
import {
  HABIT_CATEGORY_META,
  formatTarget,
  type HabitConfig,
} from "@/domain/models/habit-config";
import { FLAT_HAIRLINE, SectionHeading } from "@/ui/components/composite/Flat";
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
  const n = formatTarget(h.category, h.targetValue);
  switch (h.category) {
    case "water":
      return `${n} L / day`;
    case "gym":
      return `${n}× / week`;
    case "steps":
      return `${n} / day`;
    case "sleep":
      return `${n} h / night`;
    case "calories":
      return `${n} kcal`;
  }
}

/**
 * How many days a week the habit asks for. Gym's target is set in sessions,
 * but its bar counts days trained, so two sessions in a day fill one segment.
 */
export function habitWeekTarget(h: HabitConfig): number {
  return h.category === "gym"
    ? Math.round(h.targetValue)
    : (h.daysPerWeek ?? 7);
}

/** "3 of 4 days this week", "1 of 1 day this week", "5 of 6 nights this week". */
function weekLine(h: HabitConfig, hits: number, of: number): string {
  const unit = h.category === "sleep" ? "night" : "day";
  return `${hits} of ${of} ${unit}${of === 1 ? "" : "s"} this week`;
}

export function PlanHabits(p: {
  title: string;
  /** A line under the heading, or null. */
  note?: string | null;
  habits: readonly HabitConfig[];
  hits: HabitHits;
  onManage?: () => void;
}) {
  return (
    <View gap={6} testID="train-targets-card">
      <SectionHeading
        title={p.title}
        meta="this week"
        link={
          p.onManage
            ? {
                label: "Manage",
                accessibilityLabel: "Manage habits",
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
  const { habit, hits } = p;
  const meta = HABIT_CATEGORY_META[habit.category];
  const colour = toneTokens(meta.tone).base;
  const of = habitWeekTarget(habit);
  const footer = hits === null ? null : weekLine(habit, hits, of);
  return (
    <View
      gap={6}
      paddingVertical={11}
      borderTopWidth={p.first ? 0 : 1}
      style={{ borderTopColor: FLAT_HAIRLINE }}
      accessible
      accessibilityLabel={[meta.name, habitTargetLabel(habit), footer]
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
          {meta.name}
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
