import { Text, View } from "@tamagui/core";
import type { ComponentType } from "react";
import { Fragment, useEffect, useState } from "react";
import {
  type LayoutChangeEvent,
  Pressable,
  useWindowDimensions,
} from "react-native";
import Animated, {
  Easing,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { useReducedMotionGate } from "@/ui/hooks/useReducedMotionGate";
import { TAB_BAR_CONTENT_HEIGHT } from "@/ui/navigation/tabBarGeometry";
import { useT } from "@/ui/hooks/useT";
import { themed, usePalette } from "@/ui/theme/ColourMode";

/**
 * <TabBar> — bottom tab bar, accent recolours the active state.
 *
 * PER-242 (canvas FINAL · Athlete / Coach): four tabs sit either side of a
 * curved dip in the bar's top edge, and a pill on the bottom edge says which
 * mode you are in (ATHLETE cyan, COACH violet). With any other number of tabs
 * the top edge is straight, because a middle tab would sit in the dip.
 *
 * Ports ~/Downloads/handoff/design-source/tab-bar.jsx:4-83.
 * Implements 01-design-system/design.md § Foundation primitives #10 +
 * STORY-003 AC 3.8.
 *
 * Revised 2026-05-31 (14-navigation Phase 14.6, T-14.6.2): the active-tab
 * accent (pill + label + icon) now ANIMATES between $primary (athlete) and
 * $accentTrainer (coach) over 200ms (cubic-bezier 0.2,0.7,0.2,1) when `mode`
 * changes, rather than swapping instantly. Honours the OS reduce-motion
 * setting (jumps to the final colour). See
 * 01-design-system/design.md § "10. <TabBar>" Revised 2026-05-31.
 */

/** Minimal shape of a Lucide icon component (size/color/strokeWidth props). */
export type TabBarIcon = ComponentType<{
  size?: number;
  color?: string;
  strokeWidth?: number;
}>;

export type TabSpec = {
  id: string;
  icon: TabBarIcon;
  label: string;
  badge?: string;
  /** What a screen reader says for the badge, after the tab's name. */
  badgeLabel?: string;
};

export type TabBarMode = "athlete" | "coach";

export type TabBarProps = {
  /** 3-5 tabs. */
  tabs: TabSpec[];
  active: string;
  onChange: (id: string) => void;
  mode?: TabBarMode;
  testID?: string;
};

// Concrete accent colours per mode (active tint). Animated consumers
// (Animated.View / Animated.Text) can't resolve Tamagui `$tokens`, so the
// interpolation runs over the resolved hex values.
const useBarColours = themed(({ color }) => ({
  inactive: color.$text3,
  text: { athlete: color.$primaryText, coach: color.$accentTrainerText },
  // Athlete first, as MODE_PROGRESS counts.
  labels: [color.$primaryText, color.$accentTrainerText],
  lines: [color.$primaryLine, color.$accentTrainerLine],
  glows: [color.$primaryGlow, color.$accentTrainerGlow],
}));

// 0 = athlete, 1 = coach. The shared value animates between them so every
// active-tab accent interpolation reads a single driver.
const MODE_PROGRESS = { athlete: 0, coach: 1 } as const;

const AnimatedText = Animated.Text;

const SIDE_MARGIN = 12;
/** Room left between the second and third tab for the dip. */
const CRADLE_GAP = 86;

/**
 * The bar's outline at a given width: 22pt corners, and with `cradle` a dip
 * 116 wide and 38 deep in the middle of the top edge.
 */
export function tabBarPath(width: number, cradle: boolean): string {
  const c = width / 2;
  const h = TAB_BAR_CONTENT_HEIGHT;
  const dip = cradle
    ? `H${c - 58} C${c - 38} 0 ${c - 36} 38 ${c} 38 C${c + 36} 38 ${c + 38} 0 ${c + 58} 0 `
    : "";
  return (
    `M22 0 ${dip}H${width - 22} A22 22 0 0 1 ${width} 22 ` +
    `V${h - 22} A22 22 0 0 1 ${width - 22} ${h} H22 ` +
    `A22 22 0 0 1 0 ${h - 22} V22 A22 22 0 0 1 22 0 Z`
  );
}

function TabBtn({
  tab,
  active,
  onPress,
  mode,
  progress,
}: {
  tab: TabSpec;
  active: boolean;
  onPress: () => void;
  mode: TabBarMode;
  /** Shared value: 0 (athlete) → 1 (coach). */
  progress: { value: number };
}) {
  const Icon = tab.icon;
  // Icon glyph colour is a direct mode swap (the spec animates the pill +
  // label; the icon recolours with the mode). Inactive icons stay $text3.
  const { inactive, text, labels, lines, glows } = useBarColours();
  const iconColor = active ? text[mode] : inactive;

  // Active-tab accent interpolations (athlete cyan → coach violet). Inactive
  // tabs stay $text3 and don't animate.
  const pillStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 1], lines),
    shadowColor: interpolateColor(progress.value, [0, 1], glows),
  }));

  const labelStyle = useAnimatedStyle(() => ({
    color: active ? interpolateColor(progress.value, [0, 1], labels) : inactive,
  }));

  return (
    <Pressable
      testID={`tabbar-tab-${tab.id}`}
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      accessibilityLabel={
        tab.badge && tab.badgeLabel
          ? `${tab.label}, ${tab.badgeLabel}`
          : tab.label
      }
      style={{ flex: 1 }}
    >
      <View
        flex={1}
        alignItems="center"
        justifyContent="center"
        gap={3}
        paddingTop={4}
        position="relative"
        minHeight={44}
      >
        {active ? (
          <Animated.View
            testID={`tabbar-tab-${tab.id}-pill`}
            style={[
              {
                position: "absolute",
                top: 0,
                width: 28,
                height: 3,
                borderRadius: 2,
                shadowOpacity: 1,
                shadowRadius: 6,
                shadowOffset: { width: 0, height: 0 },
              },
              pillStyle,
            ]}
          />
        ) : null}

        <Icon size={22} color={iconColor} strokeWidth={active ? 2 : 1.75} />

        <AnimatedText
          numberOfLines={1}
          // The bar has a fixed height, so the label only grows so far.
          maxFontSizeMultiplier={1.3}
          style={[
            {
              fontFamily: "Geist",
              fontSize: 10.5,
              lineHeight: 13,
              letterSpacing: 0.2,
              fontWeight: active ? "600" : "500",
            },
            labelStyle,
          ]}
        >
          {tab.label}
        </AnimatedText>

        {tab.badge ? (
          <View
            testID={`tabbar-tab-${tab.id}-badge`}
            position="absolute"
            top={3}
            left="50%"
            marginLeft={5}
            // Unread counts are red in both modes (Brad, 8 Dec 2026), not the
            // canvas's orange or violet: red reads as "unread" everywhere.
            backgroundColor="$error"
            outlineWidth={1}
            outlineOffset={-1}
            outlineColor="$errorEdge"
            borderRadius={4}
            paddingVertical={1}
            paddingHorizontal={5}
            minWidth={16}
            alignItems="center"
          >
            <Text
              fontFamily="$display"
              fontWeight="700"
              fontSize={9}
              color="$ink"
            >
              {tab.badge}
            </Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

export function TabBar({
  tabs,
  active,
  onChange,
  mode = "athlete",
  testID,
}: TabBarProps) {
  const t = useT();
  const gate = useReducedMotionGate();
  const reduceMotion = gate.reduced;
  const progress = useSharedValue(MODE_PROGRESS[mode]);

  // Animate the accent driver when the mode flips (cyan ↔ violet, 200ms). On
  // reduce-motion, jump straight to the target so the colour is correct
  // without the transition. Closes 14-navigation STORY-003 AC 3.7.
  useEffect(() => {
    const target = MODE_PROGRESS[mode];
    if (reduceMotion) {
      progress.value = target;
      return;
    }
    progress.value = withTiming(target, {
      duration: gate.tabAccentMs,
      easing: Easing.bezier(0.2, 0.7, 0.2, 1),
    });
  }, [mode, reduceMotion, gate.tabAccentMs, progress]);

  // The first frame uses the window's width, then the bar's own.
  const windowWidth = useWindowDimensions().width;
  const [measured, setMeasured] = useState<number | null>(null);
  const width = measured ?? windowWidth - SIDE_MARGIN * 2;
  const cradle = tabs.length === 4;
  const isCoach = mode === "coach";
  const { color, pick, shadowOpacity } = usePalette();

  return (
    <View
      testID={testID}
      accessibilityRole="tablist"
      flexDirection="row"
      alignItems="stretch"
      height={TAB_BAR_CONTENT_HEIGHT}
      marginHorizontal={SIDE_MARGIN}
      position="relative"
      onLayout={(e: LayoutChangeEvent) =>
        setMeasured(e.nativeEvent.layout.width)
      }
    >
      <View
        position="absolute"
        // 1pt of slack each side so the outline isn't clipped.
        top={-1}
        left={-1}
        pointerEvents="none"
        style={{
          shadowColor: pick("#000", color.$shadow),
          shadowOpacity: shadowOpacity(0.6),
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 8 },
        }}
      >
        <Svg
          width={width + 2}
          height={TAB_BAR_CONTENT_HEIGHT + 2}
          viewBox={`-1 -1 ${width + 2} ${TAB_BAR_CONTENT_HEIGHT + 2}`}
        >
          <Path
            testID="tabbar-shape"
            d={tabBarPath(width, cradle)}
            fill={pick("rgba(18,20,29,0.94)", color.$surface)}
            stroke={color.$border2}
            strokeWidth={1}
          />
        </Svg>
      </View>

      {tabs.map((tab, i) => (
        <Fragment key={tab.id}>
          {cradle && i === 2 ? (
            <View
              width={CRADLE_GAP}
              pointerEvents="none"
              testID="tabbar-cradle-gap"
            />
          ) : null}
          <TabBtn
            tab={tab}
            active={active === tab.id}
            onPress={() => onChange(tab.id)}
            mode={mode}
            progress={progress}
          />
        </Fragment>
      ))}

      <View
        position="absolute"
        // 3pt of page colour around a pill centred on the bottom edge.
        top={TAB_BAR_CONTENT_HEIGHT - 11}
        left={0}
        right={0}
        alignItems="center"
        pointerEvents="none"
      >
        <View padding={3} borderRadius={9} backgroundColor="$bg">
          <View
            testID="tabbar-mode-pill"
            backgroundColor={isCoach ? "$accentTrainer" : "$primary"}
            outlineWidth={1}
            outlineOffset={-1}
            outlineColor={isCoach ? "$accentTrainerEdge" : "$primaryEdge"}
            borderRadius={6}
            paddingVertical={3}
            paddingHorizontal={8}
          >
            <Text
              fontFamily="$display"
              fontWeight="700"
              fontSize={9}
              lineHeight={9}
              letterSpacing={1}
              color={isCoach ? "$ink" : "$primaryInk"}
              allowFontScaling={false}
            >
              {isCoach ? t("coachMode") : t("athleteMode")}
            </Text>
          </View>
        </View>
      </View>
    </View>
  );
}
