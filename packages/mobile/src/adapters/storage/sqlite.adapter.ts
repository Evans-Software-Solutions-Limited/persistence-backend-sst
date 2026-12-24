import * as SQLite from "expo-sqlite";
import type {
  CachedDashboard,
  DashboardPayload,
} from "@/domain/models/dashboard";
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
import { normalizePreferences } from "@/domain/models/notification-preferences";
import type { PersonalRecord, RecordType } from "@/domain/models/record";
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
import type { HabitConfig } from "@/domain/models/habit-config";
import type {
  ReferenceEntry,
  ReferenceList,
  ReferenceListKind,
} from "@/domain/models/reference-list";
import type {
  ExerciseSet,
  SessionExercise,
  SessionStatus,
  WorkoutSession,
} from "@/domain/models/session";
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
import { runSqliteMigrations } from "@/adapters/storage/sqliteMigrations";
import type {
  StoragePort,
  EnqueueMutationInput,
  RecentSetEntry,
  RecordResponseSummary,
  RecordResponseSummaryPR,
  RestTimerState,
  SyncQueueEntry,
  DeferKind,
  SyncStats,
} from "@/domain/ports/storage.port";
import type {
  EntitlementVerdict,
  SyncOperation,
  SyncStatus,
} from "@/domain/ports/sync.types";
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
} from "./coachFormsQueueSwap";
import {
  COACH_CLIENT_QUEUE_ENTITIES,
  COACH_CLIENT_SETUP_QUEUE_ENTITY,
  swapIdInRow,
  swapText,
} from "./coachClientProfilesSwap";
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

const DB_NAME = "persistence.db";

/**
 * Coalescing window for change-bus delivery, in ms.
 *
 * SQLite's update hook fires once per changed ROW, so a bulk write emits a
 * burst: `cacheExercises` upserts the whole ~2.3k-row library in one
 * transaction, and `refreshAllWorkouts` writes three list slices back to back.
 * Delivering per row would re-render every subscribed list thousands of times.
 * One frame's worth of coalescing turns a burst into a single notification
 * while still feeling instant to the user.
 *
 * A non-zero window matters because bursts are not always synchronous: a
 * command writes its optimistic row and enqueues its mutation as separate
 * statements, and the sync drain's `swapLocal*Id` touches several tables across
 * `await` boundaries. 16ms absorbs those without deferring the re-read into a
 * visible delay.
 */
const CHANGE_BUS_DEBOUNCE_MS = 16;

/**
 * Backoff schedule for a failed queue entry: `base * attempt²`, capped.
 *
 * 5s then 20s across the default 3-attempt budget. Small on purpose — these are
 * user-visible writes, and the common transient failure (a cold Lambda, a wifi
 * handoff) clears in seconds. The cap exists so a long-lived entry can't schedule
 * itself hours out and appear stuck.
 */
const SYNC_BACKOFF_BASE_SECONDS = 5;
const SYNC_BACKOFF_MAX_SECONDS = 300;

/**
 * Cached server payloads are disposable. A partial write or an older buggy
 * client must never make a root-mounted consumer crash before the user can
 * reach the app and refresh the cache.
 */
export function parseCachedWorkoutPayload(payload: string): Workout | null {
  try {
    return JSON.parse(payload) as Workout;
  } catch {
    return null;
  }
}

/**
 * `sync_queue` columns added after the table's original shape — the SINGLE source
 * of truth for all three places an install can arrive at that shape:
 *
 *   1. `CREATE TABLE IF NOT EXISTS sync_queue` — a FRESH install;
 *   2. the M10.6 `sync_queue_new` rebuild — an install predating the 6-value status
 *      CHECK, which copies an explicit column list into a new table and drops the
 *      old one;
 *   3. the PRAGMA-guarded `ALTER TABLE … ADD COLUMN` loop — an install already on
 *      the 6-value CHECK but predating a column. It MUST run after (2), which
 *      would otherwise drop whatever it added.
 *
 * All three interpolate or iterate this array, because they used to be three
 * hand-maintained copies and nothing could catch a divergence: reads are
 * `SELECT *` with `mapRow` defaulting each field, so only WRITES naming the column
 * (`enqueueMutation`'s explicit insert list, `markMutationDeferred`,
 * `markMutationDispatched`, `resetFailedEntries`) throw `no such column` — and only
 * on the install population whose branch was missed. This file is excluded from
 * `collectCoverageFrom` and the in-memory double has no schema, so no test executes
 * any of the three. Deriving them removes the failure mode rather than testing for
 * it.
 *
 * Column meanings:
 * - `idempotency_key` — client-generated, stamped once at enqueue and never
 *   rewritten. Sent as the `Idempotency-Key` header so an AMBIGUOUS failure (a
 *   timeout or reset after the server committed) can be retried without creating a
 *   second row. Only `POST /sessions/record` had an equivalent (`clientSessionId`);
 *   workout/exercise creates had none, so an ordinary retry duplicated them.
 * - `next_attempt_at` — earliest time this entry may be attempted again, NULL for
 *   "now". Backs exponential backoff; before it, retry cadence WAS drain cadence,
 *   so three foreground toggles during a server blip burnt the whole budget in
 *   seconds. NOTE: `getPendingMutations` deliberately does NOT filter on it — it
 *   answers "still retryable"; dueness is applied by the drain via `isMutationDue`.
 * - `defer_count` — postponements that did NOT charge the retry budget (offline, or
 *   an unresolvable reference catalogue). A CEILING, because deferral is free but
 *   must not be free forever: `getFailedExhaustedEntries` gates on
 *   `retry_count >= max_retries`, and it is the only source for the sync-failed
 *   banner and review screen, so an endlessly-deferred entry is invisible. Past
 *   `MAX_TRANSPORT_DEFERRALS` the drain charges the budget again.
 * - `dispatch_count` — requests actually SENT for this entry, incremented just
 *   before `fetch` and never reset by any path. It answers "could the server have
 *   seen this?", which must survive a user Retry, and is what stops edit-coalescing
 *   from replaying a create's idempotency key with a different body (the server
 *   returns the original row and the edit is silently lost).
 * - `defer_kind` — WHY the last deferral happened: `'transport'` (no answer
 *   received) or `'resolution'` (we declined to send, because a reference catalogue
 *   could not be resolved). Only the transport kind is informed by regaining
 *   connectivity, so it is the only kind whose ceiling a reconnect may re-arm.
 *   Without the distinction, an exercise naming a catalogue entry that does not yet
 *   exist had its counters zeroed on every reconnect and so could never reach the
 *   ceiling — invisible in every sync surface, forever. NULL when never deferred.
 */
export const ADDITIVE_SYNC_QUEUE_COLUMNS: readonly [string, string][] = [
  ["idempotency_key", "TEXT"],
  ["next_attempt_at", "TEXT"],
  ["defer_count", "INTEGER NOT NULL DEFAULT 0"],
  ["dispatch_count", "INTEGER NOT NULL DEFAULT 0"],
  ["defer_kind", "TEXT"],
];

/**
 * The additive columns as DDL fragment lines, indented to sit inside a
 * `CREATE TABLE` body. Trailing comma included — every call site has more columns
 * after it.
 */
export function indentSyncQueueDdl(spaces: number): string {
  const pad = " ".repeat(spaces);
  return ADDITIVE_SYNC_QUEUE_COLUMNS.map(
    ([column, type]) => `${pad}${column} ${type},`,
  ).join("\n");
}

/**
 * Mint the idempotency key stamped on a queue entry at enqueue time.
 *
 * Not a UUID because there is no crypto-random primitive in this layer, and it
 * does not need to be unguessable — only unique per logical mutation on one
 * device. `entityId` is the strongest component: it is the caller's own
 * `local-…` id, already unique per created row, so a retry of the same create
 * always presents the same key while two distinct creates never collide. The
 * timestamp + random suffix cover entries with no `entityId` (a preferences PUT,
 * say) and make same-millisecond collisions negligible.
 */
function newIdempotencyKey(entry: EnqueueMutationInput): string {
  const scope = entry.entityId ?? `${entry.entityType}:${entry.operation}`;
  const suffix = Math.random().toString(36).slice(2, 10);
  return `${scope}-${Date.now()}-${suffix}`;
}

type ChangeSubscriber = {
  tables: ReadonlySet<string>;
  onChange: (changed: ReadonlySet<string>) => void;
};

/**
 * Depth cap for the exercise-id rewrite walk. A workout payload nests
 * `{ exercises: [ { exerciseId } ] }` (depth 3) and a session record a little
 * deeper; 8 covers both with room to spare while bounding a pathological blob.
 */
const EXERCISE_ID_REWRITE_MAX_DEPTH = 8;

/**
 * Rewrite every `exerciseId` / `exercise_id` / `originalExerciseId` value equal
 * to `localId` anywhere inside a parsed JSON structure.
 *
 * Keyed on the FIELD NAME rather than replacing any matching string, so a
 * workout whose *own* id happens to collide with an exercise id (or a free-text
 * note that quotes one) is left alone. Returns a new structure plus whether
 * anything changed, so the caller can skip a pointless write — which also keeps
 * the change bus from firing for a no-op.
 */
function replaceExerciseIdDeep(
  value: unknown,
  localId: string,
  serverId: string,
  depth = 0,
): { value: unknown; changed: boolean } {
  if (depth > EXERCISE_ID_REWRITE_MAX_DEPTH) return { value, changed: false };

  if (Array.isArray(value)) {
    let changed = false;
    const next = value.map((item) => {
      const r = replaceExerciseIdDeep(item, localId, serverId, depth + 1);
      if (r.changed) changed = true;
      return r.value;
    });
    return { value: changed ? next : value, changed };
  }

  if (value !== null && typeof value === "object") {
    const source = value as Record<string, unknown>;
    let changed = false;
    const next: Record<string, unknown> = { ...source };
    for (const [key, item] of Object.entries(source)) {
      if (
        (key === "exerciseId" ||
          key === "exercise_id" ||
          key === "originalExerciseId" ||
          key === "original_exercise_id") &&
        item === localId
      ) {
        next[key] = serverId;
        changed = true;
        continue;
      }
      const r = replaceExerciseIdDeep(item, localId, serverId, depth + 1);
      if (r.changed) {
        next[key] = r.value;
        changed = true;
      }
    }
    return { value: changed ? next : value, changed };
  }

  return { value, changed: false };
}

/**
 * SQLite storage adapter implementing StoragePort.
 *
 * Manages the local database for offline-first support:
 * - Sync queue (pending mutations)
 * - Cached server data
 * - Sync metadata
 */
export class SQLiteStorageAdapter implements StoragePort {
  private db: SQLite.SQLiteDatabase | null = null;
  private _backendChanged = false;

  // -- Change bus (see StoragePort.subscribe) --
  private subscribers = new Set<ChangeSubscriber>();
  /** Tables written since the last delivery; drained on flush. */
  private pendingChangedTables = new Set<string>();
  private changeFlushTimer: ReturnType<typeof setTimeout> | null = null;
  private changeListener: { remove: () => void } | null = null;

  private getDb(): SQLite.SQLiteDatabase {
    if (!this.db) {
      // `enableChangeListener` registers SQLite's `sqlite3_update_hook` on the
      // connection so local writes can be observed (see
      // `StoragePort.subscribe`). It is a NATIVE option, but the native code
      // that implements it — `Events("onDatabaseChange")` + `addUpdateHook` in
      // expo-sqlite's SQLiteModule — is already compiled into the shipped
      // binary, so turning it on is a JS-only change that ships over-the-air.
      this.db = SQLite.openDatabaseSync(DB_NAME, {
        enableChangeListener: true,
      });
      this.db.execSync("PRAGMA journal_mode = WAL;");
      this.db.execSync("PRAGMA foreign_keys = ON;");
      this.attachChangeListener();
    }
    return this.db;
  }

  /**
   * Bridge expo-sqlite's per-row `onDatabaseChange` events onto the coalescing
   * bus. Attached once, on first `getDb()`, and never removed for the process
   * lifetime — the adapter is a singleton created in `AppProviders`.
   *
   * Wrapped defensively: if the native event is unavailable for any reason
   * (an older binary that predates `enableChangeListener`, a platform without
   * the update hook), the app must keep working with the pre-existing
   * hand-placed invalidation rather than fail to open its database. Reactivity
   * degrades; nothing breaks.
   */
  private attachChangeListener(): void {
    if (this.changeListener) return;
    try {
      this.changeListener = SQLite.addDatabaseChangeListener((event) => {
        // Only our own database. A second expo-sqlite consumer (expo's
        // kv-store, for instance) must not tick our subscribers.
        if (event.databaseFilePath && !event.databaseFilePath.includes(DB_NAME))
          return;
        if (!event.tableName) return;
        this.pendingChangedTables.add(event.tableName);
        this.scheduleChangeFlush();
      });
    } catch (err) {
      console.warn(
        "[storage] database change listener unavailable; falling back to explicit cache invalidation:",
        err,
      );
    }
  }

  private scheduleChangeFlush(): void {
    if (this.changeFlushTimer !== null) return;
    this.changeFlushTimer = setTimeout(() => {
      this.changeFlushTimer = null;
      this.flushChanges();
    }, CHANGE_BUS_DEBOUNCE_MS);
  }

  private flushChanges(): void {
    if (this.pendingChangedTables.size === 0) return;
    const changed: ReadonlySet<string> = new Set(this.pendingChangedTables);
    this.pendingChangedTables.clear();
    // Snapshot the subscriber list: a callback may unsubscribe (an unmounting
    // component) or subscribe mid-delivery, and mutating the live Set while
    // iterating it is exactly the class of bug that makes a listener fire
    // after unmount.
    for (const sub of [...this.subscribers]) {
      if (!this.subscribers.has(sub)) continue;
      let relevant = false;
      for (const table of changed) {
        if (sub.tables.has(table)) {
          relevant = true;
          break;
        }
      }
      if (!relevant) continue;
      try {
        sub.onChange(changed);
      } catch (err) {
        // One bad subscriber must not stop the others, and must never
        // propagate into whatever wrote to the database.
        console.error("[storage] change subscriber threw:", err);
      }
    }
  }

  subscribe(
    tables: readonly string[],
    onChange: (changed: ReadonlySet<string>) => void,
  ): () => void {
    if (tables.length === 0) return () => {};
    // Ensure the connection (and therefore the listener) exists even if this
    // subscriber runs before any read.
    this.getDb();
    const sub: ChangeSubscriber = { tables: new Set(tables), onChange };
    this.subscribers.add(sub);
    return () => {
      this.subscribers.delete(sub);
    };
  }

  async initialize(backendFingerprint?: string): Promise<void> {
    const db = this.getDb();

    // One-time pre-M2 → M2 migration for `cached_workouts` (legacy flat
    // id-keyed stash → (user_id, type) list slices). SCHEMA-GUARDED: a prior
    // build ran `DROP TABLE IF EXISTS cached_workouts` UNCONDITIONALLY in the
    // execSync block below, which wiped the workouts cache on EVERY cold launch
    // — so the Train + Home lists errored offline (the only cache without a
    // usable offline copy). Only drop when the legacy flat schema is actually
    // present (its CREATE lacks the composite PK); the new-schema table is left
    // intact so it persists across launches and offline reads work.
    const wkDef = db.getFirstSync(
      `SELECT sql FROM sqlite_master WHERE type='table' AND name='cached_workouts'`,
    ) as { sql: string } | null;
    if (wkDef !== null && !wkDef.sql.includes("PRIMARY KEY (user_id, type)")) {
      db.execSync(`DROP TABLE IF EXISTS cached_workouts;`);
    }

    db.execSync(`
      CREATE TABLE IF NOT EXISTS sync_queue (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        entity_type TEXT NOT NULL,
        entity_id TEXT,
        operation TEXT NOT NULL CHECK(operation IN ('create', 'update', 'delete')),
        payload TEXT NOT NULL,
        endpoint TEXT NOT NULL,
        method TEXT NOT NULL,
        -- M10.6: 'blocked_entitlement' added to the status set. Fresh
        -- installs land the extended CHECK directly; legacy installs
        -- (pre-M10.6) keep the four-value CHECK until the table-rebuild
        -- migration block below runs at initialize() — it uses SQLite's
        -- documented ALTER-emulation pattern (CREATE new + INSERT
        -- SELECT + DROP + RENAME, all in a transaction) to relax the
        -- CHECK in place. Post-rebuild, every install converges on this
        -- shape and markMutationBlocked has no fallback path to worry
        -- about.
        status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'in_flight', 'failed', 'completed', 'blocked_entitlement', 'permanently_failed')),
        retry_count INTEGER NOT NULL DEFAULT 0,
        max_retries INTEGER NOT NULL DEFAULT 3,
        error_message TEXT,
        -- M10.6: JSON-serialised EntitlementVerdict. Populated alongside
        -- status='blocked_entitlement'; cleared on unblock. JSON column
        -- (not a sibling table) keeps the migration trivial and the read
        -- path single-query — verdict cardinality is 1:1 with the entry.
        entitlement_verdict TEXT,
${indentSyncQueueDdl(8)}
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      -- M10.6 migration for legacy installs (pre-M10.6 schema with the
      -- 4-value CHECK) runs as a table rebuild in JS immediately after
      -- this execSync block — see the sqlite_master inspection +
      -- withTransactionSync block. Post-rebuild, every install
      -- converges on this exact schema.

      -- Pre-M2 the table was a flat keyed-by-id stash; M2 replaced it with a
      -- (user_id, type)-keyed cache of full list slices. The one-time drop of
      -- the legacy schema is SCHEMA-GUARDED in JS above (it previously ran
      -- unconditionally HERE, wiping the cache on every launch → workouts
      -- errored offline). CREATE IF NOT EXISTS preserves the populated table
      -- across launches so offline reads work.
      CREATE TABLE IF NOT EXISTS cached_workouts (
        user_id TEXT NOT NULL,
        type TEXT NOT NULL CHECK(type IN ('mine', 'assigned', 'default')),
        payload TEXT NOT NULL,
        quota TEXT,
        synced_at TEXT NOT NULL,
        PRIMARY KEY (user_id, type)
      );

      CREATE TABLE IF NOT EXISTS cached_workout_detail (
        user_id TEXT NOT NULL,
        workout_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL,
        PRIMARY KEY (user_id, workout_id)
      );

      -- Workout Authoring v2 (S2): per-workout completed-session history for
      -- the detail hero. New table → CREATE IF NOT EXISTS in initialize() is
      -- safe for both fresh + existing installs (no ALTER, no migration).
      CREATE TABLE IF NOT EXISTS cached_workout_history (
        user_id TEXT NOT NULL,
        workout_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL,
        PRIMARY KEY (user_id, workout_id)
      );

      CREATE TABLE IF NOT EXISTS cached_exercises (
        id TEXT PRIMARY KEY,
        data TEXT NOT NULL,
        synced_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      -- M3: drops the pre-M3 single-blob placeholder. No production data
      -- to migrate (mobile is pre-launch). See EXECUTION_PLAN.md § 1.
      DROP TABLE IF EXISTS active_session;

      -- M3: active session — normalized 3-table layout matching the wire
      -- shape. Single-active-session invariant per user (enforced via
      -- the (user_id, status) index + status='in_progress' filter).
      -- rest_timer_* columns are dead until commit 5 wires up the hook;
      -- the schema is shipped here so commit 5 doesn't need an ALTER.
      CREATE TABLE IF NOT EXISTS active_sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        workout_id TEXT,
        template_variation_kind TEXT,
        name TEXT NOT NULL,
        status TEXT NOT NULL,
        started_at TEXT NOT NULL,
        completed_at TEXT,
        activity_environment TEXT,
        location_name TEXT,
        retrospective_completed_at TEXT,
        retrospective_duration_seconds INTEGER,
        notes TEXT,
        rest_timer_started_at TEXT,
        rest_timer_total_seconds INTEGER,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        -- M18 Start-live: coach on-behalf client, persisted here (the existence
        -- authority) so a force-quit → rehydrate recovers it. NULL for a normal
        -- athlete session. Idempotent ALTER below backfills existing installs.
        client_id TEXT,
        client_name TEXT,
        client_initials TEXT
      );
      CREATE INDEX IF NOT EXISTS active_sessions_user_status
        ON active_sessions(user_id, status);

      CREATE TABLE IF NOT EXISTS session_exercises (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES active_sessions(id) ON DELETE CASCADE,
        exercise_id TEXT NOT NULL,
        exercise_name TEXT NOT NULL,
        exercise_category TEXT,
        sort_order INTEGER NOT NULL,
        superset_group INTEGER,
        is_substituted INTEGER NOT NULL DEFAULT 0,
        original_exercise_id TEXT,
        notes TEXT
      );
      CREATE INDEX IF NOT EXISTS session_exercises_session
        ON session_exercises(session_id, sort_order);

      CREATE TABLE IF NOT EXISTS exercise_sets (
        id TEXT PRIMARY KEY,
        session_exercise_id TEXT NOT NULL REFERENCES session_exercises(id) ON DELETE CASCADE,
        set_number INTEGER NOT NULL,
        weight_kg REAL,
        reps INTEGER,
        rpe INTEGER,
        duration_seconds INTEGER,
        distance_meters REAL,
        is_completed INTEGER NOT NULL DEFAULT 0,
        completed_at TEXT
      );
      CREATE INDEX IF NOT EXISTS exercise_sets_session_exercise
        ON exercise_sets(session_exercise_id, set_number);

      CREATE TABLE IF NOT EXISTS personal_records (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        exercise_id TEXT NOT NULL,
        exercise_name TEXT NOT NULL,
        record_type TEXT NOT NULL,
        value REAL NOT NULL,
        session_id TEXT,
        set_id TEXT,
        achieved_at TEXT NOT NULL,
        UNIQUE(user_id, exercise_id, record_type)
      );
      CREATE INDEX IF NOT EXISTS personal_records_user_exercise
        ON personal_records(user_id, exercise_id);

      -- M3 (1A.4): cross-session "Previous" hint cache. Mirrors legacy
      -- user_history.recent_sets — each row is the user's most recent
      -- (weightKg, reps) for a given exercise + setNumber. Upserted
      -- by completeSessionCommand on flip-to-completed. Read by the
      -- active-session container to populate per-set Previous chips.
      CREATE TABLE IF NOT EXISTS recent_sets (
        user_id TEXT NOT NULL,
        exercise_id TEXT NOT NULL,
        set_number INTEGER NOT NULL,
        weight_kg REAL NOT NULL,
        reps INTEGER NOT NULL,
        recorded_at TEXT NOT NULL,
        PRIMARY KEY (user_id, exercise_id, set_number)
      );
      CREATE INDEX IF NOT EXISTS idx_recent_sets_user_exercise
        ON recent_sets (user_id, exercise_id);

      CREATE TABLE IF NOT EXISTS sync_metadata (
        entity_type TEXT PRIMARY KEY,
        last_synced_at TEXT NOT NULL,
        sync_version INTEGER NOT NULL DEFAULT 0
      );

      -- M0: reference-list cache. Each row holds one catalog
      -- (muscle_groups / equipment / categories). Entries is a
      -- JSON-serialised ReferenceEntry[].
      CREATE TABLE IF NOT EXISTS reference_lists (
        kind TEXT PRIMARY KEY,
        entries TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );

      -- M1: dashboard cache. One row per user; payload is the full
      -- JSON-serialised DashboardPayload. 5-minute TTL (see
      -- DASHBOARD_STALE_AFTER_MS) is enforced by the query layer,
      -- not the storage adapter.
      CREATE TABLE IF NOT EXISTS cached_dashboard (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );

      -- M6: profile-page cache. One row per user; payload is the
      -- full JSON-serialised ProfilePageData. 5-minute TTL
      -- (PROFILE_PAGE_STALE_AFTER_MS) enforced by the query layer.
      CREATE TABLE IF NOT EXISTS cached_profile_page (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS cached_onboarding (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );

      -- 10-trainer-features: Coach You overview cache. One row per
      -- trainer userId; payload is the full JSON-serialised CoachOverview.
      -- Same shape as cached_dashboard; staleness enforced by the hook.
      CREATE TABLE IF NOT EXISTS cached_coach_overview (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );

      -- M8 Coach Phase 5: Client Detail aggregate cache. One row per
      -- (trainer userId, clientId); payload is the full JSON-serialised
      -- ClientDetail. Keyed by BOTH ids so a coach browsing many clients keeps
      -- per-client slots and no coach's cache bleeds into another's. Staleness
      -- enforced by the hook.
      CREATE TABLE IF NOT EXISTS cached_client_detail (
        user_id TEXT NOT NULL,
        client_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL,
        PRIMARY KEY (user_id, client_id)
      );

      -- 10-trainer-features: Clients roster cache. One row per trainer
      -- userId; payload is the full JSON-serialised TrainerClient[].
      -- Same shape as cached_coach_overview; staleness enforced by the hook.
      CREATE TABLE IF NOT EXISTS cached_trainer_clients (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );

      -- 19-programs (Phase 9 mobile — coach F1): Programmes list cache. One
      -- row per trainer userId; payload is the full JSON-serialised
      -- ProgramSummary[]. Same shape as cached_trainer_clients; staleness
      -- enforced by the hook. Programme DETAIL is never cached (live fetch).
      CREATE TABLE IF NOT EXISTS cached_programs (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );

      -- M3 Phase 3b: cached server response from POST /sessions/record.
      -- Drives the Summary screen's switch from local prediction
      -- (calculateSummary + detectPersonalRecords) to server-truth
      -- (PRs with previousValue + workoutsThisMonth) once the
      -- sync worker drains the queue. Single row per user
      -- (single-active-session invariant); cleared by clearActiveSession.
      -- Payload is the full JSON-serialised RecordResponseSummary.
      CREATE TABLE IF NOT EXISTS record_responses (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        cached_at TEXT NOT NULL
      );

      -- 09: notifications cache (100-row LRU). Not user-scoped — the
      -- cache is wiped on sign-out via clearAll, so at most one user's
      -- rows live here at a time. Matches design.md § SQLite cache
      -- schema (deep_link + data_json carried for offline deep-link
      -- dispatch; related_entity_* added so 09.6 can derive a route when
      -- data.deepLink is absent). read_at null = unread.
      CREATE TABLE IF NOT EXISTS cached_notifications (
        id                  TEXT PRIMARY KEY,
        type                TEXT NOT NULL,
        title               TEXT NOT NULL,
        body                TEXT NOT NULL,
        deep_link           TEXT,
        data_json           TEXT NOT NULL,
        related_entity_type TEXT,
        related_entity_id   TEXT,
        read_at             TEXT,
        created_at          TEXT NOT NULL
      );

      -- PER-242: notifications the user removed, with the created_at they saw.
      -- The row with id '*' is "Clear all". Wiped on sign-out like the cache.
      CREATE TABLE IF NOT EXISTS removed_notifications (
        id      TEXT PRIMARY KEY,
        seen_at TEXT NOT NULL
      );

      -- 09: per-type notification opt-in map for offline reads + optimistic
      -- toggles. Single row (id = 1); prefs_json is the JSON-serialised
      -- NotificationPreferences. Reset to the server's merged column when
      -- the sync queue flushes the POST.
      CREATE TABLE IF NOT EXISTS cached_notification_preferences (
        id         INTEGER PRIMARY KEY CHECK (id = 1),
        prefs_json TEXT NOT NULL,
        synced_at  TEXT NOT NULL
      );

      -- M4 (06-progress-goals): per-user JSON-blob slots, same shape as
      -- cached_dashboard. 5-min TTL enforced by the query/hook layer.
      CREATE TABLE IF NOT EXISTS cached_home (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS cached_goals (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );
      -- Workout Authoring v2 (S3): coach Workout-library list (all authored,
      -- UNFILTERED) — a dedicated slot separate from the owner-visible-filtered
      -- cached_workouts mine slice. New table, CREATE IF NOT EXISTS is safe
      -- for fresh + existing installs.
      CREATE TABLE IF NOT EXISTS cached_coach_workout_library (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );
      -- PER-141: the phone's training log of finished workouts (You page,
      -- History, Recap). One row per session; payload is the WorkoutSession.
      CREATE TABLE IF NOT EXISTS training_log (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        started_at TEXT NOT NULL,
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_training_log_user_started
        ON training_log(user_id, started_at);
      -- local-… → server id for workouts already synced (see
      -- linkTrainingLogSessionId).
      CREATE TABLE IF NOT EXISTS training_log_ids (
        local_id TEXT PRIMARY KEY,
        server_id TEXT NOT NULL
      );
      -- Each workout's own personal records, keyed by the id its record
      -- response named (local or server); see getTrainingLogRecords.
      CREATE TABLE IF NOT EXISTS training_log_records (
        session_id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        payload TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS training_log_since (
        user_id TEXT PRIMARY KEY,
        since TEXT NOT NULL
      );
      -- PER-113: BE-H1 answers for ranges the training log doesn't hold,
      -- keyed by what they cover (see getCachedYouRemote).
      CREATE TABLE IF NOT EXISTS cached_you_remote (
        user_id TEXT NOT NULL,
        key TEXT NOT NULL,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL,
        PRIMARY KEY (user_id, key)
      );
      CREATE TABLE IF NOT EXISTS cached_streaks (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS cached_achievements (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS cached_body_trend (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS cached_volume_stats (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );

      -- M4: row-level habit-completion cache. \`day\` is the user-local
      -- YYYY-MM-DD (computed by the optimistic writer) so deriveStreak can
      -- walk back by day without re-bucketing timestamps. One row per
      -- (user, goal, day) — the unique index makes the optimistic toggle
      -- idempotent and the sync replay safe.
      CREATE TABLE IF NOT EXISTS cached_habit_completions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        goal_id TEXT NOT NULL,
        day TEXT NOT NULL,
        completed_at TEXT NOT NULL,
        value REAL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_habit_completions_user_goal_day
        ON cached_habit_completions(user_id, goal_id, day);

      -- 18-habit-setup: habit-config cache (design.md § 8). One row per
      -- (user, category) — the unique key makes the optimistic enable/edit
      -- idempotent and means a habit configured offline (goalId = local-…)
      -- de-dupes on category the moment the drain swaps in the server row.
      -- The whole HabitConfig is stored as a JSON payload (small, read-whole).
      CREATE TABLE IF NOT EXISTS cached_habit_configs (
        user_id TEXT NOT NULL,
        category TEXT NOT NULL,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL,
        PRIMARY KEY (user_id, category)
      );

      -- M9 (13-nutrition-tracking / Fuel). The day aggregate is the Fuel
      -- screen's primary read — keyed by (user_id, date) so each day rolls
      -- over independently at user-local midnight. 5-min TTL enforced by the
      -- hook layer; after an optimistic write the hook recomputes + rewrites
      -- this row so the ring updates without a round-trip.
      CREATE TABLE IF NOT EXISTS cached_fuel_today (
        user_id TEXT NOT NULL,
        date TEXT NOT NULL,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL,
        PRIMARY KEY (user_id, date)
      );
      -- Resolved foods for the OFFLINE barcode fallback (design.md § Offline
      -- behaviour). Keyed by id; barcode is indexed for the scan lookup. Not
      -- user-scoped (foods are shared library rows); wiped on sign-out.
      CREATE TABLE IF NOT EXISTS cached_foods (
        id TEXT PRIMARY KEY,
        barcode TEXT,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_cached_foods_barcode ON cached_foods(barcode);
      -- Recipe list + detail. One row per (user_id, id); the detail upsert
      -- overwrites the list row with the fuller (ingredient-bearing) payload.
      CREATE TABLE IF NOT EXISTS cached_recipes (
        user_id TEXT NOT NULL,
        id TEXT NOT NULL,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL,
        PRIMARY KEY (user_id, id)
      );
      -- Saved meal presets, one row per (user_id, id).
      CREATE TABLE IF NOT EXISTS cached_meals (
        user_id TEXT NOT NULL,
        id TEXT NOT NULL,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL,
        PRIMARY KEY (user_id, id)
      );
      -- Current daily target (single small row per user).
      CREATE TABLE IF NOT EXISTS cached_nutrition_target (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );
      -- Mealprint food preferences (spec-26 AC 1.3): one small row per user,
      -- read synchronously by the Fuel entry card so it needs no network on a
      -- cold launch. The CREATE TABLE IF NOT EXISTS above covers upgrading
      -- installs too, because this is a new TABLE rather than a new column --
      -- no explicit ALTER is needed (contrast active_sessions below).
      CREATE TABLE IF NOT EXISTS cached_mealprint_preferences (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );
      -- Mealprint ACCEPTED day plans (spec-26 Phase 2, AC 5.1/5.3): the ACTIVE
      -- plan for a given day, one row per (user_id, plan_date) - mirrors
      -- cached_fuel_today's composite key. Accept/log/replace/re-date all
      -- write through here; archive/delete remove the row for that date.
      CREATE TABLE IF NOT EXISTS cached_meal_plans (
        user_id TEXT NOT NULL,
        plan_date TEXT NOT NULL,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL,
        PRIMARY KEY (user_id, plan_date)
      );
      -- PER-126: the athlete's coaches (GET /users/me/coaching), one JSON
      -- payload per user. Feeds the Coach tab and You → Coaching offline.
      CREATE TABLE IF NOT EXISTS cached_my_coaches (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );
      -- PER-132 Your meals (Design D N1b): one list per user. A new TABLE, so
      -- CREATE TABLE IF NOT EXISTS covers upgrading installs too.
      CREATE TABLE IF NOT EXISTS cached_user_meals (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );
      -- PER-133 list meal plans (Design D): one plans payload and one
      -- shopping list (with this phone's ticks) per user. New TABLES, so
      -- CREATE TABLE IF NOT EXISTS covers upgrading installs too.
      CREATE TABLE IF NOT EXISTS cached_nutrition_plans (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS cached_plans_shopping (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );
      -- PER-129 coach forms (C10) and Check-ins (C3.3). New TABLEs, so
      -- CREATE TABLE IF NOT EXISTS covers upgrading installs too.
      CREATE TABLE IF NOT EXISTS cached_coach_forms (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS cached_coach_form_schedules (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS cached_coach_form_stats (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS cached_coach_client_forms (
        user_id TEXT NOT NULL,
        client_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL,
        PRIMARY KEY (user_id, client_id)
      );
      CREATE TABLE IF NOT EXISTS cached_coach_form_responses (
        user_id TEXT NOT NULL,
        client_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL,
        PRIMARY KEY (user_id, client_id)
      );
      CREATE TABLE IF NOT EXISTS coach_form_conflicts (
        user_id TEXT NOT NULL,
        entity_key TEXT NOT NULL,
        at TEXT NOT NULL,
        PRIMARY KEY (user_id, entity_key)
      );
      -- PER-137 progress photos: the gallery (one payload per user) and the
      -- sets saved on this phone that haven't uploaded yet (the upload step's
      -- own queue; files don't fit the JSON sync_queue). New TABLEs, so
      -- CREATE TABLE IF NOT EXISTS covers upgrading installs too.
      CREATE TABLE IF NOT EXISTS cached_progress_photos (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS pending_progress_photos (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      -- PER-130 the athlete's due forms (with questions, for offline
      -- fill-in) and each request's draft / send state on this phone.
      -- New TABLEs, so CREATE TABLE IF NOT EXISTS covers upgrades too.
      CREATE TABLE IF NOT EXISTS cached_form_requests (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS form_request_local (
        user_id TEXT NOT NULL,
        request_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_id, request_id)
      );
      -- PER-143 coach resources: the coach's library, each client's
      -- Resources tab and the athlete's resources. New TABLEs, so CREATE
      -- TABLE IF NOT EXISTS covers upgrading installs too.
      CREATE TABLE IF NOT EXISTS cached_coach_resources (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS cached_coach_client_resources (
        user_id TEXT NOT NULL,
        client_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL,
        PRIMARY KEY (user_id, client_id)
      );
      CREATE TABLE IF NOT EXISTS cached_my_resources (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );
      -- PER-125 the coach's invited clients (profile + set-up + code, one
      -- row per profile) and C3.9 settings (one row per client). New
      -- TABLEs, so CREATE TABLE IF NOT EXISTS covers upgrading installs too.
      CREATE TABLE IF NOT EXISTS cached_coach_client_profiles (
        user_id TEXT NOT NULL,
        profile_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL,
        PRIMARY KEY (user_id, profile_id)
      );
      CREATE TABLE IF NOT EXISTS cached_coach_client_settings (
        user_id TEXT NOT NULL,
        client_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL,
        PRIMARY KEY (user_id, client_id)
      );
      -- PER-138 a client's progress photos, coach side (C3.4): the list
      -- with its view links, per coach and client. Images are cached by
      -- photo id by expo-image. New TABLE, so CREATE TABLE IF NOT EXISTS
      -- covers upgrading installs too.
      CREATE TABLE IF NOT EXISTS cached_coach_client_photos (
        user_id TEXT NOT NULL,
        client_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL,
        PRIMARY KEY (user_id, client_id)
      );
      -- PER-136 coach-client messages: threads, each thread's last 100
      -- messages, and the outbox of messages written offline (with their
      -- client-made message ids). New TABLEs, so CREATE TABLE IF NOT EXISTS
      -- covers upgrades too.
      CREATE TABLE IF NOT EXISTS cached_chat_threads (
        user_id TEXT NOT NULL,
        channel_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL,
        PRIMARY KEY (user_id, channel_id)
      );
      CREATE TABLE IF NOT EXISTS cached_chat_messages (
        user_id TEXT NOT NULL,
        channel_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL,
        PRIMARY KEY (user_id, channel_id)
      );
      CREATE TABLE IF NOT EXISTS chat_outbox (
        user_id TEXT NOT NULL,
        id TEXT NOT NULL,
        channel_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (user_id, id)
      );
      -- PER-131 coach Notifications (the latest 200 events), Today and C6
      -- notification settings, one payload per coach. New TABLEs, so
      -- CREATE TABLE IF NOT EXISTS covers upgrading installs too.
      CREATE TABLE IF NOT EXISTS cached_coach_notifications (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS cached_coach_today (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS cached_coach_notification_settings (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );
      -- PER-142 a client's training review, coach side (C3, C3.1, C8):
      -- Worked, Strength over 4 weeks and PRs hit, per coach and client.
      -- New TABLE, so CREATE TABLE IF NOT EXISTS covers upgrades too.
      CREATE TABLE IF NOT EXISTS cached_coach_client_training (
        user_id TEXT NOT NULL,
        client_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL,
        PRIMARY KEY (user_id, client_id)
      );
      -- PER-144 the coach's calendar (visible week ± 2 weeks) and the
      -- athlete's upcoming coach sessions, one payload per user. New
      -- TABLEs, so CREATE TABLE IF NOT EXISTS covers upgrading installs.
      CREATE TABLE IF NOT EXISTS cached_coach_calendar (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS cached_my_coach_sessions (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );
      -- PER-155 Library → Resources "Shared with": who has each of the
      -- coach's resources, one row per coach. New TABLE, so CREATE TABLE
      -- IF NOT EXISTS covers upgrading installs too.
      CREATE TABLE IF NOT EXISTS cached_coach_resource_shares (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );
      -- PER-154 the athlete's past forms ("Done and missed"): completed
      -- responses, missed and paused forms, one JSON row per user.
      CREATE TABLE IF NOT EXISTS cached_form_history (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );
      -- PER-159 a client's last 7 days of training and this coach's changes
      -- to it (C3 / C3.1), per coach and client. New TABLEs, so CREATE
      -- TABLE IF NOT EXISTS covers upgrading installs too.
      CREATE TABLE IF NOT EXISTS cached_coach_client_training_week (
        user_id TEXT NOT NULL,
        client_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL,
        PRIMARY KEY (user_id, client_id)
      );
      CREATE TABLE IF NOT EXISTS cached_coach_client_changes (
        user_id TEXT NOT NULL,
        client_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL,
        PRIMARY KEY (user_id, client_id)
      );
      -- PER-128 the coach's AI weekly summary for a client, per coach and
      -- client, so it shows offline. New TABLE, so CREATE TABLE IF NOT
      -- EXISTS covers upgrading installs too.
      CREATE TABLE IF NOT EXISTS cached_coach_client_weekly_summary (
        user_id TEXT NOT NULL,
        client_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL,
        PRIMARY KEY (user_id, client_id)
      );
      -- PER-216 the coach's practice numbers for Coach You, one payload per
      -- coach. New TABLE, so CREATE TABLE IF NOT EXISTS covers upgrades too.
      CREATE TABLE IF NOT EXISTS cached_coach_practice (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );

      -- PER-246 where translation stands with each coach or client, one
      -- payload per person. New TABLE, so this covers upgrades too.
      CREATE TABLE IF NOT EXISTS cached_translation_consents (
        user_id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        synced_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_sync_queue_status ON sync_queue(status, created_at);
      CREATE INDEX IF NOT EXISTS idx_cached_exercises_synced_at ON cached_exercises(synced_at);
      CREATE INDEX IF NOT EXISTS idx_cached_notifications_created ON cached_notifications(created_at DESC);
    `);

    // M18 Start-live migration: backfill the coach on-behalf columns on
    // `active_sessions` for installs created before this milestone. The
    // CREATE TABLE IF NOT EXISTS above is a no-op on an existing table, so
    // additive columns need an explicit ALTER. Idempotent — only adds a
    // column when PRAGMA table_info shows it missing.
    const activeSessionColumns = db.getAllSync(
      `PRAGMA table_info(active_sessions)`,
    ) as { name: string }[];
    const existingNames = new Set(activeSessionColumns.map((c) => c.name));
    for (const col of [
      "client_id",
      "client_name",
      "client_initials",
      "template_variation_kind",
      "activity_environment",
      "location_name",
      "retrospective_completed_at",
    ]) {
      if (!existingNames.has(col)) {
        db.execSync(`ALTER TABLE active_sessions ADD COLUMN ${col} TEXT`);
      }
    }
    if (!existingNames.has("retrospective_duration_seconds")) {
      db.execSync(
        "ALTER TABLE active_sessions ADD COLUMN retrospective_duration_seconds INTEGER",
      );
    }
    const sessionExerciseColumns = db.getAllSync(
      `PRAGMA table_info(session_exercises)`,
    ) as { name: string }[];
    if (
      !sessionExerciseColumns.some(
        (column) => column.name === "exercise_category",
      )
    ) {
      db.execSync(
        "ALTER TABLE session_exercises ADD COLUMN exercise_category TEXT",
      );
    }
    db.execSync(`
      UPDATE session_exercises
      SET exercise_category = (
        SELECT json_extract(cached_exercises.data, '$.category')
        FROM cached_exercises
        WHERE cached_exercises.id = session_exercises.exercise_id
          AND json_valid(cached_exercises.data)
      )
      WHERE exercise_category IS NULL
        AND EXISTS (
          SELECT 1
          FROM cached_exercises
          WHERE cached_exercises.id = session_exercises.exercise_id
            AND json_valid(cached_exercises.data)
            AND json_extract(cached_exercises.data, '$.category') IS NOT NULL
        )
    `);
    // Sessions created by an older app version predate the provenance column.
    // Recover it from the cached detail that originally seeded the session.
    db.execSync(`
      UPDATE active_sessions
      SET template_variation_kind = 'loadout'
      WHERE template_variation_kind IS NULL
        AND workout_id IS NOT NULL
        AND EXISTS (
          SELECT 1
          FROM cached_workout_detail AS detail
          WHERE detail.user_id = active_sessions.user_id
            AND detail.workout_id = active_sessions.workout_id
            AND CASE
              WHEN json_valid(detail.payload)
              THEN json_extract(detail.payload, '$.variationKind') = 'loadout'
              ELSE 0
            END
        )
    `);

    // M10.6 migration for installs that predate this milestone.
    //
    // The CREATE TABLE IF NOT EXISTS above is a no-op when the table is
    // already present, so a legacy install keeps its pre-M10.6 schema:
    //   - status CHECK is the 4-value set (missing 'blocked_entitlement')
    //   - entitlement_verdict column doesn't exist
    //
    // Pre sweep #4, we tried to patch this with a column-add + runtime
    // try/catch in markMutationBlocked — but that stranded blocked
    // entries in status='failed' with retry_count burned, invisible to
    // both getBlockedEntries() and getPendingMutations(). Inspector Brad
    // sweep #4 medium-severity find — fixed via a proper table rebuild
    // using SQLite's documented ALTER-emulation pattern (see
    // https://www.sqlite.org/lang_altertable.html#otheralter).
    //
    // Detection: inspect sqlite_master.sql for the stored CREATE TABLE
    // statement. The marker is the NEWEST status value in the CHECK —
    // 'permanently_failed' (added for the non-retryable-4xx classification).
    // A table missing it is on an older CHECK (which also covers pre-M10.6
    // tables missing 'blocked_entitlement'), so this one rebuild relaxes the
    // CHECK to the full current set and subsumes the original M10.6
    // blocked_entitlement migration. Fresh installs always have the marker
    // (the IF NOT EXISTS landed the new schema). When adding a future status
    // value, bump this marker to it.
    //
    // Rebuild is wrapped in withTransactionSync so a power-loss / crash
    // mid-migration rolls back atomically — no half-rebuilt state. Hot
    // read paths (markMutationBlocked, getBlockedEntries,
    // getPendingMutations) stay clean for ALL installs post-rebuild,
    // with zero ongoing predicate overhead.
    const tableDef = db.getFirstSync(
      `SELECT sql FROM sqlite_master WHERE type='table' AND name='sync_queue'`,
    ) as { sql: string } | null;
    const needsRebuild =
      tableDef !== null && !tableDef.sql.includes("permanently_failed");
    if (needsRebuild) {
      const sourceColumns = db.getAllSync(`PRAGMA table_info(sync_queue)`) as {
        name: string;
      }[];
      const sourceHasVerdict = sourceColumns.some(
        (c) => c.name === "entitlement_verdict",
      );
      db.withTransactionSync(() => {
        // Identical shape to the fresh-install CREATE TABLE above,
        // including the 5-value CHECK on `status` and the
        // entitlement_verdict column. Keep the two schemas in lockstep
        // — if you change one, change both.
        db.execSync(`
          CREATE TABLE sync_queue_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            entity_type TEXT NOT NULL,
            entity_id TEXT,
            operation TEXT NOT NULL CHECK(operation IN ('create', 'update', 'delete')),
            payload TEXT NOT NULL,
            endpoint TEXT NOT NULL,
            method TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'in_flight', 'failed', 'completed', 'blocked_entitlement', 'permanently_failed')),
            retry_count INTEGER NOT NULL DEFAULT 0,
            max_retries INTEGER NOT NULL DEFAULT 3,
            error_message TEXT,
            entitlement_verdict TEXT,
            -- Lockstep with the CREATE TABLE above, from the SAME constant, so
            -- the two shapes CANNOT drift. These are not copied from the source
            -- (a pre-M10.6 table cannot have them); the PRAGMA-guarded ALTER that
            -- runs AFTER this rebuild covers installs that already had them.
${indentSyncQueueDdl(12)}
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
          );
        `);
        // Two branches because we can't reference a column on the source
        // that may not exist (legacy-pre-M10.6 doesn't have
        // entitlement_verdict). Both branches preserve `id` so existing
        // in-flight refs (e.g. mid-drain) survive the rebuild.
        if (sourceHasVerdict) {
          db.execSync(`
            INSERT INTO sync_queue_new (
              id, entity_type, entity_id, operation, payload, endpoint,
              method, status, retry_count, max_retries, error_message,
              entitlement_verdict, created_at, updated_at
            )
            SELECT
              id, entity_type, entity_id, operation, payload, endpoint,
              method, status, retry_count, max_retries, error_message,
              entitlement_verdict, created_at, updated_at
            FROM sync_queue;
          `);
        } else {
          db.execSync(`
            INSERT INTO sync_queue_new (
              id, entity_type, entity_id, operation, payload, endpoint,
              method, status, retry_count, max_retries, error_message,
              created_at, updated_at
            )
            SELECT
              id, entity_type, entity_id, operation, payload, endpoint,
              method, status, retry_count, max_retries, error_message,
              created_at, updated_at
            FROM sync_queue;
          `);
        }
        db.execSync(`DROP TABLE sync_queue`);
        db.execSync(`ALTER TABLE sync_queue_new RENAME TO sync_queue`);
        // The original index was dropped with the old table; recreate.
        db.execSync(
          `CREATE INDEX IF NOT EXISTS idx_sync_queue_status ON sync_queue(status, created_at)`,
        );
      });
    }

    // Additive `sync_queue` columns for installs created before them:
    // `idempotency_key` (safe retries), `next_attempt_at` (backoff) and
    // `defer_count` (the ceiling on budget-free postponements).
    //
    // ⚠ Ordering: this MUST run after the M10.6 rebuild above. That rebuild
    // copies an explicit column list into a fresh table and drops the old one,
    // so adding these columns before it would silently discard them for any
    // install taking that branch.
    //
    // Deliberately NOT routed through `runSqliteMigrations`, despite that being
    // the intended home for new schema changes. Its baseline rule stamps an
    // install with NO `schema_version` row as "already at the latest shape" and
    // runs nothing — correct for a fresh install (the CREATE TABLE carries the
    // columns) but wrong for any install predating the runner itself, which would
    // end up with neither the columns nor the migration. A missing column here is
    // not cosmetic: every queue read names them, so the entire sync layer would
    // throw `no such column`. The PRAGMA guard is correct for all three
    // populations.
    const syncQueueColumns = db.getAllSync(`PRAGMA table_info(sync_queue)`) as {
      name: string;
    }[];
    const syncQueueNames = new Set(syncQueueColumns.map((c) => c.name));
    // Same constant again — the third and last site. `NOT NULL DEFAULT 0` is legal
    // in an SQLite `ADD COLUMN` precisely because the default is non-null, so
    // existing rows backfill to 0 — "never deferred", "never dispatched", which is
    // the correct reading for an entry that predates the column.
    for (const [col, type] of ADDITIVE_SYNC_QUEUE_COLUMNS) {
      if (!syncQueueNames.has(col)) {
        db.execSync(`ALTER TABLE sync_queue ADD COLUMN ${col} ${type}`);
      }
    }

    // M13 sync-hardening (Task 4): versioned migration mechanism. Runs
    // LAST — every ad-hoc CREATE-IF-NOT-EXISTS / ALTER block above has
    // already brought this install to the latest known shape by this
    // point, so a fresh or pre-M13 install baselines here with nothing to
    // run. Future schema changes land as a new `SQLITE_MIGRATIONS` entry
    // instead of another bespoke inline block.
    //
    // ⚠ Baselining means a migration only reaches installs that already had
    // the runner when it was added. An install updating from a PRE-runner
    // build straight to a build carrying a new migration baselines past it.
    // Migration 1 (clearing the stale `cached_home` blob) is therefore
    // belt-and-braces only — HomeContainer independently refuses to overlay a
    // ring whose cached unit doesn't match, which covers that install too.
    runSqliteMigrations(db);

    // Backend-fingerprint cache/session auto-wipe: stamp the cache with the
    // backend it was populated against (the compiled Supabase URL). New
    // table — CREATE IF NOT EXISTS is safe for fresh + existing installs.
    // Deliberately NOT included in clearAll()'s DELETE list — the stamp
    // must survive the wipe it triggers (and since clearAll() runs BEFORE
    // the upsert below, ordering is safe regardless).
    db.execSync(`
      CREATE TABLE IF NOT EXISTS meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);
    this._backendChanged = false;
    if (backendFingerprint) {
      const row = db.getFirstSync(
        `SELECT value FROM meta WHERE key = 'backend_fingerprint'`,
      ) as { value: string } | null;
      if (row === null || row.value !== backendFingerprint) {
        // Absent stamp (first launch on an existing install post-upgrade,
        // possibly holding stale prior-backend data) OR a genuine backend
        // change — wipe the cache, flag the change for the caller (which
        // also clears the local auth session), then stamp the new value.
        //
        // ⚠ On the FIRST fingerprinted build the stamp is always absent, so
        // this fires exactly once per install. On a backend migration that's
        // precisely right (old cache + old-backend session must go); on a
        // same-backend upgrade it's a one-time wipe + re-login. Any dropped
        // sync_queue mutations targeted the prior backend and are
        // unreplayable there anyway, so losing them is acceptable.
        //
        // Wipe + stamp run in ONE transaction so a process kill between them
        // can't leave an un-stamped empty cache that re-wipes (and re-clears
        // the session) on the next launch.
        db.withTransactionSync(() => {
          this.clearAll();
          db.runSync(
            `INSERT INTO meta (key, value) VALUES ('backend_fingerprint', ?)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
            [backendFingerprint],
          );
        });
        this._backendChanged = true;
      }
    }
  }

  /**
   * Whether the last `initialize()` call detected an absent/mismatched
   * backend fingerprint and wiped the cache. See storage.port.ts for the
   * full semantics.
   */
  backendChanged(): boolean {
    return this._backendChanged;
  }

  // -- Sync Queue --

  enqueueMutation(entry: EnqueueMutationInput): void {
    const db = this.getDb();
    db.runSync(
      `INSERT INTO sync_queue (entity_type, entity_id, operation, payload, endpoint, method, idempotency_key)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        entry.entityType,
        entry.entityId ?? null,
        entry.operation,
        JSON.stringify(entry.payload),
        entry.endpoint,
        entry.method,
        // Stamped ONCE, here, and never rewritten — that is the whole property.
        // A key regenerated per attempt would make every retry look like a new
        // request, which is exactly the duplicate this prevents. A caller that
        // already sent the write online passes that attempt's key (PER-143).
        entry.idempotencyKey ?? newIdempotencyKey(entry),
      ],
    );
  }

  getPendingMutations(): SyncQueueEntry[] {
    const db = this.getDb();
    // M10.6: `blocked_entitlement` is deliberately NOT included — those
    // entries have a definitive server verdict that "retrying won't help
    // without a tier change". They re-enter the pool via `unblockEntries`
    // (explicit user action OR `useAutoRetryOnUpgrade`) or get deleted
    // via `discardEntries`. Treating them as pending would spin the
    // drain forever on a 402 the user already saw.
    //
    // ⚠ `id ASC` is a load-bearing tiebreak, not tidiness. `created_at` defaults
    // to `datetime('now')`, which SQLite renders at WHOLE-SECOND resolution, so
    // every mutation enqueued within the same second sorts equal and its relative
    // order is unspecified. A create-then-delete or create-then-edit of the same
    // row inside one second could flush out of order — the delete arriving before
    // the create, so the create wins and the row comes back. `id` is a
    // monotonically increasing rowid, i.e. true enqueue order. (The same tiebreak
    // is already used by `getCachedNotifications`.)
    const rows = db.getAllSync(
      `SELECT * FROM sync_queue WHERE status IN ('pending', 'failed')
       AND retry_count < max_retries
       ORDER BY created_at ASC, id ASC`,
    ) as Record<string, unknown>[];

    return rows.map(mapRow);
  }

  getUncompletedMutations(): SyncQueueEntry[] {
    const db = this.getDb();
    const rows = db.getAllSync(
      `SELECT * FROM sync_queue WHERE status != 'completed'
       ORDER BY created_at ASC, id ASC`,
    ) as Record<string, unknown>[];
    return rows.map(mapRow);
  }

  /**
   * Return `in_flight` entries to `pending` on startup.
   *
   * `in_flight` was a one-way door: no query moved it back —
   * `getPendingMutations` and `getFailedExhaustedEntries` both exclude it,
   * `resetFailedEntries` is gated to failed/permanently_failed, `unblockEntries`
   * to blocked_entitlement, and nothing swept it at launch. So an app killed,
   * OOM'd or force-quit mid-POST left the row stranded FOREVER: invisible to
   * every future drain AND to the /sync-failed review UI, while
   * `getSyncStats().inFlight` kept counting it, which is why the UI could sit on
   * "Syncing…" permanently. A force-quit during `POST /sessions/record` silently
   * lost the workout.
   *
   * Safe to run at startup specifically because it runs at startup: no drain can
   * be in flight in a process that has only just begun. The ambiguity it can
   * create — the request may actually have reached the server — is handled by the
   * idempotency key carried on creates, which is why that landed in the same
   * change.
   *
   * Returns how many rows were recovered so the caller can log it; a non-zero
   * count means the app previously died mid-sync.
   */
  recoverInFlightMutations(): number {
    const db = this.getDb();
    const result = db.runSync(
      `UPDATE sync_queue
       SET status = 'pending', updated_at = datetime('now')
       WHERE status = 'in_flight'`,
    );
    return result.changes;
  }

  markMutationDispatched(id: number): void {
    const db = this.getDb();
    // Unconditional on status: the drain calls this at the moment of sending, so
    // the send is a fact regardless of what the row's status happens to be.
    db.runSync(
      `UPDATE sync_queue SET dispatch_count = dispatch_count + 1 WHERE id = ?`,
      [id],
    );
  }

  getMutationById(id: number): SyncQueueEntry | null {
    const db = this.getDb();
    const row = db.getFirstSync(`SELECT * FROM sync_queue WHERE id = ?`, [
      id,
    ]) as Record<string, unknown> | null;
    return row === null ? null : mapRow(row);
  }

  markMutationInFlight(id: number): boolean {
    const db = this.getDb();
    // Row-conditional claim: only flip to in_flight when the entry
    // is still `pending` or `failed`. Returns whether THIS caller
    // claimed it. SQLite's `runSync` returns `{ changes }` — we
    // treat changes>0 as "this caller owns it". Stops two
    // concurrent drains (e.g. useSyncWorker mid-flush + the inline
    // post-Submit drain in WorkoutRatingContainer) from both
    // marking the same entry in-flight and firing duplicate POSTs.
    // See storage.port.ts:50-67 for the full Inspector Brad PR #62
    // context.
    const result = db.runSync(
      `UPDATE sync_queue
       SET status = 'in_flight', updated_at = datetime('now')
       WHERE id = ? AND status IN ('pending', 'failed')`,
      [id],
    );
    return result.changes > 0;
  }

  markMutationCompleted(id: number): void {
    const db = this.getDb();
    db.runSync(
      `UPDATE sync_queue SET status = 'completed', updated_at = datetime('now') WHERE id = ?`,
      [id],
    );
  }

  markMutationFailed(id: number, errorMessage: string): void {
    const db = this.getDb();
    // Exponential backoff via `next_attempt_at`, which the DRAIN honours (through
    // `isMutationDue`) — `getPendingMutations` deliberately does not filter on it,
    // because it answers "still retryable", which is what the status UI and the
    // coalescing paths need. Without the backoff, retry cadence WAS drain cadence
    // — and drains fire on
    // mount, on every foreground transition, on reconnect, and from a dozen
    // inline call sites — so three quick app-switches during a server blip burnt
    // the entire 3-attempt budget in seconds and left the entry stranded until
    // the user found the /sync-failed screen.
    //
    // The delay is computed from the POST-increment retry_count in SQL so it
    // can't drift from the value the drain reads: 1st failure → 5s, 2nd → 20s.
    // Capped so a long-lived queue can't schedule itself days out.
    // `retry_count` on the right-hand side is the pre-update value (SQL
    // semantics), so `retry_count + 1` is this attempt's number: 1st failure →
    // 5s, 2nd → 20s, capped.
    db.runSync(
      `UPDATE sync_queue
       SET status = 'failed',
           error_message = ?,
           retry_count = retry_count + 1,
           next_attempt_at = datetime(
             'now',
             '+' || MIN(?, ? * (retry_count + 1) * (retry_count + 1)) || ' seconds'
           ),
           updated_at = datetime('now')
       WHERE id = ?`,
      [errorMessage, SYNC_BACKOFF_MAX_SECONDS, SYNC_BACKOFF_BASE_SECONDS, id],
    );
  }

  markMutationDeferred(
    id: number,
    reason: string,
    kind: DeferKind,
    retryAfterSeconds: number = SYNC_BACKOFF_BASE_SECONDS,
  ): void {
    const db = this.getDb();
    // `retry_count` deliberately NOT incremented — see the port docstring. The row
    // stays `failed` and carries a window so a hot trigger loop doesn't spin on it.
    //
    // `defer_count` IS incremented, and is what stops "free" from meaning
    // "forever": the drain reads it and falls back to `markMutationFailed` past
    // MAX_TRANSPORT_DEFERRALS, so an entry that can never succeed still exhausts
    // and still reaches the user. Note a deferred row is NOT visible in the sync UI
    // on its own — `getFailedExhaustedEntries` gates on `retry_count >=
    // max_retries` — which is precisely why the ceiling has to exist.
    db.runSync(
      `UPDATE sync_queue
       SET status = 'failed',
           error_message = ?,
           next_attempt_at = datetime('now', '+' || ? || ' seconds'),
           defer_count = defer_count + 1,
           defer_kind = ?,
           updated_at = datetime('now')
       WHERE id = ?`,
      [reason, Math.max(1, Math.trunc(retryAfterSeconds)), kind, id],
    );
  }

  markMutationPermanentlyFailed(id: number, errorMessage: string): void {
    const db = this.getDb();
    // Terminal state for a permanent 4xx — status alone makes it terminal, so
    // `retry_count` is deliberately NOT incremented (there was no retry to
    // budget). Excluded from `getPendingMutations`; surfaced by
    // `getFailedExhaustedEntries` and re-openable by `resetFailedEntries`.
    db.runSync(
      `UPDATE sync_queue SET status = 'permanently_failed', error_message = ?, updated_at = datetime('now') WHERE id = ?`,
      [errorMessage, id],
    );
  }

  updateMutationPayload(id: number, payload: unknown): void {
    const db = this.getDb();
    // Status-conditional rewrite: only a `pending`/`failed` entry can have
    // its body changed. An `in_flight` entry may already be mid-flush (its
    // body serialized into a live request), and a `completed`/blocked entry
    // is done — rewriting either would be a lost update or a phantom resend.
    // No affected-rows check needed: a no-op on a non-rewritable id is the
    // correct, safe outcome for the coalescing caller.
    db.runSync(
      `UPDATE sync_queue
       SET payload = ?, updated_at = datetime('now')
       WHERE id = ? AND status IN ('pending', 'failed')`,
      [JSON.stringify(payload), id],
    );
  }

  updateClaimedMutationPayload(id: number, payload: unknown): void {
    this.getDb().runSync(
      `UPDATE sync_queue
       SET payload = ?, updated_at = datetime('now')
       WHERE id = ? AND status = 'in_flight'`,
      [JSON.stringify(payload), id],
    );
  }

  replaceInactiveMutationPayload(id: number, payload: unknown): void {
    const db = this.getDb();
    db.runSync(
      `UPDATE sync_queue
       SET payload = ?, updated_at = datetime('now')
       WHERE id = ? AND status NOT IN ('in_flight', 'completed')`,
      [JSON.stringify(payload), id],
    );
  }

  markMutationBlocked(id: number, verdict: EntitlementVerdict): void {
    const db = this.getDb();
    // M10.6: flip the entry to `blocked_entitlement` and stash the
    // verdict alongside. `error_message` is left untouched — blocked is
    // a distinct lifecycle state with its own data, not a sub-case of
    // failed. `retry_count` is also untouched: a tier-change unblock
    // pushes the row back to `pending` with its retry budget intact.
    //
    // No fallback needed — the table-rebuild migration in initialize()
    // guarantees the CHECK accepts 'blocked_entitlement' on every
    // install. Any throw here is a genuine bug (e.g. the id doesn't
    // exist, or the DB is corrupt) and SHOULD bubble up so
    // processSyncQueue's catch marks the entry `failed` and the next
    // drain can re-attempt or escalate.
    db.runSync(
      `UPDATE sync_queue
       SET status = 'blocked_entitlement',
           entitlement_verdict = ?,
           updated_at = datetime('now')
       WHERE id = ?`,
      [JSON.stringify(verdict), id],
    );
  }

  getBlockedEntries(): SyncQueueEntry[] {
    const db = this.getDb();
    const rows = db.getAllSync(
      `SELECT * FROM sync_queue WHERE status = 'blocked_entitlement'
       ORDER BY created_at ASC`,
    ) as Record<string, unknown>[];
    return rows.map(mapRow);
  }

  unblockEntries(ids: readonly number[]): void {
    if (ids.length === 0) return;
    const db = this.getDb();
    // Conditional on `status = 'blocked_entitlement'` so a stale id
    // (e.g. the user discarded it in another tab between the read and
    // the unblock click) doesn't accidentally flip a `completed` row
    // back to pending. Clear the verdict at the same time so the
    // re-claim path is indistinguishable from a fresh enqueue.
    db.withTransactionSync(() => {
      const placeholders = ids.map(() => "?").join(",");
      db.runSync(
        `UPDATE sync_queue
         SET status = 'pending',
             entitlement_verdict = NULL,
             updated_at = datetime('now')
         WHERE id IN (${placeholders}) AND status = 'blocked_entitlement'`,
        ids as unknown as number[],
      );
    });
  }

  getQueuedEntriesForEntity(
    entityType: string,
    entityId: string,
  ): SyncQueueEntry[] {
    const db = this.getDb();
    const rows = db.getAllSync(
      `SELECT * FROM sync_queue
       WHERE entity_type = ? AND entity_id = ? AND status != 'completed'
       ORDER BY created_at ASC, id ASC`,
      [entityType, entityId],
    ) as Record<string, unknown>[];
    return rows.map(mapRow);
  }

  discardEntries(ids: readonly number[]): void {
    if (ids.length === 0) return;
    const db = this.getDb();
    db.withTransactionSync(() => {
      const placeholders = ids.map(() => "?").join(",");
      db.runSync(
        `DELETE FROM sync_queue WHERE id IN (${placeholders})`,
        ids as unknown as number[],
      );
    });
  }

  getFailedExhaustedEntries(): SyncQueueEntry[] {
    const db = this.getDb();
    const rows = db.getAllSync(
      `SELECT * FROM sync_queue
       WHERE (status = 'failed' AND retry_count >= max_retries)
          OR status = 'permanently_failed'
       ORDER BY created_at ASC`,
    ) as Record<string, unknown>[];
    return rows.map(mapRow);
  }

  resetFailedEntries(ids: readonly number[]): void {
    if (ids.length === 0) return;
    const db = this.getDb();
    // Conditional on `status IN ('failed', 'permanently_failed')` — mirrors
    // `unblockEntries` — so a stale id (already discarded, or claimed by a
    // concurrent drain since the caller's read) is silently skipped instead of
    // corrupting an unrelated row. Both terminal states re-open here so a fix
    // (reconnect for a transient exhaustion, an app update for a permanent
    // 4xx) can resurrect the stranded mutation.
    db.withTransactionSync(() => {
      const placeholders = ids.map(() => "?").join(",");
      db.runSync(
        `UPDATE sync_queue
         SET status = 'pending',
             retry_count = 0,
             error_message = NULL,
             -- An explicit Retry (or a reconnect resurrect) must fire on the
             -- NEXT drain, not whenever the old backoff window happened to
             -- expire — otherwise tapping Retry appears to do nothing.
             next_attempt_at = NULL,
             -- Also a clean slate for the deferral ceiling. An explicit Retry (or
             -- a reconnect resurrect) is new information — usually the very
             -- connectivity whose absence caused the deferrals — so the entry
             -- should get its full run of budget-free postponements again rather
             -- than charging the retry budget on its first transport failure.
             defer_count = 0,
             defer_kind = NULL,
             updated_at = datetime('now')
         WHERE id IN (${placeholders})
           AND status IN ('failed', 'permanently_failed')`,
        ids as unknown as number[],
      );
    });
  }

  getSyncStats(): SyncStats {
    const db = this.getDb();
    const rows = db.getAllSync(
      `SELECT status, COUNT(*) as count FROM sync_queue
       WHERE status != 'completed'
       GROUP BY status`,
    ) as { status: string; count: number }[];

    const stats: SyncStats = { pending: 0, failed: 0, inFlight: 0, blocked: 0 };
    for (const row of rows) {
      if (row.status === "pending") stats.pending = row.count;
      // `permanently_failed` folds into `failed` — both are "needs attention"
      // for the review banner; the stat doesn't distinguish transient-exhausted
      // from permanent.
      else if (row.status === "failed" || row.status === "permanently_failed")
        stats.failed += row.count;
      else if (row.status === "in_flight") stats.inFlight = row.count;
      else if (row.status === "blocked_entitlement") stats.blocked = row.count;
    }
    return stats;
  }

  pruneCompletedMutations(olderThanHours = 24): void {
    const db = this.getDb();
    db.runSync(
      `DELETE FROM sync_queue WHERE status = 'completed'
       AND updated_at < datetime('now', ?)`,
      [`-${olderThanHours} hours`],
    );
  }

  // -- Sync Metadata --

  getLastSyncedAt(entityType: string): string | null {
    const db = this.getDb();
    const rows = db.getAllSync(
      `SELECT last_synced_at FROM sync_metadata WHERE entity_type = ?`,
      [entityType],
    ) as { last_synced_at: string }[];
    return rows.length > 0 ? rows[0].last_synced_at : null;
  }

  setLastSyncedAt(entityType: string, timestamp: string): void {
    const db = this.getDb();
    db.runSync(
      `INSERT INTO sync_metadata (entity_type, last_synced_at) VALUES (?, ?)
       ON CONFLICT(entity_type) DO UPDATE SET last_synced_at = ?, sync_version = sync_version + 1`,
      [entityType, timestamp, timestamp],
    );
  }

  // -- Exercise Cache --

  getCachedExercises(filters?: ExerciseFilters): Exercise[] {
    const db = this.getDb();
    const rows = db.getAllSync(`SELECT data FROM cached_exercises`) as {
      data: string;
    }[];

    const exercises = rows.map((row) =>
      deriveExerciseOwnership(JSON.parse(row.data) as Exercise),
    );
    if (!filters) return exercises;
    return filterExercises(exercises, filters);
  }

  cacheExercises(exercises: Exercise[]): void {
    if (exercises.length === 0) return;
    const db = this.getDb();
    db.withTransactionSync(() => {
      for (const exercise of exercises) {
        db.runSync(
          `INSERT INTO cached_exercises (id, data, synced_at) VALUES (?, ?, datetime('now'))
           ON CONFLICT(id) DO UPDATE SET data = excluded.data, synced_at = excluded.synced_at`,
          [exercise.id, JSON.stringify(exercise)],
        );
      }
    });
  }

  getCachedExercise(id: string): Exercise | null {
    const db = this.getDb();
    const rows = db.getAllSync(
      `SELECT data FROM cached_exercises WHERE id = ? LIMIT 1`,
      [id],
    ) as { data: string }[];
    if (rows.length === 0) return null;
    return deriveExerciseOwnership(JSON.parse(rows[0].data) as Exercise);
  }

  getExerciseCacheAge(): string | null {
    const db = this.getDb();
    const rows = db.getAllSync(
      `SELECT MIN(synced_at) as oldest FROM cached_exercises`,
    ) as { oldest: string | null }[];
    return rows[0]?.oldest ?? null;
  }

  saveCustomExercise(exercise: Exercise): void {
    const db = this.getDb();
    db.runSync(
      `INSERT INTO cached_exercises (id, data, synced_at) VALUES (?, ?, datetime('now'))
       ON CONFLICT(id) DO UPDATE SET data = excluded.data, synced_at = excluded.synced_at`,
      [exercise.id, JSON.stringify({ ...exercise, isCustom: true })],
    );
  }

  removeCachedExercise(id: string): void {
    const db = this.getDb();
    db.runSync(`DELETE FROM cached_exercises WHERE id = ?`, [id]);
  }

  swapLocalExerciseId(localId: string, serverId: string): void {
    if (localId === serverId) return;
    const db = this.getDb();
    db.withTransactionSync(() => {
      // Re-key the cached row. The id lives BOTH in the PK column and inside
      // the serialized blob, so rewrite both. INSERT-then-DELETE (rather than
      // `UPDATE id`) also folds cleanly onto any row a concurrent refresh
      // already pulled under the server id.
      const rows = db.getAllSync(
        `SELECT data FROM cached_exercises WHERE id = ?`,
        [localId],
      ) as { data: string }[];
      if (rows.length > 0) {
        const exercise = JSON.parse(rows[0].data) as Exercise;
        exercise.id = serverId;
        db.runSync(
          `INSERT INTO cached_exercises (id, data, synced_at) VALUES (?, ?, datetime('now'))
           ON CONFLICT(id) DO UPDATE SET data = excluded.data, synced_at = excluded.synced_at`,
          [serverId, JSON.stringify(exercise)],
        );
        db.runSync(`DELETE FROM cached_exercises WHERE id = ?`, [localId]);
      }
      // Re-point any queued exercise mutations still addressed to the local
      // id (e.g. a PATCH/DELETE enqueued before the create flushed) so they
      // hit the real resource instead of 404ing on `/exercises/local-…`.
      db.runSync(
        `UPDATE sync_queue SET endpoint = ?
         WHERE entity_type = 'exercise' AND endpoint = ?`,
        [`/exercises/${serverId}`, `/exercises/${localId}`],
      );
      db.runSync(
        `UPDATE sync_queue SET entity_id = ?
         WHERE entity_type = 'exercise' AND entity_id = ?`,
        [serverId, localId],
      );

      // ⚠ The reference that actually broke workouts: an exercise id is
      // EMBEDDED in other entities' payloads and cached rows, not just addressed
      // by the endpoint. A user who creates a custom exercise and adds it to a
      // workout before the create flushes enqueues
      // `POST /workouts` with `exercises[].exerciseId = "local-…"`; the same
      // happens for `POST /sessions/record`. Both bodies are frozen at enqueue
      // time, so rewriting the cached exercise row alone does NOT reach them —
      // they hit the uuid `exercise_id` column and 400 with
      // "Invalid identifier format" forever.
      //
      // This mirrors `swapLocalWorkoutId`'s payload-reference rewrite, whose
      // absence here was an asymmetry rather than a decision. Scoped to
      // non-completed entries: a completed row is history and rewriting it would
      // only obscure what was actually sent.
      const queued = db.getAllSync(
        `SELECT id, payload FROM sync_queue
         WHERE entity_type IN ('workout', 'session') AND status != 'completed'`,
      ) as { id: number; payload: string }[];
      for (const q of queued) {
        let parsed: unknown;
        try {
          parsed = JSON.parse(q.payload);
        } catch {
          continue; // malformed row — leave untouched, never crash the swap
        }
        const rewritten = replaceExerciseIdDeep(parsed, localId, serverId);
        if (!rewritten.changed) continue;
        db.runSync(
          `UPDATE sync_queue SET payload = ?, updated_at = datetime('now')
           WHERE id = ?`,
          [JSON.stringify(rewritten.value), q.id],
        );
      }

      // The live session's own rows, plus the cached workout blobs the UI reads.
      // Without these, a session started against the local exercise keeps
      // rendering (and re-submitting) the stale id.
      db.runSync(
        `UPDATE session_exercises SET exercise_id = ? WHERE exercise_id = ?`,
        [serverId, localId],
      );
      db.runSync(
        `UPDATE session_exercises SET original_exercise_id = ?
         WHERE original_exercise_id = ?`,
        [serverId, localId],
      );
      db.runSync(
        `UPDATE recent_sets SET exercise_id = ? WHERE exercise_id = ?`,
        [serverId, localId],
      );

      for (const table of [
        "cached_workout_detail",
        "cached_workouts",
        // `createWorkoutCommand` now writes coach-authored workouts here
        // offline, so this slice holds `local-…` ids too.
        "cached_coach_workout_library",
        // PER-141: a workout finished offline with a just-created custom
        // exercise logs its `local-…` id; muscles, gold and per-lift
        // grouping all key on the server id.
        "training_log",
      ] as const) {
        const blobs = db.getAllSync(
          `SELECT rowid, payload FROM ${table} WHERE payload LIKE ?`,
          [`%${localId}%`],
        ) as { rowid: number; payload: string }[];
        for (const b of blobs) {
          let parsed: unknown;
          try {
            parsed = JSON.parse(b.payload);
          } catch {
            continue;
          }
          const rewritten = replaceExerciseIdDeep(parsed, localId, serverId);
          if (!rewritten.changed) continue;
          db.runSync(`UPDATE ${table} SET payload = ? WHERE rowid = ?`, [
            JSON.stringify(rewritten.value),
            b.rowid,
          ]);
        }
      }
    });
  }

  swapLocalNutritionEntryId(localId: string, serverId: string): void {
    if (localId === serverId) return;
    const db = this.getDb();
    db.withTransactionSync(() => {
      // An entry's id lives inside the day-aggregate blob (no per-entry row),
      // so re-key it in every cached day that references it.
      const rows = db.getAllSync(
        `SELECT user_id, date, payload FROM cached_fuel_today`,
      ) as { user_id: string; date: string; payload: string }[];
      for (const r of rows) {
        const fuel = JSON.parse(r.payload) as FuelToday;
        let touched = false;
        for (const list of Object.values(fuel.entriesBySlot)) {
          for (const e of list) {
            if (e.id === localId) {
              e.id = serverId;
              touched = true;
            }
          }
        }
        if (touched) {
          db.runSync(
            `UPDATE cached_fuel_today SET payload = ? WHERE user_id = ? AND date = ?`,
            [JSON.stringify(fuel), r.user_id, r.date],
          );
        }
      }
      // Re-point any queued entry mutations still addressed to the local id
      // (e.g. a DELETE/PUT enqueued before the create flushed) so they hit the
      // real resource instead of 404ing on `/nutrition/entries/local-…`.
      db.runSync(
        `UPDATE sync_queue SET endpoint = ?
         WHERE entity_type = 'nutrition_entry' AND endpoint = ?`,
        [`/nutrition/entries/${serverId}`, `/nutrition/entries/${localId}`],
      );
      db.runSync(
        `UPDATE sync_queue SET entity_id = ?
         WHERE entity_type = 'nutrition_entry' AND entity_id = ?`,
        [serverId, localId],
      );
    });
  }

  swapLocalWorkoutId(localId: string, serverId: string): void {
    if (localId === serverId) return;
    const db = this.getDb();
    db.withTransactionSync(() => {
      // 1. cached_workout_detail — the id lives in BOTH the PK column and the
      // serialized blob. INSERT-then-DELETE (rather than `UPDATE workout_id`)
      // folds cleanly onto any row a concurrent refresh already pulled under
      // the server id. Nested workout-exercise ids inside the blob are left as
      // their own `local-…-idx` values — sessions reference the top-level
      // workout id only, and the detail cache is re-fetched from server (with
      // real junction ids) on the next open.
      const detailRows = db.getAllSync(
        `SELECT user_id, payload FROM cached_workout_detail WHERE workout_id = ?`,
        [localId],
      ) as { user_id: string; payload: string }[];
      for (const r of detailRows) {
        const workout = JSON.parse(r.payload) as Workout;
        workout.id = serverId;
        db.runSync(
          `INSERT INTO cached_workout_detail (user_id, workout_id, payload, synced_at)
             VALUES (?, ?, ?, datetime('now'))
           ON CONFLICT(user_id, workout_id) DO UPDATE SET
             payload = excluded.payload, synced_at = excluded.synced_at`,
          [r.user_id, serverId, JSON.stringify(workout)],
        );
        db.runSync(
          `DELETE FROM cached_workout_detail WHERE user_id = ? AND workout_id = ?`,
          [r.user_id, localId],
        );
      }

      // 2. cached_workout_history — PK re-key only (a local workout has no
      // server-side history yet; the row is virtually always absent). `OR
      // REPLACE` folds onto any pre-existing server-id row.
      db.runSync(
        `UPDATE OR REPLACE cached_workout_history SET workout_id = ? WHERE workout_id = ?`,
        [serverId, localId],
      );

      // 3. cached_workouts — each list slice stores a JSON array of workouts;
      // rewrite the matching top-level id in every slice that carries it.
      const listRows = db.getAllSync(
        `SELECT user_id, type, payload FROM cached_workouts`,
      ) as { user_id: string; type: string; payload: string }[];
      for (const r of listRows) {
        let workouts: Workout[];
        try {
          workouts = JSON.parse(r.payload) as Workout[];
        } catch {
          continue; // malformed row — never crash the swap
        }
        const folded = foldWorkoutIdInList(workouts, localId, serverId);
        if (folded !== null) {
          db.runSync(
            `UPDATE cached_workouts SET payload = ? WHERE user_id = ? AND type = ?`,
            [JSON.stringify(folded), r.user_id, r.type],
          );
        }
      }

      // 3b. cached_coach_workout_library — the same array-of-workouts shape, and
      // a first-class holder of `local-…` ids since `createWorkoutCommand` began
      // writing coach-authored workouts here offline. Without this, the library
      // row kept the local id after the create flushed, and opening it pushed
      // `/workouts/local-…/edit` → 400 "Invalid identifier format" (self-healing
      // only on the next focus, when `load()` replaces the slice).
      const coachRows = db.getAllSync(
        `SELECT user_id, payload FROM cached_coach_workout_library WHERE payload LIKE ?`,
        [`%${localId}%`],
      ) as { user_id: string; payload: string }[];
      for (const r of coachRows) {
        let library: Workout[];
        try {
          library = JSON.parse(r.payload) as Workout[];
        } catch {
          continue; // malformed row — never crash the swap
        }
        const folded = foldWorkoutIdInList(library, localId, serverId);
        if (folded !== null) {
          db.runSync(
            `UPDATE cached_coach_workout_library SET payload = ? WHERE user_id = ?`,
            [JSON.stringify(folded), r.user_id],
          );
        }
      }

      // 4. active_sessions.workout_id — the local-first sessions that captured
      // this workout id at session-start. Re-pointing these keeps the local
      // session rows coherent (workout_id is plain TEXT, no FK, so no deferral
      // needed).
      db.runSync(
        `UPDATE active_sessions SET workout_id = ? WHERE workout_id = ?`,
        [serverId, localId],
      );

      // 5a. sync_queue — queued follow-up workout mutations (a PATCH/DELETE
      // `/workouts/local-…` enqueued before the create flushed) so they hit the
      // real resource instead of 404ing. Mirrors the exercise/nutrition swaps.
      db.runSync(
        `UPDATE sync_queue SET endpoint = ?
         WHERE entity_type = 'workout' AND endpoint = ?`,
        [`/workouts/${serverId}`, `/workouts/${localId}`],
      );
      db.runSync(
        `UPDATE sync_queue SET entity_id = ?
         WHERE entity_type = 'workout' AND entity_id = ?`,
        [serverId, localId],
      );

      // 5b. sync_queue — the critical one: a queued `POST /sessions/record`
      // serializes `workoutId` into its payload at enqueue time
      // (complete-session.command.ts), so the active_sessions rewrite above does
      // NOT reach an already-queued session record. Parse each not-yet-completed
      // session mutation and rewrite a `workoutId` still equal to the local id.
      // Covers both the self `/sessions/record` and the on-behalf
      // `/trainers/me/clients/:id/sessions/record` endpoints (matched by payload,
      // not endpoint).
      const sessionRows = db.getAllSync(
        `SELECT id, payload FROM sync_queue
         WHERE entity_type = 'session' AND status != 'completed'`,
      ) as { id: number; payload: string }[];
      for (const r of sessionRows) {
        let body: { workoutId?: unknown };
        try {
          body = JSON.parse(r.payload) as { workoutId?: unknown };
        } catch {
          // A payload we can't parse isn't one we can safely rewrite; leave it
          // for the generic failure path rather than corrupting it.
          continue;
        }
        if (body.workoutId === localId) {
          body.workoutId = serverId;
          db.runSync(`UPDATE sync_queue SET payload = ? WHERE id = ?`, [
            JSON.stringify(body),
            r.id,
          ]);
        }
      }
    });
  }

  /**
   * Rewrite a queued, not-yet-completed `POST /nutrition/entries` payload's
   * `recipeId`/`mealId` reference from a `local-…` id to the server id. Shared
   * by `swapLocalRecipeId`/`swapLocalMealId` — the entry body froze the
   * reference at enqueue time, so re-keying the cached recipe/meal alone does
   * NOT reach an already-queued log (mirrors the session `workoutId` rewrite in
   * `swapLocalWorkoutId`). Assumes it's called inside a transaction.
   */
  private rewriteQueuedEntryRef(
    db: SQLite.SQLiteDatabase,
    field: "recipeId" | "mealId",
    localId: string,
    serverId: string,
  ): void {
    const rows = db.getAllSync(
      `SELECT id, payload FROM sync_queue
       WHERE entity_type = 'nutrition_entry' AND status != 'completed'`,
    ) as { id: number; payload: string }[];
    for (const r of rows) {
      let body: Record<string, unknown>;
      try {
        body = JSON.parse(r.payload) as Record<string, unknown>;
      } catch {
        // Unparseable payload — leave it for the generic failure path rather
        // than corrupting it.
        continue;
      }
      if (body[field] === localId) {
        body[field] = serverId;
        db.runSync(`UPDATE sync_queue SET payload = ? WHERE id = ?`, [
          JSON.stringify(body),
          r.id,
        ]);
      }
    }
  }

  swapLocalRecipeId(localId: string, serverId: string): void {
    if (localId === serverId) return;
    const db = this.getDb();
    db.withTransactionSync(() => {
      // 1. cached_recipes — the id lives in the PK column AND the payload blob.
      // INSERT-then-DELETE folds cleanly onto any row a concurrent refresh
      // already pulled under the server id (mirrors the workout-detail re-key).
      const rows = db.getAllSync(
        `SELECT user_id, payload FROM cached_recipes WHERE id = ?`,
        [localId],
      ) as { user_id: string; payload: string }[];
      for (const r of rows) {
        const recipe = JSON.parse(r.payload) as Recipe;
        recipe.id = serverId;
        db.runSync(
          `INSERT INTO cached_recipes (user_id, id, payload, synced_at)
             VALUES (?, ?, ?, datetime('now'))
           ON CONFLICT(user_id, id) DO UPDATE SET
             payload = excluded.payload, synced_at = excluded.synced_at`,
          [r.user_id, serverId, JSON.stringify(recipe)],
        );
        db.runSync(`DELETE FROM cached_recipes WHERE user_id = ? AND id = ?`, [
          r.user_id,
          localId,
        ]);
      }
      // 2. sync_queue — re-point any queued recipe follow-up mutation (rare —
      // recipe detail is read-only today — but mirror the workout/nutrition swaps).
      db.runSync(
        `UPDATE sync_queue SET endpoint = ?
         WHERE entity_type = 'recipe' AND endpoint = ?`,
        [`/recipes/${serverId}`, `/recipes/${localId}`],
      );
      db.runSync(
        `UPDATE sync_queue SET entity_id = ?
         WHERE entity_type = 'recipe' AND entity_id = ?`,
        [serverId, localId],
      );
      // 3. sync_queue — the critical one: a queued log froze `recipeId`.
      this.rewriteQueuedEntryRef(db, "recipeId", localId, serverId);
    });
  }

  swapLocalMealId(localId: string, serverId: string): void {
    if (localId === serverId) return;
    const db = this.getDb();
    db.withTransactionSync(() => {
      const rows = db.getAllSync(
        `SELECT user_id, payload FROM cached_meals WHERE id = ?`,
        [localId],
      ) as { user_id: string; payload: string }[];
      for (const r of rows) {
        const meal = JSON.parse(r.payload) as Meal;
        meal.id = serverId;
        db.runSync(
          `INSERT INTO cached_meals (user_id, id, payload, synced_at)
             VALUES (?, ?, ?, datetime('now'))
           ON CONFLICT(user_id, id) DO UPDATE SET
             payload = excluded.payload, synced_at = excluded.synced_at`,
          [r.user_id, serverId, JSON.stringify(meal)],
        );
        db.runSync(`DELETE FROM cached_meals WHERE user_id = ? AND id = ?`, [
          r.user_id,
          localId,
        ]);
      }
      db.runSync(
        `UPDATE sync_queue SET endpoint = ?
         WHERE entity_type = 'meal' AND endpoint = ?`,
        [`/meals/${serverId}`, `/meals/${localId}`],
      );
      db.runSync(
        `UPDATE sync_queue SET entity_id = ?
         WHERE entity_type = 'meal' AND entity_id = ?`,
        [serverId, localId],
      );
      this.rewriteQueuedEntryRef(db, "mealId", localId, serverId);
    });
  }

  // -- Reference-List Cache --

  getCachedReferenceList(kind: ReferenceListKind): ReferenceList | null {
    const db = this.getDb();
    const rows = db.getAllSync(
      `SELECT kind, entries, synced_at FROM reference_lists WHERE kind = ?`,
      [kind],
    ) as { kind: ReferenceListKind; entries: string; synced_at: string }[];
    const row = rows[0];
    if (!row) return null;
    return {
      kind: row.kind,
      entries: JSON.parse(row.entries) as ReferenceEntry[],
      syncedAt: row.synced_at,
    };
  }

  cacheReferenceList(kind: ReferenceListKind, entries: ReferenceEntry[]): void {
    const db = this.getDb();
    const syncedAt = new Date().toISOString();
    db.runSync(
      `INSERT INTO reference_lists (kind, entries, synced_at) VALUES (?, ?, ?)
       ON CONFLICT(kind) DO UPDATE SET entries = excluded.entries, synced_at = excluded.synced_at`,
      [kind, JSON.stringify(entries), syncedAt],
    );
  }

  getReferenceListAge(kind: ReferenceListKind): string | null {
    const db = this.getDb();
    const rows = db.getAllSync(
      `SELECT synced_at FROM reference_lists WHERE kind = ?`,
      [kind],
    ) as { synced_at: string }[];
    return rows[0]?.synced_at ?? null;
  }

  // -- Workouts Cache (M2) --

  getCachedWorkoutsList(
    userId: string,
    type: WorkoutListType,
  ): CachedWorkoutsList | null {
    const db = this.getDb();
    const rows = db.getAllSync(
      `SELECT user_id, type, payload, quota, synced_at FROM cached_workouts
       WHERE user_id = ? AND type = ?`,
      [userId, type],
    ) as {
      user_id: string;
      type: WorkoutListType;
      payload: string;
      quota: string | null;
      synced_at: string;
    }[];
    const row = rows[0];
    if (!row) return null;
    return {
      userId: row.user_id,
      type: row.type,
      workouts: JSON.parse(row.payload) as Workout[],
      quota: row.quota ? (JSON.parse(row.quota) as WorkoutQuota) : null,
      syncedAt: row.synced_at,
    };
  }

  cacheWorkoutsList(
    userId: string,
    type: WorkoutListType,
    workouts: Workout[],
    quota: WorkoutQuota | null,
  ): void {
    const db = this.getDb();
    const syncedAt = new Date().toISOString();
    db.runSync(
      `INSERT INTO cached_workouts (user_id, type, payload, quota, synced_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_id, type) DO UPDATE SET
         payload = excluded.payload,
         quota = excluded.quota,
         synced_at = excluded.synced_at`,
      [
        userId,
        type,
        JSON.stringify(workouts),
        quota ? JSON.stringify(quota) : null,
        syncedAt,
      ],
    );
  }

  getWorkoutsListAge(userId: string, type: WorkoutListType): string | null {
    const db = this.getDb();
    const rows = db.getAllSync(
      `SELECT synced_at FROM cached_workouts WHERE user_id = ? AND type = ?`,
      [userId, type],
    ) as { synced_at: string }[];
    return rows[0]?.synced_at ?? null;
  }

  getCachedWorkoutDetail(
    userId: string,
    workoutId: string,
  ): CachedWorkoutDetail | null {
    const db = this.getDb();
    const rows = db.getAllSync(
      `SELECT user_id, workout_id, payload, synced_at FROM cached_workout_detail
       WHERE user_id = ? AND workout_id = ?`,
      [userId, workoutId],
    ) as {
      user_id: string;
      workout_id: string;
      payload: string;
      synced_at: string;
    }[];
    const row = rows[0];
    if (!row) return null;
    const workout = parseCachedWorkoutPayload(row.payload);
    if (!workout) {
      db.runSync(
        `DELETE FROM cached_workout_detail WHERE user_id = ? AND workout_id = ?`,
        [userId, workoutId],
      );
      return null;
    }
    return {
      userId: row.user_id,
      workoutId: row.workout_id,
      workout,
      syncedAt: row.synced_at,
    };
  }

  cacheWorkoutDetail(userId: string, workout: Workout): void {
    const db = this.getDb();
    const syncedAt = new Date().toISOString();
    db.runSync(
      `INSERT INTO cached_workout_detail (user_id, workout_id, payload, synced_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, workout_id) DO UPDATE SET
         payload = excluded.payload,
         synced_at = excluded.synced_at`,
      [userId, workout.id, JSON.stringify(workout), syncedAt],
    );
  }

  getCachedWorkoutHistory(
    userId: string,
    workoutId: string,
  ): CachedWorkoutHistory | null {
    const db = this.getDb();
    const rows = db.getAllSync(
      `SELECT user_id, workout_id, payload, synced_at FROM cached_workout_history
       WHERE user_id = ? AND workout_id = ?`,
      [userId, workoutId],
    ) as {
      user_id: string;
      workout_id: string;
      payload: string;
      synced_at: string;
    }[];
    const row = rows[0];
    if (!row) return null;
    return {
      userId: row.user_id,
      workoutId: row.workout_id,
      history: JSON.parse(row.payload) as WorkoutHistory,
      syncedAt: row.synced_at,
    };
  }

  cacheWorkoutHistory(
    userId: string,
    workoutId: string,
    history: WorkoutHistory,
  ): void {
    const db = this.getDb();
    const syncedAt = new Date().toISOString();
    db.runSync(
      `INSERT INTO cached_workout_history (user_id, workout_id, payload, synced_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, workout_id) DO UPDATE SET
         payload = excluded.payload,
         synced_at = excluded.synced_at`,
      [userId, workoutId, JSON.stringify(history), syncedAt],
    );
  }

  removeCachedWorkout(userId: string, workoutId: string): void {
    const db = this.getDb();
    db.withTransactionSync(() => {
      db.runSync(
        `DELETE FROM cached_workout_detail WHERE user_id = ? AND workout_id = ?`,
        [userId, workoutId],
      );
      db.runSync(
        `DELETE FROM cached_workout_history WHERE user_id = ? AND workout_id = ?`,
        [userId, workoutId],
      );
      // ⚠ INVARIANT: the cached quota counts every workout the user CREATED
      // (mirroring the server's `COUNT(*) WHERE created_by = userId`), so
      // `createWorkoutCommand` increments for all of them — including
      // coach-authored rows that deliberately never enter the `mine` slice.
      //
      // #442 documented the hazard that follows: the decrement only fires
      // where the row is FOUND, so a delete path reaching a row that is not in
      // `mine` would ratchet the count up without bringing it down. The sync
      // drain's terminal-failure reconciliation is exactly that path — a
      // coach-authored create (`?ctx=coach`) lives only in the coach library —
      // so the coach library is now swept here too, and its removal
      // decrements the `mine` quota that carried the bump.
      let removedFromMine = 0;
      // List slices store full payloads; rewrite the slice without the row.
      const slices = db.getAllSync(
        `SELECT type, payload, quota, synced_at FROM cached_workouts WHERE user_id = ?`,
        [userId],
      ) as {
        type: WorkoutListType;
        payload: string;
        quota: string | null;
        synced_at: string;
      }[];
      for (const slice of slices) {
        const list = JSON.parse(slice.payload) as Workout[];
        const filtered = list.filter((w) => w.id !== workoutId);
        if (filtered.length === list.length) continue;
        // The quota travels WITH the slice and has to move with it. Rewriting
        // the payload alone left `quota.used` reporting the pre-delete count,
        // so a free user who deleted their way back under the cap stayed
        // locked out by `useWorkoutTotalCapGate` ("You have 4 workouts" over a
        // list of 3) until the next successful refresh. Decrement by the
        // number actually removed, and never below zero.
        const removed = list.length - filtered.length;
        if (slice.type === "mine") removedFromMine = removed;
        const quota = slice.quota
          ? (JSON.parse(slice.quota) as WorkoutQuota)
          : null;
        const nextQuota: WorkoutQuota | null = quota
          ? { ...quota, used: Math.max(0, quota.used - removed) }
          : null;
        db.runSync(
          `UPDATE cached_workouts SET payload = ?, quota = ? WHERE user_id = ? AND type = ?`,
          [
            JSON.stringify(filtered),
            nextQuota ? JSON.stringify(nextQuota) : null,
            userId,
            slice.type,
          ],
        );
      }

      // The coach library is a DEDICATED slot, not a `cached_workouts` slice,
      // so the loop above never sees it. A coach-authored workout
      // (`showInOwnerLibrary: false`) is written only here, yet it still took
      // a `mine`-quota bump on create — so removing it has to give that back,
      // against `mine`, where the bump lives.
      const library = this.getCachedCoachWorkoutLibrary(userId);
      if (library) {
        const filteredLibrary = library.filter((w) => w.id !== workoutId);
        const removedFromLibrary = library.length - filteredLibrary.length;
        if (removedFromLibrary > 0) {
          this.cacheCoachWorkoutLibrary(userId, filteredLibrary);
          // Only when the row was NOT also in `mine`: a workout cannot
          // legitimately sit in both, but if it somehow did, the slice loop
          // has already decremented for it and doing so again would report
          // fewer workouts than the server holds.
          if (removedFromMine === 0) {
            const mineRows = db.getAllSync(
              `SELECT quota FROM cached_workouts WHERE user_id = ? AND type = 'mine'`,
              [userId],
            ) as { quota: string | null }[];
            const rawQuota = mineRows[0]?.quota;
            if (rawQuota) {
              const quota = JSON.parse(rawQuota) as WorkoutQuota;
              db.runSync(
                `UPDATE cached_workouts SET quota = ? WHERE user_id = ? AND type = 'mine'`,
                [
                  JSON.stringify({
                    ...quota,
                    used: Math.max(0, quota.used - removedFromLibrary),
                  }),
                  userId,
                ],
              );
            }
          }
        }
      }
    });
  }

  // -- Dashboard Cache (M1) --

  getCachedDashboard(userId: string): CachedDashboard | null {
    const db = this.getDb();
    const rows = db.getAllSync(
      `SELECT user_id, payload, synced_at FROM cached_dashboard WHERE user_id = ?`,
      [userId],
    ) as { user_id: string; payload: string; synced_at: string }[];
    const row = rows[0];
    if (!row) return null;
    return {
      userId: row.user_id,
      payload: JSON.parse(row.payload) as DashboardPayload,
      syncedAt: row.synced_at,
    };
  }

  cacheDashboard(userId: string, payload: DashboardPayload): void {
    const db = this.getDb();
    const syncedAt = new Date().toISOString();
    db.runSync(
      `INSERT INTO cached_dashboard (user_id, payload, synced_at) VALUES (?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET payload = excluded.payload, synced_at = excluded.synced_at`,
      [userId, JSON.stringify(payload), syncedAt],
    );
  }

  getDashboardAge(userId: string): string | null {
    const db = this.getDb();
    const rows = db.getAllSync(
      `SELECT synced_at FROM cached_dashboard WHERE user_id = ?`,
      [userId],
    ) as { synced_at: string }[];
    return rows[0]?.synced_at ?? null;
  }

  invalidateDashboard(userId: string): void {
    const db = this.getDb();
    db.runSync(`DELETE FROM cached_dashboard WHERE user_id = ?`, [userId]);
  }

  // -- Coach You Cache (10-trainer-features) --

  getCachedCoachOverview(userId: string): CoachOverview | null {
    const db = this.getDb();
    const rows = db.getAllSync(
      `SELECT payload FROM cached_coach_overview WHERE user_id = ?`,
      [userId],
    ) as { payload: string }[];
    const row = rows[0];
    if (!row) return null;
    return JSON.parse(row.payload) as CoachOverview;
  }

  cacheCoachOverview(userId: string, payload: CoachOverview): void {
    const db = this.getDb();
    const syncedAt = new Date().toISOString();
    db.runSync(
      `INSERT INTO cached_coach_overview (user_id, payload, synced_at) VALUES (?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET payload = excluded.payload, synced_at = excluded.synced_at`,
      [userId, JSON.stringify(payload), syncedAt],
    );
  }

  getCoachOverviewAge(userId: string): string | null {
    const db = this.getDb();
    const rows = db.getAllSync(
      `SELECT synced_at FROM cached_coach_overview WHERE user_id = ?`,
      [userId],
    ) as { synced_at: string }[];
    return rows[0]?.synced_at ?? null;
  }

  // -- Client Detail Cache (M8 Coach Phase 5) --

  getCachedClientDetail(userId: string, clientId: string): ClientDetail | null {
    const db = this.getDb();
    const rows = db.getAllSync(
      `SELECT payload FROM cached_client_detail WHERE user_id = ? AND client_id = ?`,
      [userId, clientId],
    ) as { payload: string }[];
    const row = rows[0];
    if (!row) return null;
    return JSON.parse(row.payload) as ClientDetail;
  }

  cacheClientDetail(
    userId: string,
    clientId: string,
    payload: ClientDetail,
  ): void {
    const db = this.getDb();
    const syncedAt = new Date().toISOString();
    db.runSync(
      `INSERT INTO cached_client_detail (user_id, client_id, payload, synced_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, client_id) DO UPDATE SET payload = excluded.payload, synced_at = excluded.synced_at`,
      [userId, clientId, JSON.stringify(payload), syncedAt],
    );
  }

  getClientDetailAge(userId: string, clientId: string): string | null {
    const db = this.getDb();
    const rows = db.getAllSync(
      `SELECT synced_at FROM cached_client_detail WHERE user_id = ? AND client_id = ?`,
      [userId, clientId],
    ) as { synced_at: string }[];
    return rows[0]?.synced_at ?? null;
  }

  invalidateClientDetail(userId: string, clientId: string): void {
    const db = this.getDb();
    db.runSync(
      `DELETE FROM cached_client_detail WHERE user_id = ? AND client_id = ?`,
      [userId, clientId],
    );
  }

  // -- Clients Roster Cache (10-trainer-features) --

  getCachedTrainerClients(userId: string): TrainerClient[] | null {
    const db = this.getDb();
    const rows = db.getAllSync(
      `SELECT payload FROM cached_trainer_clients WHERE user_id = ?`,
      [userId],
    ) as { payload: string }[];
    const row = rows[0];
    if (!row) return null;
    return JSON.parse(row.payload) as TrainerClient[];
  }

  cacheTrainerClients(userId: string, payload: TrainerClient[]): void {
    const db = this.getDb();
    const syncedAt = new Date().toISOString();
    db.runSync(
      `INSERT INTO cached_trainer_clients (user_id, payload, synced_at) VALUES (?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET payload = excluded.payload, synced_at = excluded.synced_at`,
      [userId, JSON.stringify(payload), syncedAt],
    );
  }

  getTrainerClientsAge(userId: string): string | null {
    const db = this.getDb();
    const rows = db.getAllSync(
      `SELECT synced_at FROM cached_trainer_clients WHERE user_id = ?`,
      [userId],
    ) as { synced_at: string }[];
    return rows[0]?.synced_at ?? null;
  }

  invalidateTrainerClients(userId: string): void {
    const db = this.getDb();
    db.runSync(`DELETE FROM cached_trainer_clients WHERE user_id = ?`, [
      userId,
    ]);
  }

  // -- Programmes List Cache (19-programs, Phase 9 mobile — coach F1) --

  getCachedPrograms(userId: string): ProgramSummary[] | null {
    const db = this.getDb();
    const rows = db.getAllSync(
      `SELECT payload FROM cached_programs WHERE user_id = ?`,
      [userId],
    ) as { payload: string }[];
    const row = rows[0];
    if (!row) return null;
    return JSON.parse(row.payload) as ProgramSummary[];
  }

  cachePrograms(userId: string, payload: ProgramSummary[]): void {
    const db = this.getDb();
    const syncedAt = new Date().toISOString();
    db.runSync(
      `INSERT INTO cached_programs (user_id, payload, synced_at) VALUES (?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET payload = excluded.payload, synced_at = excluded.synced_at`,
      [userId, JSON.stringify(payload), syncedAt],
    );
  }

  getProgramsAge(userId: string): string | null {
    const db = this.getDb();
    const rows = db.getAllSync(
      `SELECT synced_at FROM cached_programs WHERE user_id = ?`,
      [userId],
    ) as { synced_at: string }[];
    return rows[0]?.synced_at ?? null;
  }

  // -- Notifications Cache (09) --

  getCachedNotifications(limit = 100): Notification[] {
    const db = this.getDb();
    const rows = db.getAllSync(
      `SELECT id, type, title, body, deep_link, data_json,
              related_entity_type, related_entity_id, read_at, created_at
       FROM cached_notifications
       ORDER BY created_at DESC, id DESC
       LIMIT ?`,
      [limit],
    ) as CachedNotificationRow[];
    return rows.map(rowToNotification);
  }

  cacheNotifications(notifications: Notification[]): void {
    const db = this.getDb();
    // Upsert each row (server-truth wins on conflict), then prune to the
    // newest 100 by created_at — the design.md § SQLite cache LRU bound.
    db.withTransactionSync(() => {
      for (const n of notifications) {
        db.runSync(
          `INSERT INTO cached_notifications
             (id, type, title, body, deep_link, data_json,
              related_entity_type, related_entity_id, read_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             type = excluded.type,
             title = excluded.title,
             body = excluded.body,
             deep_link = excluded.deep_link,
             data_json = excluded.data_json,
             related_entity_type = excluded.related_entity_type,
             related_entity_id = excluded.related_entity_id,
             -- COALESCE so a refresh write-through can't reset an
             -- optimistic read back to unread before the mark-read flushes
             -- (the server returns read_at=null until the queue drains).
             -- Keeps locked-decision-#3's "offline-tap moment lives in the
             -- local cache" invariant — and the bell badge's
             -- getCachedUnreadCount() honest (Inspector Brad).
             read_at = COALESCE(cached_notifications.read_at, excluded.read_at),
             created_at = excluded.created_at`,
          [
            n.id,
            n.type,
            n.title,
            n.body,
            n.deepLink,
            JSON.stringify(n.data ?? {}),
            n.relatedEntityType,
            n.relatedEntityId,
            n.readAt,
            n.createdAt,
          ],
        );
      }
      db.runSync(
        `DELETE FROM cached_notifications
         WHERE id NOT IN (
           SELECT id FROM cached_notifications
           ORDER BY created_at DESC, id DESC
           LIMIT 100
         )`,
      );
    });
  }

  dropNotificationsMissingFrom(page: Notification[], isWhole: boolean): void {
    const oldest = page.at(-1)?.createdAt;
    if (!isWhole && oldest === undefined) return;
    this.getDb().runSync(
      `DELETE FROM cached_notifications
       WHERE created_at > ? AND id NOT IN (SELECT value FROM json_each(?))`,
      [isWhole ? "" : oldest!, JSON.stringify(page.map((n) => n.id))],
    );
  }

  getCachedUnreadCount(): number {
    const db = this.getDb();
    const rows = db.getAllSync(
      `SELECT COUNT(*) AS total FROM cached_notifications WHERE read_at IS NULL`,
    ) as { total: number }[];
    return rows[0]?.total ?? 0;
  }

  /**
   * Optimistically mark a cached row read. Uses COALESCE semantics —
   * only stamps `read_at` when it's currently null — to mirror the
   * server's `COALESCE(read_at, NOW())` so an offline mark + later
   * replay preserves the original read moment (locked decision #3).
   */
  markCachedNotificationRead(id: string, readAt: string): void {
    const db = this.getDb();
    db.runSync(
      `UPDATE cached_notifications
       SET read_at = COALESCE(read_at, ?)
       WHERE id = ?`,
      [readAt, id],
    );
  }

  markAllCachedNotificationsRead(readAt: string): void {
    const db = this.getDb();
    db.runSync(
      `UPDATE cached_notifications
       SET read_at = COALESCE(read_at, ?)
       WHERE read_at IS NULL`,
      [readAt],
    );
  }

  removeCachedNotification(id: string, seenAt: string): void {
    const db = this.getDb();
    db.withTransactionSync(() => {
      this.rememberRemoved(id, seenAt);
      db.runSync(`DELETE FROM cached_notifications WHERE id = ?`, [id]);
    });
  }

  removeCachedNotificationsUpTo(seenAt: string): void {
    const db = this.getDb();
    db.withTransactionSync(() => {
      this.rememberRemoved(ALL_NOTIFICATIONS, seenAt);
      // "Clear all" covers these now.
      db.runSync(
        `DELETE FROM removed_notifications WHERE id != ? AND seen_at <= ?`,
        [ALL_NOTIFICATIONS, seenAt],
      );
      db.runSync(`DELETE FROM cached_notifications WHERE created_at <= ?`, [
        seenAt,
      ]);
    });
  }

  private rememberRemoved(id: string, seenAt: string): void {
    this.getDb().runSync(
      `INSERT INTO removed_notifications (id, seen_at) VALUES (?, ?)
       ON CONFLICT(id) DO UPDATE SET seen_at = MAX(seen_at, excluded.seen_at)`,
      [id, seenAt],
    );
  }

  getNotificationRemovals(): NotificationRemovals {
    const rows = this.getDb().getAllSync(
      `SELECT id, seen_at FROM removed_notifications`,
    ) as { id: string; seen_at: string }[];
    const ids = new Map(rows.map((r) => [r.id, r.seen_at]));
    const upTo = ids.get(ALL_NOTIFICATIONS) ?? null;
    ids.delete(ALL_NOTIFICATIONS);
    return { upTo, ids };
  }

  getCachedNotificationPreferences(): NotificationPreferences | null {
    const db = this.getDb();
    const rows = db.getAllSync(
      `SELECT prefs_json FROM cached_notification_preferences WHERE id = 1`,
    ) as { prefs_json: string }[];
    const row = rows[0];
    if (!row) return null;
    try {
      return normalizePreferences(
        JSON.parse(row.prefs_json) as Record<string, unknown>,
      );
    } catch {
      return null;
    }
  }

  cacheNotificationPreferences(preferences: NotificationPreferences): void {
    const db = this.getDb();
    const syncedAt = new Date().toISOString();
    db.runSync(
      `INSERT INTO cached_notification_preferences (id, prefs_json, synced_at)
       VALUES (1, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         prefs_json = excluded.prefs_json,
         synced_at = excluded.synced_at`,
      [JSON.stringify(preferences), syncedAt],
    );
  }

  // -- Home / Progress cache (M4 — 06-progress-goals) --
  getCachedHome(userId: string): HomePayload | null {
    return this.readBlob<HomePayload>("cached_home", userId);
  }
  getHomeAge(userId: string): string | null {
    return this.readBlobSyncedAt("cached_home", userId);
  }
  cacheHome(userId: string, payload: HomePayload): void {
    this.writeBlob("cached_home", userId, payload);
  }
  invalidateHome(userId: string): void {
    this.getDb().runSync(`DELETE FROM cached_home WHERE user_id = ?`, [userId]);
  }

  // -- Goals cache (M16 — Athlete Training page) --
  getCachedGoals(userId: string): Goal[] | null {
    return this.readBlob<Goal[]>("cached_goals", userId);
  }
  getGoalsAge(userId: string): string | null {
    return this.readBlobSyncedAt("cached_goals", userId);
  }
  cacheGoals(userId: string, goals: Goal[]): void {
    this.writeBlob("cached_goals", userId, goals);
  }
  invalidateGoals(userId: string): void {
    this.getDb().runSync(`DELETE FROM cached_goals WHERE user_id = ?`, [
      userId,
    ]);
  }

  // -- Coach Workout library cache (Workout Authoring v2, S3) --
  getCachedCoachWorkoutLibrary(userId: string): Workout[] | null {
    return this.readBlob<Workout[]>("cached_coach_workout_library", userId);
  }
  cacheCoachWorkoutLibrary(userId: string, workouts: Workout[]): void {
    this.writeBlob("cached_coach_workout_library", userId, workouts);
  }

  getCachedStreaks(userId: string): Streak[] {
    return this.readBlob<Streak[]>("cached_streaks", userId) ?? [];
  }
  cacheStreaks(userId: string, streaks: Streak[]): void {
    this.writeBlob("cached_streaks", userId, streaks);
  }

  getCachedAchievements(userId: string): Achievement[] {
    return this.readBlob<Achievement[]>("cached_achievements", userId) ?? [];
  }
  cacheAchievements(userId: string, achievements: Achievement[]): void {
    this.writeBlob("cached_achievements", userId, achievements);
  }

  getCachedBodyTrend(userId: string): BodyTrendPoint[] {
    return this.readBlob<BodyTrendPoint[]>("cached_body_trend", userId) ?? [];
  }
  cacheBodyTrend(userId: string, series: BodyTrendPoint[]): void {
    this.writeBlob("cached_body_trend", userId, series);
  }

  getCachedVolumeStats(userId: string): VolumeStats | null {
    return this.readBlob<VolumeStats>("cached_volume_stats", userId);
  }
  cacheVolumeStats(userId: string, stats: VolumeStats): void {
    this.writeBlob("cached_volume_stats", userId, stats);
  }

  getCachedHabitCompletions(
    userId: string,
    opts?: { goalId?: string; since?: string },
  ): HabitCompletion[] {
    const db = this.getDb();
    const clauses = ["user_id = ?"];
    const params: (string | number)[] = [userId];
    if (opts?.goalId) {
      clauses.push("goal_id = ?");
      params.push(opts.goalId);
    }
    if (opts?.since) {
      clauses.push("day >= ?");
      params.push(opts.since);
    }
    const rows = db.getAllSync(
      `SELECT id, user_id, goal_id, day, completed_at, value FROM cached_habit_completions
       WHERE ${clauses.join(" AND ")} ORDER BY day DESC`,
      params,
    ) as {
      id: string;
      user_id: string;
      goal_id: string;
      day: string;
      completed_at: string;
      value: number | null;
    }[];
    return rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      goalId: r.goal_id,
      completedAt: r.completed_at,
      // The `day` column IS the authoritative user-local day (server's
      // local_completed_date, or the optimistic toggle's `day`). Surface it so
      // consumers bucket by it instead of re-slicing completedAt as UTC.
      localCompletedDate: r.day,
      value: r.value,
    }));
  }
  cacheHabitCompletions(userId: string, rows: HabitCompletion[]): void {
    const db = this.getDb();
    db.runSync(`DELETE FROM cached_habit_completions WHERE user_id = ?`, [
      userId,
    ]);
    for (const r of rows) {
      // Prefer the server's authoritative user-local day; only fall back to a
      // UTC slice when a row predates the field. (Slicing alone drops tz ≥ +12
      // toggles the server clamped to a different UTC day.)
      const day = r.localCompletedDate ?? r.completedAt.slice(0, 10);
      db.runSync(
        `INSERT INTO cached_habit_completions (id, user_id, goal_id, day, completed_at, value)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, goal_id, day) DO UPDATE SET
           id = excluded.id, completed_at = excluded.completed_at, value = excluded.value`,
        [r.id, r.userId, r.goalId, day, r.completedAt, r.value],
      );
    }
  }
  upsertHabitCompletion(row: {
    id: string;
    userId: string;
    goalId: string;
    day: string;
    completedAt: string;
    value: number | null;
  }): void {
    this.getDb().runSync(
      `INSERT INTO cached_habit_completions (id, user_id, goal_id, day, completed_at, value)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, goal_id, day) DO UPDATE SET
         completed_at = excluded.completed_at, value = excluded.value`,
      [row.id, row.userId, row.goalId, row.day, row.completedAt, row.value],
    );
  }
  removeHabitCompletion(userId: string, goalId: string, day: string): void {
    this.getDb().runSync(
      `DELETE FROM cached_habit_completions WHERE user_id = ? AND goal_id = ? AND day = ?`,
      [userId, goalId, day],
    );
  }

  getHabitConfigs(userId: string): HabitConfig[] {
    const rows = this.getDb().getAllSync(
      `SELECT payload FROM cached_habit_configs WHERE user_id = ?`,
      [userId],
    ) as { payload: string }[];
    return rows.map((r) => JSON.parse(r.payload) as HabitConfig);
  }
  cacheHabitConfigs(userId: string, configs: HabitConfig[]): void {
    const db = this.getDb();
    db.runSync(`DELETE FROM cached_habit_configs WHERE user_id = ?`, [userId]);
    const now = new Date().toISOString();
    for (const c of configs) {
      db.runSync(
        `INSERT INTO cached_habit_configs (user_id, category, payload, synced_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(user_id, category) DO UPDATE SET
           payload = excluded.payload, synced_at = excluded.synced_at`,
        [userId, c.category, JSON.stringify(c), now],
      );
    }
  }
  upsertHabitConfig(userId: string, config: HabitConfig): void {
    this.getDb().runSync(
      `INSERT INTO cached_habit_configs (user_id, category, payload, synced_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, category) DO UPDATE SET
         payload = excluded.payload, synced_at = excluded.synced_at`,
      [
        userId,
        config.category,
        JSON.stringify(config),
        new Date().toISOString(),
      ],
    );
  }
  removeHabitConfig(userId: string, category: string): void {
    this.getDb().runSync(
      `DELETE FROM cached_habit_configs WHERE user_id = ? AND category = ?`,
      [userId, category],
    );
  }

  swapLocalHabitGoalId(localGoalId: string, serverGoalId: string): void {
    if (localGoalId === serverGoalId) return;
    const db = this.getDb();
    db.withTransactionSync(() => {
      // Re-key any cached completion rows written under the local goalId.
      // INSERT-then-DELETE (not `UPDATE goal_id`) so a row a concurrent
      // refresh already pulled under the server goalId for the same day
      // wins cleanly via the (user_id, goal_id, day) unique index, instead
      // of a raw UPDATE throwing a constraint violation.
      const rows = db.getAllSync(
        `SELECT id, user_id, day, completed_at, value FROM cached_habit_completions
         WHERE goal_id = ?`,
        [localGoalId],
      ) as {
        id: string;
        user_id: string;
        day: string;
        completed_at: string;
        value: number | null;
      }[];
      for (const r of rows) {
        db.runSync(
          `INSERT INTO cached_habit_completions (id, user_id, goal_id, day, completed_at, value)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id, goal_id, day) DO UPDATE SET
             id = excluded.id, completed_at = excluded.completed_at, value = excluded.value`,
          [r.id, r.user_id, serverGoalId, r.day, r.completed_at, r.value],
        );
      }
      db.runSync(`DELETE FROM cached_habit_completions WHERE goal_id = ?`, [
        localGoalId,
      ]);

      // Re-point any queued /habit-completions mutation still addressed to
      // the local goalId — POST carries it in the JSON payload; DELETE
      // carries it in BOTH the payload and the query-string endpoint. Only
      // pending/failed rows are rewritable (mirrors updateMutationPayload —
      // an in-flight entry may already be mid-flush; completed/blocked ones
      // are done).
      const queued = db.getAllSync(
        `SELECT id, payload, endpoint FROM sync_queue
         WHERE entity_type = 'habit_completion' AND status IN ('pending', 'failed')`,
      ) as { id: number; payload: string; endpoint: string }[];
      for (const q of queued) {
        let payload: { goalId?: string } | null = null;
        try {
          payload = JSON.parse(q.payload) as { goalId?: string };
        } catch {
          continue; // malformed row — leave untouched, never crash the swap
        }
        if (payload?.goalId !== localGoalId) continue;

        const newPayload = { ...payload, goalId: serverGoalId };
        // The DELETE endpoint embeds goalId as a query param — rewrite that
        // too, or the drain would PATCH the local id back onto the URL even
        // after the payload is fixed.
        const newEndpoint = q.endpoint.replace(
          `goalId=${encodeURIComponent(localGoalId)}`,
          `goalId=${encodeURIComponent(serverGoalId)}`,
        );
        db.runSync(
          `UPDATE sync_queue SET payload = ?, endpoint = ? WHERE id = ?`,
          [JSON.stringify(newPayload), newEndpoint, q.id],
        );
      }
      // entity_id is `${goalId}:${day}` — re-key it too so a later toggle on
      // the same (goal, day) de-dupes against this row's identity correctly.
      db.runSync(
        `UPDATE sync_queue SET entity_id = ? || substr(entity_id, instr(entity_id, ':'))
         WHERE entity_type = 'habit_completion' AND status IN ('pending', 'failed')
           AND entity_id LIKE ? || ':%'`,
        [serverGoalId, localGoalId],
      );
    });
  }

  /** Shared JSON-blob slot read (cached_home/streaks/achievements). */
  private readBlob<T>(table: string, userId: string): T | null {
    const rows = this.getDb().getAllSync(
      `SELECT payload FROM ${table} WHERE user_id = ?`,
      [userId],
    ) as { payload: string }[];
    return rows[0] ? (JSON.parse(rows[0].payload) as T) : null;
  }
  private readBlobSyncedAt(table: string, userId: string): string | null {
    const rows = this.getDb().getAllSync(
      `SELECT synced_at FROM ${table} WHERE user_id = ?`,
      [userId],
    ) as { synced_at: string }[];
    return rows[0]?.synced_at ?? null;
  }
  private writeBlob(table: string, userId: string, payload: unknown): void {
    this.getDb().runSync(
      `INSERT INTO ${table} (user_id, payload, synced_at) VALUES (?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET payload = excluded.payload, synced_at = excluded.synced_at`,
      [userId, JSON.stringify(payload), new Date().toISOString()],
    );
  }

  // -- Profile-Page Cache (M6) --

  getCachedProfilePage(userId: string): CachedProfilePage | null {
    const db = this.getDb();
    const rows = db.getAllSync(
      `SELECT user_id, payload, synced_at FROM cached_profile_page WHERE user_id = ?`,
      [userId],
    ) as { user_id: string; payload: string; synced_at: string }[];
    const row = rows[0];
    if (!row) return null;
    return {
      userId: row.user_id,
      payload: JSON.parse(row.payload) as ProfilePageData,
      syncedAt: row.synced_at,
    };
  }

  cacheProfilePage(userId: string, payload: ProfilePageData): void {
    const db = this.getDb();
    const syncedAt = new Date().toISOString();
    db.runSync(
      `INSERT INTO cached_profile_page (user_id, payload, synced_at) VALUES (?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET payload = excluded.payload, synced_at = excluded.synced_at`,
      [userId, JSON.stringify(payload), syncedAt],
    );
  }

  getProfilePageAge(userId: string): string | null {
    const db = this.getDb();
    const rows = db.getAllSync(
      `SELECT synced_at FROM cached_profile_page WHERE user_id = ?`,
      [userId],
    ) as { synced_at: string }[];
    return rows[0]?.synced_at ?? null;
  }

  invalidateProfilePage(userId: string): void {
    const db = this.getDb();
    db.runSync(`DELETE FROM cached_profile_page WHERE user_id = ?`, [userId]);
  }

  // -- Onboarding cache --

  getCachedOnboarding(userId: string): OnboardingState | null {
    const row = this.getDb().getFirstSync(
      `SELECT payload FROM cached_onboarding WHERE user_id = ?`,
      [userId],
    ) as { payload: string } | null;
    if (!row) return null;
    try {
      return JSON.parse(row.payload) as OnboardingState;
    } catch {
      return null;
    }
  }

  cacheOnboarding(userId: string, state: OnboardingState): void {
    this.getDb().runSync(
      `INSERT INTO cached_onboarding (user_id, payload, synced_at) VALUES (?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET payload = excluded.payload, synced_at = excluded.synced_at`,
      [userId, JSON.stringify(state), new Date().toISOString()],
    );
  }

  clearCachedOnboarding(userId: string): void {
    this.getDb().runSync(`DELETE FROM cached_onboarding WHERE user_id = ?`, [
      userId,
    ]);
  }

  // -- Active Session (M3) --

  getActiveSession(userId: string): WorkoutSession | null {
    return this.loadSessionForUser(userId, true);
  }

  getLatestSession(userId: string): WorkoutSession | null {
    return this.loadSessionForUser(userId, false);
  }

  private loadSessionForUser(
    userId: string,
    onlyInProgress: boolean,
  ): WorkoutSession | null {
    const db = this.getDb();
    const where = onlyInProgress
      ? `WHERE user_id = ? AND status = 'in_progress'`
      : `WHERE user_id = ?`;
    const sessionRows = db.getAllSync(
      `SELECT id, user_id, workout_id, template_variation_kind, name, status, started_at, completed_at, notes,
              activity_environment, location_name, retrospective_completed_at,
              retrospective_duration_seconds,
              client_id, client_name, client_initials
       FROM active_sessions
       ${where}
       ORDER BY updated_at DESC
       LIMIT 1`,
      [userId],
    ) as ActiveSessionRow[];
    const sessionRow = sessionRows[0];
    if (!sessionRow) return null;

    const exerciseRows = db.getAllSync(
      `SELECT id, session_id, exercise_id, exercise_name, exercise_category, sort_order,
              superset_group, is_substituted, original_exercise_id, notes
       FROM session_exercises
       WHERE session_id = ?
       ORDER BY sort_order ASC`,
      [sessionRow.id],
    ) as SessionExerciseRow[];

    const exerciseIds = exerciseRows.map((r) => r.id);
    const setRowsByExercise = new Map<string, ExerciseSetRow[]>();
    if (exerciseIds.length > 0) {
      const placeholders = exerciseIds.map(() => "?").join(", ");
      const setRows = db.getAllSync(
        `SELECT id, session_exercise_id, set_number, weight_kg, reps, rpe,
                duration_seconds, distance_meters, is_completed, completed_at
         FROM exercise_sets
         WHERE session_exercise_id IN (${placeholders})
         ORDER BY set_number ASC`,
        exerciseIds,
      ) as ExerciseSetRow[];
      for (const row of setRows) {
        const existing = setRowsByExercise.get(row.session_exercise_id) ?? [];
        existing.push(row);
        setRowsByExercise.set(row.session_exercise_id, existing);
      }
    }

    const exercises: SessionExercise[] = exerciseRows.map((row) => ({
      id: row.id,
      sessionId: row.session_id,
      exerciseId: row.exercise_id,
      exerciseName: row.exercise_name,
      category: (row.exercise_category ??
        this.getCachedExercise(row.exercise_id)?.category) as
        | SessionExercise["category"]
        | undefined,
      sortOrder: row.sort_order,
      supersetGroup: row.superset_group,
      isSubstituted: row.is_substituted === 1,
      originalExerciseId: row.original_exercise_id,
      notes: row.notes,
      sets: (setRowsByExercise.get(row.id) ?? []).map(toExerciseSet),
    }));

    return {
      id: sessionRow.id,
      userId: sessionRow.user_id,
      workoutId: sessionRow.workout_id,
      templateVariationKind: sessionRow.template_variation_kind,
      name: sessionRow.name,
      status: sessionRow.status as SessionStatus,
      startedAt: sessionRow.started_at,
      completedAt: sessionRow.completed_at,
      activityEnvironment: sessionRow.activity_environment as
        | "indoor"
        | "outdoor"
        | null,
      locationName: sessionRow.location_name,
      retrospectiveCompletedAt: sessionRow.retrospective_completed_at,
      retrospectiveDurationSeconds: sessionRow.retrospective_duration_seconds,
      notes: sessionRow.notes,
      exercises,
      // M18 coach Start-live context (null for a normal athlete session).
      withClient: sessionRow.client_id
        ? {
            id: sessionRow.client_id,
            name: sessionRow.client_name ?? "",
            initials: sessionRow.client_initials ?? "",
          }
        : null,
    };
  }

  // -- Training log (PER-141) --

  saveTrainingLogEntry(userId: string, saved: WorkoutSession): void {
    if (saved.status !== "completed" || saved.withClient) return;
    const linked = this.getDb().getFirstSync(
      `SELECT server_id FROM training_log_ids WHERE local_id = ?`,
      [saved.id],
    ) as { server_id: string } | null;
    // A Together finish never goes through POST /sessions/record: its
    // confirmed server id arrives as `together.historyId` instead.
    const serverId = saved.together?.historyId ?? linked?.server_id;
    if (saved.together?.historyId && saved.together.historyId !== saved.id)
      this.getDb().runSync(
        `INSERT OR REPLACE INTO training_log_ids (local_id, server_id)
         VALUES (?, ?)`,
        [saved.id, saved.together.historyId],
      );
    const session =
      serverId && serverId !== saved.id
        ? renameSession(saved, saved.id, serverId)
        : saved;
    this.getDb().runSync(
      `INSERT INTO training_log (id, user_id, started_at, payload, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         started_at = excluded.started_at,
         payload = excluded.payload,
         updated_at = excluded.updated_at
       WHERE training_log.user_id = excluded.user_id`,
      [
        session.id,
        userId,
        session.startedAt,
        JSON.stringify(session),
        new Date().toISOString(),
      ],
    );
    // The log covers the phone from its earliest live workout: one saved
    // before any screen first read the log must not postdate `since`. A
    // back-dated (retrospective) workout says when it happened, not when
    // the phone started keeping a log, so it counts from when it was logged.
    const since = this.getTrainingLogSince(userId);
    const at = trainingLogStart(saved);
    if (since == null || Date.parse(at) < Date.parse(since))
      this.getDb().runSync(
        `INSERT INTO training_log_since (user_id, since) VALUES (?, ?)
         ON CONFLICT(user_id) DO UPDATE SET since = excluded.since`,
        [userId, at],
      );
  }

  linkTrainingLogSessionId(localId: string, serverId: string): void {
    if (localId === serverId) return;
    const db = this.getDb();
    db.withTransactionSync(() => {
      db.runSync(
        `INSERT OR REPLACE INTO training_log_ids (local_id, server_id)
         VALUES (?, ?)`,
        [localId, serverId],
      );
      this.renameTrainingLogRow(localId, serverId);
    });
  }

  /** Move a training-log row to a new id, nested session ids included. */
  private renameTrainingLogRow(localId: string, serverId: string): void {
    const db = this.getDb();
    const logged = db.getFirstSync(
      `SELECT payload FROM training_log WHERE id = ?`,
      [localId],
    ) as { payload: string } | null;
    if (!logged) return;
    const renamed = renameSession(
      JSON.parse(logged.payload) as WorkoutSession,
      localId,
      serverId,
    );
    db.runSync(`DELETE FROM training_log WHERE id = ?`, [serverId]);
    db.runSync(`UPDATE training_log SET id = ?, payload = ? WHERE id = ?`, [
      serverId,
      JSON.stringify(renamed),
      localId,
    ]);
  }

  getTrainingLogRecords(
    userId: string,
    sessionIds: readonly string[],
  ): Record<string, RecordResponseSummaryPR[]> {
    const out: Record<string, RecordResponseSummaryPR[]> = {};
    if (!sessionIds.length) return out;
    const db = this.getDb();
    const marks = sessionIds.map(() => "?").join(", ");
    // Every id a logged workout's records may sit under: its own, and the
    // local ids linked to it.
    const aliases = db.getAllSync(
      `SELECT local_id, server_id FROM training_log_ids
       WHERE server_id IN (${marks})`,
      [...sessionIds],
    ) as { local_id: string; server_id: string }[];
    const owner = new Map<string, string>(sessionIds.map((id) => [id, id]));
    for (const a of aliases) owner.set(a.local_id, a.server_id);
    const keys = [...owner.keys()];
    const rows = db.getAllSync(
      `SELECT session_id, payload FROM training_log_records
       WHERE user_id = ? AND session_id IN (${keys.map(() => "?").join(", ")})`,
      [userId, ...keys],
    ) as { session_id: string; payload: string }[];
    for (const row of rows) {
      const id = owner.get(row.session_id)!;
      // A server-keyed answer wins over the local one for the same workout.
      if (out[id] && row.session_id !== id) continue;
      out[id] = JSON.parse(row.payload) as RecordResponseSummaryPR[];
    }
    return out;
  }

  getTrainingLog(
    userId: string,
    range: { from?: string; to?: string } = {},
  ): WorkoutSession[] {
    const from = range.from ? Date.parse(range.from) : -Infinity;
    const to = range.to ? Date.parse(range.to) : Infinity;
    // Bound the read in SQL (the (user_id, started_at) index) so a screen
    // parses only the window it shows, never the whole history. ISO strings
    // compare in time order; a day's margin each side covers a start stored
    // with an offset, and the exact filter below trims it.
    const DAY = 86_400_000;
    const lo = Number.isFinite(from) ? new Date(from - DAY).toISOString() : "";
    const hi = Number.isFinite(to) ? new Date(to + DAY).toISOString() : "~";
    const rows = this.getDb().getAllSync(
      `SELECT payload FROM training_log
       WHERE user_id = ? AND started_at >= ? AND started_at <= ?
       ORDER BY started_at ASC`,
      [userId, lo, hi],
    ) as { payload: string }[];
    return rows
      .map((r) => JSON.parse(r.payload) as WorkoutSession)
      .filter((s) => {
        const t = Date.parse(s.startedAt);
        return t >= from && t <= to;
      });
  }

  getTrainingLogEntry(userId: string, id: string): WorkoutSession | null {
    const row = this.getDb().getFirstSync(
      `SELECT payload FROM training_log WHERE user_id = ? AND id = ?`,
      [userId, id],
    ) as { payload: string } | null;
    return row ? (JSON.parse(row.payload) as WorkoutSession) : null;
  }

  getTrainingLogSince(userId: string): string | null {
    const row = this.getDb().getFirstSync(
      `SELECT since FROM training_log_since WHERE user_id = ?`,
      [userId],
    ) as { since: string } | null;
    return row?.since ?? null;
  }

  markTrainingLogSince(userId: string, at: string): void {
    this.getDb().runSync(
      `INSERT OR IGNORE INTO training_log_since (user_id, since) VALUES (?, ?)`,
      [userId, at],
    );
  }

  getCachedYouRemote(
    userId: string,
    key: string,
  ): { payload: unknown; syncedAt: string } | null {
    const row = this.getDb().getFirstSync(
      `SELECT payload, synced_at FROM cached_you_remote WHERE user_id = ? AND key = ?`,
      [userId, key],
    ) as { payload: string; synced_at: string } | null;
    return row
      ? { payload: JSON.parse(row.payload), syncedAt: row.synced_at }
      : null;
  }

  cacheYouRemote(userId: string, key: string, payload: unknown): void {
    this.getDb().runSync(
      `INSERT INTO cached_you_remote (user_id, key, payload, synced_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, key) DO UPDATE SET payload = excluded.payload, synced_at = excluded.synced_at`,
      [userId, key, JSON.stringify(payload), new Date().toISOString()],
    );
  }

  getCachedMyCoaches(userId: string): MyCoaching | null {
    const row = this.getDb().getFirstSync(
      `SELECT payload FROM cached_my_coaches WHERE user_id = ?`,
      [userId],
    ) as { payload: string } | null;
    return row ? (JSON.parse(row.payload) as MyCoaching) : null;
  }

  cacheMyCoaches(userId: string, value: MyCoaching): void {
    this.getDb().runSync(
      `INSERT INTO cached_my_coaches (user_id, payload, synced_at) VALUES (?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET payload = excluded.payload, synced_at = excluded.synced_at`,
      [userId, JSON.stringify(value), new Date().toISOString()],
    );
  }

  removeCachedMyCoach(userId: string, relationshipId: string): void {
    const cached = this.getCachedMyCoaches(userId);
    if (!cached) return;
    this.cacheMyCoaches(userId, {
      ...cached,
      coaches: cached.coaches.filter(
        (c) => c.relationshipId !== relationshipId,
      ),
    });
  }

  getCachedFormRequests(userId: string): AthleteFormRequests | null {
    const row = this.getDb().getFirstSync(
      `SELECT payload FROM cached_form_requests WHERE user_id = ?`,
      [userId],
    ) as { payload: string } | null;
    return row ? (JSON.parse(row.payload) as AthleteFormRequests) : null;
  }

  cacheFormRequests(userId: string, value: AthleteFormRequests): void {
    this.getDb().runSync(
      `INSERT INTO cached_form_requests (user_id, payload, synced_at) VALUES (?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET payload = excluded.payload, synced_at = excluded.synced_at`,
      [userId, JSON.stringify(value), new Date().toISOString()],
    );
  }

  getLocalFormStates(userId: string): LocalFormState[] {
    const rows = this.getDb().getAllSync(
      `SELECT payload FROM form_request_local WHERE user_id = ? ORDER BY updated_at`,
      [userId],
    ) as { payload: string }[];
    return rows.map((r) => JSON.parse(r.payload) as LocalFormState);
  }

  saveLocalFormState(userId: string, state: LocalFormState): void {
    this.getDb().runSync(
      `INSERT INTO form_request_local (user_id, request_id, payload, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, request_id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at`,
      [userId, state.requestId, JSON.stringify(state), state.updatedAt],
    );
  }

  removeLocalFormState(userId: string, requestId: string): void {
    this.getDb().runSync(
      `DELETE FROM form_request_local WHERE user_id = ? AND request_id = ?`,
      [userId, requestId],
    );
  }

  // -- PER-136 (APP-E1): coach-client messages --

  getCachedChatThreads(userId: string): ChatThread[] {
    const rows = this.getDb().getAllSync(
      `SELECT payload FROM cached_chat_threads WHERE user_id = ?`,
      [userId],
    ) as { payload: string }[];
    return rows.map((r) => JSON.parse(r.payload) as ChatThread);
  }

  cacheChatThreads(userId: string, threads: ChatThread[]): void {
    const db = this.getDb();
    const now = new Date().toISOString();
    db.withTransactionSync(() => {
      db.runSync(`DELETE FROM cached_chat_threads WHERE user_id = ?`, [userId]);
      for (const t of threads) {
        db.runSync(
          `INSERT INTO cached_chat_threads (user_id, channel_id, payload, synced_at) VALUES (?, ?, ?, ?)`,
          [userId, t.channelId, JSON.stringify(t), now],
        );
      }
    });
  }

  getCachedChatMessages(userId: string, channelId: string): ChatMessage[] {
    const row = this.getDb().getFirstSync(
      `SELECT payload FROM cached_chat_messages WHERE user_id = ? AND channel_id = ?`,
      [userId, channelId],
    ) as { payload: string } | null;
    return row ? (JSON.parse(row.payload) as ChatMessage[]) : [];
  }

  cacheChatMessages(
    userId: string,
    channelId: string,
    messages: ChatMessage[],
  ): void {
    this.getDb().runSync(
      `INSERT INTO cached_chat_messages (user_id, channel_id, payload, synced_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, channel_id) DO UPDATE SET payload = excluded.payload, synced_at = excluded.synced_at`,
      [userId, channelId, JSON.stringify(messages), new Date().toISOString()],
    );
  }

  removeChatChannel(userId: string, channelId: string): void {
    const db = this.getDb();
    db.withTransactionSync(() => {
      db.runSync(
        `DELETE FROM cached_chat_threads WHERE user_id = ? AND channel_id = ?`,
        [userId, channelId],
      );
      db.runSync(
        `DELETE FROM cached_chat_messages WHERE user_id = ? AND channel_id = ?`,
        [userId, channelId],
      );
      db.runSync(
        `DELETE FROM chat_outbox WHERE user_id = ? AND channel_id = ?`,
        [userId, channelId],
      );
    });
  }

  getChatOutbox(userId: string): ChatOutboxItem[] {
    const rows = this.getDb().getAllSync(
      `SELECT payload FROM chat_outbox WHERE user_id = ? ORDER BY created_at`,
      [userId],
    ) as { payload: string }[];
    return rows.map((r) => JSON.parse(r.payload) as ChatOutboxItem);
  }

  saveChatOutboxItem(userId: string, item: ChatOutboxItem): void {
    this.getDb().runSync(
      `INSERT INTO chat_outbox (user_id, id, channel_id, payload, created_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_id, id) DO UPDATE SET payload = excluded.payload`,
      [userId, item.id, item.channelId, JSON.stringify(item), item.createdAt],
    );
  }

  removeChatOutboxItem(userId: string, id: string): void {
    this.getDb().runSync(
      `DELETE FROM chat_outbox WHERE user_id = ? AND id = ?`,
      [userId, id],
    );
  }

  cacheActiveSession(userId: string, session: WorkoutSession): void {
    const db = this.getDb();
    const now = new Date().toISOString();
    db.withTransactionSync(() => {
      // Wipe any prior in-progress session for the user. Single-active-
      // session invariant: cacheActiveSession replaces, never appends.
      const prior = db.getAllSync(
        `SELECT id FROM active_sessions
         WHERE user_id = ? AND id != ? AND status = 'in_progress'`,
        [userId, session.id],
      ) as { id: string }[];
      for (const row of prior) {
        db.runSync(`DELETE FROM active_sessions WHERE id = ?`, [row.id]);
      }

      // Inspector Brad PR #62 (high severity, belt-and-braces): if the
      // record-response cache slot carries a DIFFERENT session id
      // than the one being cached now, this is a session boundary
      // and the prior session's payload is stale. The container's
      // `localSessionId` guard is the primary fix, but clearing here
      // too means the cache slot can never carry stale data across a
      // session boundary regardless of poll timing. Mid-session
      // updates (same session.id) never touch the slot.
      db.runSync(
        `DELETE FROM record_responses
         WHERE user_id = ? AND payload NOT LIKE ?`,
        [userId, `%"localSessionId":"${session.id}"%`],
      );

      db.runSync(
        `INSERT INTO active_sessions
           (id, user_id, workout_id, template_variation_kind, name, status, started_at, completed_at,
            notes, activity_environment, location_name,
            retrospective_completed_at, retrospective_duration_seconds,
            client_id, client_name, client_initials, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           user_id = excluded.user_id,
           workout_id = excluded.workout_id,
           template_variation_kind = excluded.template_variation_kind,
           name = excluded.name,
           status = excluded.status,
           started_at = excluded.started_at,
           completed_at = excluded.completed_at,
           notes = excluded.notes,
           activity_environment = excluded.activity_environment,
           location_name = excluded.location_name,
           retrospective_completed_at = excluded.retrospective_completed_at,
           retrospective_duration_seconds = excluded.retrospective_duration_seconds,
           client_id = excluded.client_id,
           client_name = excluded.client_name,
           client_initials = excluded.client_initials,
           updated_at = excluded.updated_at`,
        [
          session.id,
          userId,
          session.workoutId,
          session.templateVariationKind ?? null,
          session.name,
          session.status,
          session.startedAt,
          session.completedAt,
          session.notes,
          session.activityEnvironment ?? null,
          session.locationName ?? null,
          session.retrospectiveCompletedAt ?? null,
          session.retrospectiveDurationSeconds ?? null,
          session.withClient?.id ?? null,
          session.withClient?.name ?? null,
          session.withClient?.initials ?? null,
          now,
          now,
        ],
      );

      // Replace nested rows wholesale — full upsert per
      // EXECUTION_PLAN § 3.4. Cascade handles old set rows.
      db.runSync(`DELETE FROM session_exercises WHERE session_id = ?`, [
        session.id,
      ]);

      for (const ex of session.exercises) {
        db.runSync(
          `INSERT INTO session_exercises
             (id, session_id, exercise_id, exercise_name, exercise_category, sort_order,
              superset_group, is_substituted, original_exercise_id, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            ex.id,
            session.id,
            ex.exerciseId,
            ex.exerciseName,
            ex.category ?? null,
            ex.sortOrder,
            ex.supersetGroup,
            ex.isSubstituted ? 1 : 0,
            ex.originalExerciseId,
            ex.notes,
          ],
        );
        for (const set of ex.sets) {
          db.runSync(
            `INSERT INTO exercise_sets
               (id, session_exercise_id, set_number, weight_kg, reps, rpe,
                duration_seconds, distance_meters, is_completed, completed_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              set.id,
              ex.id,
              set.setNumber,
              set.weightKg,
              set.reps,
              set.rpe,
              set.durationSeconds,
              set.distanceMeters,
              set.isCompleted ? 1 : 0,
              set.completedAt,
            ],
          );
        }
      }
    });
  }

  clearActiveSession(userId: string): void {
    const db = this.getDb();
    // Drop the row regardless of status — Summary's Continue button
    // retires a flushed `completed` / `cancelled` row, and the worker
    // calls this after a successful bulk-record swap. Also drop the
    // cached record-response so a fresh session doesn't render stale
    // PR/workoutsThisMonth data from the previous one.
    db.runSync(`DELETE FROM active_sessions WHERE user_id = ?`, [userId]);
    db.runSync(`DELETE FROM record_responses WHERE user_id = ?`, [userId]);
  }

  cacheRecordResponse(userId: string, response: RecordResponseSummary): void {
    const db = this.getDb();
    // PER-141: keep this workout's records with it (the PR cache keeps only
    // each lift's latest best).
    db.runSync(
      `INSERT INTO training_log_records (session_id, user_id, payload)
       VALUES (?, ?, ?)
       ON CONFLICT(session_id) DO UPDATE SET payload = excluded.payload
       WHERE training_log_records.user_id = excluded.user_id`,
      [
        response.localSessionId,
        userId,
        JSON.stringify(response.personalRecords),
      ],
    );
    db.runSync(
      `INSERT INTO record_responses (user_id, payload, cached_at)
       VALUES (?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         payload = excluded.payload,
         cached_at = excluded.cached_at`,
      [userId, JSON.stringify(response), response.cachedAt],
    );
  }

  getRecordResponse(userId: string): RecordResponseSummary | null {
    const db = this.getDb();
    const row = db.getFirstSync(
      `SELECT payload FROM record_responses WHERE user_id = ?`,
      [userId],
    ) as { payload: string } | null;
    if (!row) return null;
    // Trust the round-trip — the writer is `cacheRecordResponse` and
    // payload is its own JSON.stringify output; storage is local to
    // the device so there's no external corruption vector.
    return JSON.parse(row.payload) as RecordResponseSummary;
  }

  clearRecordResponse(userId: string): void {
    const db = this.getDb();
    db.runSync(`DELETE FROM record_responses WHERE user_id = ?`, [userId]);
  }

  getSessionSets(
    userId: string,
    sessionId: string,
    exerciseId: string,
  ): ExerciseSet[] {
    const db = this.getDb();
    const rows = db.getAllSync(
      `SELECT s.id, s.session_exercise_id, s.set_number, s.weight_kg, s.reps,
              s.rpe, s.duration_seconds, s.distance_meters, s.is_completed,
              s.completed_at
       FROM exercise_sets s
       INNER JOIN session_exercises se ON s.session_exercise_id = se.id
       INNER JOIN active_sessions a ON se.session_id = a.id
       WHERE a.user_id = ? AND a.id = ? AND se.exercise_id = ?
       ORDER BY se.sort_order ASC, s.set_number ASC`,
      [userId, sessionId, exerciseId],
    ) as ExerciseSetRow[];
    return rows.map(toExerciseSet);
  }

  cachePersonalRecords(userId: string, records: PersonalRecord[]): void {
    if (records.length === 0) return;
    const db = this.getDb();
    db.withTransactionSync(() => {
      for (const rec of records) {
        db.runSync(
          `INSERT INTO personal_records
             (id, user_id, exercise_id, exercise_name, record_type, value,
              session_id, set_id, achieved_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id, exercise_id, record_type) DO UPDATE SET
             id = excluded.id,
             exercise_name = excluded.exercise_name,
             value = excluded.value,
             session_id = excluded.session_id,
             set_id = excluded.set_id,
             achieved_at = excluded.achieved_at`,
          [
            rec.id,
            userId,
            rec.exerciseId,
            rec.exerciseName,
            rec.recordType,
            rec.value,
            rec.sessionId,
            rec.setId,
            rec.achievedAt,
          ],
        );
      }
    });
  }

  getPersonalRecords(userId: string, exerciseId?: string): PersonalRecord[] {
    const db = this.getDb();
    const rows = exerciseId
      ? (db.getAllSync(
          `SELECT id, user_id, exercise_id, exercise_name, record_type, value,
                  session_id, set_id, achieved_at
           FROM personal_records
           WHERE user_id = ? AND exercise_id = ?
           ORDER BY achieved_at DESC`,
          [userId, exerciseId],
        ) as PersonalRecordRow[])
      : (db.getAllSync(
          `SELECT id, user_id, exercise_id, exercise_name, record_type, value,
                  session_id, set_id, achieved_at
           FROM personal_records
           WHERE user_id = ?
           ORDER BY achieved_at DESC`,
          [userId],
        ) as PersonalRecordRow[]);
    return rows.map(toPersonalRecord);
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
    const rows = this.getDb().getAllSync<{
      exercise_id: string;
      set_number: number;
      weight_kg: number;
      reps: number;
      recorded_at: string;
    }>(
      `SELECT exercise_id,set_number,weight_kg,reps,recorded_at FROM recent_sets WHERE user_id = ? AND exercise_id IN (${exerciseIds.map(() => "?").join(",")}) AND julianday(recorded_at) < julianday(?) ORDER BY exercise_id,set_number`,
      [userId, ...exerciseIds, before],
    );
    return rows.map((row) => ({
      exerciseId: row.exercise_id,
      setNumber: row.set_number,
      weightKg: row.weight_kg,
      reps: row.reps,
      recordedAt: row.recorded_at,
    }));
  }

  getRecentSetsByExercise(
    userId: string,
    exerciseIds: readonly string[],
  ): Record<string, Record<number, { weightKg: number; reps: number }>> {
    if (exerciseIds.length === 0) return {};
    const db = this.getDb();
    const placeholders = exerciseIds.map(() => "?").join(",");
    const rows = db.getAllSync(
      `SELECT exercise_id, set_number, weight_kg, reps
       FROM recent_sets
       WHERE user_id = ? AND exercise_id IN (${placeholders})`,
      [userId, ...exerciseIds],
    ) as {
      exercise_id: string;
      set_number: number;
      weight_kg: number;
      reps: number;
    }[];
    const map: Record<
      string,
      Record<number, { weightKg: number; reps: number }>
    > = {};
    for (const row of rows) {
      const exerciseMap = map[row.exercise_id] ?? (map[row.exercise_id] = {});
      exerciseMap[row.set_number] = { weightKg: row.weight_kg, reps: row.reps };
    }
    return map;
  }

  upsertRecentSets(userId: string, sets: readonly RecentSetEntry[]): void {
    if (sets.length === 0) return;
    const db = this.getDb();
    db.withTransactionSync(() => {
      for (const s of sets) {
        db.runSync(
          `INSERT INTO recent_sets
             (user_id, exercise_id, set_number, weight_kg, reps, recorded_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id, exercise_id, set_number) DO UPDATE SET
             weight_kg = excluded.weight_kg,
             reps = excluded.reps,
             recorded_at = excluded.recorded_at`,
          [userId, s.exerciseId, s.setNumber, s.weightKg, s.reps, s.recordedAt],
        );
      }
    });
  }

  hasAnyRecentSets(userId: string): boolean {
    const db = this.getDb();
    const row = db.getFirstSync(
      `SELECT 1 AS present FROM recent_sets WHERE user_id = ? LIMIT 1`,
      [userId],
    ) as { present: number } | null;
    return row != null;
  }

  swapLocalSessionId(localId: string, serverId: string): void {
    if (localId === serverId) return;
    const db = this.getDb();
    db.withTransactionSync(() => {
      // session_exercises.session_id has a FK to active_sessions(id) declared
      // ON DELETE CASCADE but NOT ON UPDATE CASCADE. Updating the parent
      // first (or the child first) with `PRAGMA foreign_keys = ON` would
      // raise an immediate FK constraint violation because sibling rows
      // still reference the old id during the partial-update window.
      // `PRAGMA defer_foreign_keys = ON` defers FK validation to COMMIT,
      // so both rewrites can land before the check fires. The pragma is
      // transaction-scoped — it auto-resets to OFF on COMMIT/ROLLBACK and
      // does not leak to other connections.
      db.execSync("PRAGMA defer_foreign_keys = ON");
      db.runSync(`UPDATE active_sessions SET id = ? WHERE id = ?`, [
        serverId,
        localId,
      ]);
      db.runSync(
        `UPDATE session_exercises SET session_id = ? WHERE session_id = ?`,
        [serverId, localId],
      );
      db.runSync(
        `UPDATE personal_records SET session_id = ? WHERE session_id = ?`,
        [serverId, localId],
      );
      // PER-141: the training log keeps the session under its server id.
      this.renameTrainingLogRow(localId, serverId);
    });
  }

  getRestTimerState(userId: string): RestTimerState | null {
    const db = this.getDb();
    const rows = db.getAllSync(
      `SELECT rest_timer_started_at, rest_timer_total_seconds
       FROM active_sessions
       WHERE user_id = ? AND status = 'in_progress'
       LIMIT 1`,
      [userId],
    ) as {
      rest_timer_started_at: string | null;
      rest_timer_total_seconds: number | null;
    }[];
    const row = rows[0];
    if (
      !row ||
      !row.rest_timer_started_at ||
      row.rest_timer_total_seconds == null
    ) {
      return null;
    }
    return {
      startedAt: row.rest_timer_started_at,
      totalSeconds: row.rest_timer_total_seconds,
    };
  }

  setRestTimerState(userId: string, state: RestTimerState): void {
    const db = this.getDb();
    db.runSync(
      `UPDATE active_sessions
       SET rest_timer_started_at = ?, rest_timer_total_seconds = ?,
           updated_at = ?
       WHERE user_id = ? AND status = 'in_progress'`,
      [state.startedAt, state.totalSeconds, new Date().toISOString(), userId],
    );
  }

  clearRestTimerState(userId: string): void {
    const db = this.getDb();
    db.runSync(
      `UPDATE active_sessions
       SET rest_timer_started_at = NULL, rest_timer_total_seconds = NULL,
           updated_at = ?
       WHERE user_id = ? AND status = 'in_progress'`,
      [new Date().toISOString(), userId],
    );
  }

  // -- Nutrition / Fuel cache (M9) --

  getCachedFuelToday(userId: string, date: string): FuelToday | null {
    const rows = this.getDb().getAllSync(
      `SELECT payload FROM cached_fuel_today WHERE user_id = ? AND date = ?`,
      [userId, date],
    ) as { payload: string }[];
    return rows[0] ? (JSON.parse(rows[0].payload) as FuelToday) : null;
  }

  getFuelTodayAge(userId: string, date: string): string | null {
    const rows = this.getDb().getAllSync(
      `SELECT synced_at FROM cached_fuel_today WHERE user_id = ? AND date = ?`,
      [userId, date],
    ) as { synced_at: string }[];
    return rows[0]?.synced_at ?? null;
  }

  cacheFuelToday(userId: string, date: string, payload: FuelToday): void {
    this.getDb().runSync(
      `INSERT INTO cached_fuel_today (user_id, date, payload, synced_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, date) DO UPDATE SET payload = excluded.payload, synced_at = excluded.synced_at`,
      [userId, date, JSON.stringify(payload), new Date().toISOString()],
    );
  }

  getCachedFoodByBarcode(barcode: string): Food | null {
    const rows = this.getDb().getAllSync(
      `SELECT payload FROM cached_foods WHERE barcode = ? LIMIT 1`,
      [barcode],
    ) as { payload: string }[];
    return rows[0] ? (JSON.parse(rows[0].payload) as Food) : null;
  }

  getCachedFoodById(id: string): Food | null {
    const rows = this.getDb().getAllSync(
      `SELECT payload FROM cached_foods WHERE id = ?`,
      [id],
    ) as { payload: string }[];
    return rows[0] ? (JSON.parse(rows[0].payload) as Food) : null;
  }

  cacheFoods(foods: Food[]): void {
    if (foods.length === 0) return;
    const db = this.getDb();
    const now = new Date().toISOString();
    db.withTransactionSync(() => {
      for (const food of foods) {
        db.runSync(
          `INSERT INTO cached_foods (id, barcode, payload, synced_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET barcode = excluded.barcode, payload = excluded.payload, synced_at = excluded.synced_at`,
          [food.id, food.barcode, JSON.stringify(food), now],
        );
      }
    });
  }

  getCachedNutritionTarget(userId: string): NutritionTarget | null {
    return this.readBlob<NutritionTarget>("cached_nutrition_target", userId);
  }

  getNutritionTargetAge(userId: string): string | null {
    return this.readBlobSyncedAt("cached_nutrition_target", userId);
  }

  cacheNutritionTarget(userId: string, target: NutritionTarget): void {
    this.writeBlob("cached_nutrition_target", userId, target);
  }

  getCachedMealprintPreferences(userId: string): MealprintPreferences | null {
    return this.readBlob<MealprintPreferences>(
      "cached_mealprint_preferences",
      userId,
    );
  }

  getMealprintPreferencesAge(userId: string): string | null {
    return this.readBlobSyncedAt("cached_mealprint_preferences", userId);
  }

  cacheMealprintPreferences(
    userId: string,
    preferences: MealprintPreferences,
  ): void {
    this.writeBlob("cached_mealprint_preferences", userId, preferences);
  }

  getCachedActiveMealPlan(userId: string, planDate: string): MealPlan | null {
    const rows = this.getDb().getAllSync(
      `SELECT payload FROM cached_meal_plans WHERE user_id = ? AND plan_date = ?`,
      [userId, planDate],
    ) as { payload: string }[];
    return rows[0] ? (JSON.parse(rows[0].payload) as MealPlan) : null;
  }

  getMealPlanAge(userId: string, planDate: string): string | null {
    const rows = this.getDb().getAllSync(
      `SELECT synced_at FROM cached_meal_plans WHERE user_id = ? AND plan_date = ?`,
      [userId, planDate],
    ) as { synced_at: string }[];
    return rows[0]?.synced_at ?? null;
  }

  cacheMealPlan(userId: string, plan: MealPlan): void {
    this.getDb().runSync(
      `INSERT INTO cached_meal_plans (user_id, plan_date, payload, synced_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, plan_date) DO UPDATE SET payload = excluded.payload, synced_at = excluded.synced_at`,
      [userId, plan.planDate, JSON.stringify(plan), new Date().toISOString()],
    );
  }

  removeCachedMealPlan(userId: string, planDate: string): void {
    this.getDb().runSync(
      `DELETE FROM cached_meal_plans WHERE user_id = ? AND plan_date = ?`,
      [userId, planDate],
    );
  }

  getCachedRecipes(userId: string): Recipe[] {
    const rows = this.getDb().getAllSync(
      `SELECT payload FROM cached_recipes WHERE user_id = ? ORDER BY rowid DESC`,
      [userId],
    ) as { payload: string }[];
    return rows.map((r) => JSON.parse(r.payload) as Recipe);
  }

  getCachedRecipe(userId: string, id: string): Recipe | null {
    const rows = this.getDb().getAllSync(
      `SELECT payload FROM cached_recipes WHERE user_id = ? AND id = ?`,
      [userId, id],
    ) as { payload: string }[];
    return rows[0] ? (JSON.parse(rows[0].payload) as Recipe) : null;
  }

  cacheRecipes(userId: string, recipes: Recipe[]): void {
    const db = this.getDb();
    const now = new Date().toISOString();
    db.withTransactionSync(() => {
      // Server refresh wins: drop the user's slice then re-insert. A detail
      // row fetched later re-upserts the fuller (ingredient-bearing) payload.
      db.runSync(`DELETE FROM cached_recipes WHERE user_id = ?`, [userId]);
      for (const recipe of recipes) {
        db.runSync(
          `INSERT INTO cached_recipes (user_id, id, payload, synced_at) VALUES (?, ?, ?, ?)`,
          [userId, recipe.id, JSON.stringify(recipe), now],
        );
      }
    });
  }

  cacheRecipe(userId: string, recipe: Recipe): void {
    this.getDb().runSync(
      `INSERT INTO cached_recipes (user_id, id, payload, synced_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, id) DO UPDATE SET payload = excluded.payload, synced_at = excluded.synced_at`,
      [userId, recipe.id, JSON.stringify(recipe), new Date().toISOString()],
    );
  }

  removeCachedRecipe(userId: string, id: string): void {
    this.getDb().runSync(
      `DELETE FROM cached_recipes WHERE user_id = ? AND id = ?`,
      [userId, id],
    );
  }

  getCachedMeals(userId: string): Meal[] {
    const rows = this.getDb().getAllSync(
      `SELECT payload FROM cached_meals WHERE user_id = ? ORDER BY rowid DESC`,
      [userId],
    ) as { payload: string }[];
    return rows.map((r) => JSON.parse(r.payload) as Meal);
  }

  cacheMeals(userId: string, meals: Meal[]): void {
    const db = this.getDb();
    const now = new Date().toISOString();
    db.withTransactionSync(() => {
      // PER-177: the list omits items; keep the detail's cached items.
      const merged = keepCachedMealItems(meals, this.getCachedMeals(userId));
      db.runSync(`DELETE FROM cached_meals WHERE user_id = ?`, [userId]);
      for (const meal of merged) {
        db.runSync(
          `INSERT INTO cached_meals (user_id, id, payload, synced_at) VALUES (?, ?, ?, ?)`,
          [userId, meal.id, JSON.stringify(meal), now],
        );
      }
    });
  }

  cacheMeal(userId: string, meal: Meal): void {
    this.getDb().runSync(
      `INSERT INTO cached_meals (user_id, id, payload, synced_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, id) DO UPDATE SET payload = excluded.payload, synced_at = excluded.synced_at`,
      [userId, meal.id, JSON.stringify(meal), new Date().toISOString()],
    );
  }

  removeCachedMeal(userId: string, id: string): void {
    this.getDb().runSync(
      `DELETE FROM cached_meals WHERE user_id = ? AND id = ?`,
      [userId, id],
    );
  }

  // -- PER-132 Your meals --

  getCachedUserMeals(userId: string): UserMeal[] | null {
    return this.readBlob<UserMeal[]>("cached_user_meals", userId);
  }

  cacheUserMeals(userId: string, meals: UserMeal[]): void {
    this.writeBlob("cached_user_meals", userId, meals);
  }

  swapLocalUserMealId(localId: string, serverId: string): void {
    if (localId === serverId) return;
    const db = this.getDb();
    db.withTransactionSync(() => {
      const lists = db.getAllSync(
        `SELECT user_id, payload FROM cached_user_meals`,
      ) as { user_id: string; payload: string }[];
      for (const r of lists) {
        const meals = JSON.parse(r.payload) as UserMeal[];
        if (!meals.some((m) => m.id === localId)) continue;
        const next = meals
          .filter((m) => m.id !== serverId)
          .map((m) => (m.id === localId ? { ...m, id: serverId } : m));
        db.runSync(
          `UPDATE cached_user_meals SET payload = ? WHERE user_id = ?`,
          [JSON.stringify(next), r.user_id],
        );
      }
      const days = db.getAllSync(
        `SELECT user_id, date, payload FROM cached_fuel_today`,
      ) as { user_id: string; date: string; payload: string }[];
      for (const r of days) {
        const fuel = JSON.parse(r.payload) as FuelToday;
        let touched = false;
        for (const list of Object.values(fuel.entriesBySlot)) {
          for (const e of list) {
            if (e.userMealId === localId) {
              e.userMealId = serverId;
              touched = true;
            }
          }
        }
        if (touched) {
          db.runSync(
            `UPDATE cached_fuel_today SET payload = ? WHERE user_id = ? AND date = ?`,
            [JSON.stringify(fuel), r.user_id, r.date],
          );
        }
      }
      const queued = db.getAllSync(
        `SELECT id, payload FROM sync_queue
         WHERE entity_type = 'nutrition_entry' AND status != 'completed'`,
      ) as { id: number; payload: string }[];
      for (const r of queued) {
        let body: Record<string, unknown>;
        try {
          body = JSON.parse(r.payload) as Record<string, unknown>;
        } catch {
          continue;
        }
        if (body.userMealId === localId) {
          body.userMealId = serverId;
          db.runSync(`UPDATE sync_queue SET payload = ? WHERE id = ?`, [
            JSON.stringify(body),
            r.id,
          ]);
        }
      }
    });
  }

  // -- PER-133 list meal plans --

  getCachedNutritionPlans(userId: string): NutritionPlansCache | null {
    return this.readBlob<NutritionPlansCache>("cached_nutrition_plans", userId);
  }

  cacheNutritionPlans(userId: string, cache: NutritionPlansCache): void {
    this.writeBlob("cached_nutrition_plans", userId, cache);
  }

  swapLocalNutritionPlanId(localId: string, serverId: string): void {
    if (localId === serverId) return;
    const db = this.getDb();
    db.withTransactionSync(() => {
      for (const table of ["cached_nutrition_plans", "cached_plans_shopping"]) {
        const rows = db.getAllSync(`SELECT user_id, payload FROM ${table}`) as {
          user_id: string;
          payload: string;
        }[];
        for (const r of rows) {
          if (!r.payload.includes(localId)) continue;
          db.runSync(`UPDATE ${table} SET payload = ? WHERE user_id = ?`, [
            r.payload.split(localId).join(serverId),
            r.user_id,
          ]);
        }
      }
      // Local ids are random uuids, so a plain text swap can't hit anything else.
      db.runSync(
        `UPDATE sync_queue
           SET endpoint = REPLACE(endpoint, ?, ?),
               payload = REPLACE(payload, ?, ?),
               entity_id = CASE WHEN entity_id = ? THEN ? ELSE entity_id END
         WHERE status != 'completed'
           AND (endpoint LIKE '%' || ? || '%' OR payload LIKE '%' || ? || '%' OR entity_id = ?)`,
        [
          localId,
          serverId,
          localId,
          serverId,
          localId,
          serverId,
          localId,
          localId,
          localId,
        ],
      );
      this.remapCoachClientSetupRefs(localId, serverId);
    });
  }

  getCachedPlansShopping(userId: string): PlansShoppingCache | null {
    return this.readBlob<PlansShoppingCache>("cached_plans_shopping", userId);
  }

  cachePlansShopping(userId: string, value: PlansShoppingCache): void {
    this.writeBlob("cached_plans_shopping", userId, value);
  }

  // -- PER-129 (APP-C1): coach forms, send rules and Check-ins --

  getCachedCoachForms(userId: string): CoachFormsLibrary | null {
    return this.readBlob<CoachFormsLibrary>("cached_coach_forms", userId);
  }

  cacheCoachForms(userId: string, value: CoachFormsLibrary): void {
    this.writeBlob("cached_coach_forms", userId, value);
  }

  getCachedCoachFormSchedules(userId: string): FormSchedule[] | null {
    return this.readBlob<FormSchedule[]>("cached_coach_form_schedules", userId);
  }

  cacheCoachFormSchedules(userId: string, value: FormSchedule[]): void {
    this.writeBlob("cached_coach_form_schedules", userId, value);
  }

  getCachedCoachFormStats(userId: string): CoachFormStats | null {
    return this.readBlob<CoachFormStats>("cached_coach_form_stats", userId);
  }

  cacheCoachFormStats(userId: string, value: CoachFormStats): void {
    this.writeBlob("cached_coach_form_stats", userId, value);
  }

  private readClientBlob<T>(
    table: string,
    userId: string,
    clientId: string,
  ): T | null {
    const row = this.getDb().getFirstSync(
      `SELECT payload FROM ${table} WHERE user_id = ? AND client_id = ?`,
      [userId, clientId],
    ) as { payload: string } | null;
    return row ? (JSON.parse(row.payload) as T) : null;
  }

  private writeClientBlob(
    table: string,
    userId: string,
    clientId: string,
    value: unknown,
  ): void {
    this.getDb().runSync(
      `INSERT INTO ${table} (user_id, client_id, payload, synced_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, client_id) DO UPDATE SET payload = excluded.payload, synced_at = excluded.synced_at`,
      [userId, clientId, JSON.stringify(value), new Date().toISOString()],
    );
  }

  getCachedCoachClientForms(
    userId: string,
    clientId: string,
  ): ClientForm[] | null {
    return this.readClientBlob<ClientForm[]>(
      "cached_coach_client_forms",
      userId,
      clientId,
    );
  }

  cacheCoachClientForms(
    userId: string,
    clientId: string,
    value: ClientForm[],
  ): void {
    this.writeClientBlob("cached_coach_client_forms", userId, clientId, value);
  }

  getCachedCoachFormResponses(
    userId: string,
    clientId: string,
  ): FormResponse[] | null {
    return this.readClientBlob<FormResponse[]>(
      "cached_coach_form_responses",
      userId,
      clientId,
    );
  }

  cacheCoachFormResponses(
    userId: string,
    clientId: string,
    value: FormResponse[],
  ): void {
    this.writeClientBlob(
      "cached_coach_form_responses",
      userId,
      clientId,
      value,
    );
  }

  getCoachFormConflicts(userId: string): CoachFormConflict[] {
    const rows = this.getDb().getAllSync(
      `SELECT entity_key, at FROM coach_form_conflicts WHERE user_id = ? ORDER BY at ASC`,
      [userId],
    ) as { entity_key: string; at: string }[];
    return rows.map((r) => ({ key: r.entity_key, at: r.at }));
  }

  recordCoachFormConflict(userId: string, key: string): void {
    this.getDb().runSync(
      `INSERT INTO coach_form_conflicts (user_id, entity_key, at) VALUES (?, ?, ?)
       ON CONFLICT(user_id, entity_key) DO UPDATE SET at = excluded.at`,
      [userId, key, new Date().toISOString()],
    );
  }

  clearCoachFormConflict(userId: string, key: string): void {
    this.getDb().runSync(
      `DELETE FROM coach_form_conflicts WHERE user_id = ? AND entity_key = ?`,
      [userId, key],
    );
  }

  /**
   * Rewrite one id in every coach forms row not yet completed. In-flight rows
   * too, like the other local-id swaps: a dependent write in flight while its
   * form's create completes would otherwise keep `local-…` forever. The
   * just-synced create's own row is harmless to rewrite: its success handler
   * works from the entry it was given, and the rebase skips it.
   */
  private swapCoachFormsQueueId(
    localId: string,
    serverId: string,
    payloadKey: "formId" | "scheduleId",
  ): void {
    const db = this.getDb();
    const placeholders = COACH_FORMS_QUEUE_ENTITIES.map(() => "?").join(", ");
    const rows = db.getAllSync(
      `SELECT id, entity_id, endpoint, payload FROM sync_queue
       WHERE entity_type IN (${placeholders})
       AND status != 'completed'`,
      [...COACH_FORMS_QUEUE_ENTITIES],
    ) as {
      id: number;
      entity_id: string | null;
      endpoint: string;
      payload: string;
    }[];
    for (const r of rows) {
      const next = swapIdInQueueRow(
        { entityId: r.entity_id, endpoint: r.endpoint, payload: r.payload },
        localId,
        serverId,
        payloadKey,
      );
      if (!next) continue;
      db.runSync(
        `UPDATE sync_queue SET entity_id = ?, endpoint = ?, payload = ? WHERE id = ?`,
        [next.entityId, next.endpoint, next.payload, r.id],
      );
    }
  }

  /** Swap a synced create's id in every client's cached C10j forms. */
  private swapCoachClientFormsId(
    userId: string,
    localId: string,
    serverId: string,
    kind: "form" | "schedule",
  ): void {
    const rows = this.getDb().getAllSync(
      `SELECT client_id, payload FROM cached_coach_client_forms WHERE user_id = ?`,
      [userId],
    ) as { client_id: string; payload: string }[];
    for (const r of rows) {
      const next = swapIdInClientForms(
        JSON.parse(r.payload) as ClientForm[],
        localId,
        serverId,
        kind,
      );
      if (next) this.cacheCoachClientForms(userId, r.client_id, next);
    }
  }

  swapLocalCoachFormId(
    userId: string,
    localId: string,
    serverId: string,
  ): void {
    if (localId === serverId) return;
    const db = this.getDb();
    db.withTransactionSync(() => {
      const library = this.getCachedCoachForms(userId);
      if (library?.forms.some((f) => f.id === localId)) {
        this.cacheCoachForms(userId, {
          ...library,
          forms: library.forms
            .filter((f) => f.id !== serverId)
            .map((f) => (f.id === localId ? { ...f, id: serverId } : f)),
        });
      }
      const schedules = this.getCachedCoachFormSchedules(userId);
      if (schedules?.some((r) => r.formId === localId)) {
        this.cacheCoachFormSchedules(
          userId,
          schedules.map((r) =>
            r.formId === localId ? { ...r, formId: serverId } : r,
          ),
        );
      }
      this.swapCoachClientFormsId(userId, localId, serverId, "form");
      this.swapCoachFormsQueueId(localId, serverId, "formId");
      this.remapCoachClientSetupRefs(localId, serverId);
    });
  }

  swapLocalCoachFormScheduleId(
    userId: string,
    localId: string,
    serverId: string,
  ): void {
    if (localId === serverId) return;
    const db = this.getDb();
    db.withTransactionSync(() => {
      const schedules = this.getCachedCoachFormSchedules(userId);
      if (schedules?.some((r) => r.id === localId)) {
        this.cacheCoachFormSchedules(
          userId,
          schedules
            .filter((r) => r.id !== serverId)
            .map((r) => (r.id === localId ? { ...r, id: serverId } : r)),
        );
      }
      this.swapCoachClientFormsId(userId, localId, serverId, "schedule");
      this.swapCoachFormsQueueId(localId, serverId, "scheduleId");
      this.remapCoachClientSetupRefs(localId, serverId);
    });
  }

  clearAll(): void {
    const db = this.getDb();
    db.execSync(`
      DELETE FROM sync_queue;
      DELETE FROM cached_workouts;
      DELETE FROM cached_workout_detail;
      DELETE FROM cached_workout_history;
      DELETE FROM cached_coach_workout_library;
      DELETE FROM cached_exercises;
      DELETE FROM active_sessions;
      DELETE FROM session_exercises;
      DELETE FROM exercise_sets;
      DELETE FROM personal_records;
      DELETE FROM recent_sets;
      DELETE FROM sync_metadata;
      DELETE FROM reference_lists;
      DELETE FROM cached_dashboard;
      DELETE FROM cached_profile_page;
      DELETE FROM cached_onboarding;
      DELETE FROM cached_coach_overview;
      DELETE FROM cached_client_detail;
      DELETE FROM cached_trainer_clients;
      DELETE FROM cached_programs;
      DELETE FROM cached_notifications;
      DELETE FROM removed_notifications;
      DELETE FROM cached_notification_preferences;
      DELETE FROM cached_fuel_today;
      DELETE FROM cached_foods;
      DELETE FROM cached_recipes;
      DELETE FROM cached_meals;
      DELETE FROM cached_nutrition_target;
      DELETE FROM cached_mealprint_preferences;
      DELETE FROM cached_meal_plans;
      DELETE FROM training_log;
      DELETE FROM training_log_since;
      DELETE FROM training_log_ids;
      DELETE FROM training_log_records;
      DELETE FROM cached_you_remote;
      DELETE FROM cached_my_coaches;
      DELETE FROM cached_user_meals;
      DELETE FROM cached_nutrition_plans;
      DELETE FROM cached_plans_shopping;
      DELETE FROM cached_coach_forms;
      DELETE FROM cached_coach_form_schedules;
      DELETE FROM cached_coach_form_stats;
      DELETE FROM cached_coach_client_forms;
      DELETE FROM cached_coach_form_responses;
      DELETE FROM coach_form_conflicts;
      DELETE FROM cached_progress_photos;
      DELETE FROM pending_progress_photos;
      DELETE FROM cached_form_requests;
      DELETE FROM form_request_local;

      DELETE FROM cached_coach_resources;
      DELETE FROM cached_coach_client_resources;
      DELETE FROM cached_my_resources;
      DELETE FROM cached_coach_client_profiles;
      DELETE FROM cached_coach_client_settings;
      DELETE FROM cached_coach_client_photos;
      DELETE FROM cached_chat_threads;
      DELETE FROM cached_chat_messages;
      DELETE FROM chat_outbox;
      DELETE FROM cached_coach_notifications;
      DELETE FROM cached_coach_today;
      DELETE FROM cached_coach_notification_settings;
      DELETE FROM cached_coach_client_training;
      DELETE FROM cached_coach_calendar;
      DELETE FROM cached_my_coach_sessions;
      DELETE FROM cached_coach_resource_shares;
      DELETE FROM cached_form_history;
      DELETE FROM cached_coach_client_training_week;
      DELETE FROM cached_coach_client_changes;
      DELETE FROM cached_coach_client_weekly_summary;
      DELETE FROM cached_coach_practice;
      DELETE FROM cached_translation_consents;
    `);
  }

  // -- PER-137 (APP-F1): progress photos --

  getCachedProgressPhotos(userId: string): ProgressPhotosCache | null {
    return this.readBlob<ProgressPhotosCache>("cached_progress_photos", userId);
  }

  cacheProgressPhotos(userId: string, value: ProgressPhotosCache): void {
    this.writeBlob("cached_progress_photos", userId, value);
  }

  getPendingProgressPhotoSets(userId: string): PendingProgressPhotoSet[] {
    const rows = this.getDb().getAllSync(
      `SELECT payload FROM pending_progress_photos WHERE user_id = ?
       ORDER BY created_at ASC, id ASC`,
      [userId],
    ) as { payload: string }[];
    return rows.map((r) => JSON.parse(r.payload) as PendingProgressPhotoSet);
  }

  getPendingProgressPhotoSet(id: string): PendingProgressPhotoSet | null {
    const rows = this.getDb().getAllSync(
      `SELECT payload FROM pending_progress_photos WHERE id = ?`,
      [id],
    ) as { payload: string }[];
    return rows[0]
      ? (JSON.parse(rows[0].payload) as PendingProgressPhotoSet)
      : null;
  }

  savePendingProgressPhotoSet(value: PendingProgressPhotoSet): void {
    this.getDb().runSync(
      `INSERT INTO pending_progress_photos (id, user_id, payload, created_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET payload = excluded.payload`,
      [value.id, value.userId, JSON.stringify(value), value.createdAt],
    );
  }

  deletePendingProgressPhotoSet(id: string): void {
    this.getDb().runSync(`DELETE FROM pending_progress_photos WHERE id = ?`, [
      id,
    ]);
  }

  // -- PER-139 (APP-G1): last time's weights in the set editor --

  getRecentSetRows(
    userId: string,
    exerciseIds: readonly string[],
  ): RecentSetEntry[] {
    if (exerciseIds.length === 0) return [];
    const placeholders = exerciseIds.map(() => "?").join(",");
    const rows = this.getDb().getAllSync<{
      exercise_id: string;
      set_number: number;
      weight_kg: number;
      reps: number;
      recorded_at: string;
    }>(
      `SELECT exercise_id, set_number, weight_kg, reps, recorded_at
       FROM recent_sets
       WHERE user_id = ? AND exercise_id IN (${placeholders})
       ORDER BY exercise_id, set_number`,
      [userId, ...exerciseIds],
    );
    return rows.map((row) => ({
      exerciseId: row.exercise_id,
      setNumber: row.set_number,
      weightKg: row.weight_kg,
      reps: row.reps,
      recordedAt: row.recorded_at,
    }));
  }

  // -- PER-143 (APP-I1): coach resources --

  getCachedCoachResources(userId: string): CoachResource[] | null {
    return this.readBlob<CoachResource[]>("cached_coach_resources", userId);
  }

  cacheCoachResources(userId: string, value: CoachResource[]): void {
    this.writeBlob("cached_coach_resources", userId, value);
  }

  getCachedCoachClientResources(
    userId: string,
    clientId: string,
  ): ClientResource[] | null {
    return this.readClientBlob<ClientResource[]>(
      "cached_coach_client_resources",
      userId,
      clientId,
    );
  }

  cacheCoachClientResources(
    userId: string,
    clientId: string,
    value: ClientResource[],
  ): void {
    this.writeClientBlob(
      "cached_coach_client_resources",
      userId,
      clientId,
      value,
    );
  }

  getAllCachedCoachClientResources(
    userId: string,
  ): { clientId: string; value: ClientResource[] }[] {
    const rows = this.getDb().getAllSync(
      `SELECT client_id, payload FROM cached_coach_client_resources WHERE user_id = ?`,
      [userId],
    ) as { client_id: string; payload: string }[];
    return rows.map((r) => ({
      clientId: r.client_id,
      value: JSON.parse(r.payload) as ClientResource[],
    }));
  }

  getCachedMyResources(userId: string): AthleteResource[] | null {
    return this.readBlob<AthleteResource[]>("cached_my_resources", userId);
  }

  cacheMyResources(userId: string, value: AthleteResource[]): void {
    this.writeBlob("cached_my_resources", userId, value);
  }

  // -- PER-125 (APP-A2): invited clients and C3.9 settings --

  getCachedCoachClientProfiles(userId: string): CachedClientProfile[] {
    const rows = this.getDb().getAllSync(
      `SELECT payload FROM cached_coach_client_profiles WHERE user_id = ?`,
      [userId],
    ) as { payload: string }[];
    return rows.map((r) => JSON.parse(r.payload) as CachedClientProfile);
  }

  getCachedCoachClientProfile(
    userId: string,
    profileId: string,
  ): CachedClientProfile | null {
    const row = this.getDb().getFirstSync(
      `SELECT payload FROM cached_coach_client_profiles WHERE user_id = ? AND profile_id = ?`,
      [userId, profileId],
    ) as { payload: string } | null;
    return row ? (JSON.parse(row.payload) as CachedClientProfile) : null;
  }

  cacheCoachClientProfile(userId: string, profile: CachedClientProfile): void {
    this.getDb().runSync(
      `INSERT INTO cached_coach_client_profiles (user_id, profile_id, payload, synced_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, profile_id) DO UPDATE SET payload = excluded.payload, synced_at = excluded.synced_at`,
      [userId, profile.id, JSON.stringify(profile), new Date().toISOString()],
    );
  }

  removeCachedCoachClientProfile(userId: string, profileId: string): void {
    this.getDb().runSync(
      `DELETE FROM cached_coach_client_profiles WHERE user_id = ? AND profile_id = ?`,
      [userId, profileId],
    );
  }

  getCachedCoachClientSettings(
    userId: string,
    clientId: string,
  ): CachedClientSettings | null {
    return this.readClientBlob<CachedClientSettings>(
      "cached_coach_client_settings",
      userId,
      clientId,
    );
  }

  cacheCoachClientSettings(
    userId: string,
    clientId: string,
    value: CachedClientSettings,
  ): void {
    this.writeClientBlob(
      "cached_coach_client_settings",
      userId,
      clientId,
      value,
    );
  }

  swapLocalCoachClientProfileId(
    userId: string,
    localId: string,
    serverId: string,
  ): void {
    if (localId === serverId) return;
    const db = this.getDb();
    db.withTransactionSync(() => {
      const cached = this.getCachedCoachClientProfile(userId, localId);
      if (cached) {
        this.removeCachedCoachClientProfile(userId, localId);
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
    });
  }

  remapCoachClientSetupRefs(localId: string, serverId: string): void {
    if (localId === serverId) return;
    const db = this.getDb();
    const rows = db.getAllSync(
      `SELECT user_id, profile_id, payload FROM cached_coach_client_profiles`,
    ) as { user_id: string; profile_id: string; payload: string }[];
    for (const r of rows) {
      if (!r.payload.includes(localId)) continue;
      db.runSync(
        `UPDATE cached_coach_client_profiles SET payload = ? WHERE user_id = ? AND profile_id = ?`,
        [swapText(r.payload, localId, serverId), r.user_id, r.profile_id],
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
    const db = this.getDb();
    const placeholders = entityTypes.map(() => "?").join(", ");
    const rows = db.getAllSync(
      `SELECT id, entity_id, endpoint, payload FROM sync_queue
       WHERE entity_type IN (${placeholders}) AND status != 'completed'`,
      [...entityTypes],
    ) as {
      id: number;
      entity_id: string | null;
      endpoint: string;
      payload: string;
    }[];
    for (const r of rows) {
      const next = swapIdInRow(
        { entityId: r.entity_id, endpoint: r.endpoint, payload: r.payload },
        localId,
        serverId,
      );
      if (!next) continue;
      db.runSync(
        `UPDATE sync_queue SET entity_id = ?, endpoint = ?, payload = ? WHERE id = ?`,
        [next.entityId, next.endpoint, next.payload, r.id],
      );
    }
  }

  // -- PER-138 (APP-F2): a client's progress photos, coach side --

  getCachedCoachClientPhotos(
    userId: string,
    clientId: string,
  ): CoachClientPhotosCache | null {
    return this.readClientBlob<CoachClientPhotosCache>(
      "cached_coach_client_photos",
      userId,
      clientId,
    );
  }

  cacheCoachClientPhotos(
    userId: string,
    clientId: string,
    value: CoachClientPhotosCache,
  ): void {
    this.writeClientBlob("cached_coach_client_photos", userId, clientId, value);
  }

  clearCachedCoachClientPhotos(userId: string, clientId: string): void {
    this.getDb().runSync(
      `DELETE FROM cached_coach_client_photos WHERE user_id = ? AND client_id = ?`,
      [userId, clientId],
    );
  }

  // -- PER-131 (APP-C3 part 2): coach Notifications, Today and settings --

  getCachedCoachNotifications(userId: string): CoachFeedPage | null {
    return this.readBlob<CoachFeedPage>("cached_coach_notifications", userId);
  }

  cacheCoachNotifications(userId: string, value: CoachFeedPage): void {
    this.writeBlob("cached_coach_notifications", userId, value);
  }

  getCachedCoachToday(userId: string): CoachTodayPayload | null {
    return this.readBlob<CoachTodayPayload>("cached_coach_today", userId);
  }

  cacheCoachToday(userId: string, value: CoachTodayPayload): void {
    this.writeBlob("cached_coach_today", userId, value);
  }

  getCachedCoachNotificationSettings(
    userId: string,
  ): CoachNotificationSettings | null {
    return this.readBlob<CoachNotificationSettings>(
      "cached_coach_notification_settings",
      userId,
    );
  }

  cacheCoachNotificationSettings(
    userId: string,
    value: CoachNotificationSettings,
  ): void {
    this.writeBlob("cached_coach_notification_settings", userId, value);
  }

  // -- PER-142 (APP-H2): a client's training review, coach side --

  getCachedCoachClientTraining(
    userId: string,
    clientId: string,
  ): CoachTrainingReview | null {
    return this.readClientBlob<CoachTrainingReview>(
      "cached_coach_client_training",
      userId,
      clientId,
    );
  }

  cacheCoachClientTraining(
    userId: string,
    clientId: string,
    value: CoachTrainingReview,
  ): void {
    this.writeClientBlob(
      "cached_coach_client_training",
      userId,
      clientId,
      value,
    );
  }

  clearCachedCoachClientTraining(userId: string, clientId: string): void {
    this.getDb().runSync(
      `DELETE FROM cached_coach_client_training WHERE user_id = ? AND client_id = ?`,
      [userId, clientId],
    );
  }

  // -- PER-144 part 2 (APP-I2 on iPhone): calendar and bookings --

  getCachedCoachCalendar(userId: string): CoachCalendarCache | null {
    return this.readBlob<CoachCalendarCache>("cached_coach_calendar", userId);
  }

  cacheCoachCalendar(userId: string, value: CoachCalendarCache): void {
    this.writeBlob("cached_coach_calendar", userId, value);
  }

  getCachedMyCoachSessions(userId: string): MyCoachSessions | null {
    return this.readBlob<MyCoachSessions>("cached_my_coach_sessions", userId);
  }

  cacheMyCoachSessions(userId: string, value: MyCoachSessions): void {
    this.writeBlob("cached_my_coach_sessions", userId, value);
  }

  // -- PER-155: Library → Resources "Shared with" --

  getCachedCoachResourceShares(userId: string): ResourceShares[] | null {
    return this.readBlob<ResourceShares[]>(
      "cached_coach_resource_shares",
      userId,
    );
  }

  cacheCoachResourceShares(userId: string, value: ResourceShares[]): void {
    this.writeBlob("cached_coach_resource_shares", userId, value);
  }

  // -- PER-154: the athlete's past forms --

  getCachedFormHistory(userId: string): AthleteFormHistory | null {
    return this.readBlob<AthleteFormHistory>("cached_form_history", userId);
  }

  cacheFormHistory(userId: string, value: AthleteFormHistory): void {
    this.writeBlob("cached_form_history", userId, value);
  }

  // -- PER-159: coach client Overview / Training sections --

  getCachedCoachClientTrainingWeek(
    userId: string,
    clientId: string,
  ): CoachClientTrainingWeek | null {
    return this.readClientBlob<CoachClientTrainingWeek>(
      "cached_coach_client_training_week",
      userId,
      clientId,
    );
  }

  cacheCoachClientTrainingWeek(
    userId: string,
    clientId: string,
    value: CoachClientTrainingWeek,
  ): void {
    this.writeClientBlob(
      "cached_coach_client_training_week",
      userId,
      clientId,
      value,
    );
  }

  getCachedCoachClientChanges(
    userId: string,
    clientId: string,
  ): CoachClientChanges | null {
    return this.readClientBlob<CoachClientChanges>(
      "cached_coach_client_changes",
      userId,
      clientId,
    );
  }

  cacheCoachClientChanges(
    userId: string,
    clientId: string,
    value: CoachClientChanges,
  ): void {
    this.writeClientBlob(
      "cached_coach_client_changes",
      userId,
      clientId,
      value,
    );
  }

  clearCachedCoachClientTrainingWeek(userId: string, clientId: string): void {
    this.getDb().runSync(
      `DELETE FROM cached_coach_client_training_week WHERE user_id = ? AND client_id = ?`,
      [userId, clientId],
    );
  }

  clearCachedCoachClientChanges(userId: string, clientId: string): void {
    this.getDb().runSync(
      `DELETE FROM cached_coach_client_changes WHERE user_id = ? AND client_id = ?`,
      [userId, clientId],
    );
  }

  // -- PER-128: the coach's AI weekly summary --

  getCachedCoachClientWeeklySummary(
    userId: string,
    clientId: string,
  ): CoachWeeklySummary | null {
    return this.readClientBlob<CoachWeeklySummary>(
      "cached_coach_client_weekly_summary",
      userId,
      clientId,
    );
  }

  cacheCoachClientWeeklySummary(
    userId: string,
    clientId: string,
    value: CoachWeeklySummary,
  ): void {
    this.writeClientBlob(
      "cached_coach_client_weekly_summary",
      userId,
      clientId,
      value,
    );
  }

  clearCachedCoachClientWeeklySummary(userId: string, clientId: string): void {
    this.getDb().runSync(
      `DELETE FROM cached_coach_client_weekly_summary WHERE user_id = ? AND client_id = ?`,
      [userId, clientId],
    );
  }

  // -- PER-216: coach iPhone You --

  getCachedCoachPractice(userId: string): CoachPractice | null {
    return this.readBlob<CoachPractice>("cached_coach_practice", userId);
  }

  cacheCoachPractice(userId: string, value: CoachPractice): void {
    this.writeBlob("cached_coach_practice", userId, value);
  }

  getCachedTranslationConsents(userId: string): TranslationConsent[] | null {
    return this.readBlob<TranslationConsent[]>(
      "cached_translation_consents",
      userId,
    );
  }

  cacheTranslationConsents(userId: string, value: TranslationConsent[]): void {
    this.writeBlob("cached_translation_consents", userId, value);
  }
}

/** Raw `cached_notifications` row as stored (snake_case columns). */
/** The `removed_notifications` row that stands for "Clear all". */
const ALL_NOTIFICATIONS = "*";

type CachedNotificationRow = {
  id: string;
  type: string;
  title: string;
  body: string;
  deep_link: string | null;
  data_json: string;
  related_entity_type: string | null;
  related_entity_id: string | null;
  read_at: string | null;
  created_at: string;
};

/** Re-hydrate a cached row into the domain `Notification`. */
function rowToNotification(row: CachedNotificationRow): Notification {
  let data: Record<string, unknown> = {};
  try {
    data = JSON.parse(row.data_json) as Record<string, unknown>;
  } catch {
    data = {};
  }
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    deepLink: row.deep_link,
    data,
    relatedEntityType: row.related_entity_type,
    relatedEntityId: row.related_entity_id,
    readAt: row.read_at,
    createdAt: row.created_at,
  };
}

type ActiveSessionRow = {
  id: string;
  user_id: string;
  workout_id: string | null;
  template_variation_kind: string | null;
  name: string;
  status: string;
  started_at: string;
  completed_at: string | null;
  notes: string | null;
  activity_environment: string | null;
  location_name: string | null;
  retrospective_completed_at: string | null;
  retrospective_duration_seconds: number | null;
  client_id: string | null;
  client_name: string | null;
  client_initials: string | null;
};

type SessionExerciseRow = {
  id: string;
  session_id: string;
  exercise_id: string;
  exercise_name: string;
  exercise_category: string | null;
  sort_order: number;
  superset_group: number | null;
  is_substituted: number;
  original_exercise_id: string | null;
  notes: string | null;
};

type ExerciseSetRow = {
  id: string;
  session_exercise_id: string;
  set_number: number;
  weight_kg: number | null;
  reps: number | null;
  rpe: number | null;
  duration_seconds: number | null;
  distance_meters: number | null;
  is_completed: number;
  completed_at: string | null;
};

type PersonalRecordRow = {
  id: string;
  user_id: string;
  exercise_id: string;
  exercise_name: string;
  record_type: string;
  value: number;
  session_id: string | null;
  set_id: string | null;
  achieved_at: string;
};

function toExerciseSet(row: ExerciseSetRow): ExerciseSet {
  return {
    id: row.id,
    sessionExerciseId: row.session_exercise_id,
    setNumber: row.set_number,
    weightKg: row.weight_kg,
    reps: row.reps,
    rpe: row.rpe,
    durationSeconds: row.duration_seconds,
    distanceMeters: row.distance_meters,
    isCompleted: row.is_completed === 1,
    completedAt: row.completed_at,
  };
}

function toPersonalRecord(row: PersonalRecordRow): PersonalRecord {
  return {
    id: row.id,
    userId: row.user_id,
    exerciseId: row.exercise_id,
    exerciseName: row.exercise_name,
    recordType: row.record_type as RecordType,
    value: row.value,
    sessionId: row.session_id,
    setId: row.set_id,
    achievedAt: row.achieved_at,
  };
}

/**
 * Rewrite `localId` → `serverId` across a cached list of workouts, FOLDING onto any
 * row that already carries the server id.
 *
 * The fold is the point. `cached_workouts` and `cached_coach_workout_library` are
 * JSON arrays rewritten in place, and on the ambiguous failure this branch exists for
 * a slice can legitimately hold BOTH ids at once: the create's POST commits, the
 * connection drops before the response, the entry stays `failed`, so a refresh inside
 * the backoff window writes the committed `w1` through while `unsyncedWorkoutsIn`
 * correctly preserves the optimistic `local-w1`. When the create is then replayed, a
 * bare in-place rewrite turns that into two entries with `id === "w1"` — duplicate
 * React keys in the list until the next refresh. The server-id row wins, mirroring
 * what `cached_workout_detail` gets for free from its `ON CONFLICT … DO UPDATE`.
 *
 * Returns null when nothing changed, so the caller can skip the write.
 */
function foldWorkoutIdInList(
  workouts: Workout[],
  localId: string,
  serverId: string,
): Workout[] | null {
  if (!workouts.some((w) => w.id === localId)) return null;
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

function mapRow(row: Record<string, unknown>): SyncQueueEntry {
  return {
    id: row.id as number,
    entityType: row.entity_type as string,
    entityId: row.entity_id as string | null,
    operation: row.operation as SyncOperation,
    payload: row.payload as string,
    endpoint: row.endpoint as string,
    method: row.method as string,
    status: row.status as SyncStatus,
    retryCount: row.retry_count as number,
    maxRetries: row.max_retries as number,
    errorMessage: row.error_message as string | null,
    createdAt: row.created_at as string,
    entitlementVerdict: parseEntitlementVerdict(row.entitlement_verdict),
    // `?? null` rather than a cast: a row written before these columns existed
    // reads back `undefined`, and the drain branches on `!= null` to decide
    // whether to send the header.
    idempotencyKey: (row.idempotency_key as string | null) ?? null,
    nextAttemptAt: (row.next_attempt_at as string | null) ?? null,
    deferCount: (row.defer_count as number | null) ?? 0,
    dispatchCount: (row.dispatch_count as number | null) ?? 0,
    deferKind: (row.defer_kind as DeferKind | null) ?? null,
  };
}

/**
 * Parse the stored JSON-serialised verdict. Returns null when the row
 * has no verdict (the common case — only blocked entries carry one)
 * or when the stored JSON is malformed (defensive; the writer is our
 * own JSON.stringify so corruption is unlikely but never throw the
 * read path on a bad row).
 */
function parseEntitlementVerdict(raw: unknown): EntitlementVerdict | null {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw !== "string") return null;
  try {
    return JSON.parse(raw) as EntitlementVerdict;
  } catch {
    return null;
  }
}

/** A session under a new id, with its exercises' session ids rewritten. */
function renameSession(
  s: WorkoutSession,
  localId: string,
  serverId: string,
): WorkoutSession {
  return {
    ...s,
    id: serverId,
    exercises: s.exercises.map((e) =>
      e.sessionId === localId ? { ...e, sessionId: serverId } : e,
    ),
  };
}

/**
 * When a saved workout shows the phone was keeping its log: a live finish
 * from its start; a back-dated (retrospective) one only from now.
 */
export function trainingLogStart(session: WorkoutSession): string {
  return session.retrospectiveCompletedAt
    ? new Date().toISOString()
    : session.startedAt;
}
