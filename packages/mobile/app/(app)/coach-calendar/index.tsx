import { Redirect } from "expo-router";

import { useUserMode } from "@/state/user-mode";
import { CoachCalendarContainer } from "@/ui/containers/CoachCalendarContainer";

/**
 * `/coach-calendar` — the coach's calendar (canvas C4b, PER-144 part 2),
 * opened from the Calendar icon in the Today header (Brad, 29 Nov). Coach
 * mode only: an athlete who lands here is sent home.
 */
export default function CoachCalendarScreen() {
  const mode = useUserMode((s) => s.mode);
  if (mode !== "coach") return <Redirect href="/(app)/(tabs)" />;
  return <CoachCalendarContainer />;
}
