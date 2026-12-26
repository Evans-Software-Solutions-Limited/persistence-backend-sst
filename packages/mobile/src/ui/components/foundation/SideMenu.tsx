import { View } from "@tamagui/core";
import {
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  BackHandler,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";

import { useReducedMotionGate } from "@/ui/hooks/useReducedMotionGate";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * <SideMenu> — a panel that slides in from the left over a dimmed page
 * (PER-242, canvas FA9 / FC8). Its content scrolls.
 *
 * Closes on a tap outside, a swipe to the left, Android back and the screen
 * reader's escape gesture. Like <BottomSheet> it draws where it sits in the
 * tree, so render it after the pages it covers.
 */
export type SideMenuProps = {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
  testID?: string;
};

export const SIDE_MENU_WIDTH = 334;
export const SIDE_MENU_MS = 250;
/** Page left showing beside the panel on a narrow phone, to tap to close. */
const MIN_PAGE_SHOWING = 56;
export const SIDE_MENU_EASE = Easing.bezier(0.2, 0.7, 0.2, 1);

export function sideMenuWidth(windowWidth: number): number {
  return Math.min(SIDE_MENU_WIDTH, windowWidth - MIN_PAGE_SHOWING);
}

/** A swipe closes the menu when it goes far enough left, or fast enough. */
export function swipeCloses(translationX: number, velocityX: number): boolean {
  "worklet";
  return translationX < -80 || (translationX < 0 && velocityX < -500);
}

export function SideMenu({
  visible,
  onClose,
  children,
  testID,
}: SideMenuProps) {
  const t = useT();
  const insets = useContext(SafeAreaInsetsContext);
  const width = sideMenuWidth(useWindowDimensions().width);
  const { reduced } = useReducedMotionGate();
  const duration = reduced ? 0 : SIDE_MENU_MS;

  // Stays mounted while it slides out, then leaves the tree.
  const [mounted, setMounted] = useState(visible);
  /** 0 = off the left edge, 1 = open. */
  const shown = useSharedValue(0);
  /** How far a finger has pulled the open panel to the left (0 or less). */
  const drag = useSharedValue(0);

  useEffect(() => {
    if (visible) Keyboard.dismiss();
  }, [visible]);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      drag.value = 0;
      shown.value = withTiming(1, { duration, easing: SIDE_MENU_EASE });
      return;
    }
    shown.value = withTiming(0, { duration, easing: SIDE_MENU_EASE });
    const gone = setTimeout(() => setMounted(false), duration);
    return () => clearTimeout(gone);
  }, [visible, duration, shown, drag]);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      onCloseRef.current();
      return true;
    });
    return () => sub.remove();
  }, [visible]);

  const swipe = useMemo(() => {
    const close = () => onCloseRef.current();
    return (
      Gesture.Pan()
        // Sideways only, so the rows still scroll.
        .activeOffsetX([-15, 15])
        .failOffsetY([-15, 15])
        .onUpdate((e) => {
          drag.value = Math.min(0, e.translationX);
        })
        .onEnd((e) => {
          if (swipeCloses(e.translationX, e.velocityX)) {
            scheduleOnRN(close);
          } else {
            drag.value = withTiming(0, { duration });
          }
        })
    );
  }, [drag, duration]);

  const panelStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: (shown.value - 1) * width + drag.value }],
  }));
  const scrimStyle = useAnimatedStyle(() => ({ opacity: shown.value }));

  const { color, pick, shadowOpacity } = usePalette();

  if (!mounted) return null;

  return (
    <View
      position="absolute"
      top={0}
      left={0}
      right={0}
      bottom={0}
      // A closing menu must not swallow taps meant for the page.
      pointerEvents={visible ? "auto" : "none"}
      accessibilityViewIsModal
      importantForAccessibility="yes"
      onAccessibilityEscape={onClose}
      testID={testID}
    >
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: color.$scrim },
          scrimStyle,
        ]}
      >
        <Pressable
          style={{ flex: 1 }}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t("closeMenu")}
          testID="side-menu-scrim"
        />
      </Animated.View>
      <GestureDetector gesture={swipe}>
        <Animated.View
          testID="side-menu-panel"
          style={[
            {
              position: "absolute",
              top: 0,
              bottom: 0,
              left: 0,
              width,
              backgroundColor: color.$surface,
              borderRightWidth: 1,
              borderRightColor: color.$border2,
              shadowColor: pick("#000", color.$shadow),
              shadowOpacity: shadowOpacity(0.55),
              shadowRadius: 30,
              shadowOffset: { width: 24, height: 0 },
            },
            panelStyle,
          ]}
        >
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{
              flexGrow: 1,
              paddingTop: (insets?.top ?? 0) + 12,
              paddingBottom: Math.max(insets?.bottom ?? 0, 22),
              paddingHorizontal: 18,
            }}
          >
            {children}
          </ScrollView>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}
