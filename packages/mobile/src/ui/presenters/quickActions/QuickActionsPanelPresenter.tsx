import { Text, View } from "@tamagui/core";
import { useEffect, useRef, type ReactNode } from "react";
import {
  AccessibilityInfo,
  Pressable,
  ScrollView,
  type HostInstance,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import {
  SIDE_MENU_EASE,
  SIDE_MENU_MS,
} from "@/ui/components/foundation/SideMenu";
import type { TabBarMode } from "@/ui/components/foundation/TabBar";
import { IconSwap } from "@/ui/components/icons";
import { usePalette } from "@/ui/theme/ColourMode";
import { useReducedMotionGate } from "@/ui/hooks/useReducedMotionGate";
import { useT } from "@/ui/hooks/useT";
import { fitWord } from "@/shared/utils/fitWord";
import {
  QuickActionsRow,
  useTone,
  type QuickActionRow,
} from "./QuickActionsRow";
import {
  QuickWorkoutsPresenter,
  type QuickWorkouts,
} from "./QuickWorkoutsPresenter";

export type QuickActionsRunning = {
  eyebrow: string;
  title: string;
  /** The clock, in the mono font, before `detail`. */
  elapsed: string;
  detail: string;
  button: string;
  note?: string;
  onOpen: () => void;
};

function RunningBlock({
  running,
  mode,
}: {
  running: QuickActionsRunning;
  mode: TabBarMode;
}) {
  const tone = useTone()[mode];
  return (
    <View
      alignItems="center"
      gap={4}
      paddingTop={6}
      paddingBottom={14}
      marginBottom={4}
      borderBottomWidth={1}
      borderBottomColor="$hairline"
    >
      <Text
        fontFamily="$body"
        fontWeight="600"
        fontSize={10.5}
        lineHeight={14}
        letterSpacing={1.7}
        textTransform="uppercase"
        color={tone.text}
      >
        {running.eyebrow}
      </Text>
      <Text
        fontFamily="$display"
        fontWeight="700"
        fontSize={20}
        lineHeight={26}
        letterSpacing={-0.4}
        color="$text"
        textAlign="center"
        testID="quick-actions-running-title"
      >
        {running.title}
      </Text>
      <Text
        fontFamily="$body"
        fontSize={12}
        lineHeight={17}
        color="$text3"
        textAlign="center"
        testID="quick-actions-running-detail"
      >
        <Text fontFamily="$mono" fontSize={12} color="$text3">
          {running.elapsed}
        </Text>
        {` · ${running.detail}`}
      </Text>
      <Pressable
        testID="quick-actions-open-running"
        onPress={running.onOpen}
        accessibilityRole="button"
        style={{ alignSelf: "stretch", marginTop: 8 }}
      >
        <View
          minHeight={46}
          paddingVertical={8}
          borderRadius={14}
          alignItems="center"
          justifyContent="center"
          backgroundColor={tone.fill}
          outlineWidth={1}
          outlineColor={tone.edge}
          outlineOffset={-1}
        >
          <Text
            fontFamily="$body"
            fontWeight="600"
            fontSize={15}
            color={tone.ink}
          >
            {running.button}
          </Text>
        </View>
      </Pressable>
      {running.note ? (
        <Text
          marginTop={6}
          fontFamily="$body"
          fontSize={12}
          lineHeight={17}
          color="$text3"
          textAlign="center"
        >
          {running.note}
        </Text>
      ) : null}
    </View>
  );
}

function PanelSurface({
  mode,
  maxHeight,
  children,
}: {
  mode: TabBarMode;
  maxHeight: number;
  children: ReactNode;
}) {
  const t = useT();
  const { color, shadowOpacity } = usePalette();
  return (
    <View
      testID="quick-actions-panel"
      accessibilityLabel={
        mode === "coach"
          ? t("train:quickActions.coachPanel")
          : t("train:quickActions.panel")
      }
      maxHeight={maxHeight}
      backgroundColor="$surface"
      borderWidth={1}
      borderColor="$border2"
      borderRadius={24}
      style={{
        shadowColor: color.$shadow,
        shadowOpacity: shadowOpacity(0.5),
        shadowRadius: 24,
        shadowOffset: { width: 0, height: -12 },
      }}
    >
      {children}
    </View>
  );
}

/** How far to the side a page starts when it takes the other's place. */
const PAGE_SLIDE = 24;

/**
 * One page of the panel. The first is just there, as the panel itself moves;
 * one that takes another's place fades and slides in, at the panel's pace.
 */
function PanelPage({
  from,
  children,
}: {
  /** The side it comes from, or 0 to be there at once. */
  from: -1 | 0 | 1;
  children: ReactNode;
}) {
  const { reduced } = useReducedMotionGate();
  const moves = from !== 0 && !reduced;
  const shown = useSharedValue(moves ? 0 : 1);
  useEffect(() => {
    if (!moves) return;
    shown.value = withTiming(1, {
      duration: SIDE_MENU_MS,
      easing: SIDE_MENU_EASE,
    });
    // Once, as it appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const style = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateX: (1 - shown.value) * PAGE_SLIDE * from }],
  }));
  return (
    // Shrinks to the panel's height limit, so that its content scrolls.
    <Animated.View style={[{ flexShrink: 1 }, style]}>
      <ScrollView
        bounces={false}
        contentContainerStyle={{
          paddingTop: 18,
          paddingHorizontal: 18,
          paddingBottom: 14,
          gap: 4,
        }}
      >
        {children}
      </ScrollView>
    </Animated.View>
  );
}

/**
 * <QuickActionsPanelPresenter>: the one-list panel P opens (PER-242, canvas
 * FA7/FA8 for athletes, FC6/FC7 for coaches). With a workout running, a
 * centred block to reopen it sits above the same list. `workouts` takes the
 * list's place, in the same panel, and its back arrow returns to it.
 */
export function QuickActionsPanelPresenter({
  mode,
  running,
  rows,
  maxHeight,
  modeSwitch,
  workouts,
  open,
}: {
  mode: TabBarMode;
  running: QuickActionsRunning | null;
  rows: readonly QuickActionRow[];
  /** The room between the status bar and P; the list scrolls past it. */
  maxHeight: number;
  /** Coaches only, in either mode: the header's switch to the other one. */
  modeSwitch?: { to: TabBarMode; onPress: () => void };
  /** The saved workouts, shown instead of `rows`. */
  workouts?: QuickWorkouts;
  /** False while it leaves: it is still drawn, but no longer there to read. */
  open: boolean;
}) {
  const t = useT();
  const { color, edge } = usePalette();
  const { reduced } = useReducedMotionGate();
  const page = workouts ? "workouts" : "actions";
  const firstPage = useRef(page);
  const changed = useRef(false);
  if (page !== firstPage.current) changed.current = true;

  // A screen reader follows the change: to the workouts' title, and back to
  // the row that opened them. Not before the page can be seen, as iOS skips
  // what is still transparent.
  const title = useRef<HostInstance>(null);
  const opener = useRef<HostInstance>(null);
  useEffect(() => {
    if (!open || !changed.current) return;
    const move = setTimeout(
      () => {
        const target = page === "workouts" ? title.current : opener.current;
        if (target) AccessibilityInfo.sendAccessibilityEvent(target, "focus");
      },
      reduced ? 0 : SIDE_MENU_MS,
    );
    return () => clearTimeout(move);
  }, [open, page, reduced]);

  const switchLabel =
    modeSwitch?.to === "coach"
      ? t("train:quickActions.coachMode")
      : t("train:quickActions.athleteMode");
  if (workouts) {
    return (
      <PanelSurface mode={mode} maxHeight={maxHeight}>
        <PanelPage key="workouts" from={1}>
          <QuickWorkoutsPresenter {...workouts} mode={mode} titleRef={title} />
        </PanelPage>
      </PanelSurface>
    );
  }
  return (
    <PanelSurface mode={mode} maxHeight={maxHeight}>
      <PanelPage key="actions" from={changed.current ? -1 : 0}>
        <View
          flexDirection="row"
          alignItems="center"
          justifyContent="space-between"
          gap={10}
          marginBottom={6}
        >
          <Text
            flexShrink={1}
            fontFamily="$display"
            fontWeight="700"
            fontSize={22}
            lineHeight={28}
            letterSpacing={-0.5}
            color="$text"
            accessibilityRole="header"
            {...fitWord(t("train:quickActions.panel"))}
          >
            {t("train:quickActions.panel")}
          </Text>
          {modeSwitch ? (
            <Pressable
              testID={`quick-actions-${modeSwitch.to}-mode`}
              onPress={modeSwitch.onPress}
              accessibilityRole="button"
              accessibilityLabel={switchLabel}
              hitSlop={6}
            >
              <View
                flexDirection="row"
                alignItems="center"
                gap={6}
                minHeight={34}
                paddingHorizontal={12}
                borderRadius={17}
                borderWidth={1}
                borderColor={edge("primary", 0.5)}
                backgroundColor="$primaryDim"
              >
                <IconSwap size={16} color={color.$primaryText} />
                <Text
                  fontFamily="$body"
                  fontWeight="600"
                  fontSize={12.5}
                  color="$primaryText"
                >
                  {switchLabel}
                </Text>
              </View>
            </Pressable>
          ) : null}
        </View>
        {running ? <RunningBlock running={running} mode={mode} /> : null}
        {rows.map((row, i) => (
          <QuickActionsRow
            key={row.id}
            ref={row.staysOpen ? opener : undefined}
            row={row}
            mode={mode}
            first={i === 0 && !running}
          />
        ))}
      </PanelPage>
    </PanelSurface>
  );
}
