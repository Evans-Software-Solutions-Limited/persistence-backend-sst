import { inArray } from "drizzle-orm";
import { profiles } from "@persistence/db";
import { getDb } from "@persistence/db/client";
import {
  DEFAULT_LANGUAGE,
  type Language,
  languageToUse,
  offeredLanguages,
} from "@persistence/i18n";
import type { DbOrTx } from "../../repositories/personalRecordsRepository";

/** The languages this stage may write in: production has no German yet. */
const offered = () =>
  offeredLanguages(process.env.SHOW_UNRELEASED_LANGUAGES !== "1");

/** Whether there is any language but English to write in. */
export const languagesOffered = (): boolean => offered().length > 1;

/**
 * The language to write to each person in (PER-246). Someone who never chose
 * one gets English. While English is the only language on offer nothing is
 * read, so production behaves exactly as it did.
 */
export async function recipientLanguages(
  userIds: readonly string[],
  db?: DbOrTx,
): Promise<(userId: string) => Language> {
  const languages = new Map<string, Language>();
  if (languagesOffered() && userIds.length > 0) {
    const rows = await (db ?? getDb())
      .select({ id: profiles.id, language: profiles.language })
      .from(profiles)
      .where(inArray(profiles.id, [...new Set(userIds)]));
    for (const row of rows)
      languages.set(row.id, languageToUse(row.language, offered()));
  }
  return (userId) => languages.get(userId) ?? DEFAULT_LANGUAGE;
}

export async function recipientLanguage(
  userId: string,
  db?: DbOrTx,
): Promise<Language> {
  return (await recipientLanguages([userId], db))(userId);
}
