/**
 * Nutrition (Fuel) mutation commands — M9. Offline-capable: each does an
 * OPTIMISTIC local cache write then enqueues the wire mutation, mirroring
 * `toggleHabitDayCommand`. No direct network call — the sync worker drains the
 * queue; the cache-first read hooks render the optimistic state immediately.
 *
 * The day aggregate (`cached_fuel_today`) is recomputed client-side after each
 * entry/water/target change (via the pure nutrition service) so the Fuel ring
 * updates with no round-trip. On the next refresh the server-truth aggregate
 * wholesale-replaces the optimistic one (server-wins / LWW reconcile).
 *
 * Spec: specs/milestones/M9-nutrition/FRONTEND_BRIEF.md § Sync queue entity types
 */
import type { StoragePort, SyncQueueEntry } from "@/domain/ports/storage.port";
import type {
  CreateMealInput,
  CreateRecipeInput,
  EditEntryInput,
  FuelToday,
  LogEntryInput,
  Meal,
  NutritionEntry,
  NutritionTarget,
  Recipe,
  SetTargetsInput,
  UpdateMealInput,
  UpdateRecipeInput,
} from "@/domain/models/nutrition";
import {
  flattenFuelEntries,
  recomputeFuelToday,
  scaleFoodMacros,
  scaleRecipeMacros,
  setFuelTargets,
  setFuelWater,
} from "@/domain/services/nutrition.service";
import { setHabitCompletion } from "@/application/commands/toggle-habit.command";
import { findUserMeal } from "@/domain/services/userMeals.service";
import {
  editedRecipeTotals,
  sameMealItems,
  sameRecipeIngredients,
  type MacroTotals,
} from "@/domain/services/libraryEdit";
import { cupsToLitres } from "@/shared/utils";

export type NutritionCommandDeps = {
  storage: StoragePort;
  userId: string;
  /** Stable id for an optimistic local row. */
  idFactory: () => string;
};

/** YYYY-MM-DD of an ISO timestamp's date part (the cache day key). */
function dayKey(loggedAt: string): string {
  return loggedAt.slice(0, 10);
}

/** An empty day aggregate to seed the cache when nothing's cached yet offline. */
function emptyFuel(date: string, target: NutritionTarget | null): FuelToday {
  return {
    date,
    targets: target,
    consumed: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, waterCups: 0 },
    remainingKcal: target ? target.dailyKcal : 0,
    entriesBySlot: { breakfast: [], lunch: [], snack: [], dinner: [] },
  };
}

function readFuel(
  storage: StoragePort,
  userId: string,
  date: string,
): FuelToday {
  return (
    storage.getCachedFuelToday(userId, date) ??
    emptyFuel(date, storage.getCachedNutritionTarget(userId))
  );
}

/**
 * Log an entry. Derives optimistic macros from the referenced cached food /
 * recipe (server re-derives authoritatively on flush); falls back to the
 * client-supplied macros for a one-off.
 */
export function logEntryCommand(
  deps: NutritionCommandDeps,
  input: LogEntryInput,
): NutritionEntry {
  const { storage, userId } = deps;
  const date = dayKey(input.loggedAt);
  // PER-132: a `local-…` meal whose PUT has already synced is logged under its
  // server id — nothing would swap it in this entry later.
  if (input.userMealId?.startsWith("local-")) {
    const meal = findUserMeal(
      storage.getCachedUserMeals(userId) ?? [],
      input.userMealId,
    );
    if (meal) input = { ...input, userMealId: meal.id };
  }

  let macro = {
    kcal: input.kcal ?? 0,
    proteinG: input.proteinG ?? 0,
    carbsG: input.carbsG ?? 0,
    fatG: input.fatG ?? 0,
  };
  if (input.foodId) {
    const food = storage.getCachedFoodById(input.foodId);
    if (food) macro = scaleFoodMacros(food, input.servings);
  } else if (input.recipeId) {
    const recipe = storage.getCachedRecipe(userId, input.recipeId);
    if (recipe) macro = scaleRecipeMacros(recipe, input.servings);
  }

  const entry: NutritionEntry = {
    id: `local-${deps.idFactory()}`,
    userId,
    foodId: input.foodId ?? null,
    recipeId: input.recipeId ?? null,
    mealId: input.mealId ?? null,
    mealSlot: input.mealSlot,
    servings: input.servings,
    ...macro,
    loggedAt: input.loggedAt,
    loggedByUserId: null,
    aiEstimated: input.aiEstimated ?? false,
    aiConfidence: input.aiEstimated ? (input.aiConfidence ?? null) : null,
    customName: input.customName ?? null,
    userMealId: input.userMealId ?? null,
  };

  const fuel = readFuel(storage, userId, date);
  const next = recomputeFuelToday(fuel, [...flattenFuelEntries(fuel), entry]);
  storage.cacheFuelToday(userId, date, next);

  storage.enqueueMutation({
    entityType: "nutrition_entry",
    entityId: entry.id,
    operation: "create",
    payload: {
      foodId: input.foodId,
      recipeId: input.recipeId,
      mealId: input.mealId,
      mealSlot: input.mealSlot,
      servings: input.servings,
      kcal: input.kcal,
      proteinG: input.proteinG,
      carbsG: input.carbsG,
      fatG: input.fatG,
      customName: input.customName,
      aiEstimated: input.aiEstimated,
      aiConfidence: input.aiConfidence,
      loggedAt: input.loggedAt,
      // PER-132: omitted (not null) when absent, so a slot-only log stays
      // byte-identical to what 1.2.0 sends.
      ...(input.userMealId ? { userMealId: input.userMealId } : {}),
      // PER-133: plan provenance, batch route only (the single route drops it).
      ...(input.sourcePlanId ? { sourcePlanId: input.sourcePlanId } : {}),
      ...(input.sourcePlanMealId
        ? { sourcePlanMealId: input.sourcePlanMealId }
        : {}),
    },
    endpoint: "/nutrition/entries",
    method: "POST",
  });

  return entry;
}

/** Edit an entry's servings/slot/macros within a cached day. */
export function editEntryCommand(
  deps: NutritionCommandDeps,
  id: string,
  date: string,
  input: EditEntryInput,
): void {
  const { storage, userId } = deps;
  const fuel = readFuel(storage, userId, date);
  const entries = flattenFuelEntries(fuel).map((e) =>
    e.id === id ? { ...e, ...input } : e,
  );
  storage.cacheFuelToday(userId, date, recomputeFuelToday(fuel, entries));

  // Already being deleted (the row was still on screen while its DELETE was
  // queued): a PUT behind that DELETE can only 404 `entry_not_found`.
  if (queuedEntryDelete(storage, id)) return;

  storage.enqueueMutation({
    entityType: "nutrition_entry",
    entityId: id,
    operation: "update",
    payload: input,
    endpoint: `/nutrition/entries/${id}`,
    method: "PUT",
  });
}

/**
 * Delete an entry from a cached day (optimistic removal + recompute).
 *
 * Offline-first COALESCING: if this entry's own `create` is still pending on the
 * queue (logged then deleted before the create ever drained — offline, or the
 * brief window before the post-log refresh), we CANCEL that create and enqueue
 * NO delete. The server never learned of the entry, so a
 * `DELETE /nutrition/entries/local-…` would 404 every retry (stuck-failed) AND
 * the create would still land first — orphaning a server row the user believes
 * they removed, which then reappears on the next refresh. Marking the create
 * completed drops it from the pending set (pruned on the next drain) without
 * sending it. `getPendingMutations` excludes in-flight entries, so a create a
 * concurrent drain has already claimed won't match here — that race falls
 * through to a DELETE against the `local-…` id, but the create's reply-path
 * `swapLocalNutritionEntryId` (sync.command) re-points that queued DELETE to the
 * real id once the POST returns, so the row can't be orphaned.
 *
 * When we cancel the create we ALSO cancel any other queued mutation for the
 * same local id — e.g. an `update` (edit) enqueued after the create but before
 * the drain. Leaving that behind would fire `PUT /nutrition/entries/local-…`
 * against an id the server never created, 404-looping into a stuck-failed entry
 * (the very failure this coalescing exists to prevent).
 *
 * The create is looked up among ALL unsent rows (`getUncompletedMutations`),
 * not only the retryable ones, so a create that is `permanently_failed`,
 * retry-exhausted or `blocked_entitlement` is cancelled too. An `in_flight`
 * create is never cancelled (the request has left; the reply-path swap above
 * handles it).
 *
 * Otherwise (a server-synced entry — its id came back on a refresh) enqueue the
 * DELETE — ONCE. A second delete of the same id while the first is still
 * queued or in flight adds nothing. That second DELETE was the stuck
 * "Sync issues" item (`HTTP 404: {"error":"entry_not_found"}`): a Fuel refresh
 * whose GET read the day before the first DELETE committed put the row back on
 * the log, the person removed it again, the first DELETE succeeded and the
 * second could only ever 404. Edits of the entry still waiting to send are
 * dropped with it (they would 404 the same way once the DELETE lands).
 */
export function deleteEntryCommand(
  deps: NutritionCommandDeps,
  id: string,
  date: string,
): void {
  const { storage, userId } = deps;
  const fuel = readFuel(storage, userId, date);
  const entries = flattenFuelEntries(fuel).filter((e) => e.id !== id);
  storage.cacheFuelToday(userId, date, recomputeFuelToday(fuel, entries));

  // This entry's unsent rows. `in_flight` ones have already left the phone and
  // are never cancelled here.
  const unsent = storage
    .getUncompletedMutations()
    .filter(
      (m) =>
        m.entityType === "nutrition_entry" &&
        m.entityId === id &&
        m.status !== "in_flight",
    );
  if (unsent.some((m) => m.operation === "create")) {
    for (const m of unsent) storage.markMutationCompleted(m.id);
    return;
  }

  for (const m of unsent) {
    if (m.operation === "update") storage.markMutationCompleted(m.id);
  }
  if (queuedEntryDelete(storage, id)) return;

  storage.enqueueMutation({
    entityType: "nutrition_entry",
    entityId: id,
    operation: "delete",
    payload: {},
    endpoint: `/nutrition/entries/${id}`,
    method: "DELETE",
  });
}

/** Is a DELETE of this entry still waiting to land (queued or in flight)? */
function queuedEntryDelete(storage: StoragePort, id: string): boolean {
  return storage
    .getUncompletedMutations()
    .some(
      (m) =>
        m.entityType === "nutrition_entry" &&
        m.entityId === id &&
        m.operation === "delete",
    );
}

/**
 * A queued edit or delete of a food entry the server no longer has
 * (`404 entry_not_found` on `PUT`/`DELETE /nutrition/entries/:id`). Resolved,
 * never retried — a re-send can only 404 again:
 *
 * - DELETE: the entry is gone, which is what the delete asked for (removed on
 *   another device, or by an earlier DELETE of ours).
 * - PUT: the entry was deleted somewhere else after it was edited here. The
 *   edit is dropped, NOT replayed as a new entry: the delete is the newer
 *   intent, recreating would bring back food the person removed, and the
 *   queued edit holds only the changed fields, not the food and time a
 *   faithful recreate needs. The row leaves the log on the next Fuel refresh,
 *   which takes the server's day.
 *
 * Only for a server id and that exact error, so a missing route or an unsynced
 * `local-…` id still goes through the ordinary failure path.
 */
export function isGoneNutritionEntryWrite(
  entry: Pick<SyncQueueEntry, "entityType" | "method" | "endpoint">,
  status: number,
  body: string,
): boolean {
  if (entry.entityType !== "nutrition_entry" || status !== 404) return false;
  if (entry.method !== "DELETE" && entry.method !== "PUT") return false;
  const id = entry.endpoint.split("/").pop() ?? "";
  if (id === "" || id.startsWith("local-")) return false;
  try {
    const parsed = JSON.parse(body) as { error?: unknown } | null;
    return parsed?.error === "entry_not_found";
  } catch {
    return false;
  }
}

/**
 * The server's day with this phone's not-yet-landed entry deletes applied, so
 * a refresh that reads the day while a DELETE is still queued or in flight
 * can't put the removed food back on the log.
 */
export function withQueuedEntryDeletes(
  storage: StoragePort,
  fuel: FuelToday,
): FuelToday {
  const deleting = new Set(
    storage
      .getUncompletedMutations()
      .filter(
        (m) =>
          m.entityType === "nutrition_entry" &&
          m.operation === "delete" &&
          m.entityId !== null,
      )
      .map((m) => m.entityId as string),
  );
  if (deleting.size === 0) return fuel;
  const entries = flattenFuelEntries(fuel);
  const kept = entries.filter((e) => !deleting.has(e.id));
  return kept.length === entries.length ? fuel : recomputeFuelToday(fuel, kept);
}

/** Upsert the daily target (optimistic) + refresh the cached day's remaining. */
export function setTargetCommand(
  deps: NutritionCommandDeps,
  input: SetTargetsInput,
  date: string,
): NutritionTarget {
  const { storage, userId } = deps;
  const prev = storage.getCachedNutritionTarget(userId);
  const target: NutritionTarget = {
    userId,
    dailyKcal: input.dailyKcal,
    proteinG: input.proteinG,
    carbsG: input.carbsG,
    fatG: input.fatG,
    waterCups: input.waterCups,
    preset: input.preset ?? "custom",
    // Self-write never touches trainer attribution.
    setByUserId: prev?.setByUserId ?? null,
    setByName: prev?.setByName ?? null,
    updatedAt: new Date().toISOString(),
  };
  storage.cacheNutritionTarget(userId, target);

  const fuel = storage.getCachedFuelToday(userId, date);
  if (fuel) storage.cacheFuelToday(userId, date, setFuelTargets(fuel, target));

  storage.enqueueMutation({
    entityType: "nutrition_target",
    entityId: userId,
    operation: "update",
    payload: input,
    endpoint: "/nutrition/targets",
    method: "PUT",
  });

  return target;
}

/**
 * Set the day's water cups (ABSOLUTE, last-write-wins). Coalesces onto any
 * still-pending water mutation for the same day so rapid +/- taps don't bloat
 * the queue and replay stays idempotent (BACKEND_BRIEF § 4).
 *
 * Also BRIDGES the log to the water HABIT (fix/water-litres-habit-bridge):
 * water is logged in cups but the water habit target is in LITRES, and logging
 * used to never tick the habit. After writing the log we reflect the habit's
 * binary daily threshold — a completion exists for today iff the logged litres
 * (`cups × 0.25`) meet the habit's `targetValue` (litres). See
 * `reflectWaterHabit`.
 */
export function setWaterCommand(
  deps: NutritionCommandDeps,
  date: string,
  cups: number,
): void {
  const { storage, userId } = deps;
  const next = Math.max(0, Math.trunc(cups));

  // Seed an empty day if nothing's cached yet so the optimistic water still
  // shows on a cold cache (offline first-set).
  const fuel = readFuel(storage, userId, date);
  storage.cacheFuelToday(userId, date, setFuelWater(fuel, next));

  const payload = { date, cups: next };
  const pending = storage
    .getPendingMutations()
    .find((e) => e.entityType === "water_log" && e.entityId === date);
  if (pending) {
    storage.updateMutationPayload(pending.id, payload);
  } else {
    storage.enqueueMutation({
      entityType: "water_log",
      entityId: date,
      operation: "update",
      payload,
      endpoint: "/nutrition/water/today",
      method: "PATCH",
    });
  }

  reflectWaterHabit(deps, date, next);
}

/**
 * Reflect the day's water log into the water HABIT completion (binary daily
 * threshold). No-op unless the user has an ACTIVE, enabled water habit with a
 * real `goalId` and a litres `targetValue`.
 *
 * - logged litres (`cups × 0.25`) ≥ target → ensure TODAY is ticked with
 *   `value = targetValue` (litres) — identical to the Home grid tile's write,
 *   so tile + log stay consistent.
 * - below target → ensure TODAY is un-ticked.
 *
 * Idempotent: only enqueues a POST when not already ticked, only a DELETE when
 * currently ticked — checked against the cached completions for today — so
 * repeated +/- taps at a steady state don't spam the queue. Invalidates Home
 * once when the tick state actually changed so the grid re-reads the new state.
 */
function reflectWaterHabit(
  deps: NutritionCommandDeps,
  date: string,
  cups: number,
): void {
  const { storage, userId } = deps;

  const water = storage
    .getHabitConfigs(userId)
    .find((c) => c.category === "water");
  if (!water || !water.enabled || !water.goalId) return;

  const goalId = water.goalId;
  const target = water.targetValue;
  const totalLitres = cupsToLitres(cups);
  const shouldTick = totalLitres >= target;

  const alreadyTicked = storage
    .getCachedHabitCompletions(userId, { goalId })
    .some((r) => (r.localCompletedDate ?? r.completedAt.slice(0, 10)) === date);

  // No state change → don't touch the cache or queue (idempotent).
  if (shouldTick === alreadyTicked) return;

  setHabitCompletion(storage, {
    userId,
    goalId,
    day: date,
    done: shouldTick,
    // value_gte habit — the completion carries the litres target, matching the
    // grid tile so the backend's onConflictDoNothing sees a constant value.
    value: shouldTick ? target : undefined,
    idFactory: deps.idFactory,
  });

  storage.invalidateHome(userId);
}

/**
 * Optimistically insert a recipe + enqueue its create (server materialises
 * totals). `optimisticTotals` is normally derived from the linked
 * ingredients (see `useCreateRecipe`), but the recipe-import-macros fix
 * lets the caller supply `input.providedTotals` (import scrape / whole-
 * recipe AI estimate) instead — `useCreateRecipe` already prefers that over
 * its own derived sum, so `optimisticTotals` reflects it here too.
 */
export function createRecipeCommand(
  deps: NutritionCommandDeps,
  input: CreateRecipeInput,
  optimisticTotals: {
    kcal: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
  },
): Recipe {
  const { storage, userId } = deps;
  const recipe: Recipe = {
    id: `local-${deps.idFactory()}`,
    userId,
    name: input.name,
    photoUrl: input.photoUrl ?? null,
    servings: input.servings,
    instructions: input.instructions ?? null,
    source: input.source ?? "manual",
    sourceUrl: input.sourceUrl ?? null,
    totalKcal: optimisticTotals.kcal,
    totalProteinG: optimisticTotals.proteinG,
    totalCarbsG: optimisticTotals.carbsG,
    totalFatG: optimisticTotals.fatG,
    ingredients: input.ingredients.map((ing, i) => ({
      id: `local-ing-${i}`,
      foodId: ing.foodId ?? null,
      customName: ing.customName ?? null,
      quantity: ing.quantity,
      unit: ing.unit,
      sortOrder: ing.sortOrder,
    })),
  };
  storage.cacheRecipe(userId, recipe);

  storage.enqueueMutation({
    entityType: "recipe",
    entityId: recipe.id,
    operation: "create",
    payload: input,
    endpoint: "/recipes",
    method: "POST",
  });

  return recipe;
}

/** Optimistically insert a meal + enqueue its create (server materialises totals). */
export function createMealCommand(
  deps: NutritionCommandDeps,
  input: CreateMealInput,
  optimisticTotals: {
    kcal: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
  },
): Meal {
  const { storage, userId } = deps;
  const meal: Meal = {
    id: `local-${deps.idFactory()}`,
    userId,
    name: input.name,
    photoUrl: input.photoUrl ?? null,
    totalKcal: optimisticTotals.kcal,
    totalProteinG: optimisticTotals.proteinG,
    totalCarbsG: optimisticTotals.carbsG,
    totalFatG: optimisticTotals.fatG,
    items: input.items.map((it, i) => ({
      id: `local-item-${i}`,
      foodId: it.foodId ?? null,
      recipeId: it.recipeId ?? null,
      servings: it.servings,
      sortOrder: it.sortOrder,
    })),
  };
  storage.cacheMeal(userId, meal);

  storage.enqueueMutation({
    entityType: "meal",
    entityId: meal.id,
    operation: "create",
    payload: input,
    endpoint: "/meals",
    method: "POST",
  });

  return meal;
}

/**
 * Optimistically apply an edit to a cached recipe and enqueue
 * `PUT /recipes/:id` with the whole form. The recipe keeps its id (a
 * `local-…` id is re-pointed by `swapLocalRecipeId` once its create syncs,
 * and the drain waits for that). Totals follow the server's rule
 * (`editedRecipeTotals`); an unchanged list keeps its rows and ids.
 */
export function updateRecipeCommand(
  deps: Omit<NutritionCommandDeps, "idFactory">,
  recipe: Recipe,
  input: UpdateRecipeInput,
  derivedTotals: MacroTotals,
): Recipe {
  const { storage, userId } = deps;
  const totals = editedRecipeTotals(
    recipe,
    input.ingredients,
    input.providedTotals,
    derivedTotals,
  );
  const ingredients = sameRecipeIngredients(
    recipe.ingredients,
    input.ingredients,
  )
    ? recipe.ingredients
    : input.ingredients.map((ing, i) => ({
        id: `local-ing-${i}`,
        foodId: ing.foodId ?? null,
        customName: ing.customName ?? null,
        quantity: ing.quantity,
        unit: ing.unit,
        sortOrder: ing.sortOrder,
      }));
  const next: Recipe = {
    ...recipe,
    name: input.name,
    servings: input.servings,
    instructions: input.instructions.length > 0 ? input.instructions : null,
    totalKcal: totals.kcal,
    totalProteinG: totals.proteinG,
    totalCarbsG: totals.carbsG,
    totalFatG: totals.fatG,
    ingredients,
  };
  storage.cacheRecipe(userId, next);

  storage.enqueueMutation({
    entityType: "recipe",
    entityId: recipe.id,
    operation: "update",
    payload: input,
    endpoint: `/recipes/${recipe.id}`,
    method: "PUT",
  });

  return next;
}

/**
 * Optimistically apply an edit to a cached saved meal and enqueue
 * `PUT /meals/:id` with its name and whole list of items. The meal keeps its
 * id; the server re-totals it from the items (as `optimisticTotals` here).
 */
export function updateMealCommand(
  deps: Omit<NutritionCommandDeps, "idFactory">,
  meal: Meal,
  input: UpdateMealInput,
  optimisticTotals: MacroTotals,
): Meal {
  const { storage, userId } = deps;
  const items = sameMealItems(meal.items, input.items)
    ? meal.items
    : input.items.map((it, i) => ({
        id: `local-item-${i}`,
        foodId: it.foodId ?? null,
        recipeId: it.recipeId ?? null,
        servings: it.servings,
        sortOrder: it.sortOrder,
      }));
  const next: Meal = {
    ...meal,
    name: input.name,
    totalKcal: optimisticTotals.kcal,
    totalProteinG: optimisticTotals.proteinG,
    totalCarbsG: optimisticTotals.carbsG,
    totalFatG: optimisticTotals.fatG,
    items,
    itemCount: items.length,
  };
  storage.cacheMeal(userId, next);

  storage.enqueueMutation({
    entityType: "meal",
    entityId: meal.id,
    operation: "update",
    payload: input,
    endpoint: `/meals/${meal.id}`,
    method: "PUT",
  });

  return next;
}

/**
 * A synced `PUT /recipes/:id` / `PUT /meals/:id` answers with the server's
 * copy (its re-totalled macros and new ingredient / item ids). Adopt it
 * unless a later edit of the same recipe or meal is still queued (that edit's
 * optimistic copy is newer). Ignores anything that isn't such an update.
 */
export function applyLibraryEditSynced(
  storage: StoragePort,
  entry: Pick<SyncQueueEntry, "id" | "entityType" | "entityId" | "operation">,
  body: unknown,
): void {
  if (entry.operation !== "update" || entry.entityId === null) return;
  if (entry.entityType !== "recipe" && entry.entityType !== "meal") return;
  const data = (body as { data?: { id?: unknown; userId?: unknown } } | null)
    ?.data;
  if (!data || data.id !== entry.entityId || typeof data.userId !== "string")
    return;
  const laterEditQueued = storage
    .getPendingMutations()
    .some(
      (e) =>
        e.id !== entry.id &&
        e.entityType === entry.entityType &&
        e.entityId === entry.entityId,
    );
  if (laterEditQueued) return;
  if (entry.entityType === "recipe") {
    storage.cacheRecipe(data.userId, data as unknown as Recipe);
  } else {
    storage.cacheMeal(data.userId, data as unknown as Meal);
  }
}
