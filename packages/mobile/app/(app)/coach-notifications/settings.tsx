import { Redirect } from "expo-router";

import { useUserMode } from "@/state/user-mode";
import { CoachNotificationSettingsContainer } from "@/ui/containers/CoachNotificationSettingsContainer";

/**
 * `/coach-notifications/settings` — the coach's notification settings
 * (canvas C6e, PER-131 part 2), opened from Notifications. Coach mode only.
 */
export default function CoachNotificationSettingsScreen() {
  const mode = useUserMode((s) => s.mode);
  if (mode !== "coach") return <Redirect href="/(app)/(tabs)" />;
  return <CoachNotificationSettingsContainer />;
}
