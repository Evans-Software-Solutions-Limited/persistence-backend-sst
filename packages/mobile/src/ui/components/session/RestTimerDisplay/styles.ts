import { themedStyles } from "@/ui/theme/ColourMode";

export const useStyles = themedStyles(({ color }) => ({
  container: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: color.$bg,
    justifyContent: "center",
    alignItems: "center",
    zIndex: 2000,
    elevation: 20,
  },
  content: {
    alignItems: "center",
    width: "100%",
    paddingHorizontal: 32,
  },
  timerContainer: {
    alignItems: "center",
    marginBottom: 32 * 2,
  },
  timerText: {
    fontSize: 72,
    fontWeight: "700",
    color: color.$primaryText,
    marginVertical: 24,
    fontVariant: ["tabular-nums"],
  },
  timerLabel: {
    fontSize: 16,
    fontWeight: "400",
    lineHeight: 24,
    color: color.$text2,
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  buttonContainer: {
    width: "100%",
    maxWidth: 300,
  },
  stopButton: {
    paddingVertical: 16,
    paddingHorizontal: 24,
    borderRadius: 12,
    backgroundColor: color.$surface2,
    borderWidth: 1,
    borderColor: color.$surface3,
    alignItems: "center",
    justifyContent: "center",
  },
  stopButtonText: {
    fontSize: 16,
    lineHeight: 24,
    color: color.$text,
    fontWeight: "600",
  },
}));
