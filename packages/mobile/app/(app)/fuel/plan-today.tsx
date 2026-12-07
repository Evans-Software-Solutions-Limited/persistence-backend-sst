import { useEffect } from "react";
import { Redirect } from "expo-router";
import { usePlanSheets } from "@/state/plan-sheets";

/**
 * `/(app)/fuel/plan-today` — kept for old links only (PER-178).
 *
 * The old Today's plan screen is retired: on the canvas a saved plan lives on
 * the Fuel Plan tab (nn4, "Retire PlanTodayPresenter"). An old deep link or a
 * stale navigation state opens Fuel on Plan instead of a "not found" screen.
 */
export default function PlanTodayRedirect() {
  useEffect(() => {
    usePlanSheets.getState().showFuelSection("plan");
  }, []);
  return <Redirect href="/(app)/(tabs)/fuel" />;
}
