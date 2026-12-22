/**
 * Old model against new model, on one route, through the production code path
 * (PER-104). See README.md for the case files. Makes real, billed calls.
 *
 *   ANTHROPIC_API_KEY=... bun scripts/ai-eval/run.ts --route=photo --cases=/abs/photo/cases.json
 *
 * Each call goes through the route's own service function and the shared client
 * seam, so the prompt, schema, effort, `max_tokens` and timeout are the ones the
 * API uses. Only the model id changes.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, extname, join } from "node:path";

import { E1_PHOTOS } from "../../scratchpad/loadout-phase-e/src/e1Fixtures";
import { activeAiProvider } from "../../microservices/core/src/application/ai/provider/aiProvider";
import { AiUsageMeter } from "../../microservices/core/src/application/ai/provider/aiUsageMeter";
import { scanEquipmentFromPhoto } from "../../microservices/core/src/application/loadout/scan/equipmentScanModel";
import {
  getDefaultClient,
  type MinimalBedrockClient,
} from "../../microservices/core/src/application/nutrition/services/aiBedrockClient";
import {
  estimateFromPhoto,
  estimateFromText,
} from "../../microservices/core/src/application/nutrition/services/aiEstimation";
import { extractRecipeFromPhoto } from "../../microservices/core/src/application/nutrition/services/recipeExtraction";
import {
  percentile,
  scoreFood,
  scoreRecipe,
  scoreScan,
  summariseFood,
  summariseRecipe,
  summariseScan,
  type FoodScore,
  type Macros,
  type RecipeScore,
  type RecipeTruth,
  type ScanScore,
} from "./score";

type Case<S> = {
  id: string;
  run: (client: MinimalBedrockClient) => Promise<S>;
};

type Arm = {
  model: string;
  cases: number;
  failures: string[];
  summary: Record<string, number | null>;
  latencyMedianMs: number | null;
  latencyMaxMs: number | null;
  costPerCallUsd: number | null;
  inputTokensMean: number | null;
  outputTokensMean: number | null;
};

function flag(name: string): string | undefined {
  const prefix = `--${name}=`;
  return process.argv.find((a) => a.startsWith(prefix))?.slice(prefix.length);
}

function requireFlag(name: string): string {
  const value = flag(name);
  if (!value) throw new Error(`--${name}=... is required; see README.md`);
  return value;
}

function readCases<T>(file: string): T[] {
  const cases = JSON.parse(readFileSync(file, "utf8")) as T[];
  if (!Array.isArray(cases) || cases.length === 0) {
    throw new Error(`${file} must be a non-empty JSON array`);
  }
  return cases;
}

function image(file: string) {
  const mediaType =
    extname(file).toLowerCase() === ".png"
      ? ("image/png" as const)
      : ("image/jpeg" as const);
  return { imageBase64: readFileSync(file).toString("base64"), mediaType };
}

/** The production client with the model swapped. */
function clientFor(model: string): MinimalBedrockClient {
  const client = getDefaultClient();
  return {
    messages: {
      create: (params, options) =>
        client.messages.create({ ...params, model }, options),
    },
  };
}

const mean = (values: number[]) =>
  values.length === 0
    ? null
    : values.reduce((sum, v) => sum + v, 0) / values.length;

async function runArm<S>(
  model: string,
  cases: ReadonlyArray<Case<S>>,
  summarise: (scores: S[]) => Record<string, number | null>,
): Promise<Arm> {
  const client = clientFor(model);
  const scores: S[] = [];
  const failures: string[] = [];
  const latencies: number[] = [];
  const meters: AiUsageMeter[] = [];

  for (const testCase of cases) {
    const meter = new AiUsageMeter();
    meters.push(meter);
    const startedAt = performance.now();
    try {
      scores.push(await meter.run(() => testCase.run(client)));
    } catch (error) {
      // A timeout or an unreadable answer is a result: users would get an error.
      const reason = error instanceof Error ? error.message : String(error);
      failures.push(`${testCase.id}: ${reason}`);
    }
    latencies.push(Math.round(performance.now() - startedAt));
    console.error(`${model} ${testCase.id} ${latencies.at(-1)}ms`);
  }

  const usage = meters.flatMap((m) => m.total() ?? []);
  return {
    model,
    cases: cases.length,
    failures,
    summary: summarise(scores),
    latencyMedianMs: percentile(latencies, 50),
    latencyMaxMs: percentile(latencies, 100),
    costPerCallUsd: mean(usage.flatMap((u) => u.costUsd ?? [])),
    inputTokensMean: mean(usage.flatMap((u) => u.inputTokens ?? [])),
    outputTokensMean: mean(usage.flatMap((u) => u.outputTokens ?? [])),
  };
}

type RouteRun = (model: string) => Promise<Arm>;

function photoRoute(): RouteRun {
  const file = requireFlag("cases");
  const cases = readCases<Macros & { file: string }>(file).map(
    (row): Case<FoodScore> => ({
      id: row.file,
      run: async (client) =>
        scoreFood(
          row,
          await estimateFromPhoto(image(join(dirname(file), row.file)), {
            client,
          }),
        ),
    }),
  );
  return (model) => runArm(model, cases, summariseFood);
}

function textRoute(): RouteRun {
  const cases = readCases<Macros & { description: string }>(
    requireFlag("cases"),
  ).map(
    (row): Case<FoodScore> => ({
      id: row.description,
      run: async (client) =>
        scoreFood(
          row,
          await estimateFromText({ description: row.description }, { client }),
        ),
    }),
  );
  return (model) => runArm(model, cases, summariseFood);
}

function recipeRoute(): RouteRun {
  const file = requireFlag("cases");
  const cases = readCases<RecipeTruth & { file: string }>(file).map(
    (row): Case<RecipeScore> => ({
      id: row.file,
      run: async (client) =>
        scoreRecipe(
          row,
          await extractRecipeFromPhoto(image(join(dirname(file), row.file)), {
            client,
          }),
        ),
    }),
  );
  return (model) => runArm(model, cases, summariseRecipe);
}

/** Phase E1's seven photos and ground truth; only the photos are off-repo. */
function scanRoute(): RouteRun {
  const photoDir = requireFlag("photos");
  const reference = JSON.parse(
    readFileSync(
      join(import.meta.dirname, "../../packages/seed/data/reference.json"),
      "utf8",
    ),
  ) as { equipmentTypes: Array<{ name: string }> };
  const catalogue = reference.equipmentTypes.map(({ name }) => ({
    id: name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, ""),
    name,
  }));
  const nameById = new Map(catalogue.map((row) => [row.id, row.name]));
  const cases = E1_PHOTOS.map(
    (photo): Case<ScanScore> => ({
      id: photo.file,
      run: async (client) => {
        const result = await scanEquipmentFromPhoto(
          { ...image(join(photoDir, photo.file)), catalogue },
          { client },
        );
        return scoreScan(
          photo,
          result.detections.map((d) => d.equipmentTypeId),
          nameById,
        );
      },
    }),
  );
  return (model) => runArm(model, cases, summariseScan);
}

const ROUTES = {
  photo: {
    models: ["claude-opus-4-6", "claude-opus-5-5"],
    prepare: photoRoute,
  },
  text: {
    models: ["claude-haiku-4-5", "claude-haiku-5-5"],
    prepare: textRoute,
  },
  recipe: {
    models: ["claude-opus-4-6", "claude-opus-5-5"],
    prepare: recipeRoute,
  },
  scan: { models: ["claude-opus-4-6", "claude-opus-5-5"], prepare: scanRoute },
} as const;

async function main(): Promise<void> {
  const name = requireFlag("route");
  if (!Object.hasOwn(ROUTES, name)) {
    throw new Error(`--route must be one of ${Object.keys(ROUTES).join(", ")}`);
  }
  const route = ROUTES[name as keyof typeof ROUTES];

  // On Bedrock the 5.5 ids map to the 4.x models, which would compare a model
  // with itself.
  process.env.AI_PROVIDER = "anthropic";
  if (activeAiProvider() !== "anthropic") {
    throw new Error("ANTHROPIC_API_KEY is required: both models run on it");
  }

  const run = route.prepare();
  // The arms use separate rate limits, so running them together is fair.
  const arms = await Promise.all(route.models.map((model) => run(model)));

  const row = (label: string, pick: (arm: Arm) => number | null) =>
    [label, ...arms.map((a) => pick(a)?.toPrecision(4) ?? "n/a")].join(" | ");
  console.log(
    [
      `${name} | ${arms.map((a) => a.model).join(" | ")}`,
      row("cases", (a) => a.cases),
      row("failures", (a) => a.failures.length),
      ...Object.keys(arms[0].summary).map((key) =>
        row(key, (a) => a.summary[key]),
      ),
      row("latencyMedianMs", (a) => a.latencyMedianMs),
      row("latencyMaxMs", (a) => a.latencyMaxMs),
      row("costPerCallUsd", (a) => a.costPerCallUsd),
    ].join("\n"),
  );
  for (const arm of arms) {
    for (const failure of arm.failures)
      console.log(`${arm.model} ✗ ${failure}`);
  }

  const out = flag("out");
  if (out) writeFileSync(out, JSON.stringify(arms, null, 2));
}

await main();
