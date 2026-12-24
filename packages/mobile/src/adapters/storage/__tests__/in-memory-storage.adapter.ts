import type {
  CachedDashboard,
  DashboardPayload,
} from "@/domain/models/dashboard";
import {
  deriveExerciseOwnership,
  type Exercise,
  type ExerciseFilters,
} from "@/domain/models/exercise";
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
import type { CoachOverview } from "@/domain/models/coachOverview";
import type { ClientDetail } from "@/domain/models/clientDetail";
import type { TrainerClient } from "@/domain/models/trainerClient";
import type { ProgramSummary } from "@/domain/models/program";
import type { PersonalRecord } from "@/domain/models/record";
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
import { filterExercises } from "@/domain/services/exercise.service";
import { keepCachedMealItems } from "@/domain/services/mealIngredients";
import type {
  StoragePort,
  SyncQueueEntry,
  DeferKind,
  SyncStats,
  EnqueueMutationInput,
  RecentSetEntry,
  RecordResponseSummary,
  RecordResponseSummaryPR,
  RestTimerState,
} from "@/domain/ports/storage.port";
import type {
  HomePayload,
  BodyTrendPoint,
  VolumeStats,
} from "@/domain/models/progress";
import type { Streak } from "@/domain/models/streak";
import type { Achievement } from "@/domain/models/achievement";
import type { Goal } from "@/domain/models/goal";
import type { HabitCompletion } from "@/domain/models/habit-completion";
import type { HabitConfig } from "@/domain/models/habit-config";
import type { EntitlementVerdict, SyncStatus } from "@/domain/ports/sync.types";
import type { MealPlan, MealprintPreferences } from "@/domain/models/mealprint";
import type {
  Food,
  FuelToday,
  Meal,
  NutritionTarget,
  Recipe,
} from "@/domain/models/nutrition";
import type { MyCoaching } from "@/domain/models/myCoaching";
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
import type { UserMeal } from "@/domain/models/userMeals";
import type {
  NutritionPlansCache,
  PlansShoppingCache,
} from "@/domain/models/nutritionPlans";
import type {
  ClientForm,
  CoachFormConflict,
  CoachFormStats,
  CoachFormsLibrary,
  FormResponse,
  FormSchedule,
} from "@/domain/models/coachForms";
import {
  COACH_FORMS_QUEUE_ENTITIES,
  swapIdInClientForms,
  swapIdInQueueRow,
} from "../coachFormsQueueSwap";
import {
  COACH_CLIENT_QUEUE_ENTITIES,
  COACH_CLIENT_SETUP_QUEUE_ENTITY,
  swapIdInRow,
  swapText,
} from "../coachClientProfilesSwap";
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
 * In-memory storage adapter for testing.
 * No SQLite dependency — stores everything in arrays/maps.
 */
/**
 * Rewrite `localId` → `serverId` in a cached workout list, folding onto any row that
 * already carries the server id. Mirrors `foldWorkoutIdInList` in the SQLite adapter —
 * see its docstring for why the fold matters.
 */
function foldWorkoutIdInList(
  workouts: Workout[],
  localId: string,
  serverId: string,
): Workout[] {
  // The server row WINS, and keeps its position. If the slice already carries
  // `serverId`, that row came from the server's own list — truth — while the local
  // row is an optimistic snapshot that may predate an edit the server already has.
  // So drop the local row rather than renaming it over the top.
  const alreadyHasServerRow = workouts.some(
    (w) => w.id === serverId && w.id !== localId,
  );
  const out: Workout[] = [];
  for (const w of workouts) {
    if (w.id !== localId) {
      out.push(w);
      continue;
    }
    if (alreadyHasServerRow) continue;
    out.push({ ...w, id: serverId });
  }
  return out;
}

export class InMemoryStorageAdapter implements StoragePort {
  private queue: SyncQueueEntry[] = [];
  private metadata: Map<string, string> = new Map();
  private exerciseCache: Map<string, { exercise: Exercise; syncedAt: string }> =
    new Map();
  private referenceLists: Map<ReferenceListKind, ReferenceList> = new Map();
  private dashboardCache: Map<string, CachedDashboard> = new Map();
  private coachOverviewCache: Map<
    string,
    { payload: CoachOverview; syncedAt: string }
  > = new Map();
  private clientDetailCache: Map<
    string,
    { payload: ClientDetail; syncedAt: string }
  > = new Map();
  private trainerClientsCache: Map<
    string,
    { payload: TrainerClient[]; syncedAt: string }
  > = new Map();
  private programsCache: Map<
    string,
    { payload: ProgramSummary[]; syncedAt: string }
  > = new Map();
  private profilePageCache: Map<string, CachedProfilePage> = new Map();
  private onboardingCache: Map<string, OnboardingState> = new Map();
  private workoutsListCache: Map<string, CachedWorkoutsList> = new Map();
  private workoutDetailCache: Map<string, CachedWorkoutDetail> = new Map();
  private workoutHistoryCache: Map<string, CachedWorkoutHistory> = new Map();
  private activeSessions: Map<string, WorkoutSession> = new Map();
  private recordResponses: Map<string, RecordResponseSummary> = new Map();
  private personalRecords: Map<string, PersonalRecord[]> = new Map();
  private recentSets: Map<string, RecentSetEntry[]> = new Map();
  private restTimers: Map<string, RestTimerState> = new Map();
  private notificationsCache: Map<string, Notification> = new Map();
  private removedNotifications: Map<string, string> = new Map();
  private notificationsClearedUpTo: string | null = null;
  private notificationPreferencesCache: NotificationPreferences | null = null;
  private nextId = 1;
  private storedBackendFingerprint: string | null = null;
  private _backendChanged = false;

  private workoutsListKey(userId: string, type: WorkoutListType): string {
    return `${userId}::${type}`;
  }

  private workoutDetailKey(userId: string, workoutId: string): string {
    return `${userId}::${workoutId}`;
  }

  async initialize(backendFingerprint?: string): Promise<void> {
    // Mirrors the SQLite adapter's fingerprint semantics (storage.port.ts):
    // no fingerprint arg → skip the check entirely (backendChanged stays
    // false). Provided + absent-or-differs → wipe + flag + stamp. Provided
    // + equals → no wipe.
    this._backendChanged = false;
    if (backendFingerprint) {
      if (
        this.storedBackendFingerprint === null ||
        this.storedBackendFingerprint !== backendFingerprint
      ) {
        this.clearAll();
        this._backendChanged = true;
        this.storedBackendFingerprint = backendFingerprint;
      }
    }
  }

  backendChanged(): boolean {
    return this._backendChanged;
  }

  /**
   * Change-bus double. The real adapter observes SQLite's update hook; this one
   * cannot, so tests drive delivery explicitly via `emitChange`. Honours the
   * port's subscribe/unsubscribe contract and its table filter so a test can
   * prove a subscriber is (or is not) woken by a given table.
   *
   * Delivery here is SYNCHRONOUS, unlike production's debounced async flush —
   * a test asserting "the list re-read after the write" should not need timers.
   * Tests that care about coalescing target the SQLite adapter directly.
   */
  private changeSubscribers = new Set<{
    tables: ReadonlySet<string>;
    onChange: (changed: ReadonlySet<string>) => void;
  }>();

  subscribe(
    tables: readonly string[],
    onChange: (changed: ReadonlySet<string>) => void,
  ): () => void {
    if (tables.length === 0) return () => {};
    const sub = { tables: new Set(tables), onChange };
    this.changeSubscribers.add(sub);
    return () => {
      this.changeSubscribers.delete(sub);
    };
  }

  /**
   * Test-only: how many live subscriptions exist. Asserting on this is the only
   * way to prove the unsubscribe path actually runs — checking that a
   * post-unmount `emitChange` "doesn't update the component" passes whether or
   * not cleanup happened, because React discards the update either way.
   */
  changeSubscriberCount(): number {
    return this.changeSubscribers.size;
  }

  /**
   * Test-only: overwrite fields on a stored queue row.
   *
   * Needed because the reads are snapshots (see `getPendingMutations`), so a test
   * can no longer set up state by mutating a returned entry — which is the point:
   * that only ever worked here and never in production. Use this to construct a
   * state the port has no method for, e.g. a row enqueued before
   * `idempotency_key` existed.
   */
  patchQueueEntryForTest(id: number, patch: Partial<SyncQueueEntry>): void {
    const entry = this.queue.find((e) => e.id === id);
    if (entry) Object.assign(entry, patch);
  }

  /** Test-only: pretend these tables were written. */
  emitChange(...tables: string[]): void {
    const changed: ReadonlySet<string> = new Set(tables);
    for (const sub of [...this.changeSubscribers]) {
      if (!this.changeSubscribers.has(sub)) continue;
      if (![...changed].some((t) => sub.tables.has(t))) continue;
      sub.onChange(changed);
    }
  }

  enqueueMutation(entry: EnqueueMutationInput): void {
    this.queue.push({
      id: this.nextId++,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      operation: entry.operation,
      payload: JSON.stringify(entry.payload),
      endpoint: entry.endpoint,
      method: entry.method,
      status: "pending",
      retryCount: 0,
      maxRetries: 3,
      errorMessage: null,
      createdAt: new Date().toISOString(),
      entitlementVerdict: null,
      // Mirrors the SQLite adapter: stamped once at enqueue, never rewritten.
      idempotencyKey:
        entry.idempotencyKey ??
        `${entry.entityId ?? `${entry.entityType}:${entry.operation}`}-${this.nextId}`,
      nextAttemptAt: null,
      deferCount: 0,
      dispatchCount: 0,
      deferKind: null,
    });
  }

  getPendingMutations(): SyncQueueEntry[] {
    // M10.6: parity with SQLite — `blocked_entitlement` is excluded.
    // Those entries only re-enter the pool via `unblockEntries` (tier
    // upgrade or explicit user retry) or get deleted via `discardEntries`.
    //
    // ⚠ Returns SNAPSHOTS, not live rows. The SQLite adapter maps each result row
    // into a fresh object, so the drain holds a value frozen at read time — and any
    // condition it evaluates AFTER a `markMutation*` call therefore sees the OLD
    // value in production. Returning live references here made that divergence
    // invisible: a test could pass while the production code read a different value
    // on the same line. It hid two real bugs on this branch (an exhaustion test that
    // was one attempt early, and a `status` read that could never match, silently
    // deleting a user's edit) and no test could fail on either. Copying makes the
    // double tell the truth.
    return this.queue
      .filter(
        (e) =>
          (e.status === "pending" || e.status === "failed") &&
          e.retryCount < e.maxRetries,
      )
      .map((e) => ({ ...e }));
  }

  getUncompletedMutations(): SyncQueueEntry[] {
    return this.queue
      .filter((e) => e.status !== "completed")
      .map((e) => ({ ...e }));
  }

  getMutationById(id: number): SyncQueueEntry | null {
    // A snapshot, matching `getPendingMutations` and the real adapter.
    const entry = this.queue.find((e) => e.id === id);
    return entry ? { ...entry } : null;
  }

  markMutationDispatched(id: number): void {
    // Parity with SQLite: monotonic, never reset. A double that left it at 0 would
    // make an already-sent create look coalescable and hide the key-replay bug.
    const entry = this.queue.find((e) => e.id === id);
    if (entry) entry.dispatchCount++;
  }

  markMutationInFlight(id: number): boolean {
    // Mirror the SQLite adapter's row-conditional claim: returns
    // `true` only when the entry was actually flipped from
    // pending/failed → in_flight. A second concurrent caller racing
    // for the same id gets `false` and skips. Inspector Brad PR #62
    // race fix; see storage.port.ts:50-67 for the full context.
    const entry = this.queue.find((e) => e.id === id);
    if (!entry) return false;
    if (entry.status !== "pending" && entry.status !== "failed") return false;
    entry.status = "in_flight";
    return true;
  }

  markMutationCompleted(id: number): void {
    this.updateStatus(id, "completed");
  }

  markMutationFailed(id: number, errorMessage: string): void {
    const entry = this.queue.find((e) => e.id === id);
    if (entry) {
      entry.status = "failed";
      entry.errorMessage = errorMessage;
      entry.retryCount++;
      // Backoff parity with SQLite (base * attempt^2, capped). Kept so a test
      // that drains twice in a row observes the same "not yet due" behaviour the
      // real adapter has — otherwise the double would silently make retries look
      // immediate.
      const seconds = Math.min(300, 5 * entry.retryCount * entry.retryCount);
      entry.nextAttemptAt = new Date(Date.now() + seconds * 1000).toISOString();
    }
  }

  markMutationDeferred(
    id: number,
    reason: string,
    kind: DeferKind,
    retryAfterSeconds = 5,
  ): void {
    // Parity with SQLite: postpone WITHOUT consuming the retry budget, but DO
    // advance `deferCount` — that counter is the ceiling the drain enforces, so a
    // double that left it at 0 would make an unreachable endpoint look infinitely
    // (and invisibly) retryable in tests while the real adapter escalated.
    const entry = this.queue.find((e) => e.id === id);
    if (entry) {
      entry.status = "failed";
      entry.errorMessage = reason;
      entry.deferCount++;
      entry.deferKind = kind;
      entry.nextAttemptAt = new Date(
        Date.now() + Math.max(1, Math.trunc(retryAfterSeconds)) * 1000,
      ).toISOString();
    }
  }

  markMutationPermanentlyFailed(id: number, errorMessage: string): void {
    // Parity with SQLite: terminal 4xx state, `retryCount` untouched.
    const entry = this.queue.find((e) => e.id === id);
    if (entry) {
      entry.status = "permanently_failed";
      entry.errorMessage = errorMessage;
    }
  }

  updateMutationPayload(id: number, payload: unknown): void {
    // Mirror the SQLite adapter: only `pending`/`failed` entries are
    // rewritable. An in-flight entry may already be mid-flush; a
    // completed/blocked one is done. No-op otherwise.
    const entry = this.queue.find((e) => e.id === id);
    if (!entry) return;
    if (entry.status !== "pending" && entry.status !== "failed") return;
    entry.payload = JSON.stringify(payload);
  }

  updateClaimedMutationPayload(id: number, payload: unknown): void {
    const entry = this.queue.find((e) => e.id === id);
    if (entry?.status === "in_flight") entry.payload = JSON.stringify(payload);
  }

  replaceInactiveMutationPayload(id: number, payload: unknown): void {
    const entry = this.queue.find((e) => e.id === id);
    if (!entry) return;
    if (entry.status === "in_flight" || entry.status === "completed") return;
    entry.payload = JSON.stringify(payload);
  }

  markMutationBlocked(id: number, verdict: EntitlementVerdict): void {
    // M10.6: parity with SQLite — flip to blocked_entitlement and
    // persist the verdict. `errorMessage` + `retryCount` untouched so
    // the unblock path returns the row to pending with its budget intact.
    const entry = this.queue.find((e) => e.id === id);
    if (!entry) return;
    entry.status = "blocked_entitlement";
    entry.entitlementVerdict = { ...verdict };
  }

  getBlockedEntries(): SyncQueueEntry[] {
    // FIFO order — the in-memory queue is already insertion-ordered
    // since we push to the end.
    return this.queue
      .filter((e) => e.status === "blocked_entitlement")
      .map((e) => ({
        ...e,
        entitlementVerdict: e.entitlementVerdict
          ? { ...e.entitlementVerdict }
          : null,
      }));
  }

  unblockEntries(ids: readonly number[]): void {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    for (const entry of this.queue) {
      if (!idSet.has(entry.id)) continue;
      if (entry.status !== "blocked_entitlement") continue;
      entry.status = "pending";
      entry.entitlementVerdict = null;
    }
  }

  discardEntries(ids: readonly number[]): void {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    this.queue = this.queue.filter((e) => !idSet.has(e.id));
  }

  recoverInFlightMutations(): number {
    // Parity with SQLite: return stranded in_flight rows to the pool at startup.
    let recovered = 0;
    for (const e of this.queue) {
      if (e.status === "in_flight") {
        e.status = "pending";
        recovered++;
      }
    }
    return recovered;
  }

  getQueuedEntriesForEntity(
    entityType: string,
    entityId: string,
  ): SyncQueueEntry[] {
    // Mirrors the SQLite adapter: every non-completed status, oldest first, as
    // SNAPSHOTS — see `getPendingMutations`.
    return this.queue
      .filter(
        (e) =>
          e.entityType === entityType &&
          e.entityId === entityId &&
          e.status !== "completed",
      )
      .map((e) => ({ ...e }));
  }

  getFailedExhaustedEntries(): SyncQueueEntry[] {
    // Parity with SQLite: FIFO order (insertion-ordered already, we
    // just push to the end), and SNAPSHOTS — see `getPendingMutations` for why
    // handing out live rows is the divergence that hid two production bugs here.
    return this.queue
      .filter(
        (e) =>
          (e.status === "failed" && e.retryCount >= e.maxRetries) ||
          e.status === "permanently_failed",
      )
      .map((e) => ({ ...e }));
  }

  resetFailedEntries(ids: readonly number[]): void {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    for (const entry of this.queue) {
      if (!idSet.has(entry.id)) continue;
      if (entry.status !== "failed" && entry.status !== "permanently_failed")
        continue;
      entry.status = "pending";
      entry.retryCount = 0;
      entry.nextAttemptAt = null;
      // Parity with SQLite: a Retry is new information, so the deferral ceiling
      // resets too and the entry gets its full run of budget-free postponements.
      entry.deferCount = 0;
      entry.deferKind = null;
      entry.errorMessage = null;
    }
  }

  getSyncStats(): SyncStats {
    const stats: SyncStats = { pending: 0, failed: 0, inFlight: 0, blocked: 0 };
    for (const entry of this.queue) {
      if (entry.status === "pending") stats.pending++;
      else if (
        entry.status === "failed" ||
        entry.status === "permanently_failed"
      )
        stats.failed++;
      else if (entry.status === "in_flight") stats.inFlight++;
      else if (entry.status === "blocked_entitlement") stats.blocked++;
    }
    return stats;
  }

  pruneCompletedMutations(_olderThanHours?: number): void {
    this.queue = this.queue.filter((e) => e.status !== "completed");
  }

  getLastSyncedAt(entityType: string): string | null {
    return this.metadata.get(entityType) ?? null;
  }

  setLastSyncedAt(entityType: string, timestamp: string): void {
    this.metadata.set(entityType, timestamp);
  }

  getCachedExercises(filters?: ExerciseFilters): Exercise[] {
    const all = Array.from(this.exerciseCache.values()).map((v) =>
      deriveExerciseOwnership(v.exercise),
    );
    if (!filters) return all;
    return filterExercises(all, filters);
  }

  cacheExercises(exercises: Exercise[]): void {
    const now = new Date().toISOString();
    for (const exercise of exercises) {
      this.exerciseCache.set(exercise.id, { exercise, syncedAt: now });
    }
  }

  getCachedExercise(id: string): Exercise | null {
    const cached = this.exerciseCache.get(id)?.exercise;
    return cached ? deriveExerciseOwnership(cached) : null;
  }

  getExerciseCacheAge(): string | null {
    if (this.exerciseCache.size === 0) return null;
    let oldest: string | null = null;
    for (const { syncedAt } of this.exerciseCache.values()) {
      if (oldest === null || syncedAt < oldest) oldest = syncedAt;
    }
    return oldest;
  }

  saveCustomExercise(exercise: Exercise): void {
    this.exerciseCache.set(exercise.id, {
      exercise: { ...exercise, isCustom: true },
      syncedAt: new Date().toISOString(),
    });
  }

  removeCachedExercise(id: string): void {
    this.exerciseCache.delete(id);
  }

  swapLocalExerciseId(localId: string, serverId: string): void {
    if (localId === serverId) return;
    const entry = this.exerciseCache.get(localId);
    if (entry) {
      this.exerciseCache.delete(localId);
      this.exerciseCache.set(serverId, {
        exercise: { ...entry.exercise, id: serverId },
        syncedAt: entry.syncedAt,
      });
    }
    // Nested `exerciseId` references inside cached workout structures. Mirrors the
    // three SQLite tables `swapLocalExerciseId` rewrites via
    // `replaceExerciseIdDeep` — including `cached_coach_workout_library`, which
    // this branch made a first-class holder of `local-` ids (a coach authoring
    // offline against a just-created custom exercise puts one there). A double
    // that skipped these would encode the pre-fix behaviour — a workout whose
    // exercise reference stays local and 400s on open — as correct.
    for (const workout of this.allCachedWorkouts()) {
      for (const we of workout.exercises ?? []) {
        if (we.exerciseId === localId) we.exerciseId = serverId;
      }
    }
    // PER-141: the training log too (parity with SQLite's blob rewrite).
    for (const logged of this.trainingLog.values()) {
      for (const ex of logged.exercises) {
        if (ex.exerciseId === localId) ex.exerciseId = serverId;
        if (ex.originalExerciseId === localId) ex.originalExerciseId = serverId;
      }
    }
    for (const e of this.queue) {
      if (e.entityType === "exercise" && e.entityId === localId) {
        e.entityId = serverId;
        if (e.endpoint === `/exercises/${localId}`) {
          e.endpoint = `/exercises/${serverId}`;
        }
      }
    }
  }

  /**
   * Every cached `Workout` object, across the detail cache, the list slices and
   * the coach library — the in-memory equivalents of `cached_workout_detail`,
   * `cached_workouts` and `cached_coach_workout_library`. Yielded by reference so
   * callers can mutate in place.
   */
  private *allCachedWorkouts(): Generator<Workout> {
    for (const detail of this.workoutDetailCache.values()) yield detail.workout;
    for (const slice of this.workoutsListCache.values()) yield* slice.workouts;
    for (const slice of this.coachWorkoutLibraryCache.values())
      yield* slice.workouts;
  }

  swapLocalNutritionEntryId(localId: string, serverId: string): void {
    if (localId === serverId) return;
    for (const { payload } of this.fuelTodayCache.values()) {
      for (const list of Object.values(payload.entriesBySlot)) {
        for (const e of list) {
          if (e.id === localId) e.id = serverId;
        }
      }
    }
    for (const e of this.queue) {
      if (e.entityType === "nutrition_entry" && e.entityId === localId) {
        e.entityId = serverId;
        if (e.endpoint === `/nutrition/entries/${localId}`) {
          e.endpoint = `/nutrition/entries/${serverId}`;
        }
      }
    }
  }

  swapLocalWorkoutId(localId: string, serverId: string): void {
    if (localId === serverId) return;
    // Re-key the cached workout detail (key is `${userId}::${workoutId}`) and
    // rewrite the nested workout.id, mirroring the SQLite INSERT/DELETE re-key.
    for (const [key, detail] of [...this.workoutDetailCache.entries()]) {
      if (detail.workoutId !== localId) continue;
      this.workoutDetailCache.delete(key);
      this.workoutDetailCache.set(
        this.workoutDetailKey(detail.userId, serverId),
        {
          ...detail,
          workoutId: serverId,
          workout: { ...detail.workout, id: serverId },
        },
      );
    }
    for (const [key, history] of [...this.workoutHistoryCache.entries()]) {
      if (history.workoutId !== localId) continue;
      this.workoutHistoryCache.delete(key);
      this.workoutHistoryCache.set(
        this.workoutDetailKey(history.userId, serverId),
        { ...history, workoutId: serverId },
      );
    }
    // Rewrite the matching top-level id in every cached list slice, FOLDING onto any
    // row already carrying the server id — a slice can legitimately hold both while a
    // dispatched create sits in its backoff window, and a bare rewrite would leave two
    // rows with the same id (duplicate React keys). Parity with the SQLite adapter.
    for (const slice of this.workoutsListCache.values()) {
      slice.workouts = foldWorkoutIdInList(slice.workouts, localId, serverId);
    }
    // …and in the coach library, which this branch made a first-class holder of
    // `local-` ids (a coach-authored workout lands there before it flushes). The
    // SQLite adapter rewrites it; without the same step here the double would
    // encode the pre-fix behaviour — a stale local id that 400s when the row is
    // opened — as correct, and the fix would be untested.
    for (const slice of this.coachWorkoutLibraryCache.values()) {
      slice.workouts = foldWorkoutIdInList(slice.workouts, localId, serverId);
    }
    // Re-point the workout_id of any local-first session that captured it.
    for (const [userId, session] of this.activeSessions) {
      if (session.workoutId === localId) {
        this.activeSessions.set(userId, { ...session, workoutId: serverId });
      }
    }
    // Re-point queued follow-up workout mutations and rewrite the serialized
    // `workoutId` inside any not-yet-completed session-record payload.
    for (const e of this.queue) {
      if (e.entityType === "workout" && e.entityId === localId) {
        e.entityId = serverId;
        if (e.endpoint === `/workouts/${localId}`) {
          e.endpoint = `/workouts/${serverId}`;
        }
      }
      if (e.entityType === "session" && e.status !== "completed") {
        let body: { workoutId?: unknown };
        try {
          body = JSON.parse(e.payload) as { workoutId?: unknown };
        } catch {
          continue;
        }
        if (body.workoutId === localId) {
          body.workoutId = serverId;
          e.payload = JSON.stringify(body);
        }
      }
    }
  }

  private rewriteQueuedEntryRef(
    field: "recipeId" | "mealId",
    localId: string,
    serverId: string,
  ): void {
    for (const e of this.queue) {
      if (e.entityType !== "nutrition_entry" || e.status === "completed")
        continue;
      let body: Record<string, unknown>;
      try {
        body = JSON.parse(e.payload) as Record<string, unknown>;
      } catch {
        continue;
      }
      if (body[field] === localId) {
        body[field] = serverId;
        e.payload = JSON.stringify(body);
      }
    }
  }

  swapLocalRecipeId(localId: string, serverId: string): void {
    if (localId === serverId) return;
    for (const map of this.recipesCache.values()) {
      const recipe = map.get(localId);
      if (recipe) {
        map.delete(localId);
        map.set(serverId, { ...recipe, id: serverId });
      }
    }
    for (const e of this.queue) {
      if (e.entityType === "recipe" && e.entityId === localId) {
        e.entityId = serverId;
        if (e.endpoint === `/recipes/${localId}`) {
          e.endpoint = `/recipes/${serverId}`;
        }
      }
    }
    this.rewriteQueuedEntryRef("recipeId", localId, serverId);
  }

  swapLocalMealId(localId: string, serverId: string): void {
    if (localId === serverId) return;
    for (const map of this.mealsCache.values()) {
      const meal = map.get(localId);
      if (meal) {
        map.delete(localId);
        map.set(serverId, { ...meal, id: serverId });
      }
    }
    for (const e of this.queue) {
      if (e.entityType === "meal" && e.entityId === localId) {
        e.entityId = serverId;
        if (e.endpoint === `/meals/${localId}`) {
          e.endpoint = `/meals/${serverId}`;
        }
      }
    }
    this.rewriteQueuedEntryRef("mealId", localId, serverId);
  }

  getCachedReferenceList(kind: ReferenceListKind): ReferenceList | null {
    return this.referenceLists.get(kind) ?? null;
  }

  cacheReferenceList(kind: ReferenceListKind, entries: ReferenceEntry[]): void {
    this.referenceLists.set(kind, {
      kind,
      entries,
      syncedAt: new Date().toISOString(),
    });
  }

  getReferenceListAge(kind: ReferenceListKind): string | null {
    return this.referenceLists.get(kind)?.syncedAt ?? null;
  }

  getCachedDashboard(userId: string): CachedDashboard | null {
    return this.dashboardCache.get(userId) ?? null;
  }

  cacheDashboard(userId: string, payload: DashboardPayload): void {
    this.dashboardCache.set(userId, {
      userId,
      payload,
      syncedAt: new Date().toISOString(),
    });
  }

  getDashboardAge(userId: string): string | null {
    return this.dashboardCache.get(userId)?.syncedAt ?? null;
  }

  invalidateDashboard(userId: string): void {
    this.dashboardCache.delete(userId);
  }

  // -- Coach You Cache (10-trainer-features) --

  getCachedCoachOverview(userId: string): CoachOverview | null {
    return this.coachOverviewCache.get(userId)?.payload ?? null;
  }

  cacheCoachOverview(userId: string, payload: CoachOverview): void {
    this.coachOverviewCache.set(userId, {
      payload,
      syncedAt: new Date().toISOString(),
    });
  }

  getCoachOverviewAge(userId: string): string | null {
    return this.coachOverviewCache.get(userId)?.syncedAt ?? null;
  }

  // -- Client Detail Cache (M8 Coach Phase 5) --

  private clientDetailKey(userId: string, clientId: string): string {
    return `${userId}:${clientId}`;
  }

  getCachedClientDetail(userId: string, clientId: string): ClientDetail | null {
    return (
      this.clientDetailCache.get(this.clientDetailKey(userId, clientId))
        ?.payload ?? null
    );
  }

  cacheClientDetail(
    userId: string,
    clientId: string,
    payload: ClientDetail,
  ): void {
    this.clientDetailCache.set(this.clientDetailKey(userId, clientId), {
      payload,
      syncedAt: new Date().toISOString(),
    });
  }

  getClientDetailAge(userId: string, clientId: string): string | null {
    return (
      this.clientDetailCache.get(this.clientDetailKey(userId, clientId))
        ?.syncedAt ?? null
    );
  }

  invalidateClientDetail(userId: string, clientId: string): void {
    this.clientDetailCache.delete(this.clientDetailKey(userId, clientId));
  }

  // -- Clients Roster Cache (10-trainer-features) --

  getCachedTrainerClients(userId: string): TrainerClient[] | null {
    return this.trainerClientsCache.get(userId)?.payload ?? null;
  }

  cacheTrainerClients(userId: string, payload: TrainerClient[]): void {
    this.trainerClientsCache.set(userId, {
      payload,
      syncedAt: new Date().toISOString(),
    });
  }

  getTrainerClientsAge(userId: string): string | null {
    return this.trainerClientsCache.get(userId)?.syncedAt ?? null;
  }

  invalidateTrainerClients(userId: string): void {
    this.trainerClientsCache.delete(userId);
  }

  // -- Programmes List Cache (19-programs, Phase 9 mobile — coach F1) --

  getCachedPrograms(userId: string): ProgramSummary[] | null {
    return this.programsCache.get(userId)?.payload ?? null;
  }

  cachePrograms(userId: string, payload: ProgramSummary[]): void {
    this.programsCache.set(userId, {
      payload,
      syncedAt: new Date().toISOString(),
    });
  }

  getProgramsAge(userId: string): string | null {
    return this.programsCache.get(userId)?.syncedAt ?? null;
  }

  // -- Notifications Cache (09) --

  getCachedNotifications(limit = 100): Notification[] {
    return [...this.notificationsCache.values()]
      .sort((a, b) => {
        if (a.createdAt === b.createdAt) return a.id < b.id ? 1 : -1;
        return a.createdAt < b.createdAt ? 1 : -1;
      })
      .slice(0, limit);
  }

  cacheNotifications(notifications: Notification[]): void {
    for (const n of notifications) {
      // Mirror the SQLite COALESCE: keep an already-set (optimistic)
      // read_at rather than letting a server write-through reset it to
      // null before the mark-read flushes (Inspector Brad).
      const prev = this.notificationsCache.get(n.id);
      this.notificationsCache.set(n.id, {
        ...n,
        readAt: prev?.readAt ?? n.readAt,
      });
    }
    const keep = new Set(this.getCachedNotifications(100).map((n) => n.id));
    for (const id of [...this.notificationsCache.keys()]) {
      if (!keep.has(id)) this.notificationsCache.delete(id);
    }
  }

  dropNotificationsMissingFrom(page: Notification[], isWhole: boolean): void {
    const oldest = page.at(-1)?.createdAt;
    if (!isWhole && oldest === undefined) return;
    const kept = new Set(page.map((n) => n.id));
    for (const [id, n] of [...this.notificationsCache])
      if (!kept.has(id) && (isWhole || n.createdAt > oldest!))
        this.notificationsCache.delete(id);
  }

  getCachedUnreadCount(): number {
    return [...this.notificationsCache.values()].filter(
      (n) => n.readAt === null,
    ).length;
  }

  markCachedNotificationRead(id: string, readAt: string): void {
    const n = this.notificationsCache.get(id);
    if (n && n.readAt === null) {
      this.notificationsCache.set(id, { ...n, readAt });
    }
  }

  markAllCachedNotificationsRead(readAt: string): void {
    for (const [id, n] of this.notificationsCache) {
      if (n.readAt === null) {
        this.notificationsCache.set(id, { ...n, readAt });
      }
    }
  }

  removeCachedNotification(id: string, seenAt: string): void {
    const before = this.removedNotifications.get(id);
    if (!before || before < seenAt) this.removedNotifications.set(id, seenAt);
    this.notificationsCache.delete(id);
  }

  removeCachedNotificationsUpTo(seenAt: string): void {
    if (
      !this.notificationsClearedUpTo ||
      this.notificationsClearedUpTo < seenAt
    )
      this.notificationsClearedUpTo = seenAt;
    for (const [id, at] of [...this.removedNotifications])
      if (at <= seenAt) this.removedNotifications.delete(id);
    for (const [id, n] of [...this.notificationsCache])
      if (n.createdAt <= seenAt) this.notificationsCache.delete(id);
  }

  getNotificationRemovals(): NotificationRemovals {
    return {
      upTo: this.notificationsClearedUpTo,
      ids: new Map(this.removedNotifications),
    };
  }

  getCachedNotificationPreferences(): NotificationPreferences | null {
    return this.notificationPreferencesCache
      ? { ...this.notificationPreferencesCache }
      : null;
  }

  cacheNotificationPreferences(preferences: NotificationPreferences): void {
    this.notificationPreferencesCache = { ...preferences };
  }

  // -- Profile-Page Cache (M6) --

  getCachedProfilePage(userId: string): CachedProfilePage | null {
    return this.profilePageCache.get(userId) ?? null;
  }

  cacheProfilePage(userId: string, payload: ProfilePageData): void {
    this.profilePageCache.set(userId, {
      userId,
      payload,
      syncedAt: new Date().toISOString(),
    });
  }

  getCachedOnboarding(userId: string): OnboardingState | null {
    const value = this.onboardingCache.get(userId);
    return value ? { ...value, intentKeys: [...value.intentKeys] } : null;
  }

  cacheOnboarding(userId: string, state: OnboardingState): void {
    this.onboardingCache.set(userId, {
      ...state,
      completedPages: [...state.completedPages],
      skippedPages: [...state.skippedPages],
      intentKeys: [...state.intentKeys],
    });
  }

  clearCachedOnboarding(userId: string): void {
    this.onboardingCache.delete(userId);
  }

  getProfilePageAge(userId: string): string | null {
    return this.profilePageCache.get(userId)?.syncedAt ?? null;
  }

  invalidateProfilePage(userId: string): void {
    this.profilePageCache.delete(userId);
  }

  // -- Workouts Cache (M2) --

  getCachedWorkoutsList(
    userId: string,
    type: WorkoutListType,
  ): CachedWorkoutsList | null {
    return (
      this.workoutsListCache.get(this.workoutsListKey(userId, type)) ?? null
    );
  }

  cacheWorkoutsList(
    userId: string,
    type: WorkoutListType,
    workouts: Workout[],
    quota: WorkoutQuota | null,
  ): void {
    this.workoutsListCache.set(this.workoutsListKey(userId, type), {
      userId,
      type,
      workouts,
      quota,
      syncedAt: new Date().toISOString(),
    });
  }

  getWorkoutsListAge(userId: string, type: WorkoutListType): string | null {
    return (
      this.workoutsListCache.get(this.workoutsListKey(userId, type))
        ?.syncedAt ?? null
    );
  }

  getCachedWorkoutDetail(
    userId: string,
    workoutId: string,
  ): CachedWorkoutDetail | null {
    return (
      this.workoutDetailCache.get(this.workoutDetailKey(userId, workoutId)) ??
      null
    );
  }

  cacheWorkoutDetail(userId: string, workout: Workout): void {
    this.workoutDetailCache.set(this.workoutDetailKey(userId, workout.id), {
      userId,
      workoutId: workout.id,
      workout,
      syncedAt: new Date().toISOString(),
    });
  }

  getCachedWorkoutHistory(
    userId: string,
    workoutId: string,
  ): CachedWorkoutHistory | null {
    return (
      this.workoutHistoryCache.get(this.workoutDetailKey(userId, workoutId)) ??
      null
    );
  }

  cacheWorkoutHistory(
    userId: string,
    workoutId: string,
    history: WorkoutHistory,
  ): void {
    this.workoutHistoryCache.set(this.workoutDetailKey(userId, workoutId), {
      userId,
      workoutId,
      history,
      syncedAt: new Date().toISOString(),
    });
  }

  removeCachedWorkout(userId: string, workoutId: string): void {
    this.workoutDetailCache.delete(this.workoutDetailKey(userId, workoutId));
    this.workoutHistoryCache.delete(this.workoutDetailKey(userId, workoutId));
    let removedFromMine = 0;
    for (const [key, slice] of this.workoutsListCache.entries()) {
      if (slice.userId !== userId) continue;
      const filtered = slice.workouts.filter((w) => w.id !== workoutId);
      if (filtered.length !== slice.workouts.length) {
        // Parity with the SQLite adapter: the quota moves with the list, or
        // the cached count outlives the workouts it counted.
        const removed = slice.workouts.length - filtered.length;
        if (slice.type === "mine") removedFromMine = removed;
        this.workoutsListCache.set(key, {
          ...slice,
          workouts: filtered,
          quota: slice.quota
            ? { ...slice.quota, used: Math.max(0, slice.quota.used - removed) }
            : null,
        });
      }
    }

    // Parity with the SQLite adapter's coach-library sweep: a coach-authored
    // workout lives only in this dedicated slot, but its create still took a
    // `mine`-quota bump, so removing it gives that bump back against `mine`.
    const library = this.getCachedCoachWorkoutLibrary(userId);
    if (library) {
      const filteredLibrary = library.filter((w) => w.id !== workoutId);
      const removedFromLibrary = library.length - filteredLibrary.length;
      if (removedFromLibrary > 0) {
        this.cacheCoachWorkoutLibrary(userId, filteredLibrary);
        if (removedFromMine === 0) {
          for (const [key, slice] of this.workoutsListCache.entries()) {
            if (slice.userId !== userId || slice.type !== "mine") continue;
            if (!slice.quota) continue;
            this.workoutsListCache.set(key, {
              ...slice,
              quota: {
                ...slice.quota,
                used: Math.max(0, slice.quota.used - removedFromLibrary),
              },
            });
          }
        }
      }
    }
  }

  // -- Active Session (M3) --

  getActiveSession(userId: string): WorkoutSession | null {
    const session = this.activeSessions.get(userId);
    if (!session || session.status !== "in_progress") return null;
    return cloneSession(session);
  }

  getLatestSession(userId: string): WorkoutSession | null {
    const session = this.activeSessions.get(userId);
    return session ? cloneSession(session) : null;
  }

  // -- Training log (PER-141) --
  private trainingLog = new Map<string, WorkoutSession & { __owner: string }>();
  private trainingLogSince = new Map<string, string>();
  private youRemote = new Map<string, { payload: unknown; syncedAt: string }>();

  private trainingLogIds = new Map<string, string>();

  saveTrainingLogEntry(userId: string, saved: WorkoutSession): void {
    if (saved.status !== "completed" || saved.withClient) return;
    const serverId =
      saved.together?.historyId ?? this.trainingLogIds.get(saved.id);
    if (saved.together?.historyId && saved.together.historyId !== saved.id)
      this.trainingLogIds.set(saved.id, saved.together.historyId);
    const session =
      serverId && serverId !== saved.id
        ? {
            ...saved,
            id: serverId,
            exercises: saved.exercises.map((ex) =>
              ex.sessionId === saved.id ? { ...ex, sessionId: serverId } : ex,
            ),
          }
        : saved;
    const prior = this.trainingLog.get(session.id);
    if (prior && prior.__owner !== userId) return;
    this.trainingLog.set(session.id, {
      ...cloneSession(session),
      __owner: userId,
    });
    // Same rule as SQLite: a back-dated workout counts from when it was logged.
    const since = this.trainingLogSince.get(userId);
    const at = saved.retrospectiveCompletedAt
      ? new Date().toISOString()
      : session.startedAt;
    if (since == null || Date.parse(at) < Date.parse(since))
      this.trainingLogSince.set(userId, at);
  }

  linkTrainingLogSessionId(localId: string, serverId: string): void {
    if (localId === serverId) return;
    this.trainingLogIds.set(localId, serverId);
    this.renameTrainingLog(localId, serverId);
  }

  private renameTrainingLog(localId: string, serverId: string): void {
    const logged = this.trainingLog.get(localId);
    if (!logged) return;
    this.trainingLog.delete(localId);
    this.trainingLog.set(serverId, {
      ...logged,
      id: serverId,
      exercises: logged.exercises.map((ex) =>
        ex.sessionId === localId ? { ...ex, sessionId: serverId } : ex,
      ),
    });
  }

  getTrainingLog(
    userId: string,
    range: { from?: string; to?: string } = {},
  ): WorkoutSession[] {
    const from = range.from ? Date.parse(range.from) : -Infinity;
    const to = range.to ? Date.parse(range.to) : Infinity;
    return [...this.trainingLog.values()]
      .filter((s) => s.__owner === userId)
      .filter((s) => {
        const t = Date.parse(s.startedAt);
        return t >= from && t <= to;
      })
      .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt))
      .map(({ __owner: _owner, ...s }) => cloneSession(s));
  }

  getTrainingLogEntry(userId: string, id: string): WorkoutSession | null {
    const s = this.trainingLog.get(id);
    if (!s || s.__owner !== userId) return null;
    const { __owner: _owner, ...rest } = s;
    return cloneSession(rest);
  }

  getTrainingLogSince(userId: string): string | null {
    return this.trainingLogSince.get(userId) ?? null;
  }

  markTrainingLogSince(userId: string, at: string): void {
    if (!this.trainingLogSince.has(userId))
      this.trainingLogSince.set(userId, at);
  }

  getCachedYouRemote(
    userId: string,
    key: string,
  ): { payload: unknown; syncedAt: string } | null {
    const hit = this.youRemote.get(`${userId}|${key}`);
    return hit
      ? {
          payload: JSON.parse(JSON.stringify(hit.payload)) as unknown,
          syncedAt: hit.syncedAt,
        }
      : null;
  }

  cacheYouRemote(userId: string, key: string, payload: unknown): void {
    this.youRemote.set(`${userId}|${key}`, {
      payload: JSON.parse(JSON.stringify(payload)) as unknown,
      syncedAt: new Date().toISOString(),
    });
  }

  // PER-126: cached_my_coaches.
  private myCoaches = new Map<string, MyCoaching>();

  getCachedMyCoaches(userId: string): MyCoaching | null {
    const hit = this.myCoaches.get(userId);
    return hit ? (JSON.parse(JSON.stringify(hit)) as MyCoaching) : null;
  }

  cacheMyCoaches(userId: string, value: MyCoaching): void {
    this.myCoaches.set(userId, JSON.parse(JSON.stringify(value)) as MyCoaching);
  }

  removeCachedMyCoach(userId: string, relationshipId: string): void {
    const hit = this.myCoaches.get(userId);
    if (!hit) return;
    this.myCoaches.set(userId, {
      ...hit,
      coaches: hit.coaches.filter((c) => c.relationshipId !== relationshipId),
    });
  }

  // PER-130: cached_form_requests + form_request_local.
  private formRequests = new Map<string, AthleteFormRequests>();
  private formLocals = new Map<string, Map<string, LocalFormState>>();

  getCachedFormRequests(userId: string): AthleteFormRequests | null {
    const hit = this.formRequests.get(userId);
    return hit
      ? (JSON.parse(JSON.stringify(hit)) as AthleteFormRequests)
      : null;
  }

  cacheFormRequests(userId: string, value: AthleteFormRequests): void {
    this.formRequests.set(
      userId,
      JSON.parse(JSON.stringify(value)) as AthleteFormRequests,
    );
  }

  getLocalFormStates(userId: string): LocalFormState[] {
    const hit = this.formLocals.get(userId);
    if (!hit) return [];
    return [...hit.values()]
      .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
      .map((l) => JSON.parse(JSON.stringify(l)) as LocalFormState);
  }

  saveLocalFormState(userId: string, state: LocalFormState): void {
    const hit = this.formLocals.get(userId) ?? new Map();
    hit.set(
      state.requestId,
      JSON.parse(JSON.stringify(state)) as LocalFormState,
    );
    this.formLocals.set(userId, hit);
  }

  removeLocalFormState(userId: string, requestId: string): void {
    this.formLocals.get(userId)?.delete(requestId);
  }

  // PER-136: cached_chat_threads + cached_chat_messages + chat_outbox.
  private chatThreads = new Map<string, ChatThread[]>();
  private chatMessages = new Map<string, ChatMessage[]>();
  private chatOutbox = new Map<string, Map<string, ChatOutboxItem>>();

  getCachedChatThreads(userId: string): ChatThread[] {
    return JSON.parse(
      JSON.stringify(this.chatThreads.get(userId) ?? []),
    ) as ChatThread[];
  }

  cacheChatThreads(userId: string, threads: ChatThread[]): void {
    this.chatThreads.set(
      userId,
      JSON.parse(JSON.stringify(threads)) as ChatThread[],
    );
  }

  getCachedChatMessages(userId: string, channelId: string): ChatMessage[] {
    return JSON.parse(
      JSON.stringify(this.chatMessages.get(`${userId}|${channelId}`) ?? []),
    ) as ChatMessage[];
  }

  cacheChatMessages(
    userId: string,
    channelId: string,
    messages: ChatMessage[],
  ): void {
    this.chatMessages.set(
      `${userId}|${channelId}`,
      JSON.parse(JSON.stringify(messages)) as ChatMessage[],
    );
  }

  removeChatChannel(userId: string, channelId: string): void {
    this.chatThreads.set(
      userId,
      (this.chatThreads.get(userId) ?? []).filter(
        (t) => t.channelId !== channelId,
      ),
    );
    this.chatMessages.delete(`${userId}|${channelId}`);
    const box = this.chatOutbox.get(userId);
    for (const [id, item] of box ?? []) {
      if (item.channelId === channelId) box!.delete(id);
    }
  }

  getChatOutbox(userId: string): ChatOutboxItem[] {
    return [...(this.chatOutbox.get(userId)?.values() ?? [])]
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((i) => JSON.parse(JSON.stringify(i)) as ChatOutboxItem);
  }

  saveChatOutboxItem(userId: string, item: ChatOutboxItem): void {
    const box = this.chatOutbox.get(userId) ?? new Map();
    box.set(item.id, JSON.parse(JSON.stringify(item)) as ChatOutboxItem);
    this.chatOutbox.set(userId, box);
  }

  removeChatOutboxItem(userId: string, id: string): void {
    this.chatOutbox.get(userId)?.delete(id);
  }

  cacheActiveSession(userId: string, session: WorkoutSession): void {
    this.activeSessions.set(userId, cloneSession(session));
    // Inspector Brad PR #62 (high severity, belt-and-braces): drop a
    // stale record-response cache slot if it belongs to a DIFFERENT
    // session id (prior session's payload would otherwise leak into
    // the new Summary screen via FIFO sync drains). Mid-session
    // updates (same session.id) don't touch the slot. Container-side
    // `localSessionId` guard is the primary fix; this is parity with
    // the SQLite adapter's same defensive clear.
    const cached = this.recordResponses.get(userId);
    if (cached && cached.localSessionId !== session.id) {
      this.recordResponses.delete(userId);
    }
  }

  clearActiveSession(userId: string): void {
    this.activeSessions.delete(userId);
    // Parity with SQLite: the rest-timer state lives inline on the
    // active_sessions row (rest_timer_started_at + rest_timer_total_seconds
    // columns), so deleting the parent kills the timer atomically.
    // The in-memory adapter uses a separate map; drop the entry here
    // so a follow-up `cacheActiveSession` for the same user doesn't
    // surface a stale timer from the prior session.
    this.restTimers.delete(userId);
    // Same lifecycle for the cached server-response (M3 Phase 3b) —
    // clearing the active session also retires whatever bulk-record
    // response was cached for that session, so a fresh session starts
    // with no stale PRs / workoutsThisMonth on the Summary screen.
    this.recordResponses.delete(userId);
  }

  private trainingLogRecords = new Map<
    string,
    { userId: string; records: RecordResponseSummaryPR[] }
  >();

  getTrainingLogRecords(
    userId: string,
    sessionIds: readonly string[],
  ): Record<string, RecordResponseSummaryPR[]> {
    const out: Record<string, RecordResponseSummaryPR[]> = {};
    const wanted = new Set(sessionIds);
    const owner = new Map<string, string>(sessionIds.map((id) => [id, id]));
    for (const [local, server] of this.trainingLogIds)
      if (wanted.has(server)) owner.set(local, server);
    for (const [key, id] of owner) {
      const row = this.trainingLogRecords.get(key);
      if (!row || row.userId !== userId) continue;
      if (out[id] && key !== id) continue;
      out[id] = JSON.parse(JSON.stringify(row.records));
    }
    return out;
  }

  cacheRecordResponse(userId: string, response: RecordResponseSummary): void {
    const prior = this.trainingLogRecords.get(response.localSessionId);
    if (!prior || prior.userId === userId)
      this.trainingLogRecords.set(response.localSessionId, {
        userId,
        records: JSON.parse(JSON.stringify(response.personalRecords)),
      });
    // Deep-clone so tests can mutate the returned object without
    // poisoning the cache. Matches the cloneSession pattern used for
    // active_sessions above.
    this.recordResponses.set(userId, JSON.parse(JSON.stringify(response)));
  }

  getRecordResponse(userId: string): RecordResponseSummary | null {
    const cached = this.recordResponses.get(userId);
    if (!cached) return null;
    return JSON.parse(JSON.stringify(cached)) as RecordResponseSummary;
  }

  clearRecordResponse(userId: string): void {
    this.recordResponses.delete(userId);
  }

  getSessionSets(
    userId: string,
    sessionId: string,
    exerciseId: string,
  ): ExerciseSet[] {
    const session = this.activeSessions.get(userId);
    if (!session || session.id !== sessionId) return [];
    const matching = session.exercises.filter(
      (ex) => ex.exerciseId === exerciseId,
    );
    const sets: ExerciseSet[] = [];
    for (const ex of matching) {
      for (const set of ex.sets) sets.push({ ...set });
    }
    return sets;
  }

  cachePersonalRecords(userId: string, records: PersonalRecord[]): void {
    if (records.length === 0) return;
    const existing = this.personalRecords.get(userId) ?? [];
    const byKey = new Map(
      existing.map((r) => [`${r.exerciseId}::${r.recordType}`, r] as const),
    );
    for (const rec of records) {
      byKey.set(`${rec.exerciseId}::${rec.recordType}`, { ...rec });
    }
    this.personalRecords.set(userId, Array.from(byKey.values()));
  }

  getPersonalRecords(userId: string, exerciseId?: string): PersonalRecord[] {
    const all = this.personalRecords.get(userId) ?? [];
    const list = exerciseId
      ? all.filter((r) => r.exerciseId === exerciseId)
      : all;
    return list
      .slice()
      .sort((a, b) => (a.achievedAt < b.achievedAt ? 1 : -1))
      .map((r) => ({ ...r }));
  }

  getPreviousForTogether(
    userId: string,
    exerciseIds: readonly string[],
    before: string,
  ): RecentSetEntry[] {
    if (
      !exerciseIds.length ||
      exerciseIds.length > 100 ||
      !Number.isFinite(Date.parse(before))
    )
      return [];
    return (this.recentSets.get(userId) ?? [])
      .filter(
        (row) =>
          exerciseIds.includes(row.exerciseId) &&
          Date.parse(row.recordedAt) < Date.parse(before),
      )
      .sort(
        (a, b) =>
          a.exerciseId.localeCompare(b.exerciseId) || a.setNumber - b.setNumber,
      )
      .map((row) => ({ ...row }));
  }
  getRecentSetsByExercise(
    userId: string,
    exerciseIds: readonly string[],
  ): Record<string, Record<number, { weightKg: number; reps: number }>> {
    if (exerciseIds.length === 0) return {};
    const all = this.recentSets.get(userId) ?? [];
    const wanted = new Set(exerciseIds);
    const map: Record<
      string,
      Record<number, { weightKg: number; reps: number }>
    > = {};
    for (const entry of all) {
      if (!wanted.has(entry.exerciseId)) continue;
      const exMap = map[entry.exerciseId] ?? (map[entry.exerciseId] = {});
      exMap[entry.setNumber] = {
        weightKg: entry.weightKg,
        reps: entry.reps,
      };
    }
    return map;
  }

  upsertRecentSets(userId: string, sets: readonly RecentSetEntry[]): void {
    if (sets.length === 0) return;
    const existing = this.recentSets.get(userId) ?? [];
    const byKey = new Map(
      existing.map(
        (entry) => [`${entry.exerciseId}::${entry.setNumber}`, entry] as const,
      ),
    );
    for (const s of sets) {
      byKey.set(`${s.exerciseId}::${s.setNumber}`, { ...s });
    }
    this.recentSets.set(userId, Array.from(byKey.values()));
  }

  hasAnyRecentSets(userId: string): boolean {
    return (this.recentSets.get(userId)?.length ?? 0) > 0;
  }

  getRestTimerState(userId: string): RestTimerState | null {
    const session = this.activeSessions.get(userId);
    if (!session || session.status !== "in_progress") return null;
    return this.restTimers.get(userId) ?? null;
  }

  setRestTimerState(userId: string, state: RestTimerState): void {
    const session = this.activeSessions.get(userId);
    if (!session || session.status !== "in_progress") return;
    this.restTimers.set(userId, { ...state });
  }

  clearRestTimerState(userId: string): void {
    this.restTimers.delete(userId);
  }

  swapLocalSessionId(localId: string, serverId: string): void {
    if (localId === serverId) return;
    this.renameTrainingLog(localId, serverId);
    for (const [userId, session] of this.activeSessions) {
      if (session.id !== localId) continue;
      // Mirror the SQLite adapter (sqlite.adapter.ts § swapLocalSessionId):
      // session_exercises.session_id is rewritten alongside the parent
      // session.id. The in-memory representation nests exercises inside
      // the session row, so rewrite each exercise.sessionId in the same
      // pass — otherwise nested children carry the stale local id and
      // tests using this adapter miss bugs where production code relies
      // on `exercise.sessionId === session.id` post-flush.
      this.activeSessions.set(userId, {
        ...session,
        id: serverId,
        exercises: session.exercises.map((ex) =>
          ex.sessionId === localId ? { ...ex, sessionId: serverId } : ex,
        ),
      });
    }
    for (const [userId, records] of this.personalRecords) {
      let changed = false;
      const next = records.map((r) => {
        if (r.sessionId === localId) {
          changed = true;
          return { ...r, sessionId: serverId };
        }
        return r;
      });
      if (changed) this.personalRecords.set(userId, next);
    }
  }

  // -- Nutrition / Fuel cache (M9) --
  private fuelTodayCache: Map<
    string,
    { payload: FuelToday; syncedAt: string }
  > = new Map();
  private foodsCache: Map<string, Food> = new Map();
  private nutritionTargetCache: Map<
    string,
    { payload: NutritionTarget; syncedAt: string }
  > = new Map();
  private mealprintPreferencesCache: Map<
    string,
    { payload: MealprintPreferences; syncedAt: string }
  > = new Map();
  private mealPlanCache: Map<string, { payload: MealPlan; syncedAt: string }> =
    new Map();
  private recipesCache: Map<string, Map<string, Recipe>> = new Map();
  private mealsCache: Map<string, Map<string, Meal>> = new Map();
  private fuelKey(userId: string, date: string): string {
    return `${userId}::${date}`;
  }

  getCachedFuelToday(userId: string, date: string): FuelToday | null {
    return this.fuelTodayCache.get(this.fuelKey(userId, date))?.payload ?? null;
  }
  getFuelTodayAge(userId: string, date: string): string | null {
    return (
      this.fuelTodayCache.get(this.fuelKey(userId, date))?.syncedAt ?? null
    );
  }
  cacheFuelToday(userId: string, date: string, payload: FuelToday): void {
    this.fuelTodayCache.set(this.fuelKey(userId, date), {
      payload,
      syncedAt: new Date().toISOString(),
    });
  }

  getCachedFoodByBarcode(barcode: string): Food | null {
    for (const food of this.foodsCache.values()) {
      if (food.barcode === barcode) return food;
    }
    return null;
  }
  getCachedFoodById(id: string): Food | null {
    return this.foodsCache.get(id) ?? null;
  }
  cacheFoods(foods: Food[]): void {
    for (const food of foods) this.foodsCache.set(food.id, food);
  }

  getCachedNutritionTarget(userId: string): NutritionTarget | null {
    return this.nutritionTargetCache.get(userId)?.payload ?? null;
  }
  getNutritionTargetAge(userId: string): string | null {
    return this.nutritionTargetCache.get(userId)?.syncedAt ?? null;
  }
  cacheNutritionTarget(userId: string, target: NutritionTarget): void {
    this.nutritionTargetCache.set(userId, {
      payload: target,
      syncedAt: new Date().toISOString(),
    });
  }

  getCachedMealprintPreferences(userId: string): MealprintPreferences | null {
    return this.mealprintPreferencesCache.get(userId)?.payload ?? null;
  }
  getMealprintPreferencesAge(userId: string): string | null {
    return this.mealprintPreferencesCache.get(userId)?.syncedAt ?? null;
  }
  cacheMealprintPreferences(
    userId: string,
    preferences: MealprintPreferences,
  ): void {
    this.mealprintPreferencesCache.set(userId, {
      payload: preferences,
      syncedAt: new Date().toISOString(),
    });
    // No implicit change-bus emit: this fake's writes never notify (see
    // `subscribe`'s docstring — tests drive delivery via `emitChange`), and
    // adding one here alone would make this the only self-notifying write.
  }

  private mealPlanKey(userId: string, planDate: string): string {
    return `${userId}::${planDate}`;
  }

  getCachedActiveMealPlan(userId: string, planDate: string): MealPlan | null {
    return (
      this.mealPlanCache.get(this.mealPlanKey(userId, planDate))?.payload ??
      null
    );
  }
  getMealPlanAge(userId: string, planDate: string): string | null {
    return (
      this.mealPlanCache.get(this.mealPlanKey(userId, planDate))?.syncedAt ??
      null
    );
  }
  cacheMealPlan(userId: string, plan: MealPlan): void {
    this.mealPlanCache.set(this.mealPlanKey(userId, plan.planDate), {
      payload: plan,
      syncedAt: new Date().toISOString(),
    });
  }
  removeCachedMealPlan(userId: string, planDate: string): void {
    this.mealPlanCache.delete(this.mealPlanKey(userId, planDate));
  }

  getCachedRecipes(userId: string): Recipe[] {
    return Array.from(this.recipesCache.get(userId)?.values() ?? []);
  }
  getCachedRecipe(userId: string, id: string): Recipe | null {
    return this.recipesCache.get(userId)?.get(id) ?? null;
  }
  cacheRecipes(userId: string, recipes: Recipe[]): void {
    const map = new Map<string, Recipe>();
    for (const r of recipes) map.set(r.id, r);
    this.recipesCache.set(userId, map);
  }
  cacheRecipe(userId: string, recipe: Recipe): void {
    const map = this.recipesCache.get(userId) ?? new Map<string, Recipe>();
    map.set(recipe.id, recipe);
    this.recipesCache.set(userId, map);
  }
  removeCachedRecipe(userId: string, id: string): void {
    this.recipesCache.get(userId)?.delete(id);
  }

  getCachedMeals(userId: string): Meal[] {
    return Array.from(this.mealsCache.get(userId)?.values() ?? []);
  }
  cacheMeals(userId: string, meals: Meal[]): void {
    const map = new Map<string, Meal>();
    // PER-177: the list omits items; keep the detail's cached items (as SQLite).
    const cached = [...(this.mealsCache.get(userId)?.values() ?? [])];
    for (const m of keepCachedMealItems(meals, cached)) map.set(m.id, m);
    this.mealsCache.set(userId, map);
  }
  cacheMeal(userId: string, meal: Meal): void {
    const map = this.mealsCache.get(userId) ?? new Map<string, Meal>();
    map.set(meal.id, meal);
    this.mealsCache.set(userId, map);
  }
  removeCachedMeal(userId: string, id: string): void {
    this.mealsCache.get(userId)?.delete(id);
  }

  // PER-132 Your meals.
  private userMealsCache: Map<string, UserMeal[]> = new Map();
  getCachedUserMeals(userId: string): UserMeal[] | null {
    const meals = this.userMealsCache.get(userId);
    return meals ? meals.map((m) => ({ ...m })) : null;
  }
  cacheUserMeals(userId: string, meals: UserMeal[]): void {
    this.userMealsCache.set(
      userId,
      meals.map((m) => ({ ...m })),
    );
  }
  swapLocalUserMealId(localId: string, serverId: string): void {
    if (localId === serverId) return;
    for (const [userId, meals] of this.userMealsCache) {
      if (!meals.some((m) => m.id === localId)) continue;
      this.userMealsCache.set(
        userId,
        meals
          .filter((m) => m.id !== serverId)
          .map((m) => (m.id === localId ? { ...m, id: serverId } : m)),
      );
    }
    for (const cached of this.fuelTodayCache.values()) {
      for (const list of Object.values(cached.payload.entriesBySlot)) {
        for (const e of list) {
          if (e.userMealId === localId) e.userMealId = serverId;
        }
      }
    }
    for (const e of this.queue) {
      if (e.entityType !== "nutrition_entry" || e.status === "completed")
        continue;
      try {
        const body = JSON.parse(e.payload) as Record<string, unknown>;
        if (body.userMealId === localId) {
          body.userMealId = serverId;
          e.payload = JSON.stringify(body);
        }
      } catch {
        // Leave an unparseable payload for the generic failure path.
      }
    }
  }

  // PER-133 list meal plans.
  private nutritionPlansCache: Map<string, NutritionPlansCache> = new Map();
  private plansShoppingCache: Map<string, PlansShoppingCache> = new Map();
  getCachedNutritionPlans(userId: string): NutritionPlansCache | null {
    const v = this.nutritionPlansCache.get(userId);
    return v ? (JSON.parse(JSON.stringify(v)) as NutritionPlansCache) : null;
  }
  cacheNutritionPlans(userId: string, cache: NutritionPlansCache): void {
    this.nutritionPlansCache.set(
      userId,
      JSON.parse(JSON.stringify(cache)) as NutritionPlansCache,
    );
  }
  swapLocalNutritionPlanId(localId: string, serverId: string): void {
    if (localId === serverId) return;
    for (const [userId, cache] of this.nutritionPlansCache) {
      const json = JSON.stringify(cache);
      if (json.includes(localId)) {
        this.nutritionPlansCache.set(
          userId,
          JSON.parse(json.split(localId).join(serverId)) as NutritionPlansCache,
        );
      }
    }
    for (const [userId, value] of this.plansShoppingCache) {
      const json = JSON.stringify(value);
      if (json.includes(localId)) {
        this.plansShoppingCache.set(
          userId,
          JSON.parse(json.split(localId).join(serverId)) as PlansShoppingCache,
        );
      }
    }
    for (const e of this.queue) {
      if (e.status === "completed") continue;
      if (e.endpoint.includes(localId))
        e.endpoint = e.endpoint.split(localId).join(serverId);
      if (e.payload.includes(localId))
        e.payload = e.payload.split(localId).join(serverId);
      if (e.entityId === localId) e.entityId = serverId;
    }
    this.remapCoachClientSetupRefs(localId, serverId);
  }
  getCachedPlansShopping(userId: string): PlansShoppingCache | null {
    const v = this.plansShoppingCache.get(userId);
    return v ? (JSON.parse(JSON.stringify(v)) as PlansShoppingCache) : null;
  }
  cachePlansShopping(userId: string, value: PlansShoppingCache): void {
    this.plansShoppingCache.set(
      userId,
      JSON.parse(JSON.stringify(value)) as PlansShoppingCache,
    );
  }

  clearAll(): void {
    this.queue = [];
    this.coachPractice.clear();
    this.translationConsents.clear();
    this.coachClientProfiles.clear();
    this.coachClientSettings.clear();
    this.nutritionPlansCache.clear();
    this.plansShoppingCache.clear();
    this.trainingLog.clear();
    this.trainingLogSince.clear();
    this.youRemote.clear();
    this.myCoaches.clear();
    this.formRequests.clear();
    this.formLocals.clear();
    this.chatThreads.clear();
    this.chatMessages.clear();
    this.chatOutbox.clear();
    this.trainingLogIds.clear();
    this.trainingLogRecords.clear();
    this.metadata.clear();
    this.exerciseCache.clear();
    this.referenceLists.clear();
    this.dashboardCache.clear();
    this.coachOverviewCache.clear();
    this.clientDetailCache.clear();
    this.trainerClientsCache.clear();
    this.programsCache.clear();
    this.profilePageCache.clear();
    this.onboardingCache.clear();
    this.workoutsListCache.clear();
    this.workoutDetailCache.clear();
    this.workoutHistoryCache.clear();
    this.coachWorkoutLibraryCache.clear();
    this.activeSessions.clear();
    this.personalRecords.clear();
    this.recentSets.clear();
    this.restTimers.clear();
    this.notificationsCache.clear();
    this.removedNotifications.clear();
    this.notificationsClearedUpTo = null;
    this.notificationPreferencesCache = null;
    this.fuelTodayCache.clear();
    this.foodsCache.clear();
    this.nutritionTargetCache.clear();
    this.mealprintPreferencesCache.clear();
    this.mealPlanCache.clear();
    this.recipesCache.clear();
    this.mealsCache.clear();
    this.userMealsCache.clear();
    this.clearCoachFormsForTest();
    this.progressPhotosCache.clear();
    this.pendingProgressPhotos.clear();
    this.clearCoachResourcesForTest();
    this.coachClientPhotos.clear();
    this.coachNotifications.clear();
    this.coachToday.clear();
    this.coachNotificationSettings.clear();
    this.coachClientTraining.clear();
    this.coachCalendar.clear();
    this.myCoachSessions.clear();
    this.coachResourceShares.clear();
    this.formHistory.clear();
    this.nextId = 1;
  }

  private updateStatus(id: number, status: SyncStatus): void {
    const entry = this.queue.find((e) => e.id === id);
    if (entry) entry.status = status;
  }

  // -- Home / Progress cache (M4 — 06-progress-goals) --
  private homeCache: Map<string, { payload: HomePayload; syncedAt: string }> =
    new Map();
  private streaksCache: Map<string, Streak[]> = new Map();
  private achievementsCache: Map<string, Achievement[]> = new Map();
  private habitCompletionsCache: Map<string, HabitCompletion[]> = new Map();

  getCachedHome(userId: string): HomePayload | null {
    return this.homeCache.get(userId)?.payload ?? null;
  }
  getHomeAge(userId: string): string | null {
    return this.homeCache.get(userId)?.syncedAt ?? null;
  }
  cacheHome(userId: string, payload: HomePayload): void {
    this.homeCache.set(userId, { payload, syncedAt: new Date().toISOString() });
  }
  invalidateHome(userId: string): void {
    this.homeCache.delete(userId);
  }

  // -- Goals cache (M16 — Athlete Training page) --
  private goalsCache: Map<string, { goals: Goal[]; syncedAt: string }> =
    new Map();
  getCachedGoals(userId: string): Goal[] | null {
    return this.goalsCache.get(userId)?.goals ?? null;
  }
  getGoalsAge(userId: string): string | null {
    return this.goalsCache.get(userId)?.syncedAt ?? null;
  }
  cacheGoals(userId: string, goals: Goal[]): void {
    this.goalsCache.set(userId, { goals, syncedAt: new Date().toISOString() });
  }
  invalidateGoals(userId: string): void {
    this.goalsCache.delete(userId);
  }

  // -- Coach Workout library cache (Workout Authoring v2, S3) --
  private coachWorkoutLibraryCache: Map<
    string,
    { workouts: Workout[]; syncedAt: string }
  > = new Map();
  getCachedCoachWorkoutLibrary(userId: string): Workout[] | null {
    return this.coachWorkoutLibraryCache.get(userId)?.workouts ?? null;
  }
  cacheCoachWorkoutLibrary(userId: string, workouts: Workout[]): void {
    this.coachWorkoutLibraryCache.set(userId, {
      workouts,
      syncedAt: new Date().toISOString(),
    });
  }

  getCachedStreaks(userId: string): Streak[] {
    return this.streaksCache.get(userId) ?? [];
  }
  cacheStreaks(userId: string, streaks: Streak[]): void {
    this.streaksCache.set(userId, streaks);
  }

  getCachedAchievements(userId: string): Achievement[] {
    return this.achievementsCache.get(userId) ?? [];
  }
  cacheAchievements(userId: string, achievements: Achievement[]): void {
    this.achievementsCache.set(userId, achievements);
  }

  private bodyTrendCache: Map<string, BodyTrendPoint[]> = new Map();
  getCachedBodyTrend(userId: string): BodyTrendPoint[] {
    return this.bodyTrendCache.get(userId) ?? [];
  }
  cacheBodyTrend(userId: string, series: BodyTrendPoint[]): void {
    this.bodyTrendCache.set(userId, [...series]);
  }

  private volumeStatsCache: Map<string, VolumeStats> = new Map();
  getCachedVolumeStats(userId: string): VolumeStats | null {
    return this.volumeStatsCache.get(userId) ?? null;
  }
  cacheVolumeStats(userId: string, stats: VolumeStats): void {
    this.volumeStatsCache.set(userId, stats);
  }

  getCachedHabitCompletions(
    userId: string,
    opts?: { goalId?: string; since?: string },
  ): HabitCompletion[] {
    let rows = this.habitCompletionsCache.get(userId) ?? [];
    if (opts?.goalId) rows = rows.filter((r) => r.goalId === opts.goalId);
    if (opts?.since) {
      rows = rows.filter((r) => dayOf(r) >= opts.since!);
    }
    return rows;
  }
  cacheHabitCompletions(userId: string, rows: HabitCompletion[]): void {
    this.habitCompletionsCache.set(userId, [...rows]);
  }
  upsertHabitCompletion(row: {
    id: string;
    userId: string;
    goalId: string;
    day: string;
    completedAt: string;
    value: number | null;
  }): void {
    const rows = this.habitCompletionsCache.get(row.userId) ?? [];
    const filtered = rows.filter(
      (r) => !(r.goalId === row.goalId && dayOf(r) === row.day),
    );
    filtered.push({
      id: row.id,
      userId: row.userId,
      goalId: row.goalId,
      completedAt: row.completedAt,
      localCompletedDate: row.day,
      value: row.value,
    });
    this.habitCompletionsCache.set(row.userId, filtered);
  }
  removeHabitCompletion(userId: string, goalId: string, day: string): void {
    const rows = this.habitCompletionsCache.get(userId) ?? [];
    this.habitCompletionsCache.set(
      userId,
      rows.filter((r) => !(r.goalId === goalId && dayOf(r) === day)),
    );
  }

  private habitConfigsCache: Map<string, HabitConfig[]> = new Map();
  getHabitConfigs(userId: string): HabitConfig[] {
    return this.habitConfigsCache.get(userId) ?? [];
  }
  cacheHabitConfigs(userId: string, configs: HabitConfig[]): void {
    this.habitConfigsCache.set(userId, [...configs]);
  }
  upsertHabitConfig(userId: string, config: HabitConfig): void {
    const rows = this.habitConfigsCache.get(userId) ?? [];
    const filtered = rows.filter((c) => c.category !== config.category);
    filtered.push(config);
    this.habitConfigsCache.set(userId, filtered);
  }
  removeHabitConfig(userId: string, category: string): void {
    const rows = this.habitConfigsCache.get(userId) ?? [];
    this.habitConfigsCache.set(
      userId,
      rows.filter((c) => c.category !== category),
    );
  }

  swapLocalHabitGoalId(localGoalId: string, serverGoalId: string): void {
    if (localGoalId === serverGoalId) return;

    // Re-key any cached completion rows written under the local goalId
    // (mirrors the SQLite adapter — scans every user's cache since the swap
    // is goalId-scoped, not user-scoped).
    for (const [userId, rows] of this.habitCompletionsCache) {
      const swapped = rows.map((r) =>
        r.goalId === localGoalId ? { ...r, goalId: serverGoalId } : r,
      );
      this.habitCompletionsCache.set(userId, swapped);
    }

    // Re-point any queued /habit-completions mutation still addressed to the
    // local goalId — the payload JSON AND (for DELETE) the query-string
    // endpoint. Only pending/failed rows, mirroring updateMutationPayload.
    for (const e of this.queue) {
      if (
        e.entityType !== "habit_completion" ||
        (e.status !== "pending" && e.status !== "failed")
      ) {
        continue;
      }
      let payload: { goalId?: string } | null = null;
      try {
        payload = JSON.parse(e.payload) as { goalId?: string };
      } catch {
        continue;
      }
      if (payload?.goalId !== localGoalId) continue;

      e.payload = JSON.stringify({ ...payload, goalId: serverGoalId });
      e.endpoint = e.endpoint.replace(
        `goalId=${encodeURIComponent(localGoalId)}`,
        `goalId=${encodeURIComponent(serverGoalId)}`,
      );
      if (e.entityId?.startsWith(`${localGoalId}:`)) {
        e.entityId = `${serverGoalId}${e.entityId.slice(localGoalId.length)}`;
      }
    }
  }

  // -- PER-129 (APP-C1): coach forms, send rules and Check-ins --
  private coachForms = new Map<string, CoachFormsLibrary>();
  private coachFormSchedules = new Map<string, FormSchedule[]>();
  private coachFormStats = new Map<string, CoachFormStats>();
  private coachClientForms = new Map<string, ClientForm[]>();
  private coachFormResponses = new Map<string, FormResponse[]>();
  private coachFormConflicts = new Map<string, CoachFormConflict[]>();

  private static copy<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
  }

  getCachedCoachForms(userId: string): CoachFormsLibrary | null {
    const hit = this.coachForms.get(userId);
    return hit ? InMemoryStorageAdapter.copy(hit) : null;
  }
  cacheCoachForms(userId: string, value: CoachFormsLibrary): void {
    this.coachForms.set(userId, InMemoryStorageAdapter.copy(value));
  }
  getCachedCoachFormSchedules(userId: string): FormSchedule[] | null {
    const hit = this.coachFormSchedules.get(userId);
    return hit ? InMemoryStorageAdapter.copy(hit) : null;
  }
  cacheCoachFormSchedules(userId: string, value: FormSchedule[]): void {
    this.coachFormSchedules.set(userId, InMemoryStorageAdapter.copy(value));
  }
  getCachedCoachFormStats(userId: string): CoachFormStats | null {
    const hit = this.coachFormStats.get(userId);
    return hit ? InMemoryStorageAdapter.copy(hit) : null;
  }
  cacheCoachFormStats(userId: string, value: CoachFormStats): void {
    this.coachFormStats.set(userId, InMemoryStorageAdapter.copy(value));
  }
  getCachedCoachClientForms(
    userId: string,
    clientId: string,
  ): ClientForm[] | null {
    const hit = this.coachClientForms.get(`${userId}|${clientId}`);
    return hit ? InMemoryStorageAdapter.copy(hit) : null;
  }
  cacheCoachClientForms(
    userId: string,
    clientId: string,
    value: ClientForm[],
  ): void {
    this.coachClientForms.set(
      `${userId}|${clientId}`,
      InMemoryStorageAdapter.copy(value),
    );
  }
  getCachedCoachFormResponses(
    userId: string,
    clientId: string,
  ): FormResponse[] | null {
    const hit = this.coachFormResponses.get(`${userId}|${clientId}`);
    return hit ? InMemoryStorageAdapter.copy(hit) : null;
  }
  cacheCoachFormResponses(
    userId: string,
    clientId: string,
    value: FormResponse[],
  ): void {
    this.coachFormResponses.set(
      `${userId}|${clientId}`,
      InMemoryStorageAdapter.copy(value),
    );
  }
  getCoachFormConflicts(userId: string): CoachFormConflict[] {
    return [...(this.coachFormConflicts.get(userId) ?? [])];
  }
  recordCoachFormConflict(userId: string, key: string): void {
    const rows = (this.coachFormConflicts.get(userId) ?? []).filter(
      (c) => c.key !== key,
    );
    rows.push({ key, at: new Date().toISOString() });
    this.coachFormConflicts.set(userId, rows);
  }
  clearCoachFormConflict(userId: string, key: string): void {
    this.coachFormConflicts.set(
      userId,
      (this.coachFormConflicts.get(userId) ?? []).filter((c) => c.key !== key),
    );
  }
  private swapCoachFormsQueueId(
    localId: string,
    serverId: string,
    payloadKey: "formId" | "scheduleId",
  ): void {
    for (const e of this.queue) {
      if (
        !(COACH_FORMS_QUEUE_ENTITIES as readonly string[]).includes(
          e.entityType,
        ) ||
        e.status === "completed"
      ) {
        continue;
      }
      const next = swapIdInQueueRow(e, localId, serverId, payloadKey);
      if (!next) continue;
      e.entityId = next.entityId;
      e.endpoint = next.endpoint;
      e.payload = next.payload;
    }
  }
  private swapCoachClientFormsId(
    userId: string,
    localId: string,
    serverId: string,
    kind: "form" | "schedule",
  ): void {
    for (const [key, forms] of this.coachClientForms) {
      if (!key.startsWith(`${userId}|`)) continue;
      const next = swapIdInClientForms(forms, localId, serverId, kind);
      if (next) this.coachClientForms.set(key, next);
    }
  }
  swapLocalCoachFormId(
    userId: string,
    localId: string,
    serverId: string,
  ): void {
    if (localId === serverId) return;
    const library = this.coachForms.get(userId);
    if (library?.forms.some((f) => f.id === localId)) {
      this.coachForms.set(userId, {
        ...library,
        forms: library.forms
          .filter((f) => f.id !== serverId)
          .map((f) => (f.id === localId ? { ...f, id: serverId } : f)),
      });
    }
    const schedules = this.coachFormSchedules.get(userId);
    if (schedules) {
      this.coachFormSchedules.set(
        userId,
        schedules.map((r) =>
          r.formId === localId ? { ...r, formId: serverId } : r,
        ),
      );
    }
    this.swapCoachClientFormsId(userId, localId, serverId, "form");
    this.swapCoachFormsQueueId(localId, serverId, "formId");
    this.remapCoachClientSetupRefs(localId, serverId);
  }
  swapLocalCoachFormScheduleId(
    userId: string,
    localId: string,
    serverId: string,
  ): void {
    if (localId === serverId) return;
    const schedules = this.coachFormSchedules.get(userId);
    if (schedules?.some((r) => r.id === localId)) {
      this.coachFormSchedules.set(
        userId,
        schedules
          .filter((r) => r.id !== serverId)
          .map((r) => (r.id === localId ? { ...r, id: serverId } : r)),
      );
    }
    this.swapCoachClientFormsId(userId, localId, serverId, "schedule");
    this.swapCoachFormsQueueId(localId, serverId, "scheduleId");
    this.remapCoachClientSetupRefs(localId, serverId);
  }
  /** Test-only: drop every PER-129 cache (clearAll calls it too). */
  clearCoachFormsForTest(): void {
    this.coachForms.clear();
    this.coachFormSchedules.clear();
    this.coachFormStats.clear();
    this.coachClientForms.clear();
    this.coachFormResponses.clear();
    this.coachFormConflicts.clear();
  }

  // -- PER-137 (APP-F1): progress photos --
  private progressPhotosCache: Map<string, ProgressPhotosCache> = new Map();
  private pendingProgressPhotos: Map<string, PendingProgressPhotoSet> =
    new Map();
  getCachedProgressPhotos(userId: string): ProgressPhotosCache | null {
    const value = this.progressPhotosCache.get(userId);
    return value
      ? (JSON.parse(JSON.stringify(value)) as ProgressPhotosCache)
      : null;
  }
  cacheProgressPhotos(userId: string, value: ProgressPhotosCache): void {
    this.progressPhotosCache.set(
      userId,
      JSON.parse(JSON.stringify(value)) as ProgressPhotosCache,
    );
  }
  getPendingProgressPhotoSets(userId: string): PendingProgressPhotoSet[] {
    return [...this.pendingProgressPhotos.values()]
      .filter((p) => p.userId === userId)
      .sort((a, b) =>
        a.createdAt === b.createdAt
          ? a.id.localeCompare(b.id)
          : a.createdAt.localeCompare(b.createdAt),
      )
      .map((p) => JSON.parse(JSON.stringify(p)) as PendingProgressPhotoSet);
  }
  getPendingProgressPhotoSet(id: string): PendingProgressPhotoSet | null {
    const value = this.pendingProgressPhotos.get(id);
    return value
      ? (JSON.parse(JSON.stringify(value)) as PendingProgressPhotoSet)
      : null;
  }
  savePendingProgressPhotoSet(value: PendingProgressPhotoSet): void {
    this.pendingProgressPhotos.set(
      value.id,
      JSON.parse(JSON.stringify(value)) as PendingProgressPhotoSet,
    );
  }
  deletePendingProgressPhotoSet(id: string): void {
    this.pendingProgressPhotos.delete(id);
  }

  // -- PER-139 (APP-G1): last time's weights in the set editor --

  getRecentSetRows(
    userId: string,
    exerciseIds: readonly string[],
  ): RecentSetEntry[] {
    const wanted = new Set(exerciseIds);
    return (this.recentSets.get(userId) ?? [])
      .filter((row) => wanted.has(row.exerciseId))
      .sort(
        (a, b) =>
          a.exerciseId.localeCompare(b.exerciseId) || a.setNumber - b.setNumber,
      )
      .map((row) => ({ ...row }));
  }

  // -- PER-143 (APP-I1): coach resources --

  private coachResourcesCache = new Map<string, string>();
  private coachClientResourcesCache = new Map<string, string>();
  private myResourcesCache = new Map<string, string>();
  getCachedCoachResources(userId: string): CoachResource[] | null {
    const raw = this.coachResourcesCache.get(userId);
    return raw ? (JSON.parse(raw) as CoachResource[]) : null;
  }
  cacheCoachResources(userId: string, value: CoachResource[]): void {
    this.coachResourcesCache.set(userId, JSON.stringify(value));
  }
  getCachedCoachClientResources(
    userId: string,
    clientId: string,
  ): ClientResource[] | null {
    const raw = this.coachClientResourcesCache.get(`${userId}|${clientId}`);
    return raw ? (JSON.parse(raw) as ClientResource[]) : null;
  }
  cacheCoachClientResources(
    userId: string,
    clientId: string,
    value: ClientResource[],
  ): void {
    this.coachClientResourcesCache.set(
      `${userId}|${clientId}`,
      JSON.stringify(value),
    );
  }
  getAllCachedCoachClientResources(
    userId: string,
  ): { clientId: string; value: ClientResource[] }[] {
    return [...this.coachClientResourcesCache.entries()]
      .filter(([key]) => key.startsWith(`${userId}|`))
      .map(([key, raw]) => ({
        clientId: key.slice(userId.length + 1),
        value: JSON.parse(raw) as ClientResource[],
      }));
  }
  getCachedMyResources(userId: string): AthleteResource[] | null {
    const raw = this.myResourcesCache.get(userId);
    return raw ? (JSON.parse(raw) as AthleteResource[]) : null;
  }
  cacheMyResources(userId: string, value: AthleteResource[]): void {
    this.myResourcesCache.set(userId, JSON.stringify(value));
  }
  /** Test-only: drop the PER-143 caches. */
  clearCoachResourcesForTest(): void {
    this.coachResourcesCache.clear();
    this.coachClientResourcesCache.clear();
    this.myResourcesCache.clear();
  }

  // -- PER-125 (APP-A2): invited clients and C3.9 settings --
  private coachClientProfiles: Map<string, CachedClientProfile> = new Map();
  private coachClientSettings: Map<string, CachedClientSettings> = new Map();
  getCachedCoachClientProfiles(userId: string): CachedClientProfile[] {
    return [...this.coachClientProfiles.entries()]
      .filter(([key]) => key.startsWith(`${userId}|`))
      .map(([, v]) => InMemoryStorageAdapter.copy(v));
  }
  getCachedCoachClientProfile(
    userId: string,
    profileId: string,
  ): CachedClientProfile | null {
    const hit = this.coachClientProfiles.get(`${userId}|${profileId}`);
    return hit ? InMemoryStorageAdapter.copy(hit) : null;
  }
  cacheCoachClientProfile(userId: string, profile: CachedClientProfile): void {
    this.coachClientProfiles.set(
      `${userId}|${profile.id}`,
      InMemoryStorageAdapter.copy(profile),
    );
    // The SQLite adapter's change listener fires on every write; mirror it
    // so screens re-read after an optimistic write, as on a phone.
    this.emitChange("cached_coach_client_profiles");
  }
  removeCachedCoachClientProfile(userId: string, profileId: string): void {
    this.coachClientProfiles.delete(`${userId}|${profileId}`);
    this.emitChange("cached_coach_client_profiles");
  }
  getCachedCoachClientSettings(
    userId: string,
    clientId: string,
  ): CachedClientSettings | null {
    const hit = this.coachClientSettings.get(`${userId}|${clientId}`);
    return hit ? InMemoryStorageAdapter.copy(hit) : null;
  }
  cacheCoachClientSettings(
    userId: string,
    clientId: string,
    value: CachedClientSettings,
  ): void {
    this.coachClientSettings.set(
      `${userId}|${clientId}`,
      InMemoryStorageAdapter.copy(value),
    );
    this.emitChange("cached_coach_client_settings");
  }
  swapLocalCoachClientProfileId(
    userId: string,
    localId: string,
    serverId: string,
  ): void {
    if (localId === serverId) return;
    const cached = this.getCachedCoachClientProfile(userId, localId);
    if (cached) {
      this.coachClientProfiles.delete(`${userId}|${localId}`);
      this.cacheCoachClientProfile(userId, {
        ...(this.getCachedCoachClientProfile(userId, serverId) ?? cached),
        id: serverId,
      });
    }
    this.swapCoachClientQueueRows(
      COACH_CLIENT_QUEUE_ENTITIES,
      localId,
      serverId,
    );
  }
  remapCoachClientSetupRefs(localId: string, serverId: string): void {
    if (localId === serverId) return;
    for (const [key, profile] of this.coachClientProfiles) {
      const json = JSON.stringify(profile);
      if (!json.includes(localId)) continue;
      this.coachClientProfiles.set(
        key,
        JSON.parse(swapText(json, localId, serverId)) as CachedClientProfile,
      );
    }
    this.swapCoachClientQueueRows(
      [COACH_CLIENT_SETUP_QUEUE_ENTITY],
      localId,
      serverId,
    );
  }
  private swapCoachClientQueueRows(
    entityTypes: readonly string[],
    localId: string,
    serverId: string,
  ): void {
    for (const e of this.queue) {
      if (!entityTypes.includes(e.entityType) || e.status === "completed") {
        continue;
      }
      const next = swapIdInRow(e, localId, serverId);
      if (!next) continue;
      e.entityId = next.entityId;
      e.endpoint = next.endpoint;
      e.payload = next.payload;
    }
  }

  // -- PER-138 (APP-F2): a client's progress photos, coach side --

  private coachClientPhotos = new Map<string, CoachClientPhotosCache>();

  getCachedCoachClientPhotos(
    userId: string,
    clientId: string,
  ): CoachClientPhotosCache | null {
    const hit = this.coachClientPhotos.get(`${userId}|${clientId}`);
    return hit
      ? (JSON.parse(JSON.stringify(hit)) as CoachClientPhotosCache)
      : null;
  }

  cacheCoachClientPhotos(
    userId: string,
    clientId: string,
    value: CoachClientPhotosCache,
  ): void {
    this.coachClientPhotos.set(
      `${userId}|${clientId}`,
      JSON.parse(JSON.stringify(value)) as CoachClientPhotosCache,
    );
  }

  clearCachedCoachClientPhotos(userId: string, clientId: string): void {
    this.coachClientPhotos.delete(`${userId}|${clientId}`);
  }

  // -- PER-131 (APP-C3 part 2): coach Notifications, Today and settings --

  private coachNotifications = new Map<string, CoachFeedPage>();
  private coachToday = new Map<string, CoachTodayPayload>();
  private coachNotificationSettings = new Map<
    string,
    CoachNotificationSettings
  >();

  getCachedCoachNotifications(userId: string): CoachFeedPage | null {
    const hit = this.coachNotifications.get(userId);
    return hit ? (JSON.parse(JSON.stringify(hit)) as CoachFeedPage) : null;
  }

  cacheCoachNotifications(userId: string, value: CoachFeedPage): void {
    this.coachNotifications.set(
      userId,
      JSON.parse(JSON.stringify(value)) as CoachFeedPage,
    );
  }

  getCachedCoachToday(userId: string): CoachTodayPayload | null {
    const hit = this.coachToday.get(userId);
    return hit ? (JSON.parse(JSON.stringify(hit)) as CoachTodayPayload) : null;
  }

  cacheCoachToday(userId: string, value: CoachTodayPayload): void {
    this.coachToday.set(
      userId,
      JSON.parse(JSON.stringify(value)) as CoachTodayPayload,
    );
  }

  getCachedCoachNotificationSettings(
    userId: string,
  ): CoachNotificationSettings | null {
    const hit = this.coachNotificationSettings.get(userId);
    return hit
      ? (JSON.parse(JSON.stringify(hit)) as CoachNotificationSettings)
      : null;
  }

  cacheCoachNotificationSettings(
    userId: string,
    value: CoachNotificationSettings,
  ): void {
    this.coachNotificationSettings.set(
      userId,
      JSON.parse(JSON.stringify(value)) as CoachNotificationSettings,
    );
  }

  // -- PER-142 (APP-H2): a client's training review, coach side --

  private coachClientTraining = new Map<string, CoachTrainingReview>();

  getCachedCoachClientTraining(
    userId: string,
    clientId: string,
  ): CoachTrainingReview | null {
    const hit = this.coachClientTraining.get(`${userId}|${clientId}`);
    return hit
      ? (JSON.parse(JSON.stringify(hit)) as CoachTrainingReview)
      : null;
  }

  cacheCoachClientTraining(
    userId: string,
    clientId: string,
    value: CoachTrainingReview,
  ): void {
    this.coachClientTraining.set(
      `${userId}|${clientId}`,
      JSON.parse(JSON.stringify(value)) as CoachTrainingReview,
    );
  }

  clearCachedCoachClientTraining(userId: string, clientId: string): void {
    this.coachClientTraining.delete(`${userId}|${clientId}`);
  }

  // -- PER-144 part 2 (APP-I2 on iPhone): calendar and bookings --
  private coachCalendar = new Map<string, CoachCalendarCache>();
  private myCoachSessions = new Map<string, MyCoachSessions>();

  getCachedCoachCalendar(userId: string): CoachCalendarCache | null {
    const hit = this.coachCalendar.get(userId);
    return hit ? (JSON.parse(JSON.stringify(hit)) as CoachCalendarCache) : null;
  }

  cacheCoachCalendar(userId: string, value: CoachCalendarCache): void {
    this.coachCalendar.set(
      userId,
      JSON.parse(JSON.stringify(value)) as CoachCalendarCache,
    );
  }

  getCachedMyCoachSessions(userId: string): MyCoachSessions | null {
    const hit = this.myCoachSessions.get(userId);
    return hit ? (JSON.parse(JSON.stringify(hit)) as MyCoachSessions) : null;
  }

  cacheMyCoachSessions(userId: string, value: MyCoachSessions): void {
    this.myCoachSessions.set(
      userId,
      JSON.parse(JSON.stringify(value)) as MyCoachSessions,
    );
  }

  // -- PER-155: Library → Resources "Shared with" --

  private coachResourceShares = new Map<string, string>();

  getCachedCoachResourceShares(userId: string): ResourceShares[] | null {
    const raw = this.coachResourceShares.get(userId);
    return raw ? (JSON.parse(raw) as ResourceShares[]) : null;
  }

  cacheCoachResourceShares(userId: string, value: ResourceShares[]): void {
    this.coachResourceShares.set(userId, JSON.stringify(value));
  }

  // -- PER-154 --

  private formHistory = new Map<string, AthleteFormHistory>();

  getCachedFormHistory(userId: string): AthleteFormHistory | null {
    const hit = this.formHistory.get(userId);
    return hit ? (JSON.parse(JSON.stringify(hit)) as AthleteFormHistory) : null;
  }

  cacheFormHistory(userId: string, value: AthleteFormHistory): void {
    this.formHistory.set(
      userId,
      JSON.parse(JSON.stringify(value)) as AthleteFormHistory,
    );
  }

  // -- PER-159: coach client Overview / Training sections --
  private coachTrainingWeeks = new Map<string, string>();
  private coachChanges = new Map<string, string>();

  getCachedCoachClientTrainingWeek(
    userId: string,
    clientId: string,
  ): CoachClientTrainingWeek | null {
    const hit = this.coachTrainingWeeks.get(`${userId}|${clientId}`);
    return hit ? (JSON.parse(hit) as CoachClientTrainingWeek) : null;
  }

  cacheCoachClientTrainingWeek(
    userId: string,
    clientId: string,
    value: CoachClientTrainingWeek,
  ): void {
    this.coachTrainingWeeks.set(`${userId}|${clientId}`, JSON.stringify(value));
  }

  getCachedCoachClientChanges(
    userId: string,
    clientId: string,
  ): CoachClientChanges | null {
    const hit = this.coachChanges.get(`${userId}|${clientId}`);
    return hit ? (JSON.parse(hit) as CoachClientChanges) : null;
  }

  cacheCoachClientChanges(
    userId: string,
    clientId: string,
    value: CoachClientChanges,
  ): void {
    this.coachChanges.set(`${userId}|${clientId}`, JSON.stringify(value));
  }

  clearCachedCoachClientTrainingWeek(userId: string, clientId: string): void {
    this.coachTrainingWeeks.delete(`${userId}|${clientId}`);
  }

  clearCachedCoachClientChanges(userId: string, clientId: string): void {
    this.coachChanges.delete(`${userId}|${clientId}`);
  }

  // -- PER-128: the coach's AI weekly summary --
  private coachWeeklySummaries = new Map<string, string>();

  getCachedCoachClientWeeklySummary(
    userId: string,
    clientId: string,
  ): CoachWeeklySummary | null {
    const hit = this.coachWeeklySummaries.get(`${userId}|${clientId}`);
    return hit ? (JSON.parse(hit) as CoachWeeklySummary) : null;
  }

  cacheCoachClientWeeklySummary(
    userId: string,
    clientId: string,
    value: CoachWeeklySummary,
  ): void {
    this.coachWeeklySummaries.set(
      `${userId}|${clientId}`,
      JSON.stringify(value),
    );
  }

  clearCachedCoachClientWeeklySummary(userId: string, clientId: string): void {
    this.coachWeeklySummaries.delete(`${userId}|${clientId}`);
  }

  // -- PER-216: coach iPhone You --

  private coachPractice = new Map<string, string>();

  getCachedCoachPractice(userId: string): CoachPractice | null {
    const hit = this.coachPractice.get(userId);
    return hit ? (JSON.parse(hit) as CoachPractice) : null;
  }

  cacheCoachPractice(userId: string, value: CoachPractice): void {
    this.coachPractice.set(userId, JSON.stringify(value));
  }

  // -- PER-246 --
  private translationConsents = new Map<string, string>();

  getCachedTranslationConsents(userId: string): TranslationConsent[] | null {
    const hit = this.translationConsents.get(userId);
    return hit ? (JSON.parse(hit) as TranslationConsent[]) : null;
  }

  cacheTranslationConsents(userId: string, value: TranslationConsent[]): void {
    this.translationConsents.set(userId, JSON.stringify(value));
    this.emitChange("cached_translation_consents");
  }
}

/**
 * Authoritative user-local day for a cached completion — mirrors the SQLite
 * adapter's `day` column. Prefer localCompletedDate; fall back to a UTC slice
 * only for rows that predate it.
 */
function dayOf(r: HabitCompletion): string {
  return r.localCompletedDate ?? r.completedAt.slice(0, 10);
}

function cloneSession(session: WorkoutSession): WorkoutSession {
  return {
    ...session,
    exercises: session.exercises.map((ex) => ({
      ...ex,
      sets: ex.sets.map((set) => ({ ...set })),
    })),
  };
}
