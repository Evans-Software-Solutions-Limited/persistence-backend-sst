import React from "react";
import { Modal, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { themedStyles, usePalette } from "@/ui/theme/ColourMode";
import { useT } from "@/ui/hooks/useT";
import { t } from "@persistence/i18n";
import { displayLocale } from "@/shared/utils/locale";

/**
 * Cancellation-confirmation modal. Ported 1:1 from legacy
 * `persistence-mobile/app/(auth)/subscription-selection.tsx` lines
 * 567–636 (the inline `CancelSubscriptionModal` component).
 *
 * Spec: specs/11-payments-subscriptions/design.md § UI structure
 * Satisfies: requirements.md AC 3.5
 *
 * Pure presenter — visibility controlled by the parent rendering /
 * unmounting it. Two CTAs: confirm + dismiss. While processing,
 * confirm button shows "Cancelling..." and both are disabled.
 */

export interface CancelSubscriptionModalProps {
  /** ISO date string; falls back to a generic "current billing period" string. */
  subscriptionEndsAt?: string;
  onConfirm: () => void;
  onDismiss: () => void;
  isProcessing: boolean;
}

/** What stays available, and until when. */
function perksText(dateString?: string): string {
  if (!dateString) return t("account:plan.cancel.perksPeriod");
  return t("account:plan.cancel.perks", {
    date: new Date(dateString).toLocaleDateString(displayLocale("en-GB"), {
      year: "numeric",
      month: "long",
      day: "numeric",
    }),
  });
}

export function CancelSubscriptionModal({
  subscriptionEndsAt,
  onConfirm,
  onDismiss,
  isProcessing,
}: CancelSubscriptionModalProps) {
  const t = useT();
  const styles = useStyles();
  const { color } = usePalette();
  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={onDismiss}
      testID="cancel-subscription-modal"
    >
      <View style={styles.modalOverlay}>
        <View style={styles.modalContent}>
          <View style={styles.modalHeader}>
            <Ionicons name="warning" size={48} color={color.$warningText} />
            <Text style={styles.modalTitle}>
              {t("account:plan.cancel.title")}
            </Text>
          </View>

          <Text style={styles.modalMessage}>
            {t("account:plan.cancel.sure")}
          </Text>

          <View style={styles.modalInfoBox}>
            <Ionicons
              name="information-circle"
              size={20}
              color={color.$primaryText}
            />
            <Text style={styles.modalInfoText}>
              {perksText(subscriptionEndsAt)}
            </Text>
          </View>

          <View style={styles.modalButtons}>
            <TouchableOpacity
              style={[styles.modalButton, styles.modalButtonCancel]}
              onPress={onDismiss}
              disabled={isProcessing}
              testID="cancel-modal-dismiss"
            >
              <Text style={styles.modalButtonCancelText}>
                {t("account:plan.cancel.keep")}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.modalButton, styles.modalButtonConfirm]}
              onPress={onConfirm}
              disabled={isProcessing}
              testID="cancel-modal-confirm"
            >
              <Text style={styles.modalButtonConfirmText}>
                {isProcessing
                  ? t("account:plan.cancel.busy")
                  : t("account:plan.cancel.confirm")}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = themedStyles(({ color, pick, shadowOpacity, wash }) => ({
  modalOverlay: {
    flex: 1,
    backgroundColor: pick("rgba(0, 0, 0, 0.7)", color.$scrim),
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  modalContent: {
    backgroundColor: color.$surface,
    borderRadius: 16,
    padding: 24,
    width: "100%",
    maxWidth: 400,
    shadowColor: color.$shadow,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: shadowOpacity(0.2),
    shadowRadius: 16,
    elevation: 8,
  },
  modalHeader: {
    alignItems: "center",
    marginBottom: 16,
    gap: 8,
  },
  modalTitle: {
    fontSize: 22,
    fontWeight: "700",
    color: color.$text,
    textAlign: "center",
  },
  modalMessage: {
    fontSize: 16,
    color: color.$text,
    textAlign: "center",
    marginBottom: 16,
    lineHeight: 24,
  },
  modalInfoBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: pick(color.$primary + "10", wash("primary", 0.063)),
    borderRadius: 12,
    padding: 16,
    gap: 8,
    marginBottom: 24,
  },
  modalInfoText: {
    flex: 1,
    fontSize: 14,
    color: color.$text2,
    lineHeight: 20,
  },
  modalButtons: {
    gap: 8,
  },
  modalButton: {
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  modalButtonCancel: {
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: pick(color.$surface3, color.$border3),
  },
  modalButtonCancelText: {
    fontSize: 16,
    fontWeight: "600",
    color: color.$text,
  },
  modalButtonConfirm: {
    backgroundColor: color.$error,
    outlineWidth: 1,
    outlineColor: color.$errorEdge,
    outlineOffset: -1,
  },
  modalButtonConfirmText: {
    fontSize: 16,
    fontWeight: "600",
    color: color.$ink,
  },
}));
