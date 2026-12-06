import { and, eq, inArray, isNull } from "drizzle-orm";
import {
  coachDataSharingAreas,
  profiles,
  ptClientRelationships,
} from "@persistence/db";
import { getDb } from "@persistence/db/client";
import type { DbOrTx } from "../repositories/personalRecordsRepository";
import { recordDataSharingConsent } from "../relationships/recordDataSharingConsent";
import {
  sharingForRelationships,
  writeSharingAreas,
  type SharingAreas,
} from "../relationships/sharingAreas";

/**
 * The one-time photo-sharing consent (PER-121, backend design F), now the
 * Progress photos area (PER-212).
 *
 * A coach sees a client's progress photos only while that relationship's
 * Progress photos area is on (`coach_data_sharing_areas.photos`). A new
 * invite asks with its Photos row (never pre-ticked), and the athlete can
 * change it from their Coach tab. The one-time "Share progress photos with
 * your coaches" prompt remains only for relationships whose areas were not
 * chosen by the athlete (backfilled, or accepted from an older build):
 * confirming it turns their Progress photos area on and appends a `grant`
 * row (`source = 'photo_sharing_prompt'`) with the areas.
 *
 * The area ends with the coaching (ending deletes the row), so a coach who
 * is re-accepted needs the client to choose again.
 *
 * AI coach relationships (`is_ai_trainer`) are never offered or granted:
 * photos never reach AI (Brad, 20 Nov 2026).
 */

export const PHOTO_SHARING_SOURCE = "photo_sharing_prompt" as const;

/**
 * Stamped on every photo-sharing grant, recording which wording the athlete
 * agreed to. It is a record only: access follows the Progress photos area,
 * never this version, so nobody is asked again when it changes.
 * v1 (26 Nov 2026): Brad's approved wording below (PER-137).
 */
export const PHOTO_SHARING_CONSENT_VERSION = "photos-v1";

/**
 * The one-time prompt's wording, approved by Brad on 26 Nov 2026 (PER-137,
 * design F "Consent"). The app shows the text this API serves.
 */
export const PHOTO_SHARING_COPY =
  "Share your progress photos with your coaches. Only your current coaches can see them, and they lose access when coaching ends.";

export interface PhotoSharingCoach {
  trainerId: string;
  name: string | null;
  sharing: boolean;
}

export interface PhotoSharingStatus {
  /** True while any active coach doesn't have a current grant. */
  needsPrompt: boolean;
  coaches: PhotoSharingCoach[];
  consentVersion: string;
  copy: string;
}

interface ActiveCoach {
  trainerId: string;
  relationshipId: string;
  name: string | null;
}

async function activeCoaches(
  db: DbOrTx,
  clientId: string,
): Promise<ActiveCoach[]> {
  return db
    .select({
      trainerId: ptClientRelationships.trainerId,
      relationshipId: ptClientRelationships.id,
      name: profiles.fullName,
    })
    .from(ptClientRelationships)
    .innerJoin(profiles, eq(profiles.id, ptClientRelationships.trainerId))
    .where(
      and(
        eq(ptClientRelationships.clientId, clientId),
        eq(ptClientRelationships.status, "active"),
        eq(ptClientRelationships.isAiTrainer, false),
        isNull(profiles.deletedAt),
      ),
    )
    .orderBy(ptClientRelationships.createdAt);
}

interface PhotoState {
  /** Coaches who may see the photos now (their Progress photos area is on). */
  granted: Set<string>;
  /**
   * Coaches the one-time prompt may still ask about: Progress photos off on
   * a relationship whose areas weren't chosen on the invite or the Coach tab
   * (backfilled, or accepted from an older build). PER-212: a new invite's
   * Photos row replaces the prompt.
   */
  askable: Set<string>;
  /** Each coach's current areas, for the prompt's write. */
  areas: Map<string, SharingAreas>;
}

/** Each active coach's Progress photos area (PER-212). */
async function photoState(
  db: DbOrTx,
  coaches: ActiveCoach[],
): Promise<PhotoState> {
  const state: PhotoState = {
    granted: new Set(),
    askable: new Set(),
    areas: new Map(),
  };
  if (coaches.length === 0) return state;
  const rows = await db
    .select({
      relationshipId: coachDataSharingAreas.relationshipId,
      source: coachDataSharingAreas.source,
    })
    .from(coachDataSharingAreas)
    .where(
      inArray(
        coachDataSharingAreas.relationshipId,
        coaches.map((c) => c.relationshipId),
      ),
    );
  const sourceOf = new Map(rows.map((r) => [r.relationshipId, r.source]));
  const areas = await sharingForRelationships(
    db,
    coaches.map((c) => c.relationshipId),
  );
  for (const coach of coaches) {
    const a = areas.get(coach.relationshipId)!;
    state.areas.set(coach.trainerId, a);
    if (a.photos) {
      state.granted.add(coach.trainerId);
      continue;
    }
    const source = sourceOf.get(coach.relationshipId);
    if (source === undefined || PROMPTABLE_SOURCES.has(source)) {
      state.askable.add(coach.trainerId);
    }
  }
  return state;
}

/** Areas a relationship got without the athlete choosing them. */
const PROMPTABLE_SOURCES = new Set(["legacy", "backfill"]);

function status(
  coaches: ActiveCoach[],
  state: Pick<PhotoState, "granted" | "askable">,
): PhotoSharingStatus {
  const list = coaches.map((c) => ({
    trainerId: c.trainerId,
    name: c.name,
    sharing: state.granted.has(c.trainerId),
  }));
  return {
    needsPrompt: coaches.some((c) => state.askable.has(c.trainerId)),
    coaches: list,
    consentVersion: PHOTO_SHARING_CONSENT_VERSION,
    copy: PHOTO_SHARING_COPY,
  };
}

export async function photoSharingStatus(
  clientId: string,
): Promise<PhotoSharingStatus> {
  const db = getDb();
  const coaches = await activeCoaches(db, clientId);
  return status(coaches, await photoState(db, coaches));
}

/**
 * The client confirms the prompt: one grant row for every active coach that
 * doesn't already hold one for this cycle. Idempotent (a repeat writes
 * nothing). Locks the client's active relationships so two taps can't both
 * write.
 */
export async function grantPhotoSharing(
  clientId: string,
): Promise<PhotoSharingStatus> {
  return getDb().transaction(async (tx) => {
    await tx
      .select({ id: ptClientRelationships.id })
      .from(ptClientRelationships)
      .where(
        and(
          eq(ptClientRelationships.clientId, clientId),
          eq(ptClientRelationships.status, "active"),
        ),
      )
      .for("update");
    const coaches = await activeCoaches(tx, clientId);
    const state = await photoState(tx, coaches);
    for (const coach of coaches) {
      if (!state.askable.has(coach.trainerId)) continue;
      // PER-212: the prompt turns on this coach's Progress photos area.
      const areas = { ...state.areas.get(coach.trainerId)!, photos: true };
      await writeSharingAreas(tx, {
        relationshipId: coach.relationshipId,
        trainerId: coach.trainerId,
        clientId,
        areas,
        source: "client_update",
      });
      await recordDataSharingConsent({
        trainerId: coach.trainerId,
        clientId,
        action: "grant",
        consentVersion: PHOTO_SHARING_CONSENT_VERSION,
        source: PHOTO_SHARING_SOURCE,
        areas,
        tx,
      });
      state.granted.add(coach.trainerId);
      state.askable.delete(coach.trainerId);
    }
    return status(coaches, state);
  });
}

/**
 * The client's active coaches who may see their photos now (PER-201: who
 * hears "Progress photos added").
 */
export async function coachesSharingPhotos(
  db: DbOrTx,
  clientId: string,
): Promise<Set<string>> {
  return (await photoState(db, await activeCoaches(db, clientId))).granted;
}

/** Does this coach hold a current photo grant from this client? */
export async function coachHasPhotoConsent(
  trainerId: string,
  clientId: string,
): Promise<boolean> {
  const db = getDb();
  const coaches = (await activeCoaches(db, clientId)).filter(
    (c) => c.trainerId === trainerId,
  );
  return (await photoState(db, coaches)).granted.has(trainerId);
}
