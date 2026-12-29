import { useCallback } from "react";

import { useAuth } from "@/ui/hooks/useAuth";
import { currentLanguage, localeOf, t } from "@persistence/i18n";
import { showPopUp } from "@/ui/components/foundation/popUpQueue";

/** Formats the backend's `purgeAfter` ISO timestamp for the post-delete
 *  confirmation alert. Mirrors the `formatEndDate` pattern used across the
 *  subscription screens (e.g. `CancelSubscriptionModal.tsx`). */
export function formatPurgeAfter(purgeAfter: string): string {
  const date = new Date(purgeAfter);
  if (Number.isNaN(date.getTime())) return t("account:delete.in30Days");
  // Pinned to UTC (rather than the device's local zone) so the displayed
  // calendar date is stable regardless of timezone — purgeAfter is many
  // days out, so this trades a few hours of local precision for never
  // showing an off-by-one day near midnight.
  return date.toLocaleDateString(localeOf(currentLanguage()), {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

/**
 * App Store Guideline 5.1.1(v): in-app account deletion.
 *
 * Extracted from `PrivacySettingsContainer` so the Profile drawer's
 * "Delete account" row and the Privacy screen's button run byte-identical
 * logic. Two entry points, one flow — a divergence here is a compliance bug,
 * not a UI inconsistency, so there is deliberately only one implementation.
 *
 * Double-confirms, then soft-deletes: the account is deactivated now and
 * permanently removed after 30 days. Signing back in during that window routes
 * through the restore-account gate (`AuthGate`, `app/_layout.tsx`) rather than
 * losing the account. This grace period is why the copy states plainly that the
 * account IS being deleted and names the permanent-deletion date — App Review
 * rejects flows that read as a deactivation.
 *
 * On success `deleteAccount` tears down the session and AuthGate routes to
 * sign-in (same as sign-out); on failure the user stays signed in and can retry
 * (the backend endpoint is idempotent).
 */
export function useDeleteAccountFlow(): () => void {
  const { deleteAccount } = useAuth();

  return useCallback(() => {
    showPopUp(t("account:delete.title"), t("account:delete.body"), [
      { text: t("cancel"), style: "cancel" },
      {
        text: t("account:delete.confirm"),
        style: "destructive",
        onPress: () => {
          showPopUp(
            t("account:delete.scheduleTitle"),
            t("account:delete.scheduleBody"),
            [
              { text: t("cancel"), style: "cancel" },
              {
                text: t("delete"),
                style: "destructive",
                onPress: async () => {
                  try {
                    const { purgeAfter } = await deleteAccount();
                    showPopUp(
                      t("account:delete.scheduledTitle"),
                      t("account:delete.scheduledBody", {
                        date: formatPurgeAfter(purgeAfter),
                      }),
                    );
                  } catch {
                    showPopUp(
                      t("account:delete.failed"),
                      t("somethingWentWrongRetry"),
                    );
                  }
                },
              },
            ],
          );
        },
      },
    ]);
  }, [deleteAccount]);
}
