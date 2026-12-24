import type {
  CachedDashboard,
  DashboardPayload,
} from "@/domain/models/dashboard";
import type { Exercise, ExerciseFilters } from "@/domain/models/exercise";
import type {
  CachedProfilePage,
  ProfilePageData,
} from "@/domain/models/profilePage";
import type { OnboardingState } from "@/domain/models/onboarding";
import type {
  Notification,
  NotificationRemovals,
} from "@/domain/models/notification";
import type { NotificationPreferences } from "@/domain/models/notification-preferences";
import type { PersonalRecord, RecordType } from "@/domain/models/record";
import type {
  ReferenceEntry,
  ReferenceList,
  ReferenceListKind,
} from "@/domain/models/reference-list";
import type { ExerciseSet, WorkoutSession } from "@/domain/models/session";
import type {
  CachedWorkoutDetail,
  CachedWorkoutHistory,
  CachedWorkoutsList,
  Workout,
  WorkoutHistory,
  WorkoutListType,
  WorkoutQuota,
} from "@/domain/models/workout";
import type {
  EntitlementVerdict,
  SyncOperation,
  SyncStatus,
} from "@/domain/ports/sync.types";
import type {
  HomePayload,
  BodyTrendPoint,
  VolumeStats,
} from "@/domain/models/progress";
import type { Streak } from "@/domain/models/streak";
import type { Achievement } from "@/domain/models/achievement";
import type { Goal } from "@/domain/models/goal";
import type { HabitCompletion } from "@/domain/models/habit-completion";
import type { MyCoaching } from "@/domain/models/myCoaching";
import type { HabitConfig } from "@/domain/models/habit-config";
import type { CoachOverview } from "@/domain/models/coachOverview";
import type { ClientDetail } from "@/domain/models/clientDetail";
import type { TrainerClient } from "@/domain/models/trainerClient";
import type { ProgramSummary } from "@/domain/models/program";
import type { MealPlan, MealprintPreferences } from "@/domain/models/mealprint";
import type {
  Food,
  FuelToday,
  Meal,
  NutritionTarget,
  Recipe,
} from "@/domain/models/nutrition";
import type {
  NutritionPlansCache,
  PlansShoppingCache,
} from "@/domain/models/nutritionPlans";
import type { UserMeal } from "@/domain/models/userMeals";
import type {
  AthleteFormRequests,
  LocalFormState,
  AthleteFormHistory,
} from "@/domain/models/athleteForms";
import type {
  ChatMessage,
  ChatOutboxItem,
  ChatThread,
} from "@/domain/models/chat";
import type {
  ClientForm,
  CoachFormConflict,
  CoachFormStats,
  CoachFormsLibrary,
  FormResponse,
  FormSchedule,
} from "@/domain/models/coachForms";
import type {
  CachedClientProfile,
  CachedClientSettings,
} from "@/domain/models/coachClientProfiles";
import type {
  PendingProgressPhotoSet,
  ProgressPhotosCache,
} from "@/domain/models/progressPhotos";
import type {
  AthleteResource,
  ClientResource,
  CoachResource,
  ResourceShares,
} from "@/domain/models/coachResources";
import type { CoachClientPhotosCache } from "@/domain/models/coachProgressPhotos";
import type {
  CoachFeedPage,
  CoachNotificationSettings,
  CoachTodayPayload,
} from "@/domain/models/coachNotifications";
import type { CoachTrainingReview } from "@/domain/models/coachTrainingReview";
import type {
  CoachCalendarCache,
  MyCoachSessions,
} from "@/domain/models/coachCalendar";
import type {
  CoachClientChanges,
  CoachClientTrainingWeek,
} from "@/domain/models/coachClientSections";
import type { CoachWeeklySummary } from "@/domain/models/coachWeeklySummary";
import type { CoachPractice } from "@/domain/models/coachPractice";
import type { TranslationConsent } from "@/domain/models/translationConsent";

/**
 * One row in the recent-sets cache. Keyed by (userId, exerciseId,
 * setNumber); last-write-wins on upsert. Carries the weight + reps the
 * user logged on their most recent attempt at that set number for that
 * exercise. Null weight or null reps are filtered out at upsert time.
 */
export type RecentSetEntry = {
  exerciseId: string;
  setNumber: number;
  weightKg: number;
  reps: number;
  /** ISO timestamp from the originating session's completedAt. */
  recordedAt: string;
};

/**
 * Port for local persistence (SQLite).
 * Implementations: SQLiteStorageAdapter (prod), InMemoryStorageAdapter (test).
 *
 * Methods are added per-feature milestone.
 */
export interface StoragePort {
  /**
   * Initialize local database tables.
   *
   * `backendFingerprint` identifies which backend the cache was populated
   * against (the compiled Supabase URL). When omitted/empty, the fingerprint
   * check is skipped entirely — preserves existing no-arg callers/tests.
   * When provided, it's compared against the stamp in the `meta` table:
   *   - absent (no prior stamp) OR differs from the stored value → wipe
   *     the cache (`clearAll()`), record the change (`backendChanged()`
   *     returns true), then stamp the new fingerprint.
   *   - equals the stored value → no wipe, `backendChanged()` returns false.
   *
   * The "absent → wipe" branch handles an existing install's first launch
   * on a build that introduces fingerprinting: it has no stamp yet but may
   * hold stale data from a prior backend, so a one-time wipe is correct (a
   * fresh install just wipes an already-empty cache — a no-op).
   *
   * Spec: specs/milestones — backend-fingerprint cache/session auto-wipe
   */
  initialize(backendFingerprint?: string): Promise<void>;

  /**
   * Whether the most recent `initialize()` call detected a backend change
   * (or an absent stamp) and wiped the cache. Callers use this to decide
   * whether to also clear the local auth session (a stale session from a
   * different backend project would otherwise linger). Always `false` when
   * `initialize()` was called with no fingerprint.
   */
  backendChanged(): boolean;

  /**
   * Subscribe to local-write notifications for a set of tables.
   *
   * This is the reactivity primitive the offline-first read path was missing.
   * Every cached read in the app is a one-shot synchronous snapshot captured in
   * a `useMemo`; before this existed, a local write was invisible to any
   * already-mounted consumer unless that consumer happened to have a
   * hand-placed `rereadCache()` / revision bump wired to it. That is why an
   * offline-created workout, exercise or recipe did not appear until the user
   * pulled to refresh — the read ran, it just ran against a snapshot taken
   * before the write, and nothing told it to run again.
   *
   * Backed by SQLite's own `sqlite3_update_hook` via expo-sqlite's
   * `addDatabaseChangeListener`, so it fires for EVERY write to the database
   * regardless of which code path made it — including the `swapLocal*Id`
   * reconciliation the sync drain performs, which previously re-keyed cached
   * rows with no way to tell the UI.
   *
   * Contract:
   * - `tables` is matched exactly (SQLite reports the bare table name). An
   *   empty array subscribes to nothing and is a no-op.
   * - The callback receives the set of tables that changed since the last
   *   delivery. It is invoked at most once per debounce window per subscriber,
   *   NOT once per changed row: the update hook fires per rowId, so a
   *   2000-row `cacheExercises` transaction would otherwise deliver 2000
   *   notifications. Callers get one.
   * - Delivery is asynchronous (always a later tick), so a subscriber can
   *   safely call back into storage without re-entering an in-progress write.
   * - Returns an unsubscribe function. Calling it twice is safe.
   *
   * Implementations that cannot observe writes (the in-memory test double
   * drives this explicitly) must still honour the subscribe/unsubscribe
   * contract.
   */
  subscribe(
    tables: readonly string[],
    onChange: (changed: ReadonlySet<string>) => void,
  ): () => void;

  // -- Sync Queue --
  enqueueMutation(entry: EnqueueMutationInput): void;
  getPendingMutations(): SyncQueueEntry[];
  /**
   * Every queue row the server has not accepted yet, regardless of whether it
   * is retryable, in flight, blocked or terminally failed. Used by read-model
   * refreshes that must not overwrite optimistic state while any contributing
   * write remains unresolved.
   */
  getUncompletedMutations(): SyncQueueEntry[];
  /**
   * Atomically claim a queue entry: flips status to `in_flight` ONLY
   * when the row is currently `pending` or `failed`. Returns `true`
   * if the caller now owns the entry (proceed with the fetch),
   * `false` if another drain has already claimed it (skip silently).
   *
   * This is the storage-layer guard against concurrent drains
   * processing the same entry — Inspector Brad PR #62 found this
   * race after the inline post-Submit drain landed: `useSyncWorker`
   * has its own `flushingRef` but the inline call from
   * `WorkoutRatingContainer.onSubmit` doesn't see that ref. With an
   * unconditional UPDATE, both drains could mark the same entry
   * in-flight + fire duplicate POSTs (and `recordSession` has no
   * idempotency key, so the server would create two session rows).
   * Conditional UPDATE + affected-rows check prevents that at the
   * SQL level, no matter how many concurrent callers exist.
   */
  markMutationInFlight(id: number): boolean;
  markMutationCompleted(id: number): void;
  markMutationFailed(id: number, errorMessage: string): void;
  /**
   * Flip an entry to `permanently_failed` — a permanent client error
   * (4xx except 408/429) the drain must NOT auto-retry. Unlike
   * `markMutationFailed` this does NOT increment `retry_count` (there is no
   * retry to budget); the status alone makes it terminal. Excluded from
   * `getPendingMutations` (no in-drain retry storm), but returned by
   * `getFailedExhaustedEntries` (visible in the review UI) and re-openable by
   * `resetFailedEntries` (recoverable after an app fix — otherwise it'd be
   * silently stranded, the exact M13 gap that read path closed for `failed`).
   */
  markMutationPermanentlyFailed(id: number, errorMessage: string): void;
  /**
   * Rewrite the payload of an already-queued mutation, in place. Only
   * touches entries still in `pending` or `failed` — never an `in_flight`
   * entry (a drain may have already serialized its body) nor a
   * `completed`/`blocked_entitlement` one. No-op when the id isn't a
   * rewritable entry.
   *
   * Powers offline edit-coalescing (04.6): when a user edits an exercise
   * whose create POST hasn't flushed yet, `updateExerciseCommand` rewrites
   * that pending create's payload instead of enqueueing a second mutation
   * against a server id that doesn't exist yet. It also coalesces rapid
   * re-edits of an already-synced exercise onto a single pending PATCH.
   *
   * `payload` is serialized the same way as `enqueueMutation` so the
   * stored wire-format stays consistent.
   */
  updateMutationPayload(id: number, payload: unknown): void;
  /**
   * Rewrite a row the drain has claimed, for the drain itself: what it is about
   * to send, saved first so a retry knows it. Only touches an in-flight row.
   */
  updateClaimedMutationPayload(id: number, payload: unknown): void;
  /**
   * Replace the payload of a queued row without changing its lifecycle state.
   * Unlike `updateMutationPayload`, this may touch terminal/blocked rows, but
   * never an in-flight or completed row. Used when newer intent supersedes one
   * field of an older recoverable mutation while the remaining failed payload
   * must stay available to the user's retry flow.
   */
  replaceInactiveMutationPayload(id: number, payload: unknown): void;
  /**
   * Every not-yet-`completed` queue entry for one entity, oldest first.
   *
   * Distinct from `getPendingMutations()`, which filters to
   * `pending`/`failed` under the retry budget — and therefore CANNOT answer the
   * two questions that matter when a user acts on a row that hasn't synced:
   *
   *   1. "Is this row still only local?" A create sitting in `permanently_failed`
   *      or `in_flight` is invisible to `getPendingMutations`, so a delete would
   *      conclude the row exists server-side and issue
   *      `DELETE /exercises/local-…` → 400 "Invalid identifier format".
   *   2. "Is there an entry I should fold this edit into?" The coalescing path in
   *      `update-exercise.command` used `getPendingMutations()` and so missed a
   *      `permanently_failed` create, enqueueing `PATCH /exercises/local-…`
   *      instead — one more dead entry per edit.
   *
   * Includes `blocked_entitlement` and `permanently_failed` deliberately: both
   * mean "the server has not accepted this yet", which is exactly what a caller
   * asking this question needs to know.
   */
  getQueuedEntriesForEntity(
    entityType: string,
    entityId: string,
  ): SyncQueueEntry[];
  /**
   * Return `in_flight` entries to `pending`. Call ONCE at app start, before the
   * first drain.
   *
   * `in_flight` was a one-way door: no query moved it back, and nothing swept it
   * at launch — so an app killed, OOM'd or force-quit mid-POST stranded that
   * mutation forever. It was invisible to every future drain AND to the
   * `/sync-failed` review UI, while `getSyncStats().inFlight` kept counting it,
   * which is how the UI could sit on "Syncing…" permanently. A force-quit during
   * `POST /sessions/record` silently lost the workout.
   *
   * Safe at startup precisely because it runs at startup: no drain can hold a
   * claim in a process that has only just begun. The ambiguity it creates — the
   * request may have reached the server — is what `idempotencyKey` covers.
   *
   * Returns the number of rows recovered, so a non-zero count can be logged as
   * evidence the app previously died mid-sync.
   */
  recoverInFlightMutations(): number;
  /**
   * Record that a request for this entry is about to be sent. Increments
   * `dispatchCount` and nothing else. Called by the drain immediately before
   * `fetch` — not at claim time, because a claimed entry can still be deferred
   * without being sent, and treating that as "dispatched" would needlessly
   * disable coalescing while the reference catalogue loads.
   */
  markMutationDispatched(id: number): void;
  /**
   * Re-read one queue row by id, or `null` if it no longer exists.
   *
   * The drain snapshots its work list once (`getPendingMutations`), so an entry's
   * stored payload can be REWRITTEN after that snapshot and before the entry is
   * sent — which is exactly what `swapLocal*Id` does when an earlier entry in the
   * same batch flushes and reconciles a dependency's `local-…` id. Sending the
   * snapshot would put a local id on the wire and earn a guaranteed 4xx, resolved
   * only on a later drain. Re-reading immediately before dispatch closes that
   * window, so a batch of create + dependent-write converges in ONE pass.
   */
  getMutationById(id: number): SyncQueueEntry | null;
  /**
   * Postpone an entry WITHOUT consuming its retry budget.
   *
   * The distinction that matters: `markMutationFailed` means "the server rejected
   * this attempt", and burning a retry is right. This means "we did not get an
   * answer, or we knowingly declined to send" — no attempt was made, so charging
   * the budget is wrong.
   *
   * Two cases need it, and both previously stranded real user data:
   * - **Offline / transport failure.** The drain fires on mount, on every
   *   foreground transition, on reconnect, from a dozen inline call sites and now
   *   on enqueue — none of which consult connectivity. With a 5s→20s backoff, an
   *   offline stretch of ~25 seconds while the user carries on using the app is
   *   enough to exhaust an entry, after which it is invisible to every future
   *   drain and only `/sessions/record` entries are auto-resurrected on reconnect.
   * - **A missing reference catalogue.** The drain declines to send an exercise
   *   whose muscle/equipment enums cannot be resolved yet; the resolution's own
   *   docstring calls that "not a transient condition", so it must not consume a
   *   transient budget.
   *
   * Sets `failed` + `error_message` + `next_attempt_at` (so it still backs off and
   * still shows in the sync UI) and leaves `retry_count` untouched.
   */
  markMutationDeferred(
    id: number,
    reason: string,
    kind: DeferKind,
    retryAfterSeconds?: number,
  ): void;
  /**
   * M10.6: flip a queue entry to `blocked_entitlement` and persist the
   * server's verdict on the row. The sync worker calls this in response
   * to HTTP 402 + `code: "ENTITLEMENT_DENIED"` and CONTINUES processing
   * the rest of the queue (one blocked entry never aborts the flush).
   *
   * Blocked entries are excluded from `getPendingMutations()` — they
   * only re-enter the pool via `unblockEntries` (called by
   * `useAutoRetryOnUpgrade` on tier-change or by an explicit user
   * "Retry" action) or via `discardEntries` (delete entirely).
   *
   * Verdict is stored on the row as JSON so a single-column schema
   * extension keeps the migration trivial (no sibling table) and
   * survives app restarts (AC 12.2).
   *
   * Spec: specs/11-payments-subscriptions/design.md § Sync-queue entitlement handling (M10.6)
   * Satisfies: requirements.md AC 12.1, 12.2
   */
  markMutationBlocked(id: number, verdict: EntitlementVerdict): void;
  /**
   * Read all entries currently in the `blocked_entitlement` state.
   * Powers `useBlockedSyncEntries` (banner + review screen) and the
   * tier-change unblock logic in `useAutoRetryOnUpgrade`.
   *
   * Returned in FIFO order (oldest first) so the UI's "earliest
   * blocked at" derives from the head row without an extra scan.
   */
  getBlockedEntries(): SyncQueueEntry[];
  /**
   * Flip the given entry ids from `blocked_entitlement` back to
   * `pending` and clear their stored verdict. Used by:
   *   1. Explicit user retry ("Retry these N items" on /sync-blocked)
   *   2. `useAutoRetryOnUpgrade` after observing a satisfying tier change
   *
   * Silently skips ids that aren't currently `blocked_entitlement`
   * (defensive — the verdict might already have been cleared by another
   * tab / a concurrent unblock).
   */
  unblockEntries(ids: readonly number[]): void;
  /**
   * Permanently delete the given queue entries. Called from the Discard
   * CTA on /sync-blocked. The container is responsible for any local-
   * data cleanup (e.g. the cached workout row the entry referenced) —
   * the storage layer doesn't reference-count across mutation types.
   */
  discardEntries(ids: readonly number[]): void;
  /**
   * Read every entry that has exhausted its retry budget:
   * `status = 'failed' AND retry_count >= max_retries`, OR
   * `status = 'permanently_failed'` (a permanent 4xx that never entered the
   * retry loop). FIFO order (oldest first), mirroring `getBlockedEntries`.
   *
   * M13 sync-hardening: `getPendingMutations()` deliberately excludes
   * these rows forever (retry_count < max_retries is part of its WHERE
   * clause) — without this read path they were invisible to every future
   * drain, so a completed-workout `POST /sessions/record` that failed 3
   * times (e.g. an offline stretch) got permanently stranded, and every
   * server-derived view (coach adherence, workout-detail PR state, the
   * You-page volume stat) read empty forever even after connectivity
   * returned. Powers `useSyncWorker`'s reconnect-triggered resurrect
   * (`resetFailedEntries`) and the `useFailedSyncEntries` review-UI banner.
   *
   * Spec: specs/milestones/M13-sync-hardening
   */
  getFailedExhaustedEntries(): SyncQueueEntry[];
  /**
   * Flip the given entry ids from `failed` or `permanently_failed` back to
   * `pending`, zeroing `retry_count` and clearing `error_message` — the
   * "self-heal" half of the reconnect flow. Conditional on
   * `status IN ('failed', 'permanently_failed')` (mirrors `unblockEntries`'s
   * conditional on `blocked_entitlement`) so a stale id
   * that's already been discarded, or that a concurrent drain already
   * moved to `in_flight`/`completed`, is silently skipped rather than
   * corrupting an unrelated row.
   *
   * Called by `useSyncWorker` exactly once per offline→online transition
   * (before the transition's flush), and by the Retry CTA on
   * `/sync-failed`. Does NOT itself trigger a flush — callers are
   * responsible for following up with `processSyncQueue` so the
   * newly-`pending` rows actually get sent.
   */
  resetFailedEntries(ids: readonly number[]): void;
  getSyncStats(): SyncStats;
  pruneCompletedMutations(olderThanHours?: number): void;

  // -- Sync Metadata --
  getLastSyncedAt(entityType: string): string | null;
  setLastSyncedAt(entityType: string, timestamp: string): void;

  // -- Exercise Cache --
  /** Read cached exercises, applying filters locally for instant response. */
  getCachedExercises(filters?: ExerciseFilters): Exercise[];
  /** Upsert a batch of exercises into the local cache (single transaction). */
  cacheExercises(exercises: Exercise[]): void;
  /** Read a single cached exercise by id, or null if not found. */
  getCachedExercise(id: string): Exercise | null;
  /** Age of the exercise cache as an ISO timestamp, or null if empty. */
  getExerciseCacheAge(): string | null;
  /**
   * Save a custom (user-created) exercise to the cache. Identical shape to
   * `cacheExercises` for a single row, but semantically separate so call-sites
   * document intent. Must set isCustom=true on the stored payload.
   */
  saveCustomExercise(exercise: Exercise): void;

  /**
   * Remove a single cached exercise by id. No-op when the row isn't
   * cached. Used by the delete-exercise command after a successful
   * API DELETE so the list updates immediately.
   */
  removeCachedExercise(id: string): void;

  // -- Reference-List Cache --
  /**
   * Read the cached reference list for a kind, or null if not cached yet.
   *
   * Spec: design.md § Reference-List Cache > Port extensions · AC 7.10, 7.14
   */
  getCachedReferenceList(kind: ReferenceListKind): ReferenceList | null;
  /**
   * Replace the cached entries for a kind in a single operation. Sets
   * `synced_at` to now in implementation.
   */
  cacheReferenceList(kind: ReferenceListKind, entries: ReferenceEntry[]): void;
  /**
   * Age of the cached reference list as an ISO timestamp, or null if empty.
   * Equivalent to `getCachedReferenceList(kind)?.syncedAt ?? null` but
   * cheaper when the caller only needs the timestamp.
   */
  getReferenceListAge(kind: ReferenceListKind): string | null;

  // -- Workouts Cache (M2) --
  /**
   * Read the cached workouts list slice for `(userId, type)`. Returns
   * null when the slice has never been cached. The query layer uses this
   * + `isWorkoutsListStale` to decide whether to render cache-first then
   * background-refresh.
   *
   * Spec: specs/04-workout-management/design.md § SQLite cache shape
   */
  getCachedWorkoutsList(
    userId: string,
    type: WorkoutListType,
  ): CachedWorkoutsList | null;

  /**
   * Write-through the latest backend list slice for `(userId, type)`.
   * Stamps `syncedAt = now()`. `quota` should be non-null only when
   * `type='mine'` (matching the backend's envelope semantics).
   */
  cacheWorkoutsList(
    userId: string,
    type: WorkoutListType,
    workouts: Workout[],
    quota: WorkoutQuota | null,
  ): void;

  /** ISO timestamp of the last cached refresh, or null if no row. */
  getWorkoutsListAge(userId: string, type: WorkoutListType): string | null;

  /**
   * Read the cached single-workout detail. Populated by the popover
   * detail open and refreshed by every list refetch (the list response
   * carries full workout payloads, so we splatter them into the detail
   * cache too).
   */
  getCachedWorkoutDetail(
    userId: string,
    workoutId: string,
  ): CachedWorkoutDetail | null;

  /** Write-through the workout detail. Stamps `syncedAt = now()`. */
  cacheWorkoutDetail(userId: string, workout: Workout): void;

  /**
   * Read the cached per-workout history slice (detail hero's history block).
   * Cache-first so the block survives offline; null when never fetched.
   */
  getCachedWorkoutHistory(
    userId: string,
    workoutId: string,
  ): CachedWorkoutHistory | null;

  /** Write-through the per-workout history. Stamps `syncedAt = now()`. */
  cacheWorkoutHistory(
    userId: string,
    workoutId: string,
    history: WorkoutHistory,
  ): void;

  /**
   * Read the coach's cached Workout-library list (all workouts they authored,
   * UNFILTERED). A DEDICATED slot — distinct from the shared `mine` list cache,
   * which for a trainer holds the owner-visible-filtered set — so the coach
   * library works offline without colliding. Null when never fetched.
   */
  getCachedCoachWorkoutLibrary(userId: string): Workout[] | null;

  /** Write-through the coach's Workout-library list. Stamps `syncedAt = now()`. */
  cacheCoachWorkoutLibrary(userId: string, workouts: Workout[]): void;

  /**
   * Remove a workout from list + detail (+ history) caches after a successful
   * delete. No-op when the rows aren't cached.
   */
  removeCachedWorkout(userId: string, workoutId: string): void;

  // -- Dashboard Cache (M1) --
  /**
   * Read the cached dashboard payload for a user, or null if none.
   *
   * Spec: specs/06-progress-goals/design.md § Dashboard mobile architecture
   *       (M1) > Offline cache · requirements.md STORY-005 AC 5.9
   */
  getCachedDashboard(userId: string): CachedDashboard | null;
  /**
   * Write-through the latest backend payload for a user, stamping
   * `syncedAt = now()`.
   */
  cacheDashboard(userId: string, payload: DashboardPayload): void;
  /**
   * Age of the cached dashboard as an ISO timestamp, or null if none.
   * Equivalent to `getCachedDashboard(userId)?.syncedAt ?? null` but
   * cheaper when only the timestamp is needed (stale-indicator caption).
   */
  getDashboardAge(userId: string): string | null;
  /**
   * Drop the cached dashboard payload for a user. Called by mutation
   * commands that change data the dashboard depends on (e.g. workout
   * create / edit / delete affects `recentWorkouts`) so the next
   * dashboard read sees the cache as missing/stale and triggers a
   * fresh fetch instead of showing the pre-mutation snapshot.
   */
  invalidateDashboard(userId: string): void;

  // -- Coach You Cache (10-trainer-features) --
  /**
   * Read the cached Coach You overview for a trainer, or null if none.
   * One row per userId; same JSON-blob shape as `cached_dashboard`. The
   * query/hook layer enforces staleness (cache-first then refresh).
   */
  getCachedCoachOverview(userId: string): CoachOverview | null;
  /**
   * Write-through the latest backend overview for a trainer, stamping
   * `syncedAt = now()`.
   */
  cacheCoachOverview(userId: string, payload: CoachOverview): void;
  /**
   * Age of the cached overview as an ISO timestamp, or null when no row.
   */
  getCoachOverviewAge(userId: string): string | null;

  // -- Client Detail Cache (M8 Coach Phase 5) --
  /**
   * Read the cached Client Detail aggregate for `(traineruserId, clientId)`, or
   * null if none. Keyed by BOTH ids so a coach browsing many clients keeps a
   * per-client slot, and one coach's cache never bleeds into another's.
   * Staleness is enforced by the hook (cache-first then refresh).
   */
  getCachedClientDetail(userId: string, clientId: string): ClientDetail | null;
  /**
   * Write-through the latest backend aggregate for `(userId, clientId)`,
   * stamping `synced_at = now()`.
   */
  cacheClientDetail(
    userId: string,
    clientId: string,
    payload: ClientDetail,
  ): void;
  /** Age of the cached aggregate as an ISO timestamp, or null when no row. */
  getClientDetailAge(userId: string, clientId: string): string | null;
  /**
   * Drop the cached Client Detail aggregate for `(userId, clientId)` (spec 25
   * coach↔client offboarding F2) — the next read is forced to re-fetch, so a
   * removed client's stale card never resurfaces from cache. Mirrors
   * `invalidateDashboard`/`invalidateHome`.
   */
  invalidateClientDetail(userId: string, clientId: string): void;

  // -- Clients Roster Cache (10-trainer-features) --
  /**
   * Read the cached client roster for a trainer, or null if none. One row per
   * userId; `payload` is the full JSON-serialised `TrainerClient[]`. Staleness
   * is enforced by the hook (cache-first then refresh).
   */
  getCachedTrainerClients(userId: string): TrainerClient[] | null;
  /**
   * Write-through the latest backend roster for a trainer, stamping
   * `syncedAt = now()`.
   */
  cacheTrainerClients(userId: string, payload: TrainerClient[]): void;
  /**
   * Age of the cached roster as an ISO timestamp, or null when no row.
   */
  getTrainerClientsAge(userId: string): string | null;
  /**
   * Drop the cached client roster for a trainer (spec 25 coach↔client
   * offboarding F2) — forces the next read to re-fetch, so a removed client
   * disappears from the roster (and the freed seat count updates) as soon as
   * the Clients screen regains focus. Mirrors `invalidateDashboard`.
   */
  invalidateTrainerClients(userId: string): void;

  // -- Programmes List Cache (19-programs, Phase 9 mobile — coach F1) --
  /**
   * Read the cached programmes list for a trainer, or null if none. One row
   * per userId; `payload` is the full JSON-serialised `ProgramSummary[]`.
   * Staleness is enforced by the hook (cache-first then refresh). Programme
   * DETAIL is never cached — the editor fetches it live.
   */
  getCachedPrograms(userId: string): ProgramSummary[] | null;
  /**
   * Write-through the latest backend programmes list for a trainer,
   * stamping `syncedAt = now()`.
   */
  cachePrograms(userId: string, payload: ProgramSummary[]): void;
  /**
   * Age of the cached programmes list as an ISO timestamp, or null when no
   * row.
   */
  getProgramsAge(userId: string): string | null;

  // -- Notifications Cache (09) --
  /**
   * Read cached notifications, newest-first, capped at `limit` (default
   * 100 — the LRU bound). Powers the offline-first list render before
   * the background refresh. Not user-scoped: the cache holds one user's
   * rows at a time (wiped on sign-out via clearAll).
   *
   * Spec: specs/09-notifications-social/design.md § SQLite cache schema
   */
  getCachedNotifications(limit?: number): Notification[];
  /**
   * Upsert a batch of notifications (server-truth wins on id conflict),
   * then prune to the newest 100 by `created_at` (LRU). Called by the
   * list refresh write-through.
   */
  cacheNotifications(notifications: Notification[]): void;
  /**
   * After the newest page was cached: drop the rows it should have held but
   * didn't, because the user removed them on another device (PER-242).
   * `isWhole`: there are no older pages.
   */
  dropNotificationsMissingFrom(page: Notification[], isWhole: boolean): void;
  /**
   * Count cached unread rows (`read_at IS NULL`). Offline fallback for
   * the bell badge; the server-authoritative count comes from the list
   * response when online.
   */
  getCachedUnreadCount(): number;
  /**
   * Optimistically mark one cached row read. COALESCE semantics — only
   * stamps `read_at` when currently null — so an offline mark then a
   * later sync replay preserves the original moment (locked decision #3).
   */
  markCachedNotificationRead(id: string, readAt: string): void;
  /** Optimistically mark every cached unread row read (COALESCE). */
  markAllCachedNotificationsRead(readAt: string): void;
  /** Drop one row from the cache and remember it as removed (PER-242). */
  removeCachedNotification(id: string, seenAt: string): void;
  /** Drop every row created up to `seenAt`, and remember that moment. */
  removeCachedNotificationsUpTo(seenAt: string): void;
  getNotificationRemovals(): NotificationRemovals;
  /**
   * Read the cached per-type opt-in map, or null when nothing is cached
   * yet. Normalised to known types on read.
   */
  getCachedNotificationPreferences(): NotificationPreferences | null;
  /**
   * Write-through the per-type opt-in map (single row). Called on
   * preferences fetch, on optimistic toggle, and on sync-flush reset to
   * the server's merged column.
   */
  cacheNotificationPreferences(preferences: NotificationPreferences): void;

  // -- Profile-Page Cache (M6) --
  /**
   * Read the cached `/profile/page` payload for a user, or null if
   * none. One row per user — same shape as `cached_dashboard`.
   *
   * Spec: specs/milestones/M6-profile/BACKEND_BRIEF.md § Local-DB caching
   */
  getCachedProfilePage(userId: string): CachedProfilePage | null;
  /**
   * Write-through the latest backend payload for a user, stamping
   * `syncedAt = now()`.
   */
  cacheProfilePage(userId: string, payload: ProfilePageData): void;

  // -- Onboarding (user-scoped offline resume mirror) --
  getCachedOnboarding(userId: string): OnboardingState | null;
  cacheOnboarding(userId: string, state: OnboardingState): void;
  clearCachedOnboarding(userId: string): void;
  /**
   * Age of the cached profile-page row as an ISO timestamp, or null
   * when no row exists. Lets a caller fetch only the timestamp
   * without parsing the full JSON blob.
   */
  getProfilePageAge(userId: string): string | null;
  /**
   * Drop the cached profile-page payload for a user. Called by the
   * future PATCH /profile mutation (M6 PR-4) so a stale view doesn't
   * survive an edit. Available now so the storage surface stays
   * symmetrical with `invalidateDashboard`.
   */
  invalidateProfilePage(userId: string): void;

  // -- Home / Progress cache (M4 — 06-progress-goals) --
  /** Cached aggregate Home payload (cache-first cold-start render). */
  getCachedHome(userId: string): HomePayload | null;
  getHomeAge(userId: string): string | null;
  cacheHome(userId: string, payload: HomePayload): void;
  invalidateHome(userId: string): void;

  // -- Goals cache (M16 — Athlete Training page) --
  /** Cached athlete goals list (cache-first render for the Train overview). */
  getCachedGoals(userId: string): Goal[] | null;
  getGoalsAge(userId: string): string | null;
  cacheGoals(userId: string, goals: Goal[]): void;
  invalidateGoals(userId: string): void;

  /** Cached streak rows (StreakHero + the deriveStreak server reconciliation). */
  getCachedStreaks(userId: string): Streak[];
  cacheStreaks(userId: string, streaks: Streak[]): void;

  /** Cached unlocked achievements (milestones row + drawer count). */
  getCachedAchievements(userId: string): Achievement[];
  cacheAchievements(userId: string, achievements: Achievement[]): void;

  /** Cached body-measurement trend (sparkline) — optimistic weigh-in appends here. */
  getCachedBodyTrend(userId: string): BodyTrendPoint[];
  cacheBodyTrend(userId: string, series: BodyTrendPoint[]): void;

  /** Cached You/Progress volume stats (workouts, tonnes, adherence, by-muscle). */
  getCachedVolumeStats(userId: string): VolumeStats | null;
  cacheVolumeStats(userId: string, stats: VolumeStats): void;

  /**
   * Row-level habit-completion cache — feeds the 7-day grid + the offline
   * `deriveStreak` walk. `since` filters to completions on/after a YYYY-MM-DD.
   */
  getCachedHabitCompletions(
    userId: string,
    opts?: { goalId?: string; since?: string },
  ): HabitCompletion[];
  /** Replace the whole cached set for a user (server refresh — server wins). */
  cacheHabitCompletions(userId: string, rows: HabitCompletion[]): void;
  /** Optimistic toggle-on: idempotent per (user, goal, local day). */
  upsertHabitCompletion(row: {
    id: string;
    userId: string;
    goalId: string;
    day: string;
    completedAt: string;
    value: number | null;
  }): void;
  /** Optimistic toggle-off for a (user, goal, local day). */
  removeHabitCompletion(userId: string, goalId: string, day: string): void;

  /**
   * Habit-config cache (18-habit-setup, Phase 18.7 — design.md § 8). One row per
   * (user, category); the setup screen reads cache-first and an
   * enable/edit/disable writes optimistically. `configureHabitCommand` writes
   * the PENDING config locally so the UI shows the new value + "Starts Monday"
   * without changing what the offline streak scores this week.
   */
  getHabitConfigs(userId: string): HabitConfig[];
  /** Replace the whole cached set for a user (server refresh — server wins). */
  cacheHabitConfigs(userId: string, configs: HabitConfig[]): void;
  /** Optimistic enable/edit — idempotent per (user, category). */
  upsertHabitConfig(userId: string, config: HabitConfig): void;
  /** Optimistic disable — drops the (user, category) row from the cache. */
  removeHabitConfig(userId: string, category: string): void;

  /**
   * Rewrite a habit's optimistic `local-…` goalId to the server-assigned id
   * once its habit_config PUT flushes (offline-first residual fix, 18-habit-
   * setup). Unlike `swapLocalExerciseId` (where the local id lives only in the
   * URL path), a habit's local goalId is embedded in the JSON body of any
   * queued `/habit-completions` POST/DELETE mutation (and in the DELETE's
   * query-string endpoint too) — this rewrites BOTH so a completion tapped
   * before the config drain flushes still lands on the real goal instead of
   * 404ing (`goalBelongsToUser` false) and being silently dropped after
   * retries exhaust. Also re-keys any `cached_habit_completions` rows already
   * written under the local id (both the PK and the embedded `goalId`), so
   * the grid doesn't show a stale/duplicate row under the old id.
   *
   * No-op when the ids match or nothing references `localGoalId`. Only
   * touches `sync_queue` rows still `pending`/`failed` (mirrors
   * `updateMutationPayload` — never an `in_flight` entry a drain may have
   * already serialized, nor a `completed`/`blocked_entitlement` one).
   */
  swapLocalHabitGoalId(localGoalId: string, serverGoalId: string): void;

  // -- Active Session (M3) --
  /**
   * Read the user's in-progress session, joining the three normalized
   * tables (`active_sessions` + `session_exercises` + `exercise_sets`)
   * back into a single `WorkoutSession`. Returns null when no row
   * exists. Single-active-session invariant — at most one row per
   * user.
   *
   * Spec: specs/05-active-session/requirements.md STORY-001 / STORY-008
   *       specs/milestones/M3-active-session/FRONTEND_BRIEF.md § StoragePort extensions
   */
  getActiveSession(userId: string): WorkoutSession | null;

  /**
   * Return the user's most recent session row regardless of status.
   * Used by the post-rating Summary screen to render stats AFTER
   * `completeSessionCommand` has flipped the row to `completed` (at
   * which point `getActiveSession` returns null). Distinct from
   * `getActiveSession` so the screens that genuinely need an
   * in-progress row (banner, active screen, rating screen) keep
   * their status filter.
   */
  getLatestSession(userId: string): WorkoutSession | null;

  // -- Training log (PER-141 You page, backend design H) --

  /**
   * Save a finished workout into the phone's training log, the local
   * history the You page, History and Recap read from. Upsert by session
   * id; `swapLocalSessionId` renames the row when the server id lands.
   * Only `completed` sessions of the athlete themself belong here: a
   * coach's on-behalf session (`withClient`) is ignored.
   */
  saveTrainingLogEntry(userId: string, session: WorkoutSession): void;

  /**
   * The sync reply path's id swap for the training log: `POST
   * /sessions/record` returned `serverId` for the workout saved as
   * `localId`. Renames the row (and its nested session ids) and remembers
   * the pair, so a summary that saves the workout after the sync drained
   * still lands under the server id. Personal records carry server session
   * ids, so History's ★ and the Y2b records page match only after this.
   * Touches nothing but the training log.
   */
  linkTrainingLogSessionId(localId: string, serverId: string): void;

  /**
   * Each workout's own personal records, from its `/sessions/record` (or
   * Together) response, keyed by the logged workout id. The PR cache keeps
   * only the latest best per lift, so a lift beaten twice loses its earlier
   * record there; these lists keep every record with the workout that set
   * it. Written by `cacheRecordResponse`; a local id resolves to its
   * linked server id.
   */
  getTrainingLogRecords(
    userId: string,
    sessionIds: readonly string[],
  ): Record<string, RecordResponseSummaryPR[]>;

  /** Finished workouts started in [from, to] (ISO), oldest first. */
  getTrainingLog(
    userId: string,
    range?: { from?: string; to?: string },
  ): WorkoutSession[];

  /** One finished workout from the training log, or null. */
  getTrainingLogEntry(userId: string, id: string): WorkoutSession | null;

  /**
   * When this phone started keeping the training log for the user: before
   * it, the log is empty and older data needs BE-H1 (PER-113). Null until
   * `markTrainingLogSince` first runs.
   */
  getTrainingLogSince(userId: string): string | null;

  /** Stamp the training log's start for the user; a no-op once set. */
  markTrainingLogSince(userId: string, at: string): void;

  /**
   * BE-H1 (PER-113) answers cached by what they cover (`recap:3months`,
   * `month:2026-09`, `day:2026-09-14`, `week`), so a range the training log
   * doesn't hold still shows offline once it has been fetched. Cleared on
   * sign-out with the training log.
   */
  getCachedYouRemote(
    userId: string,
    key: string,
  ): { payload: unknown; syncedAt: string } | null;
  cacheYouRemote(userId: string, key: string, payload: unknown): void;

  /**
   * PER-126 (APP-A3): the athlete's coaches (`GET /users/me/coaching`) in
   * `cached_my_coaches`, so the Coach tab and You → Coaching work offline.
   * Null until the first successful read.
   */
  getCachedMyCoaches(userId: string): MyCoaching | null;
  cacheMyCoaches(userId: string, value: MyCoaching): void;
  /** Drop one coach after leaving them, so their chip goes straight away. */
  removeCachedMyCoach(userId: string, relationshipId: string): void;

  /**
   * PER-130 (APP-C2): the athlete's due forms with their questions
   * (`GET /users/me/form-requests`) in `cached_form_requests`, so they can
   * be filled in offline. Null until the first successful read.
   */
  getCachedFormRequests(userId: string): AthleteFormRequests | null;
  cacheFormRequests(userId: string, value: AthleteFormRequests): void;
  /**
   * PER-130: each request's draft and send state on this phone
   * (`form_request_local`, one row per request).
   */
  getLocalFormStates(userId: string): LocalFormState[];
  saveLocalFormState(userId: string, state: LocalFormState): void;
  removeLocalFormState(userId: string, requestId: string): void;

  /**
   * PER-136 (APP-E1): coach-client messages. Threads (`cached_chat_threads`,
   * one row per channel), each thread's last 100 messages
   * (`cached_chat_messages`, one row per channel) and messages written on
   * this phone and not yet sent (`chat_outbox`, one row per message).
   */
  getCachedChatThreads(userId: string): ChatThread[];
  /** Replace every cached thread of the user. */
  cacheChatThreads(userId: string, threads: ChatThread[]): void;
  getCachedChatMessages(userId: string, channelId: string): ChatMessage[];
  cacheChatMessages(
    userId: string,
    channelId: string,
    messages: ChatMessage[],
  ): void;
  /** Forget a channel's thread, messages and outbox (access ended). */
  removeChatChannel(userId: string, channelId: string): void;
  getChatOutbox(userId: string): ChatOutboxItem[];
  saveChatOutboxItem(userId: string, item: ChatOutboxItem): void;
  removeChatOutboxItem(userId: string, id: string): void;

  /**
   * Write-through the entire session as a full upsert. Replaces the
   * three nested tables atomically per EXECUTION_PLAN § 3.4 — the
   * storage layer never sees partial sortOrder updates. Idempotent.
   */
  cacheActiveSession(userId: string, session: WorkoutSession): void;

  /**
   * Delete the user's session row regardless of status — used after
   * the Summary screen's Continue button to retire a flushed
   * `completed` / `cancelled` row. The pre-flush in-progress
   * surface only ever calls this implicitly via the worker's
   * post-success swap path.
   */
  clearActiveSession(userId: string): void;

  /**
   * Return `ExerciseSet` rows for `(sessionId, exerciseId)` scoped to
   * the user. Used by `SetLogger` quick-fill suggestions when the
   * personalRecords cache has nothing for the exercise (FRONTEND_BRIEF
   * § Group D).
   *
   * Empty array when the session is not the user's active session,
   * the exercise is absent, or no sets exist yet — never throws.
   */
  getSessionSets(
    userId: string,
    sessionId: string,
    exerciseId: string,
  ): ExerciseSet[];

  /**
   * Read the user's most recent set values keyed by (exerciseId,
   * setNumber) for the supplied exercises. Drives the legacy "Previous"
   * hint chip on each SetLogger row, mirroring legacy
   * `user_history.recent_sets`. Returns a nested map: outer key is
   * exerciseId, inner key is setNumber. Missing entries indicate the
   * user has never logged that exercise (or that set number) before.
   *
   * Out-of-band exerciseIds (not in the recent-sets cache) are simply
   * omitted from the result; callers treat absence as "no previous".
   */
  /** Owner-only bounded historical values for explicit Together PREV consent. */
  getPreviousForTogether?(
    userId: string,
    exerciseIds: readonly string[],
    before: string,
  ): RecentSetEntry[];

  getRecentSetsByExercise(
    userId: string,
    exerciseIds: readonly string[],
  ): Record<string, Record<number, { weightKg: number; reps: number }>>;

  /**
   * Upsert the just-completed session's logged sets into the recent-sets
   * cache. Last-write-wins per (userId, exerciseId, setNumber) — a new
   * session's set 1 replaces any prior recent-sets entry for that
   * setNumber. Sets with null weight or null reps are skipped (no
   * meaningful "previous" hint to surface). Called from
   * `completeSessionCommand` immediately after the active-session row
   * flips to `completed`, before the bulk-record flush — local cache is
   * the source of truth for next-session "previous" hints.
   */
  upsertRecentSets(userId: string, sets: readonly RecentSetEntry[]): void;

  /**
   * True when the user has ANY row in the recent-sets cache. Used by
   * `hydrateRecentSetsCommand` to decide whether to backfill from the server:
   * a fresh install (new phone / App Store install after TestFlight /
   * reinstall) starts empty, so the "Previous" hints are blank even though the
   * set history is on the server. Hydration runs ONLY when this is false, so it
   * never overwrites fresher offline-logged entries on a returning device.
   */
  hasAnyRecentSets(userId: string): boolean;

  /**
   * Persist the server's augmented `/sessions/record` response — the
   * PR-of-the-session list (with `previousValue` for the "before →
   * after" arrow) and `workoutsThisMonth` count — so the Summary
   * screen can swap its local prediction for server-truth once the
   * sync worker drains the queue. Single row per user (single-active-
   * session invariant); last-write-wins. Cleared by
   * `clearActiveSession` so a fresh session never reads stale data
   * from the previous one.
   *
   * Lifecycle (the "α cache-and-subscribe" design):
   *   1. completeSessionCommand → cacheActiveSession + enqueueMutation
   *      → router.replace("/(app)/session/summary")
   *   2. Summary screen mounts → reads getLatestSession + local
   *      `detectPersonalRecords` → renders local prediction
   *   3. useSyncWorker drains the queue → POST /sessions/record →
   *      parses response → cacheRecordResponse(userId, ...)
   *   4. Summary container's poll detects the new cache slot → re-
   *      renders with server data (real previousValue / total count)
   *   5. User taps Continue → clearActiveSession (also clears this
   *      cache) → modal stack collapses
   */
  cacheRecordResponse(userId: string, response: RecordResponseSummary): void;

  /**
   * Read the cached `/sessions/record` server response for this user.
   * Returns null until the sync worker drains the bulk-record POST
   * (or if the user is offline). The Summary screen polls this slot
   * on focus + an interval so the cards re-render in place when the
   * server response lands.
   */
  getRecordResponse(userId: string): RecordResponseSummary | null;

  /**
   * Drop the cached record-response. Called by `clearActiveSession`
   * implicitly so the two lifecycles stay aligned, and available as a
   * standalone for tests that want to assert the cache is empty after
   * a clear.
   */
  clearRecordResponse(userId: string): void;

  /**
   * Upsert PR rows by `(userId, exerciseId, recordType)`. Latest write
   * wins — server-canonical reconciliation overwrites the predictive
   * client write after the bulk-record flush returns.
   */
  cachePersonalRecords(userId: string, records: PersonalRecord[]): void;

  /**
   * Read the user's PR cache, optionally filtered by exerciseId. Feeds
   * the Summary screen's predictive PR detector + SetLogger quick-fill.
   */
  getPersonalRecords(userId: string, exerciseId?: string): PersonalRecord[];

  /**
   * Rewrite `local-…`-prefixed ids on the four M3 tables once the
   * bulk-record flush returns server-assigned ids. Called from the
   * sync worker's reply path. No-op when neither the session nor any
   * nested row matches `localId`.
   *
   * Spec: specs/milestones/M3-active-session/EXECUTION_PLAN.md § 4
   */
  swapLocalSessionId(localId: string, serverId: string): void;

  /**
   * Rewrite a custom exercise's optimistic `local-…` id to the server-
   * assigned id once its create POST flushes. Updates the cached row (both
   * the PK and the id embedded in its blob) and re-points any queued
   * exercise mutations still addressed to the local id (a follow-up
   * PATCH/DELETE enqueued after the create completed). No-op when the ids
   * match or nothing references `localId`.
   *
   * Without this, a synced custom exercise keeps its `local-…` id until the
   * next full refresh — so the next edit enqueues `PATCH /exercises/local-…`
   * which 404s on every retry (the edit is silently dropped), and the
   * refresh duplicates the row under its real id. Mirrors
   * `swapLocalSessionId`. Called from the sync worker's reply path.
   */
  swapLocalExerciseId(localId: string, serverId: string): void;

  /**
   * Rewrite a nutrition entry's optimistic `local-…` id to the server-assigned
   * id once its create POST flushes. Unlike a custom exercise, an entry's id
   * lives INSIDE the `cached_fuel_today` day-aggregate blob (there's no per-entry
   * table row), so this rewrites the id in every cached day whose entries
   * reference it, and re-points any queued entry mutations (a DELETE/PUT a fast
   * swipe-delete / edit enqueued while the create was still in flight) from
   * `/nutrition/entries/local-…` to the real id.
   *
   * Without this, deleting a just-logged entry mid-create enqueues
   * `DELETE /nutrition/entries/local-…` which 404-loops forever while the create
   * lands under a real id — orphaning the row the user meant to delete (it
   * reappears on the next refresh). Mirrors `swapLocalExerciseId`/
   * `swapLocalSessionId`. Called from the sync worker's reply path. No-op when
   * the ids match or nothing references `localId`.
   */
  swapLocalNutritionEntryId(localId: string, serverId: string): void;

  /**
   * Rewrite a workout's optimistic `local-…` id to the server-assigned id once
   * its `POST /workouts` create flushes. A workout is created offline-first with
   * a `local-…` id (`createWorkoutCommand`), so anything that captured that id
   * BEFORE the create synced still points at it: the cached workout detail/list
   * rows, any queued follow-up `/workouts/local-…` PATCH/DELETE, and — critically
   * — the `workout_id` of any `active_sessions` row plus the serialized
   * `workoutId` inside any queued `/sessions/record` payload (the record body is
   * frozen at enqueue time, so rewriting the session row alone does NOT reach an
   * already-queued POST).
   *
   * Without this there is no `swapLocalWorkout`-equivalent, so a session started
   * against a not-yet-synced workout keeps the `local-…` id forever; syncing it
   * hits `WHERE id = 'local-…'` on the uuid `workouts.id` column → permanent 500
   * retry loop, recoverable only by discarding the completed session. Mirrors
   * `swapLocalExerciseId`/`swapLocalNutritionEntryId`/`swapLocalSessionId`. Called
   * from the sync worker's reply path. No-op when the ids match or nothing
   * references `localId`.
   */
  swapLocalWorkoutId(localId: string, serverId: string): void;

  /**
   * Rewrite a recipe's optimistic `local-…` id to the server-assigned id once
   * its `POST /recipes` create flushes. A recipe is created offline-first with
   * a `local-…` id (`createRecipeCommand`); anything that froze that id before
   * the create synced still points at it — the cached recipe row and, critically,
   * the `recipeId` inside any queued `POST /nutrition/entries` payload (the log
   * body is frozen at enqueue time, so a user who creates a recipe and logs it
   * before the create round-trips enqueues an entry referencing the `local-…`
   * id). Without this swap that entry syncs against
   * `RecipeRepository.getById('local-…')` → 400 `recipe_not_found` →
   * `permanently_failed`, and the logged food silently vanishes. Mirrors
   * `swapLocalWorkoutId`'s payload-reference rewrite. Called from the sync
   * worker's reply path. No-op when the ids match or nothing references `localId`.
   */
  swapLocalRecipeId(localId: string, serverId: string): void;

  /** As `swapLocalRecipeId`, for a saved meal's `local-…` id and the `mealId`
   * reference inside queued `/nutrition/entries` payloads. */
  swapLocalMealId(localId: string, serverId: string): void;

  /**
   * Read the rest-timer state (started-at + total-seconds) for the
   * user's active session. Stored inline on `active_sessions` per
   * EXECUTION_PLAN § 3.1 — single-active-session invariant means a
   * separate timers table is overhead. Null when no active session
   * or when the timer is not running.
   */
  getRestTimerState(userId: string): RestTimerState | null;

  /**
   * Persist rest-timer start. Drift-tolerant: the hook reconciles
   * `wall-clock - startedAt` on resume so the timer survives
   * backgrounding without a wakeup tick.
   */
  setRestTimerState(userId: string, state: RestTimerState): void;

  /**
   * Clear the rest-timer state (Skip / Dismiss / Done). No-op when
   * no active session.
   */
  clearRestTimerState(userId: string): void;

  // -- Nutrition / Fuel cache (M9 — 13-nutrition-tracking) --
  /**
   * Read the cached `GET /nutrition/today` aggregate for `(userId, date)`, or
   * null when never cached. The Fuel screen's offline-first read source; after
   * an optimistic write the hook recomputes the aggregate client-side and
   * writes it back via `cacheFuelToday` so the ring updates with no round-trip.
   *
   * Spec: specs/milestones/M9-nutrition/FRONTEND_BRIEF.md § SQLite cache
   */
  getCachedFuelToday(userId: string, date: string): FuelToday | null;
  /** Age of the cached day aggregate as an ISO timestamp, or null. */
  getFuelTodayAge(userId: string, date: string): string | null;
  /** Write-through the day aggregate for `(userId, date)`; stamps synced_at. */
  cacheFuelToday(userId: string, date: string, payload: FuelToday): void;

  /**
   * Resolve a cached food by barcode for the OFFLINE scan fallback, or null on
   * a miss (the sheet then renders "not in cache — connect to fetch").
   */
  getCachedFoodByBarcode(barcode: string): Food | null;
  /** Read a cached food by id, or null. */
  getCachedFoodById(id: string): Food | null;
  /** Upsert a batch of foods into the offline cache (by id; barcode indexed). */
  cacheFoods(foods: Food[]): void;

  /** Read the cached daily target for a user, or null when none. */
  getCachedNutritionTarget(userId: string): NutritionTarget | null;
  /** Age of the cached target as an ISO timestamp, or null. */
  getNutritionTargetAge(userId: string): string | null;
  /** Write-through the daily target (single row per user). */
  cacheNutritionTarget(userId: string, target: NutritionTarget): void;

  /**
   * Read the cached Mealprint food preferences for a user, or null when the
   * device has never fetched them (spec-26 AC 1.3).
   *
   * ⚠ `null` is NOT the same as "no preferences set" — the endpoint is 404-free
   * and answers the defaults with `isDefault: true`, so an absent CACHE means
   * only "unknown on this device". The Fuel entry card reads this synchronously
   * with no network (launch fan-out — see `useMealprintPreferences`), so it must
   * treat null as unknown and let the flow it opens do the fetching.
   */
  getCachedMealprintPreferences(userId: string): MealprintPreferences | null;
  /** Age of the cached preferences as an ISO timestamp, or null. */
  getMealprintPreferencesAge(userId: string): string | null;
  /**
   * Write-through the preferences (single row per user).
   *
   * ⚠ Cache the SERVER's response, not the submitted body — the handler
   * normalises the free-text lists on write (accents stripped, lowercased,
   * whitespace collapsed), so caching the input leaves the device disagreeing
   * with the server about what the user's dislikes actually are.
   */
  cacheMealprintPreferences(
    userId: string,
    preferences: MealprintPreferences,
  ): void;

  /**
   * Read the cached ACTIVE plan for `(userId, planDate)`, or `null` when
   * unknown on this device (spec-26 Phase 2, AC 5.1/5.3). Same "null means
   * unknown, not absent" caveat as the preferences cache does NOT apply here —
   * the active-plan READ endpoint is itself 200-with-`null` for "no plan
   * today", and a `refresh()` writes that `null` through
   * {@link removeCachedMealPlan} rather than caching a null payload, so a
   * cache miss here really does mean "hasn't been read yet on this device".
   */
  getCachedActiveMealPlan(userId: string, planDate: string): MealPlan | null;
  /** Age of the cached plan as an ISO timestamp, or null. */
  getMealPlanAge(userId: string, planDate: string): string | null;
  /**
   * Write-through the ACTIVE plan for its `planDate` (one row per
   * `(userId, planDate)` — mirrors `cacheFuelToday`). Accept, log, replace and
   * re-date all funnel through this so the Fuel card / ghost rows / Today view
   * read the same row.
   */
  cacheMealPlan(userId: string, plan: MealPlan): void;
  /**
   * Drop the cached row for a date — a plan archived, re-dated away, or
   * deleted is no longer "the active plan for that day", and leaving the old
   * payload in place would keep showing ghost rows for meals nobody can log
   * into any more.
   */
  removeCachedMealPlan(userId: string, planDate: string): void;

  /** Cached recipe list for a user (cards show name + totals). */
  getCachedRecipes(userId: string): Recipe[];
  /** Cached single recipe (may carry ingredients if its detail was fetched). */
  getCachedRecipe(userId: string, id: string): Recipe | null;
  /** Replace the cached recipe list for a user (server refresh — server wins). */
  cacheRecipes(userId: string, recipes: Recipe[]): void;
  /** Upsert one recipe (detail fetch / optimistic create). */
  cacheRecipe(userId: string, recipe: Recipe): void;
  /** Remove a cached recipe after a delete. No-op when absent. */
  removeCachedRecipe(userId: string, id: string): void;

  /** Cached meal presets for a user. */
  getCachedMeals(userId: string): Meal[];
  /** Replace the cached meal list for a user (server refresh — server wins). */
  cacheMeals(userId: string, meals: Meal[]): void;
  /** Upsert one meal (optimistic create / detail). */
  cacheMeal(userId: string, meal: Meal): void;
  /** Remove a cached meal after a delete. No-op when absent. */
  removeCachedMeal(userId: string, id: string): void;

  // PER-132 Your meals (Design D N1b).
  /**
   * The cached Your meals list (archived ones included, as the server sent
   * them), or null when it has never been fetched on this device.
   */
  getCachedUserMeals(userId: string): UserMeal[] | null;
  /** Write-through the Your meals list (single row per user). */
  cacheUserMeals(userId: string, meals: UserMeal[]): void;
  /**
   * Once the user-meals PUT syncs, rewrite a meal added offline from its
   * `local-…` id to the server id: in the cached list, in the `userMealId` of
   * cached day entries, and in queued `/nutrition/entries` payloads (so
   * entries logged into the new meal offline sync against the real id).
   * No-op when the ids match.
   */
  swapLocalUserMealId(localId: string, serverId: string): void;

  // -- PER-133 list meal plans (Design D) --
  /** The person's plans (mine + from coaches), or null before the first read. */
  getCachedNutritionPlans(userId: string): NutritionPlansCache | null;
  /** Write-through the plans cache (single row per user). */
  cacheNutritionPlans(userId: string, cache: NutritionPlansCache): void;
  /**
   * Once a plan created offline syncs, rewrite its `local-…` id to the
   * server id: in every cached plans and shopping-list row and in queued
   * meal-plan, shopping list and food-log rows (endpoint, payload, entity
   * id). No-op when equal.
   */
  swapLocalNutritionPlanId(localId: string, serverId: string): void;
  /** The shopping list across plans and this phone's ticks. */
  getCachedPlansShopping(userId: string): PlansShoppingCache | null;
  cachePlansShopping(userId: string, value: PlansShoppingCache): void;

  // -- PER-129 (APP-C1): coach forms, send rules and Check-ins --
  /**
   * The coach's form library (`GET /trainers/me/forms`, each form with its
   * current version) in `cached_coach_forms`, one payload per coach. Null
   * until the first read. Forms created offline sit here under `local-…` ids.
   */
  getCachedCoachForms(userId: string): CoachFormsLibrary | null;
  cacheCoachForms(userId: string, value: CoachFormsLibrary): void;
  /** Send rules (`GET /trainers/me/form-schedules`), `cached_coach_form_schedules`. */
  getCachedCoachFormSchedules(userId: string): FormSchedule[] | null;
  cacheCoachFormSchedules(userId: string, value: FormSchedule[]): void;
  /** C10g counts (`GET /trainers/me/forms/stats`), `cached_coach_form_stats`. */
  getCachedCoachFormStats(userId: string): CoachFormStats | null;
  cacheCoachFormStats(userId: string, value: CoachFormStats): void;
  /** One client's "Sent to" list (`GET …/clients/:id/forms`). */
  getCachedCoachClientForms(
    userId: string,
    clientId: string,
  ): ClientForm[] | null;
  cacheCoachClientForms(
    userId: string,
    clientId: string,
    value: ClientForm[],
  ): void;
  /** One client's responses, newest first (`GET …/clients/:id/form-responses`). */
  getCachedCoachFormResponses(
    userId: string,
    clientId: string,
  ): FormResponse[] | null;
  cacheCoachFormResponses(
    userId: string,
    clientId: string,
    value: FormResponse[],
  ): void;
  /**
   * 409 `revision_conflict`s the queue resolved by taking the server copy
   * (`coach_form_conflicts`), so the screens can say "Edited on another
   * device" until the coach has seen it.
   */
  getCoachFormConflicts(userId: string): CoachFormConflict[];
  recordCoachFormConflict(userId: string, key: string): void;
  clearCoachFormConflict(userId: string, key: string): void;
  /**
   * A form created offline got its server id: rewrite it in the cached
   * library, in cached send rules' `formId`, and in queued coach-form and
   * send-rule rows (entity id, endpoint, payload `formId`).
   */
  swapLocalCoachFormId(userId: string, localId: string, serverId: string): void;
  /** Same for a send rule created offline (cache, queued rows, `scheduleId`). */
  swapLocalCoachFormScheduleId(
    userId: string,
    localId: string,
    serverId: string,
  ): void;

  // -- Lifecycle --
  /** Clear all user data (sync queue, cached entities, metadata). Called on sign-out. */
  clearAll(): void;

  // -- PER-137 (APP-F1): progress photos --
  /** The gallery (`cached_progress_photos`), or null before the first read. */
  getCachedProgressPhotos(userId: string): ProgressPhotosCache | null;
  cacheProgressPhotos(userId: string, value: ProgressPhotosCache): void;
  /**
   * Sets saved on this phone and not uploaded yet
   * (`pending_progress_photos`), oldest first.
   */
  getPendingProgressPhotoSets(userId: string): PendingProgressPhotoSet[];
  getPendingProgressPhotoSet(id: string): PendingProgressPhotoSet | null;
  /** Insert or replace by `id`. */
  savePendingProgressPhotoSet(value: PendingProgressPhotoSet): void;
  deletePendingProgressPhotoSet(id: string): void;

  // -- PER-139 (APP-G1): last time's weights in the set editor --
  /**
   * The `recent_sets` rows for these exercises, with `recordedAt`. Rows are
   * upserted per set number and never deleted, so one exercise's rows can
   * come from different sessions; callers that need one session keep only
   * the newest `recordedAt` (see `latestSessionSets`).
   */
  getRecentSetRows(
    userId: string,
    exerciseIds: readonly string[],
  ): RecentSetEntry[];

  // -- PER-143 (APP-I1): coach resources --
  /** The coach's library (`cached_coach_resources`), or null before a read. */
  getCachedCoachResources(userId: string): CoachResource[] | null;
  cacheCoachResources(userId: string, value: CoachResource[]): void;
  /** One client's Resources tab (`cached_coach_client_resources`). */
  getCachedCoachClientResources(
    userId: string,
    clientId: string,
  ): ClientResource[] | null;
  cacheCoachClientResources(
    userId: string,
    clientId: string,
    value: ClientResource[],
  ): void;
  /** Every client's cached tab, for swapping an offline link's id. */
  getAllCachedCoachClientResources(
    userId: string,
  ): { clientId: string; value: ClientResource[] }[];
  /** The athlete's resources (`cached_my_resources`). */
  getCachedMyResources(userId: string): AthleteResource[] | null;
  cacheMyResources(userId: string, value: AthleteResource[]): void;

  // -- PER-125 (APP-A2): invited clients and C3.9 settings --
  /**
   * The coach's invited client profiles, each with its set-up and code, in
   * `cached_coach_client_profiles` (one row per profile). Profiles made
   * offline sit here under `local-…` ids.
   */
  getCachedCoachClientProfiles(userId: string): CachedClientProfile[];
  getCachedCoachClientProfile(
    userId: string,
    profileId: string,
  ): CachedClientProfile | null;
  cacheCoachClientProfile(userId: string, profile: CachedClientProfile): void;
  removeCachedCoachClientProfile(userId: string, profileId: string): void;
  /** One client's C3.9 settings (`cached_coach_client_settings`). */
  getCachedCoachClientSettings(
    userId: string,
    clientId: string,
  ): CachedClientSettings | null;
  cacheCoachClientSettings(
    userId: string,
    clientId: string,
    value: CachedClientSettings,
  ): void;
  /**
   * A profile made offline got its server id: rewrite it in the cache and in
   * queued profile, set-up and settings rows (entity id, endpoint, payload).
   */
  swapLocalCoachClientProfileId(
    userId: string,
    localId: string,
    serverId: string,
  ): void;
  /**
   * A form, send rule or plan made offline got its server id: rewrite it in
   * cached set-up items and queued set-up rows (`items[].refId`). Called by
   * `swapLocalCoachFormId`, `swapLocalCoachFormScheduleId` and
   * `swapLocalNutritionPlanId`.
   */
  remapCoachClientSetupRefs(localId: string, serverId: string): void;

  // -- PER-138 (APP-F2): a client's progress photos, coach side --
  /**
   * The coach's last read of a client's photos
   * (`cached_coach_client_photos`), or null. Its view links expire after 5
   * minutes; offline, only images already cached by photo id show.
   */
  getCachedCoachClientPhotos(
    userId: string,
    clientId: string,
  ): CoachClientPhotosCache | null;
  cacheCoachClientPhotos(
    userId: string,
    clientId: string,
    value: CoachClientPhotosCache,
  ): void;
  /** Drop it when the server refuses access (switch off, coaching ended). */
  clearCachedCoachClientPhotos(userId: string, clientId: string): void;

  // -- PER-131 (APP-C3 part 2): coach Notifications, Today and settings --
  /** The latest 200 coach events (`cached_coach_notifications`), or null. */
  getCachedCoachNotifications(userId: string): CoachFeedPage | null;
  cacheCoachNotifications(userId: string, value: CoachFeedPage): void;
  /** The coach's Today (`cached_coach_today`), or null. */
  getCachedCoachToday(userId: string): CoachTodayPayload | null;
  cacheCoachToday(userId: string, value: CoachTodayPayload): void;
  /** C6 settings (`cached_coach_notification_settings`), or null. */
  getCachedCoachNotificationSettings(
    userId: string,
  ): CoachNotificationSettings | null;
  cacheCoachNotificationSettings(
    userId: string,
    value: CoachNotificationSettings,
  ): void;
  /**
   * PER-142 (APP-H2): a client's training review for their coach (C3, C3.1,
   * C8) in `cached_coach_client_training`, so the muscle map shows offline
   * with its "as of" time. Null until the first successful read.
   */
  getCachedCoachClientTraining(
    userId: string,
    clientId: string,
  ): CoachTrainingReview | null;
  cacheCoachClientTraining(
    userId: string,
    clientId: string,
    value: CoachTrainingReview,
  ): void;
  /** Drop it when the server refuses access (coaching ended). */
  clearCachedCoachClientTraining(userId: string, clientId: string): void;

  // -- PER-144 part 2 (APP-I2 on iPhone): calendar and bookings --
  /** The coach's calendar range (`cached_coach_calendar`), or null. */
  getCachedCoachCalendar(userId: string): CoachCalendarCache | null;
  cacheCoachCalendar(userId: string, value: CoachCalendarCache): void;
  /** The athlete's upcoming sessions (`cached_my_coach_sessions`), or null. */
  getCachedMyCoachSessions(userId: string): MyCoachSessions | null;
  cacheMyCoachSessions(userId: string, value: MyCoachSessions): void;

  // -- PER-155: Library → Resources "Shared with" --
  /** The coach's last read of who has each resource, or null. */
  getCachedCoachResourceShares(userId: string): ResourceShares[] | null;
  cacheCoachResourceShares(userId: string, value: ResourceShares[]): void;

  // -- PER-154: the athlete's past forms --
  /**
   * The last read of `GET /users/me/form-history` (`cached_form_history`),
   * so "Done and missed" and a past response open offline. Null until read.
   */
  getCachedFormHistory(userId: string): AthleteFormHistory | null;
  cacheFormHistory(userId: string, value: AthleteFormHistory): void;

  // -- PER-159: coach client Overview / Training sections --
  /** The last read of a client's 7 days (`cached_coach_client_training_week`). */
  getCachedCoachClientTrainingWeek(
    userId: string,
    clientId: string,
  ): CoachClientTrainingWeek | null;
  cacheCoachClientTrainingWeek(
    userId: string,
    clientId: string,
    value: CoachClientTrainingWeek,
  ): void;
  /** The last read of this coach's changes (`cached_coach_client_changes`). */
  getCachedCoachClientChanges(
    userId: string,
    clientId: string,
  ): CoachClientChanges | null;
  cacheCoachClientChanges(
    userId: string,
    clientId: string,
    value: CoachClientChanges,
  ): void;
  /** Drop both when the server refuses (coaching ended, not your client). */
  clearCachedCoachClientTrainingWeek(userId: string, clientId: string): void;
  clearCachedCoachClientChanges(userId: string, clientId: string): void;

  // -- PER-128: the coach's AI weekly summary --
  /** The last read (`cached_coach_client_weekly_summary`), for offline. */
  getCachedCoachClientWeeklySummary(
    userId: string,
    clientId: string,
  ): CoachWeeklySummary | null;
  cacheCoachClientWeeklySummary(
    userId: string,
    clientId: string,
    value: CoachWeeklySummary,
  ): void;
  /** Dropped when the server refuses (coaching ended, not your client). */
  clearCachedCoachClientWeeklySummary(userId: string, clientId: string): void;

  // -- PER-216: coach iPhone You --
  /** The last practice read (`cached_coach_practice`), for offline. */
  getCachedCoachPractice(userId: string): CoachPractice | null;
  cacheCoachPractice(userId: string, value: CoachPractice): void;

  // -- PER-246: agreeing to translation --
  /**
   * Where translation stands with each coach or client
   * (`cached_translation_consents`), for offline. Null: never read.
   */
  getCachedTranslationConsents(userId: string): TranslationConsent[] | null;
  cacheTranslationConsents(userId: string, value: TranslationConsent[]): void;
}

/**
 * Persisted rest-timer state. Lives on the `active_sessions` row
 * (rest_timer_started_at + rest_timer_total_seconds columns).
 */
export type RestTimerState = {
  /** ISO timestamp the timer started. */
  startedAt: string;
  totalSeconds: number;
};

export type EnqueueMutationInput = {
  entityType: string;
  entityId?: string;
  operation: SyncOperation;
  payload: unknown;
  endpoint: string;
  method: string;
  /**
   * PER-143: the key an online attempt already sent, so a write that may have
   * reached the server (a timeout) replays under the same key instead of
   * creating a second row. Omitted → the queue stamps a fresh key.
   */
  idempotencyKey?: string;
};

export type SyncQueueEntry = {
  id: number;
  entityType: string;
  entityId: string | null;
  operation: SyncOperation;
  payload: string;
  endpoint: string;
  method: string;
  status: SyncStatus;
  retryCount: number;
  maxRetries: number;
  errorMessage: string | null;
  createdAt: string;
  /**
   * M10.6: present iff `status === "blocked_entitlement"`. Captures the
   * server-side verdict (feature + currentTier + upgradeTo +
   * upgradePriceMonthly + blockedAt) at the moment the 402 landed.
   * Persisted as a JSON blob in the SQLite `entitlement_verdict`
   * column; the storage layer parses on read so callers always see
   * the camelCase object.
   */
  entitlementVerdict: EntitlementVerdict | null;
  /**
   * Client-generated key identifying this logical mutation, stamped once at
   * enqueue and never rewritten. Sent as the `Idempotency-Key` header so a
   * retry after an AMBIGUOUS failure (a timeout or connection reset that
   * happened after the server committed) is recognised as the same request
   * rather than creating a second row.
   *
   * `null` only for rows enqueued before the column existed; the drain omits
   * the header in that case, preserving exactly the old behaviour.
   */
  idempotencyKey: string | null;
  /**
   * Earliest time this entry may be attempted again (SQLite `datetime` string),
   * or `null` for "now". Set by `markMutationFailed` to implement backoff.
   * Cleared by `resetFailedEntries` so an explicit user Retry is immediate.
   *
   * ⚠ Deliberately NOT filtered out by `getPendingMutations`. That method answers
   * "which entries are still RETRYABLE" — which is what the sync-status UI and
   * the coalescing paths need — whereas backoff is about "not YET". Conflating
   * the two would make a just-failed entry look like it had left the queue.
   * The drain applies dueness itself (see `isMutationDue` in sync.command).
   */
  nextAttemptAt: string | null;
  /**
   * How many times this entry has been POSTPONED without an attempt being charged
   * — see `markMutationDeferred`. Distinct from `retryCount`, which counts
   * attempts the server actually answered.
   *
   * The drain reads it to enforce a CEILING on budget-free postponement
   * (`MAX_TRANSPORT_DEFERRALS`). Without one, an entry addressing a permanently
   * unreachable endpoint retried forever while being invisible to every sync
   * surface: `getFailedExhaustedEntries` — the sole source for both the
   * sync-failed banner and the review screen — gates on
   * `retryCount >= maxRetries`, which deferral never advances. Past the ceiling
   * the drain charges the budget again so the entry exhausts, surfaces, and
   * becomes user-retryable. Reset to 0 by `resetFailedEntries`.
   *
   * `0` for rows enqueued before the column existed.
   */
  deferCount: number;
  /**
   * How many times a request for this entry has actually been DISPATCHED
   * (incremented immediately before `fetch`). Never reset by any path — which is
   * exactly what distinguishes it from `retryCount` and `deferCount`, both of
   * which `resetFailedEntries` deliberately zeroes.
   *
   * It answers one question: could the server already have seen this mutation?
   * `> 0` means yes-or-unknown; `0` means it has provably never left the device.
   * That fact must survive a user Retry, because a Retry does not un-send what
   * was already sent.
   *
   * The coalescing paths depend on it. Folding an edit into a queued create
   * REUSES the create's `idempotencyKey` with a different body, so if the first
   * POST committed and only its response was lost, the replay hits
   * `ON CONFLICT DO NOTHING`, the server returns the ORIGINAL row, and the user's
   * edit is discarded with no error anywhere.
   *
   * `0` for rows enqueued before the column existed. That is the permissive
   * value, but those rows predate the idempotency key too (`idempotencyKey` is
   * null), so no key can be replayed for them and the hazard doesn't apply.
   */
  dispatchCount: number;
  /**
   * WHY the last deferral happened, or `null` if this entry has never been
   * deferred. See `DeferKind` — only `"transport"` deferrals are informed by
   * regaining connectivity, which is what the reconnect self-heal keys off.
   */
  deferKind: DeferKind | null;
};

/**
 * Why a queue entry was postponed without charging its retry budget.
 *
 * - `"transport"` — no answer was received (offline, a dropped connection). A
 *   reconnect IS new information about this, so the reconnect self-heal re-arms the
 *   entry's budget-free run.
 * - `"resolution"` — we declined to send because a value in the payload has no
 *   catalogue entry AT ALL (`unresolvable`). Note a MISSING catalogue
 *   (`catalogue_unavailable`) is filed as `"transport"` instead: that list arrives
 *   over the network, so connectivity does change its verdict. Only a member absent
 *   from a catalogue we already hold belongs here.
 *
 *   Connectivity has no bearing on it, so a reconnect must NOT re-arm it:
 *   doing so pinned `deferCount` at zero on every reconnect, so an exercise naming a
 *   catalogue entry that does not yet exist could never reach
 *   `MAX_TRANSPORT_DEFERRALS`, never surfaced in /sync-failed, was never sent, and
 *   was lost on reinstall. There is a real population for that: the `machine` →
 *   "Machine" mapping depends on a migration applied by hand to production.
 */
export type DeferKind = "transport" | "resolution";

export type SyncStats = {
  pending: number;
  failed: number;
  inFlight: number;
  /**
   * M10.6: count of entries currently in `blocked_entitlement`.
   * Distinct from `failed` because the entry has a definitive verdict
   * from the server — retrying without a tier change won't help.
   */
  blocked: number;
};

/**
 * Per-PR entry inside the cached `/sessions/record` response. Mirrors
 * the backend's `DetectedPersonalRecord` shape 1:1 (every field that
 * lands on the wire). `previousValue` is always non-null for surfaced
 * PRs — first-occurrence records are filtered server-side per Brad's
 * "no PRs on the first workout" rule, so the client never has to
 * branch on the absence.
 *
 * Spec: microservices/core/src/application/repositories/personalRecordsRepository.ts
 *       (DetectedPersonalRecord). Numbers arrive 2dp-rounded — the
 *       server does the toFixed(2) → parseFloat round-trip so the
 *       client renders the same value the DB persisted.
 */
export type RecordResponseSummaryPR = {
  exerciseId: string;
  exerciseName: string;
  recordType: RecordType;
  newValue: number;
  previousValue: number;
  setId: string;
};

export type RecordResponseSummary = {
  /**
   * The local-prefixed session id whose POST produced this cache
   * entry. Single-active-session invariant means this is always the
   * user's current session at write time. Used by the
   * `SessionSummaryContainer` poll to reject stale cache slots from
   * a prior session that haven't been cleared yet (Inspector Brad
   * PR #62 regression).
   */
  localSessionId: string;
  personalRecords: readonly RecordResponseSummaryPR[];
  /**
   * The user's completed-workout count for the current calendar month
   * (including the just-recorded session when its status is
   * `completed`), sourced from the server response. `null` when the
   * server response either didn't carry the field or carried it as
   * null — the Summary screen then falls back to its em-dash +
   * dropped-count subtitle, exactly as it does pre-server.
   * Distinguished from a literal `0` so a deploy skew or partial
   * backend rollback can't cause the presenter to render "You've
   * completed 0 workouts this month" immediately after the user has
   * finished a workout (Inspector Brad PR #62 medium-severity).
   *
   * Renamed from `totalWorkoutsCompleted` in PR #62's follow-up —
   * Brad's call after the Phase 3b device review was that an all-time
   * count drifts upward forever and stops being meaningful; the tile
   * now resets at every calendar-month boundary so established users
   * get a number that actually moves session-to-session.
   */
  workoutsThisMonth: number | null;
  /** ISO timestamp the response was cached at. */
  cachedAt: string;
};
