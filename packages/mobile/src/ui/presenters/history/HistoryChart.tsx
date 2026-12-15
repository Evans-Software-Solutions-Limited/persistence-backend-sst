import { useState } from "react";
import type { LayoutChangeEvent } from "react-native";
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from "react-native-svg";
import { Text, View } from "@tamagui/core";
import {
  areaPath,
  axisLabel,
  scaleX,
  scaleY,
  smoothPath,
  splitAtGaps,
  type Plot,
  type TimedValue,
  type XTick,
  type YDomain,
} from "@/domain/services/historyChart";
import { color } from "@/ui/theme/tokens";

export type HistoryBar = {
  from: number;
  to: number;
  value: number | null;
  highlight?: boolean;
};

export type HistoryChartProps = {
  /** Readings oldest first, for the line. */
  points?: readonly TimedValue[];
  /** Bars instead of a line (steps). */
  bars?: readonly HistoryBar[];
  /** The selected range: x runs from `start` to `end` by real date. */
  window: { start: number; end: number };
  /** The y axis: the same on every range. */
  domain: YDomain;
  unit: string;
  ticks: readonly XTick[];
  goal?: number | null;
  /** Dots on each reading (1M). */
  showDots?: boolean;
  /** Break the line across longer gaps. */
  maxGapMs?: number;
  accessibilityLabel: string;
  testID?: string;
};

export const HISTORY_CHART_HEIGHT = 188;
const X_AXIS = 20;
const TOP = 10;
const RIGHT = 10;
const GRID = "rgba(255,255,255,0.07)";
const BAR = "rgba(34,211,238,0.45)";
const LABEL_W = 64;

/**
 * The history chart shared by Weight, Body fat and Steps history: a y axis
 * with units at round steps and light gridlines, date ticks, readings at
 * their real date across the window, a smooth line with a soft fill (or
 * daily / weekly bars), dots and a goal line. Pure.
 */
export function HistoryChart(p: HistoryChartProps) {
  const [width, setWidth] = useState(320);
  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    if (w > 0 && w !== width) setWidth(w);
  };

  const labels = p.domain.ticks.map((v) => axisLabel(v, p.unit));
  const gutter = Math.max(...labels.map((l) => l.length), 1) * 6.5 + 10;
  const plot: Plot = {
    left: gutter,
    top: TOP,
    width: Math.max(1, width - gutter - RIGHT),
    height: HISTORY_CHART_HEIGHT - TOP - X_AXIS,
  };
  const x = (t: number) => scaleX(t, p.window.start, p.window.end, plot);
  const y = (v: number) => scaleY(v, p.domain, plot);
  const baseY = plot.top + plot.height;

  const visible = (p.points ?? []).filter(
    (pt) => pt.t >= p.window.start && pt.t <= p.window.end,
  );
  const runs = splitAtGaps(visible, p.maxGapMs ?? Infinity).map((run) =>
    run.map<[number, number]>((pt) => [x(pt.t), y(pt.value)]),
  );
  const last = runs.at(-1)?.at(-1);

  return (
    <View
      height={HISTORY_CHART_HEIGHT}
      onLayout={onLayout}
      accessible
      accessibilityRole="image"
      accessibilityLabel={p.accessibilityLabel}
      testID={p.testID ?? "history-chart"}
    >
      <Svg
        width={width}
        height={HISTORY_CHART_HEIGHT}
        viewBox={`0 0 ${width} ${HISTORY_CHART_HEIGHT}`}
      >
        <Defs>
          <LinearGradient id="historyFill" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color.$primary} stopOpacity={0.28} />
            <Stop offset="1" stopColor={color.$primary} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        {p.domain.ticks.map((v) => (
          <Line
            key={`grid-${v}`}
            x1={plot.left}
            x2={plot.left + plot.width}
            y1={y(v)}
            y2={y(v)}
            stroke={GRID}
            strokeWidth={1}
          />
        ))}
        {(p.bars ?? []).map((b) =>
          b.value != null && b.value > 0 ? (
            <Rect
              key={`bar-${b.from}`}
              testID="history-chart-bar"
              x={x(b.from) + 0.5}
              width={Math.max(1, x(b.to) - x(b.from) - 1)}
              y={y(b.value)}
              height={Math.max(1, baseY - y(b.value))}
              rx={1.5}
              fill={b.highlight ? color.$primary : BAR}
            />
          ) : null,
        )}
        {runs.map((run, i) =>
          run.length > 1 ? (
            <Path
              key={`area-${i}`}
              d={areaPath(run, baseY)}
              fill="url(#historyFill)"
            />
          ) : null,
        )}
        {runs.map((run, i) =>
          run.length > 1 ? (
            <Path
              key={`line-${i}`}
              testID="history-chart-line"
              d={smoothPath(run)}
              fill="none"
              stroke={color.$primary}
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null,
        )}
        {p.showDots
          ? runs
              .flat()
              .map(([cx, cy], i) => (
                <Circle
                  key={`dot-${i}`}
                  testID="history-chart-dot"
                  cx={cx}
                  cy={cy}
                  r={2.75}
                  fill={color.$primary}
                />
              ))
          : null}
        {last ? (
          <Circle
            testID="history-chart-latest"
            cx={last[0]}
            cy={last[1]}
            r={4.5}
            fill={color.$primary}
            stroke={color.$bg}
            strokeWidth={2}
          />
        ) : null}
        {p.goal != null &&
        p.goal >= p.domain.min &&
        p.goal <= p.domain.max ? (
          <Line
            testID="history-chart-goal"
            x1={plot.left}
            x2={plot.left + plot.width}
            y1={y(p.goal)}
            y2={y(p.goal)}
            stroke={color.$text3}
            strokeWidth={1}
            strokeDasharray="4 4"
          />
        ) : null}
      </Svg>

      {p.domain.ticks.map((v, i) => (
        <Text
          key={`y-${v}`}
          position="absolute"
          left={0}
          width={gutter - 8}
          top={y(v) - 7}
          textAlign="right"
          fontFamily="$mono"
          fontSize={10}
          lineHeight={14}
          color="$text3"
          testID="history-chart-y-label"
        >
          {labels[i]}
        </Text>
      ))}
      {p.ticks.map((tick) => {
        const cx = x(tick.t);
        const left = Math.min(
          Math.max(cx - LABEL_W / 2, plot.left - 4),
          width - LABEL_W,
        );
        return (
          <Text
            key={`x-${tick.t}`}
            position="absolute"
            left={left}
            width={LABEL_W}
            bottom={0}
            textAlign={
              left > cx - LABEL_W / 2
                ? "left"
                : left < cx - LABEL_W / 2
                  ? "right"
                  : "center"
            }
            fontSize={10}
            lineHeight={14}
            color="$text3"
            testID="history-chart-x-label"
          >
            {tick.label}
          </Text>
        );
      })}
      {p.goal != null &&
      p.goal >= p.domain.min &&
      p.goal <= p.domain.max ? (
        <Text
          position="absolute"
          right={RIGHT}
          top={y(p.goal) - 15}
          fontSize={10}
          lineHeight={14}
          color="$text3"
          testID="history-chart-goal-label"
        >
          {`Goal ${axisLabel(p.goal, p.unit)}`}
        </Text>
      ) : null}
    </View>
  );
}
