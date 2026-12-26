import React from "react";
import { ScrollView, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { SyncQueueEntry } from "@/domain/ports/storage.port";
import { themedStyles, usePalette } from "@/ui/theme/ColourMode";
import { syncEntryParts } from "@/ui/components/subscription/planText";
import { useT } from "@/ui/hooks/useT";
import { fitWord } from "@/shared/utils/fitWord";

/**
 * Failed-sync review screen — pure presenter.
 *
 * Spec: specs/milestones/M13-sync-hardening § Failed-sync review UI
 *
 * Mirrors `SyncBlockedPresenter` (M10.6) — same card/list/empty-state
 * shape — but WITHOUT the upgrade-target grouping: failed-exhausted
 * entries have no verdict to group by, so this renders one card per
 * entry with its own Retry / Discard pair.
 *
 * Renders per entry:
 *   - entityType + relative created date + the last error message (the
 *     concrete reason this entry stopped retrying — useful for a user
 *     deciding whether this looks like a transient blip or something
 *     worth reporting).
 *   - "Retry" → `onRetry(entry)` — the container resets just this
 *     entry's retry budget then triggers a flush.
 *   - "Discard" → `onDiscard(entry)` — the container wraps this in a
 *     confirmation Alert (with an extra-severe warning when the entry is
 *     a completed session, since discarding it loses that workout
 *     locally/forever — there is no server copy to fall back on).
 *
 * Empty state: friendly "all clear" copy — happens after the user
 * resolves the last failed entry (retry lands, or they discard it), or
 * connectivity returns and `useSyncWorker`'s reconnect resurrect quietly
 * drains it before the user ever opens this screen.
 */
export interface SyncFailedPresenterProps {
  entries: SyncQueueEntry[];
  onRetry: (entry: SyncQueueEntry) => void;
  onDiscard: (entry: SyncQueueEntry) => void;
}

export function SyncFailedPresenter({
  entries,
  onRetry,
  onDiscard,
}: SyncFailedPresenterProps) {
  const t = useT();
  const styles = useStyles();
  const { color } = usePalette();
  if (entries.length === 0) {
    return (
      <View style={styles.emptyContainer} testID="sync-failed-empty">
        <Ionicons
          name="checkmark-circle-outline"
          size={48}
          color={color.$successText}
        />
        <Text style={styles.emptyTitle}>{t("account:sync.clear")}</Text>
        <Text style={styles.emptyBody}>{t("account:sync.failed.none")}</Text>
      </View>
    );
  }

  return (
    <ScrollView
      contentContainerStyle={styles.scrollContent}
      testID="sync-failed-list"
    >
      {entries.map((entry) => (
        <View
          key={entry.id}
          style={styles.card}
          testID={`sync-failed-entry-${entry.id}`}
        >
          <View style={styles.cardHeader}>
            <Ionicons
              name="alert-circle-outline"
              size={16}
              color={color.$errorText}
            />
            <Text style={styles.cardTitle} numberOfLines={2}>
              {t("account:sync.entry", syncEntryParts(entry))}
            </Text>
          </View>

          {entry.errorMessage && (
            <Text style={styles.errorLine} numberOfLines={2}>
              {entry.errorMessage}
            </Text>
          )}

          <View style={styles.ctaRow}>
            <TouchableOpacity
              style={styles.primaryButton}
              onPress={() => onRetry(entry)}
              activeOpacity={0.7}
              testID={`sync-failed-retry-${entry.id}`}
            >
              <Text style={styles.primaryButtonText} {...fitWord(t("retry"))}>
                {t("retry")}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.secondaryButton}
              onPress={() => onDiscard(entry)}
              activeOpacity={0.7}
              testID={`sync-failed-discard-${entry.id}`}
            >
              <Text
                style={styles.secondaryButtonText}
                {...fitWord(t("account:profile.discard"))}
              >
                {t("account:profile.discard")}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const useStyles = themedStyles(({ color, pick, shadowOpacity }) => ({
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
    alignItems: "center",
    gap: 4,
  },
  cardTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: "700",
    color: color.$text,
  },
  errorLine: {
    fontSize: 13,
    color: color.$text2,
  },
  ctaRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 8,
  },
  primaryButton: {
    flex: 1,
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
    flex: 1,
    paddingVertical: 8 + 2,
    paddingHorizontal: 16,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: pick(color.$surface3, color.$border3),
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
