import { and, desc, eq, inArray, ne, notInArray, sql } from "drizzle-orm";
import {
  exerciseSets,
  exercises,
  personalRecords,
  recordTypeEnum,
  sessionExercises,
  workoutSessions,
  type PersonalRecord,
} from "@persistence/db";
import { DEFAULT_LANGUAGE, type Language } from "@persistence/i18n";
import { exerciseName, withTranslations } from "./exerciseRepository";
import { getDb } from "@persistence/db/client";

/**
 * Either the standalone Drizzle DB handle (`getDb()`) or a transaction
 * handle returned from `db.transaction(async (tx) => { ... })`. Both
 * support the same `select` / `insert` / `update` surface, but `tx`
 * lacks `$client` and `transaction` (no nested transactions) — so the
 * intersection is what callers can portably depend on.
 *
 * Used by `recordPRsForSession` so the same method body works for the
 * standalone post-hoc trigger (passes nothing → uses `getDb()`) AND
 * the bulk-record path that runs inside `SessionRepository.
 * recordSession`'s transaction (passes `tx` → all writes land in the
 * same atomic transaction as the session insert).
 */
export type DbOrTx = Omit<ReturnType<typeof getDb>, "$client" | "transaction">;

/**
 * Type alias mirroring the `record_type` Postgres enum at
 * `packages/db/src/schema.ts:60`. Kept as a separate type so callers
 * (handlers, services, tests) don't have to reach into the Drizzle
 * internals to construct enum literals.
 */
export type RecordType = (typeof recordTypeEnum.enumValues)[number];

/**
 * Personal-record entry surfaced to the client after a bulk `recordSession`
 * lands. Only includes PRs the user actually beat — first-occurrence
 * "best so far" rows are still upserted to `personal_records` (so future
 * sessions have a baseline) but are NOT surfaced here, mirroring Brad's
 * "no PRs come back if it's the first workout logged" rule.
 *
 * `exerciseName` is denormalised at response-build time so the mobile
 * Summary screen can render a PR card without a follow-up exercises
 * lookup. Matches legacy `RecordWorkoutResponse.personal_records[].exercise_name`.
 */
export interface DetectedPersonalRecord {
  exerciseId: string;
  exerciseName: string;
  recordType: RecordType;
  newValue: number;
  previousValue: number;
  setId: string;
}

/**
 * Record types V2 actively computes per session-complete.
 *
 * Mirrors legacy `check_and_update_pr`
 * (persistence-backend/supabase/migrations/002_functions_and_triggers.sql:228)
 * — for each completed set with weight + reps, we always emit
 * `max_weight` and `max_volume` candidates, and emit a `1rm` / `3rm`
 * / `5rm` / `10rm` candidate ONLY when reps matches that ladder rung
 * EXACTLY. A 7-rep, 8-rep, or 12-rep set produces no rep-max PR
 * (Brad's call after the device review of Phase 3a — Epley-derived
 * 1RMs were misleading: "1 Rep Max: 73.3 kg" displayed for a 55 kg ×
 * 10-rep set is wrong, the user did not lift 73.3 kg).
 *
 * `max_volume` is a V2 addition (legacy didn't compute it); Brad
 * confirmed it should ship in this PR alongside the legacy ladder so
 * the Summary screen has a meaningful "you worked harder this session"
 * card even when no weight-PR was set.
 *
 * Epley 1RM estimation is intentionally NOT in this list — it's
 * reserved for a future per-exercise-page "estimated 1RM" metric, NOT
 * the achievements / PR screen, where exact-rep parity matters.
 *
 * The two enum values not listed here (`max_reps`, `best_time`,
 * `longest_distance`) are reserved for future detection passes (e.g.
 * cardio surfaces). Adding one to `recordTypeEnum` without adding it
 * here is fine — the partition logic is `Record<RecordType, …>`-typed
 * via `RecordType` so adding a new enum value lights up exhaustive-
 * check errors at compile time wherever per-type branches exist.
 */
const COMPUTED_RECORD_TYPES = [
  "1rm",
  "3rm",
  "5rm",
  "10rm",
  "max_weight",
  "max_volume",
  "best_time",
  "longest_distance",
] as const;

/** Largest value `personal_records.value` (numeric(10,2)) can hold. */
const RECORD_VALUE_MAX = 99_999_999.99;

function isBetterRecordValue(
  recordType: RecordType,
  candidate: number,
  baseline: number,
): boolean {
  return recordType === "best_time"
    ? candidate < baseline
    : candidate > baseline;
}

/**
 * Maps an EXACT rep count to the corresponding `Xrm` record type, or
 * `null` for any rep count that doesn't sit on the ladder. Mirrors
 * legacy `check_and_update_pr`'s IF/ELSIF chain
 * (002_functions_and_triggers.sql:268-278) — note the equality
 * checks, not range checks: 7-rep sets get no PR.
 */
function repMaxTypeForReps(reps: number): RecordType | null {
  switch (reps) {
    case 1:
      return "1rm";
    case 3:
      return "3rm";
    case 5:
      return "5rm";
    case 10:
      return "10rm";
    default:
      return null;
  }
}

/**
 * A per-set PR candidate — one row of raw `exercise_sets` data reduced to
 * the (exerciseId, recordType, value) shape the detection/reconstruction
 * logic partitions on. Shared shape between `recordPRsForSession`'s
 * candidate enumeration and `getPersonalRecordsForSessionReplay`'s
 * replay-safe reconstruction (M13 sync-hardening, Cluster 1a Task 1) so
 * the two paths agree on exactly which record types a set qualifies for.
 */
interface PRCandidate {
  exerciseId: string;
  recordType: RecordType;
  value: number;
  setId: string;
}

/**
 * Enumerates every PR candidate a list of completed sets qualifies for —
 * `max_weight` + `max_volume` always, plus the exact-rep ladder type when
 * applicable. Pure function over raw set rows (no DB access), mirroring
 * step 1 of `recordPRsForSession`'s candidate enumeration exactly so
 * `getPersonalRecordsForSessionReplay` can recompute the same partition
 * from immutable `exercise_sets` data without touching `personal_records`.
 */
function candidatesForSets(
  sets: Array<{
    setId: string;
    exerciseId: string;
    weightKg: string | null;
    reps: number | null;
    durationSeconds: number | null;
    distanceMeters: string | null;
    category: string | null | undefined;
  }>,
): PRCandidate[] {
  const candidates: PRCandidate[] = [];
  for (const set of sets) {
    if (set.category === "cardio") {
      const distance =
        set.distanceMeters == null ? null : parseFloat(set.distanceMeters);
      if (distance != null && Number.isFinite(distance) && distance > 0) {
        candidates.push({
          exerciseId: set.exerciseId,
          recordType: "longest_distance",
          value: distance,
          setId: set.setId,
        });
        if (set.durationSeconds != null && set.durationSeconds > 0) {
          candidates.push({
            exerciseId: set.exerciseId,
            recordType: "best_time",
            value: set.durationSeconds,
            setId: set.setId,
          });
        }
      }
      continue;
    }

    if (set.category === "plyometric") continue;

    if (set.weightKg == null || set.reps == null || set.reps <= 0) continue;
    const weight = parseFloat(set.weightKg);
    if (!Number.isFinite(weight) || weight <= 0) continue;

    candidates.push({
      exerciseId: set.exerciseId,
      recordType: "max_weight",
      value: weight,
      setId: set.setId,
    });
    candidates.push({
      exerciseId: set.exerciseId,
      recordType: "max_volume",
      value: weight * set.reps,
      setId: set.setId,
    });

    const repMaxType = repMaxTypeForReps(set.reps);
    if (repMaxType !== null) {
      candidates.push({
        exerciseId: set.exerciseId,
        recordType: repMaxType,
        value: weight,
        setId: set.setId,
      });
    }
  }
  // A value the column cannot hold is never a record. Writing it raises
  // `22003 numeric field overflow`, which rolls back the caller's whole
  // workout (Sentry PERSISTENCE-BACKEND-C). New sets are bounded on the way
  // in; this covers rows stored before those bounds existed.
  return candidates.filter(
    (c) => parseFloat(c.value.toFixed(2)) <= RECORD_VALUE_MAX,
  );
}

/** Collapses a candidate list to one winner per `${exerciseId}|${recordType}`. */
function bestCandidatePerKey(
  candidates: PRCandidate[],
): Map<string, PRCandidate> {
  const best = new Map<string, PRCandidate>();
  for (const c of candidates) {
    const k = `${c.exerciseId}|${c.recordType}`;
    const existing = best.get(k);
    if (!existing || isBetterRecordValue(c.recordType, c.value, existing.value))
      best.set(k, c);
  }
  return best;
}

export interface ListPersonalRecordsFilters {
  /** Restrict to PRs for a specific exercise. */
  exerciseId?: string;
  /** Restrict to one record type (e.g. `1rm`). */
  recordType?: RecordType;
  limit?: number;
  offset?: number;
}

/**
 * Read-only repository for the `personal_records` table.
 *
 * Writes happen exclusively through `recordPRsForSession` (server-side
 * PR detection on session-complete — added in the next commit), so this
 * file ships only `list` for now. The unique index
 * `personal_records_user_exercise_type_idx` enforces one row per
 * (user, exercise, record_type) — the upsert path relies on it for
 * idempotency.
 */
export class PersonalRecordsRepository {
  static readonly key = "PersonalRecordsRepository";

  /**
   * List a user's PRs, optionally filtered by exercise and / or record
   * type. Always JWT-scoped via the `userId` argument — no global
   * lookups, no cross-user leaks. Ordered by `achieved_at` descending
   * so the most recent PR per group surfaces first when both filters
   * are loose.
   */
  async list(
    userId: string,
    filters: ListPersonalRecordsFilters = {},
  ): Promise<PersonalRecord[]> {
    const db = getDb();
    const { exerciseId, recordType, limit = 50, offset = 0 } = filters;

    const predicates = [eq(personalRecords.userId, userId)];
    if (exerciseId) {
      predicates.push(eq(personalRecords.exerciseId, exerciseId));
    }
    if (recordType) {
      predicates.push(eq(personalRecords.recordType, recordType));
    }

    return db
      .select()
      .from(personalRecords)
      .where(and(...predicates))
      .orderBy(desc(personalRecords.achievedAt))
      .limit(limit)
      .offset(offset);
  }

  /**
   * Server-side personal-record detection on session-complete.
   *
   * For every completed set in `sessionId` (joined through
   * session_exercises and workout_sessions to enforce userId scope),
   * emits a candidate per record type the set qualifies for:
   *
   *   - `max_weight`  always (value = weight)
   *   - `max_volume`  always (value = weight × reps)
   *   - `1rm`         only when reps === 1 EXACTLY (value = weight)
   *   - `3rm`         only when reps === 3 EXACTLY (value = weight)
   *   - `5rm`         only when reps === 5 EXACTLY (value = weight)
   *   - `10rm`        only when reps === 10 EXACTLY (value = weight)
   *
   * Mirrors legacy `check_and_update_pr` exactly on the rep-max ladder
   * (002_functions_and_triggers.sql:268-278); `max_volume` is a V2
   * addition Brad explicitly green-lit. **Epley-derived 1RM estimation
   * is intentionally NOT computed here** — a 55 kg × 10-rep set is not
   * a 73.3 kg one-rep max, and surfacing it as such on the achievements
   * screen was the bug this PR exists to fix.
   *
   * Picks the best set per `(exerciseId, recordType)` tuple, and
   * upserts the winners into `personal_records` keyed by `(user_id,
   * exercise_id, record_type)`.
   *
   * The Postgres unique index `personal_records_user_exercise_type_idx`
   * (`packages/db/src/schema.ts:470`) is what makes the upsert
   * idempotent on replay; the conflict clause's WHERE filter only
   * updates when the candidate value strictly beats the existing one,
   * so re-running this against a session that's already had its PRs
   * recorded is a no-op.
   *
   * **User-facing PR rule** (Brad's call after the device review of
   * Phase 3a): "if it's the first workout logged (no previous values)
   * then no PRs need to come back." A pre-upsert SELECT captures the
   * existing `personal_records.value` per touched `(exerciseId,
   * recordType)` tuple. The method returns ONLY the candidates that
   * (a) had a prior row in `personal_records` AND (b) beat that
   * prior — surfaced to the client with `previousValue` for the
   * "before → after" arrow on the Summary screen.
   *
   * First-occurrence candidates still INSERT a row into
   * `personal_records` (so future sessions have a baseline to beat) —
   * they're just not in the returned list. The set's
   * `is_personal_record` flag DOES still flip true for first
   * occurrences (the flag tracks "current canonical best holder," not
   * "user-facing PR" — and the mobile Summary screen reads the
   * returned list, not the flag).
   *
   * After the upsert pass, queries the table for the canonical PR
   * setIds belonging to this session's exercises and flips
   * `exercise_sets.is_personal_record = true` on the winners (and false
   * on superseded sets from earlier sessions). Same shape as before
   * the broadening — only the per-candidate logic above changed.
   *
   * Atomicity: the upsert pass + flag flip are NOT wrapped in a single
   * transaction. The whole operation is idempotent (unique index +
   * value comparison), so a partial failure can be safely re-run.
   * Callers (sessionsUpdateHandler) should call this after the session
   * status update commits, so a PR-detection failure leaves the
   * session in `completed` state with PRs not-yet-recorded — the next
   * call (or a manual retry) reconciles.
   */
  async recordPRsForSession(
    userId: string,
    sessionId: string,
    tx?: DbOrTx,
    language: Language = DEFAULT_LANGUAGE,
  ): Promise<DetectedPersonalRecord[]> {
    // Use the caller-provided transaction handle when present (e.g.
    // SessionRepository.recordSession runs the bulk-record flow inside
    // db.transaction(...) and passes `tx` here so PR detection lands
    // in the same atomic write). Falls back to getDb() for the
    // standalone post-hoc trigger from sessionsUpdateHandler.
    const db = tx ?? getDb();

    const completedSets = await db
      .select({
        setId: exerciseSets.id,
        exerciseId: sessionExercises.exerciseId,
        weightKg: exerciseSets.weightKg,
        reps: exerciseSets.reps,
        durationSeconds: exerciseSets.durationSeconds,
        distanceMeters: exerciseSets.distanceMeters,
        category: sessionExercises.exerciseCategory,
      })
      .from(exerciseSets)
      .innerJoin(
        sessionExercises,
        eq(exerciseSets.sessionExerciseId, sessionExercises.id),
      )
      .innerJoin(
        workoutSessions,
        eq(sessionExercises.sessionId, workoutSessions.id),
      )
      .where(
        and(
          eq(workoutSessions.id, sessionId),
          eq(workoutSessions.userId, userId),
          eq(exerciseSets.isCompleted, true),
        ),
      );

    if (completedSets.length === 0) return [];

    // ── Step 1: enumerate per-set candidates across the record types
    // the set qualifies for. `max_weight` + `max_volume` always apply;
    // `Xrm` only when reps matches the legacy ladder rung EXACTLY.
    // Strength candidates require weight + reps. Cardio candidates use
    // completed duration/distance columns and stay exercise-scoped.
    type Candidate = PRCandidate;
    const candidates: Candidate[] = candidatesForSets(completedSets);

    // ── Step 2: collapse to one winner per (exerciseId, recordType).
    type Key = string;
    const keyOf = (c: { exerciseId: string; recordType: RecordType }) =>
      `${c.exerciseId}|${c.recordType}`;
    const bestPerKey = new Map<Key, Candidate>();
    for (const c of candidates) {
      const k = keyOf(c);
      const existing = bestPerKey.get(k);
      if (
        !existing ||
        isBetterRecordValue(c.recordType, c.value, existing.value)
      )
        bestPerKey.set(k, c);
    }

    const touchedExerciseIds = [
      ...new Set(completedSets.map((s) => s.exerciseId)),
    ];

    // ── Step 3: pre-SELECT existing `personal_records` rows for the
    // touched exercises × computed record types. The map keyed by
    // `${exerciseId}|${recordType}` is the in-memory baseline used to
    // decide (a) whether a candidate is first-occurrence (no prior →
    // skip from the response) vs improvement (prior exists, was
    // beaten → include with previousValue), and (b) the actual prior
    // value carried back to the client.
    const priorByKey = new Map<Key, number>();
    if (bestPerKey.size > 0) {
      const existingPRs = await db
        .select({
          exerciseId: personalRecords.exerciseId,
          recordType: personalRecords.recordType,
          value: personalRecords.value,
        })
        .from(personalRecords)
        .where(
          and(
            eq(personalRecords.userId, userId),
            inArray(personalRecords.exerciseId, touchedExerciseIds),
            inArray(personalRecords.recordType, [...COMPUTED_RECORD_TYPES]),
          ),
        );
      for (const rec of existingPRs) {
        priorByKey.set(keyOf(rec), parseFloat(rec.value));
      }
    }

    // ── Step 4: upsert each winning candidate, building the response
    // list as we go. The upsert is race-safe via the unique index +
    // value-comparison WHERE; the response inclusion logic is purely
    // in-memory and uses `priorByKey` captured at step 3.
    //
    // **Precision discipline** (Inspector Brad finding): the DB stores
    // the value at 2-decimal precision (`numeric(10,2)`), the prior
    // is parsed from that 2dp string, but the raw candidate is a full
    // JS float. Without normalising, a JS float like 133.33333... and
    // a stored prior of 133.33 would disagree:
    //   - JS:  133.333... > 133.33 → true   → phantom PR pushed
    //   - PG:  excluded.value (133.33) < personal_records.value
    //          (133.33) → false → upsert no-ops
    // The Summary screen would then show a confusing "133.33 → 133.33"
    // PR card and the response setId wouldn't match what
    // `personal_records.setId` actually holds. Hits any reps where
    // reps/30 has a fractional .333… family (1, 4, 7, 10, 13, …) and
    // any float-multiplication artefact in max_volume (e.g. 99.99 ×
    // 10 = 999.9000000000001). Fix: round-trip through the same
    // `toFixed(2) → parseFloat` pipeline the DB sees, so JS and PG
    // agree byte-for-byte on whether a candidate is a real improvement.
    const detected: Array<Omit<DetectedPersonalRecord, "exerciseName">> = [];
    for (const [k, candidate] of bestPerKey) {
      const valueStr = candidate.value.toFixed(2);
      const candidateValueAtStoredPrecision = parseFloat(valueStr);

      await db
        .insert(personalRecords)
        .values({
          userId,
          exerciseId: candidate.exerciseId,
          recordType: candidate.recordType,
          value: valueStr,
          setId: candidate.setId,
          achievedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [
            personalRecords.userId,
            personalRecords.exerciseId,
            personalRecords.recordType,
          ],
          set: {
            value: sql`excluded.value`,
            setId: sql`excluded.set_id`,
            achievedAt: sql`excluded.achieved_at`,
          },
          where:
            candidate.recordType === "best_time"
              ? sql`${personalRecords.value} > excluded.value`
              : sql`${personalRecords.value} < excluded.value`,
        });

      const prior = priorByKey.get(k);
      if (
        prior != null &&
        isBetterRecordValue(
          candidate.recordType,
          candidateValueAtStoredPrecision,
          prior,
        )
      ) {
        detected.push({
          exerciseId: candidate.exerciseId,
          recordType: candidate.recordType,
          // Use the rounded value for the response too so the mobile
          // client renders the same number the DB actually persisted —
          // no "PR! 133.33 → 133.33333..." mismatch.
          newValue: candidateValueAtStoredPrecision,
          previousValue: prior,
          setId: candidate.setId,
        });
      }
    }

    // Re-sync the `is_personal_record` flag on `exercise_sets` to
    // match the canonical state in `personal_records`. Two-step
    // process so the flag stays correct over time, not just at the
    // moment a set is recorded:
    //
    //   1. Demote: clear the flag on any previously-flagged set that
    //      no longer holds a canonical PR. Without this, sets from
    //      earlier sessions that were beaten by a later session would
    //      retain a stale `is_personal_record = true` indefinitely.
    //   2. Promote: set the flag on the current canonical PR setIds.
    //
    // Scope is bounded to the exercises this session touched (already
    // computed at step 2 above) — a user's other exercises (and other
    // users' data) are never queried or modified. The WHERE clause
    // threads userId via the session_exercises ⨝ workout_sessions join.
    const canonicalPRs = await db
      .select({ setId: personalRecords.setId })
      .from(personalRecords)
      .where(
        and(
          eq(personalRecords.userId, userId),
          inArray(personalRecords.exerciseId, touchedExerciseIds),
        ),
      );

    const canonicalSetIds = canonicalPRs
      .map((p) => p.setId)
      .filter((id): id is string => id !== null);

    // The user's session_exercises rows for the touched exercises —
    // i.e. every session_exercise this user has ever logged for any
    // of these exercises. Used as the scope of both demote (which
    // sets to maybe-clear) and promote (which sets to maybe-flag).
    // Reused as a subquery; Drizzle compiles it inline both times.
    const userSessionExerciseIdsScope = db
      .select({ id: sessionExercises.id })
      .from(sessionExercises)
      .innerJoin(
        workoutSessions,
        eq(sessionExercises.sessionId, workoutSessions.id),
      )
      .where(
        and(
          eq(workoutSessions.userId, userId),
          inArray(sessionExercises.exerciseId, touchedExerciseIds),
        ),
      );

    // Demote: clear the flag on flagged sets in scope that aren't
    // current canonical PRs. When canonicalSetIds is empty, the
    // notInArray clause is dropped so we still clear orphaned flags.
    const demoteFilters = [
      eq(exerciseSets.isPersonalRecord, true),
      inArray(exerciseSets.sessionExerciseId, userSessionExerciseIdsScope),
    ];
    if (canonicalSetIds.length > 0) {
      demoteFilters.push(notInArray(exerciseSets.id, canonicalSetIds));
    }
    await db
      .update(exerciseSets)
      .set({ isPersonalRecord: false })
      .where(and(...demoteFilters));

    // Promote: flag the current canonical PR setIds. Reaffirms any
    // pre-existing flags AND lights up new winners from this session.
    if (canonicalSetIds.length > 0) {
      await db
        .update(exerciseSets)
        .set({ isPersonalRecord: true })
        .where(inArray(exerciseSets.id, canonicalSetIds));
    }

    // ── Step 5: denormalise exerciseName onto each surfaced PR so the
    // mobile client can render a PR card without a follow-up join.
    // Mirrors legacy `RecordWorkoutResponse.personal_records[].exercise_name`
    // (persistence-mobile/lib/supabase/queries/workoutMutations.ts:815-817).
    // Skips the round-trip entirely when nothing was surfaced (the
    // common path for first-occurrence-only sessions under Brad's rule).
    if (detected.length === 0) return [];

    const detectedExerciseIds = [...new Set(detected.map((d) => d.exerciseId))];
    const nameRows = await withTranslations(
      db
        .select({ id: exercises.id, name: exerciseName(language) })
        .from(exercises),
      language,
    ).where(inArray(exercises.id, detectedExerciseIds));
    const nameById = new Map(nameRows.map((r) => [r.id, r.name]));

    return detected.map((d) => ({
      ...d,
      exerciseName: nameById.get(d.exerciseId) ?? "Unknown",
    }));
  }

  /**
   * M13 sync-hardening (Cluster 1a Task 1): replay-safe reconstruction of
   * the `personalRecords` response list for an ALREADY-recorded session.
   *
   * The bug: `SessionRepository.recordSession`'s two replay paths (the
   * step-0 sequential short-circuit and the concurrent-race backstop)
   * currently pass `personalRecords: []` to `buildRecordedSession` —
   * per-set `is_personal_record` flags survive the refetch, but the
   * TOP-LEVEL list the Summary screen reads comes back empty on every
   * replay. Once mobile actually sends `clientSessionId` (this cluster's
   * companion mobile change), a genuine retry-after-success blanks the
   * PR list the user should see.
   *
   * Why this does NOT just call `recordPRsForSession` again: that method
   * compares each candidate against the row IT ITSELF already upserted
   * into `personal_records` on the original (non-replay) call — by
   * replay time, `personal_records.value` already equals the candidate's
   * value, so `candidate > prior` is always false and it silently
   * returns `[]` again. Self-referential and unsafe on already-persisted
   * sets, per the docstring above.
   *
   * Instead this recomputes the same partition `recordPRsForSession` used
   * at write time, sourced entirely from immutable `exercise_sets` rows:
   *
   *   1. Load THIS session's completed sets. Empty → `[]` (cancelled
   *      session, or nothing completed).
   *   2. Read the CURRENT `personal_records` rows for the touched
   *      exercises, keeping only the ones whose `set_id` is one of this
   *      session's own sets — i.e. the (exerciseId, recordType) pairs
   *      this session still canonically holds. This is the authoritative
   *      "attributable to this session" check: if a LATER session has
   *      since beaten this one, its row's `set_id` no longer matches ours
   *      and it correctly drops out (mirrors what a fresh per-set
   *      `is_personal_record` flag refetch would show).
   *   3. Load every OTHER session's completed sets for the same
   *      exercises (excluding this session) and collapse them to a
   *      best-per-key map — the historical baseline this session's
   *      candidates were compared against at write time.
   *   4. For each attributable row, previousValue = that baseline's
   *      value for the same key. No baseline (this session was the
   *      first-ever set for that exercise+type) → excluded, mirroring
   *      Brad's first-workout rule.
   *
   * Caveat (documented, not fixed here): if an unrelated session for the
   * SAME user+exercise completes strictly between the original commit
   * and the replay — an edge case outside the retry-safety scenario this
   * fix targets — `previousValue` reflects the baseline AT REPLAY TIME
   * rather than at original-detection time. Read-only: never writes to
   * `personal_records` or `exercise_sets`.
   */
  async getPersonalRecordsForSessionReplay(
    userId: string,
    sessionId: string,
    tx?: DbOrTx,
    language: Language = DEFAULT_LANGUAGE,
  ): Promise<DetectedPersonalRecord[]> {
    const db = tx ?? getDb();

    const sessionSets = await db
      .select({
        setId: exerciseSets.id,
        exerciseId: sessionExercises.exerciseId,
        weightKg: exerciseSets.weightKg,
        reps: exerciseSets.reps,
        durationSeconds: exerciseSets.durationSeconds,
        distanceMeters: exerciseSets.distanceMeters,
        category: sessionExercises.exerciseCategory,
      })
      .from(exerciseSets)
      .innerJoin(
        sessionExercises,
        eq(exerciseSets.sessionExerciseId, sessionExercises.id),
      )
      .innerJoin(
        workoutSessions,
        eq(sessionExercises.sessionId, workoutSessions.id),
      )
      .where(
        and(
          eq(workoutSessions.id, sessionId),
          eq(workoutSessions.userId, userId),
          eq(exerciseSets.isCompleted, true),
        ),
      );

    if (sessionSets.length === 0) return [];

    const sessionSetIds = new Set(sessionSets.map((s) => s.setId));
    const touchedExerciseIds = [
      ...new Set(sessionSets.map((s) => s.exerciseId)),
    ];

    // Current canonical PRs for the touched exercises — narrowed to the
    // ones this session's own sets still hold (step 2 in the docstring).
    const currentPRs = await db
      .select({
        exerciseId: personalRecords.exerciseId,
        recordType: personalRecords.recordType,
        value: personalRecords.value,
        setId: personalRecords.setId,
      })
      .from(personalRecords)
      .where(
        and(
          eq(personalRecords.userId, userId),
          inArray(personalRecords.exerciseId, touchedExerciseIds),
        ),
      );
    const attributablePRs = currentPRs.filter(
      (rec) => rec.setId != null && sessionSetIds.has(rec.setId),
    );
    if (attributablePRs.length === 0) return [];

    // Every OTHER session's completed sets for the same exercises — the
    // historical baseline (step 3 in the docstring).
    const otherSets = await db
      .select({
        setId: exerciseSets.id,
        exerciseId: sessionExercises.exerciseId,
        weightKg: exerciseSets.weightKg,
        reps: exerciseSets.reps,
        durationSeconds: exerciseSets.durationSeconds,
        distanceMeters: exerciseSets.distanceMeters,
        category: sessionExercises.exerciseCategory,
      })
      .from(exerciseSets)
      .innerJoin(
        sessionExercises,
        eq(exerciseSets.sessionExerciseId, sessionExercises.id),
      )
      .innerJoin(
        workoutSessions,
        eq(sessionExercises.sessionId, workoutSessions.id),
      )
      .where(
        and(
          eq(workoutSessions.userId, userId),
          eq(exerciseSets.isCompleted, true),
          inArray(sessionExercises.exerciseId, touchedExerciseIds),
          ne(workoutSessions.id, sessionId),
        ),
      );
    const priorBestPerKey = bestCandidatePerKey(candidatesForSets(otherSets));

    const detected: Array<Omit<DetectedPersonalRecord, "exerciseName">> = [];
    for (const rec of attributablePRs) {
      const key = `${rec.exerciseId}|${rec.recordType}`;
      const prior = priorBestPerKey.get(key);
      if (!prior) continue; // no other-session baseline — first-occurrence, excluded

      const newValue = parseFloat(rec.value);
      const previousValue = parseFloat(prior.value.toFixed(2));
      if (isBetterRecordValue(rec.recordType, newValue, previousValue)) {
        detected.push({
          exerciseId: rec.exerciseId,
          recordType: rec.recordType,
          newValue,
          previousValue,
          setId: rec.setId as string,
        });
      }
    }

    if (detected.length === 0) return [];

    const detectedExerciseIds = [...new Set(detected.map((d) => d.exerciseId))];
    const nameRows = await withTranslations(
      db
        .select({ id: exercises.id, name: exerciseName(language) })
        .from(exercises),
      language,
    ).where(inArray(exercises.id, detectedExerciseIds));
    const nameById = new Map(nameRows.map((r) => [r.id, r.name]));

    return detected.map((d) => ({
      ...d,
      exerciseName: nameById.get(d.exerciseId) ?? "Unknown",
    }));
  }
}
