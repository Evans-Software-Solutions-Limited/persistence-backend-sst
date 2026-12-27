import { type Tabs, useIsFocused } from "expo-router";
import {
  type ComponentProps,
  type ReactNode,
  useCallback,
  useRef,
} from "react";
import { Easing, View } from "react-native";

import { useUserMode } from "@/state/user-mode";
import { useReducedMotionGate } from "@/ui/hooks/useReducedMotionGate";
import { type Palette, themed } from "@/ui/theme";

/** The change of page between two tabs (PER-242). */
export const TAB_SHIFT_MS = 200;
/** How far a page moves sideways as it fades, in points. */
export const TAB_SHIFT = 24;

type ScreenOptions = Extract<
  NonNullable<ComponentProps<typeof Tabs>["screenOptions"]>,
  (...args: never[]) => unknown
>;
type TabOptions = ReturnType<ScreenOptions>;

const shift: NonNullable<TabOptions["sceneStyleInterpolator"]> = ({
  current: { progress },
}) => ({
  sceneStyle: {
    // -1: left of the open tab, 0: open, 1: right of it.
    opacity: progress.interpolate({
      inputRange: [-1, 0, 1],
      outputRange: [0, 1, 0],
    }),
    transform: [
      {
        translateX: progress.interpolate({
          inputRange: [-1, 0, 1],
          outputRange: [-TAB_SHIFT, 0, TAB_SHIFT],
        }),
      },
    ],
  },
});

export const tabOptions = (
  duration: number,
  { color }: Palette,
): TabOptions => ({
  headerShown: false,
  sceneStyle: { backgroundColor: color.$bg },
  animation: "shift",
  sceneStyleInterpolator: shift,
  transitionSpec: {
    animation: "timing",
    config: { duration, easing: Easing.bezier(0.2, 0.7, 0.2, 1) },
  },
});

/**
 * `still` is the same shift with no length, not `animation: "none"`: with no animated tab
 * the router swaps the native view that holds the pages (iOS), and going from
 * one to the other would mount every tab again.
 */
export const useTabOptions = themed((palette) => ({
  moving: tabOptions(TAB_SHIFT_MS, palette),
  still: tabOptions(0, palette),
}));

/**
 * The tabs' screen options. A page moves only when it follows a tab in the
 * bar. After a route that only redirects, or a tab the new mode doesn't have,
 * there is no page to leave: a fade would start from an empty screen, so the
 * new page is just there. Reduced motion: no movement at all.
 *
 * `onOpened` takes the open route once it is on screen. The options read it
 * as the navigator renders the next one, so they keep one identity.
 */
export function useTabMotion(
  tabsOf: (mode: "athlete" | "coach") => readonly { id: string }[],
): { screenOptions: ScreenOptions; onOpened: (route: string) => void } {
  const { reduced } = useReducedMotionGate();
  const options = useTabOptions();
  const opened = useRef<string | null>(null);
  const onOpened = useCallback((route: string) => {
    opened.current = route;
  }, []);
  const screenOptions = useCallback(() => {
    const tabs = tabsOf(useUserMode.getState().mode);
    return !reduced && tabs.some((tab) => tab.id === opened.current)
      ? options.moving
      : options.still;
  }, [reduced, tabsOf, options]);
  return { screenOptions, onOpened };
}

/**
 * A tab's page. The one being left stays drawn while it fades, and over the
 * new one when its tab is further right, so it must not act on a tap.
 */
export function TabPage({ children }: { children: ReactNode }) {
  const focused = useIsFocused();
  return (
    <View style={{ flex: 1 }} pointerEvents={focused ? "auto" : "none"}>
      {children}
    </View>
  );
}
