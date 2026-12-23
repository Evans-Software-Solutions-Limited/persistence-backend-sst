import { t } from "@persistence/i18n";
import { parseAmount } from "@/domain/services/foodView.service";
import { plainNumber } from "@/shared/utils/locale";
import {
  isWholeUnit,
  portionOf,
  shownUnit,
  type AiDraftItem,
} from "@/ui/presenters/AiDraftConfirmPresenter";
import { withPortion } from "./useAiDraftItems";

/**
 * Brad, 15 Dec: the amount editor a Snap review row's "120 g ⌄" pill opens.
 * Pure helpers over a row's basis (the AI's estimate, or the chosen food at
 * that estimate): the units it can be typed in, the ½×–2× quick choices and
 * the live preview. The editor holds the typed text; Done hands the amount,
 * in the row's own unit, to `onEditGrams`.
 */

/** An amount as the field shows it, to 2 decimals. */
function shownAmount(n: number): string {
  return plainNumber(Math.round(n * 100) / 100);
}

/** A unit the amount can be typed in; `perUnit` is the row's own unit in one. */
export type AmountUnit = { key: string; label: string; perUnit: number };

/** The editor's state: which row, the unit and the typed text. */
export type AmountEdit = { index: number; unitKey: string; text: string };

/** The quick choices: multiples of the row's estimate. */
export const AMOUNT_MULTIPLES: readonly { value: number; label: string }[] = [
  { value: 0.5, label: "½×" },
  { value: 1, label: "1×" },
  { value: 1.5, label: "1½×" },
  { value: 2, label: "2×" },
];

/**
 * The units a row's amount can be typed in. Always the row's own unit (g for
 * a weighed AI estimate); plus the AI's own serving ("slice", "cup") when it
 * gave a count and grams for it, or a chosen food's own serving.
 */
export function amountUnits(basis: AiDraftItem): AmountUnit[] {
  const own = portionOf(basis).unit;
  const units: AmountUnit[] = [
    { key: "base", label: shownUnit(own), perUnit: 1 },
  ];
  if (basis.foodId) {
    if (basis.foodServing && basis.foodServing > 0) {
      units.push({
        key: "serving",
        label: t("fuel:ai.amount.servingUnit"),
        perUnit: basis.foodServing,
      });
    }
    return units;
  }
  const unit = basis.unit.trim();
  if (
    !basis.byQuantity &&
    !basis.fixedKcal &&
    basis.estimatedGrams > 0 &&
    basis.quantity > 0 &&
    unit !== "" &&
    !isWholeUnit(unit)
  ) {
    units.push({
      key: "serving",
      label: shownUnit(unit),
      perUnit: basis.estimatedGrams / basis.quantity,
    });
  }
  return units;
}

function unitOf(basis: AiDraftItem, key: string): AmountUnit {
  const units = amountUnits(basis);
  return units.find((u) => u.key === key) ?? units[0]!;
}

/** The editor opening on row `index`, in the row's own unit. */
export function openAmountEdit(
  index: number,
  current: AiDraftItem,
): AmountEdit {
  return {
    index,
    unitKey: "base",
    text: shownAmount(portionOf(current).amount),
  };
}

/** The typed amount in the row's own unit; null when it isn't a number. */
export function editedAmount(
  basis: AiDraftItem,
  edit: AmountEdit,
): number | null {
  const typed = parseAmount(edit.text);
  if (typed === null) return null;
  return typed * unitOf(basis, edit.unitKey).perUnit;
}

/** Another unit, keeping the same amount of food: 120 g → 1 slice. */
export function switchAmountUnit(
  basis: AiDraftItem,
  edit: AmountEdit,
  unitKey: string,
): AmountEdit {
  const to = unitOf(basis, unitKey);
  const amount = editedAmount(basis, edit);
  return {
    ...edit,
    unitKey: to.key,
    text: amount === null ? edit.text : shownAmount(amount / to.perUnit),
  };
}

/** A quick choice: `multiple` × the estimate, in the unit being typed. */
export function pickAmountMultiple(
  basis: AiDraftItem,
  edit: AmountEdit,
  multiple: number,
): AmountEdit {
  const unit = unitOf(basis, edit.unitKey);
  const amount = portionOf(basis).amount * multiple;
  return { ...edit, text: shownAmount(amount / unit.perUnit) };
}

/** The quick choices, with the one the typed amount matches marked. */
export function amountChoices(basis: AiDraftItem, edit: AmountEdit) {
  const estimate = portionOf(basis).amount;
  const amount = editedAmount(basis, edit);
  return AMOUNT_MULTIPLES.map((m) => ({
    ...m,
    on: amount !== null && Math.abs(amount - estimate * m.value) < 0.01,
  }));
}

/** The row as it would be with the typed amount (empty counts as 0). */
export function amountPreview(
  basis: AiDraftItem,
  edit: AmountEdit,
): AiDraftItem {
  return withPortion(basis, editedAmount(basis, edit) ?? 0);
}
