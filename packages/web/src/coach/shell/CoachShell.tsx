import type { ReactNode } from "react";
import { Link } from "react-router";
import {
  IconBell,
  IconBook,
  IconChat,
  IconToday,
  IconUser,
  IconUsers,
} from "../ui/icons";
import { Avatar } from "../ui/parts";
import { useUnreadThreads } from "../chat/ChatProvider";
import type { CoachPlace } from "./places";
import { useT } from "@/lib/useT";

/**
 * The K-layout rail (canvas C11a/C3.9/C8/C9a). Today and Notifications
 * (PER-131), Clients, Library (PER-129), Messages (PER-136) and You
 * (PER-217) are all live. The footer is the avatar and name (canvas K1a,
 * PER-199), which open the account menu once there is a language to choose
 * (W2, PER-246).
 */
export interface CoachShellProps {
  /** Which place is open (PER-129 adds Library, PER-131 Today and Notifications, PER-136 Messages, PER-217 You). */
  active?: CoachPlace;
  coachName: string;
  coachInitials: string;
  activeCount: number | null;
  children: ReactNode;
  /** PER-131: items in Today's queue, and unread notifications. */
  todayCount?: number | null;
  unreadCount?: number | null;
  /** The footer's menu, in place of the plain avatar and name. */
  accountMenu?: ReactNode;
}

/** PER-136: Messages, with the number of threads with something unread. */
function MessagesLink({ current }: { current: boolean }) {
  const unread = useUnreadThreads();
  const t = useT();
  return (
    <Link
      to="/coach/messages"
      className="coach-nav-item"
      aria-current={current ? "page" : undefined}
    >
      <IconChat />
      <span style={{ flex: 1 }}>{t("messages")}</span>
      {!!unread && (
        <span
          className="count mono"
          aria-label={t("unread", { number: unread })}
        >
          {unread}
        </span>
      )}
    </Link>
  );
}

export function CoachShell({
  active = "clients",
  coachName,
  coachInitials,
  activeCount,
  children,
  todayCount = null,
  unreadCount = null,
  accountMenu,
}: CoachShellProps) {
  const t = useT();
  return (
    <div className="persistence-coach">
      <aside className="coach-rail" aria-label={t("tabs.coach")}>
        <div className="coach-brand">
          <b>{t("brand")}</b>
          <span
            className="pl plV"
            style={{ height: 20, fontSize: 10, letterSpacing: 1.2 }}
          >
            {t("coachMode")}
          </span>
        </div>
        <nav
          aria-label={t("webCoach:shell.main")}
          style={{ display: "contents" }}
        >
          <Link
            to="/coach/today"
            className="coach-nav-item"
            aria-current={active === "today" ? "page" : undefined}
          >
            <IconToday />
            <span style={{ flex: 1 }}>{t("tabs.today")}</span>
            {todayCount !== null && todayCount > 0 && (
              <span className="count mono">{todayCount}</span>
            )}
          </Link>
          <Link
            to="/coach/notifications"
            className="coach-nav-item"
            aria-current={active === "notifications" ? "page" : undefined}
          >
            <IconBell />
            <span style={{ flex: 1 }}>{t("notifications")}</span>
            {unreadCount !== null && unreadCount > 0 && (
              <span className="count mono">
                {unreadCount}
                <span className="sr-only">
                  {t("webCoach:shell.unreadSuffix")}
                </span>
              </span>
            )}
          </Link>
          <Link
            to="/coach/clients"
            className="coach-nav-item"
            aria-current={active === "clients" ? "page" : undefined}
          >
            <IconUsers />
            <span style={{ flex: 1 }}>{t("tabs.clients")}</span>
            {activeCount !== null && (
              <span className="count mono">{activeCount}</span>
            )}
          </Link>
          <Link
            to="/coach/library/forms"
            className="coach-nav-item"
            aria-current={active === "library" ? "page" : undefined}
          >
            <IconBook />
            <span style={{ flex: 1 }}>{t("tabs.library")}</span>
          </Link>
          <MessagesLink current={active === "messages"} />
          <Link
            to="/coach/you"
            className="coach-nav-item"
            aria-current={active === "you" ? "page" : undefined}
          >
            <IconUser />
            <span style={{ flex: 1 }}>{t("tabs.you")}</span>
          </Link>
        </nav>
        <div className="spacer" style={{ flex: 1 }} />
        {accountMenu ?? (
          <div className="coach-me">
            <Avatar initials={coachInitials} size={32} />
            <span className="name">{coachName}</span>
          </div>
        )}
      </aside>
      <main className="coach-main">{children}</main>
    </div>
  );
}
