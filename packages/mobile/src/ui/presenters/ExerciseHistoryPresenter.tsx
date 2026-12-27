import { Text, View } from "@tamagui/core";
import { memo, type ReactNode } from "react";
import {
  FlatList,
  Pressable,
  RefreshControl,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  HISTORY_RANGE_LAST,
  HISTORY_RANGE_OPTIONS,
  type HistoryRange,
} from "@/domain/services/historyChart";
import type { WeightUnit } from "@/shared/utils";
import { EmptyState } from "@/ui/components/EmptyState";
import { ErrorState } from "@/ui/components/ErrorState";
import { Segmented } from "@/ui/components/foundation";
import { IconChevronR } from "@/ui/components/icons";
import { LoadingSpinner } from "@/ui/components/LoadingSpinner";
import { PLogoDrawLoader } from "@/ui/components/PLogoDrawLoader";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";
import {
  columnUnit,
  metricLabel,
  type exerciseHistoryView,
  type ExerciseFact,
  type ExerciseMetric,
  type ExerciseWorkoutView,
} from "./history/exerciseHistoryView";
import { HistoryChart } from "./history/HistoryChart";
import { HistorySummary } from "./history/HistorySummary";
import { BODY_MAX_GAP_MS } from "./history/historyViews";

/** From this text size the table's columns no longer fit side by side. */
const STACK_FROM = 1.3;

export type ExerciseHistoryPresenterProps = {
  exerciseName: string | null;
  status: "loading" | "error" | "offline" | "empty" | "ready";
  /** Why saved workouts are on screen instead of fresh ones. */
  saved: "offline" | "error" | null;
  metrics: readonly ExerciseMetric[];
  metric: ExerciseMetric;
  onMetricChange: (metric: ExerciseMetric) => void;
  range: HistoryRange;
  onRangeChange: (range: HistoryRange) => void;
  weightUnit: WeightUnit;
  view: ReturnType<typeof exerciseHistoryView>;
  facts: readonly ExerciseFact[];
  workouts: readonly ExerciseWorkoutView[];
  /** The workout being fetched after a tap. */
  openingId: string | null;
  hasMore: boolean;
  isLoadingMore: boolean;
  moreFailed: boolean;
  isRefreshing: boolean;
  onBack: () => void;
  onRefresh: () => void;
  onLoadMore: () => void;
  onOpenWorkout: (id: string) => void;
};

/**
 * <ExerciseHistoryPresenter> — every workout with one exercise (PER-247):
 * the same chart, summary and range control as Steps and Body history, then
 * the sets, workout by workout. Pure.
 */
export function ExerciseHistoryPresenter(p: ExerciseHistoryPresenterProps) {
  const t = useT();
  return (
    <ScreenShell
      template="pushed"
      title={t("train:exercise.history.title")}
      onBack={p.onBack}
      testID="exercise-history-screen"
    >
      {p.status === "loading" ? (
        <View
          flex={1}
          alignItems="center"
          justifyContent="center"
          testID="exercise-history-loader"
        >
          <PLogoDrawLoader />
        </View>
      ) : p.status === "error" || p.status === "offline" ? (
        <ErrorState
          message={
            p.status === "offline"
              ? t("train:exercise.history.loadOffline")
              : t("train:exercise.history.loadError")
          }
          onRetry={p.onRefresh}
          testID="exercise-history-error"
        />
      ) : (
        <History {...p} />
      )}
    </ScreenShell>
  );
}

function History(p: ExerciseHistoryPresenterProps) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const stacked = useWindowDimensions().fontScale >= STACK_FROM;
  return (
    <FlatList
      data={p.workouts}
      keyExtractor={(w) => w.id}
      testID="exercise-history-list"
      contentContainerStyle={{
        paddingHorizontal: 16,
        paddingTop: 12,
        paddingBottom: insets.bottom + 24,
      }}
      refreshControl={
        <RefreshControl refreshing={p.isRefreshing} onRefresh={p.onRefresh} />
      }
      onEndReachedThreshold={0.5}
      // After a failure only the button tries again, not every scroll.
      onEndReached={p.hasMore && !p.moreFailed ? p.onLoadMore : undefined}
      ListHeaderComponent={<Top {...p} />}
      ListEmptyComponent={
        <EmptyState
          title={t("train:exercise.history.emptyTitle")}
          description={t("train:exercise.history.emptyBody")}
          testID="exercise-history-empty"
        />
      }
      ListFooterComponent={
        p.isLoadingMore ? (
          <View paddingVertical={20} testID="exercise-history-more-loading">
            <LoadingSpinner size="sm" />
          </View>
        ) : p.moreFailed ? (
          <Notice
            text={t("train:exercise.history.moreError")}
            onRetry={p.onLoadMore}
            testID="exercise-history-more-error"
          />
        ) : undefined
      }
      renderItem={({ item }) => (
        <Workout
          workout={item}
          metrics={p.metrics}
          weightUnit={p.weightUnit}
          stacked={stacked}
          isOpening={p.openingId === item.id}
          onOpen={p.onOpenWorkout}
        />
      )}
    />
  );
}

/** Everything above the workouts. */
function Top(p: ExerciseHistoryPresenterProps) {
  const t = useT();
  const { chart, summary, digits } = p.view;
  return (
    <View gap={14} paddingBottom={6}>
      {p.exerciseName ? (
        <Text
          fontFamily="$display"
          fontWeight="700"
          fontSize={20}
          lineHeight={26}
          letterSpacing={-0.4}
          color="$text"
          accessibilityRole="header"
        >
          {p.exerciseName}
        </Text>
      ) : null}
      {p.saved ? (
        <Notice
          text={
            p.saved === "offline"
              ? t("train:exercise.history.savedOffline")
              : t("train:exercise.history.savedError")
          }
          onRetry={p.onRefresh}
          testID="exercise-history-saved"
        />
      ) : null}
      {p.status === "empty" ? null : (
        <>
          <View gap={4}>
            <Segmented
              options={HISTORY_RANGE_OPTIONS}
              value={p.range}
              onChange={(next) => p.onRangeChange(next as HistoryRange)}
              touch
              testID="exercise-history-range"
            />
            <Segmented
              options={p.metrics.map((m) => ({
                value: m,
                label: metricLabel(m),
              }))}
              value={p.metric}
              onChange={(next) => p.onMetricChange(next as ExerciseMetric)}
              touch
              testID="exercise-history-metric"
            />
          </View>
          <HistorySummary {...summary} testID="exercise-history-summary" />
          {chart ? (
            <View>
              <HistoryChart
                {...chart}
                unit={summary.unit}
                digits={digits}
                maxGapMs={BODY_MAX_GAP_MS}
                dotLone
                testID="exercise-history-graph"
              />
              {chart.emptyInRange ? (
                <View
                  position="absolute"
                  top={0}
                  left={0}
                  right={0}
                  bottom={20}
                  alignItems="center"
                  justifyContent="center"
                  pointerEvents="none"
                >
                  <NothingInRange range={p.range} />
                </View>
              ) : null}
            </View>
          ) : (
            <NothingInRange range={p.range} />
          )}
          <View testID="exercise-history-facts">
            {p.facts.map((f) => (
              <View
                key={f.key}
                flexDirection="row"
                flexWrap="wrap"
                justifyContent="space-between"
                alignItems="center"
                columnGap={12}
                paddingVertical={9}
                borderBottomWidth={1}
                borderColor="$border"
                accessible
                accessibilityLabel={`${f.label}, ${f.value}`}
                testID={`exercise-history-fact-${f.key}`}
              >
                <Text
                  flexShrink={1}
                  fontFamily="$body"
                  fontSize={14}
                  color="$text2"
                >
                  {f.label}
                </Text>
                <Text
                  fontFamily="$mono"
                  fontWeight="600"
                  fontSize={14}
                  color="$text"
                >
                  {f.value}
                </Text>
              </View>
            ))}
          </View>
        </>
      )}
    </View>
  );
}

function NothingInRange({ range }: { range: HistoryRange }) {
  const t = useT();
  return (
    <Text color="$text3" fontSize={12} testID="exercise-history-none-in-range">
      {t("train:history.nothingInRange", { span: HISTORY_RANGE_LAST[range] })}
    </Text>
  );
}

function Notice(p: { text: string; onRetry: () => void; testID: string }) {
  const t = useT();
  return (
    <View
      flexDirection="row"
      flexWrap="wrap"
      alignItems="center"
      justifyContent="space-between"
      columnGap={12}
      testID={p.testID}
    >
      <Text
        flexGrow={1}
        flexShrink={1}
        flexBasis={180}
        fontFamily="$body"
        fontSize={12}
        lineHeight={17}
        color="$text2"
      >
        {p.text}
      </Text>
      <Pressable
        onPress={p.onRetry}
        accessibilityRole="button"
        testID={`${p.testID}-retry`}
        style={{ minHeight: 44, minWidth: 44, justifyContent: "center" }}
      >
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={13}
          color="$primaryText"
        >
          {t("retry")}
        </Text>
      </Pressable>
    </View>
  );
}

const Workout = memo(function Workout({
  workout,
  metrics,
  weightUnit,
  stacked,
  isOpening,
  onOpen,
}: {
  workout: ExerciseWorkoutView;
  metrics: readonly ExerciseMetric[];
  weightUnit: WeightUnit;
  stacked: boolean;
  isOpening: boolean;
  onOpen: (id: string) => void;
}) {
  const { color } = usePalette();
  const t = useT();
  const open = () => onOpen(workout.id);
  return (
    // The whole workout opens it; a screen reader gets one button (the
    // heading) and can still read each set.
    <Pressable
      accessible={false}
      onPress={open}
      testID={`exercise-history-workout-${workout.id}`}
      style={{ paddingBottom: 10 }}
    >
      <Pressable
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={t("train:exercise.history.openWorkout", {
          name: workout.name,
          date: workout.date,
        })}
        accessibilityState={{ busy: isOpening }}
        testID={`exercise-history-open-${workout.id}`}
        style={{
          minHeight: 44,
          paddingTop: 12,
          paddingBottom: 6,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
        }}
      >
        <View flex={1}>
          <Text
            fontFamily="$display"
            fontWeight="600"
            fontSize={15}
            lineHeight={20}
            color="$text"
          >
            {workout.name}
          </Text>
          <Text fontFamily="$body" fontSize={12} lineHeight={16} color="$text3">
            {workout.date}
          </Text>
        </View>
        {isOpening ? (
          <LoadingSpinner size="sm" />
        ) : (
          <IconChevronR size={16} color={color.$text3} />
        )}
      </Pressable>
      {stacked ? null : (
        <SetLine isHeading>
          <Cell isFirst>{t("train:exercise.history.set")}</Cell>
          {metrics.map((m) => (
            <Cell key={m} unit={columnUnit(m, weightUnit)}>
              {metricLabel(m)}
            </Cell>
          ))}
        </SetLine>
      )}
      {workout.rows.map((row) =>
        stacked ? (
          <View
            key={row.id}
            paddingVertical={8}
            borderTopWidth={1}
            borderColor="$border"
            accessible
            accessibilityLabel={row.accessibilityLabel}
            testID={`exercise-history-set-${row.id}`}
          >
            <Text
              fontFamily="$body"
              fontWeight="600"
              fontSize={13}
              color="$text2"
            >
              {t("train:exercise.history.setNumber", { number: row.number })}
            </Text>
            {row.cells.map((c) =>
              c.full ? (
                <Text
                  key={c.metric}
                  fontFamily="$body"
                  fontSize={13}
                  color="$text"
                >
                  {c.full}
                </Text>
              ) : null,
            )}
          </View>
        ) : (
          <SetLine
            key={row.id}
            accessibilityLabel={row.accessibilityLabel}
            testID={`exercise-history-set-${row.id}`}
          >
            <Cell isFirst isValue>
              {String(row.number)}
            </Cell>
            {row.cells.map((c) => (
              <Cell key={c.metric} isValue>
                {c.short}
              </Cell>
            ))}
          </SetLine>
        ),
      )}
    </Pressable>
  );
});

function SetLine(p: {
  children: ReactNode;
  isHeading?: boolean;
  accessibilityLabel?: string;
  testID?: string;
}) {
  return (
    <View
      flexDirection="row"
      alignItems={p.isHeading ? "flex-start" : "center"}
      gap={6}
      paddingVertical={p.isHeading ? 4 : 8}
      borderTopWidth={p.isHeading ? 0 : 1}
      borderColor="$border"
      // Each set reads its own names and units, so the headings add nothing.
      accessible={!p.isHeading}
      accessibilityElementsHidden={p.isHeading}
      importantForAccessibility={p.isHeading ? "no-hide-descendants" : "yes"}
      accessibilityLabel={p.accessibilityLabel}
      testID={p.testID}
    >
      {p.children}
    </View>
  );
}

function Cell(p: {
  children: string;
  unit?: string | null;
  isFirst?: boolean;
  isValue?: boolean;
}) {
  return (
    <View
      flex={p.isFirst ? 0.6 : 1}
      alignItems={p.isFirst ? "flex-start" : "flex-end"}
    >
      <Text
        fontFamily={p.isValue ? "$mono" : "$body"}
        fontSize={p.isValue ? 13 : 11}
        color={p.isValue && !p.isFirst ? "$text" : "$text3"}
        // A long heading may wrap; a number never does.
        numberOfLines={p.isValue ? 1 : 2}
        textAlign={p.isFirst ? "left" : "right"}
      >
        {p.children}
      </Text>
      {p.unit ? (
        <Text fontFamily="$body" fontSize={10} color="$text3">
          {p.unit}
        </Text>
      ) : null}
    </View>
  );
}
