import { createHash } from "node:crypto";
import {
  and,
  eq,
  exists,
  gte,
  inArray,
  isNull,
  ne,
  or,
  type SQL,
} from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import {
  contentTranslations,
  profiles,
  ptClientRelationships,
  type TranslatedEntity,
} from "@persistence/db";
import { getDb } from "@persistence/db/client";
import type { Language } from "@persistence/i18n";
import {
  languagesOffered,
  recipientLanguages,
} from "../notifications/text/recipientLanguage";
import {
  type ContentRef,
  contentTranslationQueue,
} from "./contentTranslationQueue";
import { hasWords } from "./text";
import { translationOn } from "./translationSwitch";

/**
 * Finds translations of coach-written text for the client reading it
 * (PER-246, L9). Callers have already read the originals through their own
 * access rules and pass them in: this never decides what someone may read, it
 * only adds to it. The original is never replaced.
 *
 * Nothing here can reach the Claude API. A text with no translation yet is
 * queued (`translateContent.ts`), and the reader sees the original until then.
 */

/** What a response carries beside an original. */
export interface ShownTranslation {
  /** For "report translation" (`translationReportHandler.ts`). */
  id: string;
  text: string;
  sourceLanguage: string | null;
}

/** Originals of one parent row, and the coach who wrote them. */
export interface CoachText extends ContentRef {
  trainerId: string | null;
  texts: (string | null | undefined)[];
}

/**
 * A failed text is tried once more after this long, if someone still reads it.
 * If that fails too it is stored as `not_needed`, so no text costs more than
 * two calls (`translateContent.ts`).
 *
 * Shorter than a day on purpose. The app comes back 24 hours after its read
 * (`translationsDueAt`), but this wait starts when the worker saves, a little
 * later. At 24 hours that visit would always be just too early.
 */
export const RETRY_UNUSABLE_AFTER_MS = 20 * 60 * 60 * 1000;
/** Parent rows queued by one read. A later read queues the rest. */
export const MAX_QUEUED_PER_READ = 50;

export const sourceHash = (text: string): string =>
  createHash("sha256").update(text, "utf8").digest("hex");

/** Whether a stored row still answers for its text. */
export const settled = (row: { status: string; createdAt: Date }): boolean =>
  row.status !== "unusable" ||
  row.createdAt.getTime() > Date.now() - RETRY_UNUSABLE_AFTER_MS;

/**
 * Which of these coaches' words this person gets translated, and into what:
 * coaches actively coaching them now, whose account isn't being deleted and
 * who use another language. Ending coaching therefore stops it at once.
 */
export async function translatedCoaches(
  readerId: string,
  trainerIds: string[],
): Promise<{ language: Language; coaches: Set<string> } | null> {
  if (!translationOn() || !languagesOffered() || trainerIds.length === 0) {
    return null;
  }
  const rows = await getDb()
    .select({ id: ptClientRelationships.trainerId })
    .from(ptClientRelationships)
    .innerJoin(profiles, eq(profiles.id, ptClientRelationships.trainerId))
    .where(
      and(
        eq(ptClientRelationships.clientId, readerId),
        inArray(ptClientRelationships.trainerId, [...new Set(trainerIds)]),
        eq(ptClientRelationships.status, "active"),
        eq(ptClientRelationships.isAiTrainer, false),
        ne(ptClientRelationships.trainerId, readerId),
        isNull(profiles.deletedAt),
      ),
    );
  if (rows.length === 0) return null;
  const languageOf = await recipientLanguages([
    readerId,
    ...rows.map((r) => r.id),
  ]);
  const language = languageOf(readerId);
  const coaches = new Set(
    rows.map((r) => r.id).filter((id) => languageOf(id) !== language),
  );
  return coaches.size > 0 ? { language, coaches } : null;
}

/**
 * `{ translatedInto }` for a list an app keeps and refreshes with `?since=`:
 * when it changes, what the app saved may be missing translations, or hold
 * ones no longer offered, so it reads everything again. `{}` while off.
 */
export async function translatedInto(
  readerId: string,
): Promise<{ translatedInto?: Language }> {
  if (!translationOn() || !languagesOffered()) return {};
  return { translatedInto: (await recipientLanguages([readerId]))(readerId) };
}

export class Translations {
  private readonly found: Map<string, ShownTranslation>;

  /** Some of it should be translated and isn't yet, whatever the reason. */
  readonly pending: boolean;

  constructor(
    found: Map<string, ShownTranslation> = new Map(),
    pending = false,
  ) {
    this.found = found;
    this.pending = pending;
  }

  static key = (id: string, hash: string) => `${id}|${hash}`;

  one(id: string, text: string | null | undefined): ShownTranslation | null {
    if (!text || this.found.size === 0) return null;
    return this.found.get(Translations.key(id, sourceHash(text))) ?? null;
  }

  /** `{ translations: { name: … } }` for the fields that have one, or `{}`. */
  of<F extends string>(
    id: string,
    fields: Record<F, string | null | undefined>,
  ): { translations?: Partial<Record<F, ShownTranslation>> } {
    const translations: Partial<Record<F, ShownTranslation>> = {};
    for (const field of Object.keys(fields) as F[]) {
      const shown = this.one(id, fields[field]);
      if (shown) translations[field] = shown;
    }
    return Object.keys(translations).length > 0 ? { translations } : {};
  }
}

export async function translationsFor(
  readerId: string,
  items: CoachText[],
): Promise<Translations> {
  try {
    const wanted = await translatedCoaches(
      readerId,
      items.flatMap((i) => (i.trainerId ? [i.trainerId] : [])),
    );
    if (!wanted) return new Translations();
    const theirs = items.filter(
      (i) => i.trainerId && wanted.coaches.has(i.trainerId),
    );
    if (theirs.length === 0) return new Translations();
    const rows = await getDb()
      .select()
      .from(contentTranslations)
      .where(
        and(
          inArray(contentTranslations.entityId, [
            ...new Set(theirs.map((i) => i.id)),
          ]),
          eq(contentTranslations.language, wanted.language),
        ),
      );
    const known = new Set<string>();
    const failedOnce = new Set<string>();
    const found = new Map<string, ShownTranslation>();
    for (const row of rows) {
      const key = Translations.key(row.entityId, row.sourceHash);
      if (settled(row)) known.add(key);
      if (row.status === "unusable") failedOnce.add(key);
      if (row.text !== null) {
        found.set(key, {
          id: row.id,
          text: row.text,
          sourceLanguage: row.sourceLanguage,
        });
      }
    }
    const missing = new Map<string, ContentRef>();
    for (const { entity, id, texts } of theirs) {
      if (
        texts.some(
          (t) =>
            t && hasWords(t) && !known.has(Translations.key(id, sourceHash(t))),
        )
      ) {
        missing.set(id, { entity, id });
      }
    }
    if (missing.size > 0) {
      await contentTranslationQueue()
        .send({
          readerId,
          items: [...missing.values()].slice(0, MAX_QUEUED_PER_READ),
        })
        .catch(() => console.warn("[content-translation] not queued"));
    }
    // One waiting for its second try is still to come: the app must come back.
    const waiting = theirs.some(({ id, texts }) =>
      texts.some(
        (t) => t && failedOnce.has(Translations.key(id, sourceHash(t))),
      ),
    );
    return new Translations(found, missing.size > 0 || waiting);
  } catch (err) {
    // The originals must still be shown. No message: a query error can quote.
    console.error(
      `[content-translation] lookup failed: ${err instanceof Error ? err.name : "unknown error"}`,
    );
    return new Translations(new Map(), true);
  }
}

/**
 * For `?since=` reads: also send a row whose translation was made at or
 * after `since`, or an offline app would keep only the original. Undefined (no
 * change to the query) while translation is off.
 */
export function translatedSince(
  since: Date,
  ...ids: PgColumn[]
): SQL | undefined {
  if (!translationOn() || !languagesOffered()) return undefined;
  return exists(
    getDb()
      .select({ id: contentTranslations.id })
      .from(contentTranslations)
      .where(
        and(
          or(...ids.map((id) => eq(contentTranslations.entityId, id))),
          eq(contentTranslations.status, "translated"),
          gte(contentTranslations.createdAt, since),
        ),
      ),
  );
}

export type { TranslatedEntity };
