import type { MealprintCandidate } from "../../../repositories/mealprintCandidateRepository";
import { MIN_SERVINGS } from "./suggestModel";

/**
 * Mealprint — the deterministic day fit (staging review, 10 Dec).
 *
 * The model picks WHICH foods go in each meal; it is bad at arithmetic, and a
 * Haiku-class model asked for "1,500 kcal across 5 meals" handed back 2,417.
 * Nothing between the model and the phone corrected that, so the day blew past
 * the target and four of five meals tripped the one-plate portion ceiling
 * (`flaggedPortion` → "This meal needs a swap before you can accept").
 *
 * This module owns the AMOUNTS. Given the model's choice of foods, it re-sizes
 * the servings so that:
 *
 *   1. every item stays inside its own servings band (0.25 – `maxServings`,
 *      summed per candidate within a meal, exactly as the portion policy
 *      counts it), on the app's 0.25 servings grid;
 *   2. every meal stays under its one-plate ceiling (a hard limit: only a
 *      meal whose smallest portion is already over it can stay over, and the
 *      portion check still flags that one);
 *   3. the day lands on the calorie target — within {@link DAY_KCAL_TOLERANCE}
 *      whenever the chosen foods can reach it — and as close as the chosen
 *      foods allow to each macro target, protein first.
 *
 * How: each meal is first scaled to its share of the day ({@link mealKcalBudgets}
 * — a snack gets half a meal's share, nothing over its ceiling), then a greedy
 * search moves one item one step (0.25 servings) at a time — or trades a step
 * between two items (one up, one down), which is what shifts the macros once
 * the calories are on target — while that improves a weighted miss of the day
 * totals. Pure and deterministic: the same foods and
 * targets always give the same amounts.
 *
 * A plan the model already sized well (inside tolerance, under every ceiling,
 * every item in band) is returned untouched.
 */

/** Day-total tolerance (design § 1 stage 3): ±7% kcal, ±10% per macro. */
export const DAY_KCAL_TOLERANCE = 0.07;
export const DAY_MACRO_TOLERANCE = 0.1;

/** The servings grid — the same 0.25 step as the phone's portion stepper. */
export const SERVINGS_STEP = 0.25;

/** A snack's share of the day, relative to a meal's. */
export const SNACK_SHARE_WEIGHT = 0.5;

/** Hard stop for the greedy search; real plans settle in a few dozen moves. */
const MAX_FIT_MOVES = 400;

/** Relative weights of each miss in the objective. Calories dominate. */
const W_KCAL = 6;
const W_PROTEIN = 2;
const W_CARBS = 1;
const W_FAT = 1;
/** A gentle pull towards each meal's share, so the day keeps its shape. */
const W_SHAPE = 0.5;

export interface DayTargets {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface FitItem {
  candidateId: string;
  servings: number;
}

export interface FitMealInput<I extends FitItem> {
  logSlot: string;
  items: readonly I[];
}

export interface FitResult<I extends FitItem> {
  /** Each meal's items in input order, with fitted `servings`. */
  meals: I[][];
  /** TRUE when any servings value changed. */
  adjusted: boolean;
}

const isSnack = (logSlot: string) => logSlot === "snack";

/**
 * Each meal's calorie share of the day: meals weigh 1, snacks
 * {@link SNACK_SHARE_WEIGHT}, and no share exceeds its meal's ceiling — what a
 * capped meal can't take is spread over the others (water-filling). The shares
 * sum to `dailyKcal` unless every meal is at its ceiling.
 */
export function mealKcalBudgets(
  logSlots: readonly string[],
  dailyKcal: number,
  ceilings: readonly number[],
): number[] {
  const budgets = logSlots.map(() => 0);
  const open = new Set(logSlots.map((_, index) => index));
  let left = Math.max(0, dailyKcal);
  while (open.size > 0) {
    const weight = (index: number) =>
      isSnack(logSlots[index]!) ? SNACK_SHARE_WEIGHT : 1;
    const totalWeight = [...open].reduce((sum, i) => sum + weight(i), 0);
    const capped = [...open].filter(
      (i) => (left * weight(i)) / totalWeight > (ceilings[i] ?? Infinity),
    );
    if (capped.length === 0) {
      for (const i of open) budgets[i] = (left * weight(i)) / totalWeight;
      break;
    }
    for (const i of capped) {
      budgets[i] = ceilings[i]!;
      left -= ceilings[i]!;
      open.delete(i);
    }
  }
  return budgets;
}

/** True when `totals` are inside the day tolerance on calories and every macro. */
export function isWithinDayTolerance(
  totals: DayTargets,
  target: DayTargets,
): boolean {
  const within = (actual: number, want: number, tol: number) =>
    want <= 0 ? true : Math.abs(actual - want) <= want * tol;
  return (
    within(totals.kcal, target.kcal, DAY_KCAL_TOLERANCE) &&
    within(totals.proteinG, target.proteinG, DAY_MACRO_TOLERANCE) &&
    within(totals.carbsG, target.carbsG, DAY_MACRO_TOLERANCE) &&
    within(totals.fatG, target.fatG, DAY_MACRO_TOLERANCE)
  );
}

const onGrid = (n: number) => Math.round(n / SERVINGS_STEP) * SERVINGS_STEP;

/**
 * Re-size the servings of a composed day (or one swapped meal) to the targets.
 * Every `candidateId` must be in `candidates` (membership is enforced before
 * this runs); an unknown id is left exactly as it is.
 */
export function fitPlanToTarget<I extends FitItem>(input: {
  meals: readonly FitMealInput<I>[];
  candidates: ReadonlyMap<string, MealprintCandidate>;
  target: DayTargets;
  /** One-plate kcal ceiling per meal, same order as `meals`. */
  ceilings: readonly number[];
}): FitResult<I> {
  const { meals, candidates, target, ceilings } = input;
  const servings = meals.map((meal) => meal.items.map((item) => item.servings));
  const original = servings.map((row) => [...row]);
  const cand = (m: number, i: number) =>
    candidates.get(meals[m]!.items[i]!.candidateId);
  const maxFor = (c: MealprintCandidate) =>
    Math.max(MIN_SERVINGS, c.maxServings);

  /** Servings of the same candidate across a meal (the portion policy sums them). */
  const aggregate = (m: number, candidateId: string) =>
    meals[m]!.items.reduce(
      (sum, item, i) =>
        item.candidateId === candidateId ? sum + servings[m]![i]! : sum,
      0,
    );

  const mealKcal = (m: number) =>
    meals[m]!.items.reduce(
      (sum, _item, i) => sum + (cand(m, i)?.kcal ?? 0) * servings[m]![i]!,
      0,
    );

  const dayTotals = (): DayTargets => {
    const totals = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };
    meals.forEach((meal, m) =>
      meal.items.forEach((_item, i) => {
        const c = cand(m, i);
        if (!c) return;
        const s = servings[m]![i]!;
        totals.kcal += c.kcal * s;
        totals.proteinG += c.proteinG * s;
        totals.carbsG += c.carbsG * s;
        totals.fatG += c.fatG * s;
      }),
    );
    return totals;
  };

  const itemsInBand = () =>
    meals.every((meal, m) =>
      meal.items.every((item, i) => {
        const c = cand(m, i);
        if (!c) return true;
        return (
          servings[m]![i]! >= MIN_SERVINGS &&
          aggregate(m, item.candidateId) <= maxFor(c) + 1e-9
        );
      }),
    );
  const underCeilings = () =>
    meals.every((_meal, m) => mealKcal(m) <= (ceilings[m] ?? Infinity) + 1e-9);

  const result = (): FitResult<I> => ({
    meals: meals.map((meal, m) =>
      meal.items.map((item, i) =>
        servings[m]![i] === item.servings
          ? item
          : { ...item, servings: servings[m]![i]! },
      ),
    ),
    adjusted: servings.some((row, m) =>
      row.some((s, i) => s !== original[m]![i]),
    ),
  });

  if (
    itemsInBand() &&
    underCeilings() &&
    isWithinDayTolerance(dayTotals(), target)
  ) {
    return result();
  }

  // 1. Scale each meal to its share of the day, on the servings grid, inside
  //    each item's band.
  const budgets = mealKcalBudgets(
    meals.map((meal) => meal.logSlot),
    target.kcal,
    ceilings,
  );
  meals.forEach((meal, m) => {
    const kcal = mealKcal(m);
    const factor = kcal > 0 ? budgets[m]! / kcal : 1;
    meal.items.forEach((item, i) => {
      const c = cand(m, i);
      if (!c) return;
      servings[m]![i] = Math.min(
        maxFor(c),
        Math.max(MIN_SERVINGS, onGrid(item.servings * factor)),
      );
    });
    // The same candidate twice in one meal: trim the larger until the sum fits.
    meal.items.forEach((item, i) => {
      const c = cand(m, i);
      if (!c) return;
      while (aggregate(m, item.candidateId) > maxFor(c) + 1e-9) {
        let largest = -1;
        meal.items.forEach((other, j) => {
          if (
            other.candidateId === item.candidateId &&
            servings[m]![j]! > MIN_SERVINGS &&
            (largest < 0 || servings[m]![j]! > servings[m]![largest]!)
          ) {
            largest = j;
          }
        });
        if (largest < 0) break;
        servings[m]![largest] = Math.max(
          MIN_SERVINGS,
          servings[m]![largest]! - SERVINGS_STEP,
        );
      }
    });
    // Rounding up to the grid can tip a meal over its ceiling: step the most
    // energy-dense item down until it fits (or nothing can shrink further,
    // which the portion check then flags).
    const ceiling = ceilings[m] ?? Infinity;
    while (mealKcal(m) > ceiling + 1e-9) {
      let densest = -1;
      meal.items.forEach((_item, j) => {
        const c = cand(m, j);
        if (!c || servings[m]![j]! - SERVINGS_STEP < MIN_SERVINGS - 1e-9) {
          return;
        }
        if (densest < 0 || c.kcal > cand(m, densest)!.kcal) densest = j;
      });
      if (densest < 0) break;
      servings[m]![densest] = servings[m]![densest]! - SERVINGS_STEP;
    }
  });

  // 2. Greedy refinement: one item, one step, while the day's miss shrinks.
  const rel = (actual: number, want: number) =>
    want > 0 ? (actual - want) / want : 0;
  const objective = () => {
    const totals = dayTotals();
    let score =
      W_KCAL * rel(totals.kcal, target.kcal) ** 2 +
      W_PROTEIN * rel(totals.proteinG, target.proteinG) ** 2 +
      W_CARBS * rel(totals.carbsG, target.carbsG) ** 2 +
      W_FAT * rel(totals.fatG, target.fatG) ** 2;
    if (target.kcal > 0) {
      meals.forEach((_meal, m) => {
        score += W_SHAPE * ((mealKcal(m) - budgets[m]!) / target.kcal) ** 2;
      });
    }
    return score;
  };

  // Every item that can move, as (meal, item) positions.
  const movable: Array<[number, number]> = [];
  meals.forEach((meal, m) =>
    meal.items.forEach((_item, i) => {
      if (cand(m, i)) movable.push([m, i]);
    }),
  );

  /** Can item (m, i) change by `delta` without leaving its band? */
  const inBandAfter = (m: number, i: number, delta: number) => {
    const c = cand(m, i)!;
    const value = servings[m]![i]! + delta;
    if (value < MIN_SERVINGS - 1e-9) return false;
    return (
      aggregate(m, meals[m]!.items[i]!.candidateId) + delta <= maxFor(c) + 1e-9
    );
  };

  /**
   * Score a move of one or two items (the ceiling is hard: a meal that grows
   * must stay under it), leaving the servings as they were.
   */
  const scoreMove = (moves: ReadonlyArray<[number, number, number]>) => {
    const was = moves.map(([m, i]) => servings[m]![i]!);
    moves.forEach(([m, i, delta]) => {
      servings[m]![i] = servings[m]![i]! + delta;
    });
    const grown = new Set(
      moves.filter(([, , delta]) => delta > 0).map(([m]) => m),
    );
    const overCeiling = [...grown].some(
      (m) => mealKcal(m) > (ceilings[m] ?? Infinity) + 1e-9,
    );
    const score = overCeiling ? Infinity : objective();
    moves.forEach(([m, i], k) => {
      servings[m]![i] = was[k]!;
    });
    return score;
  };

  type Move = { moves: Array<[number, number, number]>; score: number };
  let current = objective();
  for (let move = 0; move < MAX_FIT_MOVES; move += 1) {
    let best: Move | null = null;
    const consider = (moves: Array<[number, number, number]>) => {
      const score = scoreMove(moves);
      if (score < current - 1e-12 && (!best || score < best.score)) {
        best = { moves, score };
      }
    };
    // One item, one step.
    for (const [m, i] of movable) {
      for (const delta of [-SERVINGS_STEP, SERVINGS_STEP]) {
        if (inBandAfter(m, i, delta)) consider([[m, i, delta]]);
      }
    }
    // One item up a step while another goes down one: a trade that keeps the
    // calories roughly where they are while moving the macros (more of the
    // protein food, less of the starch). Single steps can't make it once the
    // calories are on target, because each one alone costs more in calories
    // than it gains in macros.
    for (const [mUp, iUp] of movable) {
      if (!inBandAfter(mUp, iUp, SERVINGS_STEP)) continue;
      for (const [mDown, iDown] of movable) {
        // (Two copies of one food in a meal trade to the same totals, so the
        // objective never takes that as progress.)
        if (mUp === mDown && iUp === iDown) continue;
        if (!inBandAfter(mDown, iDown, -SERVINGS_STEP)) continue;
        consider([
          [mUp, iUp, SERVINGS_STEP],
          [mDown, iDown, -SERVINGS_STEP],
        ]);
      }
    }
    if (!best) break;
    const chosen: Move = best;
    chosen.moves.forEach(([m, i, delta]) => {
      servings[m]![i] = servings[m]![i]! + delta;
    });
    current = chosen.score;
  }

  return result();
}
