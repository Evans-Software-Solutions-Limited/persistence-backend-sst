import { useCallback, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import {
  foodPortion,
  formatAmount,
  formatWeight,
  PORTION_CHIPS,
  parseAmount,
  servingOption,
  type FoodBasis,
  type FoodPortion,
} from "@/domain/services/foodView.service";
import { translatedUnitCount } from "@/domain/services/nutrition.service";
import {
  foodAmountAccepts,
  foodAmountResolver,
  type FoodAmountValues,
} from "@/ui/forms/foodViewForm";

/**
 * The N3 food view's serving and typed amount (PER-173), shared by the
 * logged-food sheet and the barcode scan. The amount lives in react-hook-form;
 * the serving is a plain choice. `reset` puts both back when the view opens on
 * another food.
 */
export type FoodPortionState = {
  servingKey: string;
  amountText: string;
  portion: FoodPortion;
  /** True while the typed amount is one the form accepts. */
  valid: boolean;
  setServing: (key: string) => void;
  setAmountText: (text: string) => void;
  /** A ½–2 chip: that many of the food's own serving. */
  pickMultiple: (value: number) => void;
  reset: (key: string, amount: number) => void;
  /** Runs `onValid` with the portion only when the amount is accepted. */
  submit: (onValid: (portion: FoodPortion) => void) => void;
};

export function useFoodPortion(basis: FoodBasis | null): FoodPortionState {
  const form = useForm<FoodAmountValues>({
    resolver: foodAmountResolver,
    defaultValues: { amount: "1" },
  });
  const amountText = form.watch("amount");
  const [servingKey, setServingKey] = useState("own");

  const portion = useMemo<FoodPortion>(
    () =>
      basis
        ? foodPortion(basis, servingKey, parseAmount(amountText))
        : {
            servings: 0,
            macros: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
            grams: null,
          },
    [basis, servingKey, amountText],
  );

  const setAmountText = useCallback(
    (text: string) => form.setValue("amount", text, { shouldDirty: true }),
    [form],
  );

  // Changing the serving keeps the same quantity of food: 1 serving (240 g)
  // becomes 240 under "1 g", not 1 g.
  const setServing = useCallback(
    (key: string) => {
      if (!basis) return;
      const from = servingOption(basis, servingKey);
      const to = servingOption(basis, key);
      const amount = parseAmount(form.getValues("amount"));
      if (amount !== null && amount > 0 && from.key !== to.key) {
        form.setValue(
          "amount",
          formatAmount((amount * from.servings) / to.servings),
          { shouldDirty: true },
        );
      }
      setServingKey(to.key);
    },
    [basis, servingKey, form],
  );

  const pickMultiple = useCallback(
    (value: number) => {
      setServingKey(basis?.options[0]?.key ?? "own");
      form.setValue("amount", formatAmount(value), { shouldDirty: true });
    },
    [basis, form],
  );

  const reset = useCallback(
    (key: string, amount: number) => {
      setServingKey(key);
      form.reset({ amount: formatAmount(amount) });
    },
    [form],
  );

  const submit = useCallback(
    (onValid: (p: FoodPortion) => void) => {
      void form.handleSubmit(() => onValid(portion))();
    },
    [form, portion],
  );

  return {
    servingKey,
    amountText,
    portion,
    valid: foodAmountAccepts({ amount: amountText }),
    setServing,
    setAmountText,
    pickMultiple,
    reset,
    submit,
  };
}

/** What the facts are for when the serving isn't weighed: "1.25 portions". */
export function countLabel(amount: number, servingLabel: string): string {
  const n = formatAmount(amount);
  const m = /^1 (.+)$/.exec(servingLabel);
  if (!m) return `${n} × ${servingLabel}`;
  const noun = m[1]!;
  const translated = translatedUnitCount(Math.round(amount * 100) / 100, noun);
  if (translated !== null) return translated;
  if (amount === 1) return `1 ${noun}`;
  return `${n} ${plural(noun)}`;
}

/** "portion" → "portions", "glass" → "glasses", "chips" stays. */
function plural(noun: string): string {
  if (/(ss|x|ch|sh)$/.test(noun)) return `${noun}es`;
  if (noun.endsWith("s")) return noun;
  return `${noun}s`;
}

/** The serving, amount, chips and numbers props of <FoodViewPresenter>. */
export function foodViewFields(basis: FoodBasis, state: FoodPortionState) {
  const own = basis.options[0]!;
  const opt = servingOption(basis, state.servingKey);
  const amount = parseAmount(state.amountText) ?? 0;
  const { grams, macros } = state.portion;
  const unit = basis.unit ?? "g";
  return {
    servings: basis.options.map((o) => ({ key: o.key, label: o.label })),
    servingKey: opt.key,
    onSelectServing: state.setServing,
    amountText: state.amountText,
    onChangeAmount: state.setAmountText,
    weightLabel: grams === null ? null : `${formatWeight(grams)} ${unit}`,
    chips: PORTION_CHIPS.map((c) => ({
      label: c.value === 1 ? own.chipLabel : c.label,
      value: c.value,
      on: opt.key === own.key && amount === c.value,
    })),
    onPickChip: state.pickMultiple,
    macros,
    factsFor:
      grams === null
        ? countLabel(amount, opt.label)
        : `${formatWeight(grams)} ${unit}`,
    per100: basis.per100,
    per100Unit: unit,
  };
}
