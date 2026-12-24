import { t } from "@persistence/i18n";
import { useCallback, useMemo, useRef, useState } from "react";
import { useLanguage } from "./useT";
import type { PlanSwapInput, PlanSwapResult } from "@/domain/models/mealprint";
import { useAdapters } from "./useAdapters";

/**
 * `POST /nutrition/ai/plan-meal-swap` — regenerate ONE meal, holding the rest
 * (spec-26 Phase 2, AC 4.4). Imperative, online-direct, never queued — same
 * posture and failure taxonomy as `usePlanGenerate`/`useMealSuggest`.
 *
 * Serves both the pre-accept draft ("Swap" on a card in
 * `MealprintPlanSheetContainer`) and a post-accept edit (the Today view calls
 * this then `useReplacePlanMeal` to persist the result) — the caller supplies
 * `heldTotals`/`dayTarget` either way, so this hook has no opinion on which.
 */

export type PlanSwapStage = "idle" | "swapping" | "ready" | "error";

export type PlanSwapFailure = {
  readonly message: string;
  readonly retryable: boolean;
  readonly entitlementDenied: boolean;
  /** PER-134: the HTTP status, so Mealprint can pick its state screen (N27). */
  readonly status?: number;
};

export type UsePlanSwap = {
  readonly stage: PlanSwapStage;
  readonly result: PlanSwapResult | null;
  readonly failure: PlanSwapFailure | null;
  readonly run: (input: PlanSwapInput) => Promise<void>;
  readonly reset: () => void;
  /**
   * Drop the call in flight, if any: its answer is ignored when it lands, and
   * the hook is idle (and free for a new `run`) straight away. Used when the
   * person closes the swap panel mid-request (Brad, 15 Dec).
   */
  readonly cancel: () => void;
};

/** The message and next step for a failed swap, in the language on screen. */
export function planSwapFailure(status: number | undefined): PlanSwapFailure {
  if (status === 402) {
    return {
      message: t("train:plans.mealprint.premium"),
      retryable: false,
      entitlementDenied: true,
    };
  }
  if (status === 429) {
    return {
      message: t("train:plans.mealprint.noSwaps"),
      retryable: false,
      entitlementDenied: false,
    };
  }
  if (status === 422) {
    return {
      message: t("train:plans.mealprint.noSwapFit"),
      retryable: true,
      entitlementDenied: false,
    };
  }
  if (status === 503) {
    return {
      message: t("train:plans.mealprint.unavailable"),
      retryable: true,
      entitlementDenied: false,
    };
  }
  return {
    message: t("train:plans.mealprint.offline"),
    retryable: true,
    entitlementDenied: false,
  };
}

export function usePlanSwap(): UsePlanSwap {
  const { api } = useAdapters();
  const [stage, setStage] = useState<PlanSwapStage>("idle");
  const [result, setResult] = useState<PlanSwapResult | null>(null);
  // The status is kept and the message read from it, so it follows the
  // language.
  const [failed, setFailed] = useState<{ status?: number } | null>(null);
  const language = useLanguage();
  const failure = useMemo<PlanSwapFailure | null>(
    () =>
      failed
        ? { ...planSwapFailure(failed.status), status: failed.status }
        : null,
    // The text is read in the language on screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [failed, language],
  );
  // Ref guard: a swap is one meal card's own request — see this file's
  // docstring in `state/plan-flow.ts` on why only one meal can be mid-swap.
  const inFlightRef = useRef(false);
  /** Bumped by `cancel`; a call whose generation is stale is ignored. */
  const generationRef = useRef(0);

  const run = useCallback(
    async (input: PlanSwapInput) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      const generation = generationRef.current;
      setStage("swapping");
      setFailed(null);
      setResult(null);
      try {
        const response = await api.swapPlanMeal(input);
        if (generation !== generationRef.current) return;
        if (!response.ok) {
          setFailed({ status: response.error.status });
          setStage("error");
          return;
        }
        setResult(response.value);
        setStage("ready");
      } finally {
        if (generation === generationRef.current) inFlightRef.current = false;
      }
    },
    [api],
  );

  const reset = useCallback(() => {
    if (inFlightRef.current) return;
    setStage("idle");
    setResult(null);
    setFailed(null);
  }, []);

  const cancel = useCallback(() => {
    generationRef.current += 1;
    inFlightRef.current = false;
    setStage("idle");
    setResult(null);
    setFailed(null);
  }, []);

  return { stage, result, failure, run, reset, cancel };
}
