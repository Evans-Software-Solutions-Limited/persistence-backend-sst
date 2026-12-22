/**
 * Open Food Facts loader (M9, 13-nutrition-tracking; DATA_SOURCING.md § 5).
 * Bulk-loads one market's slice of OFF into `foods` so common barcodes resolve
 * locally and food search and Mealprint have a catalogue.
 *
 * Operational tooling, NOT a Lambda. `packages/seed/src/loadOffMarkets.sh` does
 * the download and the heavy filtering (DuckDB over the OFF Parquet dump), then
 * runs this per market; this script maps the filtered NDJSON to `foods` rows
 * (via the unit-tested offMapper) and upserts them in batches.
 *
 *   DATABASE_URL=... bun run microservices/core/src/scripts/seedOpenFoodFacts.ts off-de.jsonl
 *
 * Idempotent: re-running refreshes existing rows (upsert on barcode).
 *
 * ⚠ The tag columns are load-bearing (spec-26, PER-246). A slice projected
 * without `allergens_tags`, `categories_tags`, `ingredients_text` or
 * `ingredients_analysis_tags` maps them to NULL, and `avoidanceFilter` treats
 * NULL as unknown-and-therefore-unsafe, so filtered candidate pools come back
 * empty: "Mealprint can't find anything I can eat".
 *
 * Both kcal and kJ plus OFF quality tags are required: contradictory records
 * are stored as quarantined rows and excluded from search, logging, and
 * Mealprint rather than silently trusting a malformed kcal value.
 *
 * `ingredients_text` is read but never stored: it is the only way to tell
 * "OFF analysed the ingredients and found no allergens" (→ `[]`) from "nobody
 * ever entered ingredients" (→ NULL). See `offMapper.mapOffAllergenTags`.
 */

import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import {
  mapOffProductToFood,
  type OffFoodRow,
} from "../application/nutrition/services/offMapper";
import { FoodRepository } from "../application/repositories/foodRepository";

const BATCH_SIZE = 500;

async function main(): Promise<void> {
  const path = process.argv[2];
  if (!path) {
    console.error(
      "usage: bun run seedOpenFoodFacts.ts <off-products.jsonl>\n" +
        "(packages/seed/src/loadOffMarkets.sh produces it from the OFF Parquet dump)",
    );
    process.exit(1);
  }

  const repo = new FoodRepository();
  const rl = createInterface({
    input: createReadStream(path, { encoding: "utf8" }),
    crlfDelay: Infinity,
  });

  let read = 0;
  let mapped = 0;
  let upserted = 0;
  let batch: OffFoodRow[] = [];
  // Reported per run so a bad dump shows up in the workflow log.
  const invalid = new Map<string, number>();
  let vegan = 0;
  let vegetarian = 0;

  const flush = async (): Promise<void> => {
    if (batch.length === 0) return;
    upserted += await repo.upsertManyFromOff(batch);
    batch = [];
  };

  for await (const line of rl) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    read += 1;
    let product: unknown;
    try {
      product = JSON.parse(trimmed);
    } catch {
      continue; // skip malformed lines
    }
    const row = mapOffProductToFood(product as never);
    if (!row) continue;
    mapped += 1;
    if (!row.nutritionDataValid) {
      const issue = row.nutritionDataIssue ?? "unknown";
      invalid.set(issue, (invalid.get(issue) ?? 0) + 1);
    }
    if (row.ingredientsAnalysisTags?.includes("en:vegan")) vegan += 1;
    if (row.ingredientsAnalysisTags?.includes("en:vegetarian")) {
      vegetarian += 1;
    }
    batch.push(row);
    if (batch.length >= BATCH_SIZE) await flush();
  }
  await flush();

  console.log(
    `[off-seed] done — read=${read} mapped=${mapped} upserted=${upserted}`,
  );
  console.log(
    `[off-seed] invalid=${JSON.stringify(Object.fromEntries(invalid))} vegan=${vegan} vegetarian=${vegetarian}`,
  );
  // postgres.js holds the connection open and keeps the event loop alive;
  // exit explicitly so the script (and `seed:foods`) terminates cleanly.
  process.exit(0);
}

main().catch((err) => {
  console.error("[off-seed] failed", err);
  process.exit(1);
});
