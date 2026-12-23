import { t } from "@persistence/i18n";
import type { TabSpec } from "@/ui/components/foundation/TabBar";
import {
  IconBook,
  IconInbox,
  IconUser,
  IconUsers,
} from "@/ui/components/icons";

/**
 * The coach tab bar's tabs, shared by the tab layout and by the client
 * screens, which sit outside the tabs but still show the bar.
 *
 * PER-242 (canvas FC1): Today · Clients · Library · You. Messages is a button
 * in the header of all four (`TabChrome`), and its old tab route opens the
 * Messages page. Today is the coach home (index); the old Programs tab lives
 * in Library → Programmes, and its route redirects there.
 *
 * PER-185 (canvas C2b): Today is an inbox tray, Library an open book and You
 * a person.
 */
export const COACH_TABS: TabSpec[] = [
  {
    id: "index",
    icon: IconInbox,
    get label() {
      return t("tabs.today");
    },
  },
  {
    id: "clients",
    icon: IconUsers,
    get label() {
      return t("tabs.clients");
    },
  },
  {
    id: "library",
    icon: IconBook,
    get label() {
      return t("tabs.library");
    },
  },
  {
    id: "you",
    icon: IconUser,
    get label() {
      return t("tabs.you");
    },
  },
];

/** Where each coach tab lives, for screens outside the tab navigator. */
export const COACH_TAB_HREFS = {
  index: "/(app)/(tabs)",
  clients: "/(app)/(tabs)/clients",
  library: "/(app)/(tabs)/library",
  you: "/(app)/(tabs)/you",
} as const;

export type CoachTabId = keyof typeof COACH_TAB_HREFS;

export function isCoachTabId(id: string): id is CoachTabId {
  return Object.prototype.hasOwnProperty.call(COACH_TAB_HREFS, id);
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
