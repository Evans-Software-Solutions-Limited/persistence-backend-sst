import { describe, expect, it } from "vitest";
import { callCostUsd, canonicalModelId } from "./aiModelPrices";

const M = 1_000_000;

describe("canonicalModelId", () => {
  it.each([
    ["eu.anthropic.claude-haiku-4-5-20251001-v1:0", "claude-haiku-4-5"],
    ["eu.anthropic.claude-opus-4-6-v1", "claude-opus-4-6"],
    ["anthropic.claude-opus-5-5", "claude-opus-5-5"],
    ["global.anthropic.claude-haiku-5-5", "claude-haiku-5-5"],
    ["claude-haiku-4-5-20251001", "claude-haiku-4-5"],
    [" claude-opus-5-5 ", "claude-opus-5-5"],
  ])("reduces %s to %s", (id, expected) => {
    expect(canonicalModelId(id)).toBe(expected);
  });
});

describe("callCostUsd", () => {
  it.each([
    ["claude-haiku-4-5", 1, 5],
    ["claude-opus-4-6", 5, 25],
    ["claude-opus-5-5", 4, 20],
  ])("prices %s at list on the Claude API", (model, input, output) => {
    const base = { provider: "anthropic", model } as const;
    expect(
      callCostUsd({ ...base, inputTokens: M, outputTokens: 0 }),
    ).toBeCloseTo(input, 10);
    expect(
      callCostUsd({ ...base, inputTokens: 0, outputTokens: M }),
    ).toBeCloseTo(output, 10);
  });

  it("adds 10% on a Bedrock EU profile, and none on a global one", () => {
    const tokens = { provider: "bedrock", inputTokens: M, outputTokens: 0 };
    expect(
      callCostUsd({
        ...tokens,
        provider: "bedrock",
        model: "eu.anthropic.claude-opus-4-6-v1",
      }),
    ).toBeCloseTo(5.5, 10);
    expect(
      callCostUsd({
        ...tokens,
        provider: "bedrock",
        model: "global.anthropic.claude-opus-4-6-v1",
      }),
    ).toBeCloseTo(5, 10);
  });

  it("moves Haiku 5.5 to its second rate card above 100k prompt tokens", () => {
    const base = {
      provider: "anthropic",
      model: "claude-haiku-5-5",
      outputTokens: 1_000,
    } as const;
    expect(callCostUsd({ ...base, inputTokens: 100_000 })).toBeCloseTo(
      0.01 + 0.0005,
      10,
    );
    // Cached tokens count towards the prompt's size.
    expect(
      callCostUsd({ ...base, inputTokens: 1, cacheReadTokens: 100_000 }),
    ).toBeCloseTo((0.5 + 5_000 + 2_500) / M, 10);
  });

  it("prices cache reads and writes at their own rates", () => {
    expect(
      callCostUsd({
        provider: "anthropic",
        model: "claude-opus-5-5",
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: M,
        cacheWriteTokens: M,
      }),
    ).toBeCloseTo(5.2, 10);
  });

  it("returns null, not zero, for a model with no price", () => {
    const tokens = { inputTokens: 1, outputTokens: 1 };
    expect(
      callCostUsd({ provider: "anthropic", model: "claude-new", ...tokens }),
    ).toBeNull();
    expect(
      callCostUsd({ provider: "anthropic", model: "toString", ...tokens }),
    ).toBeNull();
  });
});
