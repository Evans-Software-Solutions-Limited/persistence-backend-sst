/**
 * List meal plans (PER-133, Design D) — pure rules for the Plan tab, the
 * builder (N5), adding a plan to today and the shopping list (N23).
 *
 * Everything here is deterministic and side-effect free, so the commands,
 * hooks and presenters share one calculation.
 */
import { t } from "@persistence/i18n";
import type { ApiPort } from "@/domain/ports/api.port";
import { type ApiError, ok, type Result } from "@/shared/errors";
import type {
  Food,
  FuelToday,
  LogEntryInput,
  Meal,
  MealSlot,
  NutritionEntry,
  NutritionTarget,
  Recipe,
} from "@/domain/models/nutrition";
import type {
  NutritionPlan,
  NutritionPlansCache,
  NutritionPlansResponse,
  PlanFromCoach,
  PlanInput,
  PlanItem,
  PlanItemInput,
  PlanMacros,
  PlanMeal,
  PlansShoppingList,
} from "@/domain/models/nutritionPlans";
import {
  PLAN_ITEMS_PER_MEAL_MAX,
  PLAN_ITEM_SERVINGS_MAX,
  PLAN_MEALS_MAX,
  PLAN_MEAL_NAME_MAX,
  PLAN_NAME_MAX,
} from "@/domain/models/nutritionPlans";
import type { UserMeal } from "@/domain/models/userMeals";
import {
  activeUserMeals,
  defaultUserMealIdForSlot,
  displayDefaultName,
  shownEntryName,
  isSyntheticUserMealId,
} from "./userMeals.service";
import { flattenFuelEntries, translatedUnitCount } from "./nutrition.service";
import { plainNumber } from "@/shared/utils/locale";

// -- Macros -----------------------------------------------------------------

export function zeroMacros(): PlanMacros {
  return { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };
}

export function sumMacros(list: readonly PlanMacros[]): PlanMacros {
  return list.reduce<PlanMacros>(
    (a, m) => ({
      kcal: a.kcal + m.kcal,
      proteinG: a.proteinG + m.proteinG,
      carbsG: a.carbsG + m.carbsG,
      fatG: a.fatG + m.fatG,
    }),
    zeroMacros(),
  );
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function scale(per: PlanMacros, factor: number): PlanMacros {
  return {
    kcal: Math.round(per.kcal * factor),
    proteinG: round1(per.proteinG * factor),
    carbsG: round1(per.carbsG * factor),
    fatG: round1(per.fatG * factor),
  };
}

/** Meal and plan totals recomputed from the items (after a local edit). */
export function recomputePlan(plan: NutritionPlan): NutritionPlan {
  const meals = plan.meals.map((m) => ({
    ...m,
    totals: sumMacros(m.items),
  }));
  return { ...plan, meals, totals: sumMacros(meals.map((m) => m.totals)) };
}

// -- Target · Planned · To plan ----------------------------------------------

/** Within this many kcal of the target counts as on target (canvas N29). */
export const ON_TARGET_KCAL = 100;

export type TargetComparison = {
  /** Null when the person has no target yet. */
  targetKcal: number | null;
  plannedKcal: number;
  /** Target minus planned; negative when over. Null without a target. */
  toPlanKcal: number | null;
  state: "no_target" | "to_plan" | "on_target" | "over";
};

/**
 * The plan compared with the person's OWN target (coach-set or their own).
 * A plan has no target of its own (Design D).
 */
export function compareWithTarget(
  planned: PlanMacros,
  target: NutritionTarget | null,
): TargetComparison {
  const plannedKcal = Math.round(planned.kcal);
  if (!target || target.dailyKcal <= 0) {
    return {
      targetKcal: null,
      plannedKcal,
      toPlanKcal: null,
      state: "no_target",
    };
  }
  const toPlan = Math.round(target.dailyKcal - plannedKcal);
  const state =
    Math.abs(toPlan) <= ON_TARGET_KCAL
      ? "on_target"
      : toPlan > 0
        ? "to_plan"
        : "over";
  return {
    targetKcal: Math.round(target.dailyKcal),
    plannedKcal,
    toPlanKcal: toPlan,
    state,
  };
}

export type MacroVsTarget = {
  key: "protein" | "carbs" | "fat";
  /** In the language on screen; match on `key`. */
  label: string;
  letter: "P" | "C" | "F";
  plannedG: number;
  targetG: number | null;
};

/** P / C / F planned against the target, in the canvas order. */
export function macrosVsTarget(
  planned: PlanMacros,
  target: NutritionTarget | null,
): MacroVsTarget[] {
  return [
    {
      key: "protein",
      label: t("fuel:macro.protein"),
      letter: "P",
      plannedG: Math.round(planned.proteinG),
      targetG: target ? Math.round(target.proteinG) : null,
    },
    {
      key: "carbs",
      label: t("fuel:macro.carbs"),
      letter: "C",
      plannedG: Math.round(planned.carbsG),
      targetG: target ? Math.round(target.carbsG) : null,
    },
    {
      key: "fat",
      label: t("fuel:macro.fat"),
      letter: "F",
      plannedG: Math.round(planned.fatG),
      targetG: target ? Math.round(target.fatG) : null,
    },
  ];
}

/** The first meal with nothing in it: the gap row's meal (canvas N8). */
export function firstEmptyMeal(plan: NutritionPlan): PlanMeal | null {
  return plan.meals.find((m) => m.items.length === 0) ?? null;
}

// -- Reading the cache ---------------------------------------------------------

export type PlanRef =
  | { kind: "mine"; plan: NutritionPlan }
  | { kind: "coach"; plan: NutritionPlan; fromCoach: PlanFromCoach };

/** Coach plans the person can see (removed assignments never show). */
export function visibleCoachPlans(cache: NutritionPlansCache): PlanFromCoach[] {
  return cache.fromCoaches.filter(
    (c) => c.status !== "removed" && c.plan.archivedAt === null,
  );
}

/**
 * Every plan the person owns: their own plans and, for a coach, the library
 * plans they made for clients. The coach library lists these.
 */
export function visibleMyPlans(cache: NutritionPlansCache): NutritionPlan[] {
  return cache.mine.filter((p) => p.archivedAt === null);
}

/**
 * A plan the person (a coach) made for clients rather than for themselves:
 * one made in the coach library (`source: 'coach'`), or one they have sent
 * to a client who still has it (`clientCounts`, which also covers plans
 * made before the library tagged its plans). Brad, staging Dec 2026: "My
 * meal plan should not show the clients meal plans — only meal plans
 * assigned to me". A coach puts one in their own plans with "Add to my
 * plans" (a copy).
 */
export function isClientPlan(
  cache: Pick<NutritionPlansCache, "clientCounts">,
  plan: NutritionPlan,
): boolean {
  return plan.source === "coach" || (cache.clientCounts?.[plan.id] ?? 0) > 0;
}

/**
 * The person's own plans, as Fuel → Plan, Your plans, Add to a plan and the
 * shopping list show them: never a plan a coach made for clients.
 */
export function visibleOwnPlans(cache: NutritionPlansCache): NutritionPlan[] {
  return visibleMyPlans(cache).filter((p) => !isClientPlan(cache, p));
}

/** A plan id after following a synced local id to its server id. */
export function resolvePlanId(
  cache: NutritionPlansCache | null,
  planId: string,
): string {
  return cache?.aliases?.[planId] ?? planId;
}

export function findPlan(
  cache: NutritionPlansCache,
  rawId: string,
): PlanRef | null {
  const planId = resolvePlanId(cache, rawId);
  const mine = visibleMyPlans(cache).find((p) => p.id === planId);
  if (mine) return { kind: "mine", plan: mine };
  const coach = visibleCoachPlans(cache).find((c) => c.plan.id === planId);
  return coach ? { kind: "coach", plan: coach.plan, fromCoach: coach } : null;
}

/**
 * `findPlan` for the person's own plan views (the Plan tab, Your plans): a
 * plan the person made for clients is not one of theirs to follow.
 */
export function findOwnPlan(
  cache: NutritionPlansCache,
  rawId: string,
): PlanRef | null {
  const ref = findPlan(cache, rawId);
  return ref?.kind === "mine" && isClientPlan(cache, ref.plan) ? null : ref;
}

/**
 * A coach plan the athlete follows. A plan a coach assigns is followed as
 * soon as it arrives (Brad, Dec 2026: "it should just appear" — no "Add to
 * my plans" step), so "sent" counts as well as "added". Only "Not now"
 * (dismissed) and removed plans are not followed.
 */
export function isFollowedCoachPlan(c: PlanFromCoach): boolean {
  return c.status === "added" || c.status === "sent";
}

/**
 * The plan the Plan tab opens on when nothing is picked: the first coach plan
 * the person added, then any coach plan just assigned, then their own newest
 * plan.
 */
export function defaultPlanId(cache: NutritionPlansCache): string | null {
  const coach = visibleCoachPlans(cache);
  const added = coach.find((c) => c.status === "added");
  if (added) return added.plan.id;
  const assigned = coach.find((c) => c.status === "sent");
  if (assigned) return assigned.plan.id;
  const mine = [...visibleOwnPlans(cache)].sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt),
  )[0];
  return mine?.id ?? null;
}

/** Coach plans sent and not yet answered: they open the C6 sheet. */
export function newCoachPlans(cache: NutritionPlansCache): PlanFromCoach[] {
  return visibleCoachPlans(cache).filter((c) => c.status === "sent");
}

// -- Merging reads -------------------------------------------------------------

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * What to send as `?since=`. A changes-only read can't say that a translation
 * stopped being offered (coaching ended), so while any are saved everything is
 * read again. It can't ask again for one that never came either (the coach's
 * daily limit, a failure), so that is a full read once a day.
 */
function plansReadSince(
  cache: NutritionPlansCache | null,
  now: number,
): string | null {
  if (cache?.translationsDueAt && now >= cache.translationsDueAt) return null;
  const translated = cache?.fromCoaches.some(
    (c) =>
      c.translations ||
      c.plan.translations ||
      c.plan.meals.some((m) => m.translations),
  );
  return translated ? null : (cache?.asOf ?? null);
}

/**
 * Read the plans, only what changed where that is enough. Translation switched
 * on or off, or into another language, doesn't change a plan, so an unchanged
 * one would keep what it was saved with: then everything is read again. That
 * full read is also what has the server translate it.
 */
export async function readPlans(
  api: Pick<ApiPort, "getNutritionPlans">,
  cache: NutritionPlansCache | null,
  now = Date.now(),
): Promise<
  Result<{ response: NutritionPlansResponse; isDelta: boolean }, ApiError>
> {
  const since = plansReadSince(cache, now);
  let isDelta = since !== null;
  let result = await api.getNutritionPlans(since);
  if (
    isDelta &&
    result.ok &&
    result.value.translatedInto !== cache?.translatedInto
  ) {
    isDelta = false;
    result = await api.getNutritionPlans(null);
  }
  return result.ok ? ok({ response: result.value, isDelta }) : result;
}

/**
 * Apply a `GET /nutrition/meal-plans` answer. A full read (no `since`)
 * replaces the cache; a delta read upserts what changed and drops
 * `deletedIds`. Conflict flags survive.
 */
export function mergePlansResponse(
  cache: NutritionPlansCache | null,
  response: NutritionPlansResponse,
  isDelta: boolean,
  now = Date.now(),
): NutritionPlansCache {
  const conflictPlanIds = cache?.conflictPlanIds ?? [];
  // PER-197: counts come in full on every read; an older server sends none,
  // so the last known counts stay.
  const clientCounts = response.clientCounts ?? cache?.clientCounts;
  // Only a full read can say that nothing is missing, or put the day off.
  const dueAt =
    (isDelta && cache?.translationsDueAt) ||
    (response.translationsPending ? now + DAY_MS : undefined);
  const aliases = {
    ...(dueAt ? { translationsDueAt: dueAt } : {}),
    ...(cache?.aliases ? { aliases: cache.aliases } : {}),
    ...(cache?.ownRevisions ? { ownRevisions: cache.ownRevisions } : {}),
    ...(clientCounts ? { clientCounts } : {}),
    ...(response.translatedInto
      ? { translatedInto: response.translatedInto }
      : {}),
  };
  if (!isDelta || !cache) {
    return {
      mine: response.mine,
      fromCoaches: response.fromCoaches,
      asOf: response.asOf,
      conflictPlanIds,
      ...aliases,
    };
  }
  const gone = new Set(response.deletedIds);
  const mineById = new Map(response.mine.map((p) => [p.id, p]));
  const coachById = new Map(response.fromCoaches.map((c) => [c.plan.id, c]));
  const mine = [
    ...cache.mine
      .filter((p) => !gone.has(p.id) && !mineById.has(p.id))
      .concat(response.mine),
  ];
  const fromCoaches = cache.fromCoaches
    .filter((c) => !gone.has(c.plan.id) && !coachById.has(c.plan.id))
    .concat(response.fromCoaches);
  return {
    mine,
    fromCoaches,
    asOf: response.asOf,
    conflictPlanIds,
    ...aliases,
    serverDeletedIds: response.deletedIds,
  };
}

/**
 * Keep local intent over a server read: a plan with a live queued create,
 * edit or delete keeps its local version (or stays gone), and a coach plan
 * with a live queued answer keeps its local status and seen marker.
 */
export function overlayLocalPlans(
  server: NutritionPlansCache,
  local: NutritionPlansCache | null,
  livePlanIds: ReadonlySet<string>,
  liveAssignmentPlanIds: ReadonlySet<string>,
): NutritionPlansCache {
  if (!local) return server;
  const goneOnServer = new Set(server.serverDeletedIds ?? []);
  let mine = server.mine;
  for (const id of livePlanIds) {
    if (goneOnServer.has(id)) continue;
    const localPlan = local.mine.find((p) => p.id === id);
    mine = mine.filter((p) => p.id !== id);
    if (localPlan) mine = [...mine, localPlan];
  }
  const fromCoaches = server.fromCoaches.map((c) => {
    if (!liveAssignmentPlanIds.has(c.plan.id)) return c;
    const mineLocal = local.fromCoaches.find((l) => l.plan.id === c.plan.id);
    return mineLocal
      ? {
          ...c,
          status: mineLocal.status,
          updatedSinceSeen: mineLocal.updatedSinceSeen,
          addedAt: mineLocal.addedAt,
        }
      : c;
  });
  return { ...server, mine, fromCoaches };
}

// -- Writing ---------------------------------------------------------------------

/** A trimmed plan name, or null when unusable. */
export function cleanPlanName(name: string): string | null {
  const text = name.replace(/\s+/g, " ").trim();
  if (text.length === 0) return null;
  return text.slice(0, PLAN_NAME_MAX);
}

/** The `POST` / `PUT` body for a plan. One-offs send their macros. */
export function toPlanInput(plan: NutritionPlan): PlanInput {
  return {
    ...(plan.source === "coach" ? { source: "coach" as const } : {}),
    name: plan.name,
    notes: plan.notes,
    meals: plan.meals.map((m, mi) => ({
      name: m.name.slice(0, PLAN_MEAL_NAME_MAX),
      logSlot: m.logSlot,
      sortOrder: mi,
      items: m.items.map((it, ii): PlanItemInput => {
        const base = { servings: it.servings, sortOrder: ii };
        if (it.kind === "food" && it.foodId)
          return { ...base, foodId: it.foodId };
        if (it.kind === "recipe" && it.recipeId)
          return { ...base, recipeId: it.recipeId };
        if (it.kind === "meal" && it.mealId)
          return { ...base, mealId: it.mealId };
        // The server reads a one-off's macros PER SERVING and multiplies by
        // `servings` itself (`resolvePlanInput`); the item holds the total.
        const per = perServingOf(it);
        return {
          ...base,
          custom: {
            name: it.name,
            kcal: per.kcal,
            proteinG: per.proteinG,
            carbsG: per.carbsG,
            fatG: per.fatG,
          },
        };
      }),
    })),
  };
}

export function clampServings(servings: number): number {
  if (!Number.isFinite(servings) || servings <= 0) return 1;
  // Round first, then floor: a tiny amount must never save as 0 servings,
  // which the server refuses (Inspector Brad, #554).
  const rounded = Math.max(0.01, Math.round(servings * 100) / 100);
  return Math.min(PLAN_ITEM_SERVINGS_MAX, rounded);
}

function baseItem(
  id: string,
  servings: number,
): Omit<PlanItem, "kind" | "name" | "logEntry" | keyof PlanMacros> {
  return {
    id,
    foodId: null,
    recipeId: null,
    mealId: null,
    servings,
    sortOrder: 0,
    food: null,
    recipe: null,
    meal: null,
    custom: null,
  };
}

/**
 * A food, recipe or saved meal created offline still has a `local-…` id. The
 * sync swaps it in food logs but not inside plans, so a plan keeps such an
 * item as a one-off with its name and macros (Inspector Brad, #554).
 */
function localSourceAsOneOff(
  id: string,
  sourceId: string,
  name: string,
  per: PlanMacros,
  servings: number,
): PlanItem | null {
  if (!sourceId.startsWith("local-")) return null;
  return planItemCustom(id, name, scale(per, servings), servings);
}

export function planItemFromFood(
  id: string,
  food: Food,
  servings: number,
): PlanItem {
  const s = clampServings(servings);
  const per = {
    kcal: food.kcal,
    proteinG: food.proteinG,
    carbsG: food.carbsG,
    fatG: food.fatG,
  };
  const oneOff = localSourceAsOneOff(id, food.id, food.name, per, s);
  if (oneOff) return oneOff;
  return {
    ...baseItem(id, s),
    ...scale(per, s),
    kind: "food",
    foodId: food.id,
    name: food.name,
    food: {
      name: food.name,
      brand: food.brand,
      servingSize: food.servingSize,
      servingUnit: food.servingUnit,
      perServing: per,
    },
    logEntry: { foodId: food.id, servings: s },
  };
}

export function planItemFromRecipe(
  id: string,
  recipe: Recipe,
  servings: number,
): PlanItem {
  const s = clampServings(servings);
  const portions = recipe.servings > 0 ? recipe.servings : 1;
  const per = {
    kcal: (recipe.totalKcal ?? 0) / portions,
    proteinG: (recipe.totalProteinG ?? 0) / portions,
    carbsG: (recipe.totalCarbsG ?? 0) / portions,
    fatG: (recipe.totalFatG ?? 0) / portions,
  };
  const oneOff = localSourceAsOneOff(id, recipe.id, recipe.name, per, s);
  if (oneOff) return oneOff;
  return {
    ...baseItem(id, s),
    ...scale(per, s),
    kind: "recipe",
    recipeId: recipe.id,
    name: recipe.name,
    recipe: {
      name: recipe.name,
      photoUrl: recipe.photoUrl,
      servings: recipe.servings,
      instructions: recipe.instructions,
      perServing: per,
      ingredients: [],
      sharedByUserId: null,
    },
    logEntry: { recipeId: recipe.id, servings: s },
  };
}

export function planItemFromSavedMeal(
  id: string,
  meal: Meal,
  servings: number,
): PlanItem {
  const s = clampServings(servings);
  const per = {
    kcal: meal.totalKcal,
    proteinG: meal.totalProteinG,
    carbsG: meal.totalCarbsG,
    fatG: meal.totalFatG,
  };
  const oneOff = localSourceAsOneOff(id, meal.id, meal.name, per, s);
  if (oneOff) return oneOff;
  return {
    ...baseItem(id, s),
    ...scale(per, s),
    kind: "meal",
    mealId: meal.id,
    name: meal.name,
    meal: { name: meal.name, photoUrl: meal.photoUrl, perServing: per },
    logEntry: { mealId: meal.id, servings: s },
  };
}

export function planItemCustom(
  id: string,
  name: string,
  macros: PlanMacros,
  servings = 1,
): PlanItem {
  const total = {
    kcal: Math.round(macros.kcal),
    proteinG: round1(macros.proteinG),
    carbsG: round1(macros.carbsG),
    fatG: round1(macros.fatG),
  };
  return {
    ...baseItem(id, servings),
    ...total,
    kind: "custom",
    name,
    // Per serving, as the server stores and returns it.
    custom: {
      name,
      ...(servings > 0 && servings !== 1
        ? {
            kcal: total.kcal / servings,
            proteinG: total.proteinG / servings,
            carbsG: total.carbsG / servings,
            fatG: total.fatG / servings,
          }
        : total),
    },
    logEntry: { customName: name, servings, ...total },
  };
}

/** Per-serving macros of an item (for changing its amount). */
export function perServingOf(item: PlanItem): PlanMacros {
  const per =
    item.food?.perServing ?? item.recipe?.perServing ?? item.meal?.perServing;
  if (per) return per;
  const s = item.servings > 0 ? item.servings : 1;
  return {
    kcal: item.kcal / s,
    proteinG: item.proteinG / s,
    carbsG: item.carbsG / s,
    fatG: item.fatG / s,
  };
}

/** The item at a new amount; its log hint follows. */
export function withServings(item: PlanItem, servings: number): PlanItem {
  const s = clampServings(servings);
  const totals = scale(perServingOf(item), s);
  const logEntry =
    "customName" in item.logEntry
      ? { ...item.logEntry, ...totals, servings: s }
      : { ...item.logEntry, servings: s };
  return {
    ...item,
    ...totals,
    servings: s,
    logEntry,
  };
}

export function updateMeal(
  plan: NutritionPlan,
  mealId: string,
  update: (meal: PlanMeal) => PlanMeal,
): NutritionPlan {
  return recomputePlan({
    ...plan,
    meals: plan.meals.map((m) => (m.id === mealId ? update(m) : m)),
  });
}

export function addItemToMeal(
  plan: NutritionPlan,
  mealId: string,
  item: PlanItem,
): NutritionPlan {
  // The server takes at most PLAN_ITEMS_PER_MEAL_MAX items a meal; a full
  // meal takes no more (Inspector Brad, #554).
  return updateMeal(plan, mealId, (m) =>
    m.items.length >= PLAN_ITEMS_PER_MEAL_MAX
      ? m
      : { ...m, items: [...m.items, { ...item, sortOrder: m.items.length }] },
  );
}

/** How many more items a plan meal takes before the server's cap. */
export function planMealRoom(plan: NutritionPlan, mealId: string): number {
  const meal = plan.meals.find((m) => m.id === mealId);
  return Math.max(0, PLAN_ITEMS_PER_MEAL_MAX - (meal?.items.length ?? 0));
}

/** True when a plan meal can't take another item. */
export function isPlanMealFull(plan: NutritionPlan, mealId: string): boolean {
  return planMealRoom(plan, mealId) === 0;
}

/**
 * What to tell the person when `count` items won't fit in a plan meal, or
 * null when they fit (Inspector Brad, #554).
 */
export function planMealFullText(
  plan: NutritionPlan,
  mealId: string,
  count: number,
): string | null {
  const room = planMealRoom(plan, mealId);
  if (count <= room) return null;
  const stored = plan.meals.find((m) => m.id === mealId)?.name;
  const name =
    stored === undefined
      ? t("fuel:planErrors.thisMeal")
      : displayDefaultName(stored);
  return room === 0
    ? t("fuel:planErrors.mealFull", { name })
    : t("fuel:planErrors.mealRoom", { name, count: room });
}

export function replaceItem(
  plan: NutritionPlan,
  mealId: string,
  item: PlanItem,
): NutritionPlan {
  return updateMeal(plan, mealId, (m) => ({
    ...m,
    items: m.items.map((it) => (it.id === item.id ? item : it)),
  }));
}

export function removeItem(
  plan: NutritionPlan,
  mealId: string,
  itemId: string,
): NutritionPlan {
  return updateMeal(plan, mealId, (m) => ({
    ...m,
    items: m.items.filter((it) => it.id !== itemId),
  }));
}

/** A new empty meal on the plan. */
export function emptyPlanMeal(
  id: string,
  name: string,
  logSlot: MealSlot,
  sortOrder: number,
): PlanMeal {
  return {
    id,
    name: name.slice(0, PLAN_MEAL_NAME_MAX),
    logSlot,
    sortOrder,
    totals: zeroMacros(),
    items: [],
  };
}

/**
 * Set which of Your meals the plan has (the N28b ticks), in Your meals'
 * order. A meal kept keeps its items; one of Your meals left unticked is
 * dropped. Plan meals that aren't one of Your meals (a coach's "Meal 5")
 * stay at the end.
 */
export function withPlanMeals(
  plan: NutritionPlan,
  ticked: readonly UserMeal[],
  newId: () => string,
  yourMeals: readonly UserMeal[],
): NutritionPlan {
  return recomputePlan({
    ...plan,
    meals: capPlanMeals(tickedPlanMeals(plan, ticked, newId, yourMeals)).map(
      (m, i) => ({ ...m, sortOrder: i }),
    ),
  });
}

/**
 * True when the ticks would leave more meals with food than the server takes
 * (PLAN_MEALS_MAX): capping would drop food, so the caller must say so
 * instead (Inspector Brad, #554).
 */
export function tooManyMealsWithFood(
  plan: NutritionPlan,
  ticked: readonly UserMeal[],
  yourMeals: readonly UserMeal[],
): boolean {
  let n = 0;
  return (
    tickedPlanMeals(plan, ticked, () => `probe-${n++}`, yourMeals).filter(
      (m) => m.items.length > 0,
    ).length > PLAN_MEALS_MAX
  );
}

function tickedPlanMeals(
  plan: NutritionPlan,
  ticked: readonly UserMeal[],
  newId: () => string,
  yourMeals: readonly UserMeal[],
): PlanMeal[] {
  const key = (n: string) => n.trim().toLowerCase();
  const used = new Set<string>();
  const kept: PlanMeal[] = ticked.map((um) => {
    const existing = plan.meals.find(
      (m) => !used.has(m.id) && key(m.name) === key(um.name),
    );
    if (existing) used.add(existing.id);
    return existing ?? emptyPlanMeal(newId(), um.name, um.logSlot, 0);
  });
  const tickedNames = new Set(ticked.map((u) => key(u.name)));
  const known = new Set([...yourMeals, ...ticked].map((u) => key(u.name)));
  // Keep meals that aren't Your meals, and a second plan meal with a ticked
  // meal's name (plan meal names needn't be unique; Inspector Brad, #554).
  const extra = plan.meals.filter(
    (m) =>
      !used.has(m.id) &&
      (!known.has(key(m.name)) || tickedNames.has(key(m.name))),
  );
  return [...kept, ...extra];
}

/**
 * The server takes at most PLAN_MEALS_MAX meals. Over that, empty meals go
 * first (from the end), so a meal with food is never dropped to make room
 * for an empty one (Inspector Brad, #554).
 */
function capPlanMeals(meals: readonly PlanMeal[]): PlanMeal[] {
  let over = meals.length - PLAN_MEALS_MAX;
  if (over <= 0) return [...meals];
  const drop = new Set<string>();
  for (let i = meals.length - 1; i >= 0 && over > 0; i--) {
    if (meals[i]!.items.length === 0) {
      drop.add(meals[i]!.id);
      over--;
    }
  }
  return meals.filter((m) => !drop.has(m.id)).slice(0, PLAN_MEALS_MAX);
}

/** A new plan drafted on the phone (N28). Never logs anything. */
export function newDraftPlan(args: {
  id: string;
  ownerId: string;
  name: string;
  meals: PlanMeal[];
  now: string;
}): NutritionPlan {
  return recomputePlan({
    id: args.id,
    ownerId: args.ownerId,
    name: args.name,
    notes: null,
    source: "manual",
    sourcePlanId: null,
    revision: 0,
    archivedAt: null,
    createdAt: args.now,
    updatedAt: args.now,
    totals: zeroMacros(),
    meals: args.meals.map((m, i) => ({ ...m, sortOrder: i })),
  });
}

/** Copy a plan's meals and items with fresh ids (Start from: one of your plans). */
export function copyPlanMeals(
  plan: NutritionPlan,
  newId: () => string,
): PlanMeal[] {
  return plan.meals.map((m) => ({
    ...m,
    id: newId(),
    items: m.items.map((it) => ({ ...it, id: newId() })),
  }));
}

/**
 * Meals from a day the person logged (Start from: a day you logged). Each of
 * Your meals with food becomes a plan meal; foods, recipes and saved meals
 * stay references, anything else becomes a one-off with its logged macros.
 */
export function planMealsFromDay(
  day: FuelToday,
  userMeals: readonly UserMeal[],
  newId: () => string,
  nameFor: (entry: NutritionEntry) => string | undefined = () => undefined,
): PlanMeal[] {
  const meals = activeUserMeals(userMeals);
  const entries = flattenFuelEntries(day);
  const groups = new Map<string, PlanMeal>();
  const order: string[] = [];
  for (const e of entries) {
    const um =
      meals.find((m) => m.id === e.userMealId) ??
      meals.find((m) => m.id === defaultUserMealIdForSlot(meals, e.mealSlot)) ??
      null;
    const name = um?.name ?? mealSlotLabel(e.mealSlot);
    const logSlot = um?.logSlot ?? e.mealSlot;
    const k = name.toLowerCase();
    if (!groups.has(k)) {
      groups.set(k, emptyPlanMeal(newId(), name, logSlot, order.length));
      order.push(k);
    }
    const meal = groups.get(k) as PlanMeal;
    if (meal.items.length >= PLAN_ITEMS_PER_MEAL_MAX) continue;
    const macros = {
      kcal: e.kcal,
      proteinG: e.proteinG,
      carbsG: e.carbsG,
      fatG: e.fatG,
    };
    // Cached name → the server-resolved name → the entry's own label.
    const label =
      nameFor(e) ?? (e.refName?.trim() || e.customName) ?? "Logged food";
    const localRef = [e.foodId, e.recipeId, e.mealId].some((r) =>
      r?.startsWith("local-"),
    );
    const kind: PlanItem["kind"] | null = localRef
      ? null
      : e.foodId
        ? "food"
        : e.recipeId
          ? "recipe"
          : e.mealId
            ? "meal"
            : null;
    const logEntry: PlanItem["logEntry"] | null = e.foodId
      ? { foodId: e.foodId, servings: e.servings }
      : e.recipeId
        ? { recipeId: e.recipeId, servings: e.servings }
        : e.mealId
          ? { mealId: e.mealId, servings: e.servings }
          : null;
    const item: PlanItem =
      kind && logEntry
        ? {
            ...baseItem(newId(), e.servings),
            ...macros,
            kind,
            foodId: e.foodId,
            recipeId: e.foodId ? null : e.recipeId,
            mealId: e.foodId || e.recipeId ? null : e.mealId,
            name: label,
            logEntry,
          }
        : planItemCustom(newId(), label, macros, e.servings);
    meal.items.push({ ...item, sortOrder: meal.items.length });
  }
  return order.map((k) => {
    const m = groups.get(k) as PlanMeal;
    return { ...m, totals: sumMacros(m.items) };
  });
}

/** "Breakfast", "Lunch", "Dinner", "Snack". */
export function mealSlotLabel(slot: MealSlot): string {
  return slot === "snack" ? "Snack" : slot[0].toUpperCase() + slot.slice(1);
}

// -- Stored names, as shown ----------------------------------------------------

/**
 * An item's name as shown, by the diary's rule: the names the app itself gives
 * are translated, a food's or recipe's own name never is.
 */
export function shownItemName(
  item: Pick<PlanItem, "foodId" | "recipeId" | "mealId" | "name">,
): string {
  // An entry logged before it synced loses its id but keeps the app's word.
  if (!item.foodId && !item.recipeId && !item.mealId) {
    if (item.name === "Logged food") return t("fuel:diary.entry.loggedFood");
    if (item.name === "Recipe") return t("fuel:diary.entry.recipe");
    if (item.name === "Meal") return t("fuel:diary.entry.meal");
  }
  return shownEntryName(item, item.name);
}

// -- Adding to today ---------------------------------------------------------------

/** Your meals a plan meal can be logged into (real ones, in order). */
export function loggableUserMeals(userMeals: readonly UserMeal[]): UserMeal[] {
  return activeUserMeals(userMeals).filter((m) => !isSyntheticUserMealId(m.id));
}

/**
 * Which of Your meals a plan meal lands in: the meal with the same name, else
 * the default meal for its slot. Null (slot only) before Your meals loads.
 */
export function userMealForPlanMeal(
  planMeal: PlanMeal,
  userMeals: readonly UserMeal[],
): UserMeal | null {
  const meals = loggableUserMeals(userMeals);
  const byName = meals.find(
    (m) => m.name.trim().toLowerCase() === planMeal.name.trim().toLowerCase(),
  );
  if (byName) return byName;
  const id = defaultUserMealIdForSlot(meals, planMeal.logSlot);
  return meals.find((m) => m.id === id) ?? null;
}

const isServerId = (id: string) => !id.startsWith("local-");

/** The server keeps up to 200 characters of an entry's `customName`. */
const ENTRY_NAME_MAX = 200;

function entryName(name: string): { customName?: string } {
  const text = name.trim().slice(0, ENTRY_NAME_MAX);
  return text.length > 0 ? { customName: text } : {};
}

/**
 * The foods a plan's logged entries reference, as the phone's food cache
 * holds them. A logged entry stores `servings` as a multiple of the food's
 * serving (`servingSize` `servingUnit`, often 100 g), so without the food on
 * the phone the Fuel row can only say "0.4 servings"; with it, "40 g".
 * Only food references count (a coach's food is logged as a one-off).
 */
export function foodsForPlanLog(items: readonly PlanItem[]): Food[] {
  const out = new Map<string, Food>();
  for (const item of items) {
    const hint = item.logEntry;
    if (!("foodId" in hint) || !item.food) continue;
    const { food } = item;
    out.set(hint.foodId, {
      id: hint.foodId,
      name: food.name,
      brand: food.brand,
      barcode: null,
      kcal: food.perServing.kcal,
      proteinG: food.perServing.proteinG,
      carbsG: food.perServing.carbsG,
      fatG: food.perServing.fatG,
      servingSize: food.servingSize,
      servingUnit: food.servingUnit,
      servingQuantity: null,
      // Where this copy came from; a later search or scan replaces it.
      source: "plan",
      createdBy: null,
    });
  }
  return [...out.values()];
}

/**
 * Today's log entries for one plan meal, built from the cached plan. Each
 * becomes its own queued entry with its own Idempotency-Key, so the drain
 * sends them through `POST /nutrition/entries/batch` (PER-132) and a replay
 * never logs twice. The entry carries its own macros, so a later coach edit
 * to the plan never changes food already logged.
 */
export function logInputsForPlanMeal(
  plan: NutritionPlan,
  planMeal: PlanMeal,
  userMeals: readonly UserMeal[],
  loggedAt: string,
  /** The meal the person picked to log it into; else the matched one. */
  targetUserMealId?: string,
): LogEntryInput[] {
  // A pick among the placeholder meals shown before Your meals loads sets
  // the slot only (there is no meal to reference yet).
  const picked = targetUserMealId
    ? activeUserMeals(userMeals).find((m) => m.id === targetUserMealId)
    : undefined;
  const um = picked
    ? isSyntheticUserMealId(picked.id)
      ? null
      : picked
    : userMealForPlanMeal(planMeal, userMeals);
  const slot = picked?.logSlot ?? um?.logSlot ?? planMeal.logSlot;
  const source =
    isServerId(plan.id) && isServerId(planMeal.id)
      ? { sourcePlanId: plan.id, sourcePlanMealId: planMeal.id }
      : {};
  return planMeal.items.map((item) => {
    const hint = item.logEntry;
    const macros = {
      kcal: item.kcal,
      proteinG: item.proteinG,
      carbsG: item.carbsG,
      fatG: item.fatG,
    };
    const base: LogEntryInput = {
      mealSlot: slot,
      servings: hint.servings,
      loggedAt,
      ...(um ? { userMealId: um.id } : {}),
      ...source,
    };
    // The item's name rides along as `customName` (stored beside the
    // reference), so the Fuel row reads "Chicken breast", not the "Logged
    // food" fallback, when this phone never cached the food (staging, Dec 2026).
    const name = entryName(item.name);
    if ("foodId" in hint)
      return { ...base, foodId: hint.foodId, ...macros, ...name };
    if ("recipeId" in hint)
      return { ...base, recipeId: hint.recipeId, ...macros, ...name };
    if ("mealId" in hint)
      return { ...base, mealId: hint.mealId, ...macros, ...name };
    return {
      ...base,
      customName: hint.customName,
      kcal: hint.kcal,
      proteinG: hint.proteinG,
      carbsG: hint.carbsG,
      fatG: hint.fatG,
    };
  });
}

/** "80 g", "80 g × 1.5", "1 portion", "2 servings": an item's portion. */
export function planItemAmount(item: PlanItem): string {
  const n = Math.round(item.servings * 100) / 100;
  const number = plainNumber(n);
  if (item.food) {
    const { servingSize, servingUnit } = item.food;
    const base =
      translatedUnitCount(servingSize, servingUnit) ??
      `${plainNumber(servingSize)} ${servingUnit}`;
    return n === 1 ? base : `${base} × ${number}`;
  }
  return item.recipe
    ? t("fuel:count.portions", { count: n, number })
    : t("fuel:count.servings", { count: n, number });
}

/** Every meal of the plan, in order (Add the whole plan to today). */
export function logInputsForPlan(
  plan: NutritionPlan,
  userMeals: readonly UserMeal[],
  loggedAt: string,
): LogEntryInput[] {
  return plan.meals.flatMap((m) =>
    logInputsForPlanMeal(plan, m, userMeals, loggedAt),
  );
}

// -- Shopping list ---------------------------------------------------------------------

/** Ticked items still on the list (stale ticks don't count). */
export function shoppingProgress(
  list: PlansShoppingList | null,
  ticked: readonly string[],
): { done: number; total: number } {
  if (!list) return { done: 0, total: 0 };
  const ids = new Set(ticked);
  const items = list.aisles.flatMap((a) => a.items);
  return {
    done: items.filter((i) => ids.has(i.id)).length,
    total: items.length,
  };
}

/** Is this plan in the shopping list? */
export function isPlanInShoppingList(
  list: PlansShoppingList | null,
  planId: string,
): boolean {
  return !!list?.plans.some((p) => p.nutritionPlanId === planId);
}
