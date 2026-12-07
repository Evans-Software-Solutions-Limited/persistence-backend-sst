import { and, eq, gte, inArray, ne } from "drizzle-orm";
import {
  nutritionEntries,
  nutritionPlanAssignments,
  nutritionPlanAssignmentTargets,
  nutritionTargets,
  profiles,
} from "@persistence/db";
import { getDb } from "@persistence/db/client";
import type { DbOrTx } from "../../repositories/personalRecordsRepository";
import { isUuid } from "../../repositories/userMealRepository";
import {
  AdherenceRepository,
  lowerBound,
} from "../../adherence/adherenceRepository";
import { localDateIn, safeTimeZone } from "../../adherence/computeAdherence";
import type { CoachScope } from "../../relationships/resolveCoachScope";
import type { listClientAssignments } from "./assignments";
import {
  WEEK_DAYS,
  computeNutritionWeek,
  type NutritionWeek,
  type PlanTargets,
  type WeekPlan,
} from "./nutritionWeek";

/**
 * PER-205 (canvas C3.2a): the coach's client Nutrition tab, on top of
 * `listClientAssignments`.
 *
 *  - Per-plan targets: each assignment carries the targets this coach set for
 *    that plan for this client (`nutrition_plan_assignment_targets`), or null.
 *  - The week ("What Sam ate · 7 days"): which plan was followed each day and
 *    each day against that plan's targets or the client's own target. It is
 *    the client's food log, so it is read only while the client shares Food
 *    and calories with this coach (PER-212), and only while the coach tracks
 *    calories (like the calorie adherence).
 *  - With Food not shared, `mealsThisWeek` (plan meals logged) reads 0/0 too.
 *
 * Every read is scoped by the caller's `CoachScope` (trainer, relationship
 * and client), so coach A never reads or writes coach B's targets.
 */

type ClientPlans = Awaited<ReturnType<typeof listClientAssignments>>;

/** The plan targets as numbers, or null when the coach set none. */
export async function planTargetsFor(
  db: DbOrTx,
  trainerId: string,
  assignmentIds: string[],
): Promise<Map<string, PlanTargets>> {
  const out = new Map<string, PlanTargets>();
  if (assignmentIds.length === 0) return out;
  const rows = await db
    .select()
    .from(nutritionPlanAssignmentTargets)
    .where(
      and(
        inArray(nutritionPlanAssignmentTargets.assignmentId, assignmentIds),
        eq(nutritionPlanAssignmentTargets.trainerId, trainerId),
      ),
    );
  for (const r of rows) {
    out.set(r.assignmentId, {
      dailyKcal: Number(r.dailyKcal),
      proteinG: Number(r.proteinG),
      carbsG: Number(r.carbsG),
      fatG: Number(r.fatG),
    });
  }
  return out;
}

/**
 * Set (or, with null, clear) this coach's targets for one of their live
 * assignments to this client. `not_found` when it isn't this coach's live
 * assignment on this relationship.
 */
export async function setPlanTargets(
  scope: Pick<CoachScope, "trainerId" | "clientId" | "relationshipId">,
  assignmentId: string,
  targets: PlanTargets | null,
): Promise<{ ok: true; targets: PlanTargets | null } | { ok: false }> {
  if (!isUuid(assignmentId)) return { ok: false };
  return getDb().transaction(async (tx) => {
    const live = await tx
      .select({ id: nutritionPlanAssignments.id })
      .from(nutritionPlanAssignments)
      .where(
        and(
          eq(nutritionPlanAssignments.id, assignmentId),
          eq(nutritionPlanAssignments.trainerId, scope.trainerId),
          eq(nutritionPlanAssignments.relationshipId, scope.relationshipId),
          eq(nutritionPlanAssignments.clientId, scope.clientId),
          ne(nutritionPlanAssignments.status, "removed"),
        ),
      )
      .for("update")
      .limit(1);
    if (!live[0]) return { ok: false as const };
    if (targets === null) {
      await tx
        .delete(nutritionPlanAssignmentTargets)
        .where(eq(nutritionPlanAssignmentTargets.assignmentId, assignmentId));
      return { ok: true as const, targets: null };
    }
    const values = {
      dailyKcal: String(targets.dailyKcal),
      proteinG: String(targets.proteinG),
      carbsG: String(targets.carbsG),
      fatG: String(targets.fatG),
      updatedAt: new Date(),
    };
    await tx
      .insert(nutritionPlanAssignmentTargets)
      .values({ assignmentId, trainerId: scope.trainerId, ...values })
      .onConflictDoUpdate({
        target: nutritionPlanAssignmentTargets.assignmentId,
        set: values,
      });
    return { ok: true as const, targets };
  });
}

/** The week for this client, from their food log and targets. Food must be shared. */
export async function loadNutritionWeek(
  scope: Pick<CoachScope, "clientId" | "activatedAt">,
  plans: WeekPlan[],
  now: Date,
): Promise<NutritionWeek> {
  const db = getDb();
  const since = lowerBound(now, WEEK_DAYS);
  const [zone, entries, own] = await Promise.all([
    db
      .select({ tz: profiles.timezone })
      .from(profiles)
      .where(eq(profiles.id, scope.clientId))
      .limit(1),
    db
      .select({
        loggedAt: nutritionEntries.loggedAt,
        kcal: nutritionEntries.kcal,
        proteinG: nutritionEntries.proteinG,
        sourcePlanId: nutritionEntries.sourcePlanId,
      })
      .from(nutritionEntries)
      .where(
        and(
          eq(nutritionEntries.userId, scope.clientId),
          gte(nutritionEntries.loggedAt, since),
        ),
      ),
    new AdherenceRepository().targetsInForceSince([scope.clientId], since),
  ]);
  const timeZone = safeTimeZone(zone[0]?.tz);
  return computeNutritionWeek({
    timeZone,
    now,
    coachingStart: scope.activatedAt
      ? localDateIn(new Date(scope.activatedAt), timeZone)
      : null,
    entries: entries.map((e) => ({
      loggedAt: e.loggedAt,
      kcal: Number(e.kcal),
      proteinG: Number(e.proteinG),
      sourcePlanId: e.sourcePlanId,
    })),
    plans,
    ownTargets: (own.get(scope.clientId) ?? []).map((t) => ({
      effectiveAt: t.effectiveAt,
      dailyKcal: t.dailyKcal,
      proteinG: t.proteinG,
    })),
  });
}

export type ClientNutritionView = Omit<
  ClientPlans,
  "assignments" | "target"
> & {
  assignments: (ClientPlans["assignments"][number] & {
    targets: PlanTargets | null;
  })[];
  /** The client's own target, with `waterCups` so an edit keeps it. */
  target: (NonNullable<ClientPlans["target"]> & { waterCups: number }) | null;
  /** Absent when Food isn't shared or calories aren't tracked. */
  week?: NutritionWeek;
};

/** `GET /trainers/me/clients/:clientId/meal-plans` with PER-205's additions. */
export async function withClientNutrition(
  scope: CoachScope,
  view: ClientPlans,
  now: Date = new Date(),
): Promise<ClientNutritionView> {
  const db = getDb();
  const targets = await planTargetsFor(
    db,
    scope.trainerId,
    view.assignments.map((a) => a.id),
  );
  const assignments = view.assignments.map((a) => ({
    ...a,
    // PER-212: plan meals logged are the client's food log.
    mealsThisWeek: scope.sharing.food
      ? a.mealsThisWeek
      : { logged: 0, expected: 0 },
    targets: targets.get(a.id) ?? null,
  }));
  let target: ClientNutritionView["target"] = null;
  if (view.target) {
    const water = await db
      .select({ waterCups: nutritionTargets.waterCups })
      .from(nutritionTargets)
      .where(eq(nutritionTargets.userId, scope.clientId))
      .limit(1);
    target = { ...view.target, waterCups: water[0]?.waterCups ?? 8 };
  }
  const out: ClientNutritionView = { ...view, assignments, target };
  if (scope.sharing.food && scope.settings.trackCalories) {
    out.week = await loadNutritionWeek(
      scope,
      assignments.map((a) => ({
        assignmentId: a.id,
        planId: a.planId,
        targets: a.targets,
      })),
      now,
    );
  }
  return out;
}
