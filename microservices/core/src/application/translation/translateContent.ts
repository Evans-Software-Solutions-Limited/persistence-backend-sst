import { and, eq, sql } from "drizzle-orm";
import { contentTranslations } from "@persistence/db";
import { getDb } from "@persistence/db/client";
import type { Language } from "@persistence/i18n";
import { AI_COSTS } from "@persistence/subscription-catalog/ai-costs";
import { loadOriginals } from "./contentOriginals";
import type {
  ContentRef,
  ContentTranslationJob,
} from "./contentTranslationQueue";
import { settled, sourceHash, translatedAuthors } from "./contentTranslations";
import { metered } from "./metered";
import {
  mayTranslate,
  type Pair,
  writtenToEachOther,
} from "./translationConsent";
import { translateText } from "./translator";
import { MAX_TRANSLATABLE_CHARS, TranslationError } from "./text";

/**
 * Translates what a coach wrote for a client who has just read it, or what a
 * client wrote for their coach (PER-246).
 *
 * Everything is checked again here, because things change while a job waits:
 * the switch, both languages, both accounts, that they still work together, that
 * the client still agrees, what they still share, and the text itself. Text is held in memory only and never logged.
 */

export const CONTENT_TRANSLATION_ENDPOINT =
  AI_COSTS.content_translation.usageEndpoint;
/** Texts translated per coach per day (UTC). A long form can be 200. */
export const DAILY_LIMIT = 1_000;
/** Texts translated at once. */
const AT_ONCE = 8;
/** No new batch starts after this; the worker is stopped at 120 s. */
const START_WITHIN_MS = 80_000;

export interface ContentOutcome {
  status: "done" | "not_available" | "not_needed" | "limit_reached";
  saved: number;
  /** Not reached in time. The caller queues these again. */
  left: ContentRef[];
}

type Row = Pick<
  typeof contentTranslations.$inferInsert,
  "status" | "text" | "sourceLanguage"
>;

/** Null when the coach's daily limit is reached. Throws when a retry may help. */
async function translateOne(
  text: string,
  language: Language,
  trainerId: string,
): Promise<Row | null> {
  if (text.length > MAX_TRANSLATABLE_CHARS) return { status: "too_long" };
  try {
    const t = await metered(
      {
        userId: trainerId,
        endpoint: CONTENT_TRANSLATION_ENDPOINT,
        dailyLimit: DAILY_LIMIT,
      },
      () => translateText(text, language),
    );
    if (!t) return null;
    return t.sourceLanguage === language || t.text === text.trim()
      ? { status: "not_needed", sourceLanguage: t.sourceLanguage }
      : {
          status: "translated",
          text: t.text,
          sourceLanguage: t.sourceLanguage,
        };
  } catch (err) {
    if (err instanceof TranslationError && err.reason === "unusable") {
      return { status: "unusable" };
    }
    throw err;
  }
}

/**
 * Saves what is still true: a text edited or deleted meanwhile is dropped, and
 * so is everything if either asked to delete their account, or the client no
 * longer agrees to translating what the two write to each other.
 * "gone" when nothing here may be translated any more: the caller must not send
 * the rest of it.
 */
async function save(
  { entity, id }: ContentRef,
  pair: Pair,
  language: Language,
  made: Map<string, Row>,
): Promise<number | "gone"> {
  if (made.size === 0) return 0;
  return getDb().transaction(async (tx) => {
    if (
      !(await mayTranslate(tx, pair, writtenToEachOther(entity), {
        hold: true,
      }))
    ) {
      return "gone";
    }
    const now = await loadOriginals(tx, entity, id, { hold: true });
    if (!now) return "gone";
    const current = new Set(now.texts.map((t) => t && sourceHash(t)));
    const values = [...made]
      .filter(([hash]) => current.has(hash))
      .map(([hash, row]) => ({
        entityType: entity,
        entityId: id,
        language,
        sourceHash: hash,
        ...row,
      }));
    if (values.length === 0) return 0;
    await tx
      .insert(contentTranslations)
      .values(values)
      .onConflictDoUpdate({
        target: [
          contentTranslations.entityId,
          contentTranslations.language,
          contentTranslations.sourceHash,
        ],
        set: {
          status: sql`excluded.status`,
          text: sql`excluded.text`,
          sourceLanguage: sql`excluded.source_language`,
          createdAt: sql`now()`,
        },
        // Only a failed one is replaced; two workers may have raced.
        setWhere: eq(contentTranslations.status, "unusable"),
      });
    return values.length;
  });
}

export async function translateContent(
  job: ContentTranslationJob,
  clock: () => number = Date.now,
): Promise<ContentOutcome> {
  const startedAt = clock();
  let saved = 0;
  let worked = false;
  for (const [index, ref] of job.items.entries()) {
    const originals = await loadOriginals(getDb(), ref.entity, ref.id);
    if (
      !originals?.authorId ||
      (originals.onlyFor && originals.onlyFor !== job.readerId)
    ) {
      continue;
    }
    const { authorId, byClient } = originals;
    // The coach's daily limit counts either way: a client never pays.
    const trainerId = byClient ? job.readerId : authorId;
    const wanted = await translatedAuthors(
      job.readerId,
      byClient ? "coach" : "client",
      [authorId],
    );
    if (!wanted) continue;
    const pair: Pair = {
      trainerId,
      clientId: byClient ? authorId : job.readerId,
    };
    const allowed = () =>
      mayTranslate(getDb(), pair, writtenToEachOther(ref.entity));
    if (!(await allowed())) continue;
    worked = true;
    const { language } = wanted;
    const stored = await getDb()
      .select()
      .from(contentTranslations)
      .where(
        and(
          eq(contentTranslations.entityId, ref.id),
          eq(contentTranslations.language, language),
        ),
      );
    const have = new Set(stored.filter(settled).map((r) => r.sourceHash));
    // What is left has failed before and waited: this is its last try.
    const failedBefore = new Set(
      stored.filter((r) => !settled(r)).map((r) => r.sourceHash),
    );
    const todo = [
      ...new Set(
        originals.texts.filter(
          (t): t is string => !!t && wanted.sends(t, authorId),
        ),
      ),
    ].filter((t) => !have.has(sourceHash(t)));

    for (let at = 0; at < todo.length; at += AT_ONCE) {
      if (clock() - startedAt > START_WITHIN_MS) {
        return { status: "done", saved, left: job.items.slice(index) };
      }
      // The batches before this one took a while.
      if (!(await allowed())) break;
      const batch = todo.slice(at, at + AT_ONCE);
      const results = await Promise.allSettled(
        batch.map((text) => translateOne(text, language, trainerId)),
      );
      const made = new Map<string, Row>();
      results.forEach((r, i) => {
        if (r.status === "fulfilled" && r.value) {
          const hash = sourceHash(batch[i]!);
          const gaveUp =
            r.value.status === "unusable" && failedBefore.has(hash);
          made.set(hash, gaveUp ? { status: "not_needed" } : r.value);
        }
      });
      // What worked is kept, so a retry only pays for the rest.
      const kept = await save(ref, pair, language, made);
      if (kept === "gone") break;
      saved += kept;
      const failed = results.find((r) => r.status === "rejected");
      if (failed) {
        const { reason } = failed as PromiseRejectedResult;
        if (
          reason instanceof TranslationError &&
          reason.reason === "not_available"
        ) {
          return { status: "not_available", saved, left: [] };
        }
        throw reason;
      }
      if (results.some((r) => r.status === "fulfilled" && r.value === null)) {
        return { status: "limit_reached", saved, left: [] };
      }
    }
  }
  return { status: worked ? "done" : "not_needed", saved, left: [] };
}
