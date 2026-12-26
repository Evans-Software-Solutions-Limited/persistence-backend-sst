import { Redirect, useLocalSearchParams } from "expo-router";

import { useUserMode } from "@/state/user-mode";
import { FinishedWorkoutContainer } from "@/ui/containers/coachClients/FinishedWorkoutContainer";

/**
 * `/clients/[id]/finished/[sessionId]`: a client's finished workout as their
 * coach reads it (PER-262, canvas C14g). Coach mode only, like the other
 * client routes.
 */
export default function ClientFinishedWorkoutScreen() {
  const mode = useUserMode((s) => s.mode);
  const { id, sessionId } = useLocalSearchParams<{
    id: string;
    sessionId: string;
  }>();
  if (mode !== "coach" || !id || !sessionId) {
    return <Redirect href="/(app)/(tabs)" />;
  }
  return <FinishedWorkoutContainer />;
}
