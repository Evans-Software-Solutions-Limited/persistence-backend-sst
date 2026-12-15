import { Redirect } from "expo-router";

import { useUserMode } from "@/state/user-mode";
import { CoachPlanViewContainer } from "@/ui/containers/coachMealPlans/CoachPlanViewContainer";

/**
 * `/coach-meal-plans/view?id=` — a library plan, read-only, with Edit,
 * Assign to a client and the ⋯ menu. Coach mode only.
 */
export default function CoachPlanViewScreen() {
  const mode = useUserMode((s) => s.mode);
  if (mode !== "coach") return <Redirect href="/(app)/(tabs)" />;
  return <CoachPlanViewContainer />;
}
