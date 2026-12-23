import { Redirect, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback } from "react";

import { useUserMode } from "@/state/user-mode";
import { primeTrainPlan } from "@/ui/navigation/trainPlan";

/**
 * The old athlete Coach tab (PER-126). PER-242 moved it to Train › Plan; this
 * route stays so existing links and pushes still land there, on the coach or
 * session they name.
 */
export default function CoachTab() {
  // In coach mode there's no Train: the tab layout sends this route to Today.
  const isAthlete = useUserMode((s) => s.mode === "athlete");
  const params = useLocalSearchParams();
  // On focus, not on mount: this route stays mounted once opened, and each
  // link has to land on Plan.
  useFocusEffect(
    useCallback(() => {
      if (isAthlete) primeTrainPlan();
    }, [isAthlete]),
  );
  if (!isAthlete) return null;
  return (
    <Redirect href={{ pathname: "/(app)/(tabs)/train", params } as never} />
  );
}
