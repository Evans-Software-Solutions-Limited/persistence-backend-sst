export const databaseUrl = new sst.Secret("PersistenceDatabaseUrl");

// Stripe secrets — server-side keys, never exposed to the mobile client.
//
// `StripeSecretKey`     — Stripe API secret key (sk_live_… or sk_test_…). Used
//                          for outbound SDK calls (create subscription, cancel,
//                          retrieve customer, etc.) AND for verifying webhook
//                          signatures via `stripe.webhooks.constructEvent()`.
// `StripeWebhookSecret` — webhook endpoint signing secret (whsec_…). Issued by
//                          Stripe when the webhook endpoint is registered;
//                          rotates independently from the API key. Required
//                          for signature verification on POST /stripe/webhook
//                          — without it, an attacker could forge events that
//                          mutate user_subscriptions.
//
// Set per-stage from CI via `bunx sst secret set <name> "<value>" --stage <stage>`.
// See deploy-staging.yml + production-deploy.yml for the GH-environment wiring.
// Never file-commit values; never paste them into PR descriptions or logs.
export const stripeSecretKey = new sst.Secret("StripeSecretKey");
export const stripeWebhookSecret = new sst.Secret("StripeWebhookSecret");

// RevenueCat secrets (M12 — RevenueCat fronts both Apple IAP + Stripe).
//
// `RevenueCatWebhookSecret` — the static bearer secret RevenueCat sends in the
//                              `Authorization` header on POST /revenuecat/webhook.
//                              RevenueCat uses NO HMAC/payload signature, so this
//                              shared secret is the only thing standing between an
//                              attacker and forged entitlement-grant events.
// `RevenueCatApiKey`         — secret REST API key (`sk_…`), server-side only.
//                              Used to re-fetch a customer's active entitlements
//                              after each webhook (the authoritative read).
// `RevenueCatProjectId`      — the RevenueCat project id for the v2 REST paths.
//
// Set per-stage from CI via `bunx sst secret set <name> "<value>" --stage <stage>`.
// Never file-commit values; never paste them into PR descriptions or logs.
export const revenueCatWebhookSecret = new sst.Secret(
  "RevenueCatWebhookSecret",
);
export const revenueCatApiKey = new sst.Secret("RevenueCatApiKey");
export const revenueCatProjectId = new sst.Secret("RevenueCatProjectId");

// Expo Push access token (09.9 / A3 — push delivery).
//
// `ExpoAccessToken` — OPTIONAL. The Expo Push API (https://exp.host/--/api/v2/push/send)
//                     accepts unauthenticated sends UNLESS "Enhanced Security
//                     for Push" is enabled on the Expo account, in which case
//                     it must be sent as a Bearer. The send client
//                     (`expoPushClient.ts`) omits the Authorization header when
//                     the value is empty/unset, so an empty secret is valid and
//                     deploys must NOT fail-fast on it (unlike the secrets
//                     above). Set per-stage from CI; leave empty unless Brad has
//                     turned Enhanced Security on in the Expo dashboard.
export const expoAccessToken = new sst.Secret("ExpoAccessToken");

// Supabase service-role key — server-side only, NEVER shipped to the client.
//
// `SupabaseServiceRoleKey` — the Supabase project's service-role API key. Used
//                            solely by the `DELETE /account` endpoint to remove
//                            the `auth.users` record via the Admin REST API
//                            (`DELETE /auth/v1/admin/users/{id}`), which the
//                            anon/JWT context cannot do. Required for App Store
//                            Guideline 5.1.1(v) in-app account deletion.
//
// Set per-stage from CI / locally via
//   `bunx sst secret set SupabaseServiceRoleKey "<service_role_key>" --stage <stage>`.
// Never file-commit the value; the repo is public.
export const supabaseServiceRoleKey = new sst.Secret("SupabaseServiceRoleKey");

// Sentry DSN — backend crash/error reporting (@sentry/aws-serverless).
//
// `SentryDsn` — the project's ingest DSN. A DSN is public-safe (like the mobile
//               anon key), but it flows through the SST Secret pattern for
//               per-stage wiring. OPTIONAL + fail-safe: the empty-string default
//               below means a stage without the secret still deploys, and
//               `initSentry()` (microservices/core/src/shared/sentry.ts) no-ops
//               on an empty DSN — reporting is simply off until Brad sets it.
//               Do NOT fail-fast on this in the deploy workflows (mirror the
//               ExpoAccessToken pattern, not the SupabaseServiceRoleKey one).
//
// Set per-stage from CI via `bunx sst secret set SentryDsn "<dsn>" --stage <stage>`.
export const sentryDsn = new sst.Secret("SentryDsn", "");

// Resend — marketing lead capture (website waitlist + coach enquiry forms).
// There is no database for leads; Resend Audiences ARE the store.
//
// `ResendApiKey`               — Resend REST API key (`re_…`), server-side
//                                 only. Used both to add contacts to an
//                                 audience and to send the coach-enquiry
//                                 internal notification email.
// `ResendAthletesAudienceId`   — the Resend Audience id that
//                                 `POST /leads/waitlist` adds contacts to.
// `ResendCoachesAudienceId`    — the Resend Audience id that
//                                 `POST /leads/coach` adds contacts to.
//
// All three are OPTIONAL + fail-safe, mirroring `SentryDsn`/`ExpoAccessToken`
// rather than the fail-fast secrets above: the lead-capture routes treat an
// empty API key or audience id as "not configured" and return 503 rather than
// throwing, so a stage without these secrets still deploys cleanly.
//
// Set per-stage from CI via `bunx sst secret set <name> "<value>" --stage <stage>`.
// Never file-commit values — the repo is public.
export const resendApiKey = new sst.Secret("ResendApiKey", "");
export const resendAthletesAudienceId = new sst.Secret(
  "ResendAthletesAudienceId",
  "",
);
export const resendCoachesAudienceId = new sst.Secret(
  "ResendCoachesAudienceId",
  "",
);
// `ResendWebhookSecret` — the signing secret (`whsec_…`) of the Resend webhook
// that tells us about unsubscribes and spam complaints (PER-266). Create the
// webhook in Resend → Webhooks, pointing at `<core API>/resend/webhook`, with
// the events `contact.updated` and `email.complained`. OPTIONAL + fail-safe:
// empty means the route answers 503 and nothing else changes.
// Set per-stage from CI (RESEND_WEBHOOK_SECRET on the staging and Production
// GitHub environments). Never file-commit values — the repo is public.
export const resendWebhookSecret = new sst.Secret("ResendWebhookSecret", "");

// Meta Conversions API — server-side ad-conversion signals (spec-30 / M20-P1).
// No Meta SDK; a native-fetch client posts hashed conversion events to the
// Graph API. There is no in-app Meta SDK this cycle (binary frozen).
//
// `MetaDatasetId`        — the Meta dataset (pixel) id the CAPI events post to
//                           (`POST /v21.0/{dataset_id}/events`).
// `MetaCapiAccessToken`  — the CAPI access token (server-side only, never
//                           shipped to any client).
// `MetaTestEventCode`    — OPTIONAL. When set, events show up under Events
//                           Manager → Test Events for verification; leave empty
//                           in production so real events are counted.
//
// All three are OPTIONAL + fail-safe, mirroring `SentryDsn`/`ResendApiKey`
// rather than the fail-fast secrets: the CAPI client + drainer treat an empty
// dataset id or token as "not configured" and no-op silently, so a stage
// without these secrets still deploys and the RC webhook / leads paths behave
// identically (spec-30 HC-3).
//
// Set per-stage from CI via `bunx sst secret set <name> "<value>" --stage <stage>`.
// Never file-commit values — the repo is public.
export const metaDatasetId = new sst.Secret("MetaDatasetId", "");
export const metaCapiAccessToken = new sst.Secret("MetaCapiAccessToken", "");
export const metaTestEventCode = new sst.Secret("MetaTestEventCode", "");

// Cloudflare Turnstile — bot challenge for the PUBLIC `/leads/*` forms
// (spec-30 WS3, R3.3). The coach route sends an internal notification email per
// accepted request, so an unthrottled script is an email-amplification vector.
//
// `TurnstileSecret` — the Turnstile secret key, verified server-side against
//                      challenges.cloudflare.com/turnstile/v0/siteverify.
//
// OPTIONAL + fail-safe (empty default): with the secret UNSET the leads routes
// skip verification entirely, so the forms keep working exactly as today. Set it
// (plus add the widget's site key to the web build) BEFORE the forms are
// publicly linked / any ad traffic is driven — from then on a submission without
// a valid token is rejected. Mirrors RESEND_API_KEY, not the fail-fast secrets.
//
// Set per-stage from CI via `bunx sst secret set TurnstileSecret "<value>" --stage <stage>`.
// Never file-commit values — the repo is public.
export const turnstileSecret = new sst.Secret("TurnstileSecret", "");

// Together remains default-off. Configure a stable >=32-character token key before rollout.
export const togetherTokenSecret = new sst.Secret("TogetherTokenSecret", "");
// Optional server-only place provider; missing key returns explicit provider unavailable.
export const geoapifyApiKey = new sst.Secret("GeoapifyApiKey", "");

// JSON Ed25519 key ring; unset keeps offline issuance fail-closed.
export const togetherOfflineAuthority = new sst.Secret(
  "TogetherOfflineAuthority",
  "",
);

// Stream — coach–client chat (PER-92; PER-110 spike, Design E). The backend
// issues Stream user tokens and manages channels with the API secret; the
// API key is public-safe but travels with it for per-stage wiring.
//
// OPTIONAL + fail-safe (empty default), like `ResendApiKey`: a stage without
// them deploys exactly as before. PER-120 passes them to the API route and the
// coach-scheduler cron (infra/api.ts) and treats empty as "chat not
// configured" (`chat/streamClient.ts`). The secret also verifies Stream's
// webhook signature. Server-only; never shipped to any client.
//
// Set per-stage from CI (STREAM_API_KEY / STREAM_API_SECRET on the staging and
// Production GitHub environments). Never file-commit values — the repo is public.
export const streamApiKey = new sst.Secret("StreamApiKey", "");
export const streamApiSecret = new sst.Secret("StreamApiSecret", "");

// Claude API key (PER-104). Used only where `AI_PROVIDER` is `anthropic`
// (staging and production).
//
// OPTIONAL + fail-safe (empty default): with no key, the backend logs an error
// and keeps using Bedrock. Server-only; never shipped to any client.
//
// Set per-stage from CI (ANTHROPIC_API_KEY on the staging and Production GitHub
// environments).
// Never file-commit values — the repo is public.
export const anthropicApiKey = new sst.Secret("AnthropicApiKey", "");
