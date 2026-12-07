import { useEffect, useState } from "react";
import { useLocalSearchParams } from "expo-router";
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
  const params = useLocalSearchParams<{ view?: string }>();
  const asked: TodayView | null =
    params.view === "calendar" || params.view === "queue" ? params.view : null;
  const [view, setView] = useState<TodayView>(asked ?? "queue");
  // The tab stays mounted: a later link to Calendar switches it too.
  useEffect(() => {
    if (asked) setView(asked);
  }, [asked]);

  return view === "calendar" ? (
    <CoachCalendarContainer onShowQueue={() => setView("queue")} now={now} />
  ) : (
    <CoachTodayContainer onShowCalendar={() => setView("calendar")} now={now} />
  );
}
