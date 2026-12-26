import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import * as schema from "@persistence/db/schema";
import { TRANSLATION_CONSENT_VERSION } from "@persistence/i18n";
import { is, SQL } from "drizzle-orm";
import { getTableConfig, PgDialect, PgTable } from "drizzle-orm/pg-core";
import { drizzle, type PgliteDatabase } from "drizzle-orm/pglite";
import type { TranslatorClient } from "../translator";

/** A real Postgres with the app's tables, for the translation tests. */

const dialect = new PgDialect();
const tables = (Object.values(schema) as unknown[]).filter((t): t is PgTable =>
  is(t, PgTable),
);
/** Made by our own migrations, not from the schema. */
const OURS = new Set([
  "chat_translations",
  "content_translation_reports",
  "content_translations",
  "translation_consents",
]);
export const COACH_TEXT = "20261224090000_content_translations";
export const CLIENT_TEXT = "20261224110000_client_text_translations";
export const CONSENTS = "20261224120000_translation_consents";
const ddl = (table: PgTable) => {
  const { name, columns } = getTableConfig(table);
  return `create table if not exists "${name}" (${columns
    .map((c) => {
      const value = c.hasDefault ? c.default : undefined;
      const initial = is(value, SQL)
        ? ` default ${dialect.sqlToQuery(value).sql}`
        : ["boolean", "number"].includes(typeof value)
          ? ` default ${value as number}`
          : typeof value === "string"
            ? ` default '${value}'`
            : "";
      return `"${c.name}" ${c.enumValues?.length ? "text" : c.getSQLType()}${c.primary ? " primary key" : ""}${initial}`;
    })
    .join(",")});`;
};
/** The cascades an account purge relies on, as the real tables have them. */
const cascades = (table: PgTable) => {
  const { name, foreignKeys } = getTableConfig(table);
  return foreignKeys
    .filter(
      (k) =>
        k.onDelete === "cascade" &&
        k.reference().foreignColumns[0]!.name === "id",
    )
    .map((k) => {
      const { columns, foreignColumns, foreignTable } = k.reference();
      return `alter table "${name}" add foreign key ("${columns[0]!.name}") references "${getTableConfig(foreignTable).name}" ("${foreignColumns[0]!.name}") on delete cascade;`;
    })
    .join("\n");
};
export const sqlFile = (kind: "migrations" | "rollbacks", name: string) =>
  readFileSync(
    new URL(`../../../../../../supabase/${kind}/${name}.sql`, import.meta.url),
    "utf8",
  );

/** Every table but ours, with the cascades. Then run the migrations. */
export async function emptyDatabase(): Promise<PGlite> {
  const pg = await PGlite.create();
  await pg.exec("create role anon; create role authenticated;");
  const mine = tables.filter((t) => !OURS.has(getTableConfig(t).name));
  for (const table of mine) await pg.exec(ddl(table));
  for (const table of mine) await pg.exec(cascades(table));
  return pg;
}

/** The client in this relationship has agreed (H1–H3), as the route saves it. */
export const agree = (
  db: PgliteDatabase<typeof schema>,
  row: { relationshipId: string; trainerId: string; clientId: string },
  more: Partial<typeof schema.translationConsents.$inferInsert> = {},
) =>
  db.insert(schema.translationConsents).values({
    ...row,
    action: "grant",
    consentVersion: TRANSLATION_CONSENT_VERSION,
    source: "chat",
    ...more,
  });

export function drizzleOn(pg: PGlite): PgliteDatabase<typeof schema> {
  const db = drizzle(pg, { schema });
  // postgres.js answers `execute` with the rows themselves.
  const execute = db.execute.bind(db);
  db.execute = (async (query: SQL) =>
    (await execute(query)).rows) as unknown as typeof db.execute;
  return db;
}

export const truncateAll = (pg: PGlite) =>
  pg.exec(
    `truncate ${tables.map((t) => `"${getTableConfig(t).name}"`).join(",")} cascade`,
  );

/** Stands in for Claude, answering each text with `reply`. */
export function fakeClaude(
  reply: (text: string) => { source: string; text: string },
): TranslatorClient {
  return {
    messages: {
      create: async (body) => {
        const content = (body as { messages: { content: string }[] })
          .messages[0]!.content;
        const text = content.split("\n").slice(1, -1).join("\n");
        const answer = reply(text);
        return {
          stop_reason: "tool_use",
          content: [
            {
              type: "tool_use",
              name: "save_translation",
              input: {
                source_language: answer.source,
                translation: answer.text,
              },
            },
          ],
          usage: { input_tokens: 800, output_tokens: 50 },
        };
      },
    },
  };
}
