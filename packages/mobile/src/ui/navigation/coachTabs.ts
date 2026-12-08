import type { TabSpec } from "@/ui/components/foundation/TabBar";
import {
  IconBook,
  IconInbox,
  IconMessage,
  IconUser,
  IconUsers,
} from "@/ui/components/icons";

/**
 * The coach tab bar's tabs, shared by the tab layout and by the client
 * screens, which sit outside the tabs but still show the bar.
 *
 * PER-129 K shell (canvas C2/C10g): Today · Clients · Library · Messages ·
 * You. Today is the coach home (index); the old Programs tab now lives in
 * Library → Programmes, and its route redirects there.
 *
 * PER-185 (canvas C2b): Today is an inbox tray, Library an open book and You
 * a person.
 */
export const COACH_TABS: TabSpec[] = [
  { id: "index", icon: IconInbox, label: "Today" },
  { id: "clients", icon: IconUsers, label: "Clients" },
  { id: "library", icon: IconBook, label: "Library" },
  { id: "messages", icon: IconMessage, label: "Messages" },
  { id: "you", icon: IconUser, label: "You" },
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

/** Where each coach tab lives, for screens outside the tab navigator. */
export const COACH_TAB_HREFS = {
  index: "/(app)/(tabs)",
  clients: "/(app)/(tabs)/clients",
  library: "/(app)/(tabs)/library",
  messages: "/(app)/(tabs)/messages",
  you: "/(app)/(tabs)/you",
} as const;

export type CoachTabId = keyof typeof COACH_TAB_HREFS;

export function isCoachTabId(id: string): id is CoachTabId {
  return Object.prototype.hasOwnProperty.call(COACH_TAB_HREFS, id);
}

// Tab-bar geometry, kept in lockstep with `app/(app)/(tabs)/_layout.tsx`
// (`TAB_BAR_CONTENT_HEIGHT` 60 + `TAB_BAR_BOTTOM_GAP` 8). Mirrored here so
// presenters don't pull the route tree into their import graph.
export const COACH_TAB_BAR_CONTENT_HEIGHT = 60;
export const COACH_TAB_BAR_BOTTOM_GAP = 8;

/** The bar's full height: content + safe-area bottom inset + float gap. */
export function coachTabBarHeight(insetBottom: number): number {
  return COACH_TAB_BAR_CONTENT_HEIGHT + insetBottom + COACH_TAB_BAR_BOTTOM_GAP;
}

/**
 * PER-185 (canvas C3b, C3.xb): the client screen is a stack route outside
 * the tabs, so it draws the coach tab bar itself. Only the client screen:
 * its sub-screens (the chat thread, photo compare, habit setup, a check-in
 * response) push over it without the bar, as on the canvas (C3.4c, C3.6b).
 */
export function showsCoachTabBar(segments: readonly string[]): boolean {
  return (
    segments.length === 3 &&
    segments[0] === "(app)" &&
    segments[1] === "clients" &&
    segments[2] === "[id]"
  );
}
