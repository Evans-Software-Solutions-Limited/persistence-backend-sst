import { GEIST_MONO_FAMILY } from "@/ui/theme/fonts";
import { color } from "@/ui/theme/tokens";

/** The active session header's two-line title: workout name over the timer. */
export const styles = {
  centerSection: {
    alignItems: "center" as const,
  },
  workoutName: {
    fontSize: 15,
    fontWeight: "600" as const,
    color: color.$text,
  },
  timerSection: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    marginTop: 2,
  },
  timer: {
    fontFamily: GEIST_MONO_FAMILY,
    fontSize: 12,
    fontWeight: "600" as const,
    color: color.$primary,
  },
};
