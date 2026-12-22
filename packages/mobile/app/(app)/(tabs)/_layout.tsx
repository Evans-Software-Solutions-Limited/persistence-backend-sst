import { Tabs } from "expo-router";
import type { ComponentProps } from "react";
import { useCallback, useEffect, useMemo } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useUserMode } from "../../../src/state/user-mode";
import { useMyCoaches } from "../../../src/ui/hooks/useMyCoaches";
import { useTrainCounts } from "../../../src/ui/hooks/useTrainCounts";
import { useChatSession } from "../../../src/ui/hooks/useChatSession";
import { color } from "../../../src/ui/theme";
import { TabBar, type TabSpec } from "../../../src/ui/components/foundation";
import { screenBackgroundLayout } from "../../../src/ui/components/ScreenBackground";
import {
  IconApple,
  IconChart,
  IconDumbbell,
  IconHome,
} from "../../../src/ui/components/icons";
import { TabChromeProvider } from "../../../src/ui/navigation/TabChrome";
import { COACH_TABS } from "../../../src/ui/navigation/coachTabs";
import { tabBarBottomGap } from "../../../src/ui/navigation/tabBarGeometry";

/** The props Expo Router hands the custom `tabBar` render callback. */
type NavTabBarProps = Parameters<
  NonNullable<ComponentProps<typeof Tabs>["tabBar"]>
>[0];

/**
 * Mode-aware tab layout — Option 3 (4-tab consolidated hubs).
 *
 * Spec: specs/14-navigation/design.md § <TabsLayout> — mode-aware tab routing
 *       + § Route registration pattern
 *       specs/14-navigation/requirements.md STORY-001 + STORY-002 + STORY-003
 *       (AC 3.4 re-render on mode swap)
 *       specs/14-navigation/tasks.md T-14.4.1–T-14.4.4
 *
 * Reads `useUserMode().mode` and swaps the visible tab spec:
 *   athlete → Home · Train · Fuel · You
 *   coach   → Today · Clients · Library · You (PER-242)
 *
 * All tab routes stay registered as <Tabs.Screen> regardless of mode;
 * the mode determines which are VISIBLE. Cross-mode routes get `href: null`
 * (hides the icon while keeping the route navigable from deep links +
 * programmatic router.replace). This generalises the M10.5 Wave 2 Clients-tab
 * gating pattern.
 *
 * The visual tab bar (shape, accent shift, mode pill, active marker) is the
 * <TabBar> foundation primitive (01-design-system), and where it sits is
 * `src/ui/navigation/tabBarGeometry.ts`. This layout owns only the routing
 * tree + mode selection.
 */

export const ATHLETE_TABS: TabSpec[] = [
  { id: "index", icon: IconHome, label: "Home" },
  { id: "train", icon: IconDumbbell, label: "Train" },
  { id: "fuel", icon: IconApple, label: "Fuel" },
  { id: "you", icon: IconChart, label: "You" },
];

/**
 * PER-242: Train's badge is everything waiting inside it (unread messages and
 * forms from a coach on Plan, workouts on Together), hidden at zero.
 */
export function athleteTabsWithCount(
  waiting: number,
  badgeLabel?: string,
): TabSpec[] {
  if (waiting <= 0) return ATHLETE_TABS;
  const badge = waiting > 99 ? "99+" : String(waiting);
  return ATHLETE_TABS.map((t) =>
    t.id === "train" ? { ...t, badge, badgeLabel } : t,
  );
}

// PER-185: the coach tabs (and their icons) live in src/ui/navigation, so the
// client screens outside the tabs can draw the same bar.
export { COACH_TABS } from "../../../src/ui/navigation/coachTabs";

/**
 * Old tab routes that go to their new place on their own: the athlete's Coach
 * tab → Train › Plan, the coach's Programs → Library and Messages → its page
 * over the tabs. The stranded-route guard leaves them alone so it doesn't race
 * their redirect to Home.
 */
const SELF_REDIRECTING_ROUTES: Record<"athlete" | "coach", readonly string[]> =
  { athlete: ["coach"], coach: ["programs", "messages"] };

// React Navigation treats these values as navigator configuration, not ordinary
// presentational props. Keep their identities stable across unrelated parent
// renders (for example, the state updates driven by a foreground push). Passing
// fresh objects/functions on every render can repeatedly invalidate the
// navigator's external store while React is committing that same update.
const TAB_SCREEN_OPTIONS = {
  headerShown: false,
  sceneStyle: { backgroundColor: color.$bg },
} as const;
// PER-167: each tab draws the shared canvas glow (cyan athlete, violet coach).
const TAB_SCREEN_LAYOUT = screenBackgroundLayout();

const HOME_OPTIONS = { title: "Home" } as const;
const YOU_OPTIONS = { title: "You" } as const;
const TRAIN_OPTIONS = { title: "Train" } as const;
const TRAIN_HIDDEN_OPTIONS = { title: "Train", href: null } as const;
const FUEL_OPTIONS = { title: "Fuel" } as const;
const FUEL_HIDDEN_OPTIONS = { title: "Fuel", href: null } as const;
const CLIENTS_OPTIONS = { title: "Clients" } as const;
const CLIENTS_HIDDEN_OPTIONS = { title: "Clients", href: null } as const;
const PROGRAMS_HIDDEN_OPTIONS = { title: "Programs", href: null } as const;
const LIBRARY_OPTIONS = { title: "Library" } as const;
const LIBRARY_HIDDEN_OPTIONS = { title: "Library", href: null } as const;
const MESSAGES_HIDDEN_OPTIONS = { title: "Messages", href: null } as const;
const COACH_TAB_HIDDEN_OPTIONS = { title: "Coach", href: null } as const;

/**
 * Custom tab-bar mount. Maps the active Expo Router route name to the
 * primitive's `active` id and forwards taps to `navigation.navigate`. Renders
 * the foundation <TabBar> inside a safe-area-padded container that floats the
 * bar clear of the home indicator (`tabBarBottomGap`, AC 8.1).
 */
export function NavTabBar({
  props,
  tabs,
  mode,
}: {
  props: NavTabBarProps;
  tabs: TabSpec[];
  mode: "athlete" | "coach";
}) {
  const insets = useSafeAreaInsets();
  const { state, descriptors, emitter } = props;
  const focusedRoute = state.routes[state.index]!;
  const activeRoute = focusedRoute.name;
  // Not `props.navigateToTab`: it re-sends the tab's old params, and a tab tap
  // has always cleared them (Train's `?sessionId=`, Clients' `?clientId=`).
  const { navigation } = descriptors[focusedRoute.key]!;
  const activeInTabs =
    tabs.some((t) => t.id === activeRoute) ||
    SELF_REDIRECTING_ROUTES[mode].includes(activeRoute);

  // Stranded-route guard: when the mode flips (e.g. the eligibility watchdog
  // demotes coach→athlete while the user is on /clients or /programs), the
  // focused route may no longer exist in the new mode's tab set. Expo Router
  // does NOT auto-redirect away from a now-`href: null` route, so the user
  // would be parked on a hidden screen with nothing highlighted in the bar.
  // Redirect to Home (index) when that happens. (14-navigation review #87.)
  useEffect(() => {
    if (!activeInTabs) {
      navigation.navigate("index");
    }
  }, [activeInTabs, navigation]);

  // React Navigation custom-tabBar contract: emit `tabPress` (cancellable)
  // before navigating so screens can register scroll-to-top / stack-reset
  // listeners, and skip the navigate when re-tapping the focused tab.
  const handleChange = (id: string) => {
    const route = state.routes.find((r) => r.name === id);
    if (!route) return;
    const event = emitter.emit({
      type: "tabPress",
      target: route.key,
      canPreventDefault: true,
    });
    if (id !== activeRoute && !event.defaultPrevented) {
      navigation.navigate(id);
    }
  };

  return (
    <View
      testID="nav-tab-bar-safe-area"
      style={{ paddingBottom: tabBarBottomGap(insets.bottom) }}
    >
      <TabBar
        tabs={tabs}
        active={activeRoute}
        mode={mode}
        onChange={handleChange}
        testID="nav-tab-bar"
      />
    </View>
  );
}

export default function TabsLayout() {
  const mode = useUserMode((s) => s.mode);
  const { coaches } = useMyCoaches({ enabled: mode === "athlete" });
  const isCoached = mode === "athlete" && coaches.length > 0;
  // PER-136: one Stream connection while the tabs are up, for coaches and
  // coached athletes. Athletes who aren't coaches also register for Stream's
  // own pushes; coaches get message pushes from coach events instead.
  const isTrainerEligible = useUserMode((s) => s.isTrainerEligible);
  useChatSession({
    enabled: mode === "coach" || isCoached,
    registerPush: mode === "athlete" && !isTrainerEligible,
  });
  const { count, label } = useTrainCounts(coaches, {
    fetchForms: isCoached,
  }).train;
  const tabs = useMemo(
    () => (mode === "coach" ? COACH_TABS : athleteTabsWithCount(count, label)),
    [mode, count, label],
  );
  const renderTabBar = useCallback(
    (props: NavTabBarProps) => (
      <NavTabBar props={props} tabs={tabs} mode={mode} />
    ),
    [tabs, mode],
  );

  return (
    // The avatar and bell every tab root's header shows (PER-242).
    <TabChromeProvider>
      <Tabs
        screenOptions={TAB_SCREEN_OPTIONS}
        screenLayout={TAB_SCREEN_LAYOUT}
        tabBar={renderTabBar}
      >
        {/* Always-registered athlete tabs. */}
        <Tabs.Screen name="index" options={HOME_OPTIONS} />
        <Tabs.Screen name="you" options={YOU_OPTIONS} />

        {/* Athlete-only routes — hidden in coach mode. */}
        <Tabs.Screen
          name="train"
          options={mode === "coach" ? TRAIN_HIDDEN_OPTIONS : TRAIN_OPTIONS}
        />
        <Tabs.Screen
          name="fuel"
          options={mode === "coach" ? FUEL_HIDDEN_OPTIONS : FUEL_OPTIONS}
        />
        {/* PER-242: the old Coach tab, kept so its links still work; it
            redirects to Train › Plan. */}
        <Tabs.Screen name="coach" options={COACH_TAB_HIDDEN_OPTIONS} />

        {/* Coach-only routes — hidden in athlete mode. */}
        <Tabs.Screen
          name="clients"
          options={mode === "coach" ? CLIENTS_OPTIONS : CLIENTS_HIDDEN_OPTIONS}
        />
        <Tabs.Screen
          name="library"
          options={mode === "coach" ? LIBRARY_OPTIONS : LIBRARY_HIDDEN_OPTIONS}
        />
        {/* PER-242: the old Messages tab; it opens the Messages page. */}
        <Tabs.Screen name="messages" options={MESSAGES_HIDDEN_OPTIONS} />
        {/* PER-129: the old Programs tab, kept so its route still resolves;
            it redirects to Library → Programmes. */}
        <Tabs.Screen name="programs" options={PROGRAMS_HIDDEN_OPTIONS} />
      </Tabs>
    </TabChromeProvider>
  );
}
