import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { LoadingSpinner } from "@/ui/components/LoadingSpinner";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { themedStyles, usePalette } from "@/ui/theme/ColourMode";
import { useT } from "@/ui/hooks/useT";
import { t } from "@persistence/i18n";
import { displayLocale } from "@/shared/utils/locale";

/**
 * Restore-account gate — pure presenter (Cluster 2b account-deletion
 * soft-delete brief).
 *
 * Reached only via `AuthGate` (app/_layout.tsx) redirecting a signed-in
 * user whose loaded profile carries a non-null `deletedAt` — i.e. an
 * account still inside its 30-day post-deletion grace period. No back
 * affordance: the user must either restore or sign out.
 */

export type RestoreAccountPresenterProps = {
  /** ISO timestamp the account is permanently purged on; null if unknown. */
  purgeAfter: string | null;
  isRestoring: boolean;
  onRestore: () => void;
  onSignOut: () => void;
};

function formatPurgeAfter(purgeAfter: string | null): string {
  if (!purgeAfter) return t("account:delete.in30Days");
  const date = new Date(purgeAfter);
  if (Number.isNaN(date.getTime())) return t("account:delete.in30Days");
  // Pinned to UTC — see the matching helper in PrivacySettingsContainer.tsx
  // for the rationale (stable calendar date regardless of device timezone).
  return date.toLocaleDateString(displayLocale("en-GB"), {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function RestoreAccountPresenter({
  purgeAfter,
  isRestoring,
  onRestore,
  onSignOut,
}: RestoreAccountPresenterProps) {
  const t = useT();
  const styles = useStyles();
  const { color } = usePalette();
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[styles.container, { paddingTop: insets.top + 32 }]}
      testID="restore-account-screen"
    >
      <View style={styles.card}>
        <Text style={styles.title}>{t("account:delete.scheduledTitle")}</Text>
        <Text style={styles.body} testID="restore-account-purge-date">
          {t("account:restore.body", { date: formatPurgeAfter(purgeAfter) })}
        </Text>

        <TouchableOpacity
          style={[
            styles.button,
            styles.restoreButton,
            isRestoring && styles.buttonDisabled,
          ]}
          onPress={onRestore}
          disabled={isRestoring}
          activeOpacity={0.7}
          testID="restore-account-restore"
          accessibilityRole="button"
          accessibilityLabel={t("account:restore.action")}
        >
          {isRestoring ? (
            <LoadingSpinner
              color={color.$ink}
              accessibilityLabel={t("account:restore.working")}
            />
          ) : (
            <Text style={styles.restoreButtonText}>
              {t("account:restore.action")}
            </Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.button,
            styles.signOutButton,
            isRestoring && styles.buttonDisabled,
          ]}
          onPress={onSignOut}
          disabled={isRestoring}
          activeOpacity={0.7}
          testID="restore-account-sign-out"
          accessibilityRole="button"
          accessibilityLabel={t("account:signOut.action")}
        >
          <Text style={styles.signOutButtonText}>
            {t("account:signOut.action")}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const useStyles = themedStyles(({ color, shadowOpacity }) => ({
  container: {
    flex: 1,
    padding: 24,
  },
  card: {
    backgroundColor: color.$surface,
    borderRadius: 16,
    padding: 24,
    gap: 16,
    shadowColor: color.$shadow,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: shadowOpacity(0.15),
    shadowRadius: 8,
    elevation: 4,
  },
  title: {
    fontSize: 20,
    fontWeight: "600",
    lineHeight: 28,
    color: color.$text,
  },
  body: {
    fontSize: 14,
    fontWeight: "400",
    lineHeight: 20,
    color: color.$text2,
  },
  button: {
    borderRadius: 12,
    paddingVertical: 8 + 2,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  restoreButton: {
    backgroundColor: color.$primary,
    outlineWidth: 1,
    outlineColor: color.$primaryEdge,
    outlineOffset: -1,
  },
  restoreButtonText: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "600",
    color: color.$ink,
  },
  signOutButton: {
    borderWidth: 1,
    borderColor: color.$errorLine,
  },
  signOutButtonText: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "600",
    color: color.$errorText,
  },
}));
