import { useFocusEffect, useRouter } from "expo-router";
import { useCallback } from "react";

import { CHAT_ROUTE } from "@/application/notifications/chatPushRoute";
import { useUserMode } from "@/state/user-mode";

/**
 * The old coach Messages tab (PER-129). PER-242 made Messages a page over the
 * tabs, opened from the header; this route stays so an old link still opens
 * it, with Today underneath to go back to.
 */
export default function MessagesTab() {
  const router = useRouter();
  // In athlete mode the tab layout sends this route Home.
  const isCoach = useUserMode((s) => s.mode === "coach");
  useFocusEffect(
    useCallback(() => {
      if (!isCoach) return;
      router.navigate("/(app)/(tabs)" as never);
      router.push(CHAT_ROUTE as never);
    }, [isCoach, router]),
  );
  return null;
}
