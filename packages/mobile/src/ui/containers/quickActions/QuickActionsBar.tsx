import { useSegments } from "expo-router";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import {
  BackHandler,
  Pressable,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import {
  useSafeAreaFrame,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import {
  TabBar,
  type TabBarMode,
  type TabSpec,
} from "@/ui/components/foundation/TabBar";
import {
  SIDE_MENU_EASE,
  SIDE_MENU_MS,
} from "@/ui/components/foundation/SideMenu";
import { useQuickActions } from "@/state/quick-actions";
import { usePalette } from "@/ui/theme/ColourMode";
import { useReducedMotionGate } from "@/ui/hooks/useReducedMotionGate";
import { useRunningWorkout } from "@/ui/hooks/useRunningWorkout";
import { tabBarBottomGap, tabBarHeight } from "@/ui/navigation/tabBarGeometry";
import { P_OVERHANG, PButton } from "@/ui/presenters/quickActions/PButton";
import { QuickActionsPanel, type QuickActionsPage } from "./QuickActionsPanel";

/** Between the panel and the top of P, and the panel and the status bar. */
const PANEL_GAP = 12;
/** How far below its place the panel starts, on its way up out of P. */
const PANEL_RISE = 48;
/** The panel and P's mark move as the side menu does. */
export const QUICK_ACTIONS_MS = SIDE_MENU_MS;

// The clock re-renders this container every second; the bar needn't follow.
const Bar = memo(TabBar);

/**
 * <QuickActionsBar>: the tab bar with P in its dip, and the quick actions
 * panel P opens (PER-242). The tab layout and the client screen's own bar
 * both draw it, so P works the same on each.
 *
 * It takes the same room as the bar alone. The part above the bar (P's top,
 * and the whole screen while the panel is open) is padding cancelled by an
 * equal negative margin, so touches land inside this view without moving the
 * page. Order matters: scrim, panel, bar, P. The canvas dims the page but
 * keeps the bar lit.
 *
 * Closing is instant for touches and screen readers: that room goes at once
 * and nothing leaving can be pressed. The scrim and panel are only still
 * drawn, over the page, until they have faded.
 */
export function QuickActionsBar({
  tabs,
  active,
  mode,
  onChange,
  style,
  testID,
}: {
  tabs: TabSpec[];
  active: string;
  mode: TabBarMode;
  onChange: (id: string) => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { color } = usePalette();
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useSafeAreaFrame();
  const running = useRunningWorkout();
  const [open, setOpen] = useState(false);
  // It always opens at the actions.
  const [page, setPage] = useState<QuickActionsPage>("actions");
  const close = useCallback(() => {
    setOpen(false);
    setPage("actions");
  }, []);
  // A workout started meanwhile (Together, say): nothing else can start.
  const onWorkouts = page === "workouts" && running === null;
  /** Android back and the screen reader's escape: one step at a time. */
  const back = useCallback(() => {
    if (onWorkouts) setPage("actions");
    else close();
  }, [onWorkouts, close]);

  const { reduced } = useReducedMotionGate();
  const duration = reduced ? 0 : QUICK_ACTIONS_MS;
  const [drawn, setDrawn] = useState(false);
  /** 0 = closed, 1 = the panel is up. */
  const shown = useSharedValue(0);
  useEffect(() => {
    shown.value = withTiming(open ? 1 : 0, {
      duration,
      easing: SIDE_MENU_EASE,
    });
    if (open) {
      setDrawn(true);
      return;
    }
    const gone = setTimeout(() => setDrawn(false), duration);
    return () => clearTimeout(gone);
  }, [open, duration, shown]);
  const scrimStyle = useAnimatedStyle(() => ({ opacity: shown.value }));
  const panelStyle = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [
      { translateY: (1 - shown.value) * PANEL_RISE },
      { scale: 0.9 + shown.value * 0.1 },
    ],
  }));

  // Going anywhere else, or switching mode, closes the panel.
  const segmentsKey = (useSegments() as readonly string[]).join("/");
  useEffect(() => {
    close();
  }, [segmentsKey, mode, close]);

  useEffect(() => {
    if (!open) return;
    useQuickActions.getState().setPanelOpen(true);
    return () => useQuickActions.getState().setPanelOpen(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      back();
      return true;
    });
    return () => sub.remove();
  }, [open, back]);

  const latestOnChange = useRef(onChange);
  latestOnChange.current = onChange;
  const onTab = useCallback(
    (id: string) => {
      close();
      latestOnChange.current(id);
    },
    [close],
  );

  const barHeight = tabBarHeight(insets.bottom);
  const lift = open
    ? Math.max(P_OVERHANG, screenHeight - barHeight)
    : P_OVERHANG;
  const panelBottom = barHeight + P_OVERHANG + PANEL_GAP;

  return (
    <View
      testID={testID}
      pointerEvents="box-none"
      accessibilityViewIsModal={open}
      onAccessibilityEscape={open ? back : undefined}
      style={[
        {
          marginTop: -lift,
          paddingTop: lift,
          paddingBottom: tabBarBottomGap(insets.bottom),
        },
        style,
      ]}
    >
      {open || drawn ? (
        <>
          <Animated.View
            testID="quick-actions-scrim-frame"
            pointerEvents={open ? "auto" : "none"}
            style={[
              {
                position: "absolute",
                left: 0,
                right: 0,
                bottom: 0,
                height: screenHeight,
                backgroundColor: color.$scrim,
              },
              scrimStyle,
            ]}
          >
            <Pressable
              testID="quick-actions-scrim"
              onPress={close}
              // P is the close button a screen reader uses.
              accessible={false}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={{ flex: 1 }}
            />
          </Animated.View>
          <Animated.View
            testID="quick-actions-panel-frame"
            pointerEvents={open ? "box-none" : "none"}
            accessibilityElementsHidden={!open}
            importantForAccessibility={open ? "auto" : "no-hide-descendants"}
            style={[
              {
                position: "absolute",
                left: 12,
                right: 12,
                bottom: panelBottom,
                transformOrigin: "50% 100%",
              },
              panelStyle,
            ]}
          >
            <QuickActionsPanel
              open={open}
              mode={mode}
              running={running}
              maxHeight={screenHeight - insets.top - PANEL_GAP - panelBottom}
              page={onWorkouts ? "workouts" : "actions"}
              onPage={setPage}
              onClose={close}
            />
          </Animated.View>
        </>
      ) : null}
      <Bar
        tabs={tabs}
        active={active}
        mode={mode}
        onChange={onTab}
        testID="nav-tab-bar"
      />
      <View
        pointerEvents="box-none"
        style={{
          position: "absolute",
          top: lift - P_OVERHANG,
          left: 0,
          right: 0,
          alignItems: "center",
        }}
      >
        <PButton
          mode={mode}
          open={open}
          elapsed={running?.elapsed ?? null}
          shown={shown}
          onPress={open ? close : () => setOpen(true)}
        />
      </View>
    </View>
  );
}
