import { Platform } from "react-native";
import Purchases, {
  INTRO_ELIGIBILITY_STATUS,
  LOG_LEVEL,
  STORE_REPLACEMENT_MODE,
  type CustomerInfo,
  type PurchasesEntitlementInfo,
  type PurchasesPackage,
} from "react-native-purchases";
import type {
  ActiveEntitlement,
  PurchaseProduct,
  PurchasesError,
  PurchasesErrorKind,
  PurchasesPort,
} from "@/domain/ports/purchases.port";
import {
  billingCycleFromStoreProductId,
  freeTrialDaysFromGooglePlayOption,
  freeTrialDaysFromIntroOffer,
  parseStoreProductId,
  payUpFrontIntroOfferFromGooglePlayOption,
  payUpFrontIntroOfferFromIntroPrice,
  tierFromProductId,
} from "@/domain/services/purchaseOfferings";
import { fail, ok, type Result } from "@/shared/errors";
import { t } from "@persistence/i18n";

/**
 * Production `PurchasesPort` backed by RevenueCat's `react-native-purchases`
 * (App Store and Google Play rails).
 *
 * Spec: specs/milestones/M12-app-store-iap/FRONTEND_BRIEF.md
 *
 * Native module — only functional on a real device / EAS dev build (Expo Go
 * runs RevenueCat's mock "Preview API mode"). Constructed for iOS/Android in
 * `providers.tsx`; web has no native purchase adapter.
 *
 * The SDK exposes everything as static methods on `Purchases`; this adapter
 * wraps them behind the `Result`-returning port so containers stay free of
 * try/catch and the native dependency. Errors are mapped onto the
 * discriminated `PurchasesError` — chiefly `cancelled` (silent) vs. surfaced.
 *
 * The `default` offering is the contract (BRIEF: offering `default`,
 * `ofrng79adc3c998`). We read `offerings.all.default` falling back to
 * `offerings.current` so a dashboard rename of the "current" offering can't
 * silently empty the paywall.
 */

const DEFAULT_OFFERING_ID = "default";
const GOOGLE_PLAY_SUBSCRIPTION_IDS = new Set([
  "app.persistence.premium",
  "app.persistence.premium_plus",
  "app.persistence.trainer.individual",
  "app.persistence.start_up_coach_plus",
  "app.persistence.coach",
  "app.persistence.coach_pro",
]);

export class RevenueCatPurchasesAdapter implements PurchasesPort {
  private configured = false;
  private boundAppUserId: string | null = null;
  private identityGeneration = 0;

  isConfigured(): boolean {
    return this.configured;
  }

  configure(publicSdkKey: string): void {
    if (this.configured) return;
    // Empty key (dev without the RC dashboard wired) → leave unconfigured so
    // the iOS flow shows its inline "unavailable" state instead of the SDK
    // throwing on the first call.
    if (publicSdkKey.length === 0) return;
    if (__DEV__) {
      void Purchases.setLogLevel(LOG_LEVEL.DEBUG);
    }
    Purchases.configure({ apiKey: publicSdkKey });
    this.configured = true;
  }

  async logIn(appUserId: string): Promise<Result<void, PurchasesError>> {
    if (!this.configured) {
      return fail(notConfigured("logIn"));
    }
    const generation = ++this.identityGeneration;
    // Fail closed while changing customers or retrying a failed binding.
    this.boundAppUserId = null;
    try {
      await Purchases.logIn(appUserId);
      if (this.identityGeneration === generation) {
        this.boundAppUserId = appUserId;
      }
      return ok(undefined);
    } catch (err) {
      return fail(classifyPurchasesError(err));
    }
  }

  async logOut(): Promise<Result<void, PurchasesError>> {
    if (!this.configured) {
      // Nothing bound yet — logging out is a no-op, not an error.
      return ok(undefined);
    }
    ++this.identityGeneration;
    this.boundAppUserId = null;
    try {
      await Purchases.logOut();
      return ok(undefined);
    } catch (err) {
      return fail(classifyPurchasesError(err));
    }
  }

  async getPurchasablePackages(): Promise<
    Result<PurchaseProduct[], PurchasesError>
  > {
    if (!this.configured) {
      return fail(notConfigured("getPurchasablePackages"));
    }
    try {
      const offerings = await Purchases.getOfferings();
      const offering =
        offerings.all[DEFAULT_OFFERING_ID] ?? offerings.current ?? null;
      if (offering === null) return ok([]);
      return ok(
        offering.availablePackages
          .map(toPurchaseProduct)
          .filter((p): p is PurchaseProduct => p !== null),
      );
    } catch (err) {
      return fail(classifyPurchasesError(err));
    }
  }

  async getIntroEligibility(
    productIds: string[],
  ): Promise<Result<Record<string, boolean>, PurchasesError>> {
    if (!this.configured) {
      return fail(notConfigured("getIntroEligibility"));
    }
    try {
      const eligibility =
        await Purchases.checkTrialOrIntroductoryPriceEligibility(productIds);
      const map: Record<string, boolean> = {};
      for (const [productId, result] of Object.entries(eligibility)) {
        // ELIGIBLE only. INELIGIBLE / UNKNOWN / NO_INTRO_OFFER_EXISTS → false
        // so the paywall shows the non-intro state (RevenueCat's own guidance
        // for UNKNOWN) and never advertises a trial the user can't get.
        map[productId] =
          result.status ===
          INTRO_ELIGIBILITY_STATUS.INTRO_ELIGIBILITY_STATUS_ELIGIBLE;
      }
      return ok(map);
    } catch (err) {
      return fail(classifyPurchasesError(err));
    }
  }

  async getManagementUrl(): Promise<Result<string | null, PurchasesError>> {
    if (!this.configured) {
      return fail(notConfigured("getManagementUrl"));
    }
    try {
      const customerInfo = await Purchases.getCustomerInfo();
      return ok(customerInfo.managementURL);
    } catch (err) {
      return fail(classifyPurchasesError(err));
    }
  }

  async purchase(
    packageId: string,
  ): Promise<Result<ActiveEntitlement[], PurchasesError>> {
    if (!this.configured) {
      return fail(notConfigured("purchase"));
    }
    if (this.boundAppUserId === null) {
      return fail({
        kind: "identity_not_bound",
        code: null,
        message: t("account:plan.buy.connecting"),
      });
    }
    try {
      const pkg = await this.findPackage(packageId);
      if (pkg === null) {
        return fail({
          kind: "store_problem",
          code: null,
          message: t("account:plan.buy.planGone"),
        });
      }
      let productChangeInfo = null;
      if (Platform.OS === "android") {
        const beforePurchase = await Purchases.getCustomerInfo();
        const oldProductIdentifier = beforePurchase.activeSubscriptions[0];
        // Play reports the active subscription as `subscriptionId:basePlanId`
        // (`app.persistence.coach:monthly`); test membership on the
        // subscription-id portion so an upgrade is recognised as a product
        // change (proration) rather than mis-attempted as a fresh purchase —
        // which Play rejects as already-owned or double-bills. The FULL,
        // suffix-intact identifier is still what Play needs as
        // `oldProductIdentifier`.
        if (
          oldProductIdentifier &&
          GOOGLE_PLAY_SUBSCRIPTION_IDS.has(
            parseStoreProductId(oldProductIdentifier).subscriptionId,
          )
        ) {
          productChangeInfo = {
            oldProductIdentifier,
            replacementMode: STORE_REPLACEMENT_MODE.WITH_TIME_PRORATION,
          };
        }
      }
      const { customerInfo } =
        Platform.OS === "android"
          ? await Purchases.purchasePackage(pkg, null, productChangeInfo)
          : await Purchases.purchasePackage(pkg);
      return ok(toActiveEntitlements(customerInfo));
    } catch (err) {
      return fail(classifyPurchasesError(err));
    }
  }

  async restore(): Promise<Result<ActiveEntitlement[], PurchasesError>> {
    if (!this.configured) {
      return fail(notConfigured("restore"));
    }
    if (this.boundAppUserId === null) {
      return fail({
        kind: "identity_not_bound",
        code: null,
        message: t("account:plan.buy.connecting"),
      });
    }
    try {
      const customerInfo = await Purchases.restorePurchases();
      return ok(toActiveEntitlements(customerInfo));
    } catch (err) {
      return fail(classifyPurchasesError(err));
    }
  }

  /**
   * Re-read the offering and find the raw RevenueCat package by id. Stateless
   * (no cached package list) so a stale handle can never drive a purchase of
   * the wrong product.
   */
  private async findPackage(
    packageId: string,
  ): Promise<PurchasesPackage | null> {
    const offerings = await Purchases.getOfferings();
    const offering =
      offerings.all[DEFAULT_OFFERING_ID] ?? offerings.current ?? null;
    if (offering === null) return null;
    return (
      offering.availablePackages.find((p) => p.identifier === packageId) ?? null
    );
  }
}

/**
 * Normalise a RevenueCat package into the port's `PurchaseProduct`, or `null`
 * when its billing cadence can't be verified (an unrecognised Play base-plan
 * name) — the caller drops those rather than advertise a guessed term.
 */
function toPurchaseProduct(pkg: PurchasesPackage): PurchaseProduct | null {
  // Google exposes the base-plan-aware identifier on the selected option as
  // `subscriptionId:basePlanId`; the parent StoreProduct may contain only the
  // subscription id. Prefer the option id so annual/monthly classification is
  // deterministic on both stores.
  const productId =
    pkg.product.defaultOption?.storeProductId ?? pkg.product.identifier;
  const billingCycle = billingCycleFromStoreProductId(productId);
  if (billingCycle === null) return null;
  return {
    packageId: pkg.identifier,
    productId,
    tier: tierFromProductId(productId),
    billingCycle,
    price: pkg.product.price,
    priceString: pkg.product.priceString,
    pricePerMonthString: pkg.product.pricePerMonthString ?? null,
    // RevenueCat reflects the App Store Connect introductory offer on the
    // product; derive the free-trial length so the paywall copy matches it.
    introTrialDays:
      freeTrialDaysFromGooglePlayOption(pkg.product.defaultOption) ??
      freeTrialDaysFromIntroOffer(pkg.product.introPrice),
    payUpFrontIntroOffer:
      payUpFrontIntroOfferFromGooglePlayOption(pkg.product.defaultOption) ??
      payUpFrontIntroOfferFromIntroPrice(pkg.product.introPrice),
  };
}

/** Map `CustomerInfo.entitlements.active` to the port's snapshot shape. */
function toActiveEntitlements(info: CustomerInfo): ActiveEntitlement[] {
  return Object.values(info.entitlements.active).map(
    (ent: PurchasesEntitlementInfo) => ({
      entitlementId: ent.identifier,
      tier: tierFromProductId(ent.productIdentifier),
      productId: ent.productIdentifier,
      expiresAt: ent.expirationDate,
    }),
  );
}

function notConfigured(op: string): PurchasesError {
  return {
    kind: "not_configured",
    code: null,
    // oxlint-disable-next-line copy/no-hard-coded-copy -- for developers: only a build with no store key gets here
    message: `RevenueCat is not configured (called ${op}).`,
  };
}

/**
 * Map a thrown RevenueCat error onto the discriminated `PurchasesError`. Pure
 * — exported for tests. RevenueCat surfaces user-cancel via the
 * `userCancelled` boolean and a `PURCHASES_ERROR_CODE` string in `code`.
 */
export function classifyPurchasesError(err: unknown): PurchasesError {
  const e = (err ?? {}) as {
    userCancelled?: boolean;
    code?: string | number;
    message?: string;
    underlyingErrorMessage?: string;
  };

  if (e.userCancelled === true) {
    return {
      kind: "cancelled",
      code: codeToString(e.code),
      message: t("account:plan.buy.cancelled"),
    };
  }

  const code = codeToString(e.code);
  const reported = e.message ?? e.underlyingErrorMessage;

  return {
    // The kind is read from the provider's own words, never from translated
    // text. An error with no words is still about the purchase.
    kind: kindFromCode(code, reported ?? "purchase"),
    code,
    message: reported ?? t("account:plan.buy.failed"),
  };
}

function codeToString(code: string | number | undefined): string | null {
  if (code === undefined) return null;
  return String(code);
}

/**
 * Best-effort mapping of RevenueCat's error code / message onto our kinds.
 * RevenueCat's `PURCHASES_ERROR_CODE` values vary across SDK versions, so we
 * keyword-match defensively rather than enumerate them.
 */
function kindFromCode(
  code: string | null,
  message: string,
): PurchasesErrorKind {
  const haystack = `${code ?? ""} ${message}`.toLowerCase();
  if (haystack.includes("network")) return "network";
  if (
    haystack.includes("not allowed") ||
    haystack.includes("notallowed") ||
    haystack.includes("purchase_not_allowed")
  ) {
    return "purchase_not_allowed";
  }
  // Deferred purchase (Ask to Buy / SCA). RevenueCat surfaces this as
  // `PAYMENT_PENDING_ERROR`; it is NOT a failure, so match it BEFORE the
  // broad `payment` → store_problem catch below.
  if (haystack.includes("pending")) return "pending";
  if (
    haystack.includes("store") ||
    haystack.includes("product") ||
    haystack.includes("payment") ||
    haystack.includes("purchase")
  ) {
    return "store_problem";
  }
  return "unknown";
}
