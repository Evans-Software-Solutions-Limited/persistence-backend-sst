import { Ionicons } from "@expo/vector-icons";
import { Text, TouchableOpacity, View } from "react-native";
import { LoadingSpinner } from "@/ui/components/LoadingSpinner";
import { TextInput } from "@/ui/components/foundation/TextInput";
import type { EquipmentPickerGroup } from "@/domain/services/loadout.service";
import { itemLabel } from "@/shared/utils";
import { Pill } from "@/ui/components/foundation";
import { EquipmentChipGrid } from "./EquipmentChipGrid";
import { LoadoutScaffold } from "./LoadoutScaffold";
import { themedStyles, usePalette } from "@/ui/theme/ColourMode";
import { radius, space } from "@/ui/theme/tokens";
import { useT } from "@/ui/hooks/useT";
import { buttonHeight } from "@/shared/utils/fitWord";

/**
 * <LoadoutManualStep> — the grouped equipment checklist plus name + save toggle
 * (T-2.4, AC-2.2, design D7 step 4).
 *
 * ⚠ **The groups come from the API, never from a constant here.** `groups` is
 * built by `groupEquipmentForPicker` off each `ReferenceEntry.category`, so
 * seeding a new equipment type needs no app release, and an uncategorised row
 * still lands in "Other" and stays selectable rather than vanishing. A hardcoded
 * client list is how a real piece of equipment becomes silently unreachable —
 * the same failure T-E.10 already demonstrated on the seeder side.
 *
 * ⚠ **The CTA counts SELECTED items, not available ones**, and is disabled at
 * zero. An adaptation against an empty kit is not a useful answer: every loadable
 * row would go unresolved and the review step would be a list of holes.
 */

export type LoadoutManualStepProps = {
  readonly groups: readonly EquipmentPickerGroup[];
  readonly selectedIds: ReadonlySet<string>;
  readonly onToggle: (equipmentTypeId: string) => void;
  readonly name: string;
  readonly onNameChange: (name: string) => void;
  readonly saveAsGym: boolean;
  readonly onToggleSave: () => void;
  /** True while the equipment reference list is being (re)fetched and we have nothing. */
  readonly isLoading: boolean;
  readonly onBack: () => void;
  readonly onAdapt: () => void;
};

export function LoadoutManualStep({
  groups,
  selectedIds,
  onToggle,
  name,
  onNameChange,
  saveAsGym,
  onToggleSave,
  isLoading,
  onBack,
  onAdapt,
}: LoadoutManualStepProps) {
  const styles = useStyles();
  const { color } = usePalette();
  const t = useT();
  const count = selectedIds.size;
  const canAdapt = count > 0;

  return (
    <LoadoutScaffold
      title={t("account:gym.start.pick")}
      onBack={onBack}
      testID="loadout-manual"
      trailing={
        <Pill tone={canAdapt ? "primary" : "neutral"} size="sm">
          {t("account:loadout.manual.selected", { number: count })}
        </Pill>
      }
      footer={
        <View style={styles.footer}>
          <View style={styles.nameRow}>
            <TextInput
              style={styles.nameInput}
              value={name}
              onChangeText={onNameChange}
              placeholder={t("account:loadout.manual.namePlaceholder")}
              placeholderTextColor={color.$placeholder}
              testID="loadout-manual-name"
              accessibilityLabel={t("account:gym.nameThis")}
              returnKeyType="done"
            />
            <TouchableOpacity
              style={[styles.saveToggle, saveAsGym && styles.saveToggleOn]}
              onPress={onToggleSave}
              testID="loadout-manual-save-toggle"
              accessibilityRole="switch"
              accessibilityLabel={t("account:loadout.manual.saveLabel")}
              accessibilityState={{ checked: saveAsGym }}
            >
              <Ionicons
                name={saveAsGym ? "bookmark" : "bookmark-outline"}
                size={15}
                color={saveAsGym ? color.$primaryText : color.$text3}
              />
              <Text style={[styles.saveText, saveAsGym && styles.saveTextOn]}>
                {t("account:loadout.manual.save")}
              </Text>
            </TouchableOpacity>
          </View>
          <TouchableOpacity
            style={[
              styles.cta,
              buttonHeight(52),
              !canAdapt && styles.ctaDisabled,
            ]}
            onPress={onAdapt}
            disabled={!canAdapt}
            testID="loadout-manual-adapt"
            accessibilityRole="button"
            accessibilityState={{ disabled: !canAdapt }}
          >
            <Text style={[styles.ctaText, !canAdapt && styles.ctaTextDisabled]}>
              {canAdapt
                ? t("account:loadout.manual.adaptTo", {
                    items: itemLabel(count),
                  })
                : t("account:loadout.manual.pickFirst")}
            </Text>
          </TouchableOpacity>
        </View>
      }
    >
      {isLoading && groups.length === 0 ? (
        <View style={styles.loader} testID="loadout-manual-loading">
          <LoadingSpinner
            accessibilityLabel={t("account:gym.loadingEquipment")}
          />
        </View>
      ) : null}

      {!isLoading && groups.length === 0 ? (
        <Text style={styles.loading} testID="loadout-manual-empty">
          {t("account:gym.equipmentFailed")}
        </Text>
      ) : null}

      <EquipmentChipGrid
        groups={groups}
        selectedIds={selectedIds}
        onToggle={onToggle}
      />
    </LoadoutScaffold>
  );
}

const useStyles = themedStyles(({ color }) => ({
  loader: { paddingVertical: space.$2xl, alignItems: "center" },
  loading: { fontSize: 13, color: color.$text3, lineHeight: 19 },
  footer: { flex: 1, gap: space.$sm },
  nameRow: { flexDirection: "row", alignItems: "center", gap: space.$sm },
  nameInput: {
    flex: 1,
    height: 44,
    borderRadius: radius.$md,
    paddingHorizontal: space.$md,
    backgroundColor: color.$surface2,
    borderWidth: 1,
    borderColor: color.$border,
    color: color.$text,
    fontSize: 13.5,
  },
  saveToggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.$xs,
    height: 44,
    paddingHorizontal: space.$md,
    borderRadius: radius.$md,
    borderWidth: 1,
    borderColor: color.$border2,
    backgroundColor: color.$surface2,
  },
  saveToggleOn: {
    borderColor: color.$primaryLine,
    backgroundColor: color.$primaryDim,
  },
  saveText: { fontSize: 12, fontWeight: "700", color: color.$text3 },
  saveTextOn: { color: color.$primaryText },
  cta: {
    height: 52,
    borderRadius: radius.$lg,
    backgroundColor: color.$primary,
    outlineWidth: 1,
    outlineColor: color.$primaryEdge,
    outlineOffset: -1,
    alignItems: "center",
    justifyContent: "center",
  },
  ctaDisabled: {
    backgroundColor: color.$surface3,
    outlineColor: "transparent",
  },
  ctaText: { fontSize: 15, fontWeight: "700", color: color.$primaryInk },
  ctaTextDisabled: { color: color.$text4 },
}));
