import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { HabitTile, type HabitTone } from "@/ui/components/composite";
import { localDayISO } from "@/shared/utils";

/**
 * <HabitsGridPresenter> — Home's Mon→Sun habit grid (06-progress-goals
 * STORY-004; PER-247, canvas H2: straight on the page, no card).
 * `weekDates` is the seven YYYY-MM-DD of the current week, Monday first.
 *
 * READ-ONLY: the grid reflects what was actually logged. Every habit ticks
 * from its own logging flow (water, sleep and steps on log; gym and calories
 * on the server), so a tile is filled only when the day's habit was hit.
 * Two or more gym sessions in a day show their number in the tick's place.
 * "Manage" beside the section's heading opens the habit setup screen. Days
 * after today read as locked; days before today without a tick as missed.
 */

export type HabitVM = {
  id: string; // goalId
  label: string;
  tone: HabitTone;
  days: boolean[]; // length 7, Mon→Sun (aligns with weekDates)
  /** Gym: sessions on each of `days`; absent or null when not known. */
  sessions?: number[] | null;
};

export type HabitsGridProps = {
  habits: HabitVM[];
  weekDates: string[]; // 7 YYYY-MM-DD, Monday-first
  /** Opens habit setup from the empty state (18-habit-setup STORY-007). */
  onManageHabits?: () => void;
  testID?: string;
};

const DOW = ["S", "M", "T", "W", "T", "F", "S"];
const letterFor = (iso: string) =>
  DOW[new Date(`${iso}T00:00:00.000Z`).getUTCDay()] ?? "";

/** "Gym Monday, 2 sessions"; one session, or any other habit, as "done". */
function dayLabel(h: HabitVM, i: number, iso: string): string {
  const sessions = h.sessions?.[i] ?? 0;
  if (h.days[i] && sessions > 1) {
    const day = new Date(`${iso}T00:00:00.000Z`).toLocaleDateString("en-GB", {
      weekday: "long",
      timeZone: "UTC",
    });
    return `${h.label} ${day}, ${sessions} sessions`;
  }
  return `${h.label} ${iso} ${h.days[i] ? "done" : "not done"}`;
}

const LABEL_WIDTH = 84;
const CELL = 20;

export function HabitsGridPresenter({
  habits,
  weekDates,
  onManageHabits,
  testID = "habits-grid",
}: HabitsGridProps) {
  const todayISO = localDayISO();
  if (habits.length === 0) {
    const text = (
      <Text
        fontFamily="$display"
        fontSize={13}
        lineHeight={18}
        fontWeight="600"
        color="$primary"
      >
        Get started by setting your habits
      </Text>
    );
    return onManageHabits ? (
      <Pressable
        onPress={onManageHabits}
        accessibilityRole="button"
        hitSlop={13}
        testID={`${testID}-empty`}
      >
        {text}
      </Pressable>
    ) : (
      <View testID={`${testID}-empty`}>{text}</View>
    );
  }
  return (
    <View gap={9} testID={testID}>
      <View flexDirection="row" alignItems="center">
        <View width={LABEL_WIDTH} />
        {weekDates.map((iso) => (
          <Text
            key={iso}
            flex={1}
            textAlign="center"
            fontFamily="$mono"
            fontWeight="600"
            fontSize={10}
            lineHeight={12}
            color={iso === todayISO ? "$primary" : "$text3"}
          >
            {letterFor(iso)}
          </Text>
        ))}
      </View>
      {habits.map((h) => (
        <View key={h.id} flexDirection="row" alignItems="center">
          <Text
            width={LABEL_WIDTH}
            paddingRight={6}
            fontFamily="$display"
            fontWeight="500"
            fontSize={13}
            lineHeight={16}
            color="$text"
            numberOfLines={1}
          >
            {h.label}
          </Text>
          {h.days.map((done, i) => {
            const iso = weekDates[i]!;
            // YYYY-MM-DD compares lexicographically = chronologically.
            const state = done
              ? "done"
              : iso === todayISO
                ? "today"
                : iso > todayISO
                  ? "locked"
                  : "missed";
            return (
              <View key={iso} flex={1} alignItems="center">
                <HabitTile
                  state={state}
                  tone={h.tone}
                  current={iso === todayISO}
                  size={CELL}
                  count={h.sessions?.[i]}
                  accessibilityLabel={dayLabel(h, i, iso)}
                />
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}
