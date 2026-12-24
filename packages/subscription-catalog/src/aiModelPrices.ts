/**
 * What a Claude call costs, per model id and provider (PER-104).
 *
 * One table for the whole repo: `ai_usage_log.cost_usd` is computed from it at
 * the AI client seam, and the pre-call estimates in `aiCosts.ts` price their
 * token shapes with it. Keyed by the first-party model id; Bedrock ids are
 * reduced to it by {@link canonicalModelId}.
 *
 * USD per million tokens, Anthropic list price (checked 2026-12-22). Cache
 * writes are the 5-minute rate; nothing here uses the 1-hour one.
 */

export type AiProvider = "bedrock" | "anthropic";

type Rates = {
  readonly input: number;
  readonly output: number;
  readonly cacheRead: number;
  readonly cacheWrite: number;
};

type ModelPrice = Rates & {
  /** A second rate card for the whole call once the prompt passes a size. */
  readonly longPrompt?: Rates & { readonly aboveTokens: number };
};

export const MODEL_PRICE_PER_MTOK = {
  "claude-haiku-4-5": {
    input: 1,
    output: 5,
    cacheRead: 0.1,
    cacheWrite: 1.25,
  },
  "claude-haiku-5-5": {
    input: 0.1,
    output: 0.5,
    cacheRead: 0.01,
    cacheWrite: 0.125,
    longPrompt: {
      aboveTokens: 100_000,
      input: 0.5,
      output: 2.5,
      cacheRead: 0.05,
      cacheWrite: 0.625,
    },
  },
  "claude-opus-4-6": {
    input: 5,
    output: 25,
    cacheRead: 0.5,
    cacheWrite: 6.25,
  },
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
} as const satisfies Record<string, ModelPrice>;

export type PricedModelId = keyof typeof MODEL_PRICE_PER_MTOK;

/** Bedrock charges this on top of list price for in-region (`eu.`) profiles. */
export const BEDROCK_REGIONAL_UPLIFT = 1.1;

/**
 * The first-party model id behind any id we send:
 * `eu.anthropic.claude-haiku-4-5-20251001-v1:0` → `claude-haiku-4-5`.
 */
export function canonicalModelId(modelId: string): string {
  return modelId
    .trim()
    .replace(/^(?:[a-z-]+\.)?anthropic\./, "")
    .replace(/-v\d+(?::\d+)?$/, "")
    .replace(/-\d{8}$/, "");
}

export type CallTokens = {
  /** Uncached input tokens (the API's `input_tokens`). */
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadTokens?: number;
  readonly cacheWriteTokens?: number;
};

/**
 * USD cost of one call from the tokens the API reported. `null` for a model
 * with no price, so the row falls back to the endpoint's estimate instead of
 * counting as free.
 */
export function callCostUsd(
  call: CallTokens & { provider: AiProvider; model: string },
): number | null {
  const id = canonicalModelId(call.model);
  if (!Object.hasOwn(MODEL_PRICE_PER_MTOK, id)) return null;
  const price: ModelPrice = MODEL_PRICE_PER_MTOK[id as PricedModelId];

  const cacheRead = call.cacheReadTokens ?? 0;
  const cacheWrite = call.cacheWriteTokens ?? 0;
  const promptTokens = call.inputTokens + cacheRead + cacheWrite;
  const rates =
    price.longPrompt && promptTokens > price.longPrompt.aboveTokens
      ? price.longPrompt
      : price;

  const listPrice =
    (call.inputTokens * rates.input +
      call.outputTokens * rates.output +
      cacheRead * rates.cacheRead +
      cacheWrite * rates.cacheWrite) /
    1_000_000;
  const regional =
    call.provider === "bedrock" && !call.model.trim().startsWith("global.");
  return regional ? listPrice * BEDROCK_REGIONAL_UPLIFT : listPrice;
}
