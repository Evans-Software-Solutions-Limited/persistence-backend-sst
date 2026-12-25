import { Ionicons } from "@expo/vector-icons";
import { Text, TouchableOpacity, View } from "react-native";
import { themedStyles, usePalette } from "@/ui/theme/ColourMode";
import { radius, space } from "@/ui/theme/tokens";
import { useT } from "@/ui/hooks/useT";
import { buttonHeight } from "@/shared/utils/fitWord";

/**
 * <GymsLockedPanel> — what the Train hub's `Gyms` segment shows to a user who
 * is not entitled to Loadout (AC-7.2b).
 *
 * ⚠ **Locked is NOT a taster.** Design § 5.2 is a hard gate: no free-tier code
 * path, no preview of real output. So this is a pitch and a CTA and nothing
 * else — no list, no empty state, no counts, no create button, and no gym data
 * behind it (`GymsSegmentContainer` does not mount `SavedGymsContainer`, so an
 * unentitled device never issues `GET /saved-gyms`). "Show the list greyed out"
 * would read better as an advert and is precisely what § 5.2 forbids.
 *
 * ⚠ **No price literal.** Same rule as `LoadoutEntryCard`: the number lives in
 * the upsell sheet, sourced from the live tier API. A hardcoded number is how a
 * retired figure survives a price change.
 */

export type GymsLockedPanelProps = {
  readonly onUpgrade: () => void;
};

export function GymsLockedPanel({ onUpgrade }: GymsLockedPanelProps) {
  const styles = useStyles();
  const { color } = usePalette();
  const t = useT();
  return (
    <View style={styles.root} testID="gyms-locked">
      <View style={styles.icon}>
        <Ionicons
          name="location-outline"
          size={22}
          color={color.$primaryText}
        />
      </View>

      <Text style={styles.title}>{t("account:gym.locked")}</Text>
      <Text style={styles.blurb}>{t("account:gym.lockedBody")}</Text>

      <View style={styles.pill}>
        <Text style={styles.pillText}>{t("account:loadout.premium")}</Text>
      </View>

      <TouchableOpacity
        style={[styles.cta, buttonHeight(46)]}
        onPress={onUpgrade}
        testID="gyms-locked-upgrade"
        accessibilityRole="button"
      >
        <Text style={styles.ctaText}>{t("account:loadout.seePremium")}</Text>
      </TouchableOpacity>
    </View>
  );
}

const useStyles = themedStyles(({ color }) => ({
  root: {
    margin: space.$base,
    padding: space.$lg,
    borderRadius: radius.$xl,
    backgroundColor: color.$cardRaised,
    borderWidth: 1,
    borderColor: color.$border,
    alignItems: "center",
    gap: space.$sm,
  },
  icon: {
    width: 44,
    height: 44,
    borderRadius: radius.$md,
    backgroundColor: color.$primaryDim,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontSize: 17,
    fontWeight: "700",
    color: color.$text,
    textAlign: "center",
  },
  blurb: {
    fontSize: 13,
    color: color.$text3,
    lineHeight: 19,
    textAlign: "center",
  },
  pill: {
    paddingHorizontal: space.$sm,
    paddingVertical: 3,
    borderRadius: radius.$pill,
    backgroundColor: color.$primaryDim,
  },
  pillText: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.8,
    color: color.$primaryText,
  },
  cta: {
    alignSelf: "stretch",
    height: 46,
    marginTop: space.$xs,
    borderRadius: radius.$lg,
    backgroundColor: color.$primary,
    outlineWidth: 1,
    outlineColor: color.$primaryEdge,
    outlineOffset: -1,
    alignItems: "center",
    justifyContent: "center",
  },
  ctaText: { fontSize: 14.5, fontWeight: "700", color: color.$primaryInk },
}));
