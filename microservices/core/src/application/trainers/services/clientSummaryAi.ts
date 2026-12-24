import type { Language } from "@persistence/i18n";
import { answerIn } from "../../ai/answerLanguage";
import {
  AiUnavailableError,
  createWithRetry,
  getDefaultClient,
  type ContentBlockParam,
  type MessagesCreateResponse,
  type MinimalBedrockClient,
  type ToolUseResponseBlock,
} from "../../nutrition/services/aiBedrockClient";
import { resolveModelId } from "../../ai/provider/aiProvider";
import {
  AREA_STATUSES,
  parseWeeklySummary,
  type SummaryArea,
  type WeeklySummary,
  type WeeklySummaryEvidence,
} from "./weeklySummary";

/**
 * Claude adapter for the coach AI Client Summary (Coach Mode Phase 6,
 * specs/10-trainer-features/design.md § Module g). The client, provider switch
 * and retry policy come from the shared seam (`nutrition/services/
 * aiBedrockClient`); this module owns the prompt, the tool and the parse.
 *
 * PER-115: the output is the summary by area, `{headline, areas[], ask}`
 * (design B D4), parsed strictly by `parseWeeklySummary`.
 *
 * PRIVACY: the caller passes ONLY `WeeklySummaryEvidence` — adherence counts,
 * the programme week, latest form answers (photo questions removed) and plan
 * meals logged. Never photos, never the coach's private notes, never the
 * food-level entry log. The prompt is grounded strictly in that evidence.
 */

const SUMMARY_MODEL_ID =
  process.env.AI_COACH_SUMMARY_MODEL_ID ??
  "eu.anthropic.claude-haiku-4-5-20251001-v1:0";

const MAX_TOKENS = 700;
/**
 * Re-exported under an unambiguous name so `aiBudget.test.ts` can assert this
 * surface FITS its attempt — the positive case that stops the over-budget
 * inventory from quietly growing to cover everything.
 */
export const COACH_SUMMARY_MAX_TOKENS = MAX_TOKENS;
const TOOL_NAME = "report_summary";

/**
 * Provider unreachable / timed out after the one retry, a refusal, or a
 * response missing the forced tool block. The handler degrades gracefully on
 * this — the card falls back to the raw modules a–f (design.md § Failure
 * fallback), so a generation failure is never a hard error surface.
 */
export class ClientSummaryUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ClientSummaryUnavailableError";
    Object.setPrototypeOf(this, ClientSummaryUnavailableError.prototype);
  }
}

export type { MinimalBedrockClient };

// ─── Forced tool ─────────────────────────────────────────────────────────────

/**
 * The tool schema. `area` is limited to the areas that have evidence, so the
 * model is never offered an area it has no data for (the parser drops any it
 * writes anyway).
 */
export function reportSummaryTool(allowed: readonly SummaryArea[]) {
  return {
    name: TOOL_NAME,
    input_schema: {
      type: "object",
      properties: {
        headline: {
          type: "string",
          description: "One short sentence on the client's week.",
        },
        areas: {
          type: "array",
          description: "One line per area in the facts, and no others.",
          items: {
            type: "object",
            properties: {
              area: { type: "string", enum: [...allowed] },
              status: { type: "string", enum: [...AREA_STATUSES] },
              text: {
                type: "string",
                description: "One short sentence with the numbers.",
              },
            },
            required: ["area", "status", "text"],
          },
        },
        ask: {
          type: "string",
          description: "One thing worth raising at the next check-in.",
        },
      },
      required: ["headline", "areas", "ask"],
    },
  };
}

// Kept short: the facts carry the numbers, the tool schema carries the shape.
const INSTRUCTIONS = `You brief a fitness coach on one client's last 7 days. Use ONLY the JSON facts below and call report_summary.
Facts: training = workouts done in the last 7 days vs the weekly target. calories = days within 10% of target over the last 7 completed days; unlogged days are misses. programme = week of the client's programme. checkIns = their latest form answers. mealPlan = meals from the coach's plans logged in the last 7 completed days.
Status: good = on track, check = worth the coach's attention, info = neutral.
Never invent numbers, foods, workouts or trends. Refer to the client in the third person. Plain text, no emojis.`;

// ─── Public API ──────────────────────────────────────────────────────────────

/**
 * One inference for the summary by area. `allowed` must be non-empty (the
 * route skips the call when no area has evidence). Throws
 * `ClientSummaryUnavailableError` on provider failure, a refusal, or output
 * that fails the strict parse.
 */
export async function generateClientSummary(
  evidence: WeeklySummaryEvidence,
  allowed: readonly SummaryArea[],
  deps: { client?: MinimalBedrockClient; language?: Language } = {},
): Promise<WeeklySummary> {
  const client = deps.client ?? getDefaultClient();

  const content: ContentBlockParam[] = [
    {
      type: "text",
      text: answerIn(
        deps.language,
        INSTRUCTIONS,
        "`headline`, each area's `text` and `ask`",
        // German has no neutral "they", and nobody's pronouns are guessed.
        "Do not guess the client's gender: avoid gendered nouns and pronouns for them by building sentences around the training, the food or the week.",
      ),
    },
    // Compact JSON: no indentation, fewer input tokens.
    { type: "text", text: JSON.stringify(evidence) },
  ];

  const response = await createWithRetry(
    client,
    {
      model: resolveSummaryModelId(),
      max_tokens: MAX_TOKENS,
      messages: [{ role: "user", content }],
      tools: [reportSummaryTool(allowed)],
      tool_choice: { type: "tool", name: TOOL_NAME },
      effort: "low",
    },
    "ai_summary_failed",
  ).catch((error: unknown) => {
    throw error instanceof AiUnavailableError
      ? new ClientSummaryUnavailableError(error.message)
      : error;
  });

  return parseSummaryResponse(response, allowed);
}

/** The model id this service resolves to (for the cache's `model` column). */
export function resolveSummaryModelId(): string {
  return resolveModelId(SUMMARY_MODEL_ID);
}

// ─── Internal ────────────────────────────────────────────────────────────────

/**
 * Pull the `report_summary` tool_use block and parse it strictly. A refusal,
 * a missing tool block or any shape error raises
 * `ClientSummaryUnavailableError` (→ ai_unavailable at the route).
 */
function parseSummaryResponse(
  response: MessagesCreateResponse,
  allowed: readonly SummaryArea[],
): WeeklySummary {
  if (response.stop_reason === "refusal") {
    throw new ClientSummaryUnavailableError("ai_summary_refused");
  }

  if (response.stop_reason === "max_tokens") {
    throw new ClientSummaryUnavailableError("ai_summary_truncated");
  }

  const toolUseBlock = response.content.find(
    (block): block is ToolUseResponseBlock =>
      block.type === "tool_use" && block.name === TOOL_NAME,
  );
  if (!toolUseBlock) {
    throw new ClientSummaryUnavailableError(
      "ai_summary_missing_tool_use: model did not call report_summary",
    );
  }

  const parsed = parseWeeklySummary(toolUseBlock.input, allowed);
  if (!parsed) {
    throw new ClientSummaryUnavailableError("ai_summary_shape_invalid");
  }
  return parsed;
}
