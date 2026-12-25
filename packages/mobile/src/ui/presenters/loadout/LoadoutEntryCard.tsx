import { Ionicons } from "@expo/vector-icons";
import { Text, TouchableOpacity, View } from "react-native";
import { Pill } from "@/ui/components/foundation";
import { themedStyles, usePalette } from "@/ui/theme/ColourMode";
import { radius, space } from "@/ui/theme/tokens";
import { useT } from "@/ui/hooks/useT";

/**
 * <LoadoutEntryCard> — the "Adapt to your gym" affordance on workout detail
 * (T-2.2, design D7 step 1).
 *
 * Renders in both states from one card rather than hiding when locked: a user
 * who cannot see the feature cannot want it, and design § 5.2 makes the paywall
 * a **conversion surface** — there is no free taster to fall back on, so the
 * locked state is the only place the value proposition gets made.
 *
 * ⚠ **No price here.** The card says what the feature does and that it is
 * Premium+; the number lives in the upsell sheet, sourced from the catalog. A
 * literal on a card is exactly how the prototype's retired `£19.99` would have
 * shipped past a price change.
 */

export type LoadoutEntryCardProps = {
  /** From `useLoadoutGate`. Only meaningful once `pending` is false. */
  readonly locked: boolean;
  /**
   * The subscription hasn't resolved yet.
   *
   * ⚠ A third state, not a synonym for `locked`. The verdict denies a null
   * subscription on purpose, so during the cold-start `/subscriptions/me` round
   * trip a paying Premium+ user looks exactly like a free one — and showing them
   * a padlock for a feature they bought is worse than showing them nothing.
   */
  readonly pending?: boolean;
  /** A saved setup re-runs its root workout and replaces this variation. */
  readonly mode?: "adapt" | "readapt";
  /** False for ad-hoc setups and setups whose saved gym was deleted. */
  readonly linkedGymAvailable?: boolean;
  readonly gymUpdated?: boolean;
  readonly onPress: () => void;
};

export function LoadoutEntryCard({
  locked,
  pending = false,
  mode = "adapt",
  linkedGymAvailable = true,
  gymUpdated = false,
  onPress,
}: LoadoutEntryCardProps) {
  const styles = useStyles();
  const { color } = usePalette();
  const t = useT();
  const isReadapt = mode === "readapt";
  const title = isReadapt
    ? t("account:loadout.entry.readapt")
    : t("account:loadout.entry.adapt");
  const subtitle = pending
    ? isReadapt
      ? t("account:loadout.entry.preparing")
      : t("account:loadout.entry.adaptBody")
    : gymUpdated
      ? t("account:loadout.entry.changed")
      : isReadapt
        ? linkedGymAvailable
          ? t("account:loadout.entry.rerunGym")
          : t("account:loadout.entry.rerun")
        : locked
          ? t("account:loadout.entry.lockedBody")
          : t("account:loadout.entry.adaptBody");

  return (
    <TouchableOpacity
      style={[styles.card, pending && styles.cardPending]}
      onPress={onPress}
      disabled={pending}
      testID="loadout-entry-card"
      accessibilityRole="button"
      accessibilityState={{ disabled: pending }}
      accessibilityLabel={
        locked ? t("account:loadout.entry.lockedLabel", { title }) : title
      }
    >
      <View style={styles.icon}>
        <Ionicons
          name={pending ? "sparkles" : locked ? "lock-closed" : "sparkles"}
          size={18}
          color={color.$primaryText}
        />
      </View>
      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Text style={styles.title}>{title}</Text>
          <Pill tone="primary" size="xs">
            {t("account:loadout.premium")}
          </Pill>
        </View>
        <Text style={styles.subtitle}>{subtitle}</Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={color.$primaryText} />
    </TouchableOpacity>
  );
}

const useStyles = themedStyles(({ color }) => ({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.$md,
    paddingVertical: 14,
    // Whatever comes before this on the page already ends in a line.
    borderBottomWidth: 1,
    borderBottomColor: color.$border2,
  },
  cardPending: { opacity: 0.6 },
  icon: {
    width: 36,
    height: 36,
    borderRadius: radius.$md,
    backgroundColor: color.$primaryDim,
    alignItems: "center",
    justifyContent: "center",
  },
  body: { flex: 1, gap: 3 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: space.$sm },
  title: {
    flexShrink: 1,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "700",
    color: color.$text,
  },
  subtitle: { fontSize: 12, color: color.$text3, lineHeight: 17 },
}));
