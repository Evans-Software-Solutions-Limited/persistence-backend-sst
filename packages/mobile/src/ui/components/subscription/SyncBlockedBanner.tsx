import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { themedStyles, usePalette } from "@/ui/theme/ColourMode";
import { useT } from "@/ui/hooks/useT";

/**
 * Single-line banner shown at the top of the Home tab when one or
 * more sync-queue entries are blocked by an entitlement verdict.
 *
 * Spec: specs/11-payments-subscriptions/design.md
 *       § Sync-queue entitlement handling (M10.6) > UI
 * Satisfies: requirements.md AC 12.4
 *
 * Pure presenter — no hooks, no router. The container reads
 * `useBlockedSyncEntries()`, decides whether to mount, and wires
 * `onReview` to a `router.push('/(app)/sync-blocked')`.
 *
 * Hidden when `total === 0` to avoid layout flicker on first mount
 * (Inspector Brad pattern: a banner that briefly flashes is worse
 * than no banner at all).
 *
 * Visual: warning-tinted strip, lock-closed icon, total + upgrade-
 * target hint + tappable Review chip. Mirrors `OfflineBanner` style so
 * the two banners feel consistent when stacked.
 */
export interface SyncBlockedBannerProps {
  total: number;
  /**
   * Best-effort upgrade-target tier display label, e.g. "Premium".
   * Computed by the container from the entries' verdicts — usually
   * the most-common target. When two tracks are blocked the container
   * passes `null` and the banner falls back to a generic CTA.
   */
  upgradeTargetLabel: string | null;
  onReview: () => void;
}

export function SyncBlockedBanner({
  total,
  upgradeTargetLabel,
  onReview,
}: SyncBlockedBannerProps) {
  const t = useT();
  const styles = useStyles();
  const { color } = usePalette();
  if (total <= 0) return null;

  const line = upgradeTargetLabel
    ? t("account:sync.blocked.bannerPlan", {
        count: total,
        plan: upgradeTargetLabel,
      })
    : t("account:sync.blocked.banner", { count: total });

  return (
    <View style={styles.banner} testID="sync-blocked-banner">
      <Ionicons
        name="lock-closed"
        size={16}
        color={color.$warningText}
        style={styles.icon}
      />
      <View style={styles.textWrap}>
        <Text style={styles.line} numberOfLines={1}>
          {line}
        </Text>
      </View>
      <TouchableOpacity
        onPress={onReview}
        style={styles.reviewButton}
        activeOpacity={0.7}
        testID="sync-blocked-banner-review"
      >
        <Text style={styles.reviewText}>{t("account:sync.review")}</Text>
      </TouchableOpacity>
    </View>
  );
}

const useStyles = themedStyles(({ color, edge, pick, wash }) => ({
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 16,
    backgroundColor: pick(color.$warning + "1A", wash("warning", 0.102)),
    borderWidth: 1,
    borderColor: pick(color.$warning + "40", edge("warning", 0.251)),
    borderRadius: 12,
    marginHorizontal: 24,
    marginTop: 8,
  },
  icon: {
    flexShrink: 0,
  },
  textWrap: {
    flex: 1,
    minWidth: 0,
  },
  line: {
    fontSize: 13,
    fontWeight: "600",
    color: color.$warningText,
  },
  reviewButton: {
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 4,
    backgroundColor: pick(color.$warning + "33", color.$surface),
  },
  reviewText: {
    fontSize: 12,
    fontWeight: "700",
    color: color.$warningText,
  },
}));
