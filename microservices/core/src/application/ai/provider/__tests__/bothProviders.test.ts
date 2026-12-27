/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * PER-104: every model call in the backend, through the real client seam, on
 * both providers and on both model generations. Only the two SDK constructors
 * are faked, so the request each provider receives is the real one.
 */

const sdk = vi.hoisted(() => ({
  bedrockOptions: [] as any[],
  anthropicOptions: [] as any[],
  calls: [] as Array<{ provider: string; body: any; options: any }>,
  respond: null as unknown as (body: any) => unknown,
}));

function fakeSdk(provider: string, seen: any[]) {
  return class {
    constructor(options: unknown) {
      seen.push(options);
    }
    messages = {
      create: async (body: any, options: any) => {
        sdk.calls.push({ provider, body, options });
        return sdk.respond(body);
      },
    };
  };
}
vi.mock("@anthropic-ai/bedrock-sdk", () => ({
  AnthropicBedrock: fakeSdk("bedrock", sdk.bedrockOptions),
}));
vi.mock("@anthropic-ai/sdk", () => ({
  default: fakeSdk("anthropic", sdk.anthropicOptions),
}));

const MACROS = { kcal: 320, proteinG: 10, carbsG: 55, fatG: 6 };
const FOOD = {
  name: "Porridge",
  quantity: 1,
  unit: "bowl",
  grams: 300,
  kcal: 320,
  protein: 10,
  carbs: 55,
  fat: 6,
  confidence: 0.8,
};
const ESTIMATE = { foods: [FOOD], overallConfidence: 0.8 };
const RECIPE = {
  title: "Dal",
  servings: 4,
  timeMinutes: 30,
  ingredients: [{ name: "red lentils", quantity: 200, unit: "g" }],
  steps: ["Boil."],
  confidence: 0.9,
  notes: null,
};
const IMAGE = { imageBase64: "AAAA", mediaType: "image/jpeg" as const };
const CANDIDATE: any = {
  kind: "food",
  id: "c1",
  name: "Greek yogurt",
  ...MACROS,
  servingLabel: "170 g",
  servingBasis: "declared",
  maxServings: 2,
  allergenTags: [],
  categoryTags: [],
  isOwn: false,
};
const MEAL_CONTEXT = {
  steer: null,
  candidates: [CANDIDATE],
  dietaryPatterns: [],
  avoidAllergens: [],
  avoidFoods: [],
  likedFoods: [],
  effortLevel: "balanced" as const,
  locale: "en-GB",
};
const exercise = (id: string): any => ({
  id,
  name: id,
  category: "strength",
  difficultyLevel: "intermediate",
  movementType: null,
  primaryMuscles: ["m"],
  secondaryMuscles: [],
  equipmentRequired: [],
  thumbnailUrl: null,
});

type Call = {
  name: string;
  tier: "haiku" | "opus";
  /** What the model puts in the tool call, or in text for the recipe import. */
  output: unknown;
  text?: true;
  run: () => Promise<unknown>;
  expected: unknown;
};

const CALLS: Call[] = [
  {
    name: "photo estimate",
    tier: "opus",
    output: ESTIMATE,
    run: async () =>
      (
        await import("../../../nutrition/services/aiEstimation")
      ).estimateFromPhoto(IMAGE),
    expected: { foods: [{ name: "Porridge", ...MACROS }] },
  },
  {
    name: "text estimate",
    tier: "haiku",
    output: ESTIMATE,
    run: async () =>
      (
        await import("../../../nutrition/services/aiEstimation")
      ).estimateFromText({ description: "porridge" }),
    expected: { foods: [{ name: "Porridge", ...MACROS }] },
  },
  {
    name: "recipe extraction",
    tier: "opus",
    output: RECIPE,
    run: async () =>
      (
        await import("../../../nutrition/services/recipeExtraction")
      ).extractRecipeFromPhoto(IMAGE),
    expected: { title: "Dal", steps: ["Boil."] },
  },
  {
    name: "food macros",
    tier: "haiku",
    output: { name: "Lentils", ...MACROS, confidence: 0.8 },
    run: async () =>
      (
        await import("../../../nutrition/services/recipeExtraction")
      ).estimateFoodMacros({ name: "lentils" }),
    expected: { name: "Lentils", kcal: 320 },
  },
  {
    name: "recipe macros",
    tier: "haiku",
    output: { ...MACROS, confidence: 0.8 },
    run: async () =>
      (
        await import("../../../nutrition/services/recipeExtraction")
      ).estimateRecipeMacros({
        ingredients: ["200 g lentils"],
        servings: 4,
      } as any),
    expected: { kcal: 320 },
  },
  {
    name: "recipe import",
    tier: "haiku",
    text: true,
    output: { name: "Rice", ingredients: ["100g rice"], steps: ["Boil it."] },
    run: async () =>
      (
        await import("../../../recipes/services/aiRecipeFromText")
      ).extractRecipeFromText("Rice\nIngredients\n100g rice\nMethod\nBoil it."),
    expected: { name: "Rice", extractionMethod: "ai" },
  },
  {
    name: "equipment scan",
    tier: "opus",
    output: {
      detected: [{ equipmentTypeId: "bar", label: "Barbell", confidence: 0.9 }],
      notes: "",
    },
    run: async () =>
      (
        await import("../../../loadout/scan/equipmentScanModel")
      ).scanEquipmentFromPhoto({
        ...IMAGE,
        catalogue: [{ id: "bar", name: "Barbell" }] as any,
      }),
    expected: { detections: [{ equipmentTypeId: "bar" }] },
  },
  {
    name: "Loadout re-map",
    tier: "haiku",
    output: { rows: [{ sortOrder: 1, exerciseId: "db", reason: "fits" }] },
    run: async () =>
      (await import("../../../loadout/engine/remapModel")).selectSubstitutes({
        workoutName: "Upper",
        plan: [
          {
            rowKey: 1,
            sortOrder: 1,
            source: exercise("bb"),
            needsSwap: true,
            missingEquipment: [],
            supersetGroup: null,
            targetSets: 3,
            targetRepsMin: 5,
            targetRepsMax: 8,
            targetDurationSeconds: null,
            restSeconds: 90,
            notes: null,
          },
        ],
        candidates: [exercise("db")],
        equipmentTypeIds: [],
        lookups: { muscleNames: new Map(), equipmentNames: new Map() },
      }),
    expected: {
      selections: new Map([[1, expect.objectContaining({ reason: "fits" })]]),
    },
  },
  {
    name: "meal suggestion",
    tier: "haiku",
    output: {
      suggestions: [
        {
          name: "Yogurt",
          reason: "protein",
          items: [{ candidateId: "c1", servings: 1 }],
        },
      ],
    },
    run: async () =>
      (
        await import("../../../nutrition/mealprint/ai/suggestModel")
      ).composeSuggestions({
        ...MEAL_CONTEXT,
        shape: "either",
        occasion: "on_plan",
        remaining: MACROS,
        maxMealKcal: 620,
        maxCheatMealKcal: 1500,
      }),
    expected: { suggestions: [{ name: "Yogurt" }] },
  },
  {
    name: "day plan (and meal swap)",
    tier: "haiku",
    output: {
      meals: [
        {
          name: "Breakfast",
          reason: "protein",
          logSlot: "breakfast",
          items: [{ candidateId: "c1", servings: 1 }],
        },
      ],
    },
    run: async () =>
      (
        await import("../../../nutrition/mealprint/ai/planModel")
      ).composeDayPlan({ ...MEAL_CONTEXT, target: MACROS, mealsPerDay: 2 }),
    expected: { meals: [{ name: "Breakfast" }] },
  },
  {
    name: "coach summary",
    tier: "haiku",
    output: {
      headline: "Steady week.",
      areas: [{ area: "training", status: "good", text: "4 of 4." }],
      ask: "What helped?",
    },
    run: async () =>
      (
        await import("../../../trainers/services/clientSummaryAi")
      ).generateClientSummary(
        { training: { done: 4, target: 4, state: "on_track" } } as any,
        ["training"],
      ),
    expected: { headline: "Steady week." },
  },
];

const MODEL_VARS = {
  opus: [
    "AI_PHOTO_MODEL_ID",
    "AI_RECIPE_MODEL_ID",
    "AI_EQUIPMENT_SCAN_MODEL_ID",
  ],
  haiku: [
    "AI_TEXT_MODEL_ID",
    "AI_COACH_SUMMARY_MODEL_ID",
    "AI_LOADOUT_REMAP_MODEL_ID",
    "AI_MEAL_MODEL_ID",
  ],
};

function configure(
  provider: "bedrock" | "anthropic",
  models?: { haiku: string; opus: string },
) {
  vi.stubEnv("AI_PROVIDER", provider);
  vi.stubEnv("ANTHROPIC_API_KEY", provider === "anthropic" ? "test-key" : "");
  for (const tier of ["haiku", "opus"] as const) {
    for (const name of MODEL_VARS[tier]) vi.stubEnv(name, models?.[tier]);
  }
}

const V5 = { haiku: "claude-haiku-5-5", opus: "claude-opus-5-5" };

/** Answers like the API: thinking first on the 5.5 models that think. */
function answer(call: Call, stopReason?: string) {
  sdk.respond = (body) => ({
    stop_reason: stopReason ?? (call.text ? "end_turn" : "tool_use"),
    content: [
      ...(body.output_config && body.tool_choice?.type !== "tool"
        ? [{ type: "thinking", thinking: "", signature: "s" }]
        : []),
      call.text
        ? { type: "text", text: JSON.stringify(call.output) }
        : { type: "tool_use", name: body.tools[0].name, input: call.output },
    ],
    usage: {
      input_tokens: 1_000,
      output_tokens: 200,
      cache_read_input_tokens: 0,
      cache_creation_input_tokens: null,
    },
  });
}

async function metered(run: () => Promise<unknown>) {
  const { AiUsageMeter } = await import("../aiUsageMeter");
  const meter = new AiUsageMeter();
  const result = await meter.run(run);
  return { result, usage: meter.total() };
}

beforeEach(() => {
  vi.resetModules();
  sdk.calls = [];
  sdk.bedrockOptions.length = 0;
  sdk.anthropicOptions.length = 0;
});
afterEach(() => vi.unstubAllEnvs());

describe.each(CALLS)("$name", (call) => {
  it("on Bedrock sends the 4.x request and records Bedrock's price", async () => {
    configure("bedrock");
    answer(call);
    const { result, usage } = await metered(call.run);

    expect(result).toMatchObject(call.expected as object);
    expect(sdk.calls).toHaveLength(1);
    const { provider, body } = sdk.calls[0];
    expect(provider).toBe("bedrock");
    expect(body.model).toMatch(/^eu\.anthropic\.claude-(haiku-4-5|opus-4-6)/);
    // Haiku 4.5 rejects `effort`, and no model knows our own field.
    expect(body).not.toHaveProperty("output_config");
    expect(body).not.toHaveProperty("effort");
    if (!call.text) expect(body.tool_choice.type).toBe("tool");
    const list = call.tier === "opus" ? 0.01 : 0.002;
    expect(usage).toMatchObject({
      provider: "bedrock",
      model: body.model,
      inputTokens: 1_000,
      outputTokens: 200,
    });
    expect(usage!.costUsd).toBeCloseTo(list * 1.1, 10);
  });

  it("on the Claude API with today's models only the id and price change", async () => {
    configure("bedrock");
    answer(call);
    await call.run();
    vi.resetModules();
    configure("anthropic");
    const { result, usage } = await metered(call.run);

    expect(result).toMatchObject(call.expected as object);
    const [bedrock, anthropic] = sdk.calls;
    expect(anthropic.provider).toBe("anthropic");
    expect(anthropic.body.model).toBe(
      call.tier === "opus" ? "claude-opus-4-6" : "claude-haiku-4-5",
    );
    expect({ ...anthropic.body, model: "" }).toEqual({
      ...bedrock.body,
      model: "",
    });
    expect(usage!.provider).toBe("anthropic");
    expect(usage!.costUsd).toBeCloseTo(call.tier === "opus" ? 0.01 : 0.002, 10);
  });

  it("on the 5.5 models sends a request they accept and reads the answer", async () => {
    configure("bedrock");
    answer(call);
    await call.run();
    vi.resetModules();
    configure("anthropic", V5);
    const { result, usage } = await metered(call.run);

    expect(result).toMatchObject(call.expected as object);
    const [old, { body }] = sdk.calls;
    expect(body.model).toBe(V5[call.tier]);
    expect(body.output_config).toEqual({ effort: "low" });
    expect(body.max_tokens).toBeGreaterThanOrEqual(old.body.max_tokens);
    if (call.tier === "opus") {
      // A forced tool is a 400 on Opus 5.5.
      expect(body.tool_choice).toEqual({
        type: "auto",
        disable_parallel_tool_use: true,
      });
      expect(body.tools[0].strict).toBe(true);
      expect(body.tools[0].input_schema.additionalProperties).toBe(false);
      expect(JSON.stringify(body.tools[0].input_schema)).not.toMatch(
        /"(minimum|maximum|minItems|maxItems|minLength|maxLength)":/,
      );
    } else if (!call.text) {
      expect(body.tool_choice).toEqual(old.body.tool_choice);
    }
    expect(usage!.costUsd).toBeCloseTo(
      call.tier === "opus" ? 0.008 : 0.0002,
      10,
    );
  });

  it("rolls back to Bedrock with AI_PROVIDER alone, 5.5 ids left in place", async () => {
    configure("bedrock", V5);
    answer(call);
    const { result } = await metered(call.run);
    expect(result).toMatchObject(call.expected as object);
    expect(sdk.calls[0].provider).toBe("bedrock");
    expect(sdk.calls[0].body.model).toMatch(
      /^eu\.anthropic\.claude-(haiku-4-5|opus-4-6)/,
    );
  });

  it("refuses an answer cut off at max_tokens, and still records its cost", async () => {
    configure("anthropic", V5);
    answer(call, "max_tokens");
    const { AiUsageMeter } = await import("../aiUsageMeter");
    const meter = new AiUsageMeter();
    const outcome = await meter.run(call.run).catch((e: unknown) => e);
    if (call.text) expect(outcome).toBeNull();
    else expect(outcome).toBeInstanceOf(Error);
    expect(meter.total()!.costUsd).toBeGreaterThan(0);
  });
});

describe("the client", () => {
  it.each(["bedrock", "anthropic"] as const)(
    "on %s leaves retries to the seam, so attempts cannot outlive the Lambda",
    async (provider) => {
      configure(provider);
      const seam = await import("../../../nutrition/services/aiBedrockClient");
      seam.getDefaultClient();
      const [options] =
        provider === "bedrock" ? sdk.bedrockOptions : sdk.anthropicOptions;
      expect(options).toMatchObject({
        maxRetries: 0,
        timeout: seam.CLIENT_TIMEOUT_MS,
      });
    },
  );

  it("records the model when the provider fails without billing", async () => {
    configure("anthropic");
    sdk.respond = () => {
      throw Object.assign(new Error("bad request"), { status: 400 });
    };
    const { AiUsageMeter } = await import("../aiUsageMeter");
    const meter = new AiUsageMeter();
    await expect(meter.run(CALLS[1].run)).rejects.toThrow(/ai_estimation/);
    expect(meter.total()).toEqual({
      provider: "anthropic",
      model: "claude-haiku-4-5",
      inputTokens: null,
      outputTokens: null,
      costUsd: null,
    });
  });
});

// PER-259 — the rule must reach the model on either provider.
it.each(["bedrock", "anthropic"] as const)(
  "the day plan's breakfast rule reaches the model on %s",
  async (provider) => {
    configure(provider, V5);
    const call = CALLS.find((c) => c.name.startsWith("day plan"))!;
    answer(call);
    await call.run();
    expect(JSON.stringify(sdk.calls[0].body.messages)).toContain(
      "Breakfast must be a dish people commonly eat in the morning",
    );
  },
);
