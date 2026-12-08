import { Redirect, useLocalSearchParams } from "expo-router";

import { useUserMode } from "@/state/user-mode";
import { ClientDetailContainer } from "@/ui/containers/ClientDetailContainer";
import { CoachStackTabBar } from "@/ui/containers/CoachStackTabBar";

/**
 * `/clients/[id]` — the full single-scroll Client Detail screen (M8 Coach
 * Phase 5). Ports `design-source/screens/client-detail.jsx` 1:1.
 *
 * PER-185 (canvas C3b, C3.xb): the coach tab bar stays on screen here, with
 * Clients lit. The route stays a stack route outside the tabs, so Today,
 * Clients, Messages, Calendar, notifications and deep links all still open
 * it; it draws the bar itself.
 *
 * Coach-mode gate: this route is only meaningful in coach mode, so an athlete
 * who lands here (deep link, or the eligibility watchdog demoting mid-view) is
 * bounced home — mirroring the habits sub-route + tab layout guards.
 */
export default function ClientDetailScreen() {
  const mode = useUserMode((s) => s.mode);
  const { id } = useLocalSearchParams<{ id: string }>();

  if (mode !== "coach" || !id) {
    return <Redirect href="/(app)/(tabs)" />;
  }
  return <ClientDetailContainer bottomBar={<CoachStackTabBar />} />;
}
