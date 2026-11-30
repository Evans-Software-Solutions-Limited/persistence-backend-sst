import { Redirect } from "expo-router";

import { useUserMode } from "@/state/user-mode";
import { CoachNotificationsContainer } from "@/ui/containers/CoachNotificationsContainer";

/**
 * `/coach-notifications` — the coach's Notifications page (canvas C10k/l,
 * PER-131 part 2), opened from the bell in the Today header (Brad, 29 Nov).
 * Coach mode only: an athlete who lands here is sent home.
 */
export default function CoachNotificationsScreen() {
  const mode = useUserMode((s) => s.mode);
  if (mode !== "coach") return <Redirect href="/(app)/(tabs)" />;
  return <CoachNotificationsContainer />;
}
