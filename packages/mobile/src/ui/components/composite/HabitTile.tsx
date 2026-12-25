import { Text, View } from "@tamagui/core";
import { Pressable } from "react-native";

import { toneTokens, useToneColours } from "../foundation/tones";
import { IconCheck, IconPlus } from "../icons";
import { useT as useText } from "../../hooks/useT";
import { themed, usePalette } from "../../theme/ColourMode";

/**
 * <HabitTile> — 36x36 daily-check cell.
 * Used by Home HabitsGrid + Progress habits surface.
 * Source: home.jsx:227 (within HabitsGrid).
 * Implements 01-design-system/design.md § Composite primitives #9.
 *
 * The 44pt touch target is achieved by the parent grid row padding when
 * interactive (per design.md note); the cell itself is 36x36.
 */

export type HabitState = "done" | "today" | "missed" | "locked";
export type HabitTone = "primary" | "gold" | "trainer" | "ember" | "success";

export type HabitTileProps = {
  state: HabitState;
  tone: HabitTone;
  label?: string;
  /** Today's cell: once done, it keeps a thin ring in its tone. */
  current?: boolean;
  /** How many times it was done that day: two or more show in the tick's place. */
  count?: number;
  /** A plus in place of the tick (or of an empty cell): tap to log more. */
  plus?: boolean;
  /** Cell edge in pt. Default 36; the Home grid passes a denser size to match
   *  the prototype's tiny-square grid (home.jsx HabitsGrid ≈ 18). */
  size?: number;
  onPress?: () => void;
  testID?: string;
  accessibilityLabel?: string;
};

const DEFAULT_SIZE = 36;
/** Today's open cell: a faint wash of the habit's colour (canvas H2). */
const useTodayFill = themed(
  ({ color, wash }): Record<HabitTone, string> => ({
    primary: color.$primaryDim,
    gold: color.$goldDim,
    trainer: wash("accentTrainer", 0.16),
    ember: color.$emberDim,
    success: color.$successDim,
  }),
);

export function habitTilePressStyle({ pressed }: { pressed: boolean }) {
  return { opacity: pressed ? 0.7 : 1 };
}

export function HabitTile({
  state,
  tone,
  label,
  current = false,
  count = 1,
  plus = false,
  size = DEFAULT_SIZE,
  onPress,
  testID,
  accessibilityLabel,
}: HabitTileProps) {
  const text = useText();
  const t = toneTokens(tone);
  const { color, isDark } = usePalette();
  const todayFill = useTodayFill();
  const toneText = useToneColours()[tone].text;
  /** The tick on a filled cell (canvas H2). */
  const ink = color.$ink;

  // Scale the radius + check glyph to the cell so a dense (≈18pt) grid keeps
  // proportions; keep the effective touch target ≥44pt via hitSlop.
  const radius = size >= 32 ? 10 : Math.max(4, Math.round(size / 3.5));
  const iconSize = size <= 24 ? 12 : 16;
  const slop = Math.max(4, Math.ceil((44 - size) / 2));

  // Per-state visual contract.
  const isDone = state === "done";
  const isToday = state === "today";
  const isLocked = state === "locked";

  const backgroundColor = isDone
    ? t.base
    : isToday
      ? todayFill[tone]
      : isLocked
        ? "transparent"
        : "$surface3";
  const borderColor = isToday ? t.line : isLocked ? "$text4" : "transparent";
  const borderWidth = isToday ? 1.5 : isLocked ? 1 : 0;

  // Locked tiles are never interactive regardless of onPress.
  const interactive = Boolean(onPress) && !isLocked;

  const cell = (
    <View
      width={size}
      height={size}
      borderRadius={radius}
      alignItems="center"
      justifyContent="center"
      backgroundColor={backgroundColor}
      borderColor={borderColor}
      borderWidth={borderWidth}
      // In light a filled cell needs an edge to show on white.
      {...(isDone && !isDark
        ? {
            outlineStyle: "solid",
            outlineWidth: 1,
            outlineOffset: -1,
            outlineColor: t.edge,
          }
        : null)}
      testID={testID ? `${testID}-cell` : undefined}
    >
      {isDone && current ? (
        <View
          position="absolute"
          top={-1.5}
          left={-1.5}
          right={-1.5}
          bottom={-1.5}
          borderRadius={radius + 1.5}
          borderWidth={1.5}
          borderColor={t.line}
          pointerEvents="none"
          testID={testID ? `${testID}-ring` : undefined}
        />
      ) : null}
      {plus ? (
        <IconPlus
          size={iconSize}
          strokeWidth={size <= 24 ? 3 : 2}
          // An icon takes a colour, not a theme token.
          color={isDone ? ink : toneText}
          testID={testID ? `${testID}-plus` : undefined}
        />
      ) : isDone && count > 1 ? (
        <Text
          fontFamily="$mono"
          fontWeight="600"
          // Two digits still fit the dense grid's cell, larger text included.
          fontSize={count > 9 ? iconSize - 1 : iconSize + 1}
          lineHeight={iconSize + 3}
          maxFontSizeMultiplier={1.2}
          color={ink}
          testID={testID ? `${testID}-count` : undefined}
        >
          {count}
        </Text>
      ) : isDone ? (
        <IconCheck
          size={iconSize}
          strokeWidth={size <= 24 ? 3 : 2}
          color={ink}
        />
      ) : null}
    </View>
  );

  const a11yLabel =
    accessibilityLabel ??
    text("train:home.habitTile.label", {
      label: label ?? text("train:home.habitTile.habit"),
      state: text(`train:home.habitTile.${state}`),
    });

  if (!interactive) {
    return (
      <View
        testID={testID}
        accessibilityLabel={a11yLabel}
        accessibilityState={{ disabled: isLocked }}
      >
        {cell}
      </View>
    );
  }

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={a11yLabel}
      accessibilityState={{ selected: isDone }}
      // Slop expands the visual cell to a ≥44pt effective touch target — more
      // slop the smaller the cell (a dense 18pt grid still taps comfortably).
      hitSlop={slop}
      style={habitTilePressStyle}
    >
      {cell}
    </Pressable>
  );
}
