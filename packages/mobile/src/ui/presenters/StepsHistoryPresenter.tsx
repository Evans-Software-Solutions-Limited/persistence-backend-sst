import { ScrollView } from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { Text, View } from "@tamagui/core";
import { HistoryChart } from "./history/HistoryChart";
import { HistoryList } from "./history/HistoryList";
import { HistorySummary } from "./history/HistorySummary";
import type { HistoryScreenView } from "./history/historyViews";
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
  HISTORY_RANGE_OPTIONS,
  HISTORY_RANGE_SPAN,
  type HistoryRange,
} from "@/domain/services/historyChart";
import type { StepsHistoryStatus } from "@/ui/hooks/useStepsHistory";

export type StepsHistoryPresenterProps = {
  range: HistoryRange;
  status: StepsHistoryStatus;
  /** The selected range's summary, chart and rows. */
  view: HistoryScreenView;
  /** Any steps at all in the 12 months read. */
  hasAny: boolean;
  onRangeChange: (range: HistoryRange) => void;
  onBack: () => void;
  onRetry: () => void;
  onConnect: () => void;
};

/**
 * Steps history, opened from the You page Steps tile. Same frame, ranges,
 * chart, summary and list as the Weight / Body fat history pages; daily bars
 * on 1M and weekly averages on 3M / 12M instead of a line. Pure.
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
              options={HISTORY_RANGE_OPTIONS}
              value={p.range}
              onChange={(next) => p.onRangeChange(next as HistoryRange)}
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

  return (
    <ScrollView
      testID="steps-history-scroll"
      contentContainerStyle={{
        paddingHorizontal: 16,
        paddingBottom: p.bottomInset + 24,
        gap: 14,
      }}
    >
      {p.hasAny && p.view.chart ? (
        <>
          <Card pad={16} radius={16} testID="steps-history-chart">
            <HistorySummary {...p.view.summary} testID="steps-history-summary" />
            <View marginTop={14}>
              <HistoryChart
                {...p.view.chart}
                unit="steps"
                testID="steps-history-graph"
              />
              {p.view.chart.emptyInRange ? (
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
                    No steps in the last{" "}
                    {HISTORY_RANGE_SPAN[p.range].replace(/^a /, "")}
                  </Text>
                </View>
              ) : null}
            </View>
          </Card>
          {p.view.sections.length ? (
            <HistoryList
              sections={p.view.sections}
              testID="steps-history-list"
              rowTestID={(row) => `steps-history-row-${row.key}`}
            />
          ) : null}
        </>
      ) : (
        <EmptyState
          title="No steps yet"
          description="Health has no steps for the last 12 months."
          testID="steps-history-empty"
        />
      )}
    </ScrollView>
  );
}
