import Elysia, { t } from "elysia";
import { SessionService } from "../../repositories/sessionService";
import { PersonalRecordsService } from "../../repositories/personalRecordsService";
import { WorkoutService } from "../../repositories/workoutService";
import { ProgramService } from "../../repositories/programService";
import {
  getAuthUser,
  requireAuth,
  getUser,
} from "@persistence/api-utils/auth/supabaseAuth";
import { exerciseLanguage, langQuery } from "../../exercises/shared/langQuery";
import type { RecordSessionInput } from "../../repositories/sessionRepository";
import {
  assertEntitlement,
  EntitlementError,
  evaluateWorkoutTotalCapLock,
} from "../../entitlement/assertEntitlement";
import { safeEvaluateStreaks, resolveEventTs } from "../../streaks/evaluate";
import { safeRecomputeVolume } from "../../progress/recompute";
import { emitEvent } from "../../analytics/emitEvent";
import { recordedSetValueSchema } from "../sets/setValueSchemas";
import { safeRecordWorkoutCompleted } from "../../coaching/events/writers";

/**
 * POST /sessions/record
 *
 * Bulk-record a completed (or cancelled) session in one atomic
 * transaction. Mobile keeps the active session in local state; on
 * Finish (or Discard) it builds the full payload — root row +
 * nested exercises + nested sets — and POSTs once.
 *
 * Why this rather than the piecemeal POST chain:
 *
 *   - Atomic: session row + every exercise + every set + PR detection
 *     all in one Postgres transaction. No partial-flush states.
 *   - Mid-session reordering / supersetting / substitution are pure
 *     mobile-local-state concerns. Final shape lands in this POST.
 *   - One round-trip per session vs N+M+2 for the piecemeal chain.
 *
 * The piecemeal endpoints (POST /sessions, POST /sessions/:id/
 * exercises, POST .../sets, PATCH /sessions/:id) remain available
 * for editing already-completed sessions — M4 progress edits, trainer
 * review notes in M8 — but the active-session flush path is bulk-only.
 *
 * Spec: specs/milestones/M3-active-session/BACKEND_BRIEF.md § 7.
 */
export const sessionsRecordHandler = new Elysia()
  .derive(async ({ headers }) => ({
    user: await getAuthUser(headers.authorization),
  }))
  .onBeforeHandle(requireAuth)
  .use(SessionService)
  .use(PersonalRecordsService)
  .use(WorkoutService)
  .use(ProgramService)
  .post(
    "/sessions/record",
    async (ctx) => {
      const { sub: userId } = getUser(ctx);
      const payload = ctx.body as RecordSessionInput;

      // Replay bypass (Inspector Brad local sweep, LOW finding). A retry of
      // an AMBIGUOUS prior success — server committed, the ack was lost,
      // the sync queue re-POSTs the identical payload — must never be
      // gated. The entitlement cost (if any) was already resolved at the
      // ORIGINAL commit; re-running the over-limit lock / create_workout
      // gate on the retry can 402 a session that is already safely saved,
      // marking it `blocked_entitlement` in the sync queue even though
      // there is no real over-limit action being taken (no new workout,
      // no new session — `recordSession`'s own transactional idempotency
      // check would just return the existing row).
      //
      // `hasExistingSessionForClient` is a cheap, best-effort PRE-check —
      // `recordSession`'s own step-0 short-circuit (inside its
      // transaction) remains the authoritative idempotency source of
      // truth and runs regardless. A false negative here (e.g. a genuine
      // first-time record, or a race where the original insert hasn't
      // committed yet) just falls through to the normal gates below,
      // exactly as before this bypass existed.
      const clientSessionId = payload.clientSessionId ?? null;
      const isReplay =
        clientSessionId !== null &&
        (await ctx.SessionRepository.hasExistingSessionForClient(
          userId,
          clientSessionId,
        ));

      if (!isReplay) {
        // Over-limit RECORD lock (anti-trial-abuse backstop). Runs
        // UNCONDITIONALLY, BEFORE `canSkipGate` below can short-circuit —
        // that's the whole point. `canSkipGate` lets a user record against
        // a workout they already own without re-running the create_workout
        // gate (they already "paid" for it at create time), but that is
        // exactly the path a free user sitting on a stash of workouts from
        // a lapsed trial would otherwise use to keep logging forever. This
        // check applies to EVERY record — owned-template or not — and only
        // fires when the caller's effective tier is free (or reverted to
        // free) AND their TOTAL workout count is strictly over the limit.
        // A user at exactly the limit is unaffected.
        //
        // Spec: (this PR) — free tier = 3 workouts TOTAL, over-limit lock.
        const lockVerdict = await evaluateWorkoutTotalCapLock(userId);
        if (!lockVerdict.allowed) {
          throw new EntitlementError(lockVerdict, "create_workout");
        }

        // Server-side entitlement gate (M10.5). Runs only when the recorded
        // session references a workout template the calling user does NOT
        // own. An owned template already paid the entitlement-count at
        // create time via POST /workouts.
        //
        // No workoutId (a workout started empty, or "Log past workout")
        // skips it too: nothing is added to the user's workouts, so it uses
        // no slot, and a Free user at exactly the limit must be able to save
        // what they logged (Brad, 22 Dec 2026, PER-69). The over-limit lock
        // above still applies to them.
        //
        // Why a non-null workoutId alone is NOT a safe discriminator (Inspector
        // Brad PR #72 high-severity find — sweep #2):
        //   - `recordSession` inserts only into `workout_sessions` /
        //     `session_exercises` / `exercise_sets`. It does NOT insert
        //     into `workouts`, so the AFTER-INSERT trigger on `workouts`
        //     (subscription_limits 'workouts' counter, see migration
        //     004 line 450) does NOT fire from this path.
        //   - The FK on `workout_sessions.workout_id` is uncorrelated
        //     with `user_id`. A free-tier user at-cap could pass ANY
        //     valid UUID (a public/shared workout, or even someone
        //     else's private workout if they discovered the UUID) and
        //     bypass the gate. The session insert would succeed.
        //   - Therefore: only skip the gate when the workout is OWNED
        //     by the caller (`workout.createdBy === userId`). A non-owned
        //     workoutId (someone else's template, a public workout) runs
        //     the gate.
        //
        // WorkoutRepository.getById applies visibility checks (private /
        // friends / public) so a malicious user can't discover workout
        // existence through this path — `null` covers both "doesn't
        // exist" and "exists but not visible to you". We additionally
        // require `createdBy === userId` for the entitlement skip;
        // visibility-only access (e.g., a PT-shared workout) still runs
        // the gate.
        //
        // Position: BEFORE the recordSession transaction (so a denied
        // request never opens a Postgres transaction at all).
        //
        // Spec: specs/11-payments-subscriptions/requirements.md AC 9.4
        let canSkipGate = payload.workoutId == null;
        if (payload.workoutId !== undefined && payload.workoutId !== null) {
          const referencedWorkout = await ctx.WorkoutRepository.getById(
            payload.workoutId,
            userId,
          );
          if (referencedWorkout?.variationKind === "loadout") {
            const loadoutVerdict = await assertEntitlement(userId, "loadout");
            if (!loadoutVerdict.allowed) {
              throw new EntitlementError(loadoutVerdict, "loadout");
            }
          }
          if (
            referencedWorkout !== null &&
            referencedWorkout.createdBy === userId
          ) {
            canSkipGate = true;
          }
        }
        if (!canSkipGate) {
          const verdict = await assertEntitlement(userId, "create_workout");
          if (!verdict.allowed) {
            throw new EntitlementError(verdict, "create_workout");
          }
        }
      }

      // Hand off the PR-detection function to the repo so it can run
      // inside the same transaction. Keeps SessionRepository free of
      // a direct PersonalRecordsRepository import — DI via the handler.
      // The second hook links the completed session to its open
      // workout_assignments occurrence (specs/19-programs) — only wired
      // when the session references a workout template, since linking is
      // keyed on (client, workout).
      const language = exerciseLanguage(ctx.query.lang);
      const recorded = await ctx.SessionRepository.recordSession(
        userId,
        payload,
        (uid, sessionId, tx) =>
          ctx.PersonalRecordsRepository.recordPRsForSession(
            uid,
            sessionId,
            tx,
            language,
          ),
        payload.workoutId
          ? (uid, sessionId, tx) =>
              ctx.ProgramAssignmentRepository.linkCompletedSession(
                uid,
                payload.workoutId!,
                sessionId,
                tx,
              )
          : undefined,
        undefined,
        // M13 sync-hardening (Cluster 1a Task 1): reconstruct the
        // `personalRecords` response list on a replay instead of leaving it
        // blank — see SessionRepository.recordSession's docstring.
        (uid, sessionId, tx) =>
          ctx.PersonalRecordsRepository.getPersonalRecordsForSessionReplay(
            uid,
            sessionId,
            tx,
            language,
          ),
      );

      // Advance the workout streak for a completed session (STORY-006).
      // Cancelled sessions don't count. Fire-and-forget + error-tolerant:
      // the session + PRs already committed in the transaction above.
      // `!recorded.wasReplay` (M13): a retried record short-circuits to the
      // already-committed session; streaks/volume are idempotent, but a replay
      // has nothing new to freshen, so skip the redundant work.
      if (payload.status === "completed" && !recorded.wasReplay) {
        // completedAt clamped to now (never future) so it can't skip the
        // streak past genuinely-missed periods (Inspector finding, PR #116).
        await safeEvaluateStreaks(
          userId,
          "workout_logged",
          resolveEventTs(payload.completedAt),
        );
        // Backup volume recompute so Home/You weekly volume is fresh before
        // the 03:00 cron (design.md § Risks — two-write redundancy).
        await safeRecomputeVolume(userId);
        // PER-117: one event per active coach (never fails the request).
        await safeRecordWorkoutCompleted(userId, recorded.id);

        // Best-effort funnel emit (spec-30 R1.4). Gated on `clientSessionId`:
        // legacy clients that omit it get a fresh row on every sync (no
        // dedup), so `!wasReplay` alone can't stop a re-sync from
        // double-emitting — the id gate does. `emitEvent` swallows its own
        // errors, so this can never fail the already-committed record (HC-2).
        if (clientSessionId !== null) {
          await emitEvent({
            name: "session_completed",
            userId,
            eventId: `sess_${recorded.id}`,
            occurredAt: resolveEventTs(payload.completedAt),
            source: "app",
          });
        }
      }

      ctx.set.status = 201;
      return { data: recorded };
    },
    {
      query: t.Object({ lang: langQuery }),
      body: t.Object({
        // M13 sync-hardening: client-generated stable id for retry-dedup. See
        // RecordSessionInput.clientSessionId. Optional — legacy clients omit it.
        clientSessionId: t.Optional(t.Union([t.String(), t.Null()])),
        workoutId: t.Optional(t.Union([t.String(), t.Null()])),
        name: t.Optional(t.Union([t.String(), t.Null()])),
        startedAt: t.String(),
        completedAt: t.Optional(t.Union([t.String(), t.Null()])),
        status: t.Union([t.Literal("completed"), t.Literal("cancelled")]),
        totalDurationSeconds: t.Optional(t.Union([t.Number(), t.Null()])),
        activityEnvironment: t.Optional(
          t.Union([t.Literal("indoor"), t.Literal("outdoor"), t.Null()]),
        ),
        locationName: t.Optional(
          t.Union([t.String({ maxLength: 120 }), t.Null()]),
        ),
        userNotes: t.Optional(t.Union([t.String(), t.Null()])),
        // Deprecated compatibility alias: older app builds duplicated their
        // 1-10 difficulty answer into this field. The repository maps it to
        // difficultyRanking and never writes the legacy 1-5 session_rating
        // column.
        sessionRating: t.Optional(
          t.Union([t.Integer({ minimum: 1, maximum: 10 }), t.Null()]),
        ),
        overallRpe: t.Optional(
          t.Union([t.Integer({ minimum: 1, maximum: 10 }), t.Null()]),
        ),
        difficultyRanking: t.Optional(
          t.Union([t.Integer({ minimum: 1, maximum: 10 }), t.Null()]),
        ),
        // At least one exercise is required — mirrors legacy
        // recordWorkout's validation. Empty sessions (user opens
        // workout, taps Cancel without logging) take the discard
        // path through CancelSessionCommand instead.
        exercises: t.Array(
          t.Object({
            exerciseId: t.String(),
            category: t.Optional(
              t.Union([
                t.Literal("strength"),
                t.Literal("cardio"),
                t.Literal("flexibility"),
                t.Literal("balance"),
                t.Literal("plyometric"),
                t.Literal("olympic"),
                t.Literal("mobility"),
                t.Null(),
              ]),
            ),
            sortOrder: t.Number(),
            supersetGroup: t.Optional(t.Union([t.Number(), t.Null()])),
            isSubstituted: t.Optional(t.Boolean()),
            originalExerciseId: t.Optional(t.Union([t.String(), t.Null()])),
            notes: t.Optional(t.Union([t.String(), t.Null()])),
            sets: t.Array(
              t.Object({
                setNumber: t.Number(),
                reps: t.Optional(t.Union([t.Number(), t.Null()])),
                weightKg: t.Optional(
                  t.Union([recordedSetValueSchema, t.Null()]),
                ),
                durationSeconds: t.Optional(t.Union([t.Number(), t.Null()])),
                distanceMeters: t.Optional(
                  t.Union([recordedSetValueSchema, t.Null()]),
                ),
                rpe: t.Optional(t.Union([t.Number(), t.Null()])),
                restAfterSeconds: t.Optional(t.Union([t.Number(), t.Null()])),
                isCompleted: t.Optional(t.Boolean()),
                completedAt: t.Optional(t.Union([t.String(), t.Null()])),
              }),
            ),
          }),
          { minItems: 1 },
        ),
      }),
    },
  );
