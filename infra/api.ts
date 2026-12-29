import { appStoreMinimumEnvironment } from "./appStoreMinimumFlag";
import { languageEnvironment } from "./languageFlag";
import { translationEnvironment } from "./translationFlag";
import { getEnvironment } from "../packages/api-utils/src/domains";
import {
  anthropicApiKey,
  databaseUrl,
  expoAccessToken,
  metaCapiAccessToken,
  metaDatasetId,
  metaTestEventCode,
  resendApiKey,
  resendAthletesAudienceId,
  resendCoachesAudienceId,
  resendWebhookSecret,
  revenueCatApiKey,
  revenueCatProjectId,
  revenueCatWebhookSecret,
  sentryDsn,
  streamApiKey,
  streamApiSecret,
  stripeSecretKey,
  stripeWebhookSecret,
  supabaseServiceRoleKey,
  turnstileSecret,
} from "./secrets";
import { coreApiDomain, hostedZoneId, supabaseUrl, webDomain } from "./domains";
import { avatarsBucket, coachPrivateMediaBucket } from "./storage";
import { aiJobQueue } from "./jobs";
import { clientInviteQueue } from "./invites";
import { chatTranslationQueue, contentTranslationQueue } from "./translation";
import { togetherEnvironment, togetherQueue } from "./together";

// PER-104: staging and production run on the Claude API, dev stages on Bedrock.
// To roll a stage back, set its AI_PROVIDER to "bedrock"; that is the only
// change needed, because model ids are mapped per provider
// (`ai/provider/aiProvider.ts`). With no API key a stage stays on Bedrock.
const claudeApiStage = getEnvironment($app.stage) !== "dev";
// Routes with no quality eval gate take Haiku 4.5's successor with the switch.
// The photo, text, recipe and scan routes keep their models until their evals
// have run (`scripts/ai-eval/README.md`).
const haikuModelId = claudeApiStage
  ? "claude-haiku-5-5"
  : "eu.anthropic.claude-haiku-4-5-20251001-v1:0";

// Custom domain only on stable named stages (production / staging). Personal
// dev stages fall back to the auto-generated API Gateway URL — the mobile
// client points at staging via EXPO_PUBLIC_API_URL during local development.
//
// `dns: sst.aws.dns({ zone: hostedZoneId })` is passed explicitly rather than
// relying on SST's auto-walk-up. Two reasons:
//   1. Staging deploys to a different AWS account than the parent zone
//      `evans-software-solutions.com` (which lives in the ESS production
//      account). Auto-detect via `route53:ListHostedZones` can't see across
//      account boundaries; explicit zone ID points SST at the staging
//      account's sub-delegated zone (`staging.persistence.evans-software-
//      solutions.com`) directly.
//   2. Even on production where the zone IS in the deploy account, explicit
//      zone passes through `route53:GetHostedZone(zoneId)` rather than
//      walking the hierarchy — narrower IAM surface, faster deploys.
//
// See docs/mobile-release-pipeline.md and packages/api-utils/src/domains/.
export const coreAPI = new sst.aws.ApiGatewayV2("api-core", {
  // CORS is owned by the GATEWAY. Do not set `cors: false`.
  //
  // Three attempts got this wrong, so the whole reasoning is here:
  //
  //  1. Unset. SST defaults to `{ allowHeaders: ["*"], allowMethods: ["*"],
  //     allowOrigins: ["*"] }`. Per the Fetch spec a `*` in
  //     `Access-Control-Allow-Headers` matches every header name EXCEPT
  //     `Authorization`, which must be named explicitly — so the admin panel
  //     (which sends `Authorization: Bearer …`) failed every preflight while
  //     `/leads` (Content-Type only) worked. That asymmetry was the clue.
  //
  //  2. `cors: false`. This does NOT remove CORS. `normalizeCors()` returns
  //     `{}`, and an empty `corsConfiguration` still counts as "CORS
  //     configured" on an HTTP API — which means the gateway keeps STRIPPING
  //     `access-control-*` headers returned by the integration while adding
  //     none itself. That broke CORS on every route, including the public
  //     `/subscription-tiers` and `/founding/availability` the marketing site
  //     reads. Observable on the wire as `vary` and `cache-control` surviving
  //     while only the `access-control-*` headers disappear.
  //
  //  3. Setting the headers in the Lambda. Cannot work while the gateway has
  //     any CORS configuration, for the same stripping reason. The `withCors`
  //     helpers and `.options()` routes in `leadsRoutes` /
  //     `foundingCheckoutHandler` predate this comment and are inert for the
  //     same reason — they are not load-bearing, whatever they look like.
  //
  // Hence: configure it here, once, and name `authorization` explicitly.
  //
  // `*` rather than one origin because every consumer is either anonymous
  // (`/leads`, `/founding/*`, `/subscription-tiers`) or authenticates with a
  // bearer token in a header. No cookies are used and `allowCredentials` is
  // deliberately NOT set, so a page on another origin can issue a request but
  // cannot attach a victim's credentials to it, and cannot read a token it
  // does not already have. A move to cookie auth would have to revisit this.
  cors: {
    allowOrigins: ["*"],
    allowMethods: ["GET", "HEAD", "OPTIONS", "POST", "PUT", "PATCH", "DELETE"],
    // `authorization` is the whole point — see (1) above.
    allowHeaders: ["authorization", "content-type", "idempotency-key"],
    maxAge: "1 day",
  },
  domain:
    coreApiDomain != null && hostedZoneId
      ? {
          name: coreApiDomain,
          dns: sst.aws.dns({ zone: hostedZoneId }),
        }
      : undefined,
});

export const otherServiceAPI = new sst.aws.ApiGatewayV2("api-other-service");

/**
 * Exported so `infra/monitoring.ts` can dimension the Lambda `Throttles` alarm
 * onto THIS function rather than the account-wide aggregate. The account also
 * hosts `axel-saas` and `evans-software-solutions`, and an undimensioned alarm
 * would page persistence for their throttles: measured 18 Jul - 1 Aug, 5 of
 * the 62 throttled 5-minute buckets in this account belonged to siblings,
 * including all 91 throttles on 2026-08-01 (100% axel-saas, zero persistence).
 *
 * (Nothing actually paged anyone over that window — the account had no alarms
 * at all. The measurement is what an undimensioned alarm WOULD have done.)
 *
 * Knowingly uncovered by the resulting alarm: `otherServiceAPI`'s own
 * `$default` Lambda, the only persistence function that is neither this route
 * nor a cron. It is the SST scaffold stub, nothing routes to it, and any
 * throttling severe enough to reach it would already have tripped the
 * account-wide concurrency alarm.
 */
export const coreRoute = coreAPI.route("$default", {
  handler: "microservices/core/src/api.handler",
  // `aiJobQueue` — the enqueue path publishes to it (specs/_shared/async-jobs).
  // The link grants `sqs:SendMessage` and injects the queue URL as
  // `Resource.AiJobQueue.url`, which `application/jobs/jobQueue.ts` reads. The
  // API route never CONSUMES the queue; that is `aiJobWorker`, wired in
  // `infra/jobs.ts`.
  //
  // `coachPrivateMediaBucket` (PER-121): presigned upload/view URLs, HeadObject
  // on complete, re-tagging and deletes for progress photos and private media.
  // The link grants `s3:*` on that bucket only and injects
  // `Resource.CoachPrivateMedia.name` (`application/media/privateMediaStore.ts`).
  //
  // `clientInviteQueue`: the client-profile invite route publishes one message
  // per invite (`Resource.ClientInviteQueue.url`, read by
  // `application/coaching/clientInviteQueue.ts`); `infra/invites.ts` consumes.
  //
  // `chatTranslationQueue` (PER-246): Stream's webhook publishes the ids of
  // messages to translate; `infra/translation.ts` consumes.
  // `contentTranslationQueue`: the same for coaching text a client has read.
  link: [
    avatarsBucket,
    coachPrivateMediaBucket,
    aiJobQueue,
    clientInviteQueue,
    chatTranslationQueue,
    contentTranslationQueue,
    ...(togetherQueue ? [togetherQueue] : []),
  ],
  // ⚠ EXPLICIT, and load-bearing for every AI endpoint. SST defaults a Lambda to
  // **20 seconds** (`.sst/platform/src/components/aws/function.ts` —
  // `timeout ?? "20 seconds"`), NOT the 30 s API Gateway integration ceiling that
  // the AI adapters' comments were all budgeting against. The Lambda is the
  // binding constraint, and at 20 s it silently truncated two model paths:
  //
  //   - the equipment scan's single ~20 s attempt (spec-21 T-E1.6) could never
  //     reach its own SDK timeout, so `AiUnavailableError` → 503 was unreachable;
  //   - `createWithRetry`'s 2 × 12 s (`aiBedrockClient.ts`) needs 24 s, so on the
  //     Snap AI photo path the RETRY could never finish — a pre-existing latent
  //     bug, not something this change introduced.
  //
  // Worse than the wrong status code: a Lambda hard-kill does not run the
  // handlers' `finally` blocks, so **no `ai_usage_log` row is written for an
  // inference Bedrock already performed and billed** — the request escapes the
  // per-user daily ceiling entirely. At $0.0272 a scan that is the most expensive
  // failure mode in the feature.
  //
  // 29 s keeps us inside API Gateway's 30 s ceiling while leaving the scan's 20 s
  // model budget ~9 s of headroom for auth, the entitlement read, the ceiling
  // count, the catalogue read and the usage-log write.
  timeout: "29 seconds",
  // Bedrock IAM auth for Tier B AI nutrition estimation (M9.5 —
  // specs/13-nutrition-tracking/design.md § Revised 2026-07-03). No
  // API-key secret: SigV4 auth from the Lambda execution role. Kept on every
  // stage: Bedrock is the fallback where the Claude API serves (PER-104). Both
  // resource shapes are required —
  //   - `inference-profile/eu.anthropic.*` authorizes invoking the
  //     cross-region EU inference profile ids used by the adapter
  //     (`AI_PHOTO_MODEL_ID` / `AI_TEXT_MODEL_ID`);
  //   - `foundation-model/anthropic.*` authorizes the underlying
  //     regional foundation model that the inference profile routes to.
  // Bedrock denies the call if only the profile ARN is granted — the
  // profile is a routing indirection, not a standalone invokable unit.
  permissions: [
    {
      actions: ["bedrock:InvokeModel"],
      resources: [
        "arn:aws:bedrock:*::foundation-model/anthropic.*",
        "arn:aws:bedrock:*:*:inference-profile/eu.anthropic.*",
      ],
    },
  ],
  environment: {
    ...togetherEnvironment,
    ...languageEnvironment($app.stage),
    ...appStoreMinimumEnvironment($app.stage),
    // PER-108 (design A D6b): the coach declaration version coaches must accept
    // before the personal-invite route issues a code. Bumping it asks every
    // coach again. Empty = the default in coaching/declaration.ts.
    COACH_DECLARATION_VERSION: process.env.COACH_DECLARATION_VERSION ?? "",
    // PER-239 PR 2 (DPIA addendum section 7, step 7; signed off by Brad,
    // 8 Dec 2026): coaches may read an athlete's Sleep and heart data area
    // when the athlete ticks it under the v2 consent copy. Only the exact
    // value "true" turns it on (`coachSleepSharingEnabled` in core
    // relationships/sharingAreas.ts). Not a secret. Every stage: the deploy
    // applies the PR 1 reset migration (20261208120000_sleep_area_reset) as
    // its first step, before this code runs.
    COACH_SLEEP_SHARING_ENABLED: "true",
    DATABASE_URL: databaseUrl.value,
    SUPABASE_URL: supabaseUrl,
    // Supabase service-role key — server-side only. Used exclusively by
    // `DELETE /account` to remove the `auth.users` record via the Admin REST
    // API (App Store Guideline 5.1.1(v) in-app account deletion). The endpoint
    // fails fast before purging any data when this is unset, so a stage
    // without the secret never half-deletes an account.
    SUPABASE_SERVICE_ROLE_KEY: supabaseServiceRoleKey.value,
    // Stripe — server-side only. The webhook handler uses
    // `STRIPE_WEBHOOK_SECRET` for signature verification, and outbound
    // subscription operations use `STRIPE_SECRET_KEY` against the Stripe
    // SDK. Both are set per-stage by deploy-staging.yml / production-
    // deploy.yml; missing values fail fast at handler init rather than
    // silently degrading to "no Stripe access".
    STRIPE_SECRET_KEY: stripeSecretKey.value,
    STRIPE_WEBHOOK_SECRET: stripeWebhookSecret.value,
    // RevenueCat (M12). `REVENUECAT_WEBHOOK_SECRET` authenticates inbound
    // POST /revenuecat/webhook; `REVENUECAT_API_KEY` + `REVENUECAT_PROJECT_ID`
    // are used to re-fetch the customer's active entitlements (the
    // authoritative read) after each webhook. Set per-stage by the deploy
    // workflows; missing values fail fast at handler use.
    REVENUECAT_WEBHOOK_SECRET: revenueCatWebhookSecret.value,
    REVENUECAT_API_KEY: revenueCatApiKey.value,
    REVENUECAT_PROJECT_ID: revenueCatProjectId.value,
    // Expo Push (09.9 / A3). OPTIONAL bearer for the Expo Push API — the send
    // client omits the Authorization header when this is empty, so an unset /
    // empty value still deploys and sends (unauthenticated send works unless
    // "Enhanced Security for Push" is enabled on the Expo account). Set
    // per-stage by the deploy workflows; not fail-fast.
    EXPO_ACCESS_TOKEN: expoAccessToken.value,
    // Sentry DSN — backend crash/error reporting. OPTIONAL + fail-safe: empty
    // string is valid (`initSentry()` no-ops), so an unset value still deploys
    // and runs (mirrors EXPO_ACCESS_TOKEN, not the fail-fast secrets).
    SENTRY_DSN: sentryDsn.value,
    // Resend — marketing lead capture (website waitlist + coach enquiry
    // forms). OPTIONAL + fail-safe: the leads routes treat an empty API key
    // or audience id as "not configured" and return 503 (mirrors
    // EXPO_ACCESS_TOKEN/SENTRY_DSN, not the fail-fast secrets).
    RESEND_API_KEY: resendApiKey.value,
    RESEND_ATHLETES_AUDIENCE_ID: resendAthletesAudienceId.value,
    RESEND_COACHES_AUDIENCE_ID: resendCoachesAudienceId.value,
    // PER-266: verifies Resend's unsubscribe and complaint webhook. Empty =
    // the webhook route answers 503.
    RESEND_WEBHOOK_SECRET: resendWebhookSecret.value,
    // PER-266: this API's own public address, for the one-click unsubscribe
    // link in a marketing email's headers. Empty on stages with no domain,
    // where `sendMarketingEmail` then refuses to send.
    CORE_API_ORIGIN: coreApiDomain ? `https://${coreApiDomain}` : "",
    // Public website origin — used to build the store/download link inside the
    // founding-member invite email (FOUNDING-OFFER). Named stages get their
    // real host; dev/personal stages fall back to the production site so a
    // test invite still links somewhere that exists.
    WEB_ORIGIN: webDomain
      ? `https://${webDomain}`
      : "https://persistence.evans-software-solutions.com",
    // Cloudflare Turnstile — bot challenge for the public /leads/* forms
    // (spec-30 WS3). OPTIONAL + fail-safe: empty = verification skipped (forms
    // behave as before). Set before the forms are publicly linked.
    TURNSTILE_SECRET: turnstileSecret.value,
    // Stream chat (PER-120, design E). OPTIONAL + fail-safe: empty = "chat not
    // configured" — `/chat/*` answers 503 `chat_not_configured` and the
    // provisioning/freeze hooks no-op. The secret signs Stream user and
    // server tokens and verifies Stream's webhook signature (Stream signs
    // webhooks with the API secret, so there is no separate webhook secret).
    STREAM_API_KEY: streamApiKey.value,
    STREAM_API_SECRET: streamApiSecret.value,
    // Blue Light Card web subscription rail (PER-3). Plain stage config, not
    // secrets: a Stripe Coupon id and Tradedoubler's organisation / event ids
    // are identifiers, not credentials. All OPTIONAL + fail-safe — an empty
    // coupon id makes `/blc/checkout` refuse every code (`invalid_code`), and
    // empty Tradedoubler ids make the conversion report a logged no-op, so a
    // stage without them still deploys and runs. Set per-stage in the deploy
    // workflows' environment; the Stripe Prices themselves are found by
    // lookup key (`web_premium_*`) against `STRIPE_SECRET_KEY`.
    BLC_STRIPE_COUPON_ID: process.env.BLC_STRIPE_COUPON_ID ?? "",
    TRADEDOUBLER_ORGANIZATION_ID:
      process.env.TRADEDOUBLER_ORGANIZATION_ID ?? "",
    TRADEDOUBLER_SALE_EVENT_ID: process.env.TRADEDOUBLER_SALE_EVENT_ID ?? "",
    // Days after the sale on which Tradedoubler may approve it (`validOn`) —
    // the 14-day refund window. Defaults to 14 in `tradedoubler/reportSale.ts`.
    TRADEDOUBLER_VALID_ON_DAYS: process.env.TRADEDOUBLER_VALID_ON_DAYS ?? "",
    // Translating people's messages (PER-246): its own switch.
    ...translationEnvironment(process.env.TRANSLATION_ENABLED),
    // Which provider serves every Claude call, and its key (PER-104).
    AI_PROVIDER: claudeApiStage ? "anthropic" : "bedrock",
    ANTHROPIC_API_KEY: anthropicApiKey.value,
    // AI Tier B model ids (M9.5). Plain deploy-time config, not secrets —
    // Bedrock auth is IAM (see `permissions` above), so there's nothing
    // sensitive here. Defaults match `nutrition/services/aiEstimation.ts`;
    // override per-stage if AWS ever grants direct (non-cross-region)
    // Opus 4.8 access and a cheaper/faster model id becomes preferable.
    AI_PHOTO_MODEL_ID: "eu.anthropic.claude-opus-4-6-v1",
    AI_TEXT_MODEL_ID: "eu.anthropic.claude-haiku-4-5-20251001-v1:0",
    // Recipes AI (recipe-photo extraction). Same IAM permissions cover it —
    // the `inference-profile/eu.anthropic.*` + `foundation-model/anthropic.*`
    // wildcards above already authorize this model id, no IAM change needed.
    AI_RECIPE_MODEL_ID: "eu.anthropic.claude-opus-4-6-v1",
    // Coach AI Client Summary (Coach Mode Phase 6 — specs/10-trainer-features
    // design.md § Module g). Same Bedrock IAM auth as above; the summary is a
    // short synthesis over Client Detail modules a–f, so it defaults to the
    // cheap/fast EU Haiku id (override per-stage to a stronger model if the
    // coach summaries want more depth).
    AI_COACH_SUMMARY_MODEL_ID: haikuModelId,
    // Loadout re-map (spec-21 Phase 1 — the model-selection stage of the hybrid
    // engine D7 settled by the Phase E2 bake-off). Haiku-class BY EVIDENCE, not
    // to save money: arms B and C both ran on Haiku 4.5 and it won every judged
    // axis against the deterministic ranker. design § 1b records the opposite
    // finding for the equipment scan, which needs an Opus-class id — hence two
    // separate variables rather than one shared "Loadout AI" id.
    // Same Bedrock IAM wildcards as above cover it; no IAM change needed.
    AI_LOADOUT_REMAP_MODEL_ID: haikuModelId,
    // Loadout equipment scan (spec-21 Phase 3 — the PERCEPTION surface, § 1b).
    // Opus-class BY EVIDENCE and this is the reverse of the food split: design
    // § 8.1 originally said "Haiku-class first (the task is far simpler than food
    // estimation)" and the Phase E1 eval proved that BACKWARDS. Haiku 4.5 scored
    // 0.759 recall against Opus 4.6's 0.966 (0.500 vs 1.000 on the one real phone
    // photo), returned 2 hallucinated ids to Opus's 0, and missed `Squat Rack` in
    // 3 of 7 photos — miss the rack and every barbell lift gets needlessly
    // swapped. Same Bedrock IAM wildcards cover it; no IAM change needed.
    //
    // ⚠ This id is ALREADY the production Snap AI photo model
    // (`AI_PHOTO_MODEL_ID`), so it is known-granted in both accounts. Do NOT move
    // it to an Opus-5 id without checking: `eu.anthropic.claude-opus-5` is
    // UNGRANTED in production, and assuming otherwise caused a 30-day silent
    // production outage (STATE.md 2026-07-26).
    AI_EQUIPMENT_SCAN_MODEL_ID: "eu.anthropic.claude-opus-4-6-v1",
    // 6/day — recommended by Claude, accepted by Brad 2026-07-27 (design § 8.1
    // had proposed 10). At the measured $0.0272/scan that is ~$4.90/user/month
    // worst case, i.e. cost PARITY with the re-map's $5.13, putting both Premium+
    // AI surfaces together at ~$10/mo against £29.99 gross (~£25.49 net of
    // Apple's 15 %). 10/day would have been $8.16 for this endpoint alone.
    // A scan is a once-per-GYM action — `saved_gyms` persists it — so 6 covers
    // setting up two or three gyms with retries, and unlike the re-map, hitting
    // this cap blocks no workout: the saved-gym and manual-picklist collect paths
    // are "the floor, not fallbacks" (§ 1b). Revisit if § 8.1's 640 px downscale
    // is ever measured — a cheaper scan buys a higher ceiling.
    AI_EQUIPMENT_SCAN_DAILY_LIMIT: "6",
    // Daily per-user inference ceilings (cross-cuts § 4.3 Revised
    // 2026-07-05) — a cost backstop with a profit buffer, not a product
    // quota. Worst-case abuser ≈ £7.30/mo vs the £12.99 premium sub.
    AI_PHOTO_DAILY_LIMIT: "12",
    AI_TEXT_DAILY_LIMIT: "30",
    // Recipes AI daily ceilings (same cost-backstop rationale as above).
    AI_RECIPE_DAILY_LIMIT: "12",
    AI_RESOLVE_DAILY_LIMIT: "60",
    // Per-COACH daily ceiling for AI Client Summaries (design.md § Module g
    // "Per-coach daily backstop"). Net worst case min(2 × opened-clients,
    // this). Sized for a full coaching roster; a cost backstop, not a quota.
    AI_COACH_SUMMARY_DAILY_LIMIT: "40",
    // 30/day — DECIDED by Brad 2026-07-27 (spec-21 AC-10.2, previously open).
    // Measured cost is $0.0057 per adaptation: ~$0.51/user/month at three a day
    // and ~$5.13 if an abuser consumes all 30, against £29.99. So the cap is abuse
    // control rather than unit economics, which is why it is generous — the bad
    // failure mode is a real athlete hitting it mid-session. Mirrors
    // AI_TEXT_DAILY_LIMIT, the other Haiku-class endpoint.
    AI_LOADOUT_REMAP_DAILY_LIMIT: "30",
    // Mealprint (spec-26 design § Model + sizing). Text-only composition over a
    // ~200-candidate list — the same shape as the Loadout re-map, so Haiku-class,
    // and the SAME id, which means it is known-granted in both accounts and needs
    // no IAM change. Do NOT move it to an Opus-5 id without checking grants:
    // `eu.anthropic.claude-opus-5` is UNGRANTED in production.
    AI_MEAL_MODEL_ID: haikuModelId,
    // 20/day — LOCKED by Brad 2026-07-24 (spec-26 requirements checkpoint 3), not
    // provisional. At design § Cost's ~£0.006/suggest that is ~£3.60/month if an
    // abuser consumes every one, against £29.99 gross (~£25.49 net of Apple's
    // 15 %). Deliberately generous for the same reason as the re-map's 30: the bad
    // failure is a real athlete hitting the cap while deciding what to eat, and a
    // suggestion has no alternative path.
    //
    // ⚠ Registered HERE rather than left to the handler's code default, so the
    // ceiling is visible to a cost audit of this block. `AI_RECIPE_ESTIMATE_DAILY_LIMIT`
    // is the counter-example: it is unset, silently uses its code default of 30,
    // and is therefore invisible exactly where someone would look (STATE.md
    // § Pricing vs AI cost, action 4).
    AI_MEAL_SUGGEST_DAILY_LIMIT: "20",
    // Day-plan generation (spec-26 Phase 2). 5/day, design § Cost. Same
    // fail-safe parse as suggest: a non-finite/non-positive value falls back to
    // the code default rather than silently disabling the ceiling.
    AI_MEAL_PLAN_DAILY_LIMIT: "5",
    // Single-meal swap inside an accepted plan (spec-26 Phase 2). 10/day.
    AI_MEAL_SWAP_DAILY_LIMIT: "10",
  },
});

otherServiceAPI.route("$default", {
  handler: "microservices/other-service/src/api.handler",
  environment: {
    DATABASE_URL: databaseUrl.value,
    SUPABASE_URL: supabaseUrl,
  },
});

// ─── Scheduled Stripe⇄DB drift detection (spec 17 / Phase B, audit HIGH-3) ──
//
// Hourly read-only reconciliation. The handler logs `[reconcile:summary]`
// every run and `[reconcile:drift]` (ERROR) only when Stripe and the local
// mirror disagree. Wire a CloudWatch Logs metric filter on `[reconcile:drift]`
// + an alarm to page ops (see specs/17-payments-reliability/design.md runbook).
//
// Read-only: it never writes. Healing remains the manual, reviewed
// `scripts/reconcile-stripe.ts --write` op. Reuses the same DB + Stripe-key
// bindings as the API route; no webhook secret needed (outbound reads only).
export const reconcileCron = new sst.aws.Cron("reconcile-stripe-drift", {
  schedule: "rate(1 hour)",
  job: {
    handler: "microservices/core/src/reconcileCron.handler",
    timeout: "120 seconds",
    environment: {
      DATABASE_URL: databaseUrl.value,
      STRIPE_SECRET_KEY: stripeSecretKey.value,
      // Sentry crash reporting (optional; empty DSN = disabled).
      SENTRY_DSN: sentryDsn.value,
    },
  },
});

// ─── Nightly streak sweep (06-progress-goals / M4, Phase 06.2) ──────────────
//
// 02:00 UTC daily. Detects active streaks whose last_period_end fell behind
// the most-recently-completed user-local period (the on-write engine advances
// it whenever a period is satisfied, so "behind" == "missed"). Spends a freeze
// token (quiet recovery) or breaks the streak. Logs `[streak-cron:summary]`
// each run. Reuses the same DATABASE_URL binding as the API route. See
// specs/06-progress-goals/design.md § Streak engine + cross-cuts § 3.4/§ 3.5.
export const streakCron = new sst.aws.Cron("streak-sweep", {
  schedule: "cron(0 2 * * ? *)",
  job: {
    handler: "microservices/core/src/streakCron.handler",
    timeout: "120 seconds",
    environment: {
      ...languageEnvironment($app.stage),
      DATABASE_URL: databaseUrl.value,
      // Streak notifier emits push via the dispatcher; mirror the API route's
      // binding so Enhanced-Security-on sends don't silently 4xx in this Lambda.
      EXPO_ACCESS_TOKEN: expoAccessToken.value,
      // Sentry crash reporting (optional; empty DSN = disabled).
      SENTRY_DSN: sentryDsn.value,
    },
  },
});

// ─── Nightly volume aggregation sweep (06-progress-goals / M4, Phase 06.4) ──
//
// 03:00 UTC daily — one hour after the streak sweep. Re-materialises every
// active user's current-week total + current-month by-muscle volume into
// weekly_volume_per_user / volume_by_muscle_per_user so Home + You reads stay
// warm. On-session-complete recompute is the backup path (two-write
// redundancy). Logs `[volume-cron:summary]`. See design.md § Backend audit.
export const volumeCron = new sst.aws.Cron("volume-aggregation", {
  schedule: "cron(0 3 * * ? *)",
  job: {
    handler: "microservices/core/src/volumeCron.handler",
    timeout: "300 seconds",
    environment: {
      DATABASE_URL: databaseUrl.value,
      // Sentry crash reporting (optional; empty DSN = disabled).
      SENTRY_DSN: sentryDsn.value,
    },
  },
});

// ─── Daily Open Food Facts delta refresh (M9 / 13-nutrition-tracking) ───────
//
// 04:00 UTC daily. Applies OFF's most-recent published daily delta (gzipped
// NDJSON) to the curated `foods` slice the one-shot seed loads, so cached
// barcode macros stay fresh without hitting the rate-limited live product API.
// Static published data (not the rate-limited API) but still sends the required
// custom User-Agent. Logs `[off-delta-cron:summary]`. See
// specs/13-nutrition-tracking/design.md § Data sources + DATA_SOURCING.md § 5.
export const offDeltaCron = new sst.aws.Cron("off-delta-refresh", {
  schedule: "cron(0 4 * * ? *)",
  job: {
    handler: "microservices/core/src/offDeltaCron.handler",
    timeout: "120 seconds",
    environment: {
      DATABASE_URL: databaseUrl.value,
      OFF_CONTACT_EMAIL: "apps@persistence.app",
      // Sentry crash reporting (optional; empty DSN = disabled).
      SENTRY_DSN: sentryDsn.value,
    },
  },
});

// ─── Nightly account-purge sweep (Cluster 2a — 30-day soft-delete) ─────────
//
// 05:00 UTC daily — after the other nightly sweeps. Completes every account
// whose cooling-off window (`profiles.deleted_at`/`purge_after`, stamped by
// `DELETE /account`) has elapsed: safety-net Stripe cancel → the corrected
// `ACCOUNT_DELETION_STEPS` SQL purge (Part A) → Supabase auth-user delete →
// best-effort avatar S3 cleanup (Part B). Logs `[account-purge-cron:summary]`
// each run; per-user failures are isolated (see accountPurgeCron.ts) so one
// bad user never blocks the rest of the batch. `link: [avatarsBucket]` grants
// the same `s3:*Object` access `profilesAvatarHandler` gets on the API route,
// for the DeleteObjectCommand in `deleteUserAvatar.ts`. `coachPrivateMediaBucket`
// (PER-121): the purge deletes every object under the user's prefixes
// (progress photos, form photo answers, coach resource files), and the nightly
// clean-up removes uploads that were never completed.
export const accountPurgeCron = new sst.aws.Cron("account-purge-sweep", {
  schedule: "cron(0 5 * * ? *)",
  job: {
    handler: "microservices/core/src/accountPurgeCron.handler",
    timeout: "300 seconds",
    link: [avatarsBucket, coachPrivateMediaBucket],
    environment: {
      DATABASE_URL: databaseUrl.value,
      SUPABASE_URL: supabaseUrl,
      SUPABASE_SERVICE_ROLE_KEY: supabaseServiceRoleKey.value,
      STRIPE_SECRET_KEY: stripeSecretKey.value,
      // Sentry crash reporting (optional; empty DSN = disabled).
      SENTRY_DSN: sentryDsn.value,
      // PER-120: the purge erases the user from Stream chat (their channels
      // frozen, the Stream user and messages hard-deleted). Optional; empty =
      // chat not configured and the step no-ops.
      STREAM_API_KEY: streamApiKey.value,
      STREAM_API_SECRET: streamApiSecret.value,
    },
  },
});

// ─── Meta Conversions API forward drain (spec-30 / M20-P1, WS2 Option B) ────
//
// Every 5 minutes. Drains the `analytics_events` outbox (rows with
// `meta_forwarded_at IS NULL`) to the Meta Conversions API. Server-side
// ad-conversion signals with no in-app SDK (binary frozen). Decoupled from the
// RevenueCat webhook / leads paths on purpose: those write one local row and
// return fast, and this cron owns the outbound Graph latency + retries.
//
// OPTIONAL + fail-safe: with `META_DATASET_ID`/`META_CAPI_ACCESS_TOKEN` unset the
// handler makes ONE config check and returns — no DB read, effectively free — so
// a stage without Meta secrets is a clean no-op. Logs `[meta-capi-forward:
// summary]` each run. Reuses the API route's DATABASE_URL + SENTRY_DSN bindings.
export const metaCapiForwardCron = new sst.aws.Cron("meta-capi-forward", {
  schedule: "rate(5 minutes)",
  job: {
    handler: "microservices/core/src/metaCapiForwardCron.handler",
    timeout: "120 seconds",
    environment: {
      DATABASE_URL: databaseUrl.value,
      // Meta matches `event_source_url` against the verified domain, so the
      // drainer needs the SAME origin the API route uses (identical expression
      // deliberately). Without this binding it fell back to the production URL
      // on every stage, so a staging event would have claimed a prod page.
      WEB_ORIGIN: webDomain
        ? `https://${webDomain}`
        : "https://persistence.evans-software-solutions.com",
      // Meta CAPI — OPTIONAL + fail-safe (empty = drainer no-ops, mirrors
      // RESEND_API_KEY/SENTRY_DSN, not the fail-fast secrets).
      META_DATASET_ID: metaDatasetId.value,
      META_CAPI_ACCESS_TOKEN: metaCapiAccessToken.value,
      META_TEST_EVENT_CODE: metaTestEventCode.value,
      // Sentry crash reporting (optional; empty DSN = disabled).
      SENTRY_DSN: sentryDsn.value,
    },
  },
});

// ─── Coach scheduler (PER-117, design C D2) ─────────────────────────────────
//
// Every 15 minutes. Bounded, idempotent jobs (each claims its slot in
// `coach_scheduler_runs`, so a retried or doubled tick does nothing twice):
// weekly/daily forms in each athlete's time zone, missed forms, the athlete's
// form pushes and reminders, invite expiry, programmes ending (daily),
// training behind (daily), and coach pushes — including releasing pushes held
// for quiet hours. BE-E1b (chat retries) and BE-I2 (session reminders) add
// their jobs to `coaching/scheduler/jobs/index.ts`; no infra change.
//
// ⚠ The timeout stays well under the 15-minute rate, so two ticks never
// overlap. Logs `[coach-scheduler:summary]`. Reuses the API route's DB, Expo
// and Sentry bindings (it pushes through the same dispatcher).
export const coachSchedulerCron = new sst.aws.Cron("coach-scheduler", {
  schedule: "rate(15 minutes)",
  job: {
    handler: "microservices/core/src/coachSchedulerCron.handler",
    timeout: "300 seconds",
    environment: {
      ...languageEnvironment($app.stage),
      DATABASE_URL: databaseUrl.value,
      // Same binding as the API route and the streak cron, so pushes work with
      // Expo Enhanced Security on.
      EXPO_ACCESS_TOKEN: expoAccessToken.value,
      // Sentry crash reporting (optional; empty DSN = disabled).
      SENTRY_DSN: sentryDsn.value,
      // PER-120: the chat_channels job provisions and freezes Stream channels.
      // Optional; empty = chat not configured and the job no-ops.
      STREAM_API_KEY: streamApiKey.value,
      STREAM_API_SECRET: streamApiSecret.value,
      // PER-201: coach notification emails for the events this job writes,
      // and the sweep for emails a writer never sent. Optional; empty = email
      // unavailable and nothing is emailed (same secret as the API route).
      RESEND_API_KEY: resendApiKey.value,
      // PER-266: the email_list_sync job copies marketing-email changes to
      // this Resend list. Optional; empty = the job does nothing.
      RESEND_ATHLETES_AUDIENCE_ID: resendAthletesAudienceId.value,
    },
  },
});

// api.addAuthorizer
