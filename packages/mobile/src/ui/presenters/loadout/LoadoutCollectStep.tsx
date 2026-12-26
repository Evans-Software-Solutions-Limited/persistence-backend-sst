import { Ionicons } from "@expo/vector-icons";
import { Text, TouchableOpacity, View } from "react-native";
import type { SavedGym } from "@/domain/models/loadout";
import { itemLabel } from "@/shared/utils";
import { Pill } from "@/ui/components/foundation";
import { LoadoutScaffold } from "./LoadoutScaffold";
import { themedStyles, usePalette } from "@/ui/theme/ColourMode";
import { radius, space } from "@/ui/theme/tokens";
import { useT } from "@/ui/hooks/useT";
import { fillSlots, slots } from "./textSlots";

/**
 * <LoadoutCollectStep> — "What have you got today?" (T-2.3, AC-2.1/2.2/2.3,
 * design D7 step 2).
 *
 * Three ways in, and the ORDER is the design's claim about which is fastest, not
 * a ranking of which is trustworthy:
 *
 *   - **Scan** — one photo. Badged FASTEST, and hidden entirely when the scan is
 *     unavailable (see `scanAvailable`).
 *   - **Pick equipment** — the checklist.
 *   - **Reuse a saved gym** — below a divider, because it only exists once the
 *     user has been here before.
 *
 * ⚠ **The picker and saved gyms are the FLOOR, not fallbacks** (design § 1b).
 * E1's 0.966 scan recall was measured on mostly-stock photos and is a ceiling
 * rather than a real-world rate, so Loadout has to be complete without the scan.
 * That is why `scanAvailable` can drop the scan option and leave a coherent
 * screen rather than a broken one — and why the scan is not the default.
 */

export type LoadoutCollectStepProps = {
  readonly workoutName: string;
  /** False hides the scan entirely (kill switch / offline). */
  readonly scanAvailable: boolean;
  readonly savedGyms: readonly SavedGym[];
  readonly isLoadingGyms: boolean;
  readonly onBack: () => void;
  readonly onScan: () => void;
  readonly onManual: () => void;
  readonly onUseGym: (gym: SavedGym) => void;
};

export function LoadoutCollectStep({
  workoutName,
  scanAvailable,
  savedGyms,
  isLoadingGyms,
  onBack,
  onScan,
  onManual,
  onUseGym,
}: LoadoutCollectStepProps) {
  const styles = useStyles();
  const { color, pick } = usePalette();
  const t = useT();
  return (
    <LoadoutScaffold
      title={t("account:loadout.collect.title")}
      onBack={onBack}
      backIcon="close"
      backLabel={t("account:loadout.collect.close")}
      testID="loadout-collect"
    >
      <View style={styles.intro}>
        <Text style={styles.heading}>
          {t("account:loadout.collect.heading")}
        </Text>
        <Text style={styles.blurb}>
          {fillSlots(t("account:loadout.collect.blurb", slots("workout")), {
            workout: <Text style={styles.blurbStrong}>{workoutName}</Text>,
          })}
        </Text>
      </View>

      {scanAvailable ? (
        <SourceOption
          icon="camera-outline"
          title={t("account:gym.start.scan")}
          subtitle={t("account:loadout.collect.scanBody")}
          badge={t("account:gym.start.fastest")}
          onPress={onScan}
          testID="loadout-collect-scan"
        />
      ) : null}

      <SourceOption
        icon="grid-outline"
        title={t("account:gym.start.pick")}
        subtitle={t("account:gym.start.pickBody")}
        onPress={onManual}
        testID="loadout-collect-manual"
      />

      {savedGyms.length > 0 ? (
        <View style={styles.gyms}>
          <View style={styles.dividerRow}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerLabel}>
              {t("account:loadout.collect.reuse")}
            </Text>
            <View style={styles.dividerLine} />
          </View>
          {savedGyms.map((gym) => (
            <TouchableOpacity
              key={gym.id}
              style={styles.gymRow}
              onPress={() => onUseGym(gym)}
              testID={`loadout-collect-gym-${gym.id}`}
              accessibilityRole="button"
              accessibilityLabel={`${gym.name}, ${itemLabel(gym.equipmentTypeIds.length)}`}
            >
              <View style={styles.gymIcon}>
                <Ionicons
                  name="location-outline"
                  size={16}
                  color={color.$primaryText}
                />
              </View>
              <Text style={styles.gymName} numberOfLines={1}>
                {gym.name}
              </Text>
              <Text style={styles.gymCount}>
                {itemLabel(gym.equipmentTypeIds.length)}
              </Text>
            </TouchableOpacity>
          ))}
          <View style={styles.manageRow}>
            <Ionicons
              name="settings-outline"
              size={13}
              color={pick(color.$text4, color.$text3)}
            />
            <Text style={styles.manageText}>
              {t("account:loadout.collect.manage")}
            </Text>
          </View>
        </View>
      ) : isLoadingGyms ? (
        // Deliberately quiet: saved gyms are an optional accelerator, and a
        // spinner over an empty area would imply the screen is not yet usable
        // when both real options above it already are.
        <Text style={styles.gymsLoading} testID="loadout-collect-gyms-loading">
          {t("account:loadout.collect.checking")}
        </Text>
      ) : null}
    </LoadoutScaffold>
  );
}

function SourceOption({
  icon,
  title,
  subtitle,
  badge,
  onPress,
  testID,
}: {
  readonly icon: keyof typeof Ionicons.glyphMap;
  readonly title: string;
  readonly subtitle: string;
  readonly badge?: string;
  readonly onPress: () => void;
  readonly testID: string;
}) {
  const styles = useStyles();
  const { color } = usePalette();
  return (
    <TouchableOpacity
      style={styles.option}
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={title}
    >
      <View style={styles.optionIcon}>
        <Ionicons name={icon} size={22} color={color.$primaryText} />
      </View>
      <View style={styles.optionBody}>
        <View style={styles.optionTitleRow}>
          <Text style={styles.optionTitle}>{title}</Text>
          {badge ? (
            <Pill tone="primary" size="xs">
              {badge}
            </Pill>
          ) : null}
        </View>
        <Text style={styles.optionSub}>{subtitle}</Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={color.$text3} />
    </TouchableOpacity>
  );
}

const useStyles = themedStyles(({ color, pick }) => ({
  intro: { gap: space.$sm, paddingTop: space.$xs },
  heading: { fontSize: 24, fontWeight: "800", color: color.$text },
  blurb: { fontSize: 13.5, color: color.$text2, lineHeight: 20 },
  blurbStrong: { color: color.$text, fontWeight: "700" },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.$base,
    padding: space.$base,
    borderRadius: radius.$xl,
    backgroundColor: color.$surface,
    borderWidth: 1,
    borderColor: color.$border2,
  },
  optionIcon: {
    width: 46,
    height: 46,
    borderRadius: radius.$lg,
    backgroundColor: color.$primaryDim,
    alignItems: "center",
    justifyContent: "center",
  },
  optionBody: { flex: 1, gap: 2 },
  optionTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.$sm,
  },
  optionTitle: { fontSize: 15, fontWeight: "700", color: color.$text },
  optionSub: { fontSize: 12, color: color.$text3, lineHeight: 17 },
  gyms: { gap: space.$sm },
  dividerRow: { flexDirection: "row", alignItems: "center", gap: space.$md },
  dividerLine: { flex: 1, height: 1, backgroundColor: color.$border2 },
  dividerLabel: {
    fontSize: 10,
    letterSpacing: 1,
    fontWeight: "700",
    color: pick(color.$text4, color.$text3),
  },
  gymRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.$md,
    padding: space.$md,
    borderRadius: radius.$lg,
    backgroundColor: color.$cardRaised,
    borderWidth: 1,
    borderColor: color.$border,
  },
  gymIcon: {
    width: 34,
    height: 34,
    borderRadius: radius.$md,
    backgroundColor: color.$primaryDim,
    alignItems: "center",
    justifyContent: "center",
  },
  gymName: { flex: 1, fontSize: 13.5, fontWeight: "700", color: color.$text },
  gymCount: { fontSize: 10.5, color: pick(color.$text4, color.$text3) },
  manageRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.$xs,
    paddingTop: space.$xs,
  },
  manageText: { fontSize: 11, color: pick(color.$text4, color.$text3) },
  gymsLoading: { fontSize: 11.5, color: pick(color.$text4, color.$text3) },
}));
