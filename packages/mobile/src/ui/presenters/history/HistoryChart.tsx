import { useCallback, useMemo, useRef, useState } from "react";
import type { AccessibilityActionEvent, LayoutChangeEvent } from "react-native";
import * as Haptics from "expo-haptics";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { runOnJS } from "react-native-reanimated";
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
  chartTargets,
  chartTooltip,
  nearestIndex,
  scaleX,
  scaleY,
  smoothPath,
  splitAtGaps,
  stepIndex,
  tooltipLeft,
  type Plot,
  type TimedValue,
  type XTick,
  type YDomain,
} from "@/domain/services/historyChart";
import { usePalette } from "@/ui/theme/ColourMode";
import { useT } from "@/ui/hooks/useT";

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
  /** Decimals in the press-and-hold card (1). Steps are always whole. */
  digits?: number;
  ticks: readonly XTick[];
  goal?: number | null;
  /** Dots on each reading (1M). */
  showDots?: boolean;
  /** A dot on a reading alone between two breaks, which has no line. */
  dotLone?: boolean;
  /** Break the line across longer gaps. */
  maxGapMs?: number;
  accessibilityLabel: string;
  testID?: string;
};

export const HISTORY_CHART_HEIGHT = 188;
const X_AXIS = 20;
const TOP = 10;
const RIGHT = 10;
const LABEL_W = 64;
const TOOLTIP_W = 140;
/** Hold this long before a drag scrubs, so a scroll or swipe still works. */
export const SCRUB_HOLD_MS = 250;

/**
 * The history chart shared by Weight, Body fat and Steps history: a y axis
 * with units at round steps and light gridlines, date ticks, readings at
 * their real date across the window, a smooth line with a soft fill (or
 * daily / weekly bars), dots and a goal line.
 *
 * Brad, 15 Dec: press and hold, then slide, to read a point: the reading
 * (or bar) nearest the finger gets a guide line, a highlighted dot or bar
 * and a card with its value and date; letting go hides it. The selection is
 * local UI state; the maths lives in `historyChart.ts`.
 */
export function HistoryChart(p: HistoryChartProps) {
  const t = useT();
  const { color, line, edge, pick } = usePalette();
  const grid = line(0.07);
  const bar = edge("primary", 0.45);
  // A point is cut out of the line by a ring in the colour behind it.
  const ring = pick(color.$bg, color.$cardRaised);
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
  const x = (at: number) => scaleX(at, p.window.start, p.window.end, plot);
  const y = (v: number) => scaleY(v, p.domain, plot);
  const baseY = plot.top + plot.height;

  const visible = (p.points ?? []).filter(
    (pt) => pt.t >= p.window.start && pt.t <= p.window.end,
  );
  const runs = splitAtGaps(visible, p.maxGapMs ?? Infinity).map((run) =>
    run.map<[number, number]>((pt) => [x(pt.t), y(pt.value)]),
  );
  const last = runs.at(-1)?.at(-1);

  const targets = chartTargets(p.points, p.bars, p.window);
  const targetXs = targets.map((tg) => x(tg.t));
  const [selected, setSelected] = useState<number | null>(null);
  const selectedRef = useRef<number | null>(null);
  const select = (i: number | null) => {
    if (i === selectedRef.current) return;
    selectedRef.current = i;
    if (i != null) void Haptics.selectionAsync();
    setSelected(i);
  };
  // The gesture is built once; it calls through to this render's geometry.
  const scrubRef = useRef<(fingerX: number) => void>(() => undefined);
  scrubRef.current = (fingerX) => select(nearestIndex(targetXs, fingerX));
  const onScrub = useCallback((fingerX: number) => {
    scrubRef.current(fingerX);
  }, []);
  const onRelease = useCallback(() => {
    selectedRef.current = null;
    setSelected(null);
  }, []);
  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .activateAfterLongPress(SCRUB_HOLD_MS)
        .onStart((e: { x: number }) => {
          "worklet";
          runOnJS(onScrub)(e.x);
        })
        .onUpdate((e: { x: number }) => {
          "worklet";
          runOnJS(onScrub)(e.x);
        })
        .onFinalize(() => {
          "worklet";
          runOnJS(onRelease)();
        }),
    [onScrub, onRelease],
  );

  const target = selected != null ? targets[selected] : undefined;
  const tip = target ? chartTooltip(target, p.unit, p.digits) : null;
  const tipX = target ? x(target.t) : 0;
  const onAccessibilityAction = (e: AccessibilityActionEvent) => {
    const name = e.nativeEvent.actionName;
    if (name === "next" || name === "previous")
      select(
        stepIndex(
          selectedRef.current,
          name === "next" ? 1 : -1,
          targets.length,
        ),
      );
  };

  return (
    <GestureDetector gesture={gesture}>
      <View
        height={HISTORY_CHART_HEIGHT}
        onLayout={onLayout}
        accessible
        accessibilityRole="image"
        accessibilityLabel={p.accessibilityLabel}
        accessibilityValue={
          tip ? { text: `${tip.value}, ${tip.date}` } : undefined
        }
        accessibilityActions={
          targets.length
            ? [
                {
                  name: "previous",
                  label: t("train:history.previousReading"),
                },
                { name: "next", label: t("train:history.nextReading") },
              ]
            : undefined
        }
        onAccessibilityAction={onAccessibilityAction}
        testID={p.testID ?? "history-chart"}
      >
        <Svg
          width={width}
          height={HISTORY_CHART_HEIGHT}
          viewBox={`0 0 ${width} ${HISTORY_CHART_HEIGHT}`}
        >
          <Defs>
            <LinearGradient id="historyFill" x1="0" y1="0" x2="0" y2="1">
              <Stop
                offset="0"
                stopColor={color.$primaryLine}
                stopOpacity={0.28}
              />
              <Stop offset="1" stopColor={color.$primaryLine} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          {p.domain.ticks.map((v) => (
            <Line
              key={`grid-${v}`}
              x1={plot.left}
              x2={plot.left + plot.width}
              y1={y(v)}
              y2={y(v)}
              stroke={grid}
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
                fill={b.highlight ? color.$primaryLine : bar}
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
                stroke={color.$primaryLine}
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : null,
          )}
          {runs
            .filter((run) => p.showDots || (p.dotLone && run.length === 1))
            .flat()
            .map(([cx, cy], i) => (
              <Circle
                key={`dot-${i}`}
                testID="history-chart-dot"
                cx={cx}
                cy={cy}
                r={2.75}
                fill={color.$primaryLine}
              />
            ))}
          {last ? (
            <Circle
              testID="history-chart-latest"
              cx={last[0]}
              cy={last[1]}
              r={4.5}
              fill={color.$primaryLine}
              stroke={ring}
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
          {target ? (
            <Line
              testID="history-chart-guide"
              x1={tipX}
              x2={tipX}
              y1={plot.top}
              y2={baseY}
              stroke={color.$text3}
              strokeWidth={1}
            />
          ) : null}
          {target?.from != null && target.to != null ? (
            <Rect
              testID="history-chart-selected-bar"
              x={x(target.from) + 0.5}
              width={Math.max(1, x(target.to) - x(target.from) - 1)}
              y={y(target.value)}
              height={Math.max(1, baseY - y(target.value))}
              rx={1.5}
              fill={color.$primaryBright}
            />
          ) : target ? (
            <Circle
              testID="history-chart-selected"
              cx={tipX}
              cy={y(target.value)}
              r={5.5}
              fill={color.$primaryBright}
              stroke={ring}
              strokeWidth={2}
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
        {p.goal != null && p.goal >= p.domain.min && p.goal <= p.domain.max ? (
          <Text
            position="absolute"
            right={RIGHT}
            top={y(p.goal) - 15}
            fontSize={10}
            lineHeight={14}
            color="$text3"
            testID="history-chart-goal-label"
          >
            {t("train:history.goalLine", {
              value: axisLabel(p.goal, p.unit),
            })}
          </Text>
        ) : null}
        {tip ? (
          <View
            position="absolute"
            top={2}
            left={tooltipLeft(tipX, TOOLTIP_W, { min: 0, max: width })}
            width={TOOLTIP_W}
            paddingHorizontal={10}
            paddingVertical={7}
            borderRadius={10}
            borderWidth={1}
            borderColor="$border2"
            backgroundColor="$surface3"
            pointerEvents="none"
            testID="history-chart-tooltip"
          >
            <Text
              alignSelf="flex-end"
              fontSize={10}
              lineHeight={13}
              color="$text3"
              testID="history-chart-tooltip-date"
            >
              {tip.date}
            </Text>
            <Text
              fontFamily="$mono"
              fontSize={15}
              lineHeight={20}
              fontWeight="600"
              color="$text"
              testID="history-chart-tooltip-value"
            >
              {tip.value}
            </Text>
            {tip.note ? (
              <Text fontSize={10} lineHeight={13} color="$text3">
                {tip.note}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>
    </GestureDetector>
  );
}
