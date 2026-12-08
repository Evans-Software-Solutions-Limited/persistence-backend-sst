/**
 * 28-coach-data-sharing-consent — shared constants for the coach data-sharing
 * consent mechanism (UK GDPR Art 9(2)(a) explicit consent), mobile side.
 *
 * Backend source of truth:
 *   microservices/core/src/application/relationships/consent.ts
 */

/**
 * The current consent copy/scope version, sent as `consentVersion` on every
 * accept (`POST /clients/me/relationships/:id/respond`), invite-code redeem
 * (`POST /trainers/accept-invite-code`) and Coach-tab sharing save
 * (`PUT /clients/me/relationships/:id/sharing`, PER-239) call.
 *
 * PER-239: `v2-2026-12` is the copy that names Sleep and heart data as an
 * area (signed off by Brad on 8 Dec 2026). The server stores Sleep only from
 * requests that carry this version or later.
 *
 * keep in sync with backend CONSENT_VERSION
 * (microservices/core/src/application/relationships/consent.ts) — this is a
 * shared string contract between the two, not derived at runtime. Bump both
 * together whenever the consent copy or the scope of shared data categories
 * changes.
 */
export const CONSENT_VERSION = "v2-2026-12";

/**
 * The privacy policy the consent step links out to
 * (`DataSharingConsentSheet`'s "Read our Privacy Policy" link), opened via
 * the app's existing `Linking.openURL` mechanism (react-native core, not
 * `expo-linking`'s `createURL` — this is an external https URL, not an
 * in-app deep link).
 *
 * Re-exported from `@/domain/models/legal`, which is the single source of
 * truth for legal-document URLs across the app (consent sheet, paywalls,
 * App Store Connect metadata). Kept exported here so existing consent-flow
 * imports keep working.
 */
export { PRIVACY_POLICY_URL } from "@/domain/models/legal";
