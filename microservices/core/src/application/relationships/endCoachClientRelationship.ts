import { and, eq } from "drizzle-orm";
import {
  clientAiSummaries,
  coachClientProfiles,
  ptClientRelationships,
  programAssignments,
  workoutAssignments,
} from "@persistence/db";
import { getDb } from "@persistence/db/client";
import { auditTrainerAction } from "./auditTrainerAction";
import { cancelBookingsForRelationship } from "../coaching/sessions/sessionRepository";
import { recordDataSharingConsent } from "./recordDataSharingConsent";
import { clearSharingAreas } from "./sharingAreas";
import { CONSENT_VERSION } from "./consent";
import { closeFormsOnEnd } from "../coaching/forms/generators";
import { removePlanAssignmentsForRelationship } from "../repositories/nutritionPlanRepository";
import { removeResourceAssignmentsForRelationship } from "../coaching/resources/resourceRepository";
import { safeFreezeChatChannel } from "../chat/chatChannels";
import { deliverCoachEvents } from "../coaching/events/coachEvents";
import { recordClientLeft } from "../coaching/events/writers";

export interface EndCoachClientRelationshipArgs {
  trainerId: string;
  clientId: string;
  /** Direction — drives the audit payload + which party is notified. */
  initiatedBy: "trainer" | "client";
}

export type EndCoachClientRelationshipResult =
  | {
      ok: true;
      relationshipId: string;
      programmesRemoved: number;
      workoutAssignmentsRemoved: number;
      /** Coach AI summaries about this client removed by the teardown. */
      aiSummariesRemoved: number;
    }
  | { ok: false; status: 404 };

/** UTC calendar date (YYYY-MM-DD) for the `end_date` marker column. */
function todayISODate(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Shared core for ending an ACTIVE, human (non-AI) coach↔client relationship —
 * used by both endpoints (coach-removes-client and client-leaves-coach,
 * 25-coach-client-offboarding). The whole teardown runs in ONE transaction:
 *
 *   1. Soft-end the relationship (status → 'terminated', end_date = today).
 *      The `status = 'active'` + `is_ai_trainer = false` predicate IS the
 *      race/ownership/AI guard: if it matches no row (already ended, not this
 *      pair, or an AI-trainer row) the tx returns null → 404 and nothing else
 *      ran (the whole tx is a no-op).
 *   2. Delete the coach's PROGRAMME assignments for this client — cascades to
 *      their materialised workout-assignment occurrences via
 *      `workout_assignments.program_assignment_id` (onDelete cascade).
 *   3. Delete the coach's remaining ad-hoc workout assignments for this client.
 *   3a. Delete the coach's AI summaries about this client — see the inline note;
 *      teardown is a soft end and the relationship row is REVIVED on reconnect,
 *      so anything left keyed on the pair comes back with it.
 *   4. Audit (`relationship_terminated`).
 *
 * Coach-set HABITS and GOALS are deliberately NOT touched (D3 / spec 18 +
 * spec 10 locked decision 6): the habit edit-lock is *computed* from
 * `status = 'active'`, so step 1 lifts it automatically and the habits/goals
 * transfer to the client (stay active, streak unbroken, attribution kept as
 * history). See specs/25-coach-client-offboarding/design.md § 1.
 *
 * The client's own logged `workout_sessions` are untouched — a workout
 * assignment only *references* a session (`completed_session_id`), so deleting
 * the assignment row never removes the session.
 *
 * 28-coach-data-sharing-consent: this is ALSO the withdrawal mechanism —
 * "withdraw as easily as granted" is made literally true by reusing this one
 * teardown for both Leave Coach and Remove Client. Step 1's soft-end clears
 * `consent_given_at`/`consent_version` to NULL on the SAME update (no extra
 * query); step 4a appends a `data_sharing_consents` `withdraw` row, source
 * `leave_coach` when `initiatedBy: "client"`, `coach_removed` when
 * `initiatedBy: "trainer"`.
 *
 * The best-effort counterparty notification is emitted by the CALLER
 * post-commit (the recipient flips by direction), never here.
 */
export async function endCoachClientRelationship({
  trainerId,
  clientId,
  initiatedBy,
}: EndCoachClientRelationshipArgs): Promise<EndCoachClientRelationshipResult> {
  const outcome = await getDb().transaction(async (tx) => {
    // Capture the version the client actually consented under BEFORE the update
    // nulls it — an UPDATE ... SET consent_version = null ... RETURNING would
    // return the (now-null) new value, so the append-only withdrawal record
    // would otherwise be stamped with the current CONSENT_VERSION constant
    // rather than the version the client granted (wrong once the constant bumps).
    //
    // PER-239 round 3 (Inspector Brad #670): FOR UPDATE, so this read waits
    // behind a Coach-tab sharing save in flight (it holds the same row FOR
    // UPDATE and may re-stamp consent_version) and then reads its stamp. A
    // plain read could see v1 while the save commits v2, logging a v2 grant
    // followed by a v1 withdraw. Both transactions lock this relationship row
    // first, so the order can't deadlock.
    const current = await tx
      .select({ consentVersion: ptClientRelationships.consentVersion })
      .from(ptClientRelationships)
      .where(
        and(
          eq(ptClientRelationships.trainerId, trainerId),
          eq(ptClientRelationships.clientId, clientId),
          eq(ptClientRelationships.status, "active"),
          eq(ptClientRelationships.isAiTrainer, false),
        ),
      )
      .limit(1)
      .for("update");
    const withdrawnConsentVersion =
      current[0]?.consentVersion ?? CONSENT_VERSION;

    const updated = await tx
      .update(ptClientRelationships)
      .set({
        status: "terminated",
        endDate: todayISODate(),
        updatedAt: new Date(),
        // 28-coach-data-sharing-consent: withdrawal clears the current-consent
        // stamp on the SAME update — no extra query.
        consentGivenAt: null,
        consentVersion: null,
      })
      .where(
        and(
          eq(ptClientRelationships.trainerId, trainerId),
          eq(ptClientRelationships.clientId, clientId),
          eq(ptClientRelationships.status, "active"),
          eq(ptClientRelationships.isAiTrainer, false),
        ),
      )
      .returning({ id: ptClientRelationships.id });

    const row = updated[0];
    if (!row) return null;

    // 2 — programme assignments (cascades to occurrence rows in
    // workout_assignments via the program_assignment_id FK).
    const programmes = await tx
      .delete(programAssignments)
      .where(
        and(
          eq(programAssignments.clientId, clientId),
          eq(programAssignments.assignedBy, trainerId),
        ),
      )
      .returning({ id: programAssignments.id });

    // 3 — remaining ad-hoc workout assignments from this coach (occurrence
    // rows are already gone via the step-2 cascade).
    const assignments = await tx
      .delete(workoutAssignments)
      .where(
        and(
          eq(workoutAssignments.clientId, clientId),
          eq(workoutAssignments.trainerId, trainerId),
        ),
      )
      .returning({ id: workoutAssignments.id });

    // 3a — the coach's AI-generated summaries ABOUT this client.
    //
    // Unlike habits and goals (kept by design, D3 / spec 18 decision 6, because
    // they transfer to the client and remain useful to them), a summary is
    // AI-derived prose about the client that exists solely for the coach to
    // read. It is of no use to the client, and keeping it after the client has
    // withdrawn consent to share their data would be storage without a purpose
    // (Art 5(1)(e)).
    //
    // ⚠ The concrete reason this is a DELETE and not a status-gated read:
    // teardown is a SOFT end, and re-establishing the relationship REVIVES the
    // same row back to `active` (`trainersRespondToRequestHandler`,
    // `trainersRespondToClientRequestHandler`). Because `client_ai_summaries` is
    // keyed `(trainer_id, client_id, covers_date)` and was never deleted here,
    // every summary from the previous coaching cycle silently became readable
    // again the moment the client re-accepted — carrying body-composition and
    // adherence detail from a period the client had ended. The read guard was
    // working exactly as designed; the rows simply should not have survived.
    const summaries = await tx
      .delete(clientAiSummaries)
      .where(
        and(
          eq(clientAiSummaries.clientId, clientId),
          eq(clientAiSummaries.trainerId, trainerId),
        ),
      )
      .returning({ id: clientAiSummaries.id });

    // 3b — PER-108 (design A D2): the invited profile this relationship came
    // from is `ended`. Scoped to this coach, so another coach's profile for
    // the same athlete is never touched.
    //
    // ⚠ Hooks for the areas that land later, each scoped to (this trainer,
    // this client) only: cancel this coach's pending form requests and
    // schedules (design C, PER-116), end plan and resource assignments
    // (designs D/I, PER-118/PER-122), freeze the chat channel (design E,
    // PER-120). Settings stay with the relationship row (it is revived on
    // reconnect, and a personal-code accept overwrites them from the set-up).
    await tx
      .update(coachClientProfiles)
      .set({ status: "ended", updatedAt: new Date() })
      .where(
        and(
          eq(coachClientProfiles.relationshipId, row.id),
          eq(coachClientProfiles.trainerId, trainerId),
          eq(coachClientProfiles.status, "active"),
        ),
      );

    // 3c — PER-116 (design C D2): send this coach's exit form(s), cancel their
    // other pending requests and stop their schedule targets for this client.
    // The exit response stays visible to this coach (Brad, 20 Nov).
    await closeFormsOnEnd(tx, { trainerId, clientId, relationshipId: row.id });

    // 3d — Design D (PER-118): this coach's meal-plan assignments for this
    // relationship become `removed`, so a revived relationship doesn't make
    // them readable again. The plans stay in the coach's library.
    await removePlanAssignmentsForRelationship(tx, row.id, trainerId);

    // 3e — Design I (PER-122): this coach's resource assignments for this
    // relationship are removed, so the athlete loses them and a revived
    // relationship doesn't bring them back. The resources stay in the
    // coach's library.
    await removeResourceAssignmentsForRelationship(tx, row.id, trainerId);

    await auditTrainerAction({
      trainerId,
      clientId,
      actionType: "relationship_terminated",
      targetTable: "pt_client_relationships",
      targetRowId: row.id,
      payload: {
        initiatedBy,
        programmesRemoved: programmes.length,
        workoutAssignmentsRemoved: assignments.length,
        aiSummariesRemoved: summaries.length,
      },
      tx,
    });

    // 28-coach-data-sharing-consent: append-only withdrawal record, same tx
    // as the consent-stamp clear above. Source mirrors the direction: the
    // client's own Leave Coach button IS the withdrawal action; a trainer-
    // initiated removal also ends sharing, recorded distinctly.
    await recordDataSharingConsent({
      trainerId,
      clientId,
      action: "withdraw",
      consentVersion: withdrawnConsentVersion,
      source: initiatedBy === "client" ? "leave_coach" : "coach_removed",
      tx,
    });
    // PER-212: the per-area choice ends with the coaching; a re-invite asks
    // again.
    await clearSharingAreas(tx, row.id);

    // 4b — Design I (PER-123): this relationship's bookings on sessions that
    // haven't started are cancelled. The sessions stay on the coach's
    // calendar (a group session goes on for the others).
    await cancelBookingsForRelationship(tx, row.id);

    // 4c — PER-201: the coach's "Client joined or left" event when the client
    // left (a coach who removed a client needs no notice of it).
    const leftEvent =
      initiatedBy === "client"
        ? await recordClientLeft(tx, {
            trainerId,
            clientId,
            relationshipId: row.id,
          })
        : null;

    return {
      leftEvent,
      relationshipId: row.id,
      programmesRemoved: programmes.length,
      workoutAssignmentsRemoved: assignments.length,
      aiSummariesRemoved: summaries.length,
    };
  });

  if (!outcome) return { ok: false, status: 404 };
  const { leftEvent, ...ended } = outcome;
  // After the commit: email it, if the coach's channel asks (best-effort).
  if (leftEvent) await deliverCoachEvents([leftEvent]);

  // 5 — Design E (PER-120), after the commit: remove the client from this
  // relationship's Stream channel and freeze it; the coach keeps a read-only
  // thread. Best-effort (never throws); a failure leaves the channel `active`
  // and the coach scheduler's chat_channels job retries. A no-op when chat
  // isn't configured. Another coach's channel with this athlete is untouched.
  await safeFreezeChatChannel(outcome.relationshipId);

  return { ok: true, ...ended };
}
