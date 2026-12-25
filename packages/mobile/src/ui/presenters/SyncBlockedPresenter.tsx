import React from "react";
import { ScrollView, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { SubscriptionTierName } from "@/domain/models/subscription";
import type { SyncQueueEntry } from "@/domain/ports/storage.port";
import { themedStyles, usePalette } from "@/ui/theme/ColourMode";
import {
  featureName,
  planName,
  pricePerMonth,
  syncEntryParts,
} from "@/ui/components/subscription/planText";
import { useT } from "@/ui/hooks/useT";
import { t } from "@persistence/i18n";

/**
 * Sync-blocked review screen — pure presenter.
 *
 * Spec: specs/11-payments-subscriptions/design.md
 *       § Sync-queue entitlement handling (M10.6) > UI
 * Satisfies: requirements.md AC 12.5
 *
 * Renders blocked entries grouped by the verdict's upgrade target
 * tier. Each group surfaces:
 *   - The feature label + tier-upgrade hint ("Unlimited workouts
 *     requires Premium · 5 items")
 *   - A summary line per entry (entityType + relative timestamp)
 *   - Primary CTA: "Upgrade to <tier> and retry" → onUpgrade(group)
 *     Or — when `upgradeTo === null` — "Contact support" instead.
 *   - Secondary CTA: "Discard these items" → onDiscardGroup(group),
 *     which the container wraps in a confirmation modal before
 *     calling `storage.discardEntries(...)`.
 *
 * Empty state: friendly "all clear" copy — happens after the user
 * resolves the last blocked entry (upgrade succeeds + auto-retry
 * lands, or they discard everything).
 */

export interface SyncBlockedGroup {
  /**
   * Stable key for React lists — `upgradeTo ?? "no-upgrade"`. Groups
   * with the same upgrade target merge regardless of feature so the
   * user sees one CTA per upgrade decision, not one per feature.
   */
  key: string;
  upgradeTo: SubscriptionTierName | null;
  upgradePriceMonthly: number | null;
  entries: SyncQueueEntry[];
}

export interface SyncBlockedPresenterProps {
  groups: SyncBlockedGroup[];
  onUpgrade: (group: SyncBlockedGroup) => void;
  onDiscardGroup: (group: SyncBlockedGroup) => void;
  onContactSupport: () => void;
}

function describeEntry(entry: SyncQueueEntry): string {
  const verdict = entry.entitlementVerdict;
  return t("account:sync.entryBlocked", {
    ...syncEntryParts(entry),
    feature: verdict
      ? featureName(verdict.feature)
      : syncEntryParts(entry).item,
  });
}

export function SyncBlockedPresenter({
  groups,
  onUpgrade,
  onDiscardGroup,
  onContactSupport,
}: SyncBlockedPresenterProps) {
  const t = useT();
  const styles = useStyles();
  const { color } = usePalette();
  if (groups.length === 0) {
    return (
      <View style={styles.emptyContainer} testID="sync-blocked-empty">
        <Ionicons
          name="checkmark-circle-outline"
          size={48}
          color={color.$successText}
        />
        <Text style={styles.emptyTitle}>{t("account:sync.clear")}</Text>
        <Text style={styles.emptyBody}>{t("account:sync.blocked.none")}</Text>
      </View>
    );
  }

  return (
    <ScrollView
      contentContainerStyle={styles.scrollContent}
      testID="sync-blocked-list"
    >
      {groups.map((group) => {
        const hasUpgrade = group.upgradeTo !== null;
        const tierLabel = group.upgradeTo ? planName(group.upgradeTo) : null;
        const countLabel = t("account:sync.items", {
          count: group.entries.length,
        });
        const priceLabel =
          group.upgradePriceMonthly !== null
            ? pricePerMonth(group.upgradePriceMonthly)
            : null;

        return (
          <View
            key={group.key}
            style={styles.card}
            testID={`sync-blocked-group-${group.key}`}
          >
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle}>
                {tierLabel
                  ? t("account:sync.blocked.requires", { plan: tierLabel })
                  : t("account:sync.blocked.topTier")}
              </Text>
              <Text style={styles.cardCount}>{countLabel}</Text>
            </View>

            {priceLabel && <Text style={styles.priceLine}>{priceLabel}</Text>}

            <View style={styles.entriesList}>
              {group.entries.map((entry) => (
                <View
                  key={entry.id}
                  style={styles.entryRow}
                  testID={`sync-blocked-entry-${entry.id}`}
                >
                  <Ionicons
                    name="lock-closed-outline"
                    size={14}
                    color={color.$text3}
                  />
                  <Text style={styles.entryText} numberOfLines={2}>
                    {describeEntry(entry)}
                  </Text>
                </View>
              ))}
            </View>

            <View style={styles.ctaRow}>
              {hasUpgrade ? (
                <TouchableOpacity
                  style={styles.primaryButton}
                  onPress={() => onUpgrade(group)}
                  activeOpacity={0.7}
                  testID={`sync-blocked-upgrade-${group.key}`}
                >
                  <Text style={styles.primaryButtonText}>
                    {t("account:sync.blocked.upgradeRetry", {
                      plan: tierLabel,
                    })}
                  </Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={styles.primaryButton}
                  onPress={onContactSupport}
                  activeOpacity={0.7}
                  testID={`sync-blocked-contact-${group.key}`}
                >
                  <Text style={styles.primaryButtonText}>
                    {t("account:sync.blocked.support")}
                  </Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={styles.secondaryButton}
                onPress={() => onDiscardGroup(group)}
                activeOpacity={0.7}
                testID={`sync-blocked-discard-${group.key}`}
              >
                <Text style={styles.secondaryButtonText}>
                  {t("account:sync.blocked.discard")}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
}

const useStyles = themedStyles(({ color, shadowOpacity }) => ({
  scrollContent: {
    padding: 16,
    gap: 16,
  },
  card: {
    backgroundColor: color.$surface,
    borderRadius: 16,
    padding: 24,
    shadowColor: color.$shadow,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: shadowOpacity(0.15),
    shadowRadius: 8,
    elevation: 4,
    gap: 8,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: color.$text,
  },
  cardCount: {
    fontSize: 13,
    fontWeight: "600",
    color: color.$text2,
  },
  priceLine: {
    fontSize: 14,
    fontWeight: "600",
    color: color.$primaryText,
  },
  entriesList: {
    gap: 4,
    marginTop: 4,
  },
  entryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  entryText: {
    fontSize: 13,
    color: color.$text2,
    flex: 1,
  },
  ctaRow: {
    gap: 8,
    marginTop: 8,
  },
  primaryButton: {
    backgroundColor: color.$primary,
    outlineWidth: 1,
    outlineColor: color.$primaryEdge,
    outlineOffset: -1,
    paddingVertical: 8 + 2,
    paddingHorizontal: 16,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryButtonText: {
    fontSize: 15,
    fontWeight: "600",
    color: color.$ink,
  },
  secondaryButton: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryButtonText: {
    fontSize: 14,
    fontWeight: "600",
    color: color.$text3,
  },
  emptyContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 32,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: color.$text,
  },
  emptyBody: {
    fontSize: 14,
    color: color.$text2,
    textAlign: "center",
  },
}));
