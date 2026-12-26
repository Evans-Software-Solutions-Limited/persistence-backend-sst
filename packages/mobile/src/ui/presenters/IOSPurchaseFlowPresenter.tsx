import React from "react";
import {
  ScrollView,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  annualSaving,
  ctaFor,
  monthlyEquivalent,
  SUBSCRIPTION_CATALOG,
  staticTierPricing,
  tiersFor,
  type BillingCadence,
  type CatalogTier,
  type CatalogTierId,
  type TierPricing,
} from "@persistence/subscription-catalog";
import type {
  BillingCycle,
  SubscriptionTierName,
} from "@/domain/models/subscription";
import type { PayUpFrontIntroOffer } from "@/domain/ports/purchases.port";
import { PLogoDrawLoader } from "@/ui/components/PLogoDrawLoader";
import { SubscriptionLegalFooter } from "@/ui/components/subscription/SubscriptionLegalFooter";
import { themedStyles, usePalette } from "@/ui/theme/ColourMode";
import { useT } from "@/ui/hooks/useT";
import { t } from "@persistence/i18n";
import { displayLocale } from "@/shared/utils/locale";
import { planLines, planName } from "@/ui/components/subscription/planText";
import { fitWord } from "@/shared/utils/fitWord";

type Role = "user" | "trainer";
export type SubscriptionRailScreen = "persona" | "plans" | "manage";

export interface OnboardingRecommendationMode {
  recommendedTier: SubscriptionTierName;
  reasons: readonly string[];
  /**
   * False when the user skipped the questions the recommendation is drawn
   * from, so the page does not claim to be "based on your answers".
   */
  fromAnswers: boolean;
  onContinueFree: () => void;
  onSkip: () => void;
}

export interface IOSPurchaseFlowPresenterProps {
  tierPricing: Readonly<Partial<Record<CatalogTierId, TierPricing>>>;
  isLoading: boolean;
  errorMessage: string | null;
  isUnavailable: boolean;
  billingCycle: BillingCycle;
  currentBillingCycle: BillingCycle | null;
  currentTier: SubscriptionTierName;
  selectedRole: Role;
  purchasableTiers: ReadonlySet<SubscriptionTierName>;
  isTierTrialEligible: (tier: SubscriptionTierName) => boolean;
  tierTrialDays: (tier: SubscriptionTierName) => number | null;
  /**
   * Whether this customer can use an introductory offer on the tier — a free
   * trial or a one-off up-front payment. See the container.
   */
  isTierIntroOfferEligible: (tier: SubscriptionTierName) => boolean;
  tierPayUpFrontOffer: (
    tier: SubscriptionTierName,
  ) => PayUpFrontIntroOffer | null;
  hasTrialEligibilityData: boolean;
  monthlyOnlyTiers: ReadonlySet<SubscriptionTierName>;
  subscriptionEndsAt: string | null;
  isCancelledButActive: boolean;
  /** In a free trial now. Said beside the date, with no number of days. */
  inTrial?: boolean;
  isFoundingAccess?: boolean;
  currentTierDisplayName: string;
  isProcessing: boolean;
  processingPhase: "purchasing" | "activating" | null;
  isRestoring: boolean;
  screen?: SubscriptionRailScreen;
  onBillingCycleChange: (cycle: BillingCycle) => void;
  onTierSelect: (tier: SubscriptionTierName) => void;
  onRoleChange: (role: Role) => void;
  onPersonaSelect?: (role: Role) => void;
  onChangePlan?: () => void;
  onContinueFree?: () => void;
  onBack: () => void;
  onRetry: () => void;
  onRestore: () => void;
  onManageInAppStore: () => void;
  onboardingRecommendation?: OnboardingRecommendationMode;
  referralCodeEntry?: React.ReactNode;
}

/** The only mobile component allowed to print a resolved subscription price. */
export function Price({
  tier,
  pricing = staticTierPricing(tier),
  cadence,
  compact = false,
  monthlyEquivalentOnly = false,
}: {
  tier: CatalogTier;
  pricing?: TierPricing;
  cadence: BillingCadence;
  compact?: boolean;
  monthlyEquivalentOnly?: boolean;
}) {
  const t = useT();
  const styles = useStyles();
  // The free tier is already named "Free" and has no StoreKit product.
  // Omitting an amount avoids implying a storefront currency with `£0`.
  if (tier.id === "free") return null;

  const annual = cadence === "annual";
  const value = monthlyEquivalentOnly
    ? monthlyEquivalent(pricing)
    : annual
      ? pricing.annual
      : pricing.monthly;
  const provisional = annual ? tier.provisionalAnnual : tier.provisionalMonthly;
  if (value === null) return null;

  // Paid native-IAP prices must be printed exactly as StoreKit supplies them.
  // The API catalog contains GBP-denominated numeric values, which are useful
  // for the web rail but are not safe display fallbacks for another App Store
  // storefront.
  const label = monthlyEquivalentOnly
    ? pricing.annualMonthlyEquivalentLabel
    : annual
      ? pricing.annualLabel
      : pricing.monthlyLabel;
  if (label === undefined) return null;

  return (
    <View style={styles.priceRow}>
      <Text
        style={[
          styles.price,
          compact && styles.priceCompact,
          monthlyEquivalentOnly && styles.equivalentPrice,
          provisional && styles.priceProvisional,
        ]}
        accessibilityHint={
          provisional ? t("account:plan.flow.provisional") : undefined
        }
      >
        {label}
        {provisional ? "*" : ""}
      </Text>
      <Text
        style={[
          styles.priceUnit,
          monthlyEquivalentOnly && styles.equivalentUnit,
        ]}
      >
        {t(
          annual && !monthlyEquivalentOnly
            ? "account:plan.flow.perYear"
            : "account:plan.flow.perMonth",
        )}
      </Text>
    </View>
  );
}

function Header({
  title,
  onBack,
  onSkip,
}: {
  title: string;
  onBack: () => void;
  onSkip?: () => void;
}) {
  const t = useT();
  const styles = useStyles();
  const { color } = usePalette();
  return (
    <View style={styles.headerContainer}>
      <TouchableOpacity
        style={styles.backButton}
        onPress={onBack}
        testID="ios-purchase-back"
        accessibilityRole="button"
        accessibilityLabel={t("account:goBack")}
      >
        <Ionicons name="arrow-back" size={22} color={color.$text} />
      </TouchableOpacity>
      <Text style={styles.headerTitle}>{title}</Text>
      {onSkip ? (
        <TouchableOpacity
          style={styles.headerSkip}
          onPress={onSkip}
          testID="onboarding-recommendation-skip"
          accessibilityRole="button"
          accessibilityLabel={t("account:plan.flow.skipLabel")}
        >
          <Text style={styles.headerSkipText}>
            {t("account:onboarding.skip")}
          </Text>
        </TouchableOpacity>
      ) : (
        <View style={styles.headerSpacer} />
      )}
    </View>
  );
}

function PersonaChooser({
  onSelect,
  onBack,
  onRestore,
  restoreDisabled,
  isRestoring,
}: {
  onSelect: (role: Role) => void;
  onBack: () => void;
  onRestore: () => void;
  restoreDisabled: boolean;
  isRestoring: boolean;
}) {
  const t = useT();
  const styles = useStyles();
  const { color } = usePalette();
  const choices = [
    {
      id: "self",
      title: t("account:plan.persona.self"),
      description: t("account:plan.persona.selfBody"),
      icon: "person-outline" as const,
      role: "user" as const,
    },
    {
      id: "coach",
      title: t("account:plan.persona.coach"),
      description: t("account:plan.persona.coachBody"),
      icon: "people-outline" as const,
      role: "trainer" as const,
    },
    {
      id: "both",
      title: t("account:plan.persona.both"),
      description: t("account:plan.persona.bothBody"),
      icon: "sparkles-outline" as const,
      role: "trainer" as const,
    },
  ];

  return (
    <SafeAreaView style={styles.safeArea} testID="subscription-persona-chooser">
      <Header title={t("account:plan.persona.welcome")} onBack={onBack} />
      <ScrollView contentContainerStyle={styles.personaContent}>
        <Text style={styles.eyebrow}>{t("account:plan.persona.eyebrow")}</Text>
        <Text style={styles.personaTitle}>
          {t("account:onboarding.role.title")}
        </Text>
        <Text style={styles.personaSubtitle}>
          {t("account:plan.persona.body")}
        </Text>

        <View style={styles.personaChoices}>
          {choices.map((choice) => (
            <TouchableOpacity
              key={choice.id}
              style={[
                styles.personaChoice,
                choice.id === "both" && styles.personaChoiceBoth,
              ]}
              onPress={() => onSelect(choice.role)}
              testID={`persona-${choice.id}`}
            >
              <View
                style={[
                  styles.personaIcon,
                  choice.role === "trainer" && styles.personaIconTrainer,
                ]}
              >
                <Ionicons
                  name={choice.icon}
                  size={23}
                  color={
                    choice.role === "trainer"
                      ? color.$accentTrainerBright
                      : color.$primaryBright
                  }
                />
              </View>
              <View style={styles.personaChoiceText}>
                <Text style={styles.personaChoiceTitle}>{choice.title}</Text>
                <Text style={styles.personaChoiceDescription}>
                  {choice.description}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={color.$text4} />
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.infoCard}>
          <Ionicons
            name="information-circle-outline"
            size={18}
            color={color.$text3}
          />
          <Text style={styles.infoText}>
            {t("account:plan.persona.oneSubscription")}
          </Text>
        </View>

        <TouchableOpacity
          style={styles.restoreButton}
          onPress={onRestore}
          disabled={restoreDisabled}
          testID="ios-purchase-restore"
        >
          <Text style={styles.restoreButtonText}>
            {isRestoring
              ? t("account:plan.flow.restoring")
              : t("account:plan.flow.restore")}
          </Text>
        </TouchableOpacity>
        <SubscriptionLegalFooter />
      </ScrollView>
    </SafeAreaView>
  );
}

function CadenceToggle({
  value,
  onChange,
}: {
  value: BillingCycle;
  onChange: (value: BillingCycle) => void;
}) {
  const t = useT();
  const styles = useStyles();
  return (
    <View style={styles.cadenceToggle} accessibilityRole="tablist">
      {(["monthly", "yearly"] as const).map((cadence) => (
        <TouchableOpacity
          key={cadence}
          style={[
            styles.cadenceButton,
            value === cadence && styles.cadenceButtonActive,
          ]}
          onPress={() => onChange(cadence)}
          testID={cadence === "yearly" ? "billing-cycle-toggle" : undefined}
          accessibilityRole="tab"
          accessibilityState={{ selected: value === cadence }}
        >
          <Text
            style={[
              styles.cadenceText,
              value === cadence && styles.cadenceTextActive,
            ]}
          >
            {cadence === "monthly"
              ? t("account:plan.cycle.monthly")
              : t("account:plan.cycle.annual")}
          </Text>
          {cadence === "yearly" && (
            <Text style={styles.saveText}>{t("account:plan.cycle.save")}</Text>
          )}
        </TouchableOpacity>
      ))}
    </View>
  );
}

/** The plan cards' suite line, in plain words with the product names. */
function SuiteLine({ included }: { included: boolean }) {
  const styles = useStyles();
  const { color } = usePalette();
  return (
    <View style={styles.suiteLine}>
      <Ionicons
        name={included ? "sparkles-outline" : "close"}
        size={14}
        color={included ? color.$goldText : color.$text4}
      />
      <Text style={included ? styles.suiteIncluded : styles.suiteExcluded}>
        {t(
          included
            ? "account:plan.flow.suiteIncluded"
            : "account:plan.flow.suiteExcluded",
        )}
      </Text>
    </View>
  );
}

function PaidCta({
  tier,
  enabled,
  disabled,
  isCurrentPlan,
  onPress,
}: {
  tier: CatalogTier;
  enabled: boolean;
  disabled: boolean;
  isCurrentPlan: boolean;
  onPress: () => void;
}) {
  const t = useT();
  const styles = useStyles();
  const { color } = usePalette();
  if (isCurrentPlan) {
    return (
      <View
        style={[styles.comingSoon, styles.currentPlanCta]}
        accessibilityRole="text"
        accessibilityLabel={t("account:plan.flow.currentPlanLabel", {
          plan: planName(tier.id as SubscriptionTierName),
        })}
      >
        <Ionicons
          name="checkmark-circle"
          size={17}
          color={color.$successText}
        />
        <Text style={styles.currentPlanCtaText}>
          {t("account:plan.flow.currentPlan")}
        </Text>
      </View>
    );
  }
  const cta = ctaFor(tier, { iapAvailable: enabled });
  if (tier.id === "free") return null;
  if (cta.enabled) {
    return (
      <TouchableOpacity
        style={[styles.comingSoon, styles.purchaseCta]}
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        testID={`subscription-card-${tier.id}-subscribe`}
      >
        <Text style={styles.purchaseCtaText}>
          {t("account:plan.flow.choose", {
            plan: planName(tier.id as SubscriptionTierName),
          })}
        </Text>
      </TouchableOpacity>
    );
  }
  return (
    <View
      style={styles.comingSoon}
      accessibilityRole="text"
      accessibilityLabel={t("account:plan.flow.soonLabel", {
        plan: planName(tier.id as SubscriptionTierName),
      })}
      testID={`subscription-card-${tier.id}-coming-soon`}
    >
      <Ionicons name="time-outline" size={16} color={color.$text4} />
      <Text style={styles.comingSoonText}>{t("account:plan.flow.soon")}</Text>
    </View>
  );
}

/**
 * One line of what a plan gives, for a compact card. "Everything in X" says
 * nothing on its own, so it is left out unless it is all the plan lists.
 */
export function compactFeatureLine(tier: CatalogTier): string {
  const { features } = planLines(tier);
  const own = features.filter(
    (_, i) => !tier.features[i]?.startsWith("Everything in"),
  );
  return (own.length > 0 ? own : features).join(" · ");
}

/**
 * Plans for the onboarding plan page: the recommended one first, then the
 * rest. Athlete plans run from the fullest down so Free comes last; coach
 * plans keep their order by client capacity.
 */
export function orderPlansForRecommendation(
  tiers: readonly CatalogTier[],
  recommendedTier: string,
  trainer: boolean,
): CatalogTier[] {
  const rest = tiers.filter((tier) => tier.id !== recommendedTier);
  return [
    ...tiers.filter((tier) => tier.id === recommendedTier),
    ...(trainer ? rest : rest.reverse()),
  ];
}

function TierCard({
  tier,
  pricing,
  cadence,
  trainer,
  onContinueFree,
  purchaseEnabled,
  purchaseDisabled,
  isCurrent,
  isCurrentPlan,
  onTierSelect,
  trialDays,
  showTrial,
  payUpFrontOffer,
  isOnboardingRecommendation = false,
  compact = false,
}: {
  tier: CatalogTier;
  pricing: TierPricing;
  cadence: BillingCadence;
  trainer: boolean;
  onContinueFree?: () => void;
  purchaseEnabled: boolean;
  purchaseDisabled: boolean;
  isCurrent: boolean;
  isCurrentPlan: boolean;
  onTierSelect: () => void;
  trialDays: number | null;
  showTrial: boolean;
  payUpFrontOffer: PayUpFrontIntroOffer | null;
  isOnboardingRecommendation?: boolean;
  /**
   * The onboarding plan page shows every plan: the recommended one in full,
   * the rest compact (name, price, one line of benefits, button).
   */
  compact?: boolean;
}) {
  const t = useT();
  const styles = useStyles();
  const { color, pick } = usePalette();
  const saving = annualSaving(pricing);
  const equivalent = monthlyEquivalent(pricing);
  const annual = cadence === "annual" && pricing.annual !== null;
  const lines = planLines(tier);

  return (
    <View
      style={[
        styles.tierCard,
        tier.highlight && !compact && styles.tierCardHighlight,
        trainer && styles.tierCardTrainer,
        compact && styles.tierCardCompact,
        isOnboardingRecommendation && styles.tierCardRecommended,
        isCurrent && styles.tierCardCurrent,
      ]}
      testID={
        trainer
          ? `trainer-subscription-card-${tier.id}`
          : `subscription-card-${tier.id}`
      }
    >
      {tier.highlight && !isOnboardingRecommendation && !compact && (
        <View style={styles.recommendedPill}>
          <Ionicons name="sparkles" size={10} color={color.$goldInk} />
          <Text style={styles.recommendedText}>
            {t("account:plan.flow.suite")}
          </Text>
        </View>
      )}
      {isOnboardingRecommendation && (
        <View style={styles.recommendedPill}>
          <Ionicons name="sparkles" size={10} color={color.$goldInk} />
          <Text style={styles.recommendedText}>
            {t("account:plan.recommended")}
          </Text>
        </View>
      )}
      {isCurrent && (
        <View
          style={styles.currentPlanPill}
          accessibilityRole="text"
          accessibilityLabel={t("account:plan.flow.currentTierLabel", {
            plan: planName(tier.id as SubscriptionTierName),
          })}
          testID={`subscription-card-${tier.id}-current`}
        >
          <Ionicons
            name="checkmark-circle"
            size={14}
            color={color.$successText}
          />
          <Text style={styles.currentPlanPillText}>
            {t("account:plan.flow.currentTier")}
          </Text>
        </View>
      )}
      <View style={styles.tierHeader}>
        <View style={styles.tierTitleWrap}>
          <Text style={styles.tierName}>
            {planName(tier.id as SubscriptionTierName)}
          </Text>
          <Text style={styles.tierTagline}>{lines.tagline}</Text>
        </View>
        <View style={styles.tierPriceWrap}>
          <Price tier={tier} pricing={pricing} cadence={cadence} compact />
          {annual &&
            equivalent !== null &&
            pricing.annualMonthlyEquivalentLabel !== undefined && (
              <View style={styles.equivalentRow}>
                <Price
                  tier={tier}
                  pricing={pricing}
                  cadence="annual"
                  compact
                  monthlyEquivalentOnly
                />
                {saving ? (
                  <Text style={styles.equivalentText}>
                    {t("account:plan.flow.saving", { percent: saving })}
                  </Text>
                ) : null}
              </View>
            )}
        </View>
      </View>

      {tier.clients !== null && !compact && (
        <View style={styles.clientRow}>
          <View style={styles.clientBar}>
            <View
              style={[
                styles.clientBarFill,
                {
                  width: `${
                    typeof tier.clients === "number"
                      ? Math.min(100, (tier.clients / 30) * 100)
                      : 100
                  }%`,
                },
              ]}
            />
          </View>
          <Text style={styles.clientText}>
            {t("account:plan.flow.clients", { count: Number(tier.clients) })}
          </Text>
        </View>
      )}

      {compact ? (
        <Text
          style={styles.compactFeatures}
          testID={`subscription-card-${tier.id}-compact-features`}
        >
          {compactFeatureLine(tier)}
        </Text>
      ) : (
        <>
          <SuiteLine included={tier.suite} />
          <View style={styles.features}>
            {lines.features.map((feature) => (
              <View key={feature} style={styles.featureRow}>
                <Ionicons
                  name="checkmark"
                  size={15}
                  color={pick(
                    trainer ? color.$accentTrainerText : color.$primaryText,
                    color.$successText,
                  )}
                />
                <Text style={styles.featureText}>{feature}</Text>
              </View>
            ))}
          </View>
        </>
      )}

      {payUpFrontOffer ? (
        <View
          style={styles.introOfferBanner}
          testID={`intro-offer-banner-${tier.id}`}
        >
          <Ionicons
            name="pricetag-outline"
            size={15}
            color={color.$primaryText}
          />
          <View style={styles.introOfferTextWrap}>
            <Text style={styles.introOfferPriceText}>
              {t("account:plan.flow.intro", {
                price: payUpFrontOffer.priceString,
                period: payUpFrontOffer.periodLabel,
              })}
            </Text>
            <Text style={styles.introOfferRenewalText}>
              {t("account:plan.flow.introRenewal")}
            </Text>
          </View>
        </View>
      ) : (
        showTrial &&
        trialDays !== null && (
          <View style={styles.trialBanner} testID={`trial-banner-${tier.id}`}>
            <Ionicons
              name="gift-outline"
              size={15}
              color={color.$primaryText}
            />
            <Text style={styles.trialBannerText}>
              {t("account:plan.flow.trialDays", { count: trialDays })}
            </Text>
          </View>
        )
      )}

      {tier.id === "free" ? (
        <TouchableOpacity
          style={styles.continueFree}
          onPress={onContinueFree}
          testID="subscription-card-free-continue"
        >
          <Text style={styles.continueFreeText}>
            {isOnboardingRecommendation
              ? t("account:plan.flow.continueWithFree")
              : t("account:plan.flow.continueFree")}
          </Text>
        </TouchableOpacity>
      ) : (
        <PaidCta
          tier={tier}
          enabled={purchaseEnabled}
          disabled={purchaseDisabled}
          isCurrentPlan={isCurrentPlan}
          onPress={onTierSelect}
        />
      )}
    </View>
  );
}

function PlansScreen(props: IOSPurchaseFlowPresenterProps) {
  const t = useT();
  const styles = useStyles();
  const { color } = usePalette();
  const trainer = props.selectedRole === "trainer";
  const cadence: BillingCadence =
    props.billingCycle === "yearly" ? "annual" : "monthly";
  const allTiers = tiersFor(trainer ? "coach" : "consumer");
  const recommendation = props.onboardingRecommendation;
  const tiers = recommendation
    ? orderPlansForRecommendation(
        allTiers,
        recommendation.recommendedTier,
        trainer,
      )
    : allTiers;
  // Athletes end the list on the Free card, which carries "Continue with
  // Free". Coach plans have no Free card, so the link below stands in for it.
  const hasFreeCard = tiers.some((tier) => tier.id === "free");
  const hasProvisional = tiers.some((tier) =>
    cadence === "annual" ? tier.provisionalAnnual : tier.provisionalMonthly,
  );
  const currentCadence =
    props.currentBillingCycle === null
      ? null
      : props.currentBillingCycle === "yearly"
        ? "annual"
        : "monthly";
  return (
    <SafeAreaView style={styles.safeArea}>
      <Header
        title={
          trainer
            ? t("account:plan.flow.coachTitle")
            : t("account:plan.flow.title")
        }
        onBack={props.onBack}
        onSkip={recommendation?.onSkip}
      />
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {props.isUnavailable && (
          <View style={styles.noticeCard} testID="ios-purchase-unavailable">
            <Text style={styles.noticeText}>
              {t("account:plan.flow.comingSoon")}
            </Text>
          </View>
        )}

        {recommendation && (
          <View style={styles.onboardingRecommendationIntro}>
            <Text style={styles.eyebrow}>
              {recommendation.fromAnswers
                ? t("account:plan.flow.basedOnAnswers")
                : t("account:plan.flow.mostComplete")}
            </Text>
            <Text style={styles.onboardingRecommendationTitle}>
              {recommendation.fromAnswers
                ? t("account:plan.flow.yourPlan")
                : t("account:plan.flow.everything")}
            </Text>
            <Text style={styles.onboardingRecommendationBody}>
              {recommendation.fromAnswers
                ? t("account:plan.flow.basedBody")
                : t("account:plan.flow.skippedBody")}
            </Text>
            {recommendation.reasons.slice(0, 3).map((reason) => (
              <Text key={reason} style={styles.onboardingRecommendationReason}>
                • {reason}
              </Text>
            ))}
          </View>
        )}

        {!recommendation && (
          <View style={styles.roleToggleContainer}>
            <TouchableOpacity
              style={[
                styles.roleToggleButton,
                !trainer && styles.roleToggleButtonActive,
              ]}
              onPress={() => props.onRoleChange("user")}
              testID="role-toggle-user"
            >
              <Text
                style={[
                  styles.roleToggleText,
                  !trainer && styles.roleToggleTextActive,
                ]}
              >
                {t("account:plan.flow.individuals")}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.roleToggleButton,
                trainer && styles.roleToggleButtonActiveTrainer,
              ]}
              onPress={() => props.onRoleChange("trainer")}
              testID="role-toggle-trainer"
            >
              <Text
                style={[
                  styles.roleToggleText,
                  trainer && styles.roleToggleTextActive,
                ]}
              >
                {t("account:plan.flow.coaches")}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        <View style={styles.cadenceWrap}>
          <CadenceToggle
            value={props.billingCycle}
            onChange={props.onBillingCycleChange}
          />
        </View>

        {trainer && (
          <View style={styles.coachExplainer}>
            <View style={styles.coachExplainerColumn}>
              <Ionicons
                name="people-outline"
                size={17}
                color={color.$accentTrainerText}
              />
              <Text style={styles.coachExplainerTitle}>
                {t("account:plan.flow.capacity")}
              </Text>
              <Text style={styles.coachExplainerText}>5 → 15 → 30</Text>
            </View>
            <View style={styles.coachExplainerColumn}>
              <Ionicons
                name="sparkles-outline"
                size={17}
                color={color.$goldText}
              />
              <Text style={styles.coachExplainerTitle}>
                {t("account:plan.flow.adaptive")}
              </Text>
              <Text style={styles.coachExplainerText}>
                {t("account:plan.flow.optional")}
              </Text>
            </View>
          </View>
        )}

        <View style={styles.tierCards}>
          {tiers.map((tier) => (
            <TierCard
              key={tier.id}
              tier={tier}
              pricing={props.tierPricing[tier.id] ?? staticTierPricing(tier)}
              cadence={cadence}
              trainer={trainer}
              onContinueFree={props.onContinueFree}
              purchaseEnabled={props.purchasableTiers.has(
                tier.id as SubscriptionTierName,
              )}
              purchaseDisabled={props.isProcessing || props.isRestoring}
              isCurrent={props.currentTier === tier.id}
              isCurrentPlan={
                props.currentTier === tier.id && currentCadence === cadence
              }
              onTierSelect={() =>
                props.onTierSelect(tier.id as SubscriptionTierName)
              }
              trialDays={props.tierTrialDays(tier.id as SubscriptionTierName)}
              showTrial={
                props.hasTrialEligibilityData &&
                props.currentTier !== tier.id &&
                props.isTierTrialEligible(tier.id as SubscriptionTierName)
              }
              // Gated on INTRO eligibility, not trial eligibility. On Android
              // `isTierTrialEligible` means "has a free trial", so a Play
              // offer configured as a single up-front payment with no trial
              // phase could never be shown — the exact offer type this
              // renders. Dropping the gate entirely is not the answer either:
              // on iOS it would advertise an intro price to somebody who has
              // already used one and cannot have it.
              payUpFrontOffer={
                props.hasTrialEligibilityData &&
                props.currentTier !== tier.id &&
                props.isTierIntroOfferEligible(tier.id as SubscriptionTierName)
                  ? props.tierPayUpFrontOffer(tier.id as SubscriptionTierName)
                  : null
              }
              isOnboardingRecommendation={
                recommendation?.recommendedTier === tier.id
              }
              compact={
                recommendation !== undefined &&
                recommendation.recommendedTier !== tier.id
              }
            />
          ))}
        </View>

        {props.referralCodeEntry}

        {recommendation && !hasFreeCard && (
          <TouchableOpacity
            style={styles.continueFree}
            onPress={recommendation.onContinueFree}
            testID="onboarding-continue-free"
            accessibilityRole="button"
          >
            <Text style={styles.continueFreeText}>
              {t("account:plan.flow.continueWithFree")}
            </Text>
          </TouchableOpacity>
        )}

        {hasProvisional && (
          <Text style={styles.provisionalFootnote}>
            {t("account:plan.flow.provisionalNote")}
          </Text>
        )}
        <TouchableOpacity
          style={styles.restoreButton}
          onPress={props.onRestore}
          disabled={props.isProcessing || props.isRestoring}
          testID="ios-purchase-restore"
        >
          <Text style={styles.restoreButtonText}>
            {props.isRestoring
              ? t("account:plan.flow.restoring")
              : t("account:plan.flow.restore")}
          </Text>
        </TouchableOpacity>
        <SubscriptionLegalFooter />
      </ScrollView>
    </SafeAreaView>
  );
}

function ManageScreen(props: IOSPurchaseFlowPresenterProps) {
  const t = useT();
  const styles = useStyles();
  const { color } = usePalette();
  const tier = SUBSCRIPTION_CATALOG.find(
    (candidate) => candidate.id === (props.currentTier as CatalogTierId),
  );
  const cadence: BillingCadence | null =
    props.currentBillingCycle === null
      ? null
      : props.currentBillingCycle === "yearly"
        ? "annual"
        : "monthly";
  const renewal = props.subscriptionEndsAt
    ? new Date(props.subscriptionEndsAt).toLocaleDateString(
        displayLocale("en-GB"),
        {
          day: "numeric",
          month: "short",
          year: "numeric",
        },
      )
    : null;

  return (
    <SafeAreaView style={styles.safeArea} testID="subscription-manage-screen">
      <Header title={t("account:menu.subscription")} onBack={props.onBack} />
      <ScrollView contentContainerStyle={styles.manageContent}>
        <View style={styles.manageHero}>
          <View style={styles.manageHeroTop}>
            <Text style={styles.eyebrow}>
              {t("account:plan.manage.eyebrow")}
            </Text>
            <Text style={styles.activePill}>
              {props.isCancelledButActive && !props.isFoundingAccess
                ? t("account:plan.manage.cancelled")
                : t("account:plan.manage.active")}
            </Text>
          </View>
          <View
            style={styles.managePlanRow}
            testID="subscription-manage-plan-layout"
          >
            <View style={styles.managePlanDetails}>
              <Text style={styles.managePlanName}>
                {tier
                  ? planName(props.currentTier)
                  : props.currentTierDisplayName}
              </Text>
              {tier && <SuiteLine included={tier.suite} />}
            </View>
            {tier && (
              <View
                style={styles.manageBilling}
                testID="subscription-manage-billing"
              >
                <Text style={styles.manageCadence}>
                  {props.isFoundingAccess
                    ? t("account:plan.manage.granted")
                    : cadence === null
                      ? t("account:plan.manage.currentPeriod")
                      : cadence === "annual"
                        ? t("account:plan.cycle.annual")
                        : t("account:plan.cycle.monthly")}
                </Text>
                {(props.inTrial || renewal) && (
                  <Text style={styles.equivalentText}>
                    {props.inTrial && (
                      <Text style={styles.manageTrial}>
                        {t("account:menu.freeTrial")}
                      </Text>
                    )}
                    {props.inTrial && renewal && " · "}
                    {renewal &&
                      t(
                        props.isFoundingAccess
                          ? "account:plan.manage.until"
                          : props.isCancelledButActive
                            ? "account:plan.manage.ends"
                            : "account:plan.manage.renews",
                        { date: renewal },
                      )}
                  </Text>
                )}
              </View>
            )}
          </View>
        </View>

        <View style={styles.manageActions}>
          <TouchableOpacity
            style={styles.manageRow}
            onPress={props.onChangePlan}
            testID="subscription-change-plan"
          >
            <Ionicons
              name="swap-horizontal-outline"
              size={19}
              color={color.$text3}
            />
            <Text style={styles.manageRowLabel}>
              {t("account:plan.manage.change")}
            </Text>
            <Ionicons name="chevron-forward" size={17} color={color.$text4} />
          </TouchableOpacity>
          {props.isFoundingAccess ? (
            <View style={styles.manageRow} testID="founding-access-details">
              <Ionicons
                name="calendar-outline"
                size={19}
                color={color.$text3}
              />
              <Text
                style={styles.manageRowLabel}
                {...fitWord(t("account:plan.manage.fixedTerm"))}
              >
                {t("account:plan.manage.fixedTerm")}
              </Text>
              <Text style={styles.manageRowDetail}>
                {t("account:plan.manage.noRenewal")}
              </Text>
            </View>
          ) : (
            <>
              <TouchableOpacity
                style={styles.manageRow}
                onPress={props.onManageInAppStore}
                testID="ios-purchase-manage"
              >
                <Ionicons
                  name={
                    Platform.OS === "android"
                      ? "logo-google-playstore"
                      : "logo-apple"
                  }
                  size={19}
                  color={color.$text3}
                />
                <Text style={styles.manageRowLabel}>
                  {t("account:plan.manage.payment")}
                </Text>
                <Text style={styles.manageRowDetail}>
                  {t(
                    Platform.OS === "android"
                      ? "account:plan.manage.googlePlay"
                      : "account:plan.manage.appStore",
                  )}
                </Text>
              </TouchableOpacity>
              <View style={styles.manageRow}>
                <Ionicons
                  name="calendar-outline"
                  size={19}
                  color={color.$text3}
                />
                <Text style={styles.manageRowLabel}>
                  {t("account:plan.manage.period")}
                </Text>
                <Text style={styles.manageRowDetail}>
                  {cadence === null
                    ? t("account:plan.buy.unavailable")
                    : cadence === "annual"
                      ? t("account:plan.cycle.annual")
                      : t("account:plan.cycle.monthly")}
                </Text>
              </View>
            </>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

export function IOSPurchaseFlowPresenter(props: IOSPurchaseFlowPresenterProps) {
  const styles = useStyles();
  const { color } = usePalette();
  if (props.isLoading) {
    return (
      <SafeAreaView style={styles.safeArea} testID="ios-purchase-loading">
        <View style={styles.centeredContainer}>
          <PLogoDrawLoader />
          <Text style={styles.loadingText}>
            {t("account:plan.flow.loading")}
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (props.errorMessage) {
    return (
      <SafeAreaView style={styles.safeArea} testID="ios-purchase-error">
        <View style={styles.centeredContainer}>
          <Ionicons name="warning" size={48} color={color.$errorText} />
          <Text style={styles.errorTitle}>
            {t("account:plan.flow.loadFailed")}
          </Text>
          <Text style={styles.errorMessage}>{props.errorMessage}</Text>
          <TouchableOpacity
            style={styles.continueFree}
            onPress={props.onRetry}
            testID="ios-purchase-retry"
          >
            <Text style={styles.continueFreeText}>{t("retry")}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  let content: React.ReactNode;
  if (props.screen === "manage") {
    content = <ManageScreen {...props} />;
  } else if (props.screen === "persona") {
    content = (
      <PersonaChooser
        onSelect={props.onPersonaSelect ?? props.onRoleChange}
        onBack={props.onBack}
        onRestore={props.onRestore}
        restoreDisabled={props.isProcessing || props.isRestoring}
        isRestoring={props.isRestoring}
      />
    );
  } else {
    content = <PlansScreen {...props} />;
  }

  return (
    <View style={styles.presenterRoot}>
      {content}
      {props.processingPhase !== null && (
        <View
          style={styles.processingOverlay}
          accessible
          accessibilityRole="progressbar"
          accessibilityLiveRegion="polite"
          accessibilityLabel={
            props.processingPhase === "activating"
              ? t("account:plan.flow.activatingLabel")
              : t("account:plan.flow.completingLabel")
          }
          testID="ios-purchase-processing"
        >
          <View style={styles.processingCard}>
            <PLogoDrawLoader accessible={false} />
            <Text style={styles.processingTitle}>
              {props.processingPhase === "activating"
                ? t("account:plan.flow.activating")
                : t("account:plan.flow.completing")}
            </Text>
            <Text style={styles.processingBody}>
              {t("account:plan.flow.keepOpen")}
            </Text>
          </View>
        </View>
      )}
    </View>
  );
}

const useStyles = themedStyles(({ color, edge, pick }) => ({
  presenterRoot: { flex: 1 },
  safeArea: { flex: 1 },
  centeredContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    gap: 16,
  },
  loadingText: { color: color.$text, fontSize: 16, marginTop: 16 },
  errorTitle: { color: color.$text, fontSize: 20, fontWeight: "700" },
  errorMessage: { color: color.$text2, fontSize: 14, textAlign: "center" },
  headerContainer: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  backButton: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    backgroundColor: color.$surface,
  },
  headerTitle: {
    flex: 1,
    color: color.$text,
    fontSize: 18,
    fontWeight: "700",
    textAlign: "center",
  },
  headerSpacer: { width: 40 },
  headerSkip: {
    minWidth: 40,
    minHeight: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  headerSkipText: {
    color: color.$primaryText,
    fontSize: 14,
    fontWeight: "700",
  },
  scrollView: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 28 },
  personaContent: { padding: 22, paddingBottom: 48 },
  eyebrow: {
    color: color.$primaryBright,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1.5,
  },
  personaTitle: {
    marginTop: 14,
    color: color.$text,
    fontSize: 34,
    lineHeight: 38,
    fontWeight: "800",
    letterSpacing: -1.2,
  },
  personaSubtitle: {
    marginTop: 12,
    color: color.$text2,
    fontSize: 14,
    lineHeight: 21,
  },
  personaChoices: { marginTop: 25, gap: 12 },
  personaChoice: {
    minHeight: 92,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 15,
    borderWidth: 1,
    borderColor: color.$border2,
    borderRadius: 18,
    backgroundColor: color.$surface,
  },
  personaChoiceBoth: {
    borderColor: pick(color.$accentTrainerDim, edge("accentTrainer", 0.22)),
    backgroundColor: color.$accentTrainerDim,
  },
  personaIcon: {
    width: 52,
    height: 52,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 15,
    backgroundColor: color.$primaryDim,
  },
  personaIconTrainer: { backgroundColor: color.$accentTrainerDim },
  personaChoiceText: { flex: 1 },
  personaChoiceTitle: { color: color.$text, fontSize: 17, fontWeight: "700" },
  personaChoiceDescription: {
    marginTop: 4,
    color: color.$text3,
    fontSize: 12.5,
    lineHeight: 18,
  },
  infoCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    marginTop: 20,
    padding: 14,
    borderWidth: 1,
    borderColor: color.$border,
    borderRadius: 14,
    backgroundColor: color.$surface,
  },
  infoText: { flex: 1, color: color.$text2, fontSize: 12, lineHeight: 18 },
  roleToggleContainer: {
    flexDirection: "row",
    gap: 4,
    marginTop: 8,
    padding: 4,
    borderWidth: 1,
    borderColor: color.$border,
    borderRadius: 13,
    backgroundColor: color.$surface2,
  },
  roleToggleButton: {
    flex: 1,
    minHeight: 39,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 9,
  },
  roleToggleButtonActive: { backgroundColor: color.$primaryDim },
  roleToggleButtonActiveTrainer: { backgroundColor: color.$accentTrainerDim },
  roleToggleText: { color: color.$text3, fontSize: 13, fontWeight: "600" },
  roleToggleTextActive: { color: color.$text },
  cadenceWrap: { alignItems: "center", marginVertical: 16 },
  cadenceToggle: {
    flexDirection: "row",
    padding: 4,
    borderWidth: 1,
    borderColor: color.$border,
    borderRadius: 12,
    backgroundColor: color.$surface2,
  },
  cadenceButton: {
    minHeight: 34,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    borderRadius: 9,
  },
  cadenceButtonActive: { backgroundColor: color.$surface4 },
  cadenceText: { color: color.$text3, fontSize: 13, fontWeight: "600" },
  cadenceTextActive: { color: color.$text },
  saveText: { marginLeft: 6, color: color.$successText, fontSize: 10 },
  noticeCard: {
    marginTop: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: color.$primaryDim,
  },
  noticeText: { color: color.$text2, fontSize: 12, textAlign: "center" },
  onboardingRecommendationIntro: {
    gap: 6,
    marginTop: 10,
    marginBottom: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: color.$border,
    borderRadius: 16,
    backgroundColor: color.$surface,
  },
  onboardingRecommendationTitle: {
    color: color.$text,
    fontSize: 23,
    fontWeight: "800",
  },
  onboardingRecommendationBody: {
    color: color.$text2,
    fontSize: 13,
    lineHeight: 19,
  },
  onboardingRecommendationReason: {
    color: color.$text2,
    fontSize: 12,
    lineHeight: 18,
  },
  onboardingOtherPlans: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: 44,
    marginTop: 10,
  },
  onboardingOtherPlansText: {
    color: color.$primaryText,
    fontSize: 14,
    fontWeight: "700",
  },
  coachExplainer: { flexDirection: "row", gap: 10, marginBottom: 14 },
  coachExplainerColumn: {
    flex: 1,
    minHeight: 92,
    padding: 12,
    borderWidth: 1,
    borderColor: color.$border,
    borderRadius: 13,
    backgroundColor: color.$surface,
  },
  coachExplainerTitle: {
    marginTop: 8,
    color: color.$text3,
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 0.8,
  },
  coachExplainerText: { marginTop: 5, color: color.$text2, fontSize: 11.5 },
  tierCards: { gap: 13 },
  tierCard: {
    position: "relative",
    padding: 16,
    borderWidth: 1.5,
    borderColor: color.$border2,
    borderRadius: 18,
    backgroundColor: color.$surface,
  },
  tierCardCompact: { paddingVertical: 14 },
  tierCardRecommended: { borderColor: color.$primaryLine, borderWidth: 2 },
  compactFeatures: {
    color: color.$text2,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 8,
  },
  tierCardHighlight: {
    borderColor: pick(color.$goldDim, color.$primaryLine),
    backgroundColor: pick(color.$goldDim, color.$surface),
  },
  tierCardTrainer: {
    borderColor: pick(color.$accentTrainerDim, edge("accentTrainer", 0.22)),
  },
  tierCardCurrent: {
    borderColor: color.$successLine,
    backgroundColor: color.$successDim,
  },
  recommendedPill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: -25,
    marginBottom: 10,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: color.$gold,
    outlineWidth: 1,
    outlineColor: color.$goldEdge,
    outlineOffset: -1,
  },
  recommendedText: { color: color.$goldInk, fontSize: 8.5, fontWeight: "800" },
  tierHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 10,
  },
  tierTitleWrap: { flex: 1 },
  tierName: { color: color.$text, fontSize: 18, fontWeight: "700" },
  tierTagline: {
    marginTop: 3,
    color: color.$text3,
    fontSize: 11.5,
    lineHeight: 16,
  },
  tierPriceWrap: { alignItems: "flex-end" },
  priceRow: { flexDirection: "row", alignItems: "baseline" },
  price: {
    color: color.$text,
    fontSize: 31,
    fontWeight: "800",
    letterSpacing: -1,
  },
  priceCompact: { fontSize: 22 },
  priceProvisional: {
    textDecorationLine: "underline",
    textDecorationStyle: "dashed",
  },
  priceUnit: { marginLeft: 3, color: color.$text3, fontSize: 10.5 },
  equivalentRow: { flexDirection: "row", alignItems: "center", marginTop: 3 },
  equivalentPrice: {
    color: color.$placeholder,
    fontSize: 9.5,
    letterSpacing: 0,
  },
  equivalentUnit: { color: color.$placeholder, fontSize: 9.5 },
  equivalentText: { marginTop: 3, color: color.$placeholder, fontSize: 9.5 },
  clientRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 12,
  },
  clientBar: {
    width: 54,
    height: 5,
    overflow: "hidden",
    borderRadius: 3,
    backgroundColor: color.$surface4,
  },
  clientBarFill: {
    height: "100%",
    borderRadius: 3,
    backgroundColor: color.$accentTrainerLine,
  },
  clientText: { color: color.$text2, fontSize: 11, fontWeight: "600" },
  suiteLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginTop: 12,
  },
  suiteIncluded: {
    color: color.$goldBright,
    fontSize: 11.5,
    fontWeight: "600",
  },
  suiteExcluded: { color: color.$text3, fontSize: 11.5 },
  features: { gap: 7, marginTop: 13 },
  trialBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    marginTop: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: color.$primaryDim,
  },
  trialBannerText: {
    color: color.$primaryText,
    fontSize: 12,
    fontWeight: "700",
  },
  introOfferBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 12,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: color.$primaryDim,
  },
  introOfferTextWrap: { flex: 1 },
  introOfferPriceText: {
    color: color.$primaryText,
    fontSize: 12,
    fontWeight: "700",
  },
  introOfferRenewalText: {
    marginTop: 2,
    color: color.$text3,
    fontSize: 10.5,
  },
  featureRow: { flexDirection: "row", alignItems: "flex-start", gap: 7 },
  featureText: { flex: 1, color: color.$text2, fontSize: 12, lineHeight: 17 },
  comingSoon: {
    height: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    marginTop: 16,
    borderWidth: 1,
    borderColor: color.$border2,
    borderRadius: 13,
    backgroundColor: color.$surface3,
  },
  comingSoonText: { color: color.$text3, fontSize: 14, fontWeight: "700" },
  purchaseCta: {
    borderColor: color.$primaryLine,
    backgroundColor: color.$primary,
  },
  purchaseCtaText: {
    color: color.$primaryInk,
    fontSize: 14,
    fontWeight: "700",
  },
  currentPlanPill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 12,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: color.$successLine,
    borderRadius: 999,
    backgroundColor: color.$successDim,
  },
  currentPlanPillText: {
    color: color.$successText,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.7,
  },
  currentPlanCta: {
    borderColor: color.$successLine,
    backgroundColor: color.$successDim,
  },
  currentPlanCtaText: {
    color: color.$successText,
    fontSize: 14,
    fontWeight: "700",
  },
  processingOverlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 100,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    backgroundColor: pick("rgba(8, 10, 15, 0.82)", color.$scrim),
  },
  processingCard: {
    width: "100%",
    maxWidth: 340,
    alignItems: "center",
    paddingHorizontal: 24,
    paddingVertical: 28,
    borderWidth: 1,
    borderColor: color.$border2,
    borderRadius: 18,
    backgroundColor: color.$surface,
  },
  processingTitle: {
    marginTop: 18,
    color: color.$text,
    fontSize: 18,
    fontWeight: "700",
    textAlign: "center",
  },
  processingBody: {
    marginTop: 8,
    color: color.$text2,
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
  },
  continueFree: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 16,
    paddingHorizontal: 24,
    borderRadius: 13,
    backgroundColor: color.$primary,
    outlineWidth: 1,
    outlineColor: color.$primaryEdge,
    outlineOffset: -1,
  },
  continueFreeText: {
    color: color.$primaryInk,
    fontSize: 14,
    fontWeight: "700",
  },
  provisionalFootnote: {
    marginTop: 12,
    color: color.$placeholder,
    fontSize: 10,
    textAlign: "center",
  },
  restoreButton: { alignItems: "center", padding: 16, marginTop: 10 },
  restoreButtonText: {
    color: color.$primaryText,
    fontSize: 13,
    fontWeight: "600",
  },
  manageContent: { padding: 18, paddingBottom: 40 },
  manageHero: {
    padding: 18,
    borderWidth: 1,
    borderColor: pick(color.$goldDim, color.$goldGlow),
    borderRadius: 18,
    backgroundColor: color.$goldDim,
  },
  manageHeroTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  activePill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: "hidden",
    backgroundColor: color.$successDim,
    color: color.$successText,
    fontSize: 9,
    fontWeight: "700",
  },
  managePlanRow: {
    gap: 12,
    marginTop: 13,
  },
  managePlanDetails: { minWidth: 0 },
  manageBilling: {
    alignSelf: "stretch",
    alignItems: "flex-end",
  },
  managePlanName: {
    color: color.$text,
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: -0.8,
  },
  manageCadence: {
    color: color.$text,
    fontSize: 15,
    fontWeight: "700",
    textAlign: "right",
  },
  manageTrial: { color: color.$emberText, fontWeight: "700" },
  manageActions: {
    overflow: "hidden",
    marginTop: 18,
    borderWidth: 1,
    borderColor: color.$border,
    borderRadius: 16,
    backgroundColor: color.$surface,
  },
  manageRow: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    paddingHorizontal: 15,
    borderBottomWidth: 1,
    borderBottomColor: color.$border,
  },
  manageRowLabel: {
    flex: 1,
    color: color.$text,
    fontSize: 13.5,
    fontWeight: "600",
  },
  manageRowDetail: { color: color.$text3, fontSize: 11 },
}));
