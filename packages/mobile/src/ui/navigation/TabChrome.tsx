import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "expo-router";

import { useDrawer } from "@/state/drawer";
import { useUserMode } from "@/state/user-mode";
import { initialsOf } from "@/shared/utils";
import { CHAT_ROUTE } from "@/application/notifications/chatPushRoute";
import { unreadThreadCount } from "@/domain/services/chat.service";
import { useAuth } from "@/ui/hooks/useAuth";
import { useChatThreads } from "@/ui/hooks/useChat";
import { useCoachFeed } from "@/ui/hooks/useCoachNotifications";
import { useProfilePage } from "@/ui/hooks/useProfilePage";
import { useUnreadNotificationCount } from "@/ui/hooks/useUnreadNotificationCount";
import { coachNotificationRoutes } from "@/ui/containers/coachNotifications/routes";

/**
 * Tab chrome (PER-242): what every tab root's header shares. The avatar (whose
 * menu, in which mode's colour) and the bell (how many are new, and which list
 * it opens). `<TabsLayout>` mounts the provider once, so the count is read in
 * one place however many tabs are mounted, and `<ScreenShell template="tab">`
 * reads it.
 *
 * Outside the provider (a presenter on its own) the buttons do nothing and
 * the count is zero.
 */
export type TabChrome = {
  mode: "athlete" | "coach";
  initials: string;
  /** Unread notifications for the current mode. */
  unread: number;
  /**
   * The coach's Messages button (canvas FC1), on every coach tab. Null in
   * athlete mode, where Train › Plan has its own.
   */
  messages: { unread: number; onOpen: () => void } | null;
  onOpenMenu: () => void;
  onOpenNotifications: () => void;
};

const INERT: TabChrome = {
  mode: "athlete",
  initials: "–",
  unread: 0,
  messages: null,
  onOpenMenu: () => {},
  onOpenNotifications: () => {},
};

/** Exported for tests that need a mode or a count without the data hooks. */
export const TabChromeContext = createContext<TabChrome>(INERT);

export function useTabChrome(): TabChrome {
  return useContext(TabChromeContext);
}

type CounterProps = { onCount: (unread: number) => void };

/**
 * The two counts come from different hooks, so each has its own component
 * that draws nothing and only the current mode's is mounted. Switching mode
 * then never remounts the tabs beside them.
 */
function AthleteUnread({ onCount }: CounterProps) {
  const count = useUnreadNotificationCount();
  useEffect(() => onCount(count), [count, onCount]);
  return null;
}

function CoachUnread({ onCount }: CounterProps) {
  const count = useCoachFeed().data?.unreadCount ?? 0;
  useEffect(() => onCount(count), [count, onCount]);
  return null;
}

/** Threads with something new, as the old Messages tab counted them. */
function CoachMessagesUnread({ onCount }: CounterProps) {
  const count = unreadThreadCount(useChatThreads().threads);
  useEffect(() => onCount(count), [count, onCount]);
  return null;
}

export function TabChromeProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const mode = useUserMode((s) => s.mode);
  const onOpenMenu = useDrawer((s) => s.openDrawer);
  const { session } = useAuth();
  const fullName = useProfilePage().payload?.profile.fullName ?? null;
  // The name first, the email only until the profile has loaded.
  const initials = initialsOf(fullName ?? session?.email ?? "");
  const [athleteUnread, setAthleteUnread] = useState(0);
  const [coachUnread, setCoachUnread] = useState(0);
  const [messagesUnread, setMessagesUnread] = useState(0);
  const unread = mode === "coach" ? coachUnread : athleteUnread;

  const value = useMemo<TabChrome>(
    () => ({
      mode,
      initials,
      unread,
      messages:
        mode === "coach"
          ? {
              unread: messagesUnread,
              onOpen: () => router.push(CHAT_ROUTE as never),
            }
          : null,
      onOpenMenu,
      onOpenNotifications: () =>
        router.push(
          (mode === "coach"
            ? coachNotificationRoutes.notifications()
            : "/(app)/notifications") as never,
        ),
    }),
    [mode, initials, unread, messagesUnread, onOpenMenu, router],
  );

  return (
    <TabChromeContext.Provider value={value}>
      {mode === "coach" ? (
        <>
          <CoachUnread onCount={setCoachUnread} />
          <CoachMessagesUnread onCount={setMessagesUnread} />
        </>
      ) : (
        <AthleteUnread onCount={setAthleteUnread} />
      )}
      {children}
    </TabChromeContext.Provider>
  );
}
