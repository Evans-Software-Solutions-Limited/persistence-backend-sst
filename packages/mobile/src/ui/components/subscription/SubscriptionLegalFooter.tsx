import React from "react";
import { Linking, Platform, Text, TouchableOpacity, View } from "react-native";
import {
  PRIVACY_POLICY_URL,
  termsOfUseUrlForPlatform,
} from "@/domain/models/legal";
import { themedStyles } from "@/ui/theme/ColourMode";
import { useT } from "@/ui/hooks/useT";

/**
 * Legal disclosure block rendered at the foot of every subscription purchase
 * surface.
 *
 * Apple App Review Guideline 3.1.2 requires that an auto-renewable
 * subscription's point of purchase discloses, *in the binary*, the renewal
 * mechanics plus **functional** links to the Terms of Use (EULA) and the
 * privacy policy. The plan tiles above already carry title / length / price
 * per period; this block supplies the remaining two requirements.
 *
 * Rendered by both purchase rails so the two stay in lockstep:
 *   - `IOSPurchaseFlowPresenter` (Apple IAP via RevenueCat) — `rail="store"`
 *   - `SubscriptionSelectionPresenter` (non-iOS catalogue) — `rail="store"`
 *
 * The disclosure text is rail-aware because the billing relationship differs
 * per store, and naming the wrong one is both untrue and a review risk:
 *
 *   - `rail="store"` (default) — platform IAP. Resolves to **Apple Account**
 *     on iOS and **Google Play account** on Android, so the same component
 *     serves a future Play submission without a call-site change. Google Play
 *     policy requires the equivalent disclosure, and naming Apple on Android
 *     would fail it.
 *   - `rail="card"` — a rail that charges a payment method directly and is
 *     managed in-app. **No surface uses this today**: the Stripe Apple Pay rail
 *     was removed under App Review Guideline 2.1. Kept for a future non-store
 *     rail (Android/web); do not point an iOS surface at it (§3.1.1).
 *
 * Links open in the system browser. A `Linking` rejection is swallowed — a
 * dead browser handoff must never wedge the purchase flow — matching the
 * established pattern in `DataSharingConsentSheet`.
 *
 * @see https://developer.apple.com/app-store/review/guidelines/#3.1.2
 */
export type SubscriptionLegalFooterProps = {
  /** Which billing rail this surface uses. Defaults to platform IAP. */
  rail?: "store" | "card";
};

/**
 * The renewal mechanics are identical across rails and are what Apple 3.1.2
 * and Google Play's subscription policy both require; only the account being
 * charged and the place you manage it differ. Each one is a whole text, so a
 * translation never joins fragments.
 */
function disclosureFor(rail: "store" | "card") {
  if (rail === "card") return "account:plan.legal.card";
  return Platform.OS === "android"
    ? "account:plan.legal.google"
    : "account:plan.legal.apple";
}

/**
 * The UK's 14-day cancellation rights (Consumer Subscription Contracts
 * Regulations 2026, from 1 January 2027). Everyone sees it, because the app
 * can't tell where someone lives, so it starts by saying who it is for. The
 * stores make the refunds, and each does it its own way.
 */
function ukRightsForStore() {
  return Platform.OS === "android"
    ? "account:plan.legal.ukGoogle"
    : "account:plan.legal.ukApple";
}

export function SubscriptionLegalFooter({
  rail = "store",
}: SubscriptionLegalFooterProps = {}) {
  const t = useT();
  const styles = useStyles();
  const open = (url: string) => {
    Linking.openURL(url).catch(() => {});
  };

  return (
    <View style={styles.container} testID="subscription-legal-footer">
      <Text style={styles.disclosure} testID="subscription-legal-disclosure">
        {t(disclosureFor(rail))}
      </Text>
      {rail === "store" && (
        <Text style={styles.disclosure} testID="subscription-legal-uk-rights">
          {t(ukRightsForStore())}
        </Text>
      )}

      <View style={styles.linkRow}>
        <TouchableOpacity
          onPress={() => open(termsOfUseUrlForPlatform(Platform.OS))}
          testID="subscription-terms-link"
          accessibilityRole="link"
          accessibilityLabel={t("account:plan.legal.termsLabel")}
        >
          <Text style={styles.link}>{t("account:plan.legal.terms")}</Text>
        </TouchableOpacity>

        <Text style={styles.separator}>·</Text>

        <TouchableOpacity
          onPress={() => open(PRIVACY_POLICY_URL)}
          testID="subscription-privacy-link"
          accessibilityRole="link"
          accessibilityLabel={t("account:plan.legal.privacyLabel")}
        >
          <Text style={styles.link}>{t("account:plan.legal.privacy")}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const useStyles = themedStyles(({ color }) => ({
  container: {
    paddingHorizontal: 24,
    paddingTop: 8,
    marginBottom: 32,
    gap: 12,
  },
  disclosure: {
    fontSize: 11,
    lineHeight: 16,
    color: color.$text2,
    textAlign: "center",
  },
  linkRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  link: {
    fontSize: 12,
    fontWeight: "600",
    color: color.$primaryText,
  },
  separator: {
    fontSize: 12,
    color: color.$text2,
  },
}));
