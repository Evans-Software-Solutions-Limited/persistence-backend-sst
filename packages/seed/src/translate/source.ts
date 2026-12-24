/**
 * The English side of the exercise translations: the catalogue, the hash that
 * tells us an English text has changed, and the fixed split into batches.
 */

import { createHash } from "node:crypto";

export const FIELDS = [
  "name",
  "description",
  "instructions",
  "accessibility_modifications",
] as const;
export type Field = (typeof FIELDS)[number];
export type Texts = Record<Field, string | null>;

/** A row of `data/exercises.json`. */
export interface CatalogueRow {
  name: string;
  description: string | null;
  instructions: string | null;
  /** No row has one today; the table has the column, so it is carried through. */
  accessibilityModifications?: string | null;
  category: string | null;
  difficultyLevel: string | null;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  equipmentRequired: string[];
}

export interface Batch {
  id: string;
  keys: string[];
}

export const BATCH_SIZE = 40;
export const PILOT_SIZE = 50;

const text = (value: string | null | undefined) => value?.trim() || null;

export function englishTexts(row: CatalogueRow): Texts {
  return {
    name: row.name,
    description: text(row.description),
    instructions: text(row.instructions),
    accessibility_modifications: text(row.accessibilityModifications),
  };
}

/** Changes whenever any translated English field changes, and only then. */
export function sourceHash(row: CatalogueRow): string {
  const english = englishTexts(row);
  return createHash("sha256")
    .update(JSON.stringify(FIELDS.map((field) => english[field])))
    .digest("hex");
}

/** "EZ-bar Curl", "EZ Bar curl" and "ezbar curl" are the same exercise. */
export function sameName(name: string): string {
  return name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

/** Movement words come last in English, so this puts alike exercises together. */
function movementOrder(name: string): string {
  return (name.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
    .reverse()
    .join(" ");
}

function features(row: CatalogueRow): string[] {
  const all = `${row.name} ${row.description ?? ""} ${row.instructions ?? ""}`;
  const words = row.name.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return [
    `category:${row.category}`,
    `level:${row.difficultyLevel}`,
    ...row.primaryMuscles.map((m) => `muscle:${m}`),
    ...row.equipmentRequired.map((e) => `equipment:${e}`),
    `first:${words[0]}`,
    `last:${words.at(-1)}`,
    ...(row.instructions ? [] : ["no instructions"]),
    ...(/\bleft\b|\bright\b/i.test(all) ? ["side"] : []),
    ...(/\d\s*[-–]\s*\d/.test(all) ? ["range"] : []),
    ...(/\d+[- ]?(second|degree|inch|meter|yard)/i.test(all) ? ["unit"] : []),
  ];
}

/** Rows that each add the most the pilot hasn't covered yet. */
function pickPilot(rows: CatalogueRow[]): CatalogueRow[] {
  const byName = Map.groupBy(rows, (row) => sameName(row.name));
  const twins = new Set(
    [...byName.values()]
      .filter((group) => group.length > 1)
      .flatMap((group) => group.map((row) => row.name)),
  );
  const common = new Map<string, number>();
  for (const row of rows)
    for (const feature of features(row))
      common.set(feature, (common.get(feature) ?? 0) + 1);
  const seen = new Set<string>();
  const picked: CatalogueRow[] = [];
  const add = (row: CatalogueRow) => {
    picked.push(row);
    for (const feature of features(row)) seen.add(feature);
  };
  // One exercise that is listed twice, so its naming comes up early.
  for (const row of [...byName.values()].find((g) => g.length > 1) ?? [])
    add(row);
  while (picked.length < Math.min(PILOT_SIZE, rows.length)) {
    let best: CatalogueRow | undefined;
    let bestScore = -1;
    for (const row of rows) {
      if (picked.includes(row) || twins.has(row.name)) continue;
      // Common features first: the pilot should look like the library.
      const score = features(row)
        .filter((feature) => !seen.has(feature))
        .reduce(
          (sum, feature) =>
            sum +
            // Every category, even the one with three exercises.
            (feature.startsWith("category:")
              ? rows.length
              : Math.sqrt(common.get(feature)!)),
          0,
        );
      if (score > bestScore) [best, bestScore] = [row, score];
    }
    if (!best) break;
    add(best);
  }
  return picked;
}

/**
 * Splits the catalogue once and then keeps the split: rows stay in their batch,
 * new rows get batches of their own and removed rows drop out. Batch ids are
 * therefore safe to share between agents and across restarts.
 */
export function planBatches(rows: CatalogueRow[], current: Batch[]): Batch[] {
  const names = new Set(rows.map((row) => row.name));
  const kept = current
    .map((b) => ({ id: b.id, keys: b.keys.filter((key) => names.has(key)) }))
    .filter((b) => b.keys.length > 0);
  const placed = new Set(kept.flatMap((b) => b.keys));
  let left = rows.filter((row) => !placed.has(row.name));
  const batches = [...kept];
  if (current.length === 0) {
    const pilot = pickPilot(rows);
    const half = Math.ceil(pilot.length / 2);
    for (const [i, part] of [pilot.slice(0, half), pilot.slice(half)].entries())
      if (part.length)
        batches.push({ id: `pilot-${i + 1}`, keys: part.map((r) => r.name) });
    left = left.filter((row) => !pilot.includes(row));
  }
  // Two spellings of one exercise stay together, so one agent names both.
  const orders = new Map<string, string>();
  for (const { name } of left) {
    const order = movementOrder(name);
    const known = orders.get(sameName(name));
    if (known === undefined || order < known) orders.set(sameName(name), order);
  }
  const keys = left
    .map(({ name }) => ({ name, order: orders.get(sameName(name))! }))
    .sort((a, b) =>
      a.order < b.order ? -1 : a.order > b.order ? 1 : a.name < b.name ? -1 : 1,
    )
    .map((row) => row.name);
  let next =
    Math.max(0, ...current.map((b) => Number(/^\d+$/.exec(b.id)?.[0] ?? 0))) +
    1;
  for (let from = 0, to; from < keys.length; from = to) {
    to = Math.min(from + BATCH_SIZE, keys.length);
    while (to < keys.length && sameName(keys[to]!) === sameName(keys[to - 1]!))
      to--;
    batches.push({
      id: String(next++).padStart(3, "0"),
      keys: keys.slice(from, to),
    });
  }
  return batches;
}

/** A row of `data/exercises.<language>.json`, written by the kit's `merge`. */
export interface TranslationEntry {
  /** The exact English name. */
  key: string;
  name: string;
  description: string | null;
  instructions: string | null;
  accessibility_modifications: string | null;
  source_hash: string;
  status: "machine" | "reviewed";
}

const optional = (value: unknown) =>
  value === null || value === undefined || typeof value === "string";

/** The properties the seed can't load as they are. None means a good row. */
export function badProperties(value: unknown): (keyof TranslationEntry)[] {
  const row = (value ?? {}) as Partial<Record<keyof TranslationEntry, unknown>>;
  const good: Record<keyof TranslationEntry, boolean> = {
    key: typeof row.key === "string",
    name: typeof row.name === "string" && row.name.trim() !== "",
    description: optional(row.description),
    instructions: optional(row.instructions),
    accessibility_modifications: optional(row.accessibility_modifications),
    source_hash: typeof row.source_hash === "string",
    status: row.status === "machine" || row.status === "reviewed",
  };
  return (Object.keys(good) as (keyof TranslationEntry)[]).filter(
    (property) => !good[property],
  );
}

/** The English has changed since, so the seed shows the English instead. */
export const isStale = (
  entry: Pick<TranslationEntry, "source_hash">,
  english: CatalogueRow,
) => entry.source_hash !== sourceHash(english);
