import { notSharedLine } from "@/domain/models/coachSharing";
import type { ReactNode } from "react";
import { Pressable } from "react-native";
import Svg, { Circle, Line, Path, Text as SvgText } from "react-native-svg";
import { Text, View } from "@tamagui/core";
import {
  BODY_CHART,
  type BodyHeroView,
  type MeasureRowView,
} from "@/domain/services/coachClientBody.service";
import { useT } from "@/ui/hooks/useT";
import { buttonHeight } from "@/shared/utils/fitWord";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * PER-213: the coach's iPhone client Body tab (C3.5b). The hero weight and
 * its "+0.4 · on pace" pill, the weight line to the goal's dashed target,
 * the measurements table (Measure, Now, Week, Start) and "Log weight for
 * Sam". Pure: the container reads and routes.
 */

/** Each part's state, from its read. */
export type BodyPart<T> =
  | { kind: "loading" }
  | { kind: "error"; onRetry: () => void }
  | { kind: "ready"; data: T };

export type ClientBodyTabProps = {
  clientFirst: string;
  /** Null with no weigh-in yet. */
  hero: BodyPart<BodyHeroView | null>;
  rows: BodyPart<MeasureRowView[]>;
  /**
   * The server refused the reads (coaching ended, not this coach's
   * client): no body data and no Log weight.
   */
  refused: boolean;
  /**
   * PER-193: the client hasn't shared Weight and body with this coach
   * (PER-212): "Not shared", and no Log weight.
   */
  notShared?: boolean;
  onLogWeight: () => void;
};

function Line1(p: { children: ReactNode; testID: string }) {
  return (
    <Text
      fontFamily="$body"
      fontSize={13}
      lineHeight={18}
      color="$text3"
      paddingVertical={12}
      testID={p.testID}
    >
      {p.children}
    </Text>
  );
}

function ErrorLine(p: { text: string; onRetry: () => void; testID: string }) {
  const t = useT();
  return (
    <View
      flexDirection="row"
      alignItems="center"
      gap={8}
      paddingVertical={12}
      testID={p.testID}
    >
      <Text flex={1} fontFamily="$body" fontSize={13} color="$text3">
        {p.text}
      </Text>
      <Pressable
        onPress={p.onRetry}
        accessibilityRole="button"
        hitSlop={12}
        testID={`${p.testID}-retry`}
      >
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={12.5}
          color="$accentTrainerText"
        >
          {t("retry")}
        </Text>
      </Pressable>
    </View>
  );
}

/** C3.5b: 44pt mono weight, unit, and the pill on the right. */
function Hero(p: { view: BodyHeroView }) {
  const { wash } = usePalette();
  const v = p.view;
  return (
    <View
      flexDirection="row"
      alignItems="flex-end"
      gap={8}
      paddingTop={12}
      paddingBottom={4}
      testID="body-hero"
    >
      <Text
        fontFamily="$mono"
        fontWeight="700"
        fontSize={44}
        lineHeight={46}
        letterSpacing={-2}
        color="$text"
        accessibilityLabel={`${v.weight} ${v.unit}`}
        testID="body-hero-weight"
      >
        {v.weight}
      </Text>
      <Text
        fontFamily="$body"
        fontWeight="500"
        fontSize={14}
        color="$text3"
        paddingBottom={6}
        testID="body-hero-unit"
      >
        {v.unit}
      </Text>
      <View flex={1} />
      {v.pill ? (
        <View
          height={22}
          paddingHorizontal={8}
          borderRadius={9999}
          alignSelf="center"
          backgroundColor={
            v.pill.tone === "ok" ? wash("success", 0.12) : wash("warning", 0.12)
          }
          justifyContent="center"
          testID={`body-hero-pill-${v.pill.tone}`}
        >
          <Text
            fontFamily="$body"
            fontWeight="600"
            fontSize={11}
            color={v.pill.tone === "ok" ? "$successText" : "$warningText"}
          >
            {v.pill.text}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** C3.5b: the cyan weight line, its last point and the dashed target. */
function Chart(p: { chart: NonNullable<BodyHeroView["chart"]> }) {
  const { color } = usePalette();
  const c = p.chart;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={c.label}
      testID="body-chart"
    >
      <Svg
        width="100%"
        height={BODY_CHART.height}
        viewBox={`0 0 ${BODY_CHART.width} ${BODY_CHART.height}`}
      >
        {c.targetY != null ? (
          <>
            <Line
              x1={0}
              x2={BODY_CHART.width}
              y1={c.targetY}
              y2={c.targetY}
              stroke={color.$accentTrainerLine}
              strokeDasharray="3 3"
              testID="body-chart-target"
            />
            <SvgText
              x={BODY_CHART.width - 2}
              y={Math.max(c.targetY - 4, 8)}
              textAnchor="end"
              fontSize={9.5}
              fill={color.$accentTrainerBright}
            >
              {c.targetLabel}
            </SvgText>
          </>
        ) : null}
        <Path
          d={c.path}
          fill="none"
          stroke={color.$primaryLine}
          strokeWidth={2}
          strokeLinejoin="round"
        />
        <Circle cx={c.last.x} cy={c.last.y} r={4} fill={color.$primaryLine} />
        <SvgText x={4} y={94} fontSize={9.5} fill={color.$text3}>
          {c.from}
        </SvgText>
        <SvgText
          x={BODY_CHART.width - 4}
          y={94}
          textAnchor="end"
          fontSize={9.5}
          fill={color.$text3}
        >
          {c.to}
        </SvgText>
      </Svg>
    </View>
  );
}

/** The canvas grid: 1.2fr 1fr .7fr .7fr. */
const COLS = [1.2, 1, 0.7, 0.7] as const;

function HeadCell(p: { flex: number; children: string }) {
  return (
    <Text
      flex={p.flex}
      fontFamily="$body"
      fontWeight="600"
      fontSize={9.5}
      letterSpacing={2.2}
      textTransform="uppercase"
      color="$text3"
    >
      {p.children}
    </Text>
  );
}

/** C3.5b: Measure, Now, Week, Start; Week green when it went up. */
function Table(p: { rows: MeasureRowView[] }) {
  const t = useT();
  return (
    <View testID="body-table">
      <View flexDirection="row" paddingVertical={4}>
        <HeadCell flex={COLS[0]}>{t("coach:bodyTab.measure")}</HeadCell>
        <HeadCell flex={COLS[1]}>{t("coach:bodyTab.now")}</HeadCell>
        <HeadCell flex={COLS[2]}>{t("coach:bodyTab.week")}</HeadCell>
        <HeadCell flex={COLS[3]}>{t("coach:bodyTab.start")}</HeadCell>
      </View>
      {p.rows.map((r) => (
        <View
          key={r.key}
          flexDirection="row"
          alignItems="center"
          paddingVertical={9}
          borderBottomWidth={1}
          borderBottomColor="$border"
          accessible
          accessibilityLabel={t("coach:bodyTab.row", {
            label: r.label,
            now: r.now,
            week: r.week,
            start: r.start,
          })}
          testID={`body-row-${r.key}`}
        >
          <Text flex={COLS[0]} fontFamily="$body" fontSize={13} color="$text2">
            {r.label}
          </Text>
          <Text
            flex={COLS[1]}
            fontFamily="$mono"
            fontWeight="600"
            fontSize={13}
            color="$text"
            numberOfLines={1}
            testID={`body-row-${r.key}-now`}
          >
            {r.now}
          </Text>
          <Text
            flex={COLS[2]}
            fontFamily="$mono"
            fontSize={13}
            color={r.weekTone === "up" ? "$successText" : "$text3"}
            testID={`body-row-${r.key}-week-${r.weekTone}`}
          >
            {r.week}
          </Text>
          <Text
            flex={COLS[3]}
            fontFamily="$mono"
            fontSize={13}
            color="$text3"
            testID={`body-row-${r.key}-start`}
          >
            {r.start}
          </Text>
        </View>
      ))}
    </View>
  );
}

export function ClientBodyTabPresenter(p: ClientBodyTabProps) {
  const t = useT();
  if (p.notShared) {
    return (
      <View paddingHorizontal={20} testID="client-body-tab">
        <Line1 testID="body-not-shared">{notSharedLine(p.clientFirst)}</Line1>
      </View>
    );
  }
  if (p.refused) {
    return (
      <View paddingHorizontal={20} testID="client-body-tab">
        <Line1 testID="body-refused">
          {t("coach:bodyTab.denied", { name: p.clientFirst })}
        </Line1>
      </View>
    );
  }
  const { hero, rows } = p;
  return (
    <View paddingHorizontal={20} testID="client-body-tab">
      {hero.kind === "loading" ? (
        <Line1 testID="body-hero-loading">{t("loadingEllipsis")}</Line1>
      ) : hero.kind === "error" ? (
        <ErrorLine
          text={t("coach:bodyTab.weightFailed")}
          onRetry={hero.onRetry}
          testID="body-hero-error"
        />
      ) : hero.data == null ? (
        <Line1 testID="body-hero-empty">
          {t("coach:bodyTab.noWeight", { name: p.clientFirst })}
        </Line1>
      ) : (
        <>
          <Hero view={hero.data} />
          {hero.data.chart ? <Chart chart={hero.data.chart} /> : null}
        </>
      )}

      {rows.kind === "loading" ? (
        hero.kind === "loading" ? null : (
          <Line1 testID="body-table-loading">{t("loadingEllipsis")}</Line1>
        )
      ) : rows.kind === "error" ? (
        <ErrorLine
          text={t("coach:bodyTab.measurementsFailed")}
          onRetry={rows.onRetry}
          testID="body-table-error"
        />
      ) : rows.data.length === 0 ? (
        <Line1 testID="body-table-empty">
          {t("coach:bodyTab.noMeasurements", { name: p.clientFirst })}
        </Line1>
      ) : (
        <Table rows={rows.data} />
      )}

      <View marginTop={12}>
        <Pressable
          onPress={p.onLogWeight}
          accessibilityRole="button"
          testID="body-log-weight"
        >
          <View
            {...buttonHeight(44)}
            borderRadius={14}
            backgroundColor="$accentTrainer"
            outlineStyle="solid"
            outlineWidth={1}
            outlineColor="$accentTrainerEdge"
            outlineOffset={-1}
            alignItems="center"
            justifyContent="center"
          >
            <Text
              fontFamily="$body"
              fontWeight="600"
              fontSize={14}
              color="$accentTrainerInk"
            >
              {t("coach:bodyTab.log", { name: p.clientFirst })}
            </Text>
          </View>
        </Pressable>
      </View>
    </View>
  );
}
