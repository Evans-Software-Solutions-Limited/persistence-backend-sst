import Elysia from "elysia";
// Coach Mode Phase 3 (10.3) — trainer on-behalf endpoints, grouped into a
// single sub-app so api.ts adds ONE `.use()` to the root chain rather than
// seven. Beyond tidiness this keeps the Eden Treaty / root type instantiation
// under TS's depth ceiling — a long flat `.use()` chain trips TS2589 (Type
// instantiation is excessively deep) once the app gets large, which is exactly
// what these additions did before the grouping (mirrors `nutritionRoutes`).
//
// All routes live under /trainers/me/clients/:clientId/... Each write goes
// through assertTrainerCanActForClient + auditTrainerAction (same tx) and emits
// a best-effort client notification post-commit (cross-cuts § 1.2/§ 1.4/§ 5).
import { trainersMeLogClientSessionHandler } from "./trainers/sessions/trainersMeLogClientSessionHandler";
import { trainersMeRecordClientSessionHandler } from "./trainers/sessions/trainersMeRecordClientSessionHandler";
import { trainersMeListClientSessionsHandler } from "./trainers/sessions/trainersMeListClientSessionsHandler";
import { trainersMeListClientMeasurementsHandler } from "./trainers/measurements/trainersMeListClientMeasurementsHandler";
import { trainersMeAssignClientGoalHandler } from "./trainers/goals/trainersMeAssignClientGoalHandler";
import { trainersMeListClientGoalsHandler } from "./trainers/goals/trainersMeListClientGoalsHandler";
import { trainersMeUpdateClientGoalHandler } from "./trainers/goals/trainersMeUpdateClientGoalHandler";
import { trainersMeSetClientNutritionTargetHandler } from "./trainers/nutrition/trainersMeSetClientNutritionTargetHandler";
import { trainersMeGetClientHabitConfigHandler } from "./trainers/habits/trainersMeGetClientHabitConfigHandler";
import { trainersMeSetClientHabitConfigHandler } from "./trainers/habits/trainersMeSetClientHabitConfigHandler";
import { trainersMeDeleteClientHabitHandler } from "./trainers/habits/trainersMeDeleteClientHabitHandler";
import { trainersMeListClientHabitCompletionsHandler } from "./trainers/habits/trainersMeListClientHabitCompletionsHandler";
import { trainersClientDetailGetHandler } from "./trainers/clients/trainersClientDetailGetHandler";
import { trainersClientAdherenceHandler } from "./trainers/clients/trainersClientAdherenceHandler";
import { trainersClientNotesRoutes } from "./trainersClientNotesRoutes";
import { trainersMeGenerateClientAiSummaryHandler } from "./trainers/clients/trainersMeGenerateClientAiSummaryHandler";
import { trainersMeSendClientBriefHandler } from "./trainers/briefs/trainersMeSendClientBriefHandler";
// 25-coach-client-offboarding — bidirectional relationship end (coach removes
// client / client leaves coach). Nested here (rather than at the api.ts root)
// as a single `.use()` so the root chain stays under TS's depth ceiling
// (TS2589) — the root chain was already at the limit. Both handlers declare
// absolute paths, so nesting adds no prefix.
import { coachClientOffboardingRoutes } from "./coachClientOffboardingRoutes";
// PER-108 (BE-A1) — client profiles, personal invites, per-client settings,
// the coach declaration, invite preview and /users/me/coaching. Nested for the
// same TS2589 reason; absolute paths, no prefix.
import { coachingRoutes } from "./coachingRoutes";
// PER-113 (BE-H1) — You page reads and the coach training review. Nested for
// the same TS2589 reason; absolute paths, no prefix.
import { trainingRoutes } from "./trainingRoutes";
// PER-262 — a coach changes one client's workout, and reads a finished one.
import { clientWorkoutsRoutes } from "./clientWorkouts/clientWorkoutsRoutes";

export const trainersOnBehalfRoutes = new Elysia()
  // sessions — POST create (header-only), POST .../sessions/record (full
  // bulk-record, M18 Start-live), GET list. The static `sessions/record`
  // segment never collides with the bare `POST .../sessions` or the terminal
  // `:clientId`. Different methods/paths throughout — no collision.
  .use(trainersMeLogClientSessionHandler)
  .use(trainersMeRecordClientSessionHandler)
  .use(trainersMeListClientSessionsHandler)
  // measurements — POST shipped in Phase 2; this is the parity GET only.
  .use(trainersMeListClientMeasurementsHandler)
  // goals — POST assign, GET list, PUT edit-own (:id). Distinct methods/paths.
  .use(trainersMeAssignClientGoalHandler)
  .use(trainersMeListClientGoalsHandler)
  .use(trainersMeUpdateClientGoalHandler)
  // nutrition target — the ONE nutrition write in the coach surface's scope.
  .use(trainersMeSetClientNutritionTargetHandler)
  // habits (18-habit-setup Phase 18.3) — GET config, PUT config, DELETE, GET
  // completions. Every route asserts trainer + active relationship; writes
  // stamp assigned_by_user_id + a goal_assigned audit row in one transaction.
  .use(trainersMeGetClientHabitConfigHandler)
  .use(trainersMeSetClientHabitConfigHandler)
  .use(trainersMeDeleteClientHabitHandler)
  .use(trainersMeListClientHabitCompletionsHandler)
  // AI Client Summary (Phase 6, 10.g) — POST .../ai-summary generate/refresh.
  // Static `ai-summary` segment, so it never collides with the bare
  // `:clientId` GET; mounted before it for good measure.
  .use(trainersMeGenerateClientAiSummaryHandler)
  // Send brief (M17) — POST .../brief. Static `brief` segment, so it never
  // collides with the bare `:clientId` GET.
  .use(trainersMeSendClientBriefHandler)
  // notes CRUD (Phase 12) — POST/PUT/DELETE .../notes[/:noteId], grouped into a
  // nested sub-app (one `.use()`) to stay under the Eden Treaty depth ceiling.
  // Static `notes` segment, so no collision with the bare `:clientId` GET.
  .use(trainersClientNotesRoutes)
  // PER-114 (design B D3) — GET .../:clientId/adherence. Static `adherence`
  // segment, so no collision with the bare `:clientId` GET below.
  .use(trainersClientAdherenceHandler)
  // Client Detail read aggregate (Phase 5, 10.5). The bare
  // GET /trainers/me/clients/:clientId. Mounted LAST so the more-specific
  // sibling `…/:clientId/...` routes (habits/config, habits/completions, and —
  // outside this sub-app — active-programme, body-trend, workout-assignments)
  // are registered first; Elysia's radix router matches static segments before
  // the terminal `:clientId` regardless of order, guarded by a route-ordering
  // test.
  .use(trainersClientDetailGetHandler)
  // 25-coach-client-offboarding — DELETE /trainers/me/clients/:clientId (coach
  // removes client) + DELETE /clients/me/relationships/:relationshipId (client
  // leaves coach). DELETE method, so no collision with the bare `:clientId` GET
  // above.
  .use(coachClientOffboardingRoutes)
  // `…/:clientId/settings` is a static segment after `:clientId`, so it never
  // collides with the bare `:clientId` GET above.
  .use(coachingRoutes)
  // `…/:clientId/training-review` is a static segment after `:clientId`.
  .use(trainingRoutes)
  // `…/:clientId/workouts[/:workoutId]` and `…/sessions/:sessionId`: the static
  // `sessions/record` above is a POST, this one a GET.
  .use(clientWorkoutsRoutes);
