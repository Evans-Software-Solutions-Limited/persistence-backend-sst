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
import { alias, type PgColumn } from "drizzle-orm/pg-core";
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
import { accountsLive } from "./accountsLive";
import {
  agreedWith,
  agreementsMark,
  writtenToEachOther,
} from "./translationConsent";
import { hasWords, isBareAnswer } from "./text";
import { translationOn } from "./translationSwitch";

/**
 * Finds translations of coach-written text for the client reading it
 * (PER-246, L9), and of client-written text for their coach. Callers have
 * already read the originals through their own access rules and pass them in: this never decides what someone may read, it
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

/** The same for a client's words. */
export interface ClientText extends ContentRef {
  clientId: string;
  texts: string[];
}

interface WrittenText extends ContentRef {
  authorId: string | null;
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

interface Wanted {
  language: Language;
  authors: Set<string>;
  /** Whether a text by this author has anything to translate. */
  sends: (text: string, authorId: string) => boolean;
}

/**
 * Whose words, of these people's, this person gets translated, and into what:
 * the coaches actively coaching them now or, for a coach, the clients they are
 * coaching now, who use another language. Neither account may be set for
 * deletion, though its owner can still be signed in. Ending coaching or asking
 * to delete either account therefore stops it at once, and cancelling the
 * deletion starts it again.
 */
export async function translatedAuthors(
  readerId: string,
  readerIs: "client" | "coach",
  authorIds: string[],
): Promise<Wanted | null> {
  if (!translationOn() || !languagesOffered() || authorIds.length === 0) {
    return null;
  }
  const { trainerId, clientId } = ptClientRelationships;
  const [reader, author] =
    readerIs === "client" ? [clientId, trainerId] : [trainerId, clientId];
  const readerProfile = alias(profiles, "reader_profile");
  const rows = await getDb()
    .select({ id: author })
    .from(ptClientRelationships)
    .innerJoin(profiles, eq(profiles.id, author))
    .innerJoin(readerProfile, eq(readerProfile.id, reader))
    .where(
      and(
        eq(reader, readerId),
        inArray(author, [...new Set(authorIds)]),
        eq(ptClientRelationships.status, "active"),
        eq(ptClientRelationships.isAiTrainer, false),
        ne(author, readerId),
        isNull(profiles.deletedAt),
        isNull(readerProfile.deletedAt),
      ),
    );
  if (rows.length === 0) return null;
  const languageOf = await recipientLanguages([
    readerId,
    ...rows.map((r) => r.id),
  ]);
  const language = languageOf(readerId);
  const authors = new Set(
    rows.map((r) => r.id).filter((id) => languageOf(id) !== language),
  );
  if (authors.size === 0) return null;
  if (readerIs === "client") {
    return { language, authors, sends: (text) => hasWords(text) };
  }
  const people = await getDb()
    .select({ id: profiles.id, name: profiles.fullName })
    .from(profiles)
    .where(inArray(profiles.id, [readerId, ...authors]));
  // This author's name and the coach's only: "Gut" is a name for Lena Gut, and
  // a word for everyone else.
  const names = (authorId: string) =>
    people.flatMap((p) =>
      p.name && (p.id === authorId || p.id === readerId) ? [p.name] : [],
    );
  return {
    language,
    authors,
    sends: (text, authorId) =>
      hasWords(text) && !isBareAnswer(text, names(authorId)),
  };
}

/**
 * `{ translatedInto }` for a list an app keeps and refreshes with `?since=`:
 * when it changes, what the app saved may be missing translations, or hold
 * ones no longer offered, so it reads everything again. That includes a coach's
 * notes, once this person agrees to translate them or stops. `{}` while off,
 * and for someone whose account is set for deletion.
 */
export async function translatedInto(
  readerId: string,
): Promise<{ translatedInto?: string }> {
  if (!translationOn() || !languagesOffered()) return {};
  if (!(await accountsLive(getDb(), [readerId]))) return {};
  const language = (await recipientLanguages([readerId]))(readerId);
  const mark = await agreementsMark(getDb(), readerId);
  return { translatedInto: mark ? `${language}:${mark}` : language };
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

/** What coaches wrote, for a client. */
export const translationsFor = (
  readerId: string,
  items: CoachText[],
): Promise<Translations> =>
  lookUp(readerId, "client", async () =>
    items.map(({ trainerId, ...i }) => ({ ...i, authorId: trainerId })),
  );

/**
 * What clients wrote, for their coach. `load` runs only while translation is
 * on, and may fail without the originals failing with it.
 */
export const clientTextTranslationsFor = (
  coachId: string,
  load: () => Promise<ClientText[]>,
): Promise<Translations> =>
  lookUp(coachId, "coach", async () =>
    (await load()).map(({ clientId, ...i }) => ({ ...i, authorId: clientId })),
  );

async function lookUp(
  readerId: string,
  readerIs: "client" | "coach",
  load: () => Promise<WrittenText[]>,
): Promise<Translations> {
  if (!translationOn() || !languagesOffered()) return new Translations();
  try {
    const items = await load();
    const wanted = await translatedAuthors(
      readerId,
      readerIs,
      items.flatMap((i) => (i.authorId ? [i.authorId] : [])),
    );
    if (!wanted) return new Translations();
    // Without the client's agreement, what the two write to each other is
    // neither sent nor shown translated.
    const agreed = items.some((i) => writtenToEachOther(i.entity))
      ? await agreedWith(getDb(), readerId, readerIs, [...wanted.authors])
      : new Set<string>();
    const theirs = items.filter(
      (i) =>
        i.authorId &&
        wanted.authors.has(i.authorId) &&
        (!writtenToEachOther(i.entity) || agreed.has(i.authorId)),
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
    for (const { entity, id, authorId, texts } of theirs) {
      if (
        texts.some(
          (t) =>
            t &&
            wanted.sends(t, authorId!) &&
            !known.has(Translations.key(id, sourceHash(t))),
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
