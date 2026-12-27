import { GEIST_MONO_FAMILY } from "@/ui/theme/fonts";
import { themedStyles } from "@/ui/theme/ColourMode";

/** The active session header's two-line title: workout name over the timer. */
export const useStyles = themedStyles(({ color }) => ({
  centerSection: {
    alignItems: "center",
  },
  workoutName: {
    fontSize: 15,
    fontWeight: "600",
    color: color.$text,
  },
  timerSection: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 2,
  },
  timer: {
    fontFamily: GEIST_MONO_FAMILY,
    fontSize: 12,
    fontWeight: "600",
    color: color.$primaryText,
  },
}));
