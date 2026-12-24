import { ScreenShell } from "@/ui/components/ScreenShell";
import { RefreshControl, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { clearHomeIndicator } from "@/ui/components/foundation/clearHomeIndicator";
import { Text, View } from "@tamagui/core";
import { Btn, Card, Segmented } from "@/ui/components/foundation";
import { EmptyState, ErrorState, PLogoDrawLoader } from "@/ui/components";
import { IconPlus } from "@/ui/components/icons";
import {
  HISTORY_RANGE_OPTIONS,
  HISTORY_RANGE_LAST,
  type HistoryRange,
} from "@/domain/services/historyChart";
import type { ApiError } from "@/shared/errors";
import { HistoryChart } from "./history/HistoryChart";
import { HistoryList } from "./history/HistoryList";
import { HistorySummary } from "./history/HistorySummary";
import {
  BODY_MAX_GAP_MS,
  type BodyHistoryMetric,
  type HistoryScreenView,
} from "./history/historyViews";
import { useT } from "@/ui/hooks/useT";

export { prepareMetricHistory } from "./history/historyViews";

export type BodyHistoryPresenterProps = {
  metric?: BodyHistoryMetric;
  range: HistoryRange;
  /** The selected range's summary, chart and rows. */
  view: HistoryScreenView;
  /** Any entries at all (any range). */
  hasEntries: boolean;
  isLoading: boolean;
  isRefreshing: boolean;
  error: ApiError | null;
  onRangeChange: (range: HistoryRange) => void;
  onBack: () => void;
  onRefresh: () => void;
  onLog?: () => void;
};

/** Separate Weight / Body Fat history pages backed by the shared measurement read. */
export function BodyHistoryPresenter({
  metric = "weight",
  range,
  view,
  hasEntries,
  isLoading,
  isRefreshing,
  error,
  onRangeChange,
  onBack,
  onRefresh,
  onLog = () => {},
}: BodyHistoryPresenterProps) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const title =
    metric === "weight"
      ? t("train:history.weightTitle")
      : t("train:history.bodyFatTitle");
  const metricName =
    metric === "weight"
      ? t("train:history.weightLower")
      : t("train:history.bodyFatLower");

  return (
    <View flex={1} testID={`${metric}-history-screen`}>
      <ScreenShell template="pushed" title={title} onBack={onBack}>
        {isLoading && !hasEntries ? (
          <View
            flex={1}
            alignItems="center"
            justifyContent="center"
            testID="body-history-loader"
          >
            <PLogoDrawLoader />
          </View>
        ) : error && !hasEntries ? (
          <View flex={1} testID="body-history-error">
            <ErrorState
              message={t("train:history.loadError", { metric: metricName })}
              onRetry={onRefresh}
            />
          </View>
        ) : (
          <ScrollView
            contentContainerStyle={{ padding: 16, paddingBottom: 100, gap: 14 }}
            refreshControl={
              <RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} />
            }
          >
            <Segmented
              options={HISTORY_RANGE_OPTIONS}
              value={range}
              onChange={(next) => onRangeChange(next as HistoryRange)}
              full
              testID="body-history-range"
            />

            {!hasEntries ? (
              <EmptyState
                title={t("train:history.emptyTitle", { metric: metricName })}
                description={t("train:history.emptyBody", {
                  metric: metricName,
                })}
                testID="body-history-empty"
              />
            ) : (
              <>
                <Card pad={16} radius={16} testID="body-history-chart">
                  <HistorySummary
                    {...view.summary}
                    testID="body-history-summary"
                  />
                  {view.chart ? (
                    <View marginTop={14}>
                      <HistoryChart
                        {...view.chart}
                        unit={view.summary.unit}
                        maxGapMs={BODY_MAX_GAP_MS}
                        testID="body-history-graph"
                      />
                      {view.chart.emptyInRange ? (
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
                          <Text color="$text3" fontSize={12}>
                            {t("train:history.nothingInRange", {
                              span: HISTORY_RANGE_LAST[range],
                            })}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                </Card>

                {view.sections.length ? (
                  <HistoryList
                    sections={view.sections}
                    testID="body-history-list"
                    rowTestID={(row) => `body-history-row-${row.key}`}
                  />
                ) : null}
              </>
            )}
          </ScrollView>
        )}
        {!isLoading || hasEntries ? (
          <View
            testID={`${metric}-history-footer`}
            paddingHorizontal={16}
            paddingTop={10}
            paddingBottom={clearHomeIndicator(14, insets.bottom)}
            backgroundColor="$bg"
            borderTopWidth={1}
            borderColor="$border"
          >
            <Btn
              full
              icon={<IconPlus size={17} />}
              onPress={onLog}
              testID={`log-${metric}-button`}
            >
              {metric === "weight"
                ? t("train:history.logWeight")
                : t("train:history.logBodyFat")}
            </Btn>
          </View>
        ) : null}
      </ScreenShell>
    </View>
  );
}
