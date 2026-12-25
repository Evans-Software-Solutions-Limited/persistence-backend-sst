import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import {
  HabitTile,
  habitTilePressStyle,
  type HabitTone,
} from "@/ui/components/composite";
import { localDayISO, displayLocale } from "@/shared/utils";
import { useT } from "@/ui/hooks/useT";
import { currentLanguage } from "@persistence/i18n";

/**
 * <HabitsGridPresenter> — Home's Mon→Sun habit grid (06-progress-goals
 * STORY-004; PER-247, canvas H2: straight on the page, no card).
 * `weekDates` is the seven YYYY-MM-DD of the current week, Monday first.
 *
 * The grid reflects what was actually logged; nothing here toggles a day.
 * Every habit ticks from its own logging flow (water, sleep and steps on log;
 * gym and calories on the server), so a tile is filled only when the day's
 * habit was hit. A habit in `onLog` can be logged from its row: today's cell
 * shows a plus and the whole row opens that habit's sheet for today.
 * Two or more gym sessions in a day show their number in the tick's place.
 * "Manage" beside the section's heading opens the habit setup screen. Days
 * after today read as locked; days before today without a tick as missed.
 */

export type HabitVM = {
  id: string; // goalId
  category?: string;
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
  /** Habits that can be logged from here, and what opens their sheet. */
  onLog?: HabitLoggers;
  testID?: string;
};

export type HabitLoggers = { water?: () => void; sleep?: () => void };

/**
 * Whether today's cell keeps its plus once the habit is hit. Water adds up
 * through the day; a night's sleep is logged once, so it shows the tick (its
 * row still opens the sheet, to correct it).
 */
const PLUS_WHEN_DONE = { water: true, sleep: false };
const LOG_LABEL = {
  water: "train:habits.grid.logWater",
  sleep: "train:habits.grid.logSleep",
} as const;

const letterFor = (iso: string) =>
  new Date(`${iso}T00:00:00.000Z`).toLocaleDateString(displayLocale("en-GB"), {
    weekday: "narrow",
    timeZone: "UTC",
  });

/** "Gym Monday, 2 sessions"; one session, or any other habit, as "done". */
function dayLabel(
  t: ReturnType<typeof useT>,
  h: HabitVM,
  i: number,
  iso: string,
): string {
  const sessions = h.sessions?.[i] ?? 0;
  if (h.days[i] && sessions > 1) {
    const day = new Date(`${iso}T00:00:00.000Z`).toLocaleDateString(
      displayLocale("en-GB"),
      { weekday: "long", timeZone: "UTC" },
    );
    return t("train:habits.grid.sessions", {
      habit: h.label,
      day,
      count: sessions,
    });
  }
  const date =
    currentLanguage() === "en"
      ? iso
      : new Date(`${iso}T00:00:00.000Z`).toLocaleDateString(displayLocale(), {
          day: "numeric",
          month: "short",
          timeZone: "UTC",
        });
  return t(h.days[i] ? "train:habits.grid.done" : "train:habits.grid.notDone", {
    habit: h.label,
    date,
  });
}

const LABEL_WIDTH = 84;
const CELL = 20;
/** A row that opens a sheet is a full touch target. */
const TAP_HEIGHT = 44;
const LOG_ROW = {
  flexDirection: "row",
  alignItems: "center",
  minHeight: TAP_HEIGHT,
  // Takes up the gap between rows, so the week stays close together.
  marginVertical: -4,
} as const;

export function HabitsGridPresenter({
  habits,
  weekDates,
  onManageHabits,
  onLog,
  testID = "habits-grid",
}: HabitsGridProps) {
  const t = useT();
  const todayISO = localDayISO();
  if (habits.length === 0) {
    const text = (
      <Text
        fontFamily="$display"
        fontSize={13}
        lineHeight={18}
        fontWeight="600"
        color="$primaryText"
      >
        {t("train:habits.grid.empty")}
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
            color={iso === todayISO ? "$primaryText" : "$text3"}
          >
            {letterFor(iso)}
          </Text>
        ))}
      </View>
      {habits.map((h) => {
        const kind =
          h.category === "water" || h.category === "sleep" ? h.category : null;
        const log = kind ? onLog?.[kind] : undefined;
        const cells = (
          <>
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
              const isToday = iso === todayISO;
              // YYYY-MM-DD compares lexicographically = chronologically.
              const state = done
                ? "done"
                : isToday
                  ? "today"
                  : iso > todayISO
                    ? "locked"
                    : "missed";
              const logToday = isToday && kind && log ? kind : null;
              return (
                <View key={iso} flex={1} alignItems="center">
                  <HabitTile
                    state={state}
                    tone={h.tone}
                    current={isToday}
                    size={CELL}
                    count={h.sessions?.[i]}
                    plus={logToday ? !done || PLUS_WHEN_DONE[logToday] : false}
                    onPress={logToday ? log : undefined}
                    accessibilityLabel={
                      logToday ? t(LOG_LABEL[logToday]) : dayLabel(t, h, i, iso)
                    }
                    testID={logToday ? `${testID}-log-${logToday}` : undefined}
                  />
                </View>
              );
            })}
          </>
        );
        // Not one accessibility element: a screen reader still reads each day,
        // and today's cell is the button.
        return log ? (
          <Pressable
            key={h.id}
            onPress={log}
            accessible={false}
            style={({ pressed }) => [LOG_ROW, habitTilePressStyle({ pressed })]}
            testID={`${testID}-row-${h.category}`}
          >
            {cells}
          </Pressable>
        ) : (
          <View key={h.id} flexDirection="row" alignItems="center">
            {cells}
          </View>
        );
      })}
    </View>
  );
}
