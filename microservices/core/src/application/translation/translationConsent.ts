import { and, desc, eq, inArray, isNull, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  profiles,
  ptClientRelationships,
  translationConsents,
  type TranslatedEntity,
  type TranslationConsentAction,
} from "@persistence/db";
import { type Language, TRANSLATION_CONSENT_VERSION } from "@persistence/i18n";
import {
  languagesOffered,
  recipientLanguages,
} from "../notifications/text/recipientLanguage";
import type { DbOrTx } from "../repositories/personalRecordsRepository";
import { accountsLive } from "./accountsLive";

/**
 * Whether a client has agreed to have what they and one coach write to each
 * other translated (PER-246, canvas H1–H11): messages, notes and typed form
 * answers, both ways, health details included. What a coach reuses for several
 * clients (workouts, forms, plans, resources) doesn't need it.
 *
 * Every path that sends, saves or shows such a translation asks here, and
 * nothing else reads the table. An agreement belongs to one relationship, so
 * another coach's or client's never counts.
 */

/** What one coach and one client write to each other, of what we store. */
const TO_EACH_OTHER: ReadonlySet<TranslatedEntity> = new Set([
  "coach_event",
  "coach_form_response",
  "notification",
  "nutrition_plan_assignment",
]);
export const writtenToEachOther = (entity: TranslatedEntity): boolean =>
  TO_EACH_OTHER.has(entity);

export interface Pair {
  trainerId: string;
  clientId: string;
}

/**
 * `ask`: never asked, or asked about other wording, or coaching has ended since.
 * `off`: they said not now, or turned it off. They aren't asked again.
 */
export type ConsentState = "ask" | "on" | "off";

type Latest = { action: TranslationConsentAction; consentVersion: string };

function stateOf(latest: Latest | undefined): ConsentState {
  if (
    !latest ||
    latest.action === "end" ||
    latest.consentVersion !== TRANSLATION_CONSENT_VERSION
  ) {
    return "ask";
  }
  return latest.action === "grant" ? "on" : "off";
}

interface Agreement extends Pair {
  relationshipId: string;
  /** The newest row, or null when there is none. */
  consentId: number | null;
  state: ConsentState;
  /** What the newest row says, whatever wording it was about. */
  last: TranslationConsentAction | null;
  /** When they agreed; null unless `state` is `on`. */
  since: Date | null;
}

const activeCoaching = and(
  eq(ptClientRelationships.status, "active"),
  eq(ptClientRelationships.isAiTrainer, false),
);

/** Where each of these active relationships stands. */
async function agreementsFor(
  db: DbOrTx,
  relationships: { id: string; trainerId: string; clientId: string }[],
): Promise<Agreement[]> {
  if (relationships.length === 0) return [];
  const newest = await db
    .selectDistinctOn([translationConsents.relationshipId])
    .from(translationConsents)
    .where(
      inArray(
        translationConsents.relationshipId,
        relationships.map((r) => r.id),
      ),
    )
    .orderBy(translationConsents.relationshipId, desc(translationConsents.id));
  const byId = new Map(newest.map((n) => [n.relationshipId, n]));
  return relationships.map(({ id, trainerId, clientId }) => {
    const latest = byId.get(id);
    const state = stateOf(latest);
    return {
      relationshipId: id,
      consentId: latest?.id ?? null,
      trainerId,
      clientId,
      state,
      last: latest?.action ?? null,
      since: state === "on" ? latest!.createdAt : null,
    };
  });
}

/**
 * Whether text between these two may be sent to be translated, or a
 * translation of it kept, right now: neither account is set for deletion and,
 * for what they write to each other, the client has agreed.
 *
 * With `hold`, neither can change until the transaction ends. It never waits:
 * it throws if either is being changed right now, and the caller tries again.
 */
export async function mayTranslate(
  db: DbOrTx,
  { trainerId, clientId }: Pair,
  /** False for what a coach reuses. */
  toEachOther: boolean,
  { hold = false } = {},
): Promise<boolean> {
  if (!(await accountsLive(db, [trainerId, clientId], { hold }))) return false;
  if (!toEachOther) return true;
  const query = db
    .select({
      id: ptClientRelationships.id,
      trainerId: ptClientRelationships.trainerId,
      clientId: ptClientRelationships.clientId,
    })
    .from(ptClientRelationships)
    .where(
      and(
        eq(ptClientRelationships.trainerId, trainerId),
        eq(ptClientRelationships.clientId, clientId),
        activeCoaching,
      ),
    );
  const relationships = await (hold
    ? query.for("share", { noWait: true })
    : query);
  // Read after the lock, so a choice saved just before it is seen.
  const agreements = await agreementsFor(db, relationships);
  return agreements.some((a) => a.state === "on");
}

/** Of these people's coaches or clients, the ones with an agreement in force. */
export async function agreedWith(
  db: DbOrTx,
  readerId: string,
  readerIs: "client" | "coach",
  others: string[],
): Promise<Set<string>> {
  if (others.length === 0) return new Set();
  const { trainerId, clientId } = ptClientRelationships;
  const [reader, other] =
    readerIs === "client" ? [clientId, trainerId] : [trainerId, clientId];
  const relationships = await db
    .select({ id: ptClientRelationships.id, trainerId, clientId })
    .from(ptClientRelationships)
    .where(and(eq(reader, readerId), inArray(other, others), activeCoaching));
  return new Set(
    (await agreementsFor(db, relationships))
      .filter((a) => a.state === "on")
      .map((a) => (readerIs === "client" ? a.trainerId : a.clientId)),
  );
}

/**
 * Changes whenever the agreements this client has in force do. Null for none.
 */
export async function agreementsMark(
  db: DbOrTx,
  clientId: string,
): Promise<string | null> {
  const relationships = await db
    .select({
      id: ptClientRelationships.id,
      trainerId: ptClientRelationships.trainerId,
      clientId: ptClientRelationships.clientId,
    })
    .from(ptClientRelationships)
    .where(and(eq(ptClientRelationships.clientId, clientId), activeCoaching));
  const on = (await agreementsFor(db, relationships)).flatMap((a) =>
    a.state === "on" ? [a.consentId] : [],
  );
  return on.length > 0 ? on.sort((a, b) => a! - b!).join("-") : null;
}

/** One coach or client of the caller, as `GET /translation-consents` says it. */
export interface TranslationConsentView {
  relationshipId: string;
  role: "client" | "coach";
  other: { id: string; name: string | null; language: Language };
  /** They use different languages, so there is something to translate. */
  differs: boolean;
  /** A coach is only told `on` or `off`: not whether the client was asked. */
  state: ConsentState;
  /** When they agreed. For the client only. */
  since: string | null;
}

/**
 * Every coach and client the caller writes with in another language, plus any
 * agreement still in force, so it can always be turned off.
 */
export async function consentsOf(
  db: DbOrTx,
  userId: string,
): Promise<TranslationConsentView[]> {
  const trainer = alias(profiles, "consent_trainer");
  const client = alias(profiles, "consent_client");
  const relationships = await db
    .select({
      id: ptClientRelationships.id,
      trainerId: ptClientRelationships.trainerId,
      clientId: ptClientRelationships.clientId,
      trainerName: trainer.fullName,
      clientName: client.fullName,
    })
    .from(ptClientRelationships)
    .innerJoin(trainer, eq(trainer.id, ptClientRelationships.trainerId))
    .innerJoin(client, eq(client.id, ptClientRelationships.clientId))
    .where(
      and(
        or(
          eq(ptClientRelationships.trainerId, userId),
          eq(ptClientRelationships.clientId, userId),
        ),
        activeCoaching,
        isNull(trainer.deletedAt),
        isNull(client.deletedAt),
      ),
    )
    .orderBy(ptClientRelationships.createdAt, ptClientRelationships.id);
  if (relationships.length === 0 || !languagesOffered()) return [];
  const languageOf = await recipientLanguages([
    ...new Set(relationships.flatMap((r) => [r.trainerId, r.clientId])),
  ]);
  const agreements = await agreementsFor(db, relationships);
  return relationships.flatMap((r, i) => {
    const { state, since } = agreements[i]!;
    const isClient = r.clientId === userId;
    const otherId = isClient ? r.trainerId : r.clientId;
    const differs = languageOf(otherId) !== languageOf(userId);
    if (!differs && state !== "on") return [];
    return [
      {
        relationshipId: r.id,
        role: isClient ? ("client" as const) : ("coach" as const),
        other: {
          id: otherId,
          name: isClient ? r.trainerName : r.clientName,
          language: languageOf(otherId),
        },
        differs,
        state: isClient || state === "on" ? state : ("off" as const),
        since: isClient ? (since?.toISOString() ?? null) : null,
      },
    ];
  });
}

export type ConsentChoice = "agree" | "not_now" | "turn_off";
export type ChoiceOutcome =
  | "saved"
  /** Not a relationship of theirs that is active. */
  | "not_found"
  /** It is, but they are the coach in it. */
  | "client_only"
  /** They were shown other wording than ours now. */
  | "wording_changed";

/**
 * Save what a client chose, for one coach. Only they can. Repeating a choice
 * adds nothing. "Not now" and "turn off" are both a no, and a no always counts:
 * whatever wording the app showed, and also after a yes whose answer never
 * reached the phone.
 */
export async function saveChoice(
  tx: DbOrTx,
  input: {
    userId: string;
    relationshipId: string;
    choice: ConsentChoice;
    version: string;
    source: "chat" | "form" | "language";
  },
): Promise<ChoiceOutcome> {
  const { userId, relationshipId, choice, version, source } = input;
  // The worker holds this row while it saves a translation.
  const [relationship] = await tx
    .select({
      id: ptClientRelationships.id,
      trainerId: ptClientRelationships.trainerId,
      clientId: ptClientRelationships.clientId,
    })
    .from(ptClientRelationships)
    .where(
      and(
        eq(ptClientRelationships.id, relationshipId),
        or(
          eq(ptClientRelationships.trainerId, userId),
          eq(ptClientRelationships.clientId, userId),
        ),
        activeCoaching,
      ),
    )
    .for("update");
  if (!relationship) return "not_found";
  if (relationship.clientId !== userId) return "client_only";
  if (choice === "agree" && version !== TRANSLATION_CONSENT_VERSION) {
    return "wording_changed";
  }
  const [{ state, last }] = (await agreementsFor(tx, [relationship])) as [
    Agreement,
  ];
  const action =
    choice === "agree"
      ? state !== "on" && "grant"
      : last === "grant"
        ? "withdraw"
        : state === "ask" && "decline";
  if (action) {
    await tx.insert(translationConsents).values({
      trainerId: relationship.trainerId,
      clientId: relationship.clientId,
      relationshipId,
      action,
      consentVersion: TRANSLATION_CONSENT_VERSION,
      source,
    });
  }
  return "saved";
}
