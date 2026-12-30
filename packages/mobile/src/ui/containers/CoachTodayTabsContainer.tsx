import { useEffect, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import type { TodayView } from "@/ui/presenters/coachNotifications/TodayTabs";
import { CoachCalendarContainer } from "./CoachCalendarContainer";
import { CoachTodayContainer } from "./CoachTodayContainer";

/**
 * <CoachTodayTabsContainer> — the coach's Today tab on iPhone with its
 * canvas C4b tabs, Queue | Calendar (PER-195). Queue is the C2b queue
 * (`CoachTodayContainer`); Calendar is the C4b calendar
 * (`CoachCalendarContainer`), which used to be its own page from a header
 * icon. `?view=calendar` (the old `/coach-calendar` link) opens Calendar.
 */
export function CoachTodayTabsContainer({
  now,
}: {
  now?: () => Date;
} = {}) {
  const params = useLocalSearchParams<{ view?: string; day?: string }>();
  const asked: TodayView | null =
    params.view === "calendar" || params.view === "queue" ? params.view : null;
  const [view, setView] = useState<TodayView>(asked ?? "queue");
  // The session a queue row opens in Calendar (PER-247, C4).
  const [session, setSession] = useState<string | null>(null);
  // PER-266: the day a link asks Calendar to show. A new object each time,
  // so the same day asked for again is shown again.
  const [openDay, setOpenDay] = useState<{ key: string } | null>(null);
  useEffect(() => {
    if (!params.day) return;
    setOpenDay({ key: params.day });
    setView("calendar");
    setSession(null);
    router.setParams({ view: "", day: "" } as never);
  }, [params.day]);
  // The tab stays mounted: a later link to Calendar switches it too.
  useEffect(() => {
    if (asked) setView(asked);
  }, [asked]);
  // A tab the coach taps clears the link's `view`, so the next link sets
  // it afresh and switches the tab even if it asks for the same one.
  const show = (next: TodayView, sessionId: string | null = null) => {
    setView(next);
    setSession(sessionId);
    setOpenDay(null);
    if (params.view) router.setParams({ view: "" } as never);
  };

  return view === "calendar" ? (
    <CoachCalendarContainer
      onShowQueue={() => show("queue")}
      openSessionId={session}
      openDay={openDay}
      now={now}
    />
  ) : (
    <CoachTodayContainer
      onShowCalendar={(id) => show("calendar", id)}
      now={now}
    />
  );
}
