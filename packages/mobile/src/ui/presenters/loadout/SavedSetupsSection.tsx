import { Ionicons } from "@expo/vector-icons";
import { Text, TouchableOpacity, View } from "react-native";
import type { WorkoutVariationSummary } from "@/domain/models/loadout";
import { hasGymEquipmentChanged } from "@/domain/services/loadout.service";
import { Pill } from "@/ui/components/foundation";
import { themedStyles, usePalette } from "@/ui/theme/ColourMode";
import { radius, space } from "@/ui/theme/tokens";
import { useT } from "@/ui/hooks/useT";
import { t } from "@persistence/i18n";

/**
 * <SavedSetupsSection> — the parent workout's variations, grouped under it
 * (T-2.8, AC-5.2, design D7 step 1's "Saved setups").
 *
 * ⚠ **The "Original · BASE" row is not decoration.** AC-5.1's whole promise is
 * that adapting never modifies the workout you built, and the only way a list of
 * variations makes that visible is by showing the original sitting alongside them
 * as a peer. Without it, three rows named after gyms read as though the workout
 * has been replaced by them.
 *
 * Renders nothing when there are no variations — an empty "Saved setups · 0"
 * header on a workout the user has never adapted is noise about a feature they
 * have not used.
 */

export type SavedSetupsSectionProps = {
  readonly variations: readonly WorkoutVariationSummary[];
  readonly onOpenVariation: (variationId: string) => void;
};

/** "3 swaps" / "1 swap" / "no swaps" — never a bare "0 swaps". */
function swapLabel(count: number): string {
  if (count <= 0) return t("account:loadout.setups.noSwaps");
  return t("account:loadout.setups.swaps", { count });
}

export function SavedSetupsSection({
  variations,
  onOpenVariation,
}: SavedSetupsSectionProps) {
  const styles = useStyles();
  const { color } = usePalette();
  const t = useT();
  if (variations.length === 0) return null;

  return (
    <View style={styles.section} testID="loadout-saved-setups">
      <View style={styles.headerRow}>
        <Text style={styles.eyebrow}>
          {t("account:loadout.setups.title", { number: variations.length })}
        </Text>
        <Text style={styles.headerNote}>
          {t("account:loadout.setups.note")}
        </Text>
      </View>

      <View style={styles.row}>
        <View style={styles.baseIcon}>
          <Ionicons name="barbell-outline" size={16} color={color.$text2} />
        </View>
        <View style={styles.rowBody}>
          <Text style={styles.rowTitle}>
            {t("account:loadout.setups.original")}
          </Text>
          <Text style={styles.rowSub}>
            {t("account:loadout.setups.originalBody")}
          </Text>
        </View>
        <View>
          <Pill tone="neutral" size="xs">
            {t("account:loadout.setups.base")}
          </Pill>
        </View>
      </View>

      {variations.map((variation) => {
        const gymUpdated = hasGymEquipmentChanged(variation);
        return (
          <TouchableOpacity
            key={variation.id}
            style={styles.row}
            onPress={() => onOpenVariation(variation.id)}
            testID={`loadout-variation-${variation.id}`}
            accessibilityRole="button"
            accessibilityLabel={
              gymUpdated
                ? t("account:loadout.setups.updatedLabel", {
                    name: variation.name,
                  })
                : variation.name
            }
          >
            <View style={styles.variationIcon}>
              <Ionicons
                name={gymUpdated ? "refresh-outline" : "location-outline"}
                size={16}
                color={color.$primaryText}
              />
            </View>
            <View style={styles.rowBody}>
              <Text style={styles.rowTitle} numberOfLines={1}>
                {/*
                  The gym name is the useful label, but it is LEFT JOINed and goes
                  null when the gym is deleted — and a variation outlives the gym it
                  was made for. Falling back to the variation's own name keeps the
                  row identifiable instead of blank.
                */}
                {variation.sourceGymName ?? variation.name}
              </Text>
              <Text
                style={[styles.rowSub, gymUpdated && styles.rowSubUpdated]}
                numberOfLines={1}
                testID={
                  gymUpdated
                    ? `loadout-variation-${variation.id}-gym-updated`
                    : undefined
                }
              >
                {gymUpdated
                  ? t("account:loadout.setups.updated")
                  : swapLabel(variation.swapCount)}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={15} color={color.$text3} />
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const useStyles = themedStyles(({ color }) => ({
  // No horizontal padding: this section is composed INTO an already-padded
  // scroll body (workout detail's `scrollContent`), and padding it again would
  // inset it from everything else on that screen.
  section: { marginTop: 28 },
  headerRow: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: space.$sm,
    paddingBottom: 6,
  },
  eyebrow: {
    fontSize: 10.5,
    lineHeight: 14,
    letterSpacing: 1,
    fontWeight: "600",
    color: color.$text3,
  },
  headerNote: {
    flexShrink: 1,
    fontSize: 10.5,
    lineHeight: 14,
    color: color.$text3,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.$md,
    minHeight: 60,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: color.$border2,
  },
  baseIcon: {
    width: 34,
    height: 34,
    borderRadius: radius.$md,
    backgroundColor: color.$surface2,
    alignItems: "center",
    justifyContent: "center",
  },
  variationIcon: {
    width: 34,
    height: 34,
    borderRadius: radius.$md,
    backgroundColor: color.$primaryDim,
    alignItems: "center",
    justifyContent: "center",
  },
  rowBody: { flex: 1, gap: 2 },
  rowTitle: {
    fontSize: 13.5,
    lineHeight: 18,
    fontWeight: "700",
    color: color.$text,
  },
  rowSub: { fontSize: 11, lineHeight: 15, color: color.$text3 },
  rowSubUpdated: { color: color.$warningText, fontWeight: "600" },
}));
