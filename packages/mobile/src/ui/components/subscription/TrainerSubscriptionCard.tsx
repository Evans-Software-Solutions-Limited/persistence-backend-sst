import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { SubscriptionTier } from "@/domain/models/subscription";
import { themedStyles, usePalette } from "@/ui/theme/ColourMode";
import { useT } from "@/ui/hooks/useT";
import { plainNumber } from "@/shared/utils/locale";
import { fitWord } from "@/shared/utils/fitWord";

/**
 * Dual-column trainer-tier card (Standard / Pro). Ported 1:1 from
 * legacy `persistence-mobile/components/subscription/TrainerSubscriptionCard.tsx`.
 *
 * Spec: specs/11-payments-subscriptions/design.md § UI structure
 * Satisfies: requirements.md AC 1.3, 6.2, 6.3, 6.4
 *
 * Pure presenter. Spec-29 Phase 2 (2026-08-05) coach ladder, four baseName
 * families (each now renders as its own single-tier card — see
 * `SubscriptionSelectionPresenter`'s `trainerTierCards`, which passes
 * `standardTier: null`):
 *   - individual_trainer  → "Start Up Coach"
 *   - start_up_coach_plus → "Start Up Coach +"
 *   - coach               → "Coach"
 *   - coach_pro           → "Coach Pro"
 *
 * The display label is derived from whichever of (standardTier, proTier)
 * is non-null — legacy parity.
 */

export interface TrainerSubscriptionCardProps {
  standardTier: SubscriptionTier | null;
  proTier: SubscriptionTier | null;
  billingCycle: "monthly" | "yearly";
  isStandardCurrent: boolean;
  isProCurrent: boolean;
  showProTrialBanner?: boolean;
  trialBannerText?: string;
  /*
   * `contactSalesMode` / `onContactSales` removed 2026-07-26 (Brad). They
   * rendered a "Contact Sales" mailto for annual business plans — selling a
   * subscription that unlocks in-app functionality outside IAP, from the
   * paywall itself (Apple Guideline 3.1.1). Those tiers are now hidden on the
   * yearly cycle instead; see MONTHLY_ONLY_TIERS in IOSPurchaseFlowContainer.
   */
  onStandardPress: () => void;
  onProPress: () => void;
  disabled?: boolean;
  isRecommended?: boolean;
}

/** The price as the language writes it; nothing while there isn't one. */
function amount(price: number | null): string {
  return price === null ? "" : plainNumber(price);
}

export function TrainerSubscriptionCard({
  standardTier,
  proTier,
  billingCycle,
  isStandardCurrent,
  isProCurrent,
  showProTrialBanner = false,
  trialBannerText,
  onStandardPress,
  onProPress,
  disabled = false,
  isRecommended = false,
}: TrainerSubscriptionCardProps) {
  const t = useT();
  const styles = useStyles();
  const { color, pick } = usePalette();
  if (!standardTier && !proTier) {
    return null;
  }

  const clientSlots =
    standardTier?.trainerClientLimit ?? proTier?.trainerClientLimit ?? 0;
  const baseName = standardTier?.tierName ?? proTier?.tierName ?? "";
  // ORDER-SENSITIVE: every coach product contains the substring "coach", so
  // `coach_pro` / `start_up_coach_plus` must be tested before the plain
  // `coach` match (same hazard as `tierFromProductId`).
  const displayName = baseName.includes("individual_trainer")
    ? "Start Up Coach"
    : baseName.includes("coach_pro")
      ? "Coach Pro"
      : baseName.includes("start_up_coach_plus")
        ? "Start Up Coach +"
        : "Coach";

  // Per-column yearly availability. A trainer tier whose `priceYearly`
  // is null on the catalog row can't be sold yearly — render an
  // explicit "Yearly not available" state instead of falling back to
  // £0 (Inspector Brad PR #71 medium-severity find — sweep #1; twin of
  // the SubscriptionCard fix).
  const standardYearlyUnavailable =
    billingCycle === "yearly" && standardTier?.priceYearly === null;
  const proYearlyUnavailable =
    billingCycle === "yearly" && proTier?.priceYearly === null;
  const standardPrice = standardTier
    ? billingCycle === "yearly"
      ? standardTier.priceYearly
      : standardTier.priceMonthly
    : null;
  const proPrice = proTier
    ? billingCycle === "yearly"
      ? proTier.priceYearly
      : proTier.priceMonthly
    : null;
  const standardMonthlyPrice = standardTier?.priceMonthly ?? 0;
  const proMonthlyPrice = proTier?.priceMonthly ?? 0;
  const standardYearlySavings =
    standardTier && standardTier.priceYearly !== null
      ? standardMonthlyPrice * 12 - standardTier.priceYearly
      : 0;
  const proYearlySavings =
    proTier && proTier.priceYearly !== null
      ? proMonthlyPrice * 12 - proTier.priceYearly
      : 0;

  return (
    <View
      style={[styles.card, isRecommended && styles.cardRecommended]}
      testID={`trainer-subscription-card-${baseName}`}
    >
      {isRecommended && (
        <Text style={styles.recommendedBadge}>
          {t("coach:plan.recommended")}
        </Text>
      )}
      <View style={styles.header}>
        <Text style={styles.title}>{displayName}</Text>
      </View>

      <View style={styles.content}>
        <Text style={styles.sectionTitle}>{t("coach:plan.includes")}</Text>
        <View style={styles.features}>
          <View style={styles.feature}>
            <Ionicons
              name="checkmark"
              size={18}
              color={pick(color.$primaryText, color.$successText)}
            />
            <Text style={styles.featureText}>
              {t("coach:plan.slots", { count: clientSlots })}
            </Text>
          </View>
          {/*
            "Analytics & reporting" was hardcoded here (legacy parity with
            components/subscription/TrainerSubscriptionCard.tsx:75). Removed
            2026-07-25 on Brad's instruction: there is no analytics feature.
            Nothing in the app or backend gates an analytics screen, and the
            subscription_tiers.analytics_access flag it nominally described
            gates nothing either. A paywall must not sell what doesn't exist.
            Restore when the feature actually ships.
          */}
        </View>

        <View>
          <Text style={styles.proEnhancementTitle}>
            {t("coach:plan.enhance")}
          </Text>
          <View style={styles.proFeatures}>
            <View style={styles.proFeature}>
              <Ionicons
                name="checkmark"
                size={18}
                color={pick(color.$primaryText, color.$successText)}
              />
              <Text style={styles.proFeatureText}>
                {t("coach:plan.reporting")}
              </Text>
            </View>
            {/*
              "Client access to Reps buddy" removed 2026-07-25 (Brad):
              gym_buddy is an entitlement stub — assertEntitlement returns
              { allowed: true } with no backend surface and no UI. The
              "AI supported reporting" row above it STAYS: the AI weekly
              client summary is real (POST
              /trainers/me/clients/:clientId/ai-summary, rendered in the
              coach Client Detail screen).
            */}
          </View>
        </View>
      </View>

      <View style={styles.pricingSection}>
        <View style={styles.pricingColumns}>
          {standardTier && (
            <TouchableOpacity
              style={[
                styles.pricingColumn,
                styles.pricingColumnTouchable,
                isStandardCurrent && styles.pricingColumnCurrent,
                standardYearlyUnavailable && styles.pricingColumnDisabled,
              ]}
              onPress={onStandardPress}
              disabled={disabled}
              activeOpacity={0.7}
              testID={`trainer-card-${baseName}-standard`}
            >
              <View style={styles.pricingContentCompact}>
                <View style={styles.pricingColumnLabelContainer}>
                  <Text style={styles.pricingColumnLabel}>
                    {t("coach:plan.standard")}
                  </Text>
                </View>
                <View style={styles.pricingContent}>
                  {standardYearlyUnavailable ? (
                    <Text style={styles.priceUnavailable}>
                      {t("coach:plan.noYearly")}
                    </Text>
                  ) : billingCycle === "yearly" && standardYearlySavings > 0 ? (
                    <>
                      <Text style={styles.priceStrikethrough}>
                        {t("coach:plan.perYear", {
                          price: plainNumber(standardMonthlyPrice * 12),
                        })}
                      </Text>
                      <Text style={styles.price}>
                        {t("coach:plan.perYear", {
                          price: amount(standardPrice),
                        })}
                      </Text>
                    </>
                  ) : (
                    <Text style={styles.price}>
                      {t("coach:plan.perMonth", {
                        price: amount(standardPrice),
                      })}
                    </Text>
                  )}
                </View>
                <View style={styles.subscribeButton}>
                  <Text
                    style={styles.subscribeButtonText}
                    {...fitWord(
                      standardYearlyUnavailable
                        ? t("coach:plan.noYearly")
                        : t("coach:plan.subscribe"),
                    )}
                  >
                    {standardYearlyUnavailable
                      ? t("coach:plan.noYearly")
                      : t("coach:plan.subscribe")}
                  </Text>
                </View>
              </View>
            </TouchableOpacity>
          )}

          {proTier && (
            <TouchableOpacity
              style={[
                styles.pricingColumn,
                styles.pricingColumnTouchable,
                isProCurrent && styles.pricingColumnCurrent,
                proYearlyUnavailable && styles.pricingColumnDisabled,
              ]}
              onPress={onProPress}
              disabled={disabled}
              activeOpacity={0.7}
              testID={`trainer-card-${baseName}-pro`}
            >
              {showProTrialBanner && !proYearlyUnavailable && (
                <View style={styles.trialBannerColumn}>
                  <Text style={styles.trialBannerColumnText}>
                    {trialBannerText ?? t("coach:plan.trial")}
                  </Text>
                </View>
              )}

              <View style={styles.pricingContentCompact}>
                <View style={styles.pricingColumnLabelContainer}>
                  <Text style={styles.pricingColumnLabel}>
                    {t("coach:plan.pro")}
                  </Text>
                </View>
                <View style={styles.pricingContent}>
                  {proYearlyUnavailable ? (
                    <Text style={styles.priceUnavailable}>
                      {t("coach:plan.noYearly")}
                    </Text>
                  ) : billingCycle === "yearly" && proYearlySavings > 0 ? (
                    <>
                      <Text style={styles.priceStrikethrough}>
                        {t("coach:plan.perYear", {
                          price: plainNumber(proMonthlyPrice * 12),
                        })}
                      </Text>
                      <Text style={styles.price}>
                        {t("coach:plan.perYear", {
                          price: amount(proPrice),
                        })}
                      </Text>
                    </>
                  ) : (
                    <Text style={styles.price}>
                      {t("coach:plan.perMonth", {
                        price: amount(proPrice),
                      })}
                    </Text>
                  )}
                </View>
                <View style={styles.subscribeButton}>
                  <Text
                    style={styles.subscribeButtonText}
                    {...fitWord(
                      proYearlyUnavailable
                        ? t("coach:plan.noYearly")
                        : t("coach:plan.subscribe"),
                    )}
                  >
                    {proYearlyUnavailable
                      ? t("coach:plan.noYearly")
                      : t("coach:plan.subscribe")}
                  </Text>
                </View>
              </View>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {(isStandardCurrent || isProCurrent) && (
        <Text style={styles.currentBadge}>{t("coach:plan.current")}</Text>
      )}
    </View>
  );
}

const useStyles = themedStyles(({ color, pick, shadowOpacity, wash }) => ({
  card: {
    backgroundColor: color.$surface,
    borderRadius: 16,
    padding: 24,
    borderWidth: 2,
    borderColor: "transparent",
    shadowColor: color.$shadow,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: shadowOpacity(0.15),
    shadowRadius: 8,
    elevation: 4,
    overflow: "hidden",
    position: "relative",
  },
  cardRecommended: { borderColor: color.$primaryLine },
  recommendedBadge: {
    color: color.$primaryText,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
    marginBottom: 8,
  },
  header: {
    marginBottom: 8,
    marginTop: 4,
  },
  title: {
    fontSize: 22,
    fontWeight: "700",
    color: color.$text,
  },
  content: {
    marginTop: 8,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: "600",
    color: color.$text2,
    marginBottom: 8,
  },
  features: {
    gap: 8,
    marginBottom: 16,
  },
  feature: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  featureText: {
    fontSize: 14,
    color: color.$text2,
    flex: 1,
    lineHeight: 20,
  },
  proEnhancementTitle: {
    fontSize: 14,
    fontWeight: "600",
    color: color.$primaryText,
    marginBottom: 8,
  },
  proFeatures: {
    gap: 8,
  },
  proFeature: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  proFeatureText: {
    fontSize: 14,
    color: color.$primaryText,
    flex: 1,
    lineHeight: 20,
  },
  pricingSection: {
    marginTop: 16,
  },
  pricingColumnLabelContainer: {
    flex: 1,
    alignItems: "center",
  },
  pricingColumns: {
    flexDirection: "row",
    gap: 16,
  },
  pricingColumn: {
    flex: 1,
  },
  pricingColumnTouchable: {
    borderWidth: 2,
    borderColor: pick(color.$surface3, color.$border2),
    borderRadius: 12,
    padding: 8,
    overflow: "hidden",
    position: "relative",
  },
  pricingColumnCurrent: {
    borderColor: color.$primaryLine,
    backgroundColor: pick(color.$primary + "10", wash("primary", 0.063)),
  },
  pricingColumnDisabled: {
    opacity: 0.55,
    borderColor: pick(color.$surface3, color.$border2),
  },
  priceUnavailable: {
    fontSize: 13,
    fontWeight: "600",
    color: color.$text2,
    fontStyle: "italic",
    textAlign: "center",
  },
  trialBannerColumn: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: color.$primary,
    outlineWidth: 1,
    outlineColor: color.$primaryEdge,
    outlineOffset: -1,
    paddingVertical: 4 / 2,
    paddingHorizontal: 4,
    alignItems: "center",
    zIndex: 1,
  },
  trialBannerColumnText: {
    fontSize: 10,
    fontWeight: "700",
    color: color.$ink,
    textTransform: "uppercase",
  },
  pricingColumnLabel: {
    fontSize: 16,
    fontWeight: "600",
    color: color.$text,
    textAlign: "center",
  },
  pricingContentCompact: {
    flex: 1,
    justifyContent: "flex-end",
    paddingTop: 16,
    gap: 4,
  },
  pricingContent: {
    alignItems: "center",
  },
  price: {
    fontSize: 18,
    fontWeight: "700",
    color: color.$text,
    textAlign: "center",
  },
  priceStrikethrough: {
    fontSize: 14,
    fontWeight: "600",
    color: color.$errorText,
    textDecorationLine: "line-through",
    textAlign: "center",
    marginBottom: 4 / 2,
  },
  subscribeButton: {
    backgroundColor: color.$primary,
    outlineWidth: 1,
    outlineColor: color.$primaryEdge,
    outlineOffset: -1,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  subscribeButtonText: {
    fontSize: 14,
    fontWeight: "600",
    color: color.$ink,
  },
  currentBadge: {
    fontSize: 12,
    fontWeight: "600",
    color: color.$primaryText,
    marginTop: 16,
    textAlign: "center",
  },
}));
