import { Tabs } from "expo-router";
import type { ComponentProps } from "react";
import { useCallback, useEffect, useMemo } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useUserMode } from "../../../src/state/user-mode";
import { useMyCoaches } from "../../../src/ui/hooks/useMyCoaches";
import { useAthleteForms } from "../../../src/ui/hooks/useAthleteForms";
import { dueCount } from "../../../src/domain/services/athleteForms.service";
import { unreadThreadCount } from "../../../src/domain/services/chat.service";
import { useChatSession } from "../../../src/ui/hooks/useChatSession";
import { useChatThreads } from "../../../src/ui/hooks/useChat";
import { color } from "../../../src/ui/theme";
import { TabBar, type TabSpec } from "../../../src/ui/components/foundation";
import { screenBackgroundLayout } from "../../../src/ui/components/ScreenBackground";
import {
  IconApple,
  IconChart,
  IconDumbbell,
  IconHome,
  IconLayers,
  IconMessage,
  IconUsers,
} from "../../../src/ui/components/icons";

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
 *   athlete → Home · Train · Fuel · You (+ Coach while coached, PER-126)
 *   coach   → Today · Clients · Library · Messages · You (K shell, PER-129)
 *
 * All six tab routes stay registered as <Tabs.Screen> regardless of mode;
 * the mode determines which are VISIBLE. Cross-mode routes get `href: null`
 * (hides the icon while keeping the route navigable from deep links +
 * programmatic router.replace). This generalises the M10.5 Wave 2 Clients-tab
 * gating pattern.
 *
 * The visual tab bar (glass surface, accent shift, COACH chrome dot, active
 * pill) is the <TabBar> foundation primitive (01-design-system). This layout
 * owns only the routing tree + mode selection. The cyan→violet accent
 * TRANSITION animation is Phase 14.6; the safe-area-inset formula refinement
 * + ActiveWorkoutBar height contract are Phase 14.8 (this PR applies a
 * baseline `paddingBottom: insets.bottom`).
 */

export const ATHLETE_TABS: TabSpec[] = [
  { id: "index", icon: IconHome, label: "Home" },
  { id: "train", icon: IconDumbbell, label: "Train" },
  { id: "fuel", icon: IconApple, label: "Fuel" },
  { id: "you", icon: IconChart, label: "You" },
];

/**
 * PER-126 (C2e): a 5th athlete tab, Coach, only while someone coaches the
 * athlete: Home · Train · Fuel · Coach · You. Badge = forms due across
 * coaches (C11k), hidden at zero.
 */
export function athleteTabsWithCoach(dueForms: number): TabSpec[] {
  return [
    ATHLETE_TABS[0]!,
    ATHLETE_TABS[1]!,
    ATHLETE_TABS[2]!,
    {
      id: "coach",
      icon: IconMessage,
      label: "Coach",
      ...(dueForms > 0 ? { badge: String(dueForms) } : {}),
    },
    ATHLETE_TABS[3]!,
  ];
}

/**
 * PER-129 K shell (canvas C2/C10g): Today · Clients · Library · Messages ·
 * You. Today is the coach home (index); the old Programs tab now lives in
 * Library → Programmes, and its route redirects there.
 */
export const COACH_TABS: TabSpec[] = [
  { id: "index", icon: IconHome, label: "Today" },
  { id: "clients", icon: IconUsers, label: "Clients" },
  { id: "library", icon: IconLayers, label: "Library" },
  { id: "messages", icon: IconMessage, label: "Messages" },
  { id: "you", icon: IconChart, label: "You" },
];

/**
 * PER-136 (C2): the Messages badge is the number of threads with unread
 * messages, hidden at zero.
 */
export function coachTabsWithUnread(unreadThreads: number): TabSpec[] {
  if (unreadThreads <= 0) return COACH_TABS;
  return COACH_TABS.map((t) =>
    t.id === "messages" ? { ...t, badge: String(unreadThreads) } : t,
  );
}

/**
 * Hidden routes that redirect to a visible tab on their own (the old Programs
 * tab → Library). The stranded-route guard leaves them alone so it doesn't
 * race their redirect back to Today.
 */
const SELF_REDIRECTING_ROUTES: Record<"athlete" | "coach", readonly string[]> =
  { athlete: [], coach: ["programs"] };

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
const MESSAGES_OPTIONS = { title: "Messages" } as const;
const MESSAGES_HIDDEN_OPTIONS = { title: "Messages", href: null } as const;
const COACH_TAB_OPTIONS = { title: "Coach" } as const;
const COACH_TAB_HIDDEN_OPTIONS = { title: "Coach", href: null } as const;

/**
 * Tab-bar layout contract (consumed by 05-active-session for the
 * <ActiveWorkoutBar> minimised-bar positioning — T-14.8.2).
 *
 * The visual <TabBar> content is ~60pt tall; the mount adds the safe-area
 * bottom inset + an 8pt gap so the bar floats clear of the home indicator
 * (AC 8.1). The minimised ActiveWorkoutBar floats at `tabBarHeight(insets) +
 * ACTIVE_WORKOUT_BAR_GAP` so it sits above the tab bar without overlapping it.
 */
export const TAB_BAR_CONTENT_HEIGHT = 60;
export const TAB_BAR_BOTTOM_GAP = 8;
/** Gap between the tab bar top edge and the minimised ActiveWorkoutBar. */
export const ACTIVE_WORKOUT_BAR_GAP = 12;

/** Total tab-bar height including the safe-area bottom inset + float gap. */
export function tabBarHeight(insetBottom: number): number {
  return TAB_BAR_CONTENT_HEIGHT + insetBottom + TAB_BAR_BOTTOM_GAP;
}

/**
 * Custom tab-bar mount. Maps the active Expo Router route name to the
 * primitive's `active` id and forwards taps to `navigation.navigate`. Renders
 * the foundation <TabBar> inside a safe-area-padded container that floats the
 * bar clear of the home indicator (paddingBottom = insets.bottom + 8, AC 8.1).
 * On devices without a home indicator (insets.bottom === 0) the bar pads
 * naturally without artificial inflation (AC 8.3).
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
  const activeRoute = props.state.routeNames[props.state.index];
  const activeInTabs =
    tabs.some((t) => t.id === activeRoute) ||
    SELF_REDIRECTING_ROUTES[mode].includes(activeRoute ?? "");

  // Stranded-route guard: when the mode flips (e.g. the eligibility watchdog
  // demotes coach→athlete while the user is on /clients or /programs), the
  // focused route may no longer exist in the new mode's tab set. Expo Router
  // does NOT auto-redirect away from a now-`href: null` route, so the user
  // would be parked on a hidden screen with nothing highlighted in the bar.
  // Redirect to Home (index) when that happens. (14-navigation review #87.)
  useEffect(() => {
    if (!activeInTabs) {
      props.navigation.navigate("index");
    }
  }, [activeInTabs, props.navigation]);

  // React Navigation custom-tabBar contract: emit `tabPress` (cancellable)
  // before navigating so screens can register scroll-to-top / stack-reset
  // listeners, and skip the navigate when re-tapping the focused tab.
  const handleChange = (id: string) => {
    const route = props.state.routes.find((r) => r.name === id);
    if (!route) return;
    const event = props.navigation.emit({
      type: "tabPress",
      target: route.key,
      canPreventDefault: true,
    });
    if (id !== activeRoute && !event.defaultPrevented) {
      props.navigation.navigate(id);
    }
  };

  return (
    <View
      testID="nav-tab-bar-safe-area"
      style={{ paddingBottom: insets.bottom + TAB_BAR_BOTTOM_GAP }}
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
  // Cache-first, so the Coach tab survives offline; ending coaching drops the
  // coach from the cache, and the tab goes with the last one.
  const { coaches } = useMyCoaches({ enabled: mode === "athlete" });
  const showCoachTab = mode === "athlete" && coaches.length > 0;
  // PER-130: the badge counts the forms still to fill in on this phone
  // (cached, so a form sent offline drops off at once); the server's count
  // until the list has been read.
  const forms = useAthleteForms({ enabled: showCoachTab });
  const dueForms = forms.data
    ? dueCount(forms.requests, forms.locals)
    : coaches.reduce((n, c) => n + (c.due?.forms ?? 0), 0);
  // PER-136: one Stream connection while the tabs are up, for coaches and
  // coached athletes. Athletes who aren't coaches also register for Stream's
  // own pushes; coaches get message pushes from coach events instead.
  const isTrainerEligible = useUserMode((s) => s.isTrainerEligible);
  useChatSession({
    enabled: mode === "coach" || showCoachTab,
    registerPush: mode === "athlete" && !isTrainerEligible,
  });
  const chatThreads = useChatThreads();
  const unreadChats =
    mode === "coach" ? unreadThreadCount(chatThreads.threads) : 0;
  const tabs = useMemo(
    () =>
      mode === "coach"
        ? coachTabsWithUnread(unreadChats)
        : showCoachTab
          ? athleteTabsWithCoach(dueForms)
          : ATHLETE_TABS,
    [mode, showCoachTab, dueForms, unreadChats],
  );
  const renderTabBar = useCallback(
    (props: NavTabBarProps) => (
      <NavTabBar props={props} tabs={tabs} mode={mode} />
    ),
    [tabs, mode],
  );

  return (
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
      {/* Athlete-only, and only while coached (PER-126). */}
      <Tabs.Screen
        name="coach"
        options={showCoachTab ? COACH_TAB_OPTIONS : COACH_TAB_HIDDEN_OPTIONS}
      />

      {/* Coach-only routes — hidden in athlete mode. */}
      <Tabs.Screen
        name="clients"
        options={mode === "coach" ? CLIENTS_OPTIONS : CLIENTS_HIDDEN_OPTIONS}
      />
      <Tabs.Screen
        name="library"
        options={mode === "coach" ? LIBRARY_OPTIONS : LIBRARY_HIDDEN_OPTIONS}
      />
      <Tabs.Screen
        name="messages"
        options={mode === "coach" ? MESSAGES_OPTIONS : MESSAGES_HIDDEN_OPTIONS}
      />
      {/* PER-129: the old Programs tab, kept so its route still resolves;
          it redirects to Library → Programmes. */}
      <Tabs.Screen name="programs" options={PROGRAMS_HIDDEN_OPTIONS} />
    </Tabs>
  );
}
