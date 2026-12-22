import {
  canonicalModelId,
  type AiProvider,
} from "@persistence/subscription-catalog/ai-costs";

/**
 * Which provider serves Claude, and how a request is worded for each model
 * (PER-104). Callers describe one request; everything that differs between
 * Bedrock and the Claude API, or between model generations, is decided here.
 */

export type { AiProvider };

export type AiEffort = "low" | "medium" | "high";

let warnedMissingKey = false;

/**
 * `AI_PROVIDER` picks the provider; anything but `anthropic` means Bedrock.
 *
 * With no API key the Claude API cannot work, so the call goes to Bedrock
 * instead of failing. That is also the safe direction for data: Bedrock is the
 * provider the published privacy policy names.
 */
export function activeAiProvider(): AiProvider {
  if (process.env.AI_PROVIDER?.trim() !== "anthropic") return "bedrock";
  if (process.env.ANTHROPIC_API_KEY?.trim()) return "anthropic";
  if (!warnedMissingKey) {
    warnedMissingKey = true;
    console.error(
      "[ai-provider] AI_PROVIDER is anthropic but ANTHROPIC_API_KEY is empty; using Bedrock",
    );
  }
  return "bedrock";
}

/**
 * The Bedrock profile for each model. The 5.5 models map to the 4.x profile
 * they replace: those are the ones the AWS accounts are granted, and it makes
 * `AI_PROVIDER=bedrock` a complete rollback with no model ids to change. Once a
 * 5.5 profile is granted, set its full Bedrock id in the route's env var; full
 * ids are used as they are.
 */
const BEDROCK_MODEL_IDS: Readonly<Record<string, string>> = {
  "claude-haiku-4-5": "eu.anthropic.claude-haiku-4-5-20251001-v1:0",
  "claude-haiku-5-5": "eu.anthropic.claude-haiku-4-5-20251001-v1:0",
  "claude-opus-4-6": "eu.anthropic.claude-opus-4-6-v1",
  "claude-opus-5-5": "eu.anthropic.claude-opus-4-6-v1",
};

/** The id `provider` knows a configured model by. Accepts either form. */
export function resolveModelId(
  configured: string,
  provider: AiProvider = activeAiProvider(),
): string {
  if (provider === "anthropic") return canonicalModelId(configured);
  if (configured.includes("anthropic.")) return configured;
  return BEDROCK_MODEL_IDS[canonicalModelId(configured)] ?? configured;
}

type ModelTraits = {
  /** Rejects `tool_choice: {type: "tool"}` with a 400. */
  readonly rejectsForcedTool: boolean;
};

/**
 * Models that think by default, take an effort level, and count about 30% more
 * tokens for the same text. A model not listed gets the request exactly as the
 * caller wrote it, which is what Haiku 4.5 and Opus 4.6 need (Haiku 4.5 rejects
 * `effort` outright).
 */
const ADAPTIVE_MODELS: Readonly<Record<string, ModelTraits>> = {
  "claude-haiku-5-5": { rejectsForcedTool: false },
  "claude-opus-5-5": { rejectsForcedTool: true },
};

/** Headroom for the newer tokenizer (up to 1.35× the older one's count). */
export const TOKENIZER_GROWTH = 1.35;

/** Extra `max_tokens` where the model may think first; thinking counts too. */
export const THINKING_ALLOWANCE_TOKENS = 1_024;

type Json = Record<string, unknown>;

export type AiRequest = {
  model: string;
  max_tokens: number;
  messages: Array<{ role: "user"; content: string | unknown[] }>;
  system?: string;
  tools?: Array<{ name: string; input_schema: Json }>;
  tool_choice?: { type: "tool"; name: string };
  effort?: AiEffort;
};

/**
 * The request body for `request.model` on `provider`.
 *
 * `receivableTokens` is how much output the attempt's timeout can receive. It
 * caps the tokenizer headroom where the output is only the tool call, so a
 * ceiling sized to its timeout stays inside it. It never lowers what the caller
 * asked for.
 */
export function buildProviderRequest(
  request: AiRequest,
  provider: AiProvider,
  receivableTokens: number = Number.POSITIVE_INFINITY,
): Json & { model: string } {
  const { effort, ...body } = request;
  const model = resolveModelId(request.model, provider);
  const canonical = canonicalModelId(model);
  const traits = Object.hasOwn(ADAPTIVE_MODELS, canonical)
    ? ADAPTIVE_MODELS[canonical]
    : undefined;
  if (!traits) return { ...body, model };

  const scaled = Math.ceil(request.max_tokens * TOKENIZER_GROWTH);
  const shaped: Json & { model: string } = {
    ...body,
    model,
    output_config: { effort: effort ?? "low" },
  };

  if (request.tool_choice && !traits.rejectsForcedTool) {
    // A forced tool call skips thinking, so only the tokenizer needs room.
    shaped.max_tokens = Math.min(
      scaled,
      Math.max(request.max_tokens, receivableTokens),
    );
    return shaped;
  }

  shaped.max_tokens = scaled + THINKING_ALLOWANCE_TOKENS;
  if (request.tool_choice) {
    shaped.tool_choice = { type: "auto", disable_parallel_tool_use: true };
    shaped.tools = request.tools?.map((tool) => ({
      ...tool,
      strict: true,
      input_schema: toStrictSchema(tool.input_schema),
    }));
    // `auto` lets the model answer in prose, so ask for the call. A response
    // without one is already handled: `findToolUse` raises AiUnreadableError.
    shaped.messages = withClosingInstruction(
      request.messages,
      `Respond only by calling the ${request.tool_choice.name} tool, exactly once.`,
    );
  }
  return shaped;
}

function withClosingInstruction(
  messages: AiRequest["messages"],
  text: string,
): AiRequest["messages"] {
  return messages.map((message, index) => {
    if (index !== messages.length - 1) return message;
    const content =
      typeof message.content === "string"
        ? [{ type: "text", text: message.content }]
        : message.content;
    return { ...message, content: [...content, { type: "text", text }] };
  });
}

/** JSON Schema limits that strict tools reject. */
const UNSUPPORTED_LIMITS = [
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "multipleOf",
  "minLength",
  "maxLength",
  "minItems",
  "maxItems",
] as const;

/**
 * A schema strict tools accept: objects closed, limits moved into the
 * description where the model can still read them. Nothing is lost by dropping
 * them from the schema: every caller clamps or validates ranges itself.
 */
export function toStrictSchema(schema: Json): Json {
  const out: Json = {};
  const limits: string[] = [];
  for (const [key, value] of Object.entries(schema)) {
    if ((UNSUPPORTED_LIMITS as readonly string[]).includes(key)) {
      limits.push(`${key} ${String(value)}`);
    } else if (key === "properties") {
      out.properties = Object.fromEntries(
        Object.entries(value as Record<string, Json>).map(([name, child]) => [
          name,
          toStrictSchema(child),
        ]),
      );
    } else if (key === "items") {
      out.items = toStrictSchema(value as Json);
    } else {
      out[key] = value;
    }
  }
  if (schema.type === "object") out.additionalProperties = false;
  if (limits.length > 0) {
    const note = `(${limits.join(", ")})`;
    out.description =
      typeof schema.description === "string"
        ? `${schema.description} ${note}`
        : note;
  }
  return out;
}
