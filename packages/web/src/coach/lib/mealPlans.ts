import { t } from "@persistence/i18n";
import { displayLocale, plainNumber } from "@/lib/locale";
import type {
  ClientPlanAssignment,
  ClientTarget,
  CoachRecipe,
  CoachSavedMeal,
  FoodResult,
  LibraryPlan,
  LogSlot,
  Macros,
  PlanInput,
  PlanItem,
} from "../api/types";

/**
 * Coach meal plans (PER-135, canvas C1 / C3.2). Pure helpers, so the screens'
 * numbers and copy are tested without a browser.
 *
 * Product rules (Brad, 17 Nov): a plan is a list of meals for ideas. It has no
 * target of its own and no dates or weekdays. The wheel and the Target ·
 * Planned · To plan strip compare its totals with the client's own target.
 */

/** The server's caps (`MAX_PLAN_MEALS`, `MAX_ITEMS_PER_MEAL`, `MAX_ITEM_SERVINGS`). */
export const PLAN_MEALS_MAX = 20;
export const PLAN_ITEMS_PER_MEAL_MAX = 50;
export const PORTION_STEP = 0.25;
export const PORTION_MIN = 0.25;
export const PORTION_MAX = 100;
/** Within this many kcal of the target counts as on target (C3 strip). */
export const ON_TARGET_KCAL = 100;

export const editedElsewhere = () =>
  t("webCoachTools:mealPlans.editedElsewhere");

const ZERO: Macros = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };

/** "2,476" */
export function kcalText(n: number): string {
  return Math.round(n).toLocaleString(displayLocale("en-GB"));
}

/** "186P 294C 63F" */
export function macroLine(m: Macros): string {
  return t("webCoachTools:mealPlans.macroLine", {
    protein: Math.round(m.proteinG),
    carbs: Math.round(m.carbsG),
    fat: Math.round(m.fatG),
  });
}

const mealCount = (count: number) =>
  t("webCoachTools:mealPlans.meals", { count });

/** C2 library row: "5 meals · 186P 294C 63F". */
export function planSubline(plan: Pick<LibraryPlan, "meals" | "totals">) {
  return `${mealCount(plan.meals.length)} · ${macroLine(plan.totals)}`;
}

/** C3.2 row: "5 meals · 2,476 kcal · 186P 294C 63F". */
export function planDetailLine(plan: Pick<LibraryPlan, "meals" | "totals">) {
  return t("webCoachTools:mealPlans.detail", {
    meals: mealCount(plan.meals.length),
    kcal: kcalText(plan.totals.kcal),
    macros: macroLine(plan.totals),
  });
}

/**
 * PER-155 (Brad, 29 Nov): a plan with the client reads "Assigned", never
 * when it was sent or whether it was opened.
 */
export const assignedLabel = () => t("webCoachTools:mealPlans.assigned");

/**
 * C3.2 / C1b status pill: what the client has done with the plan.
 * `tone` picks the pill colour (ok = green, warn = amber, idle = grey).
 */
export function assignmentStatus(
  a: Pick<ClientPlanAssignment, "status" | "usedDays"> &
    Partial<Pick<ClientPlanAssignment, "sentAt" | "openedAt">>,
  clientFirst: string,
  now?: Date,
): { text: string; tone: "ok" | "warn" | "idle" } {
  if (a.status === "added") {
    return {
      text:
        a.usedDays > 0
          ? t("webCoachTools:mealPlans.inPlansUsed", {
              name: clientFirst,
              count: a.usedDays,
            })
          : t("webCoachTools:mealPlans.inPlans", { name: clientFirst }),
      tone: "ok",
    };
  }
  if (a.status === "dismissed") {
    return {
      text: t("webCoachTools:mealPlans.choseNotNow", { name: clientFirst }),
      tone: "idle",
    };
  }
  // PER-205 (C3.2a, reverses PER-155 on the client Nutrition tab): "Sent 2
  // days ago · not opened". With no `now` (other screens) it still reads
  // Assigned. "· not opened" / "· opened" only when the server tracks opens.
  if (!now || !a.sentAt) return { text: assignedLabel(), tone: "warn" };
  const days = daysSince(a.sentAt, now);
  const sent =
    days === 0
      ? t("webCoachTools:mealPlans.sentToday")
      : days === 1
        ? t("webCoachTools:mealPlans.sentYesterday")
        : t("webCoachTools:mealPlans.sentDaysAgo", { count: days });
  const opened =
    a.openedAt === null
      ? t("webCoachTools:mealPlans.notOpened")
      : a.openedAt
        ? t("webCoachTools:mealPlans.opened")
        : null;
  return { text: opened ? `${sent} · ${opened}` : sent, tone: "warn" };
}

/** "today", "yesterday", "2 days ago": calendar days in the viewer's zone. */
export function sentAgo(sentAt: string, now: Date): string {
  const days = daysSince(sentAt, now);
  if (days === 0) return t("webCoachTools:mealPlans.today");
  if (days === 1) return t("webCoachTools:mealPlans.yesterday");
  return t("webCoachTools:mealPlans.daysAgo", { count: days });
}

function daysSince(sentAt: string, now: Date): number {
  const sent = new Date(sentAt);
  const day = (d: Date) =>
    Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;
  return Math.max(0, Math.round(day(now) - day(sent)));
}

/** "Plan meals logged this week: 19" across the client's plans. */
export function loggedThisWeek(assignments: ClientPlanAssignment[]): number {
  return assignments.reduce((n, a) => n + a.loggedThisWeek, 0);
}

/** C3.2 calorie adherence (PER-114): "5 of 7 days on target · 1 not logged". */
export function calorieLine(c: {
  daysOnTarget: number;
  daysCounted: number;
  daysNotLogged: number;
}): string | null {
  if (c.daysCounted === 0) return null;
  const base = t("webCoachTools:mealPlans.daysOnTarget", {
    onTarget: c.daysOnTarget,
    count: c.daysCounted,
  });
  return c.daysNotLogged > 0
    ? `${base} · ${t("webCoachTools:mealPlans.daysNotLogged", { count: c.daysNotLogged })}`
    : base;
}

// ─── The editor's form model ──────────────────────────────────────────────────

export type ItemSource =
  | { kind: "food"; foodId: string }
  | { kind: "recipe"; recipeId: string }
  | { kind: "meal"; mealId: string }
  | { kind: "custom" };

type Measure = { size: number; unit: string } | "portion" | "serving";

const servingOfMeasure = (m: Measure) =>
  typeof m === "string" ? `1 ${m}` : `${m.size} ${m.unit}`;

function measureText(m: Measure): string {
  if (m === "portion") return t("webCoachTools:mealPlans.onePortion");
  if (m === "serving") return t("webCoachTools:mealPlans.oneServing");
  return `${plainNumber(m.size)} ${m.unit}`;
}

export interface EditorItem {
  /** Stable React key (the server id, or a local one). */
  key: string;
  source: ItemSource;
  name: string;
  /** "80 g", "1 portion": one serving, in English. Shown by `servingText`. */
  serving: string;
  /** What `serving` was made from, to show it in the language in use. */
  measure?: Measure;
  perServing: Macros;
  servings: number;
}

export interface EditorMeal {
  key: string;
  name: string;
  logSlot: LogSlot;
  items: EditorItem[];
}

export interface PlanEditorValues {
  name: string;
  meals: EditorMeal[];
}

let keySeq = 0;
export function newKey(prefix = "local"): string {
  keySeq += 1;
  return `${prefix}-${Date.now().toString(36)}-${keySeq}`;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function perServingOf(item: PlanItem): Macros {
  const fromSource =
    item.food?.perServing ??
    item.recipe?.perServing ??
    item.meal?.perServing ??
    (item.custom
      ? {
          kcal: item.custom.kcal,
          proteinG: item.custom.proteinG,
          carbsG: item.custom.carbsG,
          fatG: item.custom.fatG,
        }
      : null);
  if (fromSource) return fromSource;
  // A deleted source: the item's own macros divided back to one serving.
  const s = item.servings > 0 ? item.servings : 1;
  return {
    kcal: round2(item.kcal / s),
    proteinG: round2(item.proteinG / s),
    carbsG: round2(item.carbsG / s),
    fatG: round2(item.fatG / s),
  };
}

function measureOf(item: PlanItem): Measure {
  if (item.food) {
    return { size: item.food.servingSize, unit: item.food.servingUnit };
  }
  if (item.recipe) return "portion";
  return "serving";
}

function sourceOf(item: PlanItem): ItemSource {
  if (item.kind === "food" && item.foodId)
    return { kind: "food", foodId: item.foodId };
  if (item.kind === "recipe" && item.recipeId)
    return { kind: "recipe", recipeId: item.recipeId };
  if (item.kind === "meal" && item.mealId)
    return { kind: "meal", mealId: item.mealId };
  return { kind: "custom" };
}

/** A saved plan → the editor's values. */
export function editorValues(plan: LibraryPlan): PlanEditorValues {
  return {
    name: plan.name,
    meals: [...plan.meals]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((m) => ({
        key: m.id,
        name: m.name,
        logSlot: m.logSlot,
        items: [...m.items]
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .map((i) => ({
            key: i.id,
            source: sourceOf(i),
            name: i.name,
            serving: servingOfMeasure(measureOf(i)),
            measure: measureOf(i),
            perServing: perServingOf(i),
            servings: i.servings,
          })),
      })),
  };
}

// ─── Plan meal names → the client's log slot ─────────────────────────────────

const SLOT_WORDS: [RegExp, LogSlot][] = [
  [/\b(breakfast|brekkie|brunch|morning)\b/, "breakfast"],
  [/\b(lunch|lunchtime|midday)\b/, "lunch"],
  [/\b(dinner|supper|evening)\b/, "dinner"],
  [/\b(snacks?|pre-?workout|post-?workout)\b/, "snack"],
];

/**
 * The slot a plan meal logs into on the client's phone. The phone files a
 * plan meal under the client's meal with the same name, else under the
 * default meal for its slot, so "Breakfast · oats" has to carry the
 * breakfast slot even when it's the third meal in the plan. A name that
 * names no slot keeps the one it has.
 */
export function logSlotForName(name: string, fallback: LogSlot): LogSlot {
  const n = name.trim().toLowerCase();
  for (const [re, slot] of SLOT_WORDS) if (re.test(n)) return slot;
  return fallback;
}

/** The four old slots, cycled for new meals so 1.2.0 phones still group them. */
const SLOTS: LogSlot[] = ["breakfast", "lunch", "dinner", "snack"];

export function newMeal(existing: EditorMeal[]): EditorMeal {
  return {
    key: newKey("meal"),
    name: `Meal ${existing.length + 1}`,
    logSlot: SLOTS[existing.length % SLOTS.length]!,
    items: [],
  };
}

/** A new plan starts with one empty meal. */
export function emptyPlanValues(): PlanEditorValues {
  return { name: "", meals: [newMeal([])] };
}

export function itemMacros(item: EditorItem): Macros {
  return {
    kcal: item.perServing.kcal * item.servings,
    proteinG: item.perServing.proteinG * item.servings,
    carbsG: item.perServing.carbsG * item.servings,
    fatG: item.perServing.fatG * item.servings,
  };
}

function sum(list: Macros[]): Macros {
  return list.reduce(
    (total, m) => ({
      kcal: total.kcal + m.kcal,
      proteinG: total.proteinG + m.proteinG,
      carbsG: total.carbsG + m.carbsG,
      fatG: total.fatG + m.fatG,
    }),
    { ...ZERO },
  );
}

export function mealTotals(meal: EditorMeal): Macros {
  return sum(meal.items.map(itemMacros));
}

export function planTotals(values: PlanEditorValues): Macros {
  return sum(values.meals.map(mealTotals));
}

/** "×1.25" */
export function portionText(servings: number): string {
  return `×${plainNumber(servings)}`;
}

/** "80 g × 1.25", or the serving alone at one portion. */
export function servingText(item: EditorItem): string {
  const serving = item.measure ? measureText(item.measure) : item.serving;
  return item.servings === 1
    ? serving
    : `${serving} × ${plainNumber(item.servings)}`;
}

export function stepPortion(servings: number, by: 1 | -1): number {
  if (by < 0 && servings <= PORTION_MIN) return servings;
  const next = Math.round((servings + by * PORTION_STEP) * 100) / 100;
  return Math.min(PORTION_MAX, Math.max(PORTION_MIN, next));
}

/** The editor's values → the API body (trimmed names, renumbered). */
export function toPlanInput(values: PlanEditorValues): PlanInput {
  return {
    name: values.name.trim(),
    meals: values.meals.map((m, mi) => ({
      name: m.name.trim(),
      logSlot: logSlotForName(m.name, m.logSlot),
      sortOrder: mi,
      items: m.items.map((i, ii) => {
        const base = { servings: i.servings, sortOrder: ii };
        switch (i.source.kind) {
          case "food":
            return { ...base, foodId: i.source.foodId };
          case "recipe":
            return { ...base, recipeId: i.source.recipeId };
          case "meal":
            return { ...base, mealId: i.source.mealId };
          default:
            return {
              ...base,
              custom: { name: i.name, ...i.perServing },
            };
        }
      }),
    })),
  };
}

/** True when the editor holds what the saved plan already has. */
export function samePlan(a: PlanEditorValues, b: PlanEditorValues): boolean {
  return JSON.stringify(toPlanInput(a)) === JSON.stringify(toPlanInput(b));
}

// ─── C4 Add to a meal: picker rows → editor items ─────────────────────────────

export function foodItem(f: FoodResult): EditorItem {
  return {
    key: newKey("item"),
    source: { kind: "food", foodId: f.id },
    name: f.name,
    serving: `${f.servingSize} ${f.servingUnit}`,
    measure: { size: f.servingSize, unit: f.servingUnit },
    perServing: {
      kcal: f.kcal,
      proteinG: f.proteinG,
      carbsG: f.carbsG,
      fatG: f.fatG,
    },
    servings: 1,
  };
}

/** A recipe's macros for one portion (cards carry whole-recipe totals). */
export function recipePortion(r: CoachRecipe): Macros {
  const n = r.servings > 0 ? r.servings : 1;
  return {
    kcal: round2((r.totalKcal ?? 0) / n),
    proteinG: round2((r.totalProteinG ?? 0) / n),
    carbsG: round2((r.totalCarbsG ?? 0) / n),
    fatG: round2((r.totalFatG ?? 0) / n),
  };
}

export function recipeItem(r: CoachRecipe): EditorItem {
  return {
    key: newKey("item"),
    source: { kind: "recipe", recipeId: r.id },
    name: r.name,
    serving: "1 portion",
    measure: "portion",
    perServing: recipePortion(r),
    servings: 1,
  };
}

export function savedMealItem(m: CoachSavedMeal): EditorItem {
  return {
    key: newKey("item"),
    source: { kind: "meal", mealId: m.id },
    name: m.name,
    serving: "1 serving",
    measure: "serving",
    perServing: {
      kcal: m.totalKcal,
      proteinG: m.totalProteinG,
      carbsG: m.totalCarbsG,
      fatG: m.totalFatG,
    },
    servings: 1,
  };
}

/** C2 Recipes row: "Recipe · 4 portions" / "Imported from a link · 6 portions". */
export function recipeSubline(r: CoachRecipe): string {
  const kind = r.sourceUrl
    ? t("webCoachTools:mealPlans.importedFromLink")
    : t("webCoachTools:mealPlans.recipe");
  return `${kind} · ${t("webCoachTools:mealPlans.portions", {
    count: r.servings,
    number: plainNumber(r.servings),
  })}`;
}

// ─── The wheel and the strip (C3, C3.2, C5) ───────────────────────────────────

export const MACRO_COLOURS = {
  protein: "#34d399",
  carbs: "#22d3ee",
  fat: "#fb923c",
} as const;

export interface RingSegment {
  colour: string;
  /** Arc length and offset on a circle of circumference `RING_C`. */
  length: number;
  offset: number;
}

export const RING_R = 40;
export const RING_C = 2 * Math.PI * RING_R;

export interface PlanVsTarget {
  segments: RingSegment[];
  /** Centre number and its label ("2,476" / "of 2,500"; "24" / "To plan"). */
  centre: string;
  centreLabel: string;
  centreTone: "ok" | "under" | "over" | "plain";
  /** The strip's third cell: "On target" / "24" / "+60". */
  left: string;
  leftLabel: string;
  ringLabel: string;
  macros: {
    key: "protein" | "carbs" | "fat";
    label: string;
    planned: number;
    target: number | null;
    /** Bar width, 0–100. */
    pct: number;
  }[];
}

/**
 * The wheel (segments by share of calories, filled up to planned / target)
 * and the strip, as the C3 board draws them. With no target the wheel fills
 * completely and the centre shows what's planned.
 */
export function planVsTarget(
  planned: Macros,
  target: Pick<
    ClientTarget,
    "dailyKcal" | "proteinG" | "carbsG" | "fatG"
  > | null,
): PlanVsTarget {
  const kC = planned.carbsG * 4;
  const kF = planned.fatG * 9;
  const kP = planned.proteinG * 4;
  const ks = kC + kF + kP || 1;
  const frac =
    target && target.dailyKcal > 0
      ? Math.min(1, planned.kcal / target.dailyKcal)
      : kC + kF + kP > 0
        ? 1
        : 0;
  let start = 0;
  const segments = (
    [
      [kC, MACRO_COLOURS.carbs],
      [kF, MACRO_COLOURS.fat],
      [kP, MACRO_COLOURS.protein],
    ] as const
  ).map(([k, colour]) => {
    const full = (k / ks) * frac * RING_C;
    const seg = { colour, length: Math.max(0, full - 1.5), offset: -start };
    start += full;
    return seg;
  });
  const pct = (n: number, of: number | null) =>
    of && of > 0 ? Math.min(100, Math.round((n / of) * 100)) : 0;
  const macros = [
    {
      key: "protein" as const,
      label: t("webCoachTools:mealPlans.protein"),
      planned: Math.round(planned.proteinG),
      target: target ? Math.round(target.proteinG) : null,
      pct: pct(planned.proteinG, target?.proteinG ?? null),
    },
    {
      key: "carbs" as const,
      label: t("webCoachTools:mealPlans.carbs"),
      planned: Math.round(planned.carbsG),
      target: target ? Math.round(target.carbsG) : null,
      pct: pct(planned.carbsG, target?.carbsG ?? null),
    },
    {
      key: "fat" as const,
      label: t("webCoachTools:mealPlans.fat"),
      planned: Math.round(planned.fatG),
      target: target ? Math.round(target.fatG) : null,
      pct: pct(planned.fatG, target?.fatG ?? null),
    },
  ];
  const share = (k: number) => Math.round((k / ks) * 100);
  const shares = {
    carbs: share(kC),
    fat: share(kF),
    protein: share(kP),
  };
  if (!target) {
    return {
      segments,
      centre: kcalText(planned.kcal),
      centreLabel: t("webCoachTools:mealPlans.plannedLabel"),
      centreTone: "plain",
      left: "—",
      leftLabel: t("webCoachTools:mealPlans.noTarget"),
      ringLabel: t("webCoachTools:mealPlans.ringPlanned", {
        planned: kcalText(planned.kcal),
        ...shares,
      }),
      macros,
    };
  }
  const left = target.dailyKcal - planned.kcal;
  const ok = Math.abs(left) <= ON_TARGET_KCAL;
  return {
    segments,
    centre: ok
      ? kcalText(planned.kcal)
      : left > 0
        ? kcalText(left)
        : `+${kcalText(-left)}`,
    centreLabel: ok
      ? t("webCoachTools:mealPlans.ofTarget", {
          target: kcalText(target.dailyKcal),
        })
      : left > 0
        ? t("webCoachTools:mealPlans.toPlan")
        : t("webCoachTools:mealPlans.over"),
    centreTone: ok ? "ok" : left > 0 ? "under" : "over",
    left: ok
      ? t("webCoachTools:mealPlans.onTarget")
      : left > 0
        ? kcalText(left)
        : `+${kcalText(-left)}`,
    leftLabel: ok
      ? t("webCoachTools:mealPlans.within", { kcal: ON_TARGET_KCAL })
      : left > 0
        ? t("webCoachTools:mealPlans.toPlan")
        : t("webCoachTools:mealPlans.over"),
    ringLabel: t("webCoachTools:mealPlans.ringAgainst", {
      planned: kcalText(planned.kcal),
      target: kcalText(target.dailyKcal),
      ...shares,
    }),
    macros,
  };
}

/** Who set the target: this coach, the client, or another of their coaches. */
export function targetSetBy(
  setByUserId: string | null,
  coachId: string | null,
  clientId: string,
  clientFirst: string,
): string {
  const by = setter(setByUserId, coachId, clientId);
  if (by === "coach") return t("webCoachTools:mealPlans.setByYou");
  if (by === "client") {
    return t("webCoachTools:mealPlans.ownTarget", { name: clientFirst });
  }
  return t("webCoachTools:mealPlans.setByAnother");
}

function setter(
  setByUserId: string | null,
  coachId: string | null,
  clientId: string,
): "coach" | "client" | "other" {
  if (setByUserId && setByUserId === coachId) return "coach";
  return !setByUserId || setByUserId === clientId ? "client" : "other";
}

/** C4 row keys are unique across the picker's tabs. */
export const rowKey = (tab: string, id: string) => `${tab}:${id}`;

// ─── PER-205: C3.2a plan cards, per-plan targets, Days without a plan ────────

/** The targets a plan or client carries, without who set them. */
export type TargetNumbers = Pick<
  ClientTarget,
  "dailyKcal" | "proteinG" | "carbsG" | "fatG"
>;

/** "2,500 kcal · 180P 300C 70F" */
export function targetLine(target: TargetNumbers): string {
  return t("webCoachTools:mealPlans.targetLine", {
    kcal: kcalText(target.dailyKcal),
    macros: macroLine({ ...target, kcal: target.dailyKcal }),
  });
}

/** C3.2a card: "5 meals · 2,476 planned". */
export function plannedLine(plan: Pick<LibraryPlan, "meals" | "totals">) {
  return t("webCoachTools:mealPlans.planned", {
    meals: mealCount(plan.meals.length),
    kcal: kcalText(plan.totals.kcal),
  });
}

/**
 * What the opened plan is measured against (Brad, 2 Dec, reversing 17 Nov):
 * its own targets, else the client's own target, else nothing (the wheel
 * shows what's planned).
 */
export function planTarget(
  targets: TargetNumbers | null | undefined,
  own: ClientTarget | null,
): ClientTarget | null {
  if (!targets) return own;
  // Mirror the server's week (nutritionWeek.ts): a plan kcal or protein of 0
  // means "use the client's own", so the wheel and What Sam ate agree (#654).
  const orOwn = (plan: number, mine: number | undefined) =>
    plan > 0 ? plan : (mine ?? 0);
  return {
    ...targets,
    dailyKcal: orOwn(targets.dailyKcal, own?.dailyKcal),
    proteinG: orOwn(targets.proteinG, own?.proteinG),
    setByUserId: null,
  };
}

/**
 * "Days without a plan" caption: whose target it is. The client's own reads
 * "Sam’s own target (from their calculator)", as the canvas words it.
 */
export function ownTargetCaption(
  setByUserId: string | null,
  coachId: string | null,
  clientId: string,
  clientFirst: string,
): string {
  const by = setter(setByUserId, coachId, clientId);
  const name = { name: clientFirst };
  if (by === "client") {
    return t("webCoachTools:mealPlans.ownTargetCalculator", name);
  }
  return by === "coach"
    ? t("webCoachTools:mealPlans.ownTargetSetByYou", name)
    : t("webCoachTools:mealPlans.ownTargetSetByAnother", name);
}

/**
 * "19/24 plan meals" across the client's plans (PER-219 `mealsThisWeek`).
 * null when the server sent none (an older server).
 */
export function planMealsWeek(
  assignments: Pick<ClientPlanAssignment, "mealsThisWeek">[],
): { logged: number; expected: number } | null {
  const weeks = assignments
    .map((a) => a.mealsThisWeek)
    .filter((w): w is { logged: number; expected: number } => !!w);
  if (weeks.length === 0) return null;
  return weeks.reduce(
    (total, w) => ({
      logged: total.logged + w.logged,
      expected: total.expected + w.expected,
    }),
    { logged: 0, expected: 0 },
  );
}
