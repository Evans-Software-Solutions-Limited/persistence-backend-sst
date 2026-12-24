/**
 * Pure nutrition (Fuel) domain service — M9.
 *
 * No framework imports, no I/O, fully unit-testable without mocks. Covers:
 *  - consumed / remaining aggregation (Fuel ring + macro lines);
 *  - macro scaling for optimistic offline entry creation;
 *  - the Mifflin-St Jeor TDEE calculator powering the Targets editor
 *    (ported 1:1 from the design-source prototype `fuel-targets.jsx`);
 *  - the daily goal-hit band detector for the immediate in-app reward.
 *
 * Spec: specs/13-nutrition-tracking/design.md § Streak engine integration
 *       specs/milestones/M9-nutrition/FRONTEND_BRIEF.md § Domain service
 */
import type {
  AiFoodItem,
  Consumed,
  Food,
  FuelToday,
  MealSlot,
  NutritionEntry,
  NutritionTarget,
  Recipe,
} from "@/domain/models/nutrition";
import { currentLanguage, t } from "@persistence/i18n";
import { plainNumber } from "@/shared/utils/locale";
import { servingScaleFactor } from "./units";

export type MacroSum = {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
};

/** Sum the macros of a day's logged entries (water tracked separately). */
export function computeConsumed(entries: readonly NutritionEntry[]): MacroSum {
  return entries.reduce<MacroSum>(
    (acc, e) => ({
      kcal: acc.kcal + e.kcal,
      proteinG: acc.proteinG + e.proteinG,
      carbsG: acc.carbsG + e.carbsG,
      fatG: acc.fatG + e.fatG,
    }),
    { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
  );
}

/** Remaining kcal for the day — 0 when no target is set (mirrors the backend). */
export function computeRemaining(
  target: NutritionTarget | null,
  consumed: Pick<Consumed, "kcal">,
): number {
  if (!target) return 0;
  return target.dailyKcal - consumed.kcal;
}

/** Group entries into the four meal slots (stable, all slots present). */
export function groupBySlot(
  entries: readonly NutritionEntry[],
): Record<MealSlot, NutritionEntry[]> {
  const bySlot: Record<MealSlot, NutritionEntry[]> = {
    breakfast: [],
    lunch: [],
    snack: [],
    dinner: [],
  };
  for (const e of entries) bySlot[e.mealSlot].push(e);
  return bySlot;
}

/**
 * Per-serving food macros × servings. Used for optimistic entry creation
 * offline (the server re-derives the authoritative value on flush). Rounds to
 * whole numbers to match the screen's display + the server's integer-ish math.
 */
export function scaleFoodMacros(food: Food, servings: number): MacroSum {
  return {
    kcal: Math.round(food.kcal * servings),
    proteinG: Math.round(food.proteinG * servings),
    carbsG: Math.round(food.carbsG * servings),
    fatG: Math.round(food.fatG * servings),
  };
}

/**
 * Recipe macros scaled to `servings`. Recipe `total_*` are the totals for the
 * recipe's own `servings`, so one logged serving = total / recipe.servings.
 * A zero/absent recipe yield falls back to a divisor of 1 — MATCHING the
 * server's derivation in `nutritionEntriesCreateHandler` (`perServing =
 * recipe.servings > 0 ? recipe.servings : 1`), so the optimistic local total
 * equals what the server persists (no post-reconcile jump).
 */
export function scaleRecipeMacros(recipe: Recipe, servings: number): MacroSum {
  const per = servings / (recipe.servings > 0 ? recipe.servings : 1);
  return {
    kcal: Math.round((recipe.totalKcal ?? 0) * per),
    proteinG: Math.round((recipe.totalProteinG ?? 0) * per),
    carbsG: Math.round((recipe.totalCarbsG ?? 0) * per),
    fatG: Math.round((recipe.totalFatG ?? 0) * per),
  };
}

/**
 * Guarded per-serving divisor for a recipe/create-form whole-recipe macro
 * total — a non-positive or absent `servings` count is treated as a single
 * serving (so the whole total displays unchanged) rather than dividing by
 * zero. DISPLAY only: the recipe's stored `total_*` and a create-form's
 * `providedTotals` sent on save stay whole-recipe — only what's rendered on
 * screen (recipe detail, library cards, the create form's live macro total,
 * QuickAdd's saved-recipes list) is divided by this.
 */
export function perServingDivisor(servings: number | null): number {
  return servings !== null && servings > 0 ? servings : 1;
}

/** Flatten a day aggregate's slot buckets back into one entry list. */
export function flattenFuelEntries(fuel: FuelToday): NutritionEntry[] {
  return [
    ...fuel.entriesBySlot.breakfast,
    ...fuel.entriesBySlot.lunch,
    ...fuel.entriesBySlot.snack,
    ...fuel.entriesBySlot.dinner,
  ];
}

/**
 * Recompute a day aggregate from a (mutated) flat entry list — the client-side
 * recompute that lets an optimistic log/edit/delete update the Fuel ring with
 * no round-trip (FRONTEND_BRIEF § SQLite cache). Preserves date, targets, and
 * water (entries don't carry water); recomputes macros, remaining, and slots.
 */
export function recomputeFuelToday(
  fuel: FuelToday,
  entries: readonly NutritionEntry[],
): FuelToday {
  const macro = computeConsumed(entries);
  return {
    ...fuel,
    consumed: { ...macro, waterCups: fuel.consumed.waterCups },
    remainingKcal: computeRemaining(fuel.targets, macro),
    entriesBySlot: groupBySlot(entries),
  };
}

/** Apply an optimistic water set to a day aggregate (absolute cups, LWW). */
export function setFuelWater(fuel: FuelToday, cups: number): FuelToday {
  return {
    ...fuel,
    consumed: { ...fuel.consumed, waterCups: Math.max(0, Math.trunc(cups)) },
  };
}

/** Apply an optimistic target change to a day aggregate (recomputes remaining). */
export function setFuelTargets(
  fuel: FuelToday,
  target: NutritionTarget,
): FuelToday {
  return {
    ...fuel,
    targets: target,
    remainingKcal: computeRemaining(target, fuel.consumed),
  };
}

// ── TDEE calculator (ported 1:1 from `fuel-targets.jsx`) ─────────────────────

/**
 * Biological-sex input for the Mifflin-St Jeor BMR. `male`/`female` are the
 * equation's two coefficient sets; `other` (a user who declines the binary)
 * uses the midpoint constant so the calculator works for everyone — see
 * {@link bmrMifflinStJeor}. NULL (never set) is handled by the caller, which
 * prompts the user rather than guessing.
 */
export type Sex = "male" | "female" | "other";

export type TdeeProfile = {
  sex: Sex | null;
  /** Years. */
  age: number | null;
  heightCm: number | null;
  weightKg: number | null;
};

export type ActivityLevel = {
  id: "sedentary" | "light" | "moderate" | "very" | "athlete";
  label: string;
  /** TDEE multiplier applied to BMR. */
  mult: number;
  sub: string;
};

function activityLevel(id: ActivityLevel["id"], mult: number): ActivityLevel {
  return {
    id,
    mult,
    get label() {
      return t(`fuel:targets.activity.${id}.label`);
    },
    get sub() {
      return t(`fuel:targets.activity.${id}.sub`);
    },
  };
}

/** The five activity levels + multipliers from the prototype. */
export const ACTIVITY_LEVELS: readonly ActivityLevel[] = [
  activityLevel("sedentary", 1.2),
  activityLevel("light", 1.375),
  activityLevel("moderate", 1.55),
  activityLevel("very", 1.725),
  activityLevel("athlete", 1.9),
];

export const DEFAULT_ACTIVITY_ID: ActivityLevel["id"] = "moderate";

export function activityMultiplier(id: ActivityLevel["id"]): number {
  return ACTIVITY_LEVELS.find((a) => a.id === id)?.mult ?? 1.55;
}

/**
 * Mifflin-St Jeor BMR. Returns null when any input is missing/non-finite so
 * the Targets editor can prompt the user to complete their profile rather than
 * render a NaN target.
 */
export function bmrMifflinStJeor(profile: TdeeProfile): number | null {
  const { sex, age, heightCm, weightKg } = profile;
  if (
    sex === null ||
    age === null ||
    heightCm === null ||
    weightKg === null ||
    !Number.isFinite(age) ||
    !Number.isFinite(heightCm) ||
    !Number.isFinite(weightKg)
  ) {
    return null;
  }
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age;
  // Mifflin-St Jeor sex constant: male +5, female -161. `other` uses the
  // midpoint (-78) — a documented neutral baseline so users who decline the
  // binary still get a usable target rather than being blocked or defaulted to
  // one sex. (-78 = (5 + -161) / 2.)
  const sexConstant = sex === "female" ? -161 : sex === "other" ? -78 : 5;
  return base + sexConstant;
}

/** TDEE = BMR × activity multiplier. Null-propagating. */
export function tdee(bmr: number | null, multiplier: number): number | null {
  if (bmr === null) return null;
  return bmr * multiplier;
}

/**
 * Goal-slider → kcal delta fraction. `goal` ∈ [-1, 1] (cut ↔ bulk). Surplus
 * side scales gentler than the deficit side, exactly as the prototype.
 */
export function goalDelta(goal: number): number {
  return goal >= 0 ? goal * 0.2 : goal * 0.25;
}

/** Goal-adjusted daily kcal, rounded to the nearest 10 (prototype parity). */
export function goalAdjustedKcal(
  tdeeValue: number | null,
  goal: number,
): number | null {
  if (tdeeValue === null) return null;
  return Math.round((tdeeValue * (1 + goalDelta(goal))) / 10) * 10;
}

export type MacroSplit = {
  /** [protein%, carbs%, fat%] — sums to ~100. */
  proteinPct: number;
  carbsPct: number;
  fatPct: number;
};

/** Recommended P/C/F split for a goal-slider value (prototype parity). */
export function recommendedSplit(goal: number): MacroSplit {
  if (goal <= -0.5) return { proteinPct: 40, carbsPct: 35, fatPct: 25 };
  if (goal < 0) return { proteinPct: 35, carbsPct: 40, fatPct: 25 };
  if (goal < 0.5) return { proteinPct: 30, carbsPct: 45, fatPct: 25 };
  return { proteinPct: 25, carbsPct: 50, fatPct: 25 };
}

/**
 * Convert a kcal target + macro split into gram targets. Protein/carbs at
 * 4 kcal/g, fat at 9 kcal/g (prototype parity, rounded).
 */
export function macrosFromKcal(
  kcal: number,
  split: MacroSplit,
): { proteinG: number; carbsG: number; fatG: number } {
  return {
    proteinG: Math.round((kcal * (split.proteinPct / 100)) / 4),
    carbsG: Math.round((kcal * (split.carbsPct / 100)) / 4),
    fatG: Math.round((kcal * (split.fatPct / 100)) / 9),
  };
}

export type GoalTone = "ember" | "primary" | "success" | "gold";
export type GoalLabel = { name: string; sub: string; tone: GoalTone };

type GoalId =
  | "aggressiveCut"
  | "cut"
  | "maintain"
  | "leanBulk"
  | "aggressiveBulk";

/** Read on access, so a memoised preview follows a change of language. */
function goalText(id: GoalId, tone: GoalTone): GoalLabel {
  return {
    get name() {
      return t(`fuel:targets.goal.${id}.name`);
    },
    get sub() {
      return t(`fuel:targets.goal.${id}.sub`);
    },
    tone,
  };
}

/** Human label + tone for a goal-slider value (prototype parity). */
export function goalLabel(goal: number): GoalLabel {
  if (goal <= -0.75) return goalText("aggressiveCut", "ember");
  if (goal <= -0.25) return goalText("cut", "primary");
  if (goal < 0.25) return goalText("maintain", "success");
  if (goal <= 0.75) return goalText("leanBulk", "gold");
  return goalText("aggressiveBulk", "gold");
}

// ── Macro-editor preset resolution ─────────────────────────────────────────
//
// Prototype parity (`fuel-targets.jsx`'s `MacroEditor`): 5 chips —
// Recommended/High protein/Balanced/Low carb/Custom. "Recommended" is
// dynamic (tracks the goal slider via {@link recommendedSplit}); the other 3
// are fixed ratios. Revised 2026-07-01: an earlier pass replaced this with a
// goal-slider-shaped 4-preset set (Maintain/Cut/Bulk/Custom) per a read of
// `design.md § Risks` — on review that reading conflated two independent
// prototype controls: the goal slider (cut↔bulk, calorie deficit/surplus,
// labelled via {@link goalLabel}) and the macro-balance chips (protein/carb/
// fat RATIO, independent of the goal slider). `design.md § Risks`'s "no
// auto-rebalance" directive is about slider-DRAG behaviour within Custom
// mode, not preset naming/count — it still applies: dragging a slider in
// Custom mode only moves that one macro, no proportional rebalancing of the
// others, and the sum-≠-100% warning chip still gates Save. Restored to the
// prototype's 5-chip set per explicit user correction.

export type MacroPresetMode =
  | "recommended"
  | "high_protein"
  | "balanced"
  | "low_carb"
  | "custom";

type FixedMacroPreset = {
  id: Exclude<MacroPresetMode, "custom" | "recommended">;
  label: string;
  split: MacroSplit;
};

/** The 3 fixed preset shortcuts (prototype parity). Goal-independent — they
 * set a macro RATIO, not a calorie target (that's the separate goal slider).
 * "Recommended" isn't listed here since its split is dynamic — see
 * {@link presetSplit}. */
export const MACRO_PRESETS: readonly FixedMacroPreset[] = [
  {
    id: "high_protein",
    get label() {
      return t("fuel:targets.preset.highProtein");
    },
    split: { proteinPct: 40, carbsPct: 30, fatPct: 30 },
  },
  {
    id: "balanced",
    get label() {
      return t("fuel:targets.preset.balanced");
    },
    split: { proteinPct: 30, carbsPct: 40, fatPct: 30 },
  },
  {
    id: "low_carb",
    get label() {
      return t("fuel:targets.preset.lowCarb");
    },
    split: { proteinPct: 35, carbsPct: 20, fatPct: 45 },
  },
];

/**
 * Resolve a non-'custom' macro mode's percentage split. "Recommended"
 * depends on the current goal-slider value (prototype parity); the other 3
 * fixed presets ignore `goal` entirely.
 */
export function presetSplit(
  mode: Exclude<MacroPresetMode, "custom">,
  goal: number,
): MacroSplit {
  if (mode === "recommended") return recommendedSplit(goal);
  return (
    MACRO_PRESETS.find((p) => p.id === mode)?.split ?? recommendedSplit(goal)
  );
}

/**
 * True when the three percentages sum to exactly 100. The 3 fixed presets
 * always do (by construction); only 'custom' mode's independently-dragged
 * sliders can drift — this is the single source of truth for the "sum ≠
 * 100%" warning chip (design.md § Risks) and for gating Save.
 */
export function macroSplitSumsTo100(split: MacroSplit): boolean {
  return split.proteinPct + split.carbsPct + split.fatPct === 100;
}

// ── Fuel Targets editor: single derived-preview computation ────────────────

export type FuelTargetsPreview = {
  bmr: number | null;
  tdee: number | null;
  /** Goal-adjusted daily kcal, rounded to the nearest 10. Null when the
   * profile is incomplete (missing sex/age/height/weight). */
  kcal: number | null;
  goalLabel: GoalLabel;
  macroSplit: MacroSplit;
  macroGrams: { proteinG: number; carbsG: number; fatG: number } | null;
};

/**
 * The Targets editor's entire live-preview computation, as one pure
 * function of its inputs — the container calls this on every slider/chip
 * change (via `useMemo`) rather than re-deriving bmr/tdee/kcal/macros
 * piecemeal, so the whole preview is independently unit-testable without
 * mounting React.
 */
export function computeFuelTargetsPreview(
  profile: TdeeProfile,
  activityId: ActivityLevel["id"],
  goal: number,
  macroMode: MacroPresetMode,
  customSplit: MacroSplit,
): FuelTargetsPreview {
  const bmr = bmrMifflinStJeor(profile);
  const tdeeValue = tdee(bmr, activityMultiplier(activityId));
  const kcal = goalAdjustedKcal(tdeeValue, goal);
  const macroSplit =
    macroMode === "custom" ? customSplit : presetSplit(macroMode, goal);
  const macroGrams = kcal === null ? null : macrosFromKcal(kcal, macroSplit);
  return {
    bmr,
    tdee: tdeeValue,
    kcal,
    goalLabel: goalLabel(goal),
    macroSplit,
    macroGrams,
  };
}

// ── Fuel Targets editor: manual calorie mode ────────────────────────────────

/**
 * How the daily-kcal target is sourced in the Targets editor: derived from
 * the TDEE calculator ("calculated") or typed directly by the user
 * ("manual"). Manual mode exists for users who already know their number
 * (from a coach, another app, or preference) and for profiles too incomplete
 * for Mifflin-St Jeor — the macro split applies identically in both modes.
 */
export type CalorieMode = "calculated" | "manual";

/** Sanity bounds for a manually-entered daily kcal target. */
export const MANUAL_KCAL_MIN = 500;
export const MANUAL_KCAL_MAX = 10000;

export function manualKcalInRange(kcal: number | null): kcal is number {
  return kcal !== null && kcal >= MANUAL_KCAL_MIN && kcal <= MANUAL_KCAL_MAX;
}

/**
 * Manual-mode counterpart to `computeFuelTargetsPreview`: the user's typed
 * kcal replaces the TDEE-derived number (bmr/tdee stay null — nothing was
 * calculated), while the macro split works exactly as in calculated mode.
 * An out-of-range/absent kcal yields `kcal: null`, which the presenter
 * already treats as "can't save" — same contract as an incomplete profile.
 */
export function computeManualFuelTargetsPreview(
  manualKcal: number | null,
  goal: number,
  macroMode: MacroPresetMode,
  customSplit: MacroSplit,
): FuelTargetsPreview {
  const kcal = manualKcalInRange(manualKcal) ? Math.round(manualKcal) : null;
  const macroSplit =
    macroMode === "custom" ? customSplit : presetSplit(macroMode, goal);
  const macroGrams = kcal === null ? null : macrosFromKcal(kcal, macroSplit);
  return {
    bmr: null,
    tdee: null,
    kcal,
    goalLabel: goalLabel(goal),
    macroSplit,
    macroGrams,
  };
}

// ── Daily goal-hit detection (immediate in-app reward) ───────────────────────

/** True when `value` is within ±`tol` (fraction) of `target` (target > 0). */
export function withinBand(value: number, target: number, tol = 0.1): boolean {
  if (target <= 0) return false;
  const lo = target * (1 - tol);
  const hi = target * (1 + tol);
  return value >= lo && value <= hi;
}

export type GoalHit = {
  kcal: boolean;
  protein: boolean;
  carbs: boolean;
  fat: boolean;
  /** All four within band — the strongest celebration trigger. */
  all: boolean;
};

/**
 * Per-metric goal-hit verdict for the day. Powers the optimistic celebration
 * the moment a just-logged entry brings the total into the target band — the
 * durable streak is still the cron's job (FRONTEND_BRIEF § Immediate reward).
 */
export function detectDailyGoalHit(
  consumed: Pick<Consumed, "kcal" | "proteinG" | "carbsG" | "fatG">,
  target: NutritionTarget | null,
  tol = 0.1,
): GoalHit {
  if (!target) {
    return {
      kcal: false,
      protein: false,
      carbs: false,
      fat: false,
      all: false,
    };
  }
  const kcal = withinBand(consumed.kcal, target.dailyKcal, tol);
  const protein = withinBand(consumed.proteinG, target.proteinG, tol);
  const carbs = withinBand(consumed.carbsG, target.carbsG, tol);
  const fat = withinBand(consumed.fatG, target.fatG, tol);
  return { kcal, protein, carbs, fat, all: kcal && protein && carbs && fat };
}

// ── Fuel-screen view-model helpers (pure) ────────────────────────────────────

/** The four meal slots, in render order, with display labels. */
export const MEAL_SLOTS: readonly { slot: MealSlot; label: string }[] = (
  ["breakfast", "lunch", "snack", "dinner"] as const
).map((slot) => ({
  slot,
  get label() {
    return t(`fuel:slot.${slot}`);
  },
}));

/**
 * Hero-ring fill fraction: CONSUMED toward target (0..1, clamped). The ring
 * fills as the user eats toward their goal; the centre shows REMAINING. No
 * target (or non-positive) → 0 so the ring renders empty rather than NaN.
 */
export function heroRingPct(
  target: NutritionTarget | null,
  consumed: Pick<Consumed, "kcal">,
): number {
  if (!target || target.dailyKcal <= 0) return 0;
  return Math.min(1, Math.max(0, consumed.kcal / target.dailyKcal));
}

/** Per-macro fill fraction (consumed/target, clamped 0..1). */
export function macroPct(value: number, target: number): number {
  if (target <= 0) return 0;
  return Math.min(1, Math.max(0, value / target));
}

/**
 * Name lookups the container builds from the local caches (foods/recipes/meals)
 * so the meal-log rows render a label — the backend `/nutrition/today` aggregate
 * returns bare entries with no denormalised name (see FRONTEND_BRIEF contract
 * note). Each resolver returns `undefined` on a miss.
 */
export type EntryNameLookups = {
  food: (id: string) => string | undefined;
  recipe: (id: string) => string | undefined;
  meal: (id: string) => string | undefined;
};

/**
 * Resolve a human label for a logged entry from the local name caches, with a
 * graceful fallback chain: cached referenced item name → the server-resolved
 * `refName` (day reads name the referenced item, so a row the device never
 * cached still reads right) → the entry's own `customName` →
 * typed fallback when neither is available → "Quick entry" for a macro-only
 * one-off. Pure.
 *
 * ⚠ **`customName` is consulted on the REF paths too, not just the one-off path**
 * (changed for spec-26 T-1.5). It used to be reachable only when there was no
 * `foodId`/`recipeId`/`mealId`, so an entry that referenced a food the device had
 * never cached rendered as the literal "Logged food" even when it carried a
 * perfectly good name.
 *
 * That is not a hypothetical: Mealprint logs a suggestion against the CURATED
 * catalogue row it composed from, and `cached_foods` only ever holds foods this
 * device searched for or scanned — so the miss is the normal case there, and every
 * Mealprint row in the meal log would have read "Logged food". The lookup still
 * wins when it hits (the cache is the fresher name), so this is inert for every
 * pre-existing flow: none of them set `customName` alongside a reference.
 */
export function entryShownLabel(
  entry: NamedEntry,
  lookups: EntryNameLookups,
): string {
  return entryName(entry, lookups, {
    food: t("fuel:diary.entry.loggedFood"),
    recipe: t("fuel:diary.entry.recipe"),
    meal: t("fuel:diary.entry.meal"),
    quick: t("fuel:diary.entry.quickEntry"),
  });
}

/** `entryShownLabel` for a name that is saved or sent: always English. */
export function entryDisplayLabel(
  entry: NamedEntry,
  lookups: EntryNameLookups,
): string {
  return entryName(entry, lookups, {
    food: "Logged food",
    recipe: "Recipe",
    meal: "Meal",
    quick: "Quick entry",
  });
}

type NamedEntry = Pick<
  NutritionEntry,
  "foodId" | "recipeId" | "mealId" | "customName" | "refName"
>;

function entryName(
  entry: NamedEntry,
  lookups: EntryNameLookups,
  words: { food: string; recipe: string; meal: string; quick: string },
): string {
  const fallback =
    nonBlank(entry.refName) ?? nonBlank(entry.customName) ?? undefined;
  if (entry.foodId) return lookups.food(entry.foodId) ?? fallback ?? words.food;
  if (entry.recipeId)
    return lookups.recipe(entry.recipeId) ?? fallback ?? words.recipe;
  if (entry.mealId) return lookups.meal(entry.mealId) ?? fallback ?? words.meal;
  // One-off / AI entry: the persisted label (e.g. the AI's item name) beats the
  // generic "Quick entry" fallback.
  return fallback ?? words.quick;
}

/** The trimmed text, or null when it is missing or blank. */
function nonBlank(text: string | null | undefined): string | null {
  const trimmed = text?.trim();
  return trimmed ? trimmed : null;
}

// ── Portion picker (Scan/Quick-add sheets, fuel-sheets.jsx PortionStepper) ───

/** Portion entry mode in the Scan sheet (fuel-sheets.jsx ScanSheet). */
export type PortionMode = "serving" | "grams" | "cups";

/** 1 cup ≈ 245 g (the prototype's cup→gram reference). */
export const GRAMS_PER_CUP = 245;

/**
 * Convert a portion (mode + value) into a multiple of the food's serving — the
 * value `scaleFoodMacros` / the logged `servings` expects. A food's per-serving
 * macros cover `food.servingSize` grams, so:
 *   serving → value × (realServing / servingSize)
 *   grams   → grams / servingSize
 *   cups    → (cups × 245) / servingSize
 * where `realServing` = `servingQuantity` (the pack serving OFF reports, e.g.
 * 220 g) when present, else `servingSize` itself. So for an OFF food (macros
 * per-100 g, servingQuantity 220) one "Serving" is 220 g = 2.2 × the per-100 g
 * macros — not a flat 100 g. When `servingQuantity` is null (custom foods, or a
 * pre-`serving_quantity` seeded row) the serving falls back to `servingSize`,
 * i.e. the pre-existing behaviour (value servings directly).
 * When `servingSize` is missing/0 (permitted by the model; common in raw OFF
 * data) grams/cups fall back to a **100 g basis** — i.e. the macros are treated
 * as per-100 g (OFF's default reference) rather than per-1 g, which would
 * otherwise over-count by ~100×.
 */
export function portionToServings(
  food: Pick<Food, "servingSize" | "servingQuantity">,
  mode: PortionMode,
  value: number,
): number {
  const size = food.servingSize > 0 ? food.servingSize : 100;
  if (mode === "serving") {
    const realServing =
      food.servingQuantity && food.servingQuantity > 0
        ? food.servingQuantity
        : size;
    return (value * realServing) / size;
  }
  const grams = mode === "cups" ? value * GRAMS_PER_CUP : value;
  return grams / size;
}

/** A food's own serving, as a search / history row shows it (PER-100). */
export type FoodOwnServing = {
  /** How many of the food's macro bases (`servingSize`) one own serving is —
   * the value `scaleFoodMacros` / a logged `servings` expects for 1 serving. */
  multiplier: number;
  /** "1 serving (174 g)", "1 slice", or "per 100 g". */
  label: string;
  /** True when the food has no serving of its own and is shown per 100 g/ml. */
  per100: boolean;
};

const fmtAmount = (n: number) => plainNumber(Math.round(n * 10) / 10);

/**
 * The serving a food row is shown and logged in (PER-100): the real pack
 * serving (OFF `serving_quantity`) when known, else the food's own serving
 * when it isn't the bare 100 g/ml basis; only a food with no serving at all
 * falls back to "per 100 g". Open Food Facts rows keep macros per 100 g with
 * the pack serving in `servingQuantity`, so without this every OFF result read
 * per 100 g.
 */
export function foodOwnServing(
  food: Pick<Food, "servingSize" | "servingUnit" | "servingQuantity">,
): FoodOwnServing {
  const size = food.servingSize > 0 ? food.servingSize : 100;
  const massOrVolume = isPer100Unit(food.servingUnit);
  const unit = massOrVolume ? food.servingUnit.trim().toLowerCase() : "g";
  // `servingQuantity` is a gram figure, so it only rescales a g/ml basis.
  if (massOrVolume && food.servingQuantity && food.servingQuantity > 0) {
    return {
      multiplier: food.servingQuantity / size,
      label: oneServing(food.servingQuantity, unit),
      per100: false,
    };
  }
  if (!(food.servingSize > 0) || (massOrVolume && size === 100)) {
    const label = t("fuel:diary.serving.per100", { unit });
    return { multiplier: 1, label, per100: true };
  }
  return {
    multiplier: 1,
    label: massOrVolume
      ? oneServing(size, unit)
      : (translatedUnitCount(size, food.servingUnit.trim()) ??
        `${fmtAmount(size)} ${food.servingUnit.trim()}`),
    per100: false,
  };
}

/**
 * "2 Portionen", "2 Scheibe": a counted unit in the app's language, or null in
 * English, where the caller adds its own plural. "serving" and "portion" are
 * the app's own words, so they are translated. Any other unit is food data and
 * stays as stored: an English "s" would be wrong on a German word.
 */
export function translatedUnitCount(n: number, unit: string): string | null {
  if (currentLanguage() === "en") return null;
  const number = plainNumber(n);
  const own = /^(serving|portion)(s|en)?$/i.test(unit.trim());
  return own
    ? t("fuel:count.portions", { count: n, number })
    : `${number} ${unit}`;
}

function oneServing(amount: number, unit: string): string {
  return t("fuel:diary.serving.one", { amount: fmtAmount(amount), unit });
}

/** True for the gram / millilitre bases a "per 100" reference makes sense for. */
export function isPer100Unit(unit: string | null | undefined): boolean {
  const u = (unit ?? "").trim().toLowerCase();
  return u === "g" || u === "ml";
}

/**
 * A food's macros per 100 g (or 100 ml) — the label-style reference line on the
 * scan card (PER-95). Unrounded; the presenter formats. Null when the food's
 * basis isn't grams/ml or has no positive size, so a "per 100 g" figure is
 * never invented for a count-based food.
 */
export function per100Macros(
  food: Pick<
    Food,
    "kcal" | "proteinG" | "carbsG" | "fatG" | "servingSize" | "servingUnit"
  >,
): MacroSum | null {
  if (!isPer100Unit(food.servingUnit) || !(food.servingSize > 0)) return null;
  const k = 100 / food.servingSize;
  return {
    kcal: food.kcal * k,
    proteinG: food.proteinG * k,
    carbsG: food.carbsG * k,
    fatG: food.fatG * k,
  };
}

// ── AI estimate item rescaling (Snap / free-text draft card) ────────────────

/**
 * Rescale an AI-recognised item's kcal/macros when the user edits its serving
 * grams in the confirm draft card (specs/13-nutrition-tracking/design.md
 * § Revised 2026-07-03 › Mobile flow: "serving edits recompute totals").
 * Linear scale by the grams ratio — the model's own numbers are the only
 * source of truth (no automated foods-table grounding, eval-locked), so
 * there's no per-gram reference to re-derive from; we simply scale the whole
 * item proportionally. Guards a zero/absent original gram figure (→ item
 * unchanged except the new gram figure, avoiding a divide-by-zero blowup).
 */
export function rescaleAiFoodItem(
  item: AiFoodItem,
  newGrams: number,
): AiFoodItem {
  if (item.estimatedGrams <= 0 || newGrams < 0) {
    return { ...item, estimatedGrams: Math.max(0, newGrams) };
  }
  const ratio = newGrams / item.estimatedGrams;
  return {
    ...item,
    estimatedGrams: newGrams,
    quantity: +(item.quantity * ratio).toFixed(2),
    kcal: Math.round(item.kcal * ratio),
    proteinG: Math.round(item.proteinG * ratio),
    carbsG: Math.round(item.carbsG * ratio),
    fatG: Math.round(item.fatG * ratio),
  };
}

/** Sum kcal across the KEPT (`on: true`) items in an AI draft-card list. */
export function sumKeptAiItemsKcal(
  items: readonly { kcal: number; on: boolean }[],
): number {
  return items.filter((i) => i.on).reduce((sum, i) => sum + i.kcal, 0);
}

// ── Recipes & Meals library (M9 PR1 — no-AI slice) ──────────────────────────

/**
 * The meal slot a fresh "Log to today" action should default to, keyed off
 * the local wall-clock hour (prototype parity — recipes.jsx has no slot
 * picker on the detail screen's Log button, so it needs a sensible implicit
 * default). Boundaries: breakfast < 11:00, lunch < 15:00, snack < 17:00,
 * else dinner.
 */
export function defaultMealSlot(date: Date): MealSlot {
  const hour = date.getHours();
  if (hour < 11) return "breakfast";
  if (hour < 15) return "lunch";
  if (hour < 17) return "snack";
  return "dinner";
}

// ── Recipes AI (PR3) — create-form live macro total ─────────────────────────

/** A create-recipe form ingredient row, as far as the macro total cares. */
export type RecipeDraftIngredientRow = {
  foodId: string | null;
  /** Absolute amount in the row's own unit (grams, ml, …); null = unset. */
  quantity: number | null;
  /** The row's own unit (e.g. "g", "kg", "cups"); null/empty = unitless. */
  unit: string | null;
};

/**
 * Client-side live macro total for the create-recipe form (`recipe-create`
 * route): sum of each LINKED row's food macros × `servingScaleFactor` (mass-
 * unit-aware scaling — see `./units`, which converts kg/oz/lb against a
 * gram-based food serving exactly rather than naively dividing quantity by
 * servingSize). Unlinked rows (no `foodId`) and rows with a null/non-positive
 * quantity contribute 0 — the presenter renders a "no macros" hint for those
 * rather than silently omitting them from the total.
 *
 * This REPLACES the prototype's fictional "auto-estimate macros" AI toggle:
 * a recipe's macros are either derived from its linked foods (this function)
 * or, when ingredients aren't linked, the whole-recipe AI estimate
 * (`useEstimateRecipe`) / an imported page's scraped totals — both surfaced
 * via `providedTotals` on the create form, bypassing this function entirely.
 * Pure; no rounding until the final sum (avoids compounding per-row rounding
 * error).
 */
export function computeRecipeDraftMacros(
  rows: readonly RecipeDraftIngredientRow[],
  getFood: (foodId: string) => Food | null | undefined,
): MacroSum {
  const raw = rows.reduce<MacroSum>(
    (acc, row) => {
      if (!row.foodId || row.quantity === null || row.quantity <= 0) {
        return acc;
      }
      const food = getFood(row.foodId);
      if (!food) return acc;
      const factor = servingScaleFactor(
        row.quantity,
        row.unit,
        food.servingSize,
        food.servingUnit,
      );
      return {
        kcal: acc.kcal + food.kcal * factor,
        proteinG: acc.proteinG + food.proteinG * factor,
        carbsG: acc.carbsG + food.carbsG * factor,
        fatG: acc.fatG + food.fatG * factor,
      };
    },
    { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
  );
  return {
    kcal: Math.round(raw.kcal),
    proteinG: Math.round(raw.proteinG),
    carbsG: Math.round(raw.carbsG),
    fatG: Math.round(raw.fatG),
  };
}
