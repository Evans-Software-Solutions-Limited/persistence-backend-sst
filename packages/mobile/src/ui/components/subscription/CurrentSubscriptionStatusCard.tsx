import React from "react";
import { Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { themedStyles, usePalette } from "@/ui/theme/ColourMode";
import { displayLocale } from "@/shared/utils/locale";
import { useT } from "@/ui/hooks/useT";

/**
 * Current-plan status header. Ported 1:1 from legacy
 * `persistence-mobile/app/(auth)/subscription-selection.tsx` lines
 * 373–414 (the inline currentSubscriptionCard JSX).
 *
 * Spec: specs/11-payments-subscriptions/design.md § UI structure
 * Satisfies: requirements.md AC 1.5, 3.6, 3.7
 *
 * Pure presenter. Renders three variant states:
 *   1. "Current: <tier>" — vanilla active subscription.
 *   2. "Cancelled: <tier>" + "Your subscription will remain active
 *      until <date>. Click your plan card to reinstate." — when the
 *      sub is cancelled-but-active (reinstate-by-tap UX).
 *   3. Scheduled-change indicator below either — when a downgrade is
 *      scheduled for period-end.
 */

export interface CurrentSubscriptionStatusCardProps {
  currentTierDisplayName: string;
  isCancelledButActive: boolean;
  isFoundingAccess?: boolean;
  /** ISO date — only used when isCancelledButActive. */
  subscriptionEndsAt: string | null;
  scheduledChange: {
    nextTierDisplayName: string;
    effectiveAt: string;
    currentTierActiveUntil: string | null;
    currentTierDisplayName: string;
  } | null;
}

function longDate(dateString: string): string {
  return new Date(dateString).toLocaleDateString(displayLocale("en-GB"), {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export function CurrentSubscriptionStatusCard({
  currentTierDisplayName,
  isCancelledButActive,
  isFoundingAccess = false,
  subscriptionEndsAt,
  scheduledChange,
}: CurrentSubscriptionStatusCardProps) {
  const t = useT();
  const styles = useStyles();
  const { color } = usePalette();
  return (
    <View
      style={styles.currentSubscriptionCard}
      testID="current-subscription-status-card"
    >
      <View style={styles.currentSubscriptionHeader}>
        <Ionicons
          name={
            isCancelledButActive && !isFoundingAccess
              ? "alert-circle"
              : "checkmark-circle"
          }
          size={20}
          color={
            isCancelledButActive && !isFoundingAccess
              ? color.$warningText
              : color.$successText
          }
        />
        <View style={styles.currentSubscriptionContent}>
          <Text style={styles.currentSubscriptionText}>
            {t(
              isFoundingAccess
                ? "account:plan.status.granted"
                : isCancelledButActive
                  ? "account:plan.status.cancelled"
                  : "account:plan.status.current",
              { plan: currentTierDisplayName },
            )}
          </Text>
          {isFoundingAccess && subscriptionEndsAt && (
            <Text style={styles.currentSubscriptionSubtext}>
              {t("account:plan.status.grantedUntil", {
                date: longDate(subscriptionEndsAt),
              })}
            </Text>
          )}
          {isCancelledButActive && !isFoundingAccess && subscriptionEndsAt && (
            <Text style={styles.currentSubscriptionSubtext}>
              {t("account:plan.status.reinstate", {
                date: longDate(subscriptionEndsAt),
              })}
            </Text>
          )}
          {scheduledChange && (
            <View style={styles.scheduledChangeContainer}>
              <Ionicons
                name="time-outline"
                size={16}
                color={color.$primaryText}
              />
              <View style={styles.scheduledChangeContent}>
                <Text style={styles.scheduledChangeText}>
                  {t("account:plan.status.scheduled", {
                    plan: scheduledChange.nextTierDisplayName,
                    date: longDate(scheduledChange.effectiveAt),
                  })}
                </Text>
                {scheduledChange.currentTierActiveUntil && (
                  <Text style={styles.scheduledChangeSubtext}>
                    {t("account:plan.status.activeUntil", {
                      plan: scheduledChange.currentTierDisplayName,
                      date: longDate(scheduledChange.currentTierActiveUntil),
                    })}
                  </Text>
                )}
              </View>
            </View>
          )}
        </View>
      </View>
    </View>
  );
}

const useStyles = themedStyles(({ color, shadowOpacity }) => ({
  currentSubscriptionCard: {
    backgroundColor: color.$surface,
    borderRadius: 16,
    padding: 16,
    marginTop: 16,
    marginBottom: 16,
    shadowColor: color.$shadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: shadowOpacity(0.1),
    shadowRadius: 4,
    elevation: 2,
  },
  currentSubscriptionHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  currentSubscriptionContent: {
    flex: 1,
    gap: 4,
  },
  currentSubscriptionText: {
    fontSize: 14,
    fontWeight: "600",
    color: color.$text,
  },
  currentSubscriptionSubtext: {
    fontSize: 13,
    color: color.$text2,
    lineHeight: 18,
  },
  scheduledChangeContainer: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 4,
    marginTop: 4,
  },
  scheduledChangeContent: {
    flex: 1,
    gap: 2,
  },
  scheduledChangeText: {
    fontSize: 13,
    color: color.$primaryText,
    fontWeight: "600",
  },
  scheduledChangeSubtext: {
    fontSize: 12,
    color: color.$text2,
  },
}));
