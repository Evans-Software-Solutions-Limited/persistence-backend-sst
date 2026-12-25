import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { EntitlementFeature } from "@/domain/models/entitlement";
import type { SubscriptionTierName } from "@/domain/models/subscription";
import { themedStyles, usePalette } from "@/ui/theme/ColourMode";
import { planName, pricePerMonth } from "./planText";
import { useLanguage, useT } from "@/ui/hooks/useT";

/**
 * Paywall card rendered by the feature-gate flow.
 *
 * Spec: specs/11-payments-subscriptions/design.md § Mobile feature-gate model
 * Satisfies: requirements.md AC 10.2
 *
 * Pure presenter — no hooks, no side effects, no router access. The
 * container (typically via `useFeatureGate`) wires `onUpgrade` to push
 * to `/(auth)/subscription-selection` with the target tier pre-applied.
 *
 * Renders a vertical card:
 *   1. Lock icon + feature display name + "X-only feature" subtitle.
 *   2. Current tier line ("Currently on Free plan").
 *   3. Upgrade tier preview (display name + monthly price) — collapsed
 *      to a "Contact support" affordance when `upgradeTo === null`
 *      (already at the top tier; the gate is genuinely a "you can't
 *      go higher" message).
 *   4. Primary CTA — "Upgrade to <tier>" → `onUpgrade`. Hidden when
 *      `upgradeTo === null`.
 *   5. Secondary CTA — "Not now" → `onDismiss`. Optional; hidden when
 *      `onDismiss` is omitted (e.g. when rendered as a screen-replacing
 *      gate with nowhere to dismiss to).
 *
 * Style mirrors `SubscriptionCard` / `CurrentSubscriptionStatusCard` —
 * theme colours, card surface, primary-coloured CTA. No
 * /frontend-design polish per the brief; M11 takes that pass.
 */

export interface FeatureGatePromptProps {
  feature: EntitlementFeature;
  featureDisplayName: string;
  currentTier: SubscriptionTierName;
  upgradeTo: SubscriptionTierName | null;
  upgradePriceMonthly: number | null;
  onUpgrade: () => void;
  onDismiss?: () => void;
}

export function FeatureGatePrompt({
  feature,
  featureDisplayName,
  currentTier,
  upgradeTo,
  upgradePriceMonthly,
  onUpgrade,
  onDismiss,
}: FeatureGatePromptProps) {
  const t = useT();
  const language = useLanguage();
  const upgradeLabel = upgradeTo ? planName(upgradeTo) : null;
  const priceLabel =
    upgradePriceMonthly === null ? null : pricePerMonth(upgradePriceMonthly);
  const hasUpgradePath = upgradeTo !== null;
  const styles = useStyles();
  const { color } = usePalette();

  return (
    <View style={styles.card} testID={`feature-gate-prompt-${feature}`}>
      <View style={styles.iconWrapper}>
        <Ionicons name="lock-closed" size={28} color={color.$primaryText} />
      </View>

      <Text style={styles.title}>{featureDisplayName}</Text>
      <Text style={styles.subtitle}>{t("account:plan.gate.notIncluded")}</Text>

      <View style={styles.currentTierRow}>
        <Text style={styles.currentTierLabel}>
          {t("account:plan.gate.currentlyOn")}
        </Text>
        <Text style={styles.currentTierValue}>{planName(currentTier)}</Text>
      </View>

      {hasUpgradePath ? (
        <View
          style={styles.upgradePreview}
          testID="feature-gate-upgrade-preview"
        >
          <View style={styles.upgradePreviewHeader}>
            <Text style={styles.upgradePreviewName}>{upgradeLabel}</Text>
            {priceLabel && (
              <Text style={styles.upgradePreviewPrice}>{priceLabel}</Text>
            )}
          </View>
          <Text style={styles.upgradePreviewBlurb}>
            {t("account:plan.gate.unlock", {
              // German nouns keep their capital letter.
              feature:
                language === "en"
                  ? featureDisplayName.toLowerCase()
                  : featureDisplayName,
            })}
          </Text>
        </View>
      ) : (
        <View style={styles.supportRow} testID="feature-gate-contact-support">
          <Ionicons name="help-circle-outline" size={20} color={color.$text2} />
          <Text style={styles.supportText}>
            {t("account:plan.gate.topTier")}
          </Text>
        </View>
      )}

      <View style={styles.ctaRow}>
        {hasUpgradePath && (
          <TouchableOpacity
            style={styles.primaryButton}
            onPress={onUpgrade}
            activeOpacity={0.7}
            testID="feature-gate-upgrade"
          >
            <Text style={styles.primaryButtonText}>
              {t("account:plan.upgradeTo", { plan: upgradeLabel })}
            </Text>
          </TouchableOpacity>
        )}

        {onDismiss && (
          <TouchableOpacity
            style={styles.secondaryButton}
            onPress={onDismiss}
            activeOpacity={0.7}
            testID="feature-gate-dismiss"
          >
            <Text style={styles.secondaryButtonText}>
              {t("account:plan.gate.notNow")}
            </Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const useStyles = themedStyles(({ color, pick, shadowOpacity }) => ({
  card: {
    backgroundColor: color.$surface,
    borderRadius: 16,
    padding: 24,
    shadowColor: color.$shadow,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: shadowOpacity(0.15),
    shadowRadius: 8,
    elevation: 4,
    alignItems: "stretch",
    gap: 16,
  },
  iconWrapper: {
    alignItems: "center",
    paddingTop: 4,
  },
  title: {
    fontSize: 20,
    fontWeight: "700",
    color: color.$text,
    textAlign: "center",
  },
  subtitle: {
    fontSize: 14,
    color: color.$text2,
    textAlign: "center",
    lineHeight: 20,
  },
  currentTierRow: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 4,
  },
  currentTierLabel: {
    fontSize: 13,
    color: color.$text2,
  },
  currentTierValue: {
    fontSize: 13,
    color: color.$text,
    fontWeight: "600",
  },
  upgradePreview: {
    backgroundColor: color.$surface2,
    borderRadius: 12,
    padding: 16,
    gap: 4,
  },
  upgradePreviewHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  upgradePreviewName: {
    fontSize: 16,
    fontWeight: "700",
    color: color.$text,
  },
  upgradePreviewPrice: {
    fontSize: 16,
    fontWeight: "600",
    color: color.$primaryText,
  },
  upgradePreviewBlurb: {
    fontSize: 13,
    color: color.$text2,
    lineHeight: 18,
  },
  supportRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 8,
  },
  supportText: {
    fontSize: 13,
    color: color.$text2,
    flexShrink: 1,
  },
  ctaRow: {
    gap: 8,
  },
  primaryButton: {
    backgroundColor: color.$primary,
    paddingVertical: 8 + 2,
    paddingHorizontal: 16,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    ...pick(
      {},
      {
        outlineWidth: 1,
        outlineColor: color.$primaryEdge,
        outlineOffset: -1,
      },
    ),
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
    color: color.$text2,
  },
}));
