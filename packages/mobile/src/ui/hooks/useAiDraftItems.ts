import { useCallback, useRef, useState } from "react";
import * as Haptics from "expo-haptics";
import {
  foodOwnServing,
  isPer100Unit,
  rescaleAiFoodItem,
  scaleFoodMacros,
  sumKeptAiItemsKcal,
} from "@/domain/services";
import { loggedAtNoonUtc } from "@/shared/utils";
import { useFuelSheets } from "@/state/fuel-sheets";
import type {
  AiEstimate,
  Food,
  LogEntryInput,
} from "@/domain/models/nutrition";
import {
  isWholeUnit,
  portionOf,
  roundPortion,
  type AiDraftItem,
} from "@/ui/presenters/AiDraftConfirmPresenter";
import { useLogEntry } from "./useLogEntry";

/** Where a confirmed draft logs: a meal's slot, plus its id when it has one. */
export type MealTarget = Pick<LogEntryInput, "mealSlot" | "userMealId">;

/**
 * Shared draft-item state + confirm logic for the M9.5 Tier B AI estimate
 * confirm stage — used by BOTH the Snap (photo) sheet container and the
 * Quick-add free-text ("Or describe it…") container so the toggle/edit/log
 * logic isn't duplicated (mirrors the presenter-level extraction in
 * <AiDraftConfirmPresenter>).
 *
 * Confirm logs ONE entry per KEPT item via the SAME `useLogEntry` command
 * path QuickAdd uses for manual/custom foods (a one-off entry — no
 * `foodId`/`recipeId`/`mealId` reference — carrying the item's own
 * kcal/macros PLUS `customName` = the AI's item name, so the logged row
 * renders the food name rather than the generic "Quick entry" fallback).
 * Each entry is flagged `aiEstimated: true` with the item's own
 * `aiConfidence`, so AI-estimated rows stay distinguishable from manual ones.
 *
 * PER-175 (canvas N2b): every food the AI found starts in the draft, "check
 * this" ones too. "Add missing" appends a food picked from search
 * (`addFood`); it logs as that food (`foodId`), not as an AI estimate.
 *
 * Brad, 15 Dec: each row can be unticked (`toggle`: dimmed, not logged; a
 * portion of 0 also drops it), and a wrongly named food can be corrected
 * from search (`replaceWithFood`: it then logs as that food, at the AI's
 * gram estimate), typed in the person's own words for the AI to estimate again
 * (`replaceWithEstimate`, 27 Dec: it stays an AI estimate), put back (`restoreAi`) or renamed (`rename`).
 *
 * Implements: specs/13-nutrition-tracking/design.md § Revised 2026-07-03
 *             › Mobile flow (SnapAISheet)
 */

export function draftItemsFromEstimate(estimate: AiEstimate): AiDraftItem[] {
  return estimate.foods.map((f) => {
    if (f.estimatedGrams > 0) return { ...f, on: true };
    // No gram estimate (a drink, say): portion it by the AI's own count and
    // unit, or, with no count either, keep the AI's kcal as given.
    if (f.quantity > 0) return { ...f, on: true, byQuantity: true };
    return { ...f, on: true, fixedKcal: true };
  });
}

/** A typed portion as the chip shows it (see `roundPortion`). */
const portionAsShown = roundPortion;

/** An item's kcal and macros times `ratio`, rounded. */
function scaledMacros(item: AiDraftItem, ratio: number) {
  return {
    kcal: Math.round(item.kcal * ratio),
    proteinG: Math.round(item.proteinG * ratio),
    carbsG: Math.round(item.carbsG * ratio),
    fatG: Math.round(item.fatG * ratio),
  };
}

/**
 * The draft row after a portion is typed, always from the ORIGINAL item
 * (`basis`) so edits never drift and 0 is recoverable. The portion is kept
 * as the chip shows it, so what is logged matches what is on screen.
 */
export function withPortion(basis: AiDraftItem, typed: number): AiDraftItem {
  if (basis.foodId && basis.foodBasis) {
    const amount = portionAsShown(typed, basis.portionUnit ?? "g");
    // The servings the log stores, from the food's own size: unrounded, so
    // 1.25 of a 2-half bagel logs 0.625 servings, not 0.63.
    const quantity = amount / basis.foodBasis.size;
    return {
      ...basis,
      // As the server derives them: the food's macros times the servings.
      ...scaledMacros({ ...basis, ...basis.foodBasis }, quantity),
      estimatedGrams: amount,
      quantity,
      on: amount > 0,
    };
  }
  if (basis.byQuantity) {
    const amount = portionAsShown(typed, basis.unit);
    return {
      ...basis,
      ...scaledMacros(basis, amount / basis.quantity),
      quantity: amount,
      on: amount > 0,
    };
  }
  const grams = portionAsShown(typed, "g");
  if (basis.fixedKcal) {
    // No basis to scale from: the AI's kcal stands, and the row says so.
    return { ...basis, estimatedGrams: grams, on: grams > 0 };
  }
  return { ...basis, ...rescaleAiFoodItem(basis, grams), on: grams > 0 };
}

/**
 * A food picked through "Add missing", as a draft row at the food's own
 * serving (PER-100: the serving the search row showed). The portion is in the
 * food's own unit ("g", "ml", or e.g. "slice"), and `quantity` is the number of
 * the food's macro bases that portion holds — the `servings` the log stores.
 * The serving is rounded as the chip shows it (whole g/ml, else 2 decimals)
 * and `quantity` follows it, so the logged servings match the screen.
 */
export function draftItemFromFood(food: Food): AiDraftItem {
  const hasSize = food.servingSize > 0;
  const size = hasSize ? food.servingSize : 100;
  const multiplier = foodOwnServing(food).multiplier;
  const massOrVolume = isPer100Unit(food.servingUnit);
  const unit = massOrVolume
    ? food.servingUnit.trim().toLowerCase()
    : hasSize
      ? food.servingUnit.trim()
      : "g";
  const amount = portionAsShown(size * multiplier, unit);
  const quantity = amount / size;
  const ownServing = foodOwnServing(food);
  return {
    name: food.name,
    quantity,
    unit,
    estimatedGrams: amount,
    ...scaleFoodMacros(food, quantity),
    confidence: 1,
    on: true,
    foodId: food.id,
    portionUnit: unit,
    foodBasis: {
      size,
      kcal: food.kcal,
      proteinG: food.proteinG,
      carbsG: food.carbsG,
      fatG: food.fatG,
    },
    // A weighed food's own serving (e.g. 1 serving = 240 g), when it isn't
    // just the per-100 basis: the amount editor offers it as a unit.
    ...(massOrVolume && !ownServing.per100 ? { foodServing: amount } : {}),
  };
}

/**
 * Brad, 15 Dec: a found food corrected to `food` from search. It keeps the
 * row's portion where it converts — grams for a weighed food (ml taken as
 * grams), or the count when the food is counted in the same unit — else
 * the food's own serving. It keeps the AI's box and its tick, and remembers
 * the AI's own item (`aiOriginal`) so the fix can be undone. The result is
 * also the row's basis: later amount edits scale from the food.
 */
export function draftItemReplacing(
  current: AiDraftItem,
  aiOriginal: AiDraftItem,
  food: Food,
): AiDraftItem {
  const base = draftItemFromFood(food);
  const unit = base.portionUnit ?? "g";
  const same = (a: string) =>
    a.trim().toLowerCase() === unit.trim().toLowerCase();
  // The row's portion in the unit it really has: grams for an AI row, the
  // AI's count for one portioned by count, the food's own unit for a row
  // already fixed to a food (whose `quantity` is servings, not a count).
  const shown = portionOf(current);
  let amount: number | null = null;
  if (
    shown.amount > 0 &&
    (same(shown.unit) || (isWholeUnit(shown.unit) && isWholeUnit(unit)))
  ) {
    amount = shown.amount;
  } else if (!current.foodId && current.quantity > 0 && same(current.unit)) {
    amount = current.quantity;
  }
  const portioned = amount === null ? base : withPortion(base, amount);
  const off = current.off === true;
  return {
    ...portioned,
    ...(current.box ? { box: current.box } : {}),
    off,
    on: portioned.on && !off,
    aiOriginal,
  };
}

/**
 * Any sign of an amount in the typed words, in English or German: a number, a
 * number word or a measure. It needn't be one ("2% milk", "7 Up", "cup
 * noodles"): the AI is then given the row's portion as well, and decides.
 */
const MAY_HOLD_AMOUNT = new RegExp(
  `[\\d½¼¾⅓⅔⅛]|(?<!\\p{L})(?:${[
    "half|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve",
    "dozen|couple|few|some|double|triple|quarter|third",
    "cups?|glass(?:es)?|mugs?|bowls?|plates?|slices?|pieces?|cans?|tins?",
    "bottles?|packs?|packets?|bags?|bars?|scoops?|handfuls?|spoon(?:ful)?s?",
    "tablespoons?|teaspoons?|servings?|portions?|small|medium|large|whole",
    "halbe[nrs]?|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|elf|zwölf",
    "dutzend|paar|doppelte[nrs]?|viertel|drittel|tassen?|gl[aä]s(?:er)?",
    "becher|schüsseln?|schalen?|teller|scheiben?|stücke?|dosen?|flaschen?",
    "packung(?:en)?|beutel|riegel|kugeln?|handvoll|löffel|esslöffel",
    "teelöffel|portion(?:en)?|kleine[nrs]?|große[nrs]?|ganze[nrs]?",
    // "a wedge of cheese": the shape of a measure, whichever word it is.
    "of|von|tbsps?|tsps?|pints?|shots?|pinch(?:es)?|splash(?:es)?|dash(?:es)?",
    "rashers?|pots?|tubs?|jars?|cartons?|sachets?|loa(?:f|ves)|kilos?|pounds?",
    "ounces?|grams?|litres?|liters?|oz|lbs?|ml|cl|kg|big|little|extra|more|less",
    "el|tl|liter|maß|pfund|prise|schuss|gramm|krug|tüten?|tafeln?|laib|halb",
    "große[ms]|kleine[ms]|eineinhalb|anderthalb|etwas|wenig|viel|mehr|weniger",
  ].join("|")})(?!\\p{L})`,
  "iu",
);

/** "a chicken thigh", "ein Hähnchenschenkel": the article isn't the food. */
const ARTICLE = /^(?:an?|the|eine?[nrs]?|der|die|das)\s+(?=\S)/iu;

/**
 * Brad, 27 Dec: what the AI is asked when a wrong food is typed over
 * ("chicken thigh"). The row's own portion goes with it, so only the food
 * changes; words that may hold an amount go with that portion as a fallback.
 */
export function describeRow(row: AiDraftItem, typed: string): string {
  const { amount, unit } = portionOf(row);
  if (amount <= 0) return typed;
  return MAY_HOLD_AMOUNT.test(typed)
    ? `${typed} (portion guessed from a photo: ${amount} ${unit}. Use it unless the words before say how much.)`
    : `${amount} ${unit} ${typed.replace(ARTICLE, "")}`;
}

/**
 * The row once the AI has worked out the typed food. It stays ONE row even if
 * the AI split the words into several foods, under the person's own words, at
 * the grams it had (or the AI's, when the words may hold an amount). Null when
 * the AI found no food in them. This is the row's basis, unrounded; `asShown`
 * is what the row holds.
 */
export function draftItemDescribed(
  current: AiDraftItem,
  aiOriginal: AiDraftItem,
  typed: string,
  estimate: AiEstimate,
): AiDraftItem | null {
  const [first, ...rest] = estimate.foods;
  if (!first) return null;
  const all = [first, ...rest];
  const sum = (key: "kcal" | "proteinG" | "carbsG" | "fatG") =>
    all.reduce((total, food) => total + food[key], 0);
  const food =
    rest.length === 0
      ? first
      : {
          quantity: 0,
          unit: "",
          estimatedGrams: all.every((f) => f.estimatedGrams > 0)
            ? all.reduce((total, f) => total + f.estimatedGrams, 0)
            : 0,
          kcal: sum("kcal"),
          proteinG: sum("proteinG"),
          carbsG: sum("carbsG"),
          fatG: sum("fatG"),
          confidence: Math.min(...all.map((f) => f.confidence)),
        };
  const mayHoldAmount = MAY_HOLD_AMOUNT.test(typed);
  const words = typed.replace(ARTICLE, "");
  const name =
    mayHoldAmount && rest.length === 0
      ? first.name
      : words.charAt(0).toUpperCase() + words.slice(1);
  const [base] = draftItemsFromEstimate({
    ...estimate,
    foods: [{ ...food, name }],
  });
  if (!base) return null;
  const { amount, unit } = portionOf(current);
  // The AI may answer for a rounder portion than the one it was given.
  // Unrounded, as the row's basis: later amounts scale from it.
  const keepsPortion =
    base.estimatedGrams > 0 &&
    amount > 0 &&
    isWholeUnit(unit) &&
    !mayHoldAmount;
  const ratio = keepsPortion ? amount / base.estimatedGrams : 1;
  const portioned = {
    ...base,
    quantity: base.quantity * ratio,
    estimatedGrams: keepsPortion ? amount : base.estimatedGrams,
    kcal: base.kcal * ratio,
    proteinG: base.proteinG * ratio,
    carbsG: base.carbsG * ratio,
    fatG: base.fatG * ratio,
  };
  const off = current.off === true;
  return {
    ...portioned,
    ...(current.box ? { box: current.box } : {}),
    off,
    on: portioned.on && !off,
    aiOriginal,
  };
}

/** A described row's basis as the row shows it: whole kcal and macros. */
export function asShown(basis: AiDraftItem): AiDraftItem {
  const { amount } = portionOf(basis);
  if (amount <= 0) return { ...basis, ...scaledMacros(basis, 1) };
  return { ...withPortion(basis, amount), on: basis.on };
}

export type UseAiDraftItems = {
  items: AiDraftItem[];
  setItems: (items: AiDraftItem[]) => void;
  totalKcal: number;
  /** Type a portion; 0 drops the item from the log. */
  onEditGrams: (index: number, grams: number) => void;
  /** "Add missing": append a food picked from search. */
  addFood: (food: Food) => void;
  /** Tick or untick a row: an unticked row is dimmed and not logged. */
  toggle: (index: number) => void;
  /** Correct a found food: the row becomes `food` (see `draftItemReplacing`). */
  replaceWithFood: (index: number, food: Food) => void;
  /** Correct a found food in the person's own words, with the AI's new
   * estimate for them. False, and no change, when it found no food. */
  replaceWithEstimate: (
    index: number,
    typed: string,
    estimate: AiEstimate,
  ) => boolean;
  /** Undo a correction: the row is the AI's own item again. */
  restoreAi: (index: number) => void;
  /** Rename an AI row (search found nothing better); it stays an estimate. */
  rename: (index: number, name: string) => void;
  /** The row's basis (what amount edits scale from), or undefined. */
  basisAt: (index: number) => AiDraftItem | undefined;
  /** True while a confirm is in flight — thread into the Add button's
   * `disabled` so a double-tap can't log the draft twice. */
  confirming: boolean;
  /** Logs one entry per kept item into `target` (PER-174: one of Your
   * meals — its slot, plus its id), then resolves. Returns the number of
   * entries created (0 when nothing is kept, or when a confirm is already
   * in flight — both no-ops for the caller). */
  confirm: (target: MealTarget) => Promise<number>;
};

export function useAiDraftItems(): UseAiDraftItems {
  const logEntry = useLogEntry();
  // The day this draft confirms into (QA-20) — kept in sync with the Fuel
  // screen's viewed day by <FuelContainer>, so confirming an AI draft from
  // a past-day view (via Quick-add's "Or describe it…" or the Snap sheet)
  // lands on that day, not always today.
  const activeDate = useFuelSheets((s) => s.date);
  const [items, setItemsState] = useState<AiDraftItem[]>([]);
  // Original AI-estimated items as set by the container. Grams edits always
  // rescale from THIS basis, not the current (already-rescaled) item — so
  // clearing the grams field to 0 (which zeroes the macros) is recoverable
  // on the next edit, and repeated edits don't accumulate rounding drift.
  const originalsRef = useRef<AiDraftItem[]>([]);
  // Ref (not state) so a second tap during the same in-flight confirm is
  // rejected synchronously — state updates are async and would leave a
  // window where both taps pass the guard.
  const confirmingRef = useRef(false);
  const [confirming, setConfirming] = useState(false);

  const setItems = useCallback((next: AiDraftItem[]) => {
    originalsRef.current = next;
    setItemsState(next);
  }, []);

  const addFood = useCallback((food: Food) => {
    const item = draftItemFromFood(food);
    originalsRef.current = [...originalsRef.current, item];
    setItemsState((prev) => [...prev, item]);
  }, []);

  const onEditGrams = useCallback((index: number, grams: number) => {
    setItemsState((prev) =>
      prev.map((it, i) => {
        if (i !== index) return it;
        const next = withPortion(originalsRef.current[index] ?? it, grams);
        // The row's own tick wins over its basis (a fix saves the tick it
        // had then): an unticked row stays unticked whatever its portion,
        // and a re-ticked one stays ticked.
        const off = it.off === true;
        return { ...next, off, on: next.on && !off };
      }),
    );
  }, []);

  const toggle = useCallback((index: number) => {
    setItemsState((prev) =>
      prev.map((it, i) => {
        if (i !== index) return it;
        const off = !it.off;
        const { amount } = portionOf(it);
        return { ...it, off, on: !off && amount > 0 };
      }),
    );
  }, []);

  // The rows as last rendered, so a row change can set the row and its basis
  // together outside a state updater (updaters must stay pure).
  const itemsRef = useRef(items);
  itemsRef.current = items;

  /** Set row `index` and its basis (the row itself, unless given). */
  const putRow = useCallback(
    (
      index: number,
      make: (current: AiDraftItem) => AiDraftItem,
      basis?: AiDraftItem,
    ) => {
      const current = itemsRef.current[index];
      if (!current) return;
      const next = make(current);
      const originals = [...originalsRef.current];
      originals[index] = basis ?? next;
      originalsRef.current = originals;
      const rows = itemsRef.current.map((it, i) => (i === index ? next : it));
      itemsRef.current = rows;
      setItemsState(rows);
    },
    [],
  );

  const replaceWithFood = useCallback(
    (index: number, food: Food) =>
      putRow(index, (current) =>
        draftItemReplacing(
          current,
          current.aiOriginal ?? originalsRef.current[index] ?? current,
          food,
        ),
      ),
    [putRow],
  );

  const replaceWithEstimate = useCallback(
    (index: number, typed: string, estimate: AiEstimate) => {
      const current = itemsRef.current[index];
      if (!current) return false;
      const basis = draftItemDescribed(
        current,
        current.aiOriginal ?? originalsRef.current[index] ?? current,
        typed,
        estimate,
      );
      if (!basis) return false;
      putRow(index, () => asShown(basis), basis);
      return true;
    },
    [putRow],
  );

  const restoreAi = useCallback(
    (index: number) =>
      putRow(index, (current) => {
        const ai = current.aiOriginal;
        if (!ai) return current;
        const off = current.off === true;
        return { ...ai, off, on: ai.on && !off };
      }),
    [putRow],
  );

  const rename = useCallback((index: number, name: string) => {
    const trimmed = name.trim();
    const current = itemsRef.current[index];
    if (!trimmed || !current) return;
    const basis = originalsRef.current[index];
    // What the AI said stays known, so the rename can be undone.
    const aiOriginal = current.aiOriginal ?? basis ?? current;
    if (basis) {
      const originals = [...originalsRef.current];
      originals[index] = { ...basis, name: trimmed, aiOriginal };
      originalsRef.current = originals;
    }
    const rows = itemsRef.current.map((it, i) =>
      i === index ? { ...it, name: trimmed, aiOriginal } : it,
    );
    itemsRef.current = rows;
    setItemsState(rows);
  }, []);

  const basisAt = useCallback(
    (index: number) => originalsRef.current[index],
    [],
  );

  const confirm = useCallback(
    async (target: MealTarget) => {
      if (confirmingRef.current) return 0;
      const kept = items.filter((i) => i.on);
      if (kept.length === 0) return 0;
      confirmingRef.current = true;
      setConfirming(true);
      try {
        void Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Success,
        );
        const loggedAt = loggedAtNoonUtc(activeDate);
        for (const item of kept) {
          if (item.foodId) {
            // Picked from search: log the food itself; the server derives
            // the macros from it, as for any searched food.
            await logEntry.mutate({
              foodId: item.foodId,
              ...target,
              servings: item.quantity,
              loggedAt,
            });
            continue;
          }
          await logEntry.mutate({
            ...target,
            servings: 1,
            kcal: item.kcal,
            proteinG: item.proteinG,
            carbsG: item.carbsG,
            fatG: item.fatG,
            // Persist the AI's item name so the logged row shows e.g. "Banana"
            // instead of the generic "Quick entry" fallback (custom_name column).
            customName: item.name,
            aiEstimated: true,
            aiConfidence: item.confidence,
            loggedAt,
          });
        }
        return kept.length;
      } finally {
        confirmingRef.current = false;
        setConfirming(false);
      }
    },
    [items, logEntry, activeDate],
  );

  return {
    items,
    setItems,
    totalKcal: sumKeptAiItemsKcal(items),
    onEditGrams,
    addFood,
    toggle,
    replaceWithFood,
    replaceWithEstimate,
    restoreAi,
    rename,
    basisAt,
    confirming,
    confirm,
  };
}
