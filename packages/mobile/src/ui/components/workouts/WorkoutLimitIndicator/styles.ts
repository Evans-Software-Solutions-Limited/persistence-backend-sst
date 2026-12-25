import { themedStyles } from "@/ui/theme/ColourMode";

export const useStyles = themedStyles(({ color, pick, wash }) => ({
  container: {
    marginBottom: 24,
  },
  limitCard: {
    backgroundColor: pick("rgba(255, 183, 77, 0.15)", wash("warning", 0.15)),
    borderRadius: 12,
    padding: 24,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 16,
    borderWidth: 2,
    borderColor: color.$warningLine,
  },
  limitContent: {
    flex: 1,
  },
  limitTitle: {
    fontSize: 18,
    lineHeight: 24,
    color: color.$text,
    fontWeight: "700",
    marginBottom: 4,
  },
  limitMessage: {
    fontSize: 14,
    fontWeight: "400",
    lineHeight: 20,
    color: color.$text,
    marginBottom: 16,
  },
  upgradeButton: {
    backgroundColor: color.$warning,
    outlineWidth: 1,
    outlineColor: color.$warningEdge,
    outlineOffset: -1,
    borderRadius: 4,
    paddingVertical: 8,
    paddingHorizontal: 16,
    alignSelf: "flex-start",
  },
  upgradeButtonText: {
    fontSize: 14,
    lineHeight: 20,
    color: color.$text,
    fontWeight: "600",
  },
}));
