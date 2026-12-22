import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildProviderRequest,
  resolveModelId,
  toStrictSchema,
} from "../aiProvider";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function provider() {
  vi.resetModules();
  return (await import("../aiProvider")).activeAiProvider;
}

describe("activeAiProvider", () => {
  it("is Bedrock unless AI_PROVIDER is anthropic", async () => {
    const active = await provider();
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    vi.stubEnv("AI_PROVIDER", undefined);
    expect(active()).toBe("bedrock");
    vi.stubEnv("AI_PROVIDER", "typo");
    expect(active()).toBe("bedrock");
    vi.stubEnv("AI_PROVIDER", "anthropic");
    expect(active()).toBe("anthropic");
  });

  it("stays on Bedrock with no key, and says so once", async () => {
    const active = await provider();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("AI_PROVIDER", "anthropic");
    vi.stubEnv("ANTHROPIC_API_KEY", " ");
    expect(active()).toBe("bedrock");
    expect(active()).toBe("bedrock");
    expect(error).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0][0]).toContain("ANTHROPIC_API_KEY");
  });
});

describe("resolveModelId", () => {
  it("accepts either form of id for either provider", () => {
    const haiku = "eu.anthropic.claude-haiku-4-5-20251001-v1:0";
    expect(resolveModelId(haiku, "anthropic")).toBe("claude-haiku-4-5");
    expect(resolveModelId("claude-haiku-4-5", "bedrock")).toBe(haiku);
    expect(resolveModelId(haiku, "bedrock")).toBe(haiku);
  });

  it("uses a full Bedrock 5.5 id as given, for when one is granted", () => {
    const id = "eu.anthropic.claude-opus-5-5";
    expect(resolveModelId(id, "bedrock")).toBe(id);
  });

  it("passes an id it has no Bedrock profile for through unchanged", () => {
    expect(resolveModelId("claude-next", "bedrock")).toBe("claude-next");
  });
});

describe("buildProviderRequest", () => {
  const request = {
    model: "claude-haiku-5-5",
    max_tokens: 1_000,
    messages: [{ role: "user" as const, content: "hello" }],
    tools: [{ name: "t", input_schema: { type: "object" } }],
    tool_choice: { type: "tool" as const, name: "t" },
  };

  it("keeps a forced tool call inside what the attempt can receive", () => {
    const max = (receivable?: number) =>
      buildProviderRequest(request, "anthropic", receivable).max_tokens;
    expect(max()).toBe(1_350);
    expect(max(1_200)).toBe(1_200);
    // Never below what the caller asked for.
    expect(max(500)).toBe(1_000);
  });

  it("asks Opus 5.5 for the tool call in words, after the caller's content", () => {
    const body = buildProviderRequest(
      { ...request, model: "claude-opus-5-5", effort: "medium" },
      "anthropic",
    );
    expect(body.output_config).toEqual({ effort: "medium" });
    expect(body.messages).toEqual([
      {
        role: "user",
        content: [
          { type: "text", text: "hello" },
          {
            type: "text",
            text: "Respond only by calling the t tool, exactly once.",
          },
        ],
      },
    ]);
    // The caller's own request is not modified.
    expect(request.messages[0].content).toBe("hello");
  });
});

describe("toStrictSchema", () => {
  it("closes every object and keeps limits as text", () => {
    expect(
      toStrictSchema({
        type: "object",
        properties: {
          items: {
            type: "array",
            maxItems: 3,
            items: {
              type: "object",
              properties: {
                score: { type: "number", minimum: 0, maximum: 1 },
                id: { type: ["string", "null"], description: "An id." },
                // A property may share a keyword's name.
                minimum: { type: "number", description: "Low.", minimum: 0 },
              },
              required: ["score"],
            },
          },
        },
        required: ["items"],
      }),
    ).toEqual({
      type: "object",
      additionalProperties: false,
      properties: {
        items: {
          type: "array",
          description: "(maxItems 3)",
          items: {
            type: "object",
            additionalProperties: false,
            properties: {
              score: { type: "number", description: "(minimum 0, maximum 1)" },
              id: { type: ["string", "null"], description: "An id." },
              minimum: { type: "number", description: "Low. (minimum 0)" },
            },
            required: ["score"],
          },
        },
      },
      required: ["items"],
    });
  });
});
