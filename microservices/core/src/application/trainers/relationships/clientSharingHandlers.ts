import Elysia, { t } from "elysia";
import { and, eq, or } from "drizzle-orm";
import {
  clientAiSummaries,
  clientAiSummaryClaims,
  ptClientRelationships,
} from "@persistence/db";
import { getDb } from "@persistence/db/client";
import {
  getAuthUser,
  requireAuth,
  getUser,
} from "@persistence/api-utils/auth/supabaseAuth";
import { recordDataSharingConsent } from "../../relationships/recordDataSharingConsent";
import { LEGACY_CONSENT_VERSION } from "../../relationships/consent";
import {
  gateSleepForConsent,
  pickAreas,
  shouldStampConsentVersion,
  sharingAreasBody,
  sharingForRelationship,
  writeSharingAreas,
  type SharingAreas,
} from "../../relationships/sharingAreas";
import type { DbOrTx } from "../../repositories/personalRecordsRepository";
import { withdrawUndeliveredEvents } from "../../coaching/events/coachEvents";
import { kindsForArea } from "../../coaching/events/kinds";

/**
 * PER-212 — the athlete changes what one coach can see, from their Coach tab
 * (the same C11j rows as the invite; Brad, 5 Dec).
 *
 *  - `GET /clients/me/relationships/:relationshipId/sharing` → `{ data:
 *    { relationshipId, areas } }`.
 *  - `PUT /clients/me/relationships/:relationshipId/sharing` `{ areas,
 *    consentVersion? }` → the same shape. Every area must be sent (no
 *    partial update).
 *
 * PER-239 (DPIA addendum section 7, step 3): the PUT carries the consent
 * version of the copy the app showed, and the consent log row records that
 * version, not the server's constant. Sleep is stored as on only when it is
 * `v2-2026-12` or later; with a missing or older version Sleep stays off and
 * the other areas are saved as sent. A build that sends no version (before
 * v2) is logged as `v1-2026-07`, the copy it showed.
 *
 * PER-239 round 2 (Inspector Brad #670): a valid sent version that is at
 * least as new as the relationship's `consent_version` also re-stamps
 * `consent_version` / `consent_given_at` on the relationship row, in the same
 * transaction, so the withdraw row written when coaching ends
 * (`endCoachClientRelationship`) names the copy the athlete last agreed to.
 * No version, an older one or a malformed one leaves the stamp alone.
 *
 * Only the caller's own active relationship with a human coach, or a pending
 * one the client sent (404 otherwise: never reveals another person's
 * relationship). A coach's invite the client hasn't accepted yet is not
 * theirs to grant on here: accepting it is the consent step (Inspector Brad
 * #636). A PUT, in
 * one transaction, replaces the choice and appends a `grant` row to the
 * consent log with the new `areas` (source `sharing_areas_update`), under a
 * row lock so two saves can't interleave.
 *
 * Switching off Workouts and records or Food and calories also deletes this
 * coach's cached AI weekly summary of the client: it may describe that area,
 * and it must not be shown again (the next read makes a new one, from the
 * shared areas only). The generation lease is deleted first: that row lock
 * orders this against a summary still being generated, whose insert checks
 * it still holds the lease and drops its result otherwise.
 *
 * Every area switched off also withdraws that area's coach events still
 * waiting to go out (a push held for quiet hours, a pending email), so none
 * reaches the coach after the client said no.
 */

/** Areas the AI weekly summary reads (training and calories / plan meals). */
const SUMMARY_AREAS = ["workouts", "food"] as const;

async function ownRelationship(
  db: DbOrTx,
  relationshipId: string,
  clientId: string,
  lock = false,
): Promise<{
  id: string;
  trainerId: string;
  consentVersion: string | null;
} | null> {
  const query = db
    .select({
      id: ptClientRelationships.id,
      trainerId: ptClientRelationships.trainerId,
      consentVersion: ptClientRelationships.consentVersion,
    })
    .from(ptClientRelationships)
    .where(
      and(
        eq(ptClientRelationships.id, relationshipId),
        eq(ptClientRelationships.clientId, clientId),
        or(
          eq(ptClientRelationships.status, "active"),
          and(
            eq(ptClientRelationships.status, "pending"),
            eq(ptClientRelationships.initiatedBy, "client"),
          ),
        ),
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
      // PER-212 PR B: Sleep is stored as off while its release flag is off.
      // PER-239: and unless the app's consent version covers it.
      const consentVersion = ctx.body.consentVersion || LEGACY_CONSENT_VERSION;
      const areas = gateSleepForConsent(
        pickAreas(ctx.body.areas as SharingAreas),
        ctx.body.consentVersion,
      );
      const result = await getDb().transaction(async (tx) => {
        const rel = await ownRelationship(
          tx,
          ctx.params.relationshipId,
          clientId,
          true,
        );
        if (!rel) return null;
        if (
          shouldStampConsentVersion(ctx.body.consentVersion, rel.consentVersion)
        ) {
          await tx
            .update(ptClientRelationships)
            .set({
              consentVersion: ctx.body.consentVersion,
              consentGivenAt: new Date(),
            })
            .where(
              and(
                eq(ptClientRelationships.id, rel.id),
                eq(ptClientRelationships.clientId, clientId),
              ),
            );
        }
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
          consentVersion,
          source: "sharing_areas_update",
          areas,
          tx,
        });
        const switchedOff = (
          Object.keys(areas) as (keyof SharingAreas)[]
        ).filter((a) => before[a] && !areas[a]);
        await withdrawUndeliveredEvents(tx, {
          trainerId: rel.trainerId,
          clientId,
          kinds: switchedOff.flatMap(kindsForArea),
        });
        if (SUMMARY_AREAS.some((a) => switchedOff.includes(a))) {
          await tx
            .delete(clientAiSummaryClaims)
            .where(
              and(
                eq(clientAiSummaryClaims.trainerId, rel.trainerId),
                eq(clientAiSummaryClaims.clientId, clientId),
              ),
            );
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
      body: t.Object({
        areas: sharingAreasBody,
        // PER-239: optional so older builds (which send none) still save.
        consentVersion: t.Optional(t.String({ maxLength: 64 })),
      }),
    },
  );
