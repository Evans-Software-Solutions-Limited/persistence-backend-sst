import { describe, expect, it } from "vitest";
import { AiUsageMeter, currentAiUsageMeter } from "../aiUsageMeter";

describe("AiUsageMeter", () => {
  it("is null until a model is called", () => {
    expect(new AiUsageMeter().total()).toBeNull();
    expect(currentAiUsageMeter()).toBeUndefined();
  });

  it("adds up several calls and prices cached tokens at their own rate", () => {
    const meter = new AiUsageMeter();
    meter.finished("anthropic", "claude-opus-5-5", {
      inputTokens: 1_000,
      outputTokens: 100,
      cacheReadTokens: 10_000,
      cacheWriteTokens: 2_000,
    });
    meter.finished("anthropic", "claude-opus-5-5", {
      inputTokens: 1_000,
      outputTokens: 100,
    });
    const usage = meter.total()!;
    expect(usage.inputTokens).toBe(14_000);
    expect(usage.outputTokens).toBe(200);
    // 2k in at $4, 200 out at $20, 10k read at $0.20, 2k written at $5.
    expect(usage.costUsd).toBeCloseTo(0.008 + 0.004 + 0.002 + 0.01, 10);
  });

  it("leaves the cost unknown for a model with no price", () => {
    const meter = new AiUsageMeter();
    meter.finished("anthropic", "claude-next", {
      inputTokens: 5,
      outputTokens: 5,
    });
    expect(meter.total()).toMatchObject({ inputTokens: 5, costUsd: null });
  });

  it("keeps concurrent requests apart", async () => {
    const request = (tokens: number) => {
      const meter = new AiUsageMeter();
      return meter
        .run(async () => {
          await new Promise((resolve) => setTimeout(resolve, 5));
          currentAiUsageMeter()!.finished("bedrock", "claude-haiku-4-5", {
            inputTokens: tokens,
            outputTokens: 0,
          });
        })
        .then(() => meter.total()!.inputTokens);
    };
    expect(await Promise.all([request(1), request(2), request(3)])).toEqual([
      1, 2, 3,
    ]);
  });
});
