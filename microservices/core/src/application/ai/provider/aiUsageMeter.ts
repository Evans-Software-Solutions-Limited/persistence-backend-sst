import { AsyncLocalStorage } from "node:async_hooks";
import {
  callCostUsd,
  type AiProvider,
  type CallTokens,
} from "@persistence/subscription-catalog/ai-costs";

/** What one request's model calls used, as written to `ai_usage_log`. */
export type AiCallUsage = {
  provider: AiProvider;
  /** The id sent to the provider, so regional pricing stays explainable. */
  model: string;
  /** Every prompt token, cached ones included. Null when none was reported. */
  inputTokens: number | null;
  outputTokens: number | null;
  /** Null when no call reported usage, or its model has no price. */
  costUsd: number | null;
};

const current = new AsyncLocalStorage<AiUsageMeter>();

/**
 * Collects provider, model and token usage for the model calls one request
 * makes, so its `ai_usage_log` row carries the real cost.
 *
 * The seam reports to whichever meter is running rather than returning usage,
 * because the row is written in the handler's `finally` on every path — and a
 * response we then reject as unreadable (422) was still billed. A returned
 * value never gets there; a thrown one would lose it.
 *
 * A failed attempt reports no tokens. If a retry then succeeds, only the
 * successful attempt's cost is known.
 */
export class AiUsageMeter {
  private usage: AiCallUsage | null = null;

  /** Run `fn` with this meter collecting every model call inside it. */
  run<T>(fn: () => Promise<T>): Promise<T> {
    return current.run(this, fn);
  }

  /** A request is about to be sent. */
  started(provider: AiProvider, model: string): void {
    this.usage = {
      inputTokens: null,
      outputTokens: null,
      costUsd: null,
      ...this.usage,
      provider,
      model,
    };
  }

  /** The provider answered and reported what it billed. */
  finished(provider: AiProvider, model: string, tokens: CallTokens): void {
    this.started(provider, model);
    const usage = this.usage!;
    usage.inputTokens =
      (usage.inputTokens ?? 0) +
      tokens.inputTokens +
      (tokens.cacheReadTokens ?? 0) +
      (tokens.cacheWriteTokens ?? 0);
    usage.outputTokens = (usage.outputTokens ?? 0) + tokens.outputTokens;
    const cost = callCostUsd({ provider, model, ...tokens });
    if (cost !== null) usage.costUsd = (usage.costUsd ?? 0) + cost;
  }

  /** Null when no model was called. */
  total(): AiCallUsage | null {
    return this.usage;
  }
}

/** The meter for the request in progress, if its handler started one. */
export function currentAiUsageMeter(): AiUsageMeter | undefined {
  return current.getStore();
}
