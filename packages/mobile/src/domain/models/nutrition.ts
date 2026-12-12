/**
 * Nutrition (Fuel) domain models — M9.
 *
 * Pure types, no framework imports. These mirror the merged backend wire
 * shapes EXACTLY (camelCase; macros are `number` — the backend parses the
 * Drizzle `numeric` columns to numbers at its repository boundary, see
 * BACKEND_BRIEF § numeric note). The SST adapter passes payloads through
 * without field mapping.
 *
 * Spec: specs/13-nutrition-tracking/design.md
 *       specs/milestones/M9-nutrition/{FRONTEND_BRIEF,BACKEND_BRIEF}.md
 */

export type MealSlot = "breakfast" | "lunch" | "snack" | "dinner";

/** A food in the library (OFF-seeded, OFF-resolved, or the user's own custom). */
export type Food = {
  id: string;
  name: string;
  brand: string | null;
  barcode: string | null;
  /** Per-serving macros (kcal/protein/carbs/fat for one `servingSize`). */
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  servingSize: number;
  servingUnit: string;
  /**
   * Real pack serving (grams) from OFF `serving_quantity`; null when unknown
   * (user custom foods, or a pre-`serving_quantity` seeded row). Macros stay on
   * the `servingSize` basis — this is only the scan sheet's "Serving" tab
   * multiplier, so 1 serving means the real pack (e.g. 220 g) not a flat 100 g.
   */
  servingQuantity: number | null;
  /** `openfoodfacts` | `user` | `usda` | … — drives ODbL attribution on the FE. */
  source: string;
  createdBy: string | null;
};

/** A single logged food/recipe/meal/one-off entry in a meal slot. */
export type NutritionEntry = {
  id: string;
  userId: string;
  foodId: string | null;
  recipeId: string | null;
  mealId: string | null;
  mealSlot: MealSlot;
  servings: number;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  /** ISO timestamp. */
  loggedAt: string;
  loggedByUserId: string | null;
  aiEstimated: boolean;
  aiConfidence: number | null;
  /**
   * Client-supplied label for a one-off / AI-estimated entry (no food/recipe/
   * meal ref to resolve a name from). Null for referenced entries — their name
   * comes from the linked food/recipe/meal cache. See `entryDisplayLabel`.
   */
  customName: string | null;
  /**
   * Which of "Your meals" this entry was logged into (PER-132, Design D).
   * Optional and nullable: older cached days and entries logged by 1.2.0
   * carry none, and are shown under the default meal for their `mealSlot`
   * (`groupEntriesByUserMeal`).
   */
  userMealId?: string | null;
  /**
   * The referenced food / recipe / saved meal's name, resolved by the server
   * on day reads (`GET /nutrition/today`, `GET /nutrition/entries`). Lets a
   * row be named when this device never cached the item (logged before
   * PER-245, on another device, or from a coach plan). A cached name still
   * wins. Absent on one-offs, optimistic local entries and older servers.
   */
  refName?: string | null;
  /**
   * The referenced food's serving basis (`servingSize` + `servingUnit`), so
   * `servings` reads as "40 g" without the food cached. Food entries only.
   */
  refServingSize?: number | null;
  refServingUnit?: string | null;
};

/** The user's daily kcal/macro/water target (one row per user). */
export type NutritionTarget = {
  userId: string;
  dailyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  waterCups: number;
  preset: string | null;
  /** Non-null when a trainer set the target on the user's behalf (M8). */
  setByUserId: string | null;
  /** Trainer display name when `setByUserId` is non-null (cross-cuts § 1.5). */
  setByName: string | null;
  updatedAt: string | null;
};

/** Water progress for a day — `PATCH /nutrition/water/today` + `GET` shape. */
export type WaterToday = {
  cups: number;
  goal: number;
};

export type RecipeIngredient = {
  id: string;
  foodId: string | null;
  customName: string | null;
  quantity: number;
  unit: string;
  sortOrder: number;
  /**
   * The linked food, sent by `GET /recipes/:id` so the edit form can name and
   * re-total each ingredient. Absent on other reads and on older servers.
   */
  food?: Food | null;
};

export type Recipe = {
  id: string;
  userId: string;
  name: string;
  photoUrl: string | null;
  servings: number;
  instructions: string | null;
  source: string;
  sourceUrl: string | null;
  /** Server-materialised from the ingredients' linked foods; null until set. */
  totalKcal: number | null;
  totalProteinG: number | null;
  totalCarbsG: number | null;
  totalFatG: number | null;
  /** Populated on detail reads; the list endpoint omits ingredients. */
  ingredients: RecipeIngredient[];
};

/** The saved recipe behind a meal item; totals are for the whole recipe. */
export type MealItemRecipe = {
  id: string;
  name: string;
  servings: number;
  totalKcal: number | null;
  totalProteinG: number | null;
  totalCarbsG: number | null;
  totalFatG: number | null;
};

export type MealItem = {
  id: string;
  foodId: string | null;
  recipeId: string | null;
  servings: number;
  sortOrder: number;
  /**
   * PER-177: the item's food / recipe, sent only by `GET /meals/:id` so the
   * meal page can list every ingredient. Absent on list reads and on a meal
   * saved on this device (resolve from the food / recipe caches then).
   */
  food?: Food | null;
  recipe?: MealItemRecipe | null;
};

export type Meal = {
  id: string;
  userId: string;
  name: string;
  photoUrl: string | null;
  totalKcal: number;
  totalProteinG: number;
  totalCarbsG: number;
  totalFatG: number;
  items: MealItem[];
  /**
   * PER-197: how many foods the meal has. `GET /meals` sends no items, so
   * this is the count; absent from older servers.
   */
  itemCount?: number;
};

/** Per-day macro sum the Fuel ring + macro lines render. */
export type Consumed = {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  waterCups: number;
};

export type EntriesBySlot = Record<MealSlot, NutritionEntry[]>;

/**
 * `GET /nutrition/today` aggregate — everything the Fuel screen needs in one
 * round-trip. Cached whole in `cached_fuel_today` keyed by `(userId, date)`.
 */
export type FuelToday = {
  /** YYYY-MM-DD (user-local). */
  date: string;
  targets: NutritionTarget | null;
  consumed: Consumed;
  remainingKcal: number;
  entriesBySlot: EntriesBySlot;
};

/**
 * Reviewed pre-fill returned by `POST /recipes/import`, with extraction provenance.
 * Ingredients are free-text lines the
 * user maps to foods in the manual-create form.
 */
export type ImportedRecipe = {
  extractionMethod?: "structured" | "page" | "ai";
  name: string;
  servings: number | null;
  instructions: string | null;
  ingredients: string[];
  sourceUrl: string;
  /**
   * PER-SERVING macros scraped from the page's Schema.org `nutrition` block,
   * when present; `null` when the page had none. Recipe-import macros fix —
   * the create form multiplies this by `servings` to seed `providedTotals`.
   */
  nutrition: RecipeNutrition | null;
};

/** Per-serving macros scraped from a recipe page (`ImportedRecipe.nutrition`). */
export type RecipeNutrition = {
  kcal: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
};

// -- Write inputs (mirror the backend `t.Object` request bodies) --

export type LogEntryInput = {
  foodId?: string;
  recipeId?: string;
  mealId?: string;
  mealSlot: MealSlot;
  servings: number;
  /** Omitted for food/recipe/meal refs (server re-derives); required one-off. */
  kcal?: number;
  proteinG?: number;
  carbsG?: number;
  fatG?: number;
  /** Label for a one-off / AI entry (no ref). Persisted to `custom_name`. */
  customName?: string;
  /** True when the entry came from the AI photo / free-text estimate. */
  aiEstimated?: boolean;
  /** 0..1 — the AI's per-item confidence; only sent with `aiEstimated`. */
  aiConfidence?: number;
  /** ISO timestamp. */
  loggedAt: string;
  /**
   * PER-132: the user meal this entry goes into. Never a synthetic
   * `slot:` id (see `isSyntheticUserMealId`); a `local-…` id is allowed and is
   * swapped to the server id before the entry syncs.
   */
  userMealId?: string;
  /**
   * PER-133: the list meal plan (and plan meal) this entry was added from.
   * Server ids only; provenance, never macros.
   */
  sourcePlanId?: string;
  sourcePlanMealId?: string;
};

export type EditEntryInput = {
  mealSlot?: MealSlot;
  servings?: number;
  kcal?: number;
  proteinG?: number;
  carbsG?: number;
  fatG?: number;
};

export type SetTargetsInput = {
  dailyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  waterCups: number;
  preset?: string;
};

export type CreateFoodInput = {
  name: string;
  brand?: string;
  barcode?: string;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  servingSize: number;
  servingUnit: string;
};

export type RecipeIngredientInput = {
  foodId?: string;
  customName?: string;
  quantity: number;
  unit: string;
  sortOrder: number;
};

export type CreateRecipeInput = {
  name: string;
  photoUrl?: string;
  servings: number;
  instructions?: string;
  ingredients: RecipeIngredientInput[];
  /** `manual` (default server-side) | `url_import` | `ai_extracted`. */
  source?: string;
  sourceUrl?: string;
  /**
   * Whole-recipe macro totals supplied by the client (import scrape or the
   * whole-recipe AI estimate) rather than derived from linked ingredients.
   * When present the server stores it verbatim.
   */
  providedTotals?: {
    kcal: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
  };
};

export type MealItemInput = {
  foodId?: string;
  recipeId?: string;
  servings: number;
  sortOrder: number;
};

export type CreateMealInput = {
  name: string;
  photoUrl?: string;
  items: MealItemInput[];
};

/**
 * `PUT /recipes/:id` from the edit form: the whole recipe, the same body the
 * coach web sends. `ingredients` replaces the stored list; `instructions` is
 * always sent ("" clears the method). `providedTotals` as on create.
 */
export type UpdateRecipeInput = {
  name: string;
  servings: number;
  instructions: string;
  ingredients: RecipeIngredientInput[];
  providedTotals?: CreateRecipeInput["providedTotals"];
};

/** `PUT /meals/:id` from the edit form: name and the whole list of items. */
export type UpdateMealInput = {
  name: string;
  items: MealItemInput[];
};

/**
 * Result of an offline-aware barcode resolve. `cache-miss-offline` is the
 * typed signal the scan sheet renders as "not in cache — connect to fetch".
 */
export type ResolveBarcodeResult =
  | { status: "found"; food: Food }
  | { status: "not-found" }
  | { status: "cache-miss-offline" }
  | { status: "service-unavailable" };

// -- M9.5 Tier B: AI photo / free-text food estimation --
//
// Mirrors the backend `AiEstimate`/`AiFoodItem` shapes EXACTLY (camelCase;
// `application/nutrition/services/aiEstimation.ts`). Online-only — these
// never enter the sync queue (design.md § Revised 2026-07-03 › Mobile flow).

/** A single recognised food item from an AI photo/text estimate. */
export type AiFoodItem = {
  name: string;
  quantity: number;
  unit: string;
  estimatedGrams: number;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  /** 0..1 — the draft row reads "Likely" at 0.7 or more, else "Check this". */
  confidence: number;
  /** PER-174 (canvas N2b): where the item sits in the photo, as fractions
   * (0..1) of its width and height from the top-left. Photo estimates only;
   * absent when the AI couldn't place it. */
  box?: { x: number; y: number; width: number; height: number };
};

/** `POST /nutrition/ai/estimate` and `/nutrition/ai/estimate-text` response. */
export type AiEstimate = {
  foods: AiFoodItem[];
  overallConfidence: number;
  notes: string | null;
};

/** `POST /nutrition/ai/estimate` request body. */
export type EstimateFromPhotoInput = {
  imageBase64: string;
  mediaType: "image/jpeg" | "image/png";
  mealType?: MealSlot;
};

/** `POST /nutrition/ai/estimate-text` request body. */
export type EstimateFromTextInput = {
  description: string;
};

// -- Recipes AI (PR3): snap-photo recipe extraction + AI ingredient resolve --
//
// Mirrors the backend `ExtractedRecipe` shape EXACTLY (camelCase). Online-only
// — never queued (same posture as `estimateFromPhoto`/`estimateFromText`).

/** A single ingredient line the AI extracted from a recipe photo. */
export type ExtractedIngredient = {
  name: string;
  quantity: number | null;
  unit: string | null;
};

/** `POST /nutrition/ai/extract-recipe` response. */
export type ExtractedRecipe = {
  title: string;
  servings: number | null;
  timeMinutes: number | null;
  ingredients: ExtractedIngredient[];
  steps: string[];
  /** 0..1 overall extraction confidence. */
  confidence: number;
  notes: string | null;
};

/** `POST /nutrition/ai/extract-recipe` request body. */
export type ExtractRecipePhotoInput = {
  imageBase64: string;
  mediaType: "image/jpeg" | "image/png";
};

/** `POST /nutrition/ai/resolve-ingredient` request body. */
export type ResolveIngredientInput = {
  name: string;
};

/**
 * `POST /nutrition/ai/estimate-recipe` request body — the whole-recipe AI
 * estimate (as opposed to `resolveIngredient`'s single-ingredient resolve).
 * `ingredients` are free-text display lines (name, or "name · qty unit").
 */
export type EstimateRecipeInput = {
  name: string;
  ingredients: string[];
  servings?: number;
};

/** `POST /nutrition/ai/estimate-recipe` response — WHOLE-recipe totals. */
export type EstimatedRecipeMacros = {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  confidence: number;
};
