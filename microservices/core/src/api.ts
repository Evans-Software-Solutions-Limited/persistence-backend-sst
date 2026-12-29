import { trustedSourceHeaders } from "./shared/trustedSourceHeaders";
import { appPolicyHandler } from "./application/appPolicy/appPolicyHandler";
import Elysia from "elysia";
import { togetherFeatureRoutes } from "./application/together/featureRoutes";
import { Hono } from "hono";
import { handle } from "hono/aws-lambda";
import openapi from "@elysiajs/openapi";

import { captureFatal, initSentry, wrapLambda } from "./shared/sentry";
import { coreErrorHandler } from "./shared/errorHandler";
import { coachWorkspaceGuard } from "./application/entitlement/coachSubscriptionGuard";
import { fatalCorsHeaders } from "./shared/fatalCors";
import { installCorsPreflight } from "./shared/corsPreflight";
import { exercisesListHandler } from "./application/exercises/list/exercisesListHandler";
import { exercisesSearchHandler } from "./application/exercises/search/exercisesSearchHandler";
import { exercisesGetHandler } from "./application/exercises/get/exercisesGetHandler";
// Loadout (spec-21 Phase 1) — the ranked swap-picker feed. Deliberately NOT in
// `loadoutRoutes`: it must be registered before `exercisesGetHandler` (see below),
// and a late-mounting sub-app cannot satisfy that ordering.
import { exercisesSubstitutesHandler } from "./application/exercises/substitutes/exercisesSubstitutesHandler";
import { exercisesCreateHandler } from "./application/exercises/create/exercisesCreateHandler";
import { exercisesUpdateHandler } from "./application/exercises/update/exercisesUpdateHandler";
import { exercisesDeleteHandler } from "./application/exercises/delete/exercisesDeleteHandler";
import { muscleGroupsHandler } from "./application/exercises/muscle-groups/muscleGroupsHandler";
import { equipmentHandler } from "./application/exercises/equipment/equipmentHandler";
import { categoriesHandler } from "./application/exercises/categories/categoriesHandler";
import { workoutsListHandler } from "./application/workouts/list/workoutsListHandler";
import { workoutsGetHandler } from "./application/workouts/get/workoutsGetHandler";
import { workoutsHistoryHandler } from "./application/workouts/history/workoutsHistoryHandler";
import { workoutsCreateHandler } from "./application/workouts/create/workoutsCreateHandler";
import { workoutsUpdateHandler } from "./application/workouts/update/workoutsUpdateHandler";
import { workoutsDeleteHandler } from "./application/workouts/delete/workoutsDeleteHandler";
import { profilesGetHandler } from "./application/profiles/get/profilesGetHandler";
import { profilesPageGetHandler } from "./application/profiles/page/profilesPageGetHandler";
import { profilesUpdateHandler } from "./application/profiles/update/profilesUpdateHandler";
import { profilesAvatarHandler } from "./application/profiles/avatar/profilesAvatarHandler";
import { accountDeleteHandler } from "./application/account/delete/accountDeleteHandler";
import { accountRestoreHandler } from "./application/account/restore/accountRestoreHandler";
import { sessionsCreateHandler } from "./application/sessions/create/sessionsCreateHandler";
import { sessionsListHandler } from "./application/sessions/list/sessionsListHandler";
import { sessionsGetHandler } from "./application/sessions/get/sessionsGetHandler";
import { sessionsUpdateHandler } from "./application/sessions/update/sessionsUpdateHandler";
import { sessionsDeleteHandler } from "./application/sessions/delete/sessionsDeleteHandler";
import { sessionsRecordHandler } from "./application/sessions/record/sessionsRecordHandler";
import { sessionExercisesCreateHandler } from "./application/sessions/exercises/create/sessionExercisesCreateHandler";
import { sessionExercisesGetHandler } from "./application/sessions/exercises/get/sessionExercisesGetHandler";
import { sessionExercisesDeleteHandler } from "./application/sessions/exercises/delete/sessionExercisesDeleteHandler";
import { setsCreateHandler } from "./application/sessions/sets/create/setsCreateHandler";
import { setsGetHandler } from "./application/sessions/sets/get/setsGetHandler";
import { setsUpdateHandler } from "./application/sessions/sets/update/setsUpdateHandler";
import { setsDeleteHandler } from "./application/sessions/sets/delete/setsDeleteHandler";
import { recordsListHandler } from "./application/records/list/recordsListHandler";
import { personalRecordsListHandler } from "./application/personalRecords/list/personalRecordsListHandler";
import { measurementsCreateHandler } from "./application/measurements/create/measurementsCreateHandler";
import { measurementsListHandler } from "./application/measurements/list/measurementsListHandler";
import { createHabitCompletionHandler } from "./application/habits/createHabitCompletionHandler";
import { listHabitCompletionsHandler } from "./application/habits/listHabitCompletionsHandler";
import { deleteHabitCompletionHandler } from "./application/habits/deleteHabitCompletionHandler";
import { habitsSelfRoutes } from "./application/habitsSelfRoutes";
import { goalsRoutes } from "./application/goalsRoutes";
// M9 — nutrition (Fuel) Tier A (grouped sub-app)
import { nutritionRoutes } from "./application/nutritionRoutes";
import { dashboardHandler } from "./application/dashboard/dashboardHandler";
import { progressStatsHandler } from "./application/progress/progressStatsHandler";
import { progressRecordsHandler } from "./application/progress/progressRecordsHandler";
import { progressHistoryHandler } from "./application/progress/progressHistoryHandler";
import { getWeeklyVolumeHandler } from "./application/progress/getWeeklyVolumeHandler";
import { getVolumeStatsHandler } from "./application/progress/getVolumeStatsHandler";
import { getTodayRingsHandler } from "./application/progress/getTodayRingsHandler";
import { getHomeHandler } from "./application/progress/getHomeHandler";
import { getRecentPRsHandler } from "./application/progress/getRecentPRsHandler";
import { getBodyTrendHandler } from "./application/progress/getBodyTrendHandler";
import { getAchievementsHandler } from "./application/progress/getAchievementsHandler";
// Streaks — both `/users/me/streaks` routes grouped into one sub-app. See
// ./application/streaksRoutes for why (TS2589 headroom on the root chain).
import { streaksRoutes } from "./application/streaksRoutes";
import { handleStripeWebhook } from "./application/stripe/stripeWebhookHandler";
import { handleRevenueCatWebhook } from "./application/revenuecat/revenueCatWebhookHandler";
import { handleResendWebhook } from "./application/emailUpdates/resendWebhookHandler";
import {
  emailLinkPreflight,
  handleResubscribeLink,
  handleUnsubscribeLink,
} from "./application/emailUpdates/emailLinks";
import { handleStreamWebhook } from "./application/chat/streamWebhookHandler";
import { subscriptionsRoutes } from "./application/subscriptionsRoutes";
import { notificationsListHandler } from "./application/notifications/list/notificationsListHandler";
import { notificationsUpdateAllHandler } from "./application/notifications/updateAll/notificationsUpdateAllHandler";
import { notificationChangeRoutes } from "./application/notifications/notificationChangeRoutes";
import { preferencesGetHandler } from "./application/notifications/preferences/get/preferencesGetHandler";
import { preferencesSetHandler } from "./application/notifications/preferences/set/preferencesSetHandler";
// Device push-token routes (register + unregister) grouped into one sub-app —
// see ./application/devicesRoutes for why (TS2589 headroom on the root chain).
import { devicesRoutes } from "./application/devicesRoutes";
import { trainersOverviewHandler } from "./application/trainers/overview/trainersOverviewHandler";
import { trainersClientsListHandler } from "./application/trainers/clients/trainersClientsListHandler";
import { trainersInvitationsListHandler } from "./application/trainers/invitations/trainersInvitationsListHandler";
import { trainersInvitationsCreateHandler } from "./application/trainers/invitations/trainersInvitationsCreateHandler";
import { trainersInvitationsDeleteHandler } from "./application/trainers/invitations/trainersInvitationsDeleteHandler";
import { trainersInviteCodeCreateHandler } from "./application/trainers/invite-codes/trainersInviteCodeCreateHandler";
import { trainersAcceptInviteCodeHandler } from "./application/trainers/invite-codes/trainersAcceptInviteCodeHandler";
import { trainersClientRelationshipsListHandler } from "./application/trainers/relationships/trainersClientRelationshipsListHandler";
import { trainersRespondToRequestHandler } from "./application/trainers/relationships/trainersRespondToRequestHandler";
import { trainersRespondToClientRequestHandler } from "./application/trainers/relationships/trainersRespondToClientRequestHandler";
import { trainersLogClientMeasurementHandler } from "./application/trainers/measurements/trainersLogClientMeasurementHandler";
import { trainersMeLogClientMeasurementHandler } from "./application/trainers/measurements/trainersMeLogClientMeasurementHandler";
import { trainersClientBodyTrendHandler } from "./application/trainers/measurements/trainersClientBodyTrendHandler";
import { trainersProgramsListHandler } from "./application/trainers/programs/trainersProgramsListHandler";
import { trainersProgramsCreateHandler } from "./application/trainers/programs/trainersProgramsCreateHandler";
import { trainersProgramsGetHandler } from "./application/trainers/programs/trainersProgramsGetHandler";
// Athlete-facing programme detail (specs/19-programs — athlete view): a client
// reads a programme assigned to them (metadata + workout cycle) to open it and
// start a workout. Distinct from the coach owner-scoped GET above.
// PER-112: grouped with "Me" (`POST /users/me/program-assignments`) in one
// sub-app, for TS2589 headroom on the root chain.
import { programsAthleteRoutes } from "./application/programs/programsAthleteRoutes";
import { trainersProgramsUpdateHandler } from "./application/trainers/programs/trainersProgramsUpdateHandler";
import { trainersProgramsDeleteHandler } from "./application/trainers/programs/trainersProgramsDeleteHandler";
import { trainersProgramsAssignHandler } from "./application/trainers/programs/trainersProgramsAssignHandler";
import { trainersProgramsUnassignHandler } from "./application/trainers/programs/trainersProgramsUnassignHandler";
import { trainersClientActiveProgrammeGetHandler } from "./application/trainers/programs/trainersClientActiveProgrammeGetHandler";
import { trainersClientWorkoutAssignmentsCreateHandler } from "./application/trainers/clients/trainersClientWorkoutAssignmentsCreateHandler";
import { trainersClientWorkoutAssignmentsDeleteHandler } from "./application/trainers/clients/trainersClientWorkoutAssignmentsDeleteHandler";
import { trainersClientWorkoutAssignmentsListHandler } from "./application/trainers/clients/trainersClientWorkoutAssignmentsListHandler";
import { trainersClientWorkoutAssignmentsSwapHandler } from "./application/trainers/clients/trainersClientWorkoutAssignmentsSwapHandler";
// M8 Coach Mode Phase 3 (10.3) + Phase 5 (10.5) — trainer on-behalf endpoints
// AND the Client Detail read aggregate, grouped into one sub-app to keep the
// root `.use()` chain under TS's type-depth ceiling (TS2589).
import { trainersOnBehalfRoutes } from "./application/trainersOnBehalfRoutes";
// Loadout (spec-21 Phase 0) — saved-gym CRUD + workout variations, grouped into
// one sub-app for the same TS2589 reason as the two above.
import { loadoutRoutes } from "./application/loadoutRoutes";
// Shared async-job spine (specs/_shared/async-jobs) — the ONE generic endpoint
// it owns. Enqueue lives on each feature's own route, because entitlement,
// sizing and validation are all kind-specific.
import { jobsRoutes } from "./application/jobsRoutes";

// Initialise Sentry at module load, before any request is handled. No-op when
// `SENTRY_DSN` is unset (fail-safe — DSN-less stages run unchanged). Errors are
// PII-scrubbed by `beforeSend`/`beforeBreadcrumb` (see ./shared/sentry).
initSentry();

const app = new Elysia()
  .use(coreErrorHandler)
  // PER-146: every coach workspace route (/trainers/me/…) needs an active
  // coach subscription (403 coach_subscription_required). Global, so it must
  // stay ahead of every route it guards.
  .use(coachWorkspaceGuard)
  .use(openapi())
  .get("/health", () => ({ status: "ok" }))
  .use(exercisesListHandler)
  // Search MUST be registered before exercisesGetHandler — otherwise the
  // `/exercises/:id` matcher captures "search" as a literal id. The same applies
  // to `/exercises/substitutes` (spec-21 § 6.4). Regression test:
  // application/__tests__/exercisesRouteOrdering.test.ts
  .use(exercisesSearchHandler)
  .use(exercisesSubstitutesHandler)
  .use(exercisesGetHandler)
  .use(exercisesCreateHandler)
  .use(exercisesUpdateHandler)
  .use(exercisesDeleteHandler)
  .use(muscleGroupsHandler)
  .use(equipmentHandler)
  .use(categoriesHandler)
  .use(workoutsListHandler)
  .use(workoutsGetHandler)
  .use(workoutsHistoryHandler)
  .use(workoutsCreateHandler)
  .use(workoutsUpdateHandler)
  .use(workoutsDeleteHandler)
  .use(profilesGetHandler)
  .use(profilesPageGetHandler)
  .use(profilesUpdateHandler)
  .use(profilesAvatarHandler)
  // App Store Guideline 5.1.1(v) — in-app account deletion. Auth-guarded;
  // Cluster 2a: soft-deletes into a 30-day cooling-off window (stamps
  // deleted_at/purge_after) — the nightly accountPurgeCron worker completes
  // the cascade-purge + Supabase auth-user delete once the window elapses.
  .use(accountDeleteHandler)
  // Cluster 2a — cancel a pending soft-delete within the cooling-off window.
  .use(accountRestoreHandler)
  .use(sessionsCreateHandler)
  .use(sessionsListHandler)
  .use(sessionsGetHandler)
  .use(sessionsUpdateHandler)
  .use(sessionsDeleteHandler)
  .use(sessionsRecordHandler)
  .use(sessionExercisesCreateHandler)
  .use(sessionExercisesGetHandler)
  .use(sessionExercisesDeleteHandler)
  .use(setsCreateHandler)
  .use(setsGetHandler)
  .use(setsUpdateHandler)
  .use(setsDeleteHandler)
  .use(recordsListHandler)
  .use(personalRecordsListHandler)
  .use(measurementsCreateHandler)
  .use(measurementsListHandler)
  .use(createHabitCompletionHandler)
  .use(listHabitCompletionsHandler)
  .use(deleteHabitCompletionHandler)
  .use(habitsSelfRoutes)
  .use(goalsRoutes)
  .use(dashboardHandler)
  .use(progressStatsHandler)
  .use(progressRecordsHandler)
  .use(progressHistoryHandler)
  .use(getWeeklyVolumeHandler)
  .use(getVolumeStatsHandler)
  .use(getTodayRingsHandler)
  .use(getHomeHandler)
  .use(getRecentPRsHandler)
  .use(getBodyTrendHandler)
  .use(getAchievementsHandler)
  .use(streaksRoutes)
  .use(subscriptionsRoutes)
  .use(jobsRoutes)
  // M7 — notifications. `notificationsUpdateAllHandler` MUST be
  // registered BEFORE `notificationChangeRoutes` so the literal
  // PATCH /notifications/all isn't captured as `:id = "all"` by the
  // single-row handler. Regression test:
  // application/notifications/updateAll/__tests__/notificationsUpdateAllHandler.test.ts
  .use(notificationsListHandler)
  .use(notificationsUpdateAllHandler)
  .use(notificationChangeRoutes)
  .use(preferencesGetHandler)
  .use(preferencesSetHandler)
  .use(devicesRoutes)
  // M8 — trainer / Coach You.
  .use(trainersOverviewHandler)
  .use(trainersClientsListHandler)
  .use(trainersInvitationsListHandler)
  // Retired legacy invite-by-email: 410 Gone for released 1.2/1.3 builds.
  .use(trainersInvitationsCreateHandler)
  .use(trainersInvitationsDeleteHandler)
  .use(trainersInviteCodeCreateHandler)
  .use(trainersAcceptInviteCodeHandler)
  // M10 — client side of the coach↔client handshake: list the client's
  // trainer relationships + accept/decline a pending request.
  .use(trainersClientRelationshipsListHandler)
  .use(trainersRespondToRequestHandler)
  // Coach Mode Phase 8 — the trainer side of the invite-code handshake: the
  // coach accepts/declines a client-initiated (invite-code) pending request.
  .use(trainersRespondToClientRequestHandler)
  .use(trainersLogClientMeasurementHandler)
  .use(trainersMeLogClientMeasurementHandler)
  .use(trainersClientBodyTrendHandler)
  // M13 — programmes (specs/19-programs): coach CRUD + assign/unassign +
  // ad-hoc single-workout assignment.
  .use(trainersProgramsListHandler)
  .use(trainersProgramsCreateHandler)
  .use(trainersProgramsGetHandler)
  .use(trainersProgramsUpdateHandler)
  .use(trainersProgramsDeleteHandler)
  .use(trainersProgramsAssignHandler)
  .use(trainersProgramsUnassignHandler)
  .use(trainersClientActiveProgrammeGetHandler)
  // Athlete-facing programme read (assignment-scoped) — lets a client open the
  // programme their coach assigned and start its workouts.
  .use(programsAthleteRoutes)
  .use(trainersClientWorkoutAssignmentsCreateHandler)
  .use(trainersClientWorkoutAssignmentsDeleteHandler)
  // M18 (Live-session) — coach-side client-assignments surface: GET the
  // client's open assignments (Swap + Start-live act on this) + PATCH :id to
  // swap an assignment's workout in place (ad-hoc OR programme occurrence).
  .use(trainersClientWorkoutAssignmentsListHandler)
  .use(trainersClientWorkoutAssignmentsSwapHandler)
  // Coach Mode Phase 3 (10.3) — trainer on-behalf writes + parity GETs
  // (sessions, measurements-GET, goals, nutrition target), grouped into one
  // sub-app. Each write: assertTrainerCanActForClient + auditTrainerAction
  // (same tx) + best-effort client notification post-commit (cross-cuts
  // § 1.2/§ 1.4/§ 5).
  .use(trainersOnBehalfRoutes)
  // M9 — nutrition (Fuel) Tier A. Grouped into one sub-app (see
  // ./application/nutritionRoutes) — keeps the Eden Treaty type in
  // packages/web under TS's instantiation-depth ceiling.
  .use(nutritionRoutes)
  // Loadout (spec-21 Phase 0) — saved gyms + workout variations, likewise
  // grouped into ONE sub-app (see ./application/loadoutRoutes for why the root
  // chain can't take six more `.use()` calls).
  .use(loadoutRoutes);

// PER-161: answer every CORS preflight with an empty 204 before routing, so
// authenticated routes stop answering the browser's OPTIONS with 404. Kept
// AFTER the chain (so the admin/voucher preflight hooks run first) and BEFORE
// `honoApp.mount` reads `app.fetch`. See ./shared/corsPreflight.
installCorsPreflight(app);

export type CoreApi = typeof app;

// `/stripe/webhook` lives on the Hono parent rather than inside Elysia
// because Stripe signature verification requires the EXACT raw request
// bytes (an HMAC over the body — even Elysia's JSON re-serialise breaks
// it). Hono's `c.req.raw` exposes the underlying Request unmodified.
// Routes registered on the parent take priority over the mounted Elysia
// sub-app, so this doesn't conflict with anything below.
const honoApp = new Hono();
honoApp.post("/stripe/webhook", (c) => handleStripeWebhook(c.req.raw));
// `/revenuecat/webhook` lives on the Hono parent for the same reason as Stripe:
// webhook auth reads the raw `Authorization` header (a static bearer secret)
// rather than going through Elysia's JWT middleware. RevenueCat is the
// entitlement source of truth across both rails (Apple IAP + Stripe); this
// keeps user_subscriptions in sync (M12).
honoApp.post("/revenuecat/webhook", (c) => handleRevenueCatWebhook(c.req.raw));
// PER-120: `/chat/stream-webhook` — Stream signs the exact body (HMAC-SHA256
// with the API secret), so it needs the raw bytes like Stripe.
honoApp.post("/chat/stream-webhook", (c) => handleStreamWebhook(c.req.raw));
// PER-266: Resend signs the exact body (Svix), so it needs the raw bytes too.
honoApp.post("/resend/webhook", (c) => handleResendWebhook(c.req.raw));
// PER-266: the unsubscribe link in a marketing email, with no sign-in. On the
// parent because a mail app's one-click unsubscribe posts a form body, which
// an Elysia JSON route would refuse, and to keep the Eden route type as it is.
honoApp.post("/email-updates/unsubscribe", (c) =>
  handleUnsubscribeLink(c.req.raw),
);
honoApp.post("/email-updates/resubscribe", (c) =>
  handleResubscribeLink(c.req.raw),
);
honoApp.options("/email-updates/unsubscribe", () => emailLinkPreflight());
honoApp.options("/email-updates/resubscribe", () => emailLinkPreflight());
// Keep Together's separately exported typed contract out of the existing Eden
// API type's instantiation limit. Preserve full paths for its Elysia handlers.
for (const prefix of ["/together/*", "/social/*", "/places/*"]) {
  honoApp.all(prefix, (c) => togetherFeatureRoutes.fetch(c.req.raw));
}
honoApp.all("/app-policy", (c) => appPolicyHandler.fetch(c.req.raw));
honoApp.mount("/", app.fetch);
const honoHandler = handle(honoApp);

/**
 * Lambda entrypoint with a defensive top-level catch.
 *
 * The Elysia `coreErrorHandler` plugin should turn any thrown error
 * into a structured 500 response, but in production we have observed
 * cases where an error escapes Elysia's lifecycle (e.g. JWKS fetch
 * inside `.derive`, postgres.js TLS / connection errors thrown
 * outside the request span, etc.). Hono's AWS Lambda adapter does
 * NOT wrap `app.fetch` in a try/catch — see
 * `node_modules/hono/dist/adapter/aws-lambda/handler.js` lines 62-74
 * — so an escaped error propagates straight to the Lambda runtime,
 * which logs it as bare `ERROR Error: <message>\n<stack>` without
 * the `.cause` chain. CloudWatch then shows the outer Drizzle
 * "Failed query" wrapper but not the postgres-side reason, making
 * triage blind (this is exactly what produced the 2026-05-04 staging
 * dashboard incident).
 *
 * This wrapper guarantees a single structured `[api:lambda-fatal]`
 * log line carrying the full cause chain, plus a generic 500 JSON
 * body for the client. BACKSTOP only — the Elysia plugin remains the
 * primary handler and fires for in-lifecycle errors.
 */
const baseHandler: typeof honoHandler = async (event, context) => {
  try {
    return await honoHandler(trustedSourceHeaders(event), context);
  } catch (err) {
    const requestId =
      typeof context === "object" &&
      context !== null &&
      "awsRequestId" in context
        ? String((context as { awsRequestId?: unknown }).awsRequestId)
        : undefined;

    // Report to Sentry (no-op when disabled). The Elysia error handler catches
    // in-lifecycle errors; this backstop catches errors that escape the
    // lifecycle (JWKS fetch in `.derive`, TLS/connection errors thrown outside
    // the request span). captureFatal is PII-scrubbed by `beforeSend`.
    captureFatal(err, requestId ? { requestId } : undefined);

    const message = err instanceof Error ? err.message : String(err);
    const stack = err instanceof Error ? err.stack : undefined;
    const causes = collectCauseChain(err).map(summarizeCause);

    console.error(
      `[api:lambda-fatal] ${JSON.stringify({
        message,
        requestId,
        causes,
      })}`,
    );
    if (stack) {
      console.error(stack);
    }

    // Cast: Hono's adapter return type is a conditional generic over
    // the LambdaEvent shape (multi-value-headers vs not). The fallback
    // 500 is a fixed shape that's structurally compatible at runtime
    // but doesn't unify with that generic at the type layer. The `as`
    // cast is scoped to this single backstop path.
    // CORS on the backstop too. `adminGuard` calls `getAuthUser` inside
    // `.derive`, and a JWKS fetch failing there is one of the errors known to
    // ESCAPE Elysia's lifecycle and land here — so this is a likely 500 for
    // the admin panel specifically. Without the header the browser reports an
    // opaque CORS failure and `adminFetch` never sees the 500 at all, which
    // turns a readable outage into an unexplainable one.
    const fatalHeaders: Record<string, string> = {
      "content-type": "application/json",
      ...fatalCorsHeaders(event),
    };

    return {
      statusCode: 500,
      headers: fatalHeaders,
      body: JSON.stringify({
        code: "FATAL",
        error: "Internal server error",
        detail: "An internal error occurred. See server logs for details.",
        ...(requestId ? { requestId } : {}),
      }),
      isBase64Encoded: false,
    } as unknown as Awaited<ReturnType<typeof honoHandler>>;
  }
};

/**
 * Lambda entrypoint. When Sentry is enabled we wrap with `Sentry.wrapHandler`,
 * which attaches request context and — critically for Lambda — flushes buffered
 * events before the runtime freezes the container. `baseHandler` never rethrows
 * (it catches everything and returns a 500), so `wrapHandler`'s own capture
 * won't fire; the explicit `captureFatal` above does the reporting and
 * `wrapHandler` guarantees the flush. When disabled we export `baseHandler`
 * directly — zero wrapper overhead, and `captureFatal` is a no-op anyway.
 */
export const handler: typeof honoHandler = wrapLambda(baseHandler);

// Cause-chain helpers, intentionally duplicated from `errorHandler.ts`
// rather than re-exported. The Lambda backstop must have zero coupling
// to the Elysia plugin lifecycle — even if a future change to
// `errorHandler` regresses (or the module fails to load on cold
// start), the wrapper above still produces a useful log line.
function collectCauseChain(error: unknown): unknown[] {
  const chain: unknown[] = [];
  let current: unknown = error instanceof Error ? error.cause : undefined;
  let depth = 0;
  while (current !== undefined && current !== null && depth < 5) {
    chain.push(current);
    current = current instanceof Error ? current.cause : undefined;
    depth += 1;
  }
  return chain;
}

function summarizeCause(link: unknown): Record<string, unknown> | string {
  if (typeof link !== "object" || link === null) {
    return String(link);
  }
  const obj = link as Record<string, unknown>;
  const summary: Record<string, unknown> = {};
  if (link instanceof Error) {
    summary.name = link.name;
    summary.message = link.message;
  }
  // Postgres driver errors tack their useful fields directly on the
  // Error instance; Node net errors carry errno / syscall / address /
  // port (so connection-refused / DNS / timeout fail-modes show up
  // structured, not just as a stringified message).
  for (const key of [
    "code",
    "detail",
    "hint",
    "severity",
    "schema",
    "table",
    "column",
    "constraint",
    "where",
    "position",
    "routine",
    "errno",
    "syscall",
    "address",
    "port",
  ]) {
    if (obj[key] !== undefined) {
      summary[key] = obj[key];
    }
  }
  return summary;
}
