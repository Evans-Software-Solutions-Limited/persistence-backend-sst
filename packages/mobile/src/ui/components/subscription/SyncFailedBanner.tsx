import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { themedStyles, usePalette } from "@/ui/theme/ColourMode";
import { useT } from "@/ui/hooks/useT";

/**
 * Single-line banner shown at the top of the Home tab when one or more
 * sync-queue entries have exhausted their retry budget.
 *
 * Spec: specs/milestones/M13-sync-hardening § Failed-sync review UI
 *
 * Pure presenter — no hooks, no router. The container reads
 * `useFailedSyncEntries()`, decides whether to mount, and wires
 * `onReview` to a `router.push('/(app)/sync-failed')`.
 *
 * Mirrors `SyncBlockedBanner` (M10.6) exactly in structure/style — same
 * warning-strip pattern the two banners are designed to stack under one
 * another on the Home tab — but uses the `error` (not `warning`) tint:
 * a blocked-by-plan entry has a known fix (upgrade), a failed-exhausted
 * entry needs the user to actively decide Retry vs. Discard, which reads
 * as a step more severe.
 *
 * Hidden when `total === 0` to avoid layout flicker on first mount
 * (same Inspector Brad pattern as `SyncBlockedBanner`).
 */
export interface SyncFailedBannerProps {
  total: number;
  onReview: () => void;
}

export function SyncFailedBanner({ total, onReview }: SyncFailedBannerProps) {
  const t = useT();
  const styles = useStyles();
  const { color } = usePalette();
  if (total <= 0) return null;

  return (
    <View style={styles.banner} testID="sync-failed-banner">
      <Ionicons
        name="alert-circle"
        size={16}
        color={color.$errorText}
        style={styles.icon}
      />
      <View style={styles.textWrap}>
        <Text style={styles.line} numberOfLines={1}>
          {t("account:sync.failed.banner", { count: total })}
        </Text>
      </View>
      <TouchableOpacity
        onPress={onReview}
        style={styles.reviewButton}
        activeOpacity={0.7}
        testID="sync-failed-banner-review"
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
    backgroundColor: pick(color.$error + "1A", wash("error", 0.102)),
    borderWidth: 1,
    borderColor: pick(color.$error + "40", edge("error", 0.251)),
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
    color: color.$errorText,
  },
  reviewButton: {
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 4,
    backgroundColor: pick(color.$error + "33", color.$surface),
  },
  reviewText: {
    fontSize: 12,
    fontWeight: "700",
    color: color.$errorText,
  },
}));
