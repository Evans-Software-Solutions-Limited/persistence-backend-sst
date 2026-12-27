import { describe, it, expect, vi } from "vitest";
import {
  estimateFromPhoto,
  estimateFromText,
  AiUnreadableError,
  AiUnavailableError,
  type MinimalBedrockClient,
} from "../aiEstimation";

/** What the model writes. */
const VALID_ESTIMATE_INPUT = {
  foods: [
    {
      name: "Grilled chicken breast",
      quantity: 2,
      unit: "piece",
      grams: 150,
      kcal: 250,
      protein: 45.5,
      carbs: 1,
      fat: 6,
      confidence: 0.85,
    },
  ],
  overallConfidence: 0.8,
};

/** What the app gets for it. Installed apps read these names. */
const VALID_ESTIMATE = {
  foods: [
    {
      name: "Grilled chicken breast",
      quantity: 2,
      unit: "piece",
      estimatedGrams: 150,
      kcal: 250,
      proteinG: 45.5,
      carbsG: 1,
      fatG: 6,
      confidence: 0.85,
    },
  ],
  overallConfidence: 0.8,
  notes: "",
};

function toolUseResponse(input: unknown) {
  return {
    stop_reason: "tool_use" as const,
    content: [
      {
        type: "tool_use" as const,
        name: "report_estimate",
        input,
      },
    ],
  };
}

function fakeClient(
  createImpl: MinimalBedrockClient["messages"]["create"],
): MinimalBedrockClient {
  return { messages: { create: vi.fn(createImpl) } };
}

describe("estimateFromPhoto", () => {
  it("sends forced tool_choice + tool schema + an image content block", async () => {
    const create = vi.fn<MinimalBedrockClient["messages"]["create"]>(async () =>
      toolUseResponse(VALID_ESTIMATE_INPUT),
    );
    const client: MinimalBedrockClient = { messages: { create } };

    await estimateFromPhoto(
      { imageBase64: "ZmFrZQ==", mediaType: "image/jpeg", mealType: "lunch" },
      { client },
    );

    expect(create).toHaveBeenCalledTimes(1);
    const [params] = create.mock.calls[0];
    expect(params.tool_choice).toEqual({
      type: "tool",
      name: "report_estimate",
    });
    expect(params.tools).toHaveLength(1);
    expect(params.tools[0].name).toBe("report_estimate");
    expect(params.max_tokens).toBe(1500);

    const content = params.messages[0].content;
    const imageBlock = content.find((b) => b.type === "image");
    expect(imageBlock).toMatchObject({
      type: "image",
      source: {
        type: "base64",
        media_type: "image/jpeg",
        data: "ZmFrZQ==",
      },
    });
    const textBlock = content.find((b) => b.type === "text");
    expect(
      textBlock && "text" in textBlock ? textBlock.text : undefined,
    ).toContain("lunch");
  });

  it("returns a well-typed AiEstimate on a happy parse", async () => {
    const client = fakeClient(async () =>
      toolUseResponse(VALID_ESTIMATE_INPUT),
    );

    const result = await estimateFromPhoto(
      { imageBase64: "ZmFrZQ==", mediaType: "image/png" },
      { client },
    );

    expect(result).toEqual(VALID_ESTIMATE);
  });

  it("throws AiUnreadableError when no tool_use block is present", async () => {
    const client = fakeClient(async () => ({
      stop_reason: "end_turn" as const,
      content: [{ type: "text" as const, text: "I cannot help with that." }],
    }));

    await expect(
      estimateFromPhoto(
        { imageBase64: "ZmFrZQ==", mediaType: "image/jpeg" },
        { client },
      ),
    ).rejects.toThrow(AiUnreadableError);
  });

  it("throws AiUnreadableError on an explicit refusal stop_reason", async () => {
    const client = fakeClient(async () => ({
      stop_reason: "refusal" as const,
      content: [],
    }));

    await expect(
      estimateFromPhoto(
        { imageBase64: "ZmFrZQ==", mediaType: "image/jpeg" },
        { client },
      ),
    ).rejects.toThrow(AiUnreadableError);
  });

  it("throws AiUnreadableError when the tool input doesn't match the AiEstimate shape", async () => {
    const client = fakeClient(async () =>
      toolUseResponse({ foods: "not-an-array", overallConfidence: 0.5 }),
    );

    await expect(
      estimateFromPhoto(
        { imageBase64: "ZmFrZQ==", mediaType: "image/jpeg" },
        { client },
      ),
    ).rejects.toThrow(AiUnreadableError);
  });

  it("throws AiUnreadableError when a food item is missing a required numeric field", async () => {
    const client = fakeClient(async () =>
      toolUseResponse({
        foods: [{ ...VALID_ESTIMATE_INPUT.foods[0], kcal: "250" }],
        overallConfidence: 0.8,
      }),
    );

    await expect(
      estimateFromPhoto(
        { imageBase64: "ZmFrZQ==", mediaType: "image/jpeg" },
        { client },
      ),
    ).rejects.toThrow(AiUnreadableError);
  });

  it("throws AiUnreadableError when a numeric field is NaN (typeof number but not finite)", async () => {
    const client = fakeClient(async () =>
      toolUseResponse({
        foods: [{ ...VALID_ESTIMATE_INPUT.foods[0], kcal: Number.NaN }],
        overallConfidence: 0.8,
      }),
    );

    await expect(
      estimateFromPhoto(
        { imageBase64: "ZmFrZQ==", mediaType: "image/jpeg" },
        { client },
      ),
    ).rejects.toThrow(AiUnreadableError);
  });

  it("throws AiUnreadableError when overallConfidence is Infinity", async () => {
    const client = fakeClient(async () =>
      toolUseResponse({
        foods: [VALID_ESTIMATE_INPUT.foods[0]],
        overallConfidence: Number.POSITIVE_INFINITY,
      }),
    );

    await expect(
      estimateFromPhoto(
        { imageBase64: "ZmFrZQ==", mediaType: "image/jpeg" },
        { client },
      ),
    ).rejects.toThrow(AiUnreadableError);
  });

  it("clamps out-of-range numbers instead of rejecting (negative macros → 0, confidence → [0,1])", async () => {
    // Bedrock does not hard-validate tool input against the declared
    // schema minimums — a stray -0.1 g shouldn't discard the estimate.
    const client = fakeClient(async () =>
      toolUseResponse({
        foods: [
          {
            ...VALID_ESTIMATE_INPUT.foods[0],
            fat: -0.4,
            kcal: -12,
            confidence: 1.7,
          },
        ],
        overallConfidence: -0.2,
      }),
    );

    const estimate = await estimateFromPhoto(
      { imageBase64: "ZmFrZQ==", mediaType: "image/jpeg" },
      { client },
    );

    expect(estimate.foods[0].fatG).toBe(0);
    expect(estimate.foods[0].kcal).toBe(0);
    expect(estimate.foods[0].confidence).toBe(1);
    expect(estimate.overallConfidence).toBe(0);
  });

  it("gives a slow photo one 24 s attempt instead of two at 12 s", async () => {
    // PER-104: the first production scan on the Claude API ran past 12 s twice.
    const create = vi.fn(async () => toolUseResponse(VALID_ESTIMATE_INPUT));
    await estimateFromPhoto(
      { imageBase64: "ZmFrZQ==", mediaType: "image/jpeg" },
      { client: { messages: { create } } },
    );
    expect(create).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
      timeout: 24_000,
    });
  });

  it("does not start a second paid attempt after a full-length timeout", async () => {
    vi.useFakeTimers();
    try {
      const create = vi.fn(async () => {
        vi.advanceTimersByTime(24_000);
        throw new Error("Request timed out.");
      });
      await expect(
        estimateFromPhoto(
          { imageBase64: "ZmFrZQ==", mediaType: "image/jpeg" },
          { client: { messages: { create } } },
        ),
      ).rejects.toThrow(AiUnavailableError);
      expect(create).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("retries once on a 5xx error and succeeds on the second attempt", async () => {
    const serverError = Object.assign(new Error("internal error"), {
      status: 500,
    });
    const create = vi
      .fn()
      .mockRejectedValueOnce(serverError)
      .mockResolvedValueOnce(toolUseResponse(VALID_ESTIMATE_INPUT));
    const client: MinimalBedrockClient = { messages: { create } };

    const result = await estimateFromPhoto(
      { imageBase64: "ZmFrZQ==", mediaType: "image/jpeg" },
      { client },
    );

    expect(create).toHaveBeenCalledTimes(2);
    expect(result).toEqual(VALID_ESTIMATE);
  });

  it("resends once after a quick connection failure (no status) and succeeds", async () => {
    const timeoutError = new Error("The operation was aborted");
    const create = vi
      .fn()
      .mockRejectedValueOnce(timeoutError)
      .mockResolvedValueOnce(toolUseResponse(VALID_ESTIMATE_INPUT));
    const client: MinimalBedrockClient = { messages: { create } };

    const result = await estimateFromPhoto(
      { imageBase64: "ZmFrZQ==", mediaType: "image/jpeg" },
      { client },
    );

    expect(create).toHaveBeenCalledTimes(2);
    expect(result).toEqual(VALID_ESTIMATE);
  });

  it("throws AiUnavailableError when both attempts fail", async () => {
    const serverError = Object.assign(new Error("still down"), {
      status: 503,
    });
    const create = vi.fn().mockRejectedValue(serverError);
    const client: MinimalBedrockClient = { messages: { create } };

    await expect(
      estimateFromPhoto(
        { imageBase64: "ZmFrZQ==", mediaType: "image/jpeg" },
        { client },
      ),
    ).rejects.toThrow(AiUnavailableError);
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("does not retry a non-5xx client error and surfaces AiUnavailableError immediately", async () => {
    const clientError = Object.assign(new Error("bad request"), {
      status: 400,
    });
    const create = vi.fn().mockRejectedValue(clientError);
    const client: MinimalBedrockClient = { messages: { create } };

    await expect(
      estimateFromPhoto(
        { imageBase64: "ZmFrZQ==", mediaType: "image/jpeg" },
        { client },
      ),
    ).rejects.toThrow(AiUnavailableError);
    expect(create).toHaveBeenCalledTimes(1);
  });
});

describe("estimateFromText", () => {
  it("sends the description in a text-only content block with forced tool use", async () => {
    const create = vi
      .fn()
      .mockResolvedValue(toolUseResponse(VALID_ESTIMATE_INPUT));
    const client: MinimalBedrockClient = { messages: { create } };

    await estimateFromText(
      { description: "a bowl of porridge with banana" },
      { client },
    );

    expect(create).toHaveBeenCalledTimes(1);
    const [params] = create.mock.calls[0];
    expect(params.tool_choice).toEqual({
      type: "tool",
      name: "report_estimate",
    });
    expect(params.messages[0].content).toHaveLength(1);
    expect(params.messages[0].content[0].type).toBe("text");
    expect(params.messages[0].content[0].text).toContain(
      "a bowl of porridge with banana",
    );
  });

  it("returns a well-typed AiEstimate on a happy parse", async () => {
    const client = fakeClient(async () =>
      toolUseResponse(VALID_ESTIMATE_INPUT),
    );

    const result = await estimateFromText(
      { description: "two eggs on toast" },
      { client },
    );

    expect(result).toEqual(VALID_ESTIMATE);
  });

  it("throws AiUnreadableError when no tool_use block is present", async () => {
    const client = fakeClient(async () => ({
      stop_reason: "end_turn" as const,
      content: [{ type: "text" as const, text: "unable to parse" }],
    }));

    await expect(
      estimateFromText({ description: "something" }, { client }),
    ).rejects.toThrow(AiUnreadableError);
  });
});

// PER-174 (canvas N2b): photo items may say where they sit in the photo.
describe("estimateFromPhoto boxes", () => {
  const withBox = (box: unknown) => ({
    ...VALID_ESTIMATE_INPUT,
    foods: [{ ...VALID_ESTIMATE_INPUT.foods[0], box }],
  });

  async function photoWith(input: unknown) {
    const create = vi.fn<MinimalBedrockClient["messages"]["create"]>(async () =>
      toolUseResponse(input),
    );
    const result = await estimateFromPhoto(
      { imageBase64: "ZmFrZQ==", mediaType: "image/jpeg" },
      { client: { messages: { create } } },
    );
    return { result, params: create.mock.calls[0][0] };
  }

  it("asks the photo model for a box per item and returns it", async () => {
    const { result, params } = await photoWith(withBox([0.1, 0.2, 0.3, 0.25]));

    const schema = params.tools[0].input_schema as {
      properties: { foods: { items: { properties: Record<string, unknown> } } };
    };
    expect(schema.properties.foods.items.properties).toHaveProperty("box");
    const text = params.messages[0].content.find((b) => b.type === "text");
    expect(text && "text" in text ? text.text : "").toContain(
      "[left, top, width, height]",
    );
    expect(result.foods[0].box).toEqual({
      x: 0.1,
      y: 0.2,
      width: 0.3,
      height: 0.25,
    });
  });

  it("keeps a box inside the photo", async () => {
    const { result } = await photoWith(withBox([-0.2, 0.9, 0.5, 0.4]));
    expect(result.foods[0].box).toEqual({
      x: 0,
      y: 0.9,
      width: 0.5,
      height: expect.closeTo(0.1, 10),
    });
  });

  it.each([
    ["missing", undefined],
    ["not a list", "top-left"],
    ["holding a non-finite number", [0.1, Number.NaN, 0.2, 0.2]],
    ["holding a word", [0.1, "0.1", 0.2, 0.2]],
    ["a number short", [0.1, 0.1, 0.2]],
    ["a number too long", [0.1, 0.1, 0.2, 0.2, 0.2]],
    ["empty once clamped", [1, 0.1, 0.2, 0.2]],
  ])("drops a box that is %s and keeps the item", async (_label, box) => {
    const { result } = await photoWith(withBox(box));
    expect(result.foods).toHaveLength(1);
    expect(result.foods[0]).not.toHaveProperty("box");
    expect(result.foods[0].name).toBe("Grilled chicken breast");
  });

  it("never returns boxes from a text estimate", async () => {
    const create = vi.fn<MinimalBedrockClient["messages"]["create"]>(async () =>
      toolUseResponse(withBox([0.1, 0.1, 0.2, 0.2])),
    );
    const result = await estimateFromText(
      { description: "chicken" },
      { client: { messages: { create } } },
    );
    const schema = create.mock.calls[0][0].tools[0].input_schema as {
      properties: { foods: { items: { properties: Record<string, unknown> } } };
    };
    expect(schema.properties.foods.items.properties).not.toHaveProperty("box");
    expect(result.foods[0]).not.toHaveProperty("box");
  });
});

describe("estimate shape checks", () => {
  const item = VALID_ESTIMATE_INPUT.foods[0];
  it.each([
    [
      "a macro is missing",
      { ...VALID_ESTIMATE_INPUT, foods: [{ ...item, protein: undefined }] },
    ],
    ["an item is not an object", { ...VALID_ESTIMATE_INPUT, foods: [null] }],
    [
      "an item's name is not a string",
      { ...VALID_ESTIMATE_INPUT, foods: [{ ...item, name: 1 }] },
    ],
    [
      "an item's unit is not a string",
      { ...VALID_ESTIMATE_INPUT, foods: [{ ...item, unit: null }] },
    ],
  ])("rejects the estimate when %s", async (_label, input) => {
    const client = fakeClient(async () => toolUseResponse(input));
    await expect(
      estimateFromPhoto(
        { imageBase64: "ZmFrZQ==", mediaType: "image/jpeg" },
        { client },
      ),
    ).rejects.toThrow(AiUnreadableError);
  });

  it("drops a null box and keeps the item", async () => {
    const client = fakeClient(async () =>
      toolUseResponse({
        ...VALID_ESTIMATE_INPUT,
        foods: [{ ...item, box: null }],
      }),
    );
    const result = await estimateFromPhoto(
      { imageBase64: "ZmFrZQ==", mediaType: "image/jpeg" },
      { client },
    );
    expect(result).toEqual(VALID_ESTIMATE);
  });
});

describe("what the model is asked to write", () => {
  // A scan's wait is mostly the model writing, so nothing the app doesn't use.
  const FOOD = [
    "name",
    "quantity",
    "unit",
    "grams",
    "kcal",
    "protein",
    "carbs",
    "fat",
    "confidence",
  ];
  type Schema = {
    properties: {
      foods: {
        items: { properties: Record<string, unknown>; required: string[] };
      };
    };
    required: string[];
  };
  it.each([
    [
      "photo",
      [...FOOD, "box"],
      (client: MinimalBedrockClient) =>
        estimateFromPhoto(
          { imageBase64: "ZmFrZQ==", mediaType: "image/jpeg" },
          { client },
        ),
    ],
    [
      "text",
      FOOD,
      (client: MinimalBedrockClient) =>
        estimateFromText({ description: "chicken" }, { client }),
    ],
  ])("%s: every field the app uses, and no note", async (_kind, keys, run) => {
    const create = vi.fn<MinimalBedrockClient["messages"]["create"]>(async () =>
      toolUseResponse(VALID_ESTIMATE_INPUT),
    );
    await run({ messages: { create } });
    const params = create.mock.calls[0][0];
    const schema = params.tools[0].input_schema as Schema;
    const items = schema.properties.foods.items;
    expect(Object.keys(items.properties)).toEqual(keys);
    // The box stays optional; everything else must always come back.
    expect(items.required).toEqual(FOOD);
    expect(Object.keys(schema.properties)).toEqual([
      "foods",
      "overallConfidence",
    ]);
    expect(JSON.stringify(params)).not.toContain("notes");
  });
});
