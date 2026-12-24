import { existsSync, readFileSync } from "node:fs";
import { and, eq, inArray, sql } from "drizzle-orm";
import { exercises, exerciseTranslations, type Db } from "@persistence/db";
import {
  badProperties,
  isStale,
  type CatalogueRow,
  type TranslationEntry,
} from "../translate/source";
import { SYSTEM_USER_ID } from "./ensureSystemUser";

const BATCH_SIZE = 500;

/** `null` when there is no file yet: everything stays as it is. */
export function readTranslations(file: URL): TranslationEntry[] | null {
  if (!existsSync(file)) return null;
  const rows = JSON.parse(readFileSync(file, "utf8")) as unknown;
  if (!Array.isArray(rows)) throw new Error(`${file.pathname} is not a list`);
  const seen = new Set<string>();
  for (const row of rows as Partial<TranslationEntry>[]) {
    if (badProperties(row).length)
      throw new Error(`${file.pathname}: bad row ${JSON.stringify(row)}`);
    if (seen.has(row.key!))
      throw new Error(`${file.pathname}: "${row.key}" is there twice`);
    seen.add(row.key!);
  }
  return rows as TranslationEntry[];
}

export interface LoadResult {
  saved: number;
  /** Taken out because the file no longer has a current translation. */
  removed: number;
  /** The English has changed since: shown in English until translated again. */
  stale: string[];
  /** No exercise in the catalogue has this name. */
  unknown: string[];
}

/** Blank text must fall back to English, so it is stored as NULL. */
const text = (value: string | null | undefined) => value?.trim() || null;

/**
 * Makes one language's rows match the file. All or nothing, and safe to run
 * again. Only library exercises are touched, never one a person made.
 */
export async function loadTranslations(
  db: Pick<Db, "transaction">,
  language: "de",
  entries: TranslationEntry[],
  catalogue: CatalogueRow[],
): Promise<LoadResult> {
  const english = new Map(catalogue.map((row) => [row.name, row]));
  const unknown = entries.filter((e) => !english.has(e.key)).map((e) => e.key);
  const known = entries.filter((e) => english.has(e.key));
  const stale = known
    .filter((e) => isStale(e, english.get(e.key)!))
    .map((e) => e.key);
  const current = new Map(
    known
      .filter((e) => !isStale(e, english.get(e.key)!))
      .map((e) => [e.key, e]),
  );

  return db.transaction(async (tx) => {
    const library = await tx
      .select({ id: exercises.id, name: exercises.name })
      .from(exercises)
      .where(eq(exercises.createdBy, SYSTEM_USER_ID));
    const values = library.flatMap(({ id, name }) => {
      const entry = current.get(name);
      return entry
        ? [
            {
              exerciseId: id,
              language,
              name: entry.name.trim(),
              description: text(entry.description),
              instructions: text(entry.instructions),
              accessibilityModifications: text(
                entry.accessibility_modifications,
              ),
              sourceHash: entry.source_hash,
              status: entry.status,
            },
          ]
        : [];
    });
    for (let i = 0; i < values.length; i += BATCH_SIZE)
      await tx
        .insert(exerciseTranslations)
        .values(values.slice(i, i + BATCH_SIZE))
        .onConflictDoUpdate({
          target: [
            exerciseTranslations.exerciseId,
            exerciseTranslations.language,
          ],
          set: {
            name: sql`excluded.name`,
            description: sql`excluded.description`,
            instructions: sql`excluded.instructions`,
            accessibilityModifications: sql`excluded.accessibility_modifications`,
            sourceHash: sql`excluded.source_hash`,
            status: sql`excluded.status`,
            updatedAt: sql`now()`,
          },
        });

    const keep = new Set(values.map((value) => value.exerciseId));
    const stored = await tx
      .select({ id: exerciseTranslations.exerciseId })
      .from(exerciseTranslations)
      .where(eq(exerciseTranslations.language, language));
    const gone = stored.map((row) => row.id).filter((id) => !keep.has(id));
    for (let i = 0; i < gone.length; i += BATCH_SIZE)
      await tx
        .delete(exerciseTranslations)
        .where(
          and(
            eq(exerciseTranslations.language, language),
            inArray(
              exerciseTranslations.exerciseId,
              gone.slice(i, i + BATCH_SIZE),
            ),
          ),
        );
    return { saved: values.length, removed: gone.length, stale, unknown };
  });
}
