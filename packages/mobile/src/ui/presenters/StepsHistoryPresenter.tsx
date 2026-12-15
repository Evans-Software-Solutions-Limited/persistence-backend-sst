import { ScrollView } from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { Text, View } from "@tamagui/core";
import {
  Btn,
  Card,
  HeaderBar,
  IconBtn,
  Segmented,
} from "@/ui/components/foundation";
import { EmptyState, ErrorState, PLogoDrawLoader } from "@/ui/components";
import { IconBack } from "@/ui/components/icons";
import {
  hasSteps,
  STEPS_RANGE_DAYS,
  stepsChartMax,
  type StepsDay,
  type StepsRange,
} from "@/domain/services/stepsHistory";
import type { StepsHistoryStatus } from "@/ui/hooks/useStepsHistory";

export type StepsHistoryPresenterProps = {
  range: StepsRange;
  status: StepsHistoryStatus;
  /** The range's days, oldest first. */
  days: readonly StepsDay[];
  today: number | null;
  average: number | null;
  /** Daily steps target from habit setup, or null. */
  goal: number | null;
  onRangeChange: (range: StepsRange) => void;
  onBack: () => void;
  onRetry: () => void;
  onConnect: () => void;
};

const CHART_HEIGHT = 128;
const RANGE_OPTIONS: { value: StepsRange; label: string }[] = [
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
];

function fmt(n: number): string {
  return n.toLocaleString("en-GB");
}

function dayLabel(day: string, isToday: boolean): string {
  if (isToday) return "Today";
  return new Date(`${day}T12:00:00.000Z`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

/**
 * Steps history, opened from the You page Steps tile. Same frame as the
 * Weight / Body fat history pages (large header, summary card, range
 * segments, chart card, newest-first rows); bars instead of a line, as on
 * the You tile. Pure.
 */
export function StepsHistoryPresenter(p: StepsHistoryPresenterProps) {
  const insets = useSafeAreaInsets();
  const showRange = p.status !== "permission" && p.status !== "unavailable";

  return (
    <View flex={1} testID="steps-history-screen">
      <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
        <HeaderBar
          eyebrow="ACTIVITY"
          title="Steps"
          large
          leading={
            <IconBtn
              icon={<IconBack size={20} />}
              tone="ghost"
              onPress={p.onBack}
              accessibilityLabel="Back"
            />
          }
        />
        {showRange ? (
          <View paddingHorizontal={16} paddingBottom={14}>
            <Segmented
              options={RANGE_OPTIONS}
              value={p.range}
              onChange={(next) => p.onRangeChange(next as StepsRange)}
              full
              testID="steps-history-range"
            />
          </View>
        ) : null}
        <Body {...p} bottomInset={insets.bottom} />
      </SafeAreaView>
    </View>
  );
}

function Body(p: StepsHistoryPresenterProps & { bottomInset: number }) {
  if (p.status === "loading") {
    return (
      <View
        flex={1}
        alignItems="center"
        justifyContent="center"
        testID="steps-history-loader"
      >
        <PLogoDrawLoader />
      </View>
    );
  }
  if (p.status === "unavailable") {
    return (
      <View flex={1} padding={24} testID="steps-history-unavailable">
        <Text fontSize={13} color="$text2" textAlign="center">
          {"Health data isn't available on this device."}
        </Text>
      </View>
    );
  }
  if (p.status === "permission") {
    return (
      <View
        flex={1}
        padding={24}
        gap={14}
        alignItems="center"
        testID="steps-history-permission"
      >
        <Text fontSize={13} color="$text2" textAlign="center">
          Connect Health to see your steps history.
        </Text>
        <Btn onPress={p.onConnect} testID="steps-history-connect">
          Connect Health
        </Btn>
      </View>
    );
  }
  if (p.status === "error") {
    return (
      <View flex={1} testID="steps-history-error">
        <ErrorState
          message="Couldn't load your steps history."
          onRetry={p.onRetry}
        />
      </View>
    );
  }

  const daysCount = STEPS_RANGE_DAYS[p.range];
  const hasAny = hasSteps(p.days);
  return (
    <ScrollView
      testID="steps-history-scroll"
      contentContainerStyle={{
        paddingHorizontal: 16,
        paddingBottom: p.bottomInset + 24,
        gap: 14,
      }}
    >
      <Card pad={16} radius={16} testID="steps-history-summary">
        <View flexDirection="row" gap={16}>
          <SummaryStat label="TODAY" value={p.today} testID="steps-today" />
          <SummaryStat
            label={`DAILY AVG · ${daysCount} DAYS`}
            value={p.average}
            testID="steps-average"
          />
        </View>
        {p.goal != null ? (
          <Text
            fontSize={12}
            color="$text3"
            marginTop={6}
            testID="steps-history-goal"
          >
            Goal {fmt(p.goal)} a day
          </Text>
        ) : null}
      </Card>

      {hasAny ? (
        <>
          <Card pad={14} radius={16} testID="steps-history-chart">
            <Chart days={p.days} goal={p.goal} range={p.range} />
          </Card>
          <View gap={10} testID="steps-history-list">
            {[...p.days].reverse().map((d, i) => (
              <Card
                key={d.day}
                pad={14}
                radius={14}
                testID={`steps-history-row-${d.day}`}
              >
                <View
                  flexDirection="row"
                  alignItems="center"
                  justifyContent="space-between"
                  gap={12}
                >
                  <Text fontSize={13} color="$text2">
                    {dayLabel(d.day, i === 0)}
                  </Text>
                  <Text fontFamily="$mono" fontSize={14} color="$text">
                    {d.steps != null && d.steps > 0
                      ? `${fmt(d.steps)} steps`
                      : "—"}
                  </Text>
                </View>
              </Card>
            ))}
          </View>
        </>
      ) : (
        <EmptyState
          title="No steps yet"
          description={`Health has no steps for the last ${daysCount} days.`}
          testID="steps-history-empty"
        />
      )}
    </ScrollView>
  );
}

function SummaryStat(p: {
  label: string;
  value: number | null;
  testID: string;
}) {
  return (
    <View flex={1} testID={p.testID}>
      <Text fontSize={10.5} fontWeight="600" letterSpacing={1.5} color="$text3">
        {p.label}
      </Text>
      <View flexDirection="row" alignItems="baseline" gap={5} marginTop={5}>
        <Text fontFamily="$mono" fontSize={30} fontWeight="600" color="$text">
          {p.value != null ? fmt(p.value) : "—"}
        </Text>
        {p.value != null ? (
          <Text fontFamily="$mono" fontSize={13} color="$text3">
            steps
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function Chart(p: {
  days: readonly StepsDay[];
  goal: number | null;
  range: StepsRange;
}) {
  const max = stepsChartMax(p.days, p.goal);
  const gap = p.days.length > 30 ? 1 : p.days.length > 7 ? 2 : 6;
  return (
    <View
      height={CHART_HEIGHT}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Daily steps, last ${STEPS_RANGE_DAYS[p.range]} days${p.goal != null ? `, goal ${fmt(p.goal)}` : ""}`}
    >
      <View flex={1} flexDirection="row" alignItems="flex-end" gap={gap}>
        {p.days.map((d, i) => (
          <View
            key={d.day}
            testID="steps-history-bar"
            flex={1}
            height={
              d.steps
                ? Math.max(2, Math.round((d.steps / max) * CHART_HEIGHT))
                : 2
            }
            borderTopLeftRadius={p.days.length > 30 ? 1 : 4}
            borderTopRightRadius={p.days.length > 30 ? 1 : 4}
            backgroundColor={
              i === p.days.length - 1 ? "$primary" : "rgba(34,211,238,0.45)"
            }
          />
        ))}
      </View>
      {p.goal != null ? (
        <View
          testID="steps-history-goal-line"
          position="absolute"
          left={0}
          right={0}
          bottom={Math.round((p.goal / max) * CHART_HEIGHT)}
          borderTopWidth={1}
          borderStyle="dashed"
          borderColor="$text3"
          pointerEvents="none"
        />
      ) : null}
    </View>
  );
}
