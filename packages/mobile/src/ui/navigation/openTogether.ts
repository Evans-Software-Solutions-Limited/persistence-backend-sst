import { router } from "expo-router";
import { useTrainSegment } from "@/ui/hooks/useTrainSegment";

/** To Train › Together, closing whatever is open above the tabs. */
export function openTogether() {
  const train = useTrainSegment.getState();
  train.setPendingSegment("Together");
  train.setSegment("Together");
  router.dismissTo("/(app)/(tabs)/train" as never);
}
