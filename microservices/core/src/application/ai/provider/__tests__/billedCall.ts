import { currentAiUsageMeter, type AiCallUsage } from "../aiUsageMeter";

/** What a handler must log for a {@link billed} call: 1,000 in, 200 out. */
export const BILLED_USAGE: AiCallUsage = {
  provider: "anthropic",
  model: "claude-haiku-4-5",
  inputTokens: 1_000,
  outputTokens: 200,
  costUsd: 0.002,
};

/**
 * Wrap a mocked model service so it reports usage the way the client seam does.
 * It reaches the usage row only if the handler ran the call inside its meter.
 */
export function billed<A extends unknown[], R>(
  service: (...args: A) => R | Promise<R>,
) {
  return async (...args: A): Promise<R> => {
    currentAiUsageMeter()?.finished("anthropic", "claude-haiku-4-5", {
      inputTokens: 1_000,
      outputTokens: 200,
    });
    return service(...args);
  };
}
