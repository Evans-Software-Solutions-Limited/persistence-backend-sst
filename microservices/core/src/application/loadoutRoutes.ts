import Elysia from "elysia";
// Loadout (spec-21 § 3) — saved gyms + workout variations, grouped into ONE
// sub-app so api.ts adds a single `.use()` rather than six.
//
// This is not tidiness. The root `.use()` chain in api.ts is at TS's
// instantiation-depth ceiling: spec-25 tripped TS2589 there and had to nest
// inside `trainersOnBehalfRoutes`, and `nutritionRoutes` carries the same
// warning. The ceiling is felt in packages/web, whose Eden `treaty<CoreApi>`
// client instantiates the whole route type — so a backend-only change can flip
// TS2589 in a package with no edited files (see
// memory/reference_web_eden_couples_to_core_type).
//
// Route ordering: every path here is either under a distinct `/saved-gyms`
// prefix or one segment deeper than `/workouts/:id`, so nothing collides with
// the `/workouts/:id` matcher and this sub-app can mount late like its
// precedents.
//
// ⚠ Phase 1's `GET /exercises/substitutes` must NOT join this sub-app. It has to
// be registered BEFORE `exercisesGetHandler` or `/exercises/:id` captures
// "substitutes" as a literal id — and a late-mounting sub-app cannot satisfy
// that ordering. It ships as its own handler next to `exercisesSearchHandler`.
import { savedGymsListHandler } from "./loadout/savedGyms/savedGymsListHandler";
import { savedGymsCreateHandler } from "./loadout/savedGyms/savedGymsCreateHandler";
import { savedGymsUpdateHandler } from "./loadout/savedGyms/savedGymsUpdateHandler";
import { savedGymsDeleteHandler } from "./loadout/savedGyms/savedGymsDeleteHandler";
import { workoutVariationsListHandler } from "./loadout/variations/workoutVariationsListHandler";
import { workoutVariationsCreateHandler } from "./loadout/variations/workoutVariationsCreateHandler";
import { workoutVariationsReplaceHandler } from "./loadout/variations/workoutVariationsReplaceHandler";
import { workoutLoadoutPreviewHandler } from "./loadout/preview/workoutLoadoutPreviewHandler";
import { aiEquipmentScanHandler } from "./loadout/scan/aiEquipmentScanHandler";
// Marketing lead capture (website waitlist + coach enquiry forms) — unrelated
// to loadout, but nested here (rather than as its own `.use()` on the api.ts
// root) for the same reason `coachClientOffboardingRoutes` nests inside
// `trainersOnBehalfRoutes`: the root chain was already at TS's
// instantiation-depth ceiling (TS2589), confirmed by adding this as a 24th
// root `.use()` before moving it here. Both routes declare absolute paths, so
// nesting adds no prefix and no ordering risk.
import { leadsRoutes } from "./leads/leadsRoutes";
import { foundingCheckoutHandler } from "./founding/checkout/foundingCheckoutHandler";
import { blcCheckoutHandler } from "./blc/blcCheckoutHandler";
import { coachCheckoutHandler } from "./coachCheckout/coachCheckoutHandler";
// `GET /sessions/recent-sets` — the server source for the mobile "Previous"
// hint cache (fresh-install hydration). Unrelated to loadout, but nested here
// for the SAME reason as `leadsRoutes` above: the api.ts root `.use()` chain is
// at TS's instantiation-depth ceiling and adding a 25th root `.use()` tripped
// TS2589 (felt in packages/web's Eden `treaty<CoreApi>`). Route ordering is
// safe despite the late mount: `/sessions/recent-sets` is a fully STATIC path,
// and memoirist (Elysia's router) always prefers a static segment over the
// `/sessions/:sessionId` param matcher regardless of registration order.
import { sessionsRecentSetsHandler } from "./sessions/recentSets/sessionsRecentSetsHandler";
import { experiencePolishRoutes } from "./experiencePolishRoutes";

export const loadoutRoutes = new Elysia()
  // saved gyms — literal /saved-gyms (GET/POST) and parameterised
  // /saved-gyms/:id (PATCH/DELETE) don't collide (different methods).
  .use(savedGymsListHandler)
  .use(savedGymsCreateHandler)
  .use(savedGymsUpdateHandler)
  .use(savedGymsDeleteHandler)
  // variations under a parent workout.
  .use(workoutVariationsListHandler)
  .use(workoutVariationsCreateHandler)
  .use(workoutVariationsReplaceHandler)
  // Phase 1 — the adaptation itself. One segment deeper than
  // `/workouts/:id/variations`, so the same "no collision with /workouts/:id"
  // argument covers it.
  .use(workoutLoadoutPreviewHandler)
  // Phase 3 — the equipment scan. `/ai/equipment-scan` is a fully literal path
  // under a prefix no other route uses (the nutrition AI endpoints all sit under
  // `/nutrition/ai/...`), so no parameterised matcher can capture it and the
  // late-mount argument above applies unchanged.
  .use(aiEquipmentScanHandler)
  // Marketing lead capture — PUBLIC (no auth) waitlist + coach-enquiry
  // endpoints backing the website forms. See ./leads/leadsRoutes.
  .use(leadsRoutes)
  // Public founding checkout (2026-09-05 amendment). Nested here for the same
  // TS2589 reason as `leadsRoutes`, and it declares absolute paths so nesting
  // adds no prefix.
  .use(foundingCheckoutHandler)
  // Blue Light Card web subscription checkout. Same TS2589 reason, same
  // absolute-path argument as the founding handler above.
  .use(blcCheckoutHandler)
  // Web coach plan checkout (Brad, 9 Dec 2026). Same TS2589 reason; absolute
  // `/coach-checkout` paths, a prefix no other route uses.
  .use(coachCheckoutHandler)
  // Recent-sets hydration (see the import comment for why this lives here).
  .use(sessionsRecentSetsHandler)
  .use(experiencePolishRoutes);
