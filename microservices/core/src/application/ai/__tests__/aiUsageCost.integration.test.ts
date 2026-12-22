import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";

/**
 * PER-104 on a real Postgres: the migration, the usage row and the spend budget
 * that reads it.
 */

const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@persistence/db/client", () => ({ getDb: () => holder.db }));

import {
  AI_COSTS,
  callCostUsd,
  costPerCall,
} from "@persistence/subscription-catalog/ai-costs";
import { AiUsageLogRepository } from "../../repositories/aiUsageLogRepository";
import { AiUsageMeter } from "../provider/aiUsageMeter";
import { spentInWindowUsd } from "../aiBudget";

const MIGRATION = "20261222120000_ai_usage_log_model_cost.sql";
const ALICE = "00000000-0000-4000-8000-00000000000a";
const BOB = "00000000-0000-4000-8000-00000000000b";
const PHOTO = "/nutrition/ai/estimate";

function sqlFile(folder: "migrations" | "rollbacks"): string {
  let dir = dirname(fileURLToPath(import.meta.url));
  while (dir !== dirname(dir)) {
    const file = resolve(dir, "supabase", folder, MIGRATION);
    if (existsSync(file)) return readFileSync(file, "utf8");
    dir = dirname(dir);
  }
  throw new Error(`Could not locate ${MIGRATION}`);
}

const pg = new PGlite();
const repo = new AiUsageLogRepository();

beforeAll(async () => {
  holder.db = drizzle(pg);
  // The table as it stands before PER-104, holding an older row.
  await pg.exec(`
    create table ai_usage_log (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null,
      endpoint text not null,
      request_size_bytes integer,
      response_size_bytes integer,
      ms integer,
      created_at timestamptz default now()
    );
    insert into ai_usage_log (user_id, endpoint) values ('${ALICE}', '${PHOTO}');
  `);
  await pg.exec(sqlFile("migrations"));
  await pg.exec(sqlFile("migrations"));
});
afterAll(() => pg.close());
beforeEach(() =>
  pg.exec("delete from ai_usage_log where cost_usd is not null"),
);

async function photoCall(
  userId: string,
  provider: "bedrock" | "anthropic",
  model: string,
) {
  const meter = new AiUsageMeter();
  meter.finished(provider, model, { inputTokens: 1_500, outputTokens: 400 });
  await repo.record({
    userId,
    endpoint: PHOTO,
    requestSizeBytes: 1,
    responseSizeBytes: 1,
    ms: 1,
    usage: meter.total(),
  });
}

const ESTIMATE = costPerCall(AI_COSTS.nutrition_photo.profile);
const cost = (provider: "bedrock" | "anthropic", model: string) =>
  callCostUsd({ provider, model, inputTokens: 1_500, outputTokens: 400 })!;

it("keeps older rows through the migration and prices them from the estimate", async () => {
  expect(await spentInWindowUsd(ALICE)).toBeCloseTo(ESTIMATE, 10);
});

it("the budget follows the new model's price after a switch", async () => {
  await photoCall(ALICE, "bedrock", "eu.anthropic.claude-opus-4-6-v1");
  const before = (await spentInWindowUsd(ALICE)) - ESTIMATE;
  expect(before).toBeCloseTo(cost("bedrock", "claude-opus-4-6"), 7);

  await photoCall(ALICE, "anthropic", "claude-opus-5-5");
  const added = (await spentInWindowUsd(ALICE)) - ESTIMATE - before;
  // Same tokens: $5/$25 plus 10% on Bedrock, then $4/$20 on the Claude API.
  expect(before).toBeCloseTo(0.01925, 7);
  expect(added).toBeCloseTo(0.014, 7);
});

it("keeps a cost of a fraction of a cent, and one user's spend from another's", async () => {
  const meter = new AiUsageMeter();
  meter.finished("anthropic", "claude-haiku-5-5", {
    inputTokens: 300,
    outputTokens: 100,
  });
  await repo.record({
    userId: BOB,
    endpoint: "resolve-ingredient",
    requestSizeBytes: null,
    responseSizeBytes: null,
    ms: null,
    usage: meter.total(),
  });
  await photoCall(ALICE, "anthropic", "claude-opus-5-5");
  expect(await spentInWindowUsd(BOB)).toBeCloseTo(0.00008, 9);
});

it("records a reserved call's cost, only on its owner's row", async () => {
  const id = "00000000-0000-4000-8000-000000000001";
  const reserved = await repo.reserveForUserToday({
    userId: BOB,
    endpoint: "/recipes/import",
    limit: 5,
    requestSizeBytes: 10,
    id,
  });
  expect(reserved).toBe(true);
  const meter = new AiUsageMeter();
  meter.finished("anthropic", "claude-haiku-4-5", {
    inputTokens: 4_000,
    outputTokens: 900,
  });
  const settle = (userId: string) =>
    repo.recordReservedUsage({ userId, id, ms: 42, usage: meter.total() });
  const row = async () =>
    (
      await pg.query<Record<string, unknown>>(
        "select ms, provider, model, input_tokens, output_tokens, cost_usd from ai_usage_log where id = $1",
        [id],
      )
    ).rows[0];

  await settle(ALICE);
  expect(await row()).toMatchObject({ ms: null, provider: null });

  await settle(BOB);
  expect(await row()).toEqual({
    ms: 42,
    provider: "anthropic",
    model: "claude-haiku-4-5",
    input_tokens: 4_000,
    output_tokens: 900,
    cost_usd: "0.00850000",
  });
});

it("rolls back twice and forward again without losing rows", async () => {
  const columns = async () =>
    (
      await pg.query<{ column_name: string }>(
        "select column_name from information_schema.columns where table_name = 'ai_usage_log'",
      )
    ).rows.map((r) => r.column_name);
  await pg.exec(sqlFile("rollbacks"));
  await pg.exec(sqlFile("rollbacks"));
  expect(await columns()).not.toContain("cost_usd");
  await pg.exec(sqlFile("migrations"));
  expect(await columns()).toEqual(
    expect.arrayContaining([
      "provider",
      "model",
      "input_tokens",
      "output_tokens",
      "cost_usd",
    ]),
  );
  expect(await spentInWindowUsd(ALICE)).toBeCloseTo(ESTIMATE, 10);
});
