import { createHash } from "node:crypto";
import type { MealprintCacheKind } from "@persistence/db";
import type { NutritionEntryDTO } from "../../../repositories/nutritionEntryRepository";
import type { NutritionPreferenceDTO } from "../../../repositories/nutritionPreferenceRepository";
import type { NutritionTargetDTO } from "../../../repositories/nutritionTargetRepository";

/**
 * PER-157 — show the last Mealprint result again when Mealprint is reopened.
 *
 * Cancelling during generation closes Mealprint, but an AI call can't be
 * stopped once sent, so the server finishes it and stores the result here.
 * Reopening Mealprint (`GET /nutrition/ai/mealprint/recent`) shows the newest
 * stored result while it still fits, at no cost.
 *
 * ⚠ **Brad, 30 Nov: an explicit Generate always makes a fresh AI call.** The
 * store is only ever read by the reopen route; meal-suggest and plan-generate
 * write to it and never answer from it.
 *
 * ## The window: the same day, and under 3 hours old
 *
 * - **Same day.** One meal works against what is left of the phone's day, and
 *   a Whole day is for one day. A new day is a new answer.
 * - **Under 3 hours.** Reopen shows a result only while the state it was made
 *   from still matches (target, preferences and, for One meal, the day's
 *   logged food). The candidate pool also draws on the person's saved foods,
 *   recipes and meals and on the curated library, which aren't in the hash;
 *   3 hours bounds how stale that can be while still covering "closed it and
 *   came back later".
 */
export const MEALPRINT_CACHE_TTL_MS = 3 * 60 * 60 * 1000;

/**
 * JSON with object keys sorted at every depth, so two equal inputs always hash
 * the same whatever order their keys were built in. Arrays keep their order:
 * it matters (Your meals' order, which meals were already shown).
 */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries
      .map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

const sha256 = (text: string) =>
  createHash("sha256").update(text).digest("hex");

/** The target values the model sees (not who set it or when). */
function targetPart(target: NutritionTargetDTO | null) {
  return target
    ? {
        dailyKcal: target.dailyKcal,
        proteinG: target.proteinG,
        carbsG: target.carbsG,
        fatG: target.fatG,
      }
    : null;
}

/** Every preference the pipeline reads (not the row's bookkeeping). */
function preferencesPart(preferences: NutritionPreferenceDTO) {
  return {
    dietaryPatterns: [...preferences.dietaryPatterns].sort(),
    avoidAllergens: [...preferences.avoidAllergens].sort(),
    avoidFoods: [...preferences.avoidFoods].sort(),
    likedFoods: [...preferences.likedFoods].sort(),
    mealsPerDay: preferences.mealsPerDay,
    effortLevel: preferences.effortLevel,
    locale: preferences.locale,
  };
}

/**
 * The day's logged food: each entry's id and what it adds up to. Adding,
 * removing or changing an entry changes this; the order it was read in doesn't.
 */
function loggedFoodPart(entries: readonly NutritionEntryDTO[]) {
  return entries
    .map((entry) => ({
      id: entry.id,
      servings: entry.servings,
      kcal: entry.kcal,
      proteinG: entry.proteinG,
      carbsG: entry.carbsG,
      fatG: entry.fatG,
    }))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export type MealprintCacheKey = {
  kind: MealprintCacheKind;
  /** Everything: state + request options. Equal hash → reuse the result. */
  inputHash: string;
  /** State only (target, preferences, logged food). Reopen checks this. */
  stateHash: string;
  /** The phone's day the result is for. */
  localDate: string;
  /** The normalised request options, stored so the phone can restore them. */
  request: Record<string, unknown>;
};

function buildKey(
  kind: MealprintCacheKind,
  localDate: string,
  state: Record<string, unknown>,
  request: Record<string, unknown>,
): MealprintCacheKey {
  const stateHash = sha256(canonicalJson({ kind, localDate, state }));
  const inputHash = sha256(canonicalJson({ kind, localDate, state, request }));
  return { kind, inputHash, stateHash, localDate, request };
}

/** The state part of a One meal key: target, preferences, the day's food. */
export function mealSuggestState(input: {
  target: NutritionTargetDTO | null;
  preferences: NutritionPreferenceDTO;
  entries: readonly NutritionEntryDTO[];
}): Record<string, unknown> {
  return {
    target: targetPart(input.target),
    preferences: preferencesPart(input.preferences),
    loggedFood: loggedFoodPart(input.entries),
  };
}

/**
 * The state part of a Whole day key: target and preferences. A day plan is
 * composed against the FULL daily target from scratch and never reads the
 * log, so logging food doesn't make a generated day stale.
 */
export function planGenerateState(input: {
  target: NutritionTargetDTO | null;
  preferences: NutritionPreferenceDTO;
}): Record<string, unknown> {
  return {
    target: targetPart(input.target),
    preferences: preferencesPart(input.preferences),
  };
}

export type MealSuggestRequestOptions = {
  shape: string;
  occasion?: string;
  date: string;
  steer?: string;
  notWantedMeals?: unknown[];
};

/** One meal (`/nutrition/ai/meal-suggest`), with defaults applied. */
export function mealSuggestCacheKey(input: {
  body: MealSuggestRequestOptions;
  target: NutritionTargetDTO | null;
  preferences: NutritionPreferenceDTO;
  entries: readonly NutritionEntryDTO[];
}): MealprintCacheKey {
  const { body } = input;
  return buildKey("meal_suggest", body.date, mealSuggestState(input), {
    shape: body.shape,
    occasion: body.occasion ?? "on_plan",
    date: body.date,
    steer: body.steer ?? null,
    notWantedMeals: body.notWantedMeals ?? [],
  });
}

export type PlanGenerateRequestOptions = {
  planDate?: string;
  mealsPerDay?: number;
  effortLevel?: string;
  steer?: string;
  notWantedMeals?: unknown[];
  meals?: Array<{ name: string; logSlot: string }>;
};

/**
 * Whole day (`/nutrition/ai/plan-generate`). The day is `planDate`, or the
 * server's UTC day when an older phone leaves it out.
 */
export function planGenerateCacheKey(input: {
  body: PlanGenerateRequestOptions;
  target: NutritionTargetDTO | null;
  preferences: NutritionPreferenceDTO;
  now?: Date;
}): MealprintCacheKey {
  const { body } = input;
  const localDate =
    body.planDate ?? (input.now ?? new Date()).toISOString().slice(0, 10);
  return buildKey("plan_generate", localDate, planGenerateState(input), {
    planDate: body.planDate ?? null,
    mealsPerDay: body.mealsPerDay ?? null,
    effortLevel: body.effortLevel ?? null,
    steer: body.steer ?? null,
    notWantedMeals: body.notWantedMeals ?? [],
    meals: body.meals ?? null,
  });
}

/** The state hash for a kind and day, to check a stored result on reopen. */
export function stateHashFor(
  kind: MealprintCacheKind,
  localDate: string,
  state: Record<string, unknown>,
): string {
  return buildKey(kind, localDate, state, {}).stateHash;
}

/** The repository call the handlers need (a narrow seam for tests). */
export type MealprintResultCacheStore = {
  store(
    userId: string,
    input: {
      kind: MealprintCacheKind;
      inputHash: string;
      stateHash: string;
      localDate: string;
      request: Record<string, unknown>;
      result: Record<string, unknown>;
    },
  ): Promise<void>;
};

/**
 * How long a handler waits for the cache write before replying anyway
 * (Inspector Brad, #593). The model call already has the route budget minus
 * `POST_MODEL_RESERVE_MS`; an unbounded write after it could push a charged
 * answer past the gateway timeout. A second is plenty for one upsert and one
 * prune on the pooler.
 *
 * ⚠ A write slower than this is **usually lost**. Core is an async Lambda:
 * the runtime freezes the instance as soon as the handler's promise resolves,
 * so the unfinished upsert stops mid-flight. It resumes only if the same
 * instance serves another request before it's recycled, and by then the
 * pooler may have closed the socket. So reopening Mealprint then shows
 * nothing for that call. This is the accepted trade-off (a charged answer
 * that arrives beats a 504); each case is logged as
 * `event=write_abandoned` so a CloudWatch metric filter can count it.
 */
export const KEEP_RESULT_TIMEOUT_MS = 1_000;

/**
 * Keep a finished result so reopening Mealprint can show it. Best effort:
 * the person already has their answer, so a failed write is logged and never
 * fails the response. This runs before the response is sent, so a call the
 * person cancelled is still kept, provided the write finishes within
 * {@link KEEP_RESULT_TIMEOUT_MS}; a slower write is stopped waiting for,
 * logged as `event=write_abandoned`, and usually lost (see that constant).
 */
export async function keepResult(
  cache: MealprintResultCacheStore,
  userId: string,
  key: MealprintCacheKey,
  data: Record<string, unknown>,
): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const write = cache
    .store(userId, {
      kind: key.kind,
      inputHash: key.inputHash,
      stateHash: key.stateHash,
      localDate: key.localDate,
      request: key.request,
      result: data,
    })
    .then(
      () => "stored" as const,
      (error: unknown) => {
        console.error(
          `[mealprint-cache] write failed kind=${key.kind}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
        return "failed" as const;
      },
    );
  const outcome = await Promise.race([
    write,
    new Promise<"slow">((resolve) => {
      timer = setTimeout(() => resolve("slow"), KEEP_RESULT_TIMEOUT_MS);
    }),
  ]);
  clearTimeout(timer);
  if (outcome === "slow") {
    // Fixed event name + key=value fields: one CloudWatch metric filter
    // counts how often a kept result is probably lost.
    console.warn(
      `[mealprint-cache] event=write_abandoned kind=${key.kind} waited_ms=${KEEP_RESULT_TIMEOUT_MS} likely_lost=true`,
    );
  }
}
