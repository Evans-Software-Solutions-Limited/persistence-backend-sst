import { ScreenShell } from "@/ui/components/ScreenShell";
import { Pressable, ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";
import { IconChevronL, IconChevronR } from "@/ui/components/icons";
import { MuscleMap } from "@/ui/components/summary/MuscleMap";
import type { BodyMapShading, CalendarCell } from "@/domain/services/youPage";
import { usePalette } from "@/ui/theme/ColourMode";
import { useFlatHairline } from "@/ui/components/composite/Flat";
import { Eyebrow, IconButton, KeyValueRow } from "./you/youKit";
import { useT } from "@/ui/hooks/useT";
import { displayLocale } from "@/shared/utils";

/**
 * <HistoryPresenter> — Y2 History (PER-141, note `yn1`): a month calendar
 * where a day is a filled cyan circle when anything was logged; tapping a
 * day rings it and its breakdown renders below on the same screen —
 * muscles worked across all that day's workouts (plain grey on a rest day),
 * the day's workouts (each opens the Y2b summary carousel), then calories,
 * steps, weight, water and sleep. Pure.
 */

export type HistoryWorkoutRow = {
  id: string;
  time: string;
  name: string;
  detail: string;
  accessibilityLabel: string;
};

export type HistoryDayView = {
  key: string;
  /** "Mon 26 October" */
  title: string;
  /** "Training day" · "Rest day" · "Nothing logged" */
  status: string;
  trained: boolean;
  shading: BodyMapShading;
  gender: "male" | "female";
  /** "Chest, back, shoulders" or "Nothing trained" */
  musclesText: string;
  /** "2 workouts · 73 min · 7.6 t" or "Rest day" */
  summary: string;
  /** "2 workouts" or "Workout" */
  workoutsTitle: string;
  workouts: readonly HistoryWorkoutRow[];
  values: readonly { label: string; value: string; good?: boolean }[];
};

export type HistoryPresenterProps = {
  /** "October 2026" */
  monthTitle: string;
  cells: readonly CalendarCell[];
  selectedKey: string;
  canGoNext: boolean;
  day: HistoryDayView;
  onBack(): void;
  onPrevMonth(): void;
  onNextMonth(): void;
  onSelectDay(key: string): void;
  onOpenWorkout(id: string): void;
};

/** "M" … "S", Monday first: 1 January 2024 was a Monday. */
const weekdayLetters = () =>
  Array.from({ length: 7 }, (_, i) =>
    new Date(2024, 0, 1 + i).toLocaleDateString(displayLocale("en-GB"), {
      weekday: "narrow",
    }),
  );

/** The row's testID stays English whatever language its label is in. */
const VALUE_IDS = ["calories", "steps", "weight", "water", "sleep"] as const;

export function HistoryPresenter(p: HistoryPresenterProps) {
  const { color, pick } = usePalette();
  const hairline = useFlatHairline();
  const t = useT();
  const d = p.day;
  return (
    <ScreenShell
      template="pushed"
      title={t("train:history.title")}
      onBack={p.onBack}
      backTestID="history-back"
      testID="history-screen"
    >
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 12,
          paddingBottom: 60,
        }}
      >
        <View
          flexDirection="row"
          alignItems="center"
          justifyContent="space-between"
        >
          <Text
            fontFamily="$display"
            fontWeight="700"
            fontSize={18}
            color="$text"
          >
            {p.monthTitle}
          </Text>
          <View flexDirection="row" gap={6}>
            <IconButton
              label={t("date.previousMonth")}
              onPress={p.onPrevMonth}
              size={36}
              testID="history-prev"
            >
              <IconChevronL size={16} color={color.$text} />
            </IconButton>
            <View opacity={p.canGoNext ? 1 : 0.35}>
              <IconButton
                label={t("date.nextMonth")}
                onPress={() => p.canGoNext && p.onNextMonth()}
                size={36}
                testID="history-next"
              >
                <IconChevronR size={16} color={color.$text} />
              </IconButton>
            </View>
          </View>
        </View>

        <View
          flexDirection="row"
          flexWrap="wrap"
          marginTop={6}
          accessibilityLabel={t("train:history.daysWithEntries")}
          testID="history-calendar"
        >
          {weekdayLetters().map((w, i) => (
            <Text
              key={`h${i}`}
              width="14.2857%"
              textAlign="center"
              paddingBottom={4}
              fontFamily="$display"
              fontWeight="600"
              fontSize={10}
              lineHeight={14}
              letterSpacing={1.4}
              color="$text3"
            >
              {w}
            </Text>
          ))}
          {p.cells.map((c, i) => (
            <DayCell
              key={c.key ?? `pad${i}`}
              cell={c}
              selected={c.key === p.selectedKey}
              monthTitle={p.monthTitle}
              onPress={p.onSelectDay}
            />
          ))}
        </View>

        <View
          borderTopWidth={1}
          borderColor="$hairline"
          marginTop={8}
          paddingTop={12}
          accessibilityLiveRegion="polite"
          testID={`history-day-${d.key}`}
        >
          <View
            flexDirection="row"
            justifyContent="space-between"
            alignItems="baseline"
          >
            <Text
              fontFamily="$display"
              fontWeight="700"
              fontSize={18}
              color="$text"
            >
              {d.title}
            </Text>
            <Text
              fontFamily="$display"
              fontWeight="500"
              fontSize={12}
              color="$text3"
              testID="history-day-status"
            >
              {d.status}
            </Text>
          </View>
          <View flexDirection="row" gap={12} alignItems="center" marginTop={8}>
            <View opacity={d.trained ? 1 : 0.7}>
              <MuscleMap
                muscles={d.shading}
                height={128}
                gap={0}
                gender={d.gender}
                testID="history-muscle-map"
              />
            </View>
            <View flex={1}>
              <Text
                fontFamily="$display"
                fontWeight="600"
                fontSize={10}
                lineHeight={14}
                letterSpacing={2.6}
                textTransform="uppercase"
                color="$text3"
              >
                {t("train:history.musclesWorked")}
              </Text>
              <Text
                fontFamily="$display"
                fontWeight="600"
                fontSize={14}
                lineHeight={19}
                color="$text"
              >
                {d.musclesText}
              </Text>
              <Text
                fontFamily="$mono"
                fontSize={12}
                color="$text3"
                marginTop={2}
              >
                {d.summary}
              </Text>
            </View>
          </View>

          {d.trained && (
            <View>
              <Eyebrow marginTop={10}>{d.workoutsTitle}</Eyebrow>
              {d.workouts.map((w) => (
                <Pressable
                  key={w.id}
                  onPress={() => p.onOpenWorkout(w.id)}
                  accessibilityRole="button"
                  accessibilityLabel={w.accessibilityLabel}
                  testID={`history-workout-${w.id}`}
                >
                  <View
                    flexDirection="row"
                    alignItems="center"
                    gap={12}
                    paddingVertical={10}
                    borderBottomWidth={1}
                    borderColor={hairline}
                  >
                    <Text
                      width={42}
                      fontFamily="$mono"
                      fontSize={12}
                      color="$text3"
                    >
                      {w.time}
                    </Text>
                    <View flex={1} minWidth={0} gap={2}>
                      <Text
                        fontFamily="$display"
                        fontWeight="600"
                        fontSize={15}
                        lineHeight={20}
                        color="$text"
                        numberOfLines={1}
                      >
                        {w.name}
                      </Text>
                      <Text
                        fontFamily="$mono"
                        fontSize={12}
                        lineHeight={16}
                        color="$text3"
                      >
                        {w.detail}
                      </Text>
                    </View>
                    <IconChevronR
                      size={16}
                      color={pick(color.$text4, color.$text3)}
                    />
                  </View>
                </Pressable>
              ))}
            </View>
          )}

          <View marginTop={6}>
            {d.values.map((v) => (
              <KeyValueRow
                key={v.label}
                label={v.label}
                value={v.value}
                good={v.good}
                testID={`history-value-${
                  VALUE_IDS.find(
                    (id) => t(`train:history.day.${id}`) === v.label,
                  ) ?? v.label.toLowerCase()
                }`}
              />
            ))}
          </View>
        </View>
      </ScrollView>
    </ScreenShell>
  );
}

function DayCell(p: {
  cell: CalendarCell;
  selected: boolean;
  monthTitle: string;
  onPress(key: string): void;
}) {
  const { color } = usePalette();
  const t = useT();
  const c = p.cell;
  if (c.day == null) return <View width="14.2857%" height={44} />;
  const textColor = c.logged
    ? "$primaryInk"
    : c.future
      ? "$surface5"
      : "$text3";
  return (
    <Pressable
      style={{
        width: "14.2857%",
        height: 44,
        alignItems: "center",
        justifyContent: "center",
      }}
      onPress={() => !c.future && p.onPress(c.key!)}
      disabled={c.future}
      accessibilityRole="button"
      accessibilityState={{ selected: p.selected, disabled: c.future }}
      accessibilityLabel={t(
        c.logged ? "train:history.cellLogged" : "train:history.cellEmpty",
        { day: c.day, month: p.monthTitle.split(" ")[0] },
      )}
      testID={`history-cell-${c.key}`}
    >
      {/* Canvas Y2 selected day: `box-shadow: 0 0 0 2px #0a0b12, 0 0 0
          4px #22d3ee` on the 36pt day: a 2pt cyan ring (40–44pt) with a
          2pt background gap around the day (PER-183). */}
      <View
        width={44}
        height={44}
        borderRadius={999}
        borderWidth={2}
        borderColor={p.selected ? "$primaryLine" : "transparent"}
        backgroundColor={p.selected ? "$bg" : "transparent"}
        alignItems="center"
        justifyContent="center"
        testID={p.selected ? "history-selected-ring" : undefined}
      >
        <View
          width={36}
          height={36}
          borderRadius={999}
          backgroundColor={c.logged ? "$primary" : "transparent"}
          style={
            c.logged
              ? {
                  outlineWidth: 1,
                  outlineColor: color.$primaryEdge,
                  outlineOffset: -1,
                }
              : undefined
          }
          alignItems="center"
          justifyContent="center"
        >
          <Text
            fontFamily="$mono"
            fontWeight="600"
            fontSize={13}
            color={textColor}
          >
            {c.day}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}
