/**
 * 28-coach-data-sharing-consent — shared constants for the coach data-sharing
 * consent mechanism (UK GDPR Art 9(2)(a) explicit consent).
 */

/**
 * The current consent copy/scope version, stamped on every
 * `data_sharing_consents` row and on `pt_client_relationships.consent_version`
 * at grant time. Bump this string whenever the consent copy or the scope of
 * shared data categories changes — a version bump does NOT retroactively
 * invalidate consent already recorded against the prior version; it only
 * applies to new grants going forward.
 *
 * Mirrored on mobile as `CONSENT_VERSION` (packages/mobile) with a
 * `// keep in sync with backend CONSENT_VERSION` comment — the string is a
 * shared contract between the two, not derived at runtime.
 *
 * PER-239: `v2-2026-12` is the copy that names Sleep and heart data as an
 * area a coach can see (consent-copy draft, signed off by Brad on 8 Dec
 * 2026). The server stores Sleep only from requests that carry this version
 * or later (`consentAllowsSleep` in sharingAreas.ts).
 */
export const CONSENT_VERSION = "v2-2026-12";

/**
 * PER-239: the consent copy before Sleep and heart data was an area
 * (`v1-2026-07`). Logged by the Coach-tab PUT when an older app build sends
 * no version, and by the Sleep reset migration (20261208120000).
 */
export const LEGACY_CONSENT_VERSION = "v1-2026-07";

/**
 * PER-239: the first consent version whose copy covers Sleep and heart data.
 * Sleep is stored as on only from a request carrying this version or later.
 */
export const SLEEP_CONSENT_VERSION = "v2-2026-12";

/**
 * Where a `data_sharing_consents` row's grant/withdraw event originated.
 * Threaded through as `source` on every insert (recordDataSharingConsent.ts).
 */
export type ConsentSource =
  | "invite_accept"
  | "invite_code_redeem"
  // PER-108: a personal invite code (one invited client) — the relationship
  // goes active on redeem, so this is the only consent capture point.
  | "personal_invite_redeem"
  // PER-121 (design F): the one-time "Share progress photos with your
  // coaches" prompt; one `grant` row per active coach.
  | "photo_sharing_prompt"
  // PER-212: the athlete changed what this coach can see from their Coach
  // tab (`PUT /clients/me/relationships/:id/sharing`); a `grant` row with
  // the new `areas`.
  | "sharing_areas_update"
  // PER-239 (DPIA addendum section 7, step 2): the one-time migration that
  // cleared Sleep ticks stored under the v1 copy; a `grant` row with the
  // areas after the change (Sleep off) and `v1-2026-07`. Written only by
  // supabase/migrations/20261208120000_sleep_area_reset.sql.
  | "sleep_area_reset"
  | "leave_coach"
  | "coach_removed";
