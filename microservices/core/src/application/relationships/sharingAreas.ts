import { t } from "elysia";
import {
  and,
  eq,
  exists,
  inArray,
  notExists,
  sql,
  type AnyColumn,
  type SQL,
} from "drizzle-orm";
import {
  coachDataSharingAreas,
  habitConfigs,
  ptClientRelationships,
  type CoachSharingSource,
} from "@persistence/db";
import { getDb } from "@persistence/db/client";
import type { DbOrTx } from "../repositories/personalRecordsRepository";
import { SLEEP_CONSENT_VERSION } from "./consent";

/**
 * PER-212 (canvas C11j): what an athlete lets ONE coach see, per area.
 *
 * The athlete ticks the areas on the invite (accept, code redeem, personal
 * code) and changes them later from their Coach tab. Every coach read of the
 * athlete's own data checks the area it reads:
 *
 *  - `workouts` — Workouts and records: sessions, training review and week,
 *    volume, records, Training x/y, workout and record alerts.
 *  - `food` — Food and calories: calorie hit, Calories x/y, plan meals logged.
 *  - `body` — Weight and body: measurements, body trend, goal weights.
 *  - `habits` — Habits and steps: goals, habits and steps.
 *  - `photos` — Progress photos (replaces the PER-121 prompt for new invites).
 *  - `sleep` — Sleep and heart data: the athlete's sleep nights and resting
 *    heart rate (`GET /trainers/me/clients/:clientId/sleep`, PER-212 PR B).
 *    The sleep HABIT is a habit, under Habits and steps (Brad, 5 Dec).
 *    Held off by `coachSleepSharingEnabled()` until Brad signs off the DPIA,
 *    legal drafts and consent copy: while off, Sleep reads as not shared
 *    everywhere and is never stored as on. PER-239: even with the flag on,
 *    Sleep is stored as on only from a request whose `consentVersion` is
 *    `v2-2026-12` or later (`consentAllowsSleep`), because app builds before
 *    that showed the v1 copy, which said sleep is never shared.
 *
 * An area that is off reads as "Not shared": single-area routes answer 403
 * `not_shared`, aggregates and rollups leave the area out and carry the
 * `sharing` map so the coach screens can say so. Training and Calories stay
 * separate, never blended (Brad's rule, 3 Dec).
 *
 * A relationship with no row (one accepted by an app build without the area
 * rows, before it was written) reads as `LEGACY_SHARING_AREAS`: the areas the
 * single consent copy named (spec 28), with photos and sleep off.
 */

export const SHARING_AREAS = [
  "workouts",
  "food",
  "body",
  "habits",
  "photos",
  "sleep",
] as const;
export type SharingArea = (typeof SHARING_AREAS)[number];
export type SharingAreas = Record<SharingArea, boolean>;

export const LEGACY_SHARING_AREAS: Readonly<SharingAreas> = Object.freeze({
  workouts: true,
  food: true,
  body: true,
  habits: true,
  photos: false,
  sleep: false,
});

/**
 * PER-239 PR 2: every area off. An email invite accept that sends no choice
 * stores this (Brad, 8 Dec 2026), to match the signed-off privacy notice:
 * "Every area starts switched off."
 */
export const NO_SHARING_AREAS: Readonly<SharingAreas> = Object.freeze({
  workouts: false,
  food: false,
  body: false,
  habits: false,
  photos: false,
  sleep: false,
});

/** The request body shape for a full choice: every area, explicitly. */
export const sharingAreasBody = t.Object({
  workouts: t.Boolean(),
  food: t.Boolean(),
  body: t.Boolean(),
  habits: t.Boolean(),
  photos: t.Boolean(),
  sleep: t.Boolean(),
});

/** Copies only the six areas, in order (drops anything else on the object). */
export function pickAreas(input: SharingAreas): SharingAreas {
  return {
    workouts: input.workouts,
    food: input.food,
    body: input.body,
    habits: input.habits,
    photos: input.photos,
    sleep: input.sleep,
  };
}

/** The `not_shared` 403 body a single-area coach route answers. */
export function notSharedBody(area: SharingArea): {
  code: "not_shared";
  area: SharingArea;
  message: string;
} {
  return { code: "not_shared", area, message: "Not shared" };
}

const areaColumns = {
  relationshipId: coachDataSharingAreas.relationshipId,
  workouts: coachDataSharingAreas.workouts,
  food: coachDataSharingAreas.food,
  body: coachDataSharingAreas.body,
  habits: coachDataSharingAreas.habits,
  photos: coachDataSharingAreas.photos,
  sleep: coachDataSharingAreas.sleep,
};

/** Each relationship's areas; a relationship with no row reads as legacy. */
export async function sharingForRelationships(
  db: DbOrTx,
  relationshipIds: readonly string[],
): Promise<Map<string, SharingAreas>> {
  const out = new Map<string, SharingAreas>();
  const ids = [...new Set(relationshipIds)];
  if (ids.length === 0) return out;
  const rows = await db
    .select(areaColumns)
    .from(coachDataSharingAreas)
    .where(inArray(coachDataSharingAreas.relationshipId, ids));
  for (const r of rows) out.set(r.relationshipId, gateSleep(pickAreas(r)));
  for (const id of ids) {
    if (!out.has(id)) out.set(id, { ...LEGACY_SHARING_AREAS });
  }
  return out;
}

export async function sharingForRelationship(
  db: DbOrTx,
  relationshipId: string,
): Promise<SharingAreas> {
  return (await sharingForRelationships(db, [relationshipId])).get(
    relationshipId,
  )!;
}

/**
 * The areas each of these clients shares with this coach, on their ACTIVE
 * relationship, keyed by client id. A client without an active relationship
 * with this coach is absent.
 */
export async function sharingForTrainerClients(
  db: DbOrTx,
  trainerId: string,
  clientIds: readonly string[],
): Promise<Map<string, SharingAreas>> {
  const out = new Map<string, SharingAreas>();
  if (clientIds.length === 0) return out;
  const rels = await db
    .select({
      relationshipId: ptClientRelationships.id,
      clientId: ptClientRelationships.clientId,
    })
    .from(ptClientRelationships)
    .where(
      and(
        eq(ptClientRelationships.trainerId, trainerId),
        eq(ptClientRelationships.status, "active"),
        inArray(ptClientRelationships.clientId, [...new Set(clientIds)]),
      ),
    );
  const byRel = await sharingForRelationships(
    db,
    rels.map((r) => r.relationshipId),
  );
  for (const r of rels) out.set(r.clientId, byRel.get(r.relationshipId)!);
  return out;
}

/** These clients, narrowed to the ones sharing `area` with this coach. */
export async function clientsSharing(
  db: DbOrTx,
  trainerId: string,
  clientIds: readonly string[],
  area: SharingArea,
): Promise<string[]> {
  const sharing = await sharingForTrainerClients(db, trainerId, clientIds);
  return clientIds.filter((id) => sharing.get(id)?.[area] === true);
}

/**
 * Writes the relationship's current choice (insert or replace). Call inside
 * the same transaction as the consent stamp and log row it belongs to.
 */
export async function writeSharingAreas(
  db: DbOrTx,
  input: {
    relationshipId: string;
    trainerId: string;
    clientId: string;
    areas: SharingAreas;
    source: CoachSharingSource;
    now?: Date;
  },
): Promise<void> {
  const now = input.now ?? new Date();
  const areas = pickAreas(input.areas);
  await db
    .insert(coachDataSharingAreas)
    .values({
      relationshipId: input.relationshipId,
      trainerId: input.trainerId,
      clientId: input.clientId,
      ...areas,
      source: input.source,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: coachDataSharingAreas.relationshipId,
      set: { ...areas, source: input.source, updatedAt: now },
    });
}

/** Ending coaching forgets the choice; a new cycle chooses again. */
export async function clearSharingAreas(
  db: DbOrTx,
  relationshipId: string,
): Promise<void> {
  await db
    .delete(coachDataSharingAreas)
    .where(eq(coachDataSharingAreas.relationshipId, relationshipId));
}

/**
 * The areas an invite accept records: the athlete's choice, or (from an app
 * build that sends none) the legacy set. AI coaches never get photos.
 * PER-239: Sleep is stored as on only when the request's consent version
 * covers it (`gateSleepForConsent`).
 */
export function inviteAreas(
  chosen: SharingAreas | undefined,
  consentVersion: string | undefined,
  isAiTrainer = false,
): { areas: SharingAreas; source: CoachSharingSource } {
  const areas = gateSleepForConsent(
    chosen ? pickAreas(chosen) : { ...LEGACY_SHARING_AREAS },
    consentVersion,
  );
  if (isAiTrainer) areas.photos = false;
  return { areas, source: chosen ? "invite" : "legacy" };
}

/**
 * PER-239 PR 2: the areas an email invite accept (a coach-initiated pending
 * request, accepted from Requests) records. The athlete's choice when the
 * app sends one; otherwise every area off, Sleep included, never the legacy
 * set (Brad, 8 Dec 2026: "Every area starts switched off"). The athlete
 * turns areas on from their Coach tab.
 */
export function emailInviteAreas(
  chosen: SharingAreas | undefined,
  consentVersion: string | undefined,
  isAiTrainer = false,
): { areas: SharingAreas; source: CoachSharingSource } {
  return inviteAreas(
    chosen ?? { ...NO_SHARING_AREAS },
    consentVersion,
    isAiTrainer,
  );
}

/**
 * For a single-area coach route: is `area` shared on this coach's active
 * relationship with this client? Call after the role/relationship gate.
 */
export async function areaShared(
  trainerId: string,
  clientId: string,
  area: SharingArea,
): Promise<boolean> {
  const sharing = await sharingForTrainerClients(getDb(), trainerId, [
    clientId,
  ]);
  return sharing.get(clientId)?.[area] === true;
}

/**
 * Habit categories and the areas each needs: every habit needs Habits and
 * steps; the gym habit counts workouts and the calories habit reads food logs.
 * The sleep habit needs Habits and steps only: the Sleep area covers raw sleep
 * and heart data from Health, not the habit (Brad, 5 Dec).
 */
export const HABIT_CATEGORY_AREAS: Record<string, readonly SharingArea[]> = {
  water: ["habits"],
  steps: ["habits"],
  gym: ["habits", "workouts"],
  calories: ["habits", "food"],
  sleep: ["habits"],
};

export function habitCategoryShared(
  category: string | null,
  sharing: SharingAreas,
): boolean {
  const needs = (category && HABIT_CATEGORY_AREAS[category]) || ["habits"];
  return needs.every((a) => sharing[a]);
}

/**
 * The client's habits (goal ids) this coach must not see: every habit when
 * Habits and steps is off, else the ones whose category needs another area
 * that is off (gym → workouts, calories → food).
 */
export async function unsharedHabitGoalIds(
  db: DbOrTx,
  clientId: string,
  sharing: SharingAreas,
): Promise<Set<string>> {
  const configs = await db
    .select({ goalId: habitConfigs.goalId, category: habitConfigs.category })
    .from(habitConfigs)
    .where(eq(habitConfigs.userId, clientId));
  return new Set(
    configs
      .filter((c) => !habitCategoryShared(c.category, sharing))
      .map((c) => c.goalId),
  );
}

/**
 * For set-based reads: true where the relationship in `relationshipId` shares
 * `area`. A relationship with no row reads as `LEGACY_SHARING_AREAS`, as in
 * `sharingForRelationships`.
 */
export function sharesArea(relationshipId: AnyColumn, area: SharingArea): SQL {
  // PER-212 PR B: Sleep is never shared while its release flag is off.
  if (area === "sleep" && !coachSleepSharingEnabled()) return sql`false`;
  const a = coachDataSharingAreas;
  const legacy = LEGACY_SHARING_AREAS[area];
  const rows = getDb()
    .select({ one: sql`1` })
    .from(a)
    .where(and(eq(a.relationshipId, relationshipId), eq(a[area], !legacy)));
  // Legacy-on areas: shared unless a row says off. Legacy-off: only a row
  // saying on shares them.
  return legacy ? notExists(rows) : exists(rows);
}

/**
 * Lock the relationship row `FOR SHARE`, so this waits behind a sharing save
 * in flight (its `FOR UPDATE` on the same row) and then reads its choice
 * (Inspector Brad #636). Held until the surrounding transaction ends; on its
 * own it only orders this read after the save.
 */
export async function lockRelationshipShared(
  db: DbOrTx,
  relationshipId: string,
): Promise<void> {
  await db
    .select({ id: ptClientRelationships.id })
    .from(ptClientRelationships)
    .where(eq(ptClientRelationships.id, relationshipId))
    .for("share");
}

/**
 * PER-212 PR B: the release flag for the Sleep and heart data area. Off
 * unless the core API's environment sets `COACH_SLEEP_SHARING_ENABLED=true`,
 * which must wait for Brad's sign-off of the DPIA, the legal drafts and the
 * consent copy (specs/28-coach-data-sharing-consent/).
 *
 * While off, Sleep reads as not shared on every relationship (reads and
 * `sharesArea`), and every write stores it as off, whatever an app sends.
 */
export function coachSleepSharingEnabled(): boolean {
  return process.env.COACH_SLEEP_SHARING_ENABLED === "true";
}

/** The areas with Sleep forced off while its release flag is off. */
export function gateSleep(areas: SharingAreas): SharingAreas {
  return coachSleepSharingEnabled() ? areas : { ...areas, sleep: false };
}

/** `vN-YYYY-MM`, the shape of every coach-sharing consent version. */
const CONSENT_VERSION_PATTERN = /^v(\d+)-(\d{4})-(\d{2})$/;

function consentVersionParts(version: string): [number, number, number] | null {
  const m = CONSENT_VERSION_PATTERN.exec(version);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/**
 * PER-239 (DPIA addendum section 7, step 3): does this request's consent
 * version cover Sleep and heart data? True only for `v2-2026-12` or a later
 * version (compared by number, then year, then month). A missing, older or
 * unrecognised version is false: app builds before v2 showed the v1 copy,
 * which said sleep and heart rate are never shared.
 */
export function consentAllowsSleep(
  consentVersion: string | undefined,
): boolean {
  const order = compareConsentVersions(consentVersion, SLEEP_CONSENT_VERSION);
  return order !== null && order >= 0;
}

/**
 * PER-239: orders two consent versions by number, then year, then month.
 * Negative when `a` is older, 0 when equal, positive when newer; null when
 * either is missing or not `vN-YYYY-MM`.
 */
export function compareConsentVersions(
  a: string | null | undefined,
  b: string | null | undefined,
): number | null {
  const x = a ? consentVersionParts(a) : null;
  const y = b ? consentVersionParts(b) : null;
  if (!x || !y) return null;
  for (let i = 0; i < 3; i++) {
    if (x[i]! !== y[i]!) return x[i]! - y[i]!;
  }
  return 0;
}

/**
 * PER-239 round 2: should a sharing save that sent `sent` re-stamp the
 * relationship's current consent version (`stored`)? Only when `sent` is a
 * valid version and at least as new as `stored` (a stored value that is
 * missing or not a version is replaced). Never a downgrade, and never from a
 * save that sent no version.
 */
export function shouldStampConsentVersion(
  sent: string | undefined,
  stored: string | null,
): boolean {
  if (compareConsentVersions(sent, sent) === null) return false;
  const order = compareConsentVersions(sent, stored);
  return order === null || order >= 0;
}

/**
 * The areas a write stores: Sleep off while its release flag is off, and off
 * unless the request's consent version covers it. The other areas are kept
 * as sent.
 */
export function gateSleepForConsent(
  areas: SharingAreas,
  consentVersion: string | undefined,
): SharingAreas {
  const gated = gateSleep(areas);
  return consentAllowsSleep(consentVersion)
    ? gated
    : { ...gated, sleep: false };
}
