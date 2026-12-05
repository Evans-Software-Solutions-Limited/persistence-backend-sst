import Elysia, { t } from "elysia";
import { and, eq, inArray } from "drizzle-orm";
import { clientAiSummaries, ptClientRelationships } from "@persistence/db";
import { getDb } from "@persistence/db/client";
import {
  getAuthUser,
  requireAuth,
  getUser,
} from "@persistence/api-utils/auth/supabaseAuth";
import { recordDataSharingConsent } from "../../relationships/recordDataSharingConsent";
import { CONSENT_VERSION } from "../../relationships/consent";
import {
  pickAreas,
  sharingAreasBody,
  sharingForRelationship,
  writeSharingAreas,
  type SharingAreas,
} from "../../relationships/sharingAreas";
import type { DbOrTx } from "../../repositories/personalRecordsRepository";

/**
 * PER-212 — the athlete changes what one coach can see, from their Coach tab
 * (the same C11j rows as the invite; Brad, 5 Dec).
 *
 *  - `GET /clients/me/relationships/:relationshipId/sharing` → `{ data:
 *    { relationshipId, areas } }`.
 *  - `PUT /clients/me/relationships/:relationshipId/sharing` `{ areas }` →
 *    the same shape. Every area must be sent (no partial update).
 *
 * Only the caller's own active or pending relationship with a human coach
 * (404 otherwise: never reveals another person's relationship). A PUT, in
 * one transaction, replaces the choice and appends a `grant` row to the
 * consent log with the new `areas` (source `sharing_areas_update`), under a
 * row lock so two saves can't interleave.
 *
 * Switching off Workouts and records or Food and calories also deletes this
 * coach's cached AI weekly summary of the client: it may describe that area,
 * and it must not be shown again (the next read makes a new one, from the
 * shared areas only).
 */

/** Areas the AI weekly summary reads (training and calories / plan meals). */
const SUMMARY_AREAS = ["workouts", "food"] as const;

async function ownRelationship(
  db: DbOrTx,
  relationshipId: string,
  clientId: string,
  lock = false,
): Promise<{ id: string; trainerId: string } | null> {
  const query = db
    .select({
      id: ptClientRelationships.id,
      trainerId: ptClientRelationships.trainerId,
    })
    .from(ptClientRelationships)
    .where(
      and(
        eq(ptClientRelationships.id, relationshipId),
        eq(ptClientRelationships.clientId, clientId),
        inArray(ptClientRelationships.status, ["active", "pending"]),
        eq(ptClientRelationships.isAiTrainer, false),
      ),
    )
    .limit(1);
  const rows = lock ? await query.for("update") : await query;
  return rows[0] ?? null;
}

const NOT_FOUND = {
  code: "not_found",
  message: "Coach relationship not found",
};

export const clientSharingHandlers = new Elysia()
  .derive(async ({ headers }) => ({
    user: await getAuthUser(headers.authorization),
  }))
  .onBeforeHandle(requireAuth)
  .get(
    "/clients/me/relationships/:relationshipId/sharing",
    async (ctx) => {
      const { sub: clientId } = getUser(ctx);
      const db = getDb();
      const rel = await ownRelationship(
        db,
        ctx.params.relationshipId,
        clientId,
      );
      if (!rel) {
        ctx.set.status = 404;
        return NOT_FOUND;
      }
      return {
        data: {
          relationshipId: rel.id,
          areas: await sharingForRelationship(db, rel.id),
        },
      };
    },
    { params: t.Object({ relationshipId: t.String({ minLength: 1 }) }) },
  )
  .put(
    "/clients/me/relationships/:relationshipId/sharing",
    async (ctx) => {
      const { sub: clientId } = getUser(ctx);
      const areas = pickAreas(ctx.body.areas as SharingAreas);
      const result = await getDb().transaction(async (tx) => {
        const rel = await ownRelationship(
          tx,
          ctx.params.relationshipId,
          clientId,
          true,
        );
        if (!rel) return null;
        const before = await sharingForRelationship(tx, rel.id);
        await writeSharingAreas(tx, {
          relationshipId: rel.id,
          trainerId: rel.trainerId,
          clientId,
          areas,
          source: "client_update",
        });
        await recordDataSharingConsent({
          trainerId: rel.trainerId,
          clientId,
          action: "grant",
          consentVersion: CONSENT_VERSION,
          source: "sharing_areas_update",
          areas,
          tx,
        });
        if (SUMMARY_AREAS.some((a) => before[a] && !areas[a])) {
          await tx
            .delete(clientAiSummaries)
            .where(
              and(
                eq(clientAiSummaries.trainerId, rel.trainerId),
                eq(clientAiSummaries.clientId, clientId),
              ),
            );
        }
        return rel;
      });
      if (!result) {
        ctx.set.status = 404;
        return NOT_FOUND;
      }
      return { data: { relationshipId: result.id, areas } };
    },
    {
      params: t.Object({ relationshipId: t.String({ minLength: 1 }) }),
      body: t.Object({ areas: sharingAreasBody }),
    },
  );
