/**
 * Claude-on-Bedrock adapter for Tier B AI nutrition estimation (M9.5).
 * See specs/13-nutrition-tracking/design.md § Revised 2026-07-03 and
 * specs/_shared/cross-cuts.md § 4.
 *
 * The task-agnostic Bedrock client seam (injectable client, retry policy,
 * tool-use lookup) lives in `./aiBedrockClient` and is shared with
 * `recipeExtraction.ts` (Recipes AI). This module keeps only the
 * nutrition-estimate-specific prompts, schema, and shape validation.
 */
import type { Language } from "@persistence/i18n";
import { answerIn } from "../../ai/answerLanguage";
import {
  getDefaultClient,
  createSingleAttempt,
  createWithRetry,
  OPUS_OUTPUT_TOKENS_PER_SECOND,
  PHOTO_TIMEOUT_MS,
  findToolUse,
  clamp01,
  clampNonNegative,
  AiUnreadableError,
  AiUnavailableError,
  type MinimalBedrockClient,
  type ContentBlockParam,
  type MessagesCreateResponse,
} from "./aiBedrockClient";

// Re-exported so existing importers (the estimate + estimate-text
// handlers) keep working unchanged after the extraction.
export { AiUnreadableError, AiUnavailableError };
export type { MinimalBedrockClient } from "./aiBedrockClient";

const PHOTO_MODEL_ID =
  process.env.AI_PHOTO_MODEL_ID ?? "eu.anthropic.claude-opus-4-6-v1";
const TEXT_MODEL_ID =
  process.env.AI_TEXT_MODEL_ID ?? "eu.anthropic.claude-haiku-4-5-20251001-v1:0";

export const MAX_TOKENS = 1500;
/**
 * Room a busy plate needs: the largest production answers are about 2 KB of
 * JSON. Only decides whether a quick failure is worth resending.
 */
export const REALISTIC_PHOTO_OUTPUT_TOKENS = 800;
const TOOL_NAME = "report_estimate";

export type AiFoodItem = {
  name: string;
  quantity: number;
  unit: string;
  estimatedGrams: number;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  confidence: number; // 0..1
  /**
   * PER-174 (canvas N2b): where the item sits in the photo, as fractions
   * (0..1) of the image's width and height from its top-left corner. Photo
   * estimates only, and optional: the model may leave it out, and a box that
   * doesn't parse is dropped rather than failing the estimate.
   */
  box?: AiFoodBox;
};

export type AiFoodBox = { x: number; y: number; width: number; height: number };

export type AiEstimate = {
  foods: AiFoodItem[];
  overallConfidence: number; // 0..1
  /** Always empty: no app version shows it, so the model isn't asked for it. */
  notes: string;
};

// ─── JSON schema for the forced tool ────────────────────────────────────
//
// What the model WRITES, which is not what the API returns. A scan's wait is
// mostly the model writing its answer, so this holds only what the app uses,
// under one-word names, with the box as four numbers. `validateFoodItemShape`
// turns it back into `AiFoodItem`. The numbers keep their names on purpose: an
// unnamed list would be shorter still, but swapped macros would go unnoticed.

const AI_FOOD_ITEM_SCHEMA = {
  type: "object",
  properties: {
    name: { type: "string" },
    quantity: { type: "number", minimum: 0 },
    unit: { type: "string" },
    grams: { type: "number", minimum: 0 },
    kcal: { type: "number", minimum: 0 },
    protein: { type: "number", minimum: 0 },
    carbs: { type: "number", minimum: 0 },
    fat: { type: "number", minimum: 0 },
    confidence: { type: "number", minimum: 0, maximum: 1 },
  },
  required: [
    "name",
    "quantity",
    "unit",
    "grams",
    "kcal",
    "protein",
    "carbs",
    "fat",
    "confidence",
  ],
};

// PER-174: photo items may also say where they sit in the photo.
const AI_FOOD_BOX_SCHEMA = {
  type: "array",
  description: "[left, top, width, height]",
  items: { type: "number", minimum: 0, maximum: 1 },
  minItems: 4,
  maxItems: 4,
};

const AI_PHOTO_FOOD_ITEM_SCHEMA = {
  ...AI_FOOD_ITEM_SCHEMA,
  properties: { ...AI_FOOD_ITEM_SCHEMA.properties, box: AI_FOOD_BOX_SCHEMA },
};

function estimateSchema(itemSchema: object) {
  return {
    type: "object",
    properties: {
      foods: { type: "array", items: itemSchema },
      overallConfidence: { type: "number", minimum: 0, maximum: 1 },
    },
    required: ["foods", "overallConfidence"],
  };
}

const REPORT_PHOTO_ESTIMATE_TOOL = {
  name: TOOL_NAME,
  input_schema: estimateSchema(AI_PHOTO_FOOD_ITEM_SCHEMA),
};

const REPORT_ESTIMATE_TOOL = {
  name: TOOL_NAME,
  input_schema: estimateSchema(AI_FOOD_ITEM_SCHEMA),
};

// ─── Prompts ─────────────────────────────────────────────────────────────

const ROUNDING =
  "Write grams and kcal as whole numbers, protein, carbs and fat to at most 1 decimal place, and everything else to at most 2.";

const PHOTO_INSTRUCTIONS = `You are a nutrition-estimation assistant. Look at the attached photo of food/drink and identify each distinct item visible.

For each item:
- Estimate the portion AS SERVED in the photo, in grams (or millilitres for liquids) — NOT a per-100g reference value.
- Compute kcal, protein (g), carbs (g), and fat (g) for THAT portion, not per 100g.
- If packaging or a nutrition label is visible, use its stated values assuming the whole visible unit was consumed, unless it's clearly partially eaten/poured.
- Infer added cooking fats (oil, butter) from visual cues such as shine, pooling, or frying residue, and fold their calories into the relevant item.
- Do NOT invent items that are not visible in the photo.
- Set each item's confidence (0–1) to reflect your combined certainty about BOTH what the food is AND how big the portion is.
- Set each item's box to where it sits in the photo, as four numbers in this order: [left, top, width, height]. Left and top are its top-left corner, width and height its size, all as fractions (0–1) of the photo's width and height. Leave box out if you can't place the item.

Set overallConfidence (0-1) to your combined confidence across all identified items.

${ROUNDING}

Call the report_estimate tool with your findings. Do not respond with plain text.`;

const TEXT_INSTRUCTIONS = `You are a nutrition-estimation assistant. The user has described a meal in free text (no photo). Read the description and identify each distinct food/drink item mentioned or clearly implied.

For each item:
- Estimate a realistic portion in grams (or millilitres for liquids) based on the description (use standard serving sizes when the user doesn't specify an amount).
- Compute kcal, protein (g), carbs (g), and fat (g) for THAT portion, not per 100g.
- Do NOT invent items that are not mentioned or clearly implied by the description.
- Set each item's confidence (0–1) to reflect your combined certainty about BOTH what the food is AND how big the portion is — text descriptions are inherently less certain than a photo, so confidence should usually be lower than a photo-based estimate for the same food.

Set overallConfidence (0-1) to your combined confidence across all identified items.

${ROUNDING}

Call the report_estimate tool with your findings. Do not respond with plain text.`;

/** The words a person reads in an estimate. */
const ESTIMATE_TEXT =
  "each food's `name` and its `unit` (such as slice or bowl)";

// ─── Public API ──────────────────────────────────────────────────────────

export async function estimateFromPhoto(
  input: {
    imageBase64: string;
    mediaType: "image/jpeg" | "image/png";
    mealType?: string;
    language?: Language;
  },
  deps: { client?: MinimalBedrockClient } = {},
): Promise<AiEstimate> {
  const client = deps.client ?? getDefaultClient();

  const instructions = input.mealType
    ? `${PHOTO_INSTRUCTIONS}\n\nThe user tagged this meal as: ${input.mealType}.`
    : PHOTO_INSTRUCTIONS;

  const content: ContentBlockParam[] = [
    {
      type: "text",
      text: answerIn(input.language, instructions, ESTIMATE_TEXT),
    },
    {
      type: "image",
      source: {
        type: "base64",
        media_type: input.mediaType,
        data: input.imageBase64,
      },
    },
  ];

  const response = await createSingleAttempt(
    client,
    {
      model: PHOTO_MODEL_ID,
      max_tokens: MAX_TOKENS,
      messages: [{ role: "user", content }],
      tools: [REPORT_PHOTO_ESTIMATE_TOOL],
      tool_choice: { type: "tool", name: TOOL_NAME },
      effort: "low",
    },
    PHOTO_TIMEOUT_MS,
    {
      minUsefulTokens: REALISTIC_PHOTO_OUTPUT_TOKENS,
      tokensPerSecond: OPUS_OUTPUT_TOKENS_PER_SECOND,
    },
  );

  return parseEstimateResponse(response, { boxes: true });
}

export async function estimateFromText(
  input: { description: string; language?: Language },
  deps: { client?: MinimalBedrockClient } = {},
): Promise<AiEstimate> {
  const client = deps.client ?? getDefaultClient();

  const content: ContentBlockParam[] = [
    {
      type: "text",
      text: `${answerIn(input.language, TEXT_INSTRUCTIONS, ESTIMATE_TEXT)}\n\nMeal description: "${input.description}"`,
    },
  ];

  const response = await createWithRetry(client, {
    model: TEXT_MODEL_ID,
    max_tokens: MAX_TOKENS,
    messages: [{ role: "user", content }],
    tools: [REPORT_ESTIMATE_TOOL],
    tool_choice: { type: "tool", name: TOOL_NAME },
    effort: "low",
  });

  return parseEstimateResponse(response);
}

// ─── Internal ────────────────────────────────────────────────────────────

/**
 * Find the `report_estimate` tool_use block, validate its `.input` and
 * return it as an `AiEstimate`. Missing block, a refusal
 * stop_reason, or a shape mismatch all raise `AiUnreadableError`.
 */
function parseEstimateResponse(
  response: MessagesCreateResponse,
  opts: { boxes?: boolean } = {},
): AiEstimate {
  const rawInput = findToolUse(response, TOOL_NAME);

  const estimate = validateEstimateShape(rawInput, opts.boxes === true);
  if (!estimate) {
    throw new AiUnreadableError(
      "ai_response_shape_invalid: report_estimate input did not match its schema",
    );
  }

  return estimate;
}

function validateEstimateShape(
  input: unknown,
  boxes: boolean,
): AiEstimate | null {
  if (typeof input !== "object" || input === null) return null;
  const obj = input as Record<string, unknown>;

  if (!Array.isArray(obj.foods)) return null;
  if (!Number.isFinite(obj.overallConfidence)) return null;

  const foods: AiFoodItem[] = [];
  for (const rawItem of obj.foods) {
    const item = validateFoodItemShape(rawItem);
    if (!item) return null;
    const box = boxes ? validateBoxShape(rawItem) : null;
    foods.push(box ? { ...item, box } : item);
  }

  return {
    foods,
    overallConfidence: clamp01(obj.overallConfidence as number),
    notes: "",
  };
}

function validateFoodItemShape(input: unknown): AiFoodItem | null {
  if (typeof input !== "object" || input === null) return null;
  const obj = input as Record<string, unknown>;

  const numericFields = [
    "quantity",
    "grams",
    "kcal",
    "protein",
    "carbs",
    "fat",
    "confidence",
  ] as const;

  for (const field of numericFields) {
    if (!Number.isFinite(obj[field])) return null;
  }
  if (typeof obj.name !== "string") return null;
  if (typeof obj.unit !== "string") return null;

  return {
    name: obj.name,
    quantity: clampNonNegative(obj.quantity as number),
    unit: obj.unit,
    estimatedGrams: clampNonNegative(obj.grams as number),
    kcal: clampNonNegative(obj.kcal as number),
    proteinG: clampNonNegative(obj.protein as number),
    carbsG: clampNonNegative(obj.carbs as number),
    fatG: clampNonNegative(obj.fat as number),
    confidence: clamp01(obj.confidence as number),
  };
}

/**
 * PER-174: an item's box, kept inside the photo. Optional, so anything that
 * doesn't parse (missing, non-finite, empty once clamped) is dropped instead of
 * failing the estimate.
 */
function validateBoxShape(item: unknown): AiFoodBox | null {
  const raw = (item as Record<string, unknown>).box;
  if (!Array.isArray(raw) || raw.length !== 4) return null;
  if (!raw.every((n) => Number.isFinite(n))) return null;
  const [left, top, boxWidth, boxHeight] = raw as number[];
  const x = clamp01(left);
  const y = clamp01(top);
  const width = Math.min(clampNonNegative(boxWidth), 1 - x);
  const height = Math.min(clampNonNegative(boxHeight), 1 - y);
  if (width <= 0 || height <= 0) return null;
  return { x, y, width, height };
}
