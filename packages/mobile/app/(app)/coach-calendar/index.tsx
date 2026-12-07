import { Redirect } from "expo-router";

import { coachCalendarRoutes } from "@/ui/containers/coachCalendar/routes";

/**
 * `/coach-calendar` — kept for old links. PER-195 (canvas C4b): the
 * calendar is Today's Calendar tab now, so this opens it there. An athlete
 * lands on their own Home, which has no Calendar tab.
 */
export default function CoachCalendarScreen() {
  return <Redirect href={coachCalendarRoutes.calendar() as never} />;
}
