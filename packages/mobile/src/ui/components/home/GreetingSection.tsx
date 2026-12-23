import React from "react";
import { t as translate } from "@persistence/i18n";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Avatar } from "@/ui/components/foundation";
import { color } from "@/ui/theme/tokens";
import { useT } from "@/ui/hooks/useT";

/**
 * Greeting + tier row. Ported verbatim from
 * `persistence-mobile/components/home/GreetingSection/` — same JSX,
 * same StyleSheet, only the theme import swapped for the V2-backed
 * legacy compat shim.
 *
 * 08-profile-settings: the trailing slot (previously empty, the row is a
 * `space-between`) now holds the profile <Avatar> that opens the
 * ProfileDrawer. This is a TEMPORARY trigger on the legacy-ported Home —
 * the proper per-screen `<HeaderBar leading={<Avatar/>}>` pattern lands when
 * 06-progress-goals rebuilds Home. Until then this is the only way to reach
 * the drawer from Home.
 */

interface GreetingSectionProps {
  readonly userName: string;
  readonly subscriptionTier: string | null;
  readonly isFreeTier: boolean;
  readonly onUpgradePress?: () => void;
  readonly onManageSubscription?: () => void;
  /** Initials for the profile avatar (e.g. "BE"). Defaults to "–". */
  readonly avatarInitials?: string;
  /** Opens the ProfileDrawer. When omitted the avatar isn't rendered. */
  readonly onAvatarPress?: () => void;
}

const tierDisplayNameMap: Record<string, string> = {
  premium: "Premium",
  premium_plus: "Premium+",
  // Spec-29 Phase 2 coach ladder (2026-08-05).
  individual_trainer: "Start Up Coach",
  start_up_coach_plus: "Start Up Coach +",
  coach: "Coach",
  coach_pro: "Coach Pro",
};

function getTimeBasedGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return translate("train:home.greeting.morning");
  if (hour < 17) return translate("train:home.greeting.afternoon");
  return translate("train:home.greeting.evening");
}

export function GreetingSection({
  userName,
  subscriptionTier,
  isFreeTier,
  onUpgradePress,
  onManageSubscription,
  avatarInitials = "–",
  onAvatarPress,
}: GreetingSectionProps) {
  const t = useT();
  const greeting = getTimeBasedGreeting();
  const tierDisplayName =
    (subscriptionTier && tierDisplayNameMap[subscriptionTier]) ||
    t("train:home.greeting.free");

  return (
    <View style={styles.container} testID="greeting-section">
      <View style={styles.greetingContainer}>
        <View style={styles.greetingTextContainer}>
          <Text style={styles.greeting}>{greeting}</Text>
          <Text style={styles.userName}>{userName}</Text>
          <View style={styles.tierContainer}>
            <Text style={styles.tierText}>
              {isFreeTier
                ? t("train:home.greeting.freeTier")
                : `${tierDisplayName}`}
            </Text>
            {isFreeTier
              ? onUpgradePress && (
                  <TouchableOpacity
                    onPress={onUpgradePress}
                    style={styles.upgradeLink}
                    testID="subscription-upgrade"
                  >
                    <Text style={styles.upgradeText}>
                      {t("train:home.greeting.upgrade")}
                    </Text>
                  </TouchableOpacity>
                )
              : onManageSubscription && (
                  <TouchableOpacity
                    onPress={onManageSubscription}
                    style={styles.upgradeLink}
                    testID="subscription-manage"
                  >
                    <Text style={styles.upgradeText}>
                      {t("train:home.greeting.manage")}
                    </Text>
                  </TouchableOpacity>
                )}
          </View>
        </View>
        {onAvatarPress ? (
          <Avatar
            initials={avatarInitials}
            tone="primary"
            onPress={onAvatarPress}
            accessibilityLabel={t("train:home.greeting.profileMenu")}
            testID="home-profile-avatar"
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {},
  greetingContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  greetingTextContainer: {
    flex: 1,
  },
  greeting: {
    fontSize: 14,
    fontWeight: "400" as const,
    lineHeight: 20,
    color: color.$text2,
    marginBottom: 2,
  },
  userName: {
    fontSize: 24,
    fontWeight: "600" as const,
    lineHeight: 32,
    color: color.$text,
    marginBottom: 4,
  },
  tierContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  tierText: {
    fontSize: 14,
    fontWeight: "400" as const,
    lineHeight: 20,
    color: color.$text2,
  },
  upgradeLink: {
    paddingVertical: 2,
  },
  upgradeText: {
    fontSize: 14,
    fontWeight: "400" as const,
    lineHeight: 20,
    color: color.$primary,
    textDecorationLine: "underline",
  },
});
