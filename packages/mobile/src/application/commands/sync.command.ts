import { langQuery } from "@/adapters/api/langParam";
import type { UploadFile } from "@/domain/models/uploadFile";
import type { AuthPort } from "@/domain/ports/auth.port";
import type {
  DeferKind,
  RecordResponseSummary,
  RecordResponseSummaryPR,
  StoragePort,
  SyncQueueEntry,
} from "@/domain/ports/storage.port";
import {
  isAutoResolvableSyncEntry,
  type EntitlementVerdict,
} from "@/domain/ports/sync.types";
import type { ApiPort, HabitConfigEntry } from "@/domain/ports/api.port";
import { habitConfigFromEntry } from "@/domain/models/habit-config";
import { normalizePreferences } from "@/domain/models/notification-preferences";
import type { MealprintPreferences } from "@/domain/models/mealprint";
import type { Workout } from "@/domain/models/workout";
import {
  noteSessionDispatched,
  noteSessionSynced,
} from "@/domain/services/programmeOrder.service";
import { pendingPreferenceOverrides } from "@/application/notifications/queries/preferences.query";
import { parseEntitlementDeniedResponseText } from "@/shared/errors/parseEntitlement";
import { resolveExercisePayloadReferences } from "@/application/commands/resolveExerciseReferences";
import { captureSyncFailure } from "@/lib/sentry";
import {
  orderedPreferences,
  stripSupersededPreferences,
} from "./profile-preference-queue";
import { isUnrecordableSessionPayload } from "./session/complete-session.command";
import type { UserMeal } from "@/domain/models/userMeals";
import { localIdFactory } from "./localId";
import {
  applyWaterSynced,
  sendWaterLog,
  WATER_LOG_ENTITY,
} from "./waterLog.command";
import { applyUserMealsResponse, USER_MEALS_ENTITY } from "./userMeals.command";
import {
  applyNutritionPlanConflict,
  applyNutritionPlanSynced,
  MEAL_PLANS_ENDPOINT,
  NUTRITION_PLAN_ASSIGNMENT_ENTITY,
  NUTRITION_PLAN_ENTITY,
  SHOPPING_LIST_CLEAR_ID,
  SHOPPING_LIST_PLAN_ENTITY,
} from "./nutritionPlans.command";
import {
  applyCoachFormsConflict,
  applyCoachFormsSyncSuccess,
  COACH_FORMS_ENTITIES,
} from "./coachForms.command";
import {
  applyCoachClientConflict,
  applyCoachClientSyncSuccess,
  COACH_CLIENT_ENTITIES,
  isCoachClientChainBlocked,
} from "./coachClientProfiles.command";
import type { ApiError } from "@/shared/errors/result";
import type { PendingProgressPhotoSet } from "@/domain/models/progressPhotos";
import {
  nextUploadDelayMs,
  withSet,
} from "@/domain/services/progressPhotos.service";
import {
  enqueueProgressPhotoSetDate,
  enqueueProgressPhotoSetDelete,
  isGonePhotoSetDateChange,
  recordUploadedPhotoSet,
} from "./progressPhotos.command";
import { readLocalFile } from "@/shared/utils/localFile";
import {
  applyFormDismissalRefusal,
  applyFormDismissalSynced,
  applyFormResponseRefusal,
  applyFormResponseSynced,
  FORM_RESPONSE_ENTITY,
} from "./athleteForms.command";
import {
  applyCoachResourcesSyncSuccess,
  COACH_RESOURCE_ENTITY,
} from "./coachResources.command";
import { isGoneTodayActioned } from "./coachNotifications.command";
import { isGoneTranslationChoice } from "./translationConsent.command";
import { isGoneNotificationRemoval } from "@/application/notifications/commands/remove.command";
import {
  applyLibraryEditSynced,
  isGoneNutritionEntryWrite,
} from "./nutrition.command";
import {
  applyCoachSessionRefusal,
  applyCoachSessionSyncSuccess,
  COACH_SESSION_ENTITY,
  isSettledAnswerRefusal,
} from "./coachCalendar.command";
import { isGoneCoachWrite } from "./leaveCoach.command";
import { isSettledProgramAssignRefusal } from "./programAssign.command";

/** A non-OK HTTP response from a sync POST/PUT/DELETE, carrying the status so
 * the drain can classify permanent vs transient failures. */
/**
 * Does this body look like a real `nutrition_preferences` row?
 *
 * Checks only the fields a consumer will dereference without a guard — the four
 * arrays and the two scalars. Deliberately not a full validator: the goal is to
 * refuse a body that would make the cache CRASH a reader, not to re-validate the
 * server. `summarisePreferences` calls `.filter` on `dietaryPatterns`, so an
 * `undefined` there is a thrown TypeError on the Fuel Targets screen.
 */
function isMealprintPreferencesEcho(
  value: unknown,
): value is MealprintPreferences {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return (
    Array.isArray(row.dietaryPatterns) &&
    Array.isArray(row.avoidAllergens) &&
    Array.isArray(row.avoidFoods) &&
    Array.isArray(row.likedFoods) &&
    typeof row.mealsPerDay === "number" &&
    typeof row.effortLevel === "string"
  );
}

/**
 * Where an entry is sent. A finished workout's reply brings back its records,
 * so it asks for exercise names in the language on screen (PER-246). The
 * language is the one now, not the one the workout was queued in.
 */
const addressOf = (entry: SyncQueueEntry) =>
  entry.endpoint === "/sessions/record"
    ? `${entry.endpoint}${langQuery()}`
    : entry.endpoint;

class SyncHttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "SyncHttpError";
  }
}

/**
 * A permanent client error the drain must NOT retry: a 4xx that a re-send of
 * the identical request can never turn into a 2xx (malformed body, missing
 * ref, gone, conflict). Excluded (i.e. kept RETRYABLE):
 * - 401 Unauthorized — the token is refreshed per-entry; a session-refresh
 *   race right after reconnect (exactly when a batch drains) can send a
 *   stale/absent token, and a retry with a fresh one succeeds. Marking it
 *   permanent would strand every entry behind a momentary auth blip.
 * - 403 Forbidden — can be transient in this app: a coach action queued while
 *   role/subscription state is diverged (the coach-mode 403 trap) succeeds once
 *   the entitlement trigger re-syncs.
 * - 408 Request Timeout / 429 Too Many Requests — explicitly retry-worthy.
 * - 402 — handled earlier as `blocked_entitlement`; a malformed 402 body
 *   deliberately falls through to the transient path (never fabricate a verdict).
 */
function isPermanentClientError(status: number): boolean {
  return (
    status >= 400 &&
    status < 500 &&
    status !== 401 &&
    status !== 402 &&
    status !== 403 &&
    status !== 408 &&
    status !== 429
  );
}

/**
 * Does this payload still reference a dependency's `local-…` id (a recipe/
 * meal/food/workout created offline-first that hasn't synced yet)? Such a
 * reference resolves when the dependency's create flushes and its
 * `swapLocal*Id` rewrites the STORED payload — but this drain already
 * snapshotted the stale payload via `getPendingMutations()`, so the send in
 * THIS pass still carries the local id and 4xxs (e.g. `recipe_not_found`).
 * That failure is DEFERRED, not permanent: the next drain re-reads the
 * now-swapped row and succeeds. So a 4xx here must stay retryable rather than
 * become `permanently_failed` (which would strand it before the retry).
 */
function referencesUnsyncedLocalId(payload: string): boolean {
  let body: unknown;
  try {
    body = JSON.parse(payload) as unknown;
  } catch {
    return false;
  }
  return containsLocalId(body, 0);
}

/**
 * Maximum object depth walked by `containsLocalId`.
 *
 * The deepest real payload is a workout create — `{ exercises: [ { … } ] }`, i.e.
 * depth 3 — so 6 is generous while still bounding a pathological or hostile
 * structure. Sync payloads are locally authored, but a payload can carry
 * server-echoed content and this runs on every failed entry.
 */
const LOCAL_ID_SCAN_MAX_DEPTH = 6;

/**
 * Does any string ANYWHERE in this payload look like an unsynced local id?
 *
 * Deliberately a full recursive walk rather than a list of known keys. The
 * previous version checked four TOP-LEVEL scalar keys
 * (`recipeId`/`mealId`/`foodId`/`workoutId`) and so never looked at
 * `exercises[].exerciseId` — which is precisely where a `local-…` id lives when a
 * user adds a just-created custom exercise to a workout. The resulting 400 was
 * therefore classified PERMANENT on the first attempt and the workout was lost,
 * even though the reference would have resolved once the exercise create flushed.
 *
 * Any new nested reference is covered automatically; a key allowlist would have
 * to be remembered, and forgetting it is silent.
 */
function containsLocalId(value: unknown, depth: number): boolean {
  if (depth > LOCAL_ID_SCAN_MAX_DEPTH) return false;
  if (typeof value === "string") return value.startsWith("local-");
  if (Array.isArray(value)) {
    return value.some((item) => containsLocalId(item, depth + 1));
  }
  if (value !== null && typeof value === "object") {
    return Object.values(value as Record<string, unknown>).some((item) =>
      containsLocalId(item, depth + 1),
    );
  }
  return false;
}

/**
 * Does the ENDPOINT still address an unsynced local id?
 *
 * `update-workout` and `delete-workout` interpolate the id into the path
 * (`/workouts/local-…`), and a DELETE carries no payload at all, so the
 * payload-only check above could never see it. Such a request 400s with
 * "Invalid identifier format" (Postgres 22P02 on the uuid column) and — being a
 * 4xx — was marked permanent, stranding the edit or delete forever. It resolves
 * as soon as the create flushes and `swapLocalWorkoutId` rewrites the endpoint.
 */
function endpointReferencesUnsyncedLocalId(endpoint: string): boolean {
  return endpoint.split(/[/?&=]/).some((part) => part.startsWith("local-"));
}

/**
 * Translate an `/exercises` payload's domain enum references into catalogue
 * UUIDs. Returns the serialized body to send, or a reason to defer.
 *
 * A malformed stored payload (not JSON, or not an object) is passed through
 * untouched: the drain's job is not to validate history, and the server's own
 * rejection is the right place for that to surface.
 */
function prepareExercisePayload(
  storage: StoragePort,
  payload: string,
):
  | { body: string; deferReason: null; deferKind: null }
  | { body: null; deferReason: string; deferKind: DeferKind } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(payload);
  } catch {
    return { body: payload, deferReason: null, deferKind: null };
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { body: payload, deferReason: null, deferKind: null };
  }

  const resolution = resolveExercisePayloadReferences(
    storage,
    parsed as Record<string, unknown>,
  );
  switch (resolution.status) {
    case "unchanged":
      return { body: payload, deferReason: null, deferKind: null };
    case "resolved":
      return {
        body: JSON.stringify(resolution.payload),
        deferReason: null,
        deferKind: null,
      };
    case "catalogue_unavailable":
      // ⚠ `transport`, NOT `resolution`. The catalogue is fetched over the network,
      // so regaining connectivity IS new information here — its own reason string
      // says "waiting for the reference list". Filing it as `resolution` meant the
      // reconnect self-heal skipped it, so an exercise queued while the catalogue
      // was cold exhausted without a single request leaving the device and then sat
      // in /sync-failed needing a manual Retry (an exercise EDIT never even
      // qualifies for the resurrect, which requires `operation === "create"`).
      // Reachable: `useReferenceListBootstrap` swallows a failed fetch and does not
      // retry within the session, so one offline sign-in leaves the catalogue cold
      // for the whole app run.
      return {
        body: null,
        deferReason: `Waiting for the ${resolution.kinds.join(" + ")} reference list before sending; will retry.`,
        deferKind: "transport",
      };
    case "unresolvable":
      // Loud, and it names the offending members so the mapping table can be
      // fixed. Deferring (rather than sending a silently-shortened array) is
      // deliberate: a partial send would create the exercise with its muscles
      // or equipment quietly missing.
      //
      // `resolution`: this member is absent from a catalogue we HAVE, so no amount
      // of connectivity changes the verdict. It must reach the ceiling and surface.
      return {
        body: null,
        deferReason: `No catalogue entry for: ${resolution.unresolved.join(", ")}. Exercise not sent.`,
        deferKind: "resolution",
      };
  }
}

/**
 * How many times an entry may be POSTPONED without consuming its retry budget
 * before the drain starts charging the budget again.
 *
 * Deferral exists because a transport failure or a missing reference catalogue is
 * not the server rejecting the request — no attempt was made in the sense the
 * budget measures — and charging it meant ~25 seconds offline could exhaust an
 * entry and strand real user data.
 *
 * But budget-free must not mean consequence-free. A deferred entry is invisible to
 * every sync surface: `getFailedExhaustedEntries` gates on
 * `retryCount >= maxRetries`, and that query is the sole source for both the
 * sync-failed banner and the review screen. Deferring forever therefore means a
 * mutation that can NEVER succeed — a permanently unreachable host, a catalogue
 * entry that will never exist, a bug in the request builder — retries silently for
 * the life of the install with no banner, no review row, and no way for the user to
 * discard it. That is a worse failure than the one deferral fixed.
 *
 * Past this ceiling the drain falls back to `markMutationFailed`, so the entry
 * exhausts, surfaces in /sync-failed, and becomes user-retryable (a Retry resets
 * the counter, giving it the full free run again). At a ≥5s window per deferral the
 * ceiling is at least a minute of continuous failure, and in practice many app
 * foregrounds — far beyond the blip this protects against.
 */
export const MAX_TRANSPORT_DEFERRALS = 12;

/**
 * Postpone this entry without charging its retry budget — unless it has already
 * used up its free postponements, in which case charge the budget so it can
 * eventually exhaust and become visible. See `MAX_TRANSPORT_DEFERRALS`.
 *
 * `deferCount` is read from the caller's snapshot, i.e. the pre-update value, so
 * the Nth call is the one that escalates.
 */
function deferOrCharge(
  storage: StoragePort,
  entry: SyncQueueEntry,
  reason: string,
  kind: DeferKind,
): boolean {
  if (entry.deferCount >= MAX_TRANSPORT_DEFERRALS) {
    // Computed BEFORE the mark. `entry` is a snapshot for the SQLite adapter, so
    // `retryCount + 1` is this attempt's number — but the in-memory double returns
    // LIVE references, so reading it AFTER the mark saw the already-incremented
    // value and the `+ 1` became unobservable: weakening the test to
    // `>= maxRetries` left all 113 sync tests green while, in production, silently
    // disabling BOTH the Sentry report and the sibling collapse for this entire
    // path — and the ceiling is the only route to the collapse for an
    // offline-deferred row, since a deferral never raises a SyncHttpError. (The
    // SyncHttpError branch below already computes its equivalent before its own
    // mark, for exactly this reason.)
    const willExhaust = entry.retryCount + 1 >= entry.maxRetries;
    storage.markMutationFailed(entry.id, reason);
    // Escalation past the ceiling can be the attempt that exhausts the budget, and
    // it reaches this function instead of the SyncHttpError branch below — so
    // without this the two cases the ceiling exists to surface (a throw from our own
    // request-building code, and an `unresolvable` catalogue member whose own
    // docstring promises to be "loud") would reach the USER's banner but never the
    // team's telemetry.
    if (willExhaust) {
      reportTerminalFailure(entry, reason);
      // The ceiling path only ever calls `markMutationFailed`, never
      // `markMutationPermanentlyFailed`.
      collapseStrandedLocalIdSiblings(storage, entry, false);
    }
    // Reported to the caller rather than handled here: quota reconciliation
    // needs `auth` (for the userId) and is therefore async, while this
    // function is sync and called from two places. Returning the fact keeps
    // both call sites able to release the optimistic count.
    return willExhaust;
  }
  storage.markMutationDeferred(entry.id, reason, kind);
  return false;
}

/**
 * Parse a stored payload into a plain object, or null if it isn't one. Arrays and
 * scalars are rejected because the only use here is spreading two bodies together.
 */
function parseObject(payload: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(payload);
    if (
      parsed === null ||
      typeof parsed !== "object" ||
      Array.isArray(parsed)
    ) {
      return null;
    }
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Report a mutation the drain will never pick up again. Best-effort by contract:
 * telemetry is not allowed to change a sync outcome.
 */
function reportTerminalFailure(entry: SyncQueueEntry, message: string): void {
  try {
    captureSyncFailure({
      endpoint: entry.endpoint,
      entityType: entry.entityType,
      operation: entry.operation,
      message,
    });
  } catch {
    // swallow — telemetry is not allowed to affect sync outcomes
  }
}

/**
 * Put a reconciled workout back once its create finally lands.
 *
 * The symmetric half of `discardOptimisticRowForDeadWorkoutCreate`. When a dead
 * create is later revived — the user taps Retry on `/sync-failed`, or
 * `useAutoRetryOnUpgrade` re-sends a 402-blocked entry the moment they upgrade
 * — the POST succeeds and the server now holds the workout, but the local cache
 * row was removed when the entry went terminal. `swapLocalWorkoutId` only
 * rewrites rows keyed BY the local id, so it no-ops on an absent row, and
 * nothing else would put the workout back until the next network list refresh.
 *
 * That is not merely cosmetic: `quota.used` also stays one below the server's
 * count, and `useWorkoutCreateCapGate` reads it — so a capped free user who
 * just paid would be waved straight past the cap into a server 402.
 *
 * Only fires when the row really is missing under BOTH ids, so the ordinary
 * first-attempt success (where the optimistic row is present and the swap has
 * just rewritten it) is untouched.
 */
function restoreReconciledWorkout(
  storage: StoragePort,
  userId: string,
  localId: string,
  serverWorkout: Workout,
): void {
  const alreadyCached =
    storage.getCachedWorkoutDetail(userId, serverWorkout.id) !== null ||
    storage.getCachedWorkoutDetail(userId, localId) !== null;

  // ⚠ The detail cache alone is NOT a sufficient guard. `refreshWorkouts`
  // splatters a detail row for everything in a list payload, so the `mine`
  // path is covered by it — but `CoachWorkoutLibraryContainer` writes ONLY
  // `cacheCoachWorkoutLibrary`, with no detail splatter. So a coach-authored
  // create that died, was swept from the library, then came back via a library
  // refresh would have no detail row, and a later Retry would prepend a SECOND
  // copy and push `quota.used` one ABOVE the server's real count — tripping
  // the total-cap lock a workout early. Check the slices this function
  // actually writes.
  const inASlice = [
    ...(storage.getCachedCoachWorkoutLibrary(userId) ?? []),
    ...(storage.getCachedWorkoutsList(userId, "mine")?.workouts ?? []),
  ].some((w) => w.id === serverWorkout.id || w.id === localId);

  if (alreadyCached || inASlice) return;

  storage.cacheWorkoutDetail(userId, serverWorkout);

  // Same slice choice `createWorkoutCommand` makes: a coach-authored workout
  // belongs to the coach library, everything else to `mine`.
  if (serverWorkout.showInOwnerLibrary === false) {
    const library = storage.getCachedCoachWorkoutLibrary(userId) ?? [];
    storage.cacheCoachWorkoutLibrary(userId, [serverWorkout, ...library]);
  } else {
    const mine = storage.getCachedWorkoutsList(userId, "mine");
    storage.cacheWorkoutsList(
      userId,
      "mine",
      [serverWorkout, ...(mine?.workouts ?? [])],
      mine?.quota ?? null,
    );
  }

  // The server's count went up by one, so the mirror must too — the reconcile
  // gave this bump back when the create died.
  const mine = storage.getCachedWorkoutsList(userId, "mine");
  if (mine?.quota) {
    storage.cacheWorkoutsList(userId, "mine", mine.workouts, {
      ...mine.quota,
      used: mine.quota.used + 1,
    });
  }
}

/**
 * Drop the optimistic row a workout create left behind when that create dies.
 *
 * `createWorkoutCommand` is optimistic in two ways: it writes the workout into
 * the detail + list caches, and it bumps `quota.used`. Both bet that the POST
 * will land. When it doesn't — retries exhausted, a permanent 4xx, or a 402
 * entitlement block — nothing used to undo either, so the workout stayed on
 * screen forever, indistinguishable from a synced one, and kept counting
 * against the cap. A free user was then locked out at "4 of 3" over a list the
 * server saw as 3, and the create they were being asked to upgrade for did not
 * exist anywhere but this device's cache.
 *
 * The row goes, and `removeCachedWorkout`'s decrement takes the bump with it.
 * That is NOT throwing the user's work away: the create's payload lives on the
 * queue entry, which `/sync-failed` (or `/sync-blocked`) still lists with a
 * Retry that re-POSTs it verbatim — and for a 402, `useAutoRetryOnUpgrade`
 * fires it automatically the moment the user upgrades. The cache row was only
 * ever a preview of a mutation; the mutation is the artifact worth keeping, and
 * the queue is where this app has always kept it.
 *
 * Scoped to workout CREATEs: an edit or delete never moved the count, and a
 * dead edit's row is the last-known-good server state rather than a
 * fabrication. Best-effort throughout — failing to resolve the session must
 * not change the drain's outcome for an entry that is already marked.
 *
 * ⚠ One case this CANNOT distinguish: a POST that the server committed but
 * whose response was lost. `dispatch_count` is deliberately pessimistic
 * ("could the server have seen this?") and cannot separate that from a request
 * that never left an offline device, so both reach here. The narrow window
 * needs the whole retry budget to drain without one attempt succeeding, because
 * every entry carries an `Idempotency-Key` and `workoutsCreateHandler` resolves
 * a replay to 201 with the committed row ahead of its entitlement gate — so an
 * ordinary retry after a lost response SUCCEEDS and never becomes terminal.
 *
 * Removing the row is still the better trade in that window. If the server does
 * hold the workout, the next successful list refresh brings it back under its
 * server id, and `restoreReconciledWorkout` puts it back the moment a Retry
 * lands — so the outcome is a transient disappearance. Keeping the row instead
 * would leave a PERMANENT phantom in the far more common case where the server
 * holds nothing, which is the bug being fixed.
 */
async function discardOptimisticRowForDeadWorkoutCreate(
  storage: StoragePort,
  auth: AuthPort,
  entry: SyncQueueEntry,
): Promise<void> {
  if (entry.entityType !== "workout" || entry.operation !== "create") return;
  if (entry.entityId === null) return;
  try {
    const session = await auth.getSession();
    if (!session.ok || !session.value) return;
    storage.removeCachedWorkout(session.value.userId, entry.entityId);
  } catch {
    // swallow — reconciliation is not allowed to affect sync outcomes
  }
}

/**
 * When a CREATE dies terminally, collapse the siblings still addressing its
 * `local-…` id onto it: fold the newest queued EDIT into the create's body, then
 * discard them.
 *
 * Why they need collapsing. Such a sibling only becomes sendable via the id swap
 * that runs when the create SUCCEEDS, so while the create sits terminal the sibling
 * addresses a path Postgres rejects with 22P02. `endpointReferencesUnsyncedLocalId`
 * (correctly) classifies that 400 as retryable rather than permanent, so it burns
 * its whole budget and surfaces in /sync-failed as "Invalid identifier format" for a
 * row the user was told was created, or deleted — the exact symptom
 * `delete-exercise` exists to stop producing, arriving by another route: a queued
 * `DELETE /exercises/local-…` parked behind a create that then dies.
 *
 * ⚠ Why the FOLD is not optional, and why discarding alone was a data-loss bug.
 * `canRewriteWithoutReplayingKey` deliberately refuses to coalesce an edit into a
 * dispatched create and enqueues a separate `PATCH /exercises/local-…` instead — so
 * the sibling this function finds is very often the user's edit, and the create
 * still carries the PRE-edit body. Discarding it left the edit nowhere: a Retry
 * re-sent the original name, `swapLocalExerciseId` ran, the next write-through
 * replaced the cached row with server truth, and the edit vanished with no error —
 * precisely the silent loss the coalescing guard was written to prevent. The two
 * fixes landed in the same commit and cancelled each other out.
 *
 * A terminal create is also not as dead as that reasoning assumed: exhausted entries
 * are user-retryable via `resetFailedEntries`, `permanently_failed` ones re-open when
 * an edit coalesces into them, and reconnect now auto-resurrects replay-safe creates.
 * Folding is what keeps the edit alive across every one of those routes — the create
 * is the entry that survives, so the latest body has to live on it.
 *
 * Only local-id-addressed siblings are touched; anything pointing at a real resource
 * is unrelated to this create's failure and stays.
 */
function collapseStrandedLocalIdSiblings(
  storage: StoragePort,
  entry: SyncQueueEntry,
  /**
   * Whether the caller just marked this entry `permanently_failed`.
   *
   * Passed in rather than read off `entry.status`, because `entry` is a SNAPSHOT:
   * `getPendingMutations` selects `WHERE status IN ('pending','failed')`, so its
   * rows can never carry `"permanently_failed"` however the drain has since marked
   * them. Reading the snapshot therefore skipped the re-open, `updateMutationPayload`
   * (status-conditional on pending/failed) matched zero rows, and the discard below
   * deleted the user's edit anyway — the exact loss this function's docstring says
   * the fold exists to prevent. The in-memory double returned LIVE rows, so the test
   * written for that bug could not fail.
   */
  wasPermanentlyFailed: boolean,
): void {
  if (entry.operation !== "create" || entry.entityId === null) return;
  try {
    const stranded = storage
      .getQueuedEntriesForEntity(entry.entityType, entry.entityId)
      .filter(
        (sibling) =>
          sibling.id !== entry.id &&
          endpointReferencesUnsyncedLocalId(sibling.endpoint),
      );
    if (stranded.length === 0) return;

    // ⚠ A stranded DELETE is terminal intent for the whole ENTITY, so the create
    // must not be left behind alone. Doing that was a live data-resurrection bug:
    // delete a never-synced workout offline (`delete-workout` evicts the cache and
    // enqueues `DELETE /workouts/local-w1`), stay offline until the create exhausts,
    // and the collapse discarded the DELETE — leaving a create that satisfies every
    // clause of `useSyncWorker`'s `replaySafe` filter. The next reconnect resurrected
    // it, the POST landed, and nothing remained to undo it: the workout the user
    // deleted reappeared on the next refresh and consumed a slot against their quota.
    //
    // But discarding BOTH is only right when nothing can have committed, and for the
    // ambiguous failure this branch exists for that is precisely unknown: the POST is
    // dispatched, the server commits, the connection drops before the response,
    // `fetch` rejects. Dropping both rows there leaves the workout on the SERVER and
    // gone locally — so the next refresh re-materialises the row the user deleted,
    // the same harm by the opposite route. `dispatchCount` answers this, and it is
    // already maxed out by the time the collapse runs.
    //
    // So: discard both only where the server provably never accepted it — an explicit
    // rejection (`permanently_failed`), or a request that never left the device
    // (`dispatchCount === 0`). Otherwise keep BOTH and let the pair resolve itself:
    // the create carries an idempotency key, so replaying it (via the reconnect
    // resurrect, or the user's Retry) returns the row the first attempt made,
    // `swapLocal*Id` rewrites the DELETE's endpoint onto the real id, and the delete
    // lands. Deliberately NOT reset here — resetting on the very failure that
    // triggered the collapse would spin: pending → drain → fail → collapse → reset.
    if (stranded.some((sibling) => sibling.operation === "delete")) {
      const nothingCommitted =
        wasPermanentlyFailed || entry.dispatchCount === 0;
      if (nothingCommitted) {
        storage.discardEntries([entry.id, ...stranded.map((s) => s.id)]);
      }
      return;
    }

    // PER-133: a meal-plan duplicate (`POST …/:id/duplicate`) has no body —
    // the server copies the source — so an edit folded into it would be lost.
    // Keep the edit as its own row; the id swap retargets it when the
    // duplicate lands (Inspector Brad, #554).
    if (
      entry.entityType === NUTRITION_PLAN_ENTITY &&
      entry.endpoint !== MEAL_PLANS_ENDPOINT
    ) {
      return;
    }

    // Newest edit wins — later edits supersede earlier ones, and the enqueue order
    // `getQueuedEntriesForEntity` returns is the order they were made in
    // (`created_at ASC, id ASC`, and `id` is the rowid).
    const newestEdit = stranded
      .filter((sibling) => sibling.operation === "update")
      .at(-1);
    if (newestEdit) {
      const editBody = parseObject(newestEdit.payload);
      if (editBody !== null) {
        // MERGE onto the create's body rather than replacing it. A PATCH is allowed
        // to be partial, and a replace silently drops whatever it omits: an
        // athlete-context workout edit leaves `showInOwnerLibrary` out entirely
        // (`WorkoutEditorContainer` sets it only for a coach), so a replace made the
        // handler apply its `?? true` default and a workout the coach authored FOR A
        // CLIENT surfaced in the coach's own My Workouts. Merging also removes the
        // assumption that create and update payloads are shape-identical — true
        // today, but only by coincidence of what the editors happen to send.
        const createBody = parseObject(entry.payload);
        const merged =
          createBody === null ? editBody : { ...createBody, ...editBody };

        // `updateMutationPayload` no-ops on a terminal row, so a permanently_failed
        // create has to be re-opened first — same order, and same reason, as
        // `update-exercise`'s own coalescing path. An exhausted (`failed`) create
        // needs no reset: it is already rewritable, and re-opening it would silently
        // resurrect a create the user has not asked to retry.
        if (wasPermanentlyFailed) {
          storage.resetFailedEntries([entry.id]);
        }
        storage.updateMutationPayload(entry.id, merged);
      }
    }

    storage.discardEntries(stranded.map((s) => s.id));
  } catch (err) {
    // Cleanup is opportunistic — never let it break the drain's own accounting.
    console.error("[sync] stranded-sibling collapse failed:", err);
  }
}

/**
 * Is this entry eligible to be sent right now?
 *
 * `getPendingMutations` returns everything still RETRYABLE — the question the
 * status UI and the coalescing paths ask. Backoff is a different question ("not
 * yet"), so it is applied here, at the point of sending, rather than by hiding
 * rows from the queue read.
 *
 * A malformed or unparseable `nextAttemptAt` is treated as DUE. Refusing to send
 * because a timestamp could not be parsed would strand the mutation, which is a
 * far worse outcome than one early retry.
 *
 * Exported so the worker's loop can use the same predicate it drains by — if the
 * two disagreed, the loop would spin on an entry the drain always skips.
 */
export function isMutationDue(
  entry: Pick<SyncQueueEntry, "nextAttemptAt">,
  now: number = Date.now(),
): boolean {
  if (entry.nextAttemptAt === null) return true;
  // SQLite's `datetime('now')` yields "YYYY-MM-DD HH:MM:SS" in UTC with no zone
  // marker, which `Date.parse` reads as LOCAL time — hours out in either
  // direction. Normalise to ISO-with-Z before parsing.
  const normalized = entry.nextAttemptAt.includes("T")
    ? entry.nextAttemptAt
    : `${entry.nextAttemptAt.replace(" ", "T")}Z`;
  const dueAt = Date.parse(normalized);
  if (Number.isNaN(dueAt)) return true;
  return dueAt <= now;
}

/**
 * The complete dispatch predicate shared by the drain and its worker loop.
 * Keeping this in one place is load-bearing: if the worker calls the drain
 * again for a row the drain must skip, its do/while loop becomes a hot spin.
 */
export function isMutationEligible(
  storage: StoragePort,
  entry: SyncQueueEntry,
  now: number = Date.now(),
): boolean {
  if (!isMutationDue(entry, now)) return false;
  // PER-133: a meal plan's writes (create, edits, delete) are ordered: a
  // newer PUT must never overtake an older one still waiting to retry, or a
  // stale edit wins or a false conflict drops the newer one (Inspector Brad,
  // #554).
  // The same holds for a plan's shopping-list add/remove and a coach plan's
  // Add to my plans / Not now: the last answer must land last.
  //
  // Clear list (11 Dec) touches every plan on the list, so it is ordered
  // against every shopping-list write: it waits for any add/remove queued
  // before it, and any queued after it waits for the clear.
  if (
    entry.entityType === SHOPPING_LIST_PLAN_ENTITY &&
    storage
      .getUncompletedMutations()
      .some(
        (older) =>
          older.entityType === SHOPPING_LIST_PLAN_ENTITY &&
          older.id < entry.id &&
          isAutoResolvableSyncEntry(older) &&
          (entry.entityId === SHOPPING_LIST_CLEAR_ID ||
            older.entityId === SHOPPING_LIST_CLEAR_ID),
      )
  ) {
    return false;
  }
  if (
    (entry.entityType === NUTRITION_PLAN_ENTITY ||
      entry.entityType === SHOPPING_LIST_PLAN_ENTITY ||
      entry.entityType === NUTRITION_PLAN_ASSIGNMENT_ENTITY ||
      // PER-247: each water write is built on the total the last one left.
      entry.entityType === WATER_LOG_ENTITY) &&
    entry.entityId !== null
  ) {
    // The drain's snapshot may predate an id swap earlier in this drain;
    // look the row up by its current entity id (Inspector Brad, #554).
    const entityId =
      storage.getMutationById(entry.id)?.entityId ?? entry.entityId;
    return !storage
      .getQueuedEntriesForEntity(entry.entityType, entityId)
      .some((older) => older.id < entry.id && isAutoResolvableSyncEntry(older));
  }
  // PER-125: an invited client's profile and set-up writes (one revision
  // chain per profile) and a client's settings go one at a time, in order.
  if (COACH_CLIENT_ENTITIES.includes(entry.entityType)) {
    return !isCoachClientChainBlocked(storage, entry);
  }
  if (entry.entityType !== "profile" || entry.entityId === null) return true;
  const choices = orderedPreferences(entry.payload);
  if (choices.length === 0) return true;

  // A template-visibility, language or food-market PATCH is ordered intent: an older OFF
  // must never arrive after a newer ON (or vice versa). Concurrent drains claim
  // different rows, so a per-row claim alone cannot preserve that order.
  return !storage
    .getQueuedEntriesForEntity("profile", entry.entityId)
    .some(
      (older) =>
        older.id < entry.id &&
        isAutoResolvableSyncEntry(older) &&
        orderedPreferences(older.payload).some((name) =>
          choices.includes(name),
        ),
    );
}

export type SyncResult = {
  processed: number;
  succeeded: number;
  failed: number;
  /**
   * M10.6: entries the server rejected with HTTP 402 +
   * `code: "ENTITLEMENT_DENIED"`. Captured separately from `failed`
   * because the entry got a definitive server verdict (not a transient
   * error) — it's now waiting on a tier upgrade or an explicit user
   * action, not on a retry. The invariant
   * `processed === succeeded + failed + blocked` holds.
   */
  blocked: number;
};

/**
 * Server response shape returned by `POST /sessions/record` —
 * `data: {…session, personalRecords, workoutsThisMonth}`. Only the
 * augmented fields (Phase 3b) are read here; the rest of the payload
 * is the canonical session re-fetch which the swap path already
 * consumes elsewhere.
 *
 * Spec: microservices/core/src/application/repositories/sessionRepository.ts
 *       (RecordedSession + DetectedPersonalRecord).
 */
type RecordSessionApiResponse = {
  data: {
    id: string;
    personalRecords: RecordResponseSummaryPR[];
    // Nullable on the wire even though the backend always emits it
    // today — if a deploy skew or partial rollback drops the field,
    // we want to fall through to the em-dash fallback rather than
    // fabricate a "0 workouts this month" stat tile after the user
    // just completed a workout (Inspector Brad PR #62 medium-
    // severity).
    workoutsThisMonth?: number | null;
  };
};

/**
 * Process the sync queue: send pending mutations to the SST API.
 *
 * Entries are processed in FIFO order. Each entry is marked in-flight,
 * sent, then marked completed or failed. Failed entries are retried
 * up to their max_retries limit.
 *
 * The auth token is refreshed per-entry to avoid mass 401 failures
 * when the token expires mid-queue (realistic after long offline periods).
 *
 * Call this when:
 * - Network connectivity is restored
 * - App comes to foreground
 * - After a local mutation is enqueued (debounced)
 */
/**
 * PER-83: drop queued session records that can never be accepted.
 *
 * Shipped builds enqueued `POST /sessions/record` (and the coach on-behalf
 * form) for a discarded EMPTY Quick Workout. Both endpoints require
 * `exercises` to have at least one item, so the server answers that body with
 * a deterministic 422 on every attempt: the entry exhausted its retries, sat in
 * /sync-failed (where Retry re-sent the identical body) and was resurrected on
 * reconnect, failing again each time. Nothing was ever lost — there was
 * nothing to save — so the only correct outcome is to remove the entry.
 *
 * Runs at the start of every drain, which covers the worker's on-mount flush
 * after an update, a manual Retry from /sync-failed, and any entry still
 * pending from before the update. `in_flight` rows are left alone: a running
 * drain owns them (and startup recovery returns them to `pending` before the
 * first drain).
 *
 * Returns the number of entries dropped. A payload that does not parse is left
 * for the ordinary path, never guessed at.
 */
export function purgeUnrecordableSessionRecords(storage: StoragePort): number {
  const unsendable = storage.getUncompletedMutations().filter((entry) => {
    if (
      entry.entityType !== "session" ||
      entry.operation !== "create" ||
      entry.method !== "POST" ||
      entry.status === "in_flight" ||
      !entry.endpoint.endsWith("/sessions/record")
    ) {
      return false;
    }
    try {
      return isUnrecordableSessionPayload(JSON.parse(entry.payload));
    } catch {
      return false;
    }
  });
  if (unsendable.length === 0) return 0;
  storage.discardEntries(unsendable.map((entry) => entry.id));
  return unsendable.length;
}

export async function processSyncQueue(
  storage: StoragePort,
  auth: AuthPort,
  apiBaseUrl: string,
  /**
   * Clock seam for the backoff check. Injected only by tests, which need to
   * assert "this entry is retried once its window opens" without sleeping.
   * Production always uses the real clock.
   */
  opts?: { now?: () => number },
): Promise<SyncResult> {
  const now = opts?.now ?? Date.now;
  try {
    purgeUnrecordableSessionRecords(storage);
  } catch (err) {
    // The cleanup must never block the ordinary drain.
    console.error("[sync] unrecordable session purge failed:", err);
  }
  const entries = storage.getPendingMutations();
  let succeeded = 0;
  let failed = 0;
  let blocked = 0;
  // PER-132: entries a food-log batch already sent (or deferred) this drain.
  // Their snapshot still looks due, so without this a deferred entry would be
  // claimed again and re-sent in the same pass.
  const batchHandled = new Set<number>();

  for (let entry of entries) {
    if (batchHandled.has(entry.id)) continue;
    if (entry.entityType === "profile" && entry.entityId !== null) {
      // A choice may have joined this row since the list above was read, while
      // an earlier entry was being sent. The checks below need what it holds now.
      const userId = entry.entityId;
      const current = storage.getMutationById(entry.id);
      if (current === null) continue;
      entry = current;
      // An older request may have been in flight when this newer preference
      // was written, then become terminal afterwards. Neutralise that stale
      // field now, before eligibility and before a later manual Retry can
      // replay it over the newer choice.
      stripSupersededPreferences(
        storage,
        userId,
        orderedPreferences(entry.payload),
        entry.id,
      );
    }

    // Backoff: skip an entry whose retry window hasn't opened. Checked BEFORE
    // the claim so a not-yet-due entry stays `failed` (visible to the status UI
    // and to the coalescing paths) rather than being flipped to `in_flight` and
    // released again.
    // The shared predicate also enforces per-preference FIFO; the app worker
    // uses the same predicate for its loop continuation to prevent hot spins.
    if (!isMutationEligible(storage, entry, now())) continue;

    // Atomic claim — `markMutationInFlight` is row-conditional at the
    // storage layer (only flips status when currently
    // pending/failed). Returns false when another concurrent drain
    // already claimed this entry, in which case we silently skip it.
    // This is the guard against duplicate POSTs when two drains
    // race for the same queue (e.g. `useSyncWorker`'s on-mount /
    // AppState→active flush running concurrently with the inline
    // post-Submit drain in `WorkoutRatingContainer`). Inspector
    // Brad PR #62 race fix.
    const claimed = storage.markMutationInFlight(entry.id);
    if (!claimed) continue;

    // ⚠ Re-read AFTER claiming. The work list above is a snapshot taken once, and a
    // row's stored payload or endpoint can legitimately change between that snapshot
    // and this send: an earlier entry in the SAME batch flushing its create runs
    // `swapLocal*Id`, which rewrites every later entry still holding the dependency's
    // `local-…` id. Sending the snapshot put that local id on the wire and earned a
    // guaranteed 4xx — recoverable (the failure is classified deferred, and the next
    // drain re-reads the swapped row) but a wasted round trip and a spurious server
    // error for every dependent write in an offline batch, which is precisely the
    // noise this branch exists to remove. `getPendingMutations` deliberately keeps
    // returning snapshots; freshness is needed here, at the point of dispatch, and
    // nowhere else.
    //
    // The claim precedes it so a lost race still skips without a wasted read, and a
    // null means the row was discarded concurrently — nothing left to send.
    const fresh = storage.getMutationById(entry.id);
    if (fresh === null) continue;
    entry = fresh;

    // PER-132: queued food logs replay through `POST /nutrition/entries/batch`,
    // each entry idempotent on its own key, so a part-sent batch re-sends
    // safely and nothing is logged twice. See `drainNutritionEntryBatch`.
    if (isBatchableNutritionCreate(entry)) {
      const outcome = await drainNutritionEntryBatch(
        storage,
        auth,
        apiBaseUrl,
        entry,
        entries,
        now(),
        batchHandled,
      );
      succeeded += outcome.succeeded;
      failed += outcome.failed;
      blocked += outcome.blocked;
      continue;
    }

    try {
      // Fetch token per-entry to handle expiry mid-queue
      const token = await auth.getAccessToken();

      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      }
      // Safe retries. An ambiguous failure — a timeout or connection reset that
      // happened AFTER the server committed — used to duplicate the row on the
      // next attempt, because only `POST /sessions/record` had an idempotency
      // key (`clientSessionId`); workout, exercise and nutrition creates had
      // none. The key is stamped once at enqueue, so every attempt at the same
      // logical mutation presents the same value.
      //
      // Omitted for rows enqueued before the column existed, which preserves
      // exactly the previous behaviour for them rather than inventing a key that
      // would differ per attempt (and so guarantee a duplicate).
      if (entry.idempotencyKey !== null) {
        headers["Idempotency-Key"] = entry.idempotencyKey;
      }

      // Per-entity payload preparation, immediately before the send.
      //
      // The drain's default is to flush the stored payload VERBATIM, and that
      // stays the rule — this is the one narrow, explicit exception. An
      // `/exercises` body carries muscle-group and equipment references as
      // domain enum members (`"chest"`, `"barbell"`), because that is what the
      // form produces and what the local cache stores, while the API validates
      // them as catalogue UUIDs. Translating here rather than at enqueue time
      // lets the payload wait for the reference catalogue (fetched lazily by
      // whichever screen needs it) instead of being frozen wrong.
      let body = entry.payload;
      if (entry.entityType === "exercise" && entry.method !== "DELETE") {
        const prepared = prepareExercisePayload(storage, entry.payload);
        if (prepared.deferReason !== null) {
          // Nothing was sent, so this must NOT consume the retry budget — the
          // resolution's own docstring calls a missing catalogue "not a transient
          // condition", and charging a transient budget for it exhausted the entry
          // after ~25s of drains and stranded the user's exercise where only
          // `/sessions/record` gets auto-resurrected. `markMutationDeferred`
          // postpones with a backoff window and leaves `retry_count` alone.
          //
          // Bounded, though — see `MAX_TRANSPORT_DEFERRALS`. An `unresolvable`
          // reference in particular may never become resolvable (a catalogue entry
          // that simply doesn't exist), and deferring that forever would keep the
          // exercise invisible in the queue instead of surfacing it where the user
          // can see the named members and discard or retry it.
          if (
            deferOrCharge(
              storage,
              entry,
              prepared.deferReason,
              prepared.deferKind,
            )
          ) {
            await discardOptimisticRowForDeadWorkoutCreate(
              storage,
              auth,
              entry,
            );
          }
          failed++;
          continue;
        }
        body = prepared.body;
      }

      // PER-140: when this session's record FIRST left (kept across replays);
      // an earlier dispatch may have reached the server (read before marking).
      const dispatchedAt =
        entry.entityType === "session" && entry.entityId
          ? noteSessionDispatched(entry.entityId, new Date().toISOString(), {
              replay: entry.dispatchCount > 0,
              queuedAt: entry.createdAt,
            })
          : null;
      // Record that this mutation is about to leave the device, BEFORE it does.
      // From here on "the server may already have seen it" is permanently true for
      // this entry, and that fact has to outlive every reset path — see
      // `dispatchCount` on the port. Deliberately placed after the deferral
      // branches above (a deferred entry was never dispatched, so coalescing into
      // it stays safe) and after the claim, which may legitimately lose a race.
      storage.markMutationDispatched(entry.id);

      const response =
        entry.entityType === WATER_LOG_ENTITY
          ? await sendWaterLog(storage, entry, apiBaseUrl, headers)
          : await fetch(`${apiBaseUrl}${addressOf(entry)}`, {
              method: entry.method,
              headers,
              body: entry.method !== "DELETE" ? body : undefined,
            });

      if (!response.ok) {
        const body = await response.text();
        // M10.6: classify HTTP 402 + structured ENTITLEMENT_DENIED body
        // as a `blocked_entitlement` outcome — distinct from a transient
        // failure. The user's current plan doesn't cover this mutation;
        // retrying won't help until they upgrade. Capture the verdict
        // on the entry so the review screen + auto-retry hook can act
        // on it, then CONTINUE the drain (one blocked entry never
        // aborts the flush — that's the offline-batch-of-50 scenario
        // the milestone was written for).
        //
        // Malformed 402 bodies fall through to the generic `failed`
        // path on purpose — we never fabricate a verdict from a partial
        // parse (Inspector Brad pattern: trust nothing the server
        // didn't explicitly send).
        if (response.status === 402) {
          const verdict = parseEntitlementBlockedVerdict(body);
          if (verdict !== null) {
            storage.markMutationBlocked(entry.id, verdict);
            // The server refused the create, so it exists nowhere but
            // this cache. Drop the row (and with it the count) — the entry
            // stays on /sync-blocked and auto-retries on upgrade.
            await discardOptimisticRowForDeadWorkoutCreate(
              storage,
              auth,
              entry,
            );
            blocked++;
            continue;
          }
        }
        // PER-129: a coach form or send rule edited on another device. The
        // cache takes the server copy, the queued edits are dropped (never
        // retried) and the screens say "Edited on another device".
        if (
          response.status === 409 &&
          COACH_FORMS_ENTITIES.includes(entry.entityType) &&
          applyCoachFormsConflict(storage, entry, body)
        ) {
          failed++;
          continue;
        }
        // PER-125: an invited client or C3.9 settings changed on another
        // device (or the client accepted). The cache takes the server copy,
        // the queued writes are dropped and the screens say so.
        if (
          response.status === 409 &&
          COACH_CLIENT_ENTITIES.includes(entry.entityType) &&
          applyCoachClientConflict(storage, entry, body)
        ) {
          failed++;
          continue;
        }
        // PER-144: a queued session edit or cancel lost to a change made
        // elsewhere (409, the cache takes the server's copy) or aimed at a
        // session that's gone (404). Dropped, never retried.
        if (
          (response.status === 409 || response.status === 404) &&
          applyCoachSessionRefusal(storage, entry, response.status, body)
        ) {
          failed++;
          continue;
        }
        throw new SyncHttpError(
          response.status,
          `HTTP ${response.status}: ${body}`,
        );
      }

      // PER-247: water logged elsewhere shows up in the total sent back.
      // Non-fatal, like the captures below: the write already succeeded.
      if (entry.entityType === WATER_LOG_ENTITY) {
        try {
          const { data } = (await response.json()) as {
            data?: { cups?: unknown };
          };
          const session = await auth.getSession();
          if (session.ok && session.value && typeof data?.cups === "number") {
            applyWaterSynced(
              {
                storage,
                userId: session.value.userId,
                idFactory: localIdFactory,
              },
              entry,
              data.cups,
            );
          }
        } catch (err) {
          console.warn("[sync] water saved but its total wasn't read:", err);
        }
      }

      // M3 Phase 3b: capture the `/sessions/record` augmented response
      // so the Summary screen can swap its local prediction for
      // server-truth (PRs with previousValue + workoutsThisMonth).
      // Single-active-session invariant means the cache is keyed by
      // userId; cleared by `clearActiveSession` when the user taps
      // Continue. Other endpoints are unaffected — their bodies are
      // still discarded.
      //
      // Any parse failure is non-fatal: the mutation already succeeded
      // server-side, the Summary screen falls back to its local
      // prediction, and the queue entry still marks completed.
      // Logging + best-effort capture matches the brief's "trust but
      // verify" pattern for offline-first sync paths.
      if (
        entry.entityType === "session" &&
        entry.endpoint === "/sessions/record"
      ) {
        try {
          const body = (await response.json()) as RecordSessionApiResponse;
          const session = await auth.getSession();
          if (session.ok && session.value && body.data) {
            const summary: RecordResponseSummary = {
              localSessionId: entry.entityId ?? body.data.id,
              personalRecords: body.data.personalRecords ?? [],
              // `??` to `null`, NOT `0` — preserves the
              // "didn't get a real count" → em-dash fallback when the
              // field is missing/null on the wire. Cache slot stays
              // honest so the Summary screen can distinguish "server
              // said zero" (impossible — the session that just
              // finished IS a workout) from "server didn't tell us".
              workoutsThisMonth: body.data.workoutsThisMonth ?? null,
              cachedAt: new Date().toISOString(),
            };
            storage.cacheRecordResponse(session.value.userId, summary);
          }
          // PER-141: the training log moves to the server id, so cached
          // personal records (server session ids) match the workout.
          // PER-140: note the sync as it happens, for Train's Next (#598).
          if (body.data?.id)
            noteSessionSynced(body.data.id, { sentAt: dispatchedAt });
          if (entry.entityId && body.data?.id)
            storage.linkTrainingLogSessionId(entry.entityId, body.data.id);
        } catch (err) {
          // Body wasn't valid JSON, response.json() rejected, or
          // auth.getSession() rejected. Either way: the POST succeeded
          // (we passed `response.ok` above) so the queue entry should
          // still mark completed and the Summary screen falls back to
          // its local prediction. Swallow with a log so debugging is
          // possible without breaking the sync flow.
          console.warn(
            "[sync] /sessions/record succeeded but response capture failed; Summary will use local prediction:",
            err,
          );
        }
      }

      // Custom-exercise create: the POST returns the server-assigned id, but
      // the cached row + any queued follow-up edits still address the
      // optimistic `local-…` id. Swap it through so a later PATCH/DELETE hits
      // the real resource instead of 404ing forever (and so the next library
      // refresh doesn't duplicate the row under its real id). Non-fatal on
      // parse failure: the create already succeeded, so the entry still marks
      // completed — worst case the local id lingers until the next full
      // refresh reconciles it, exactly as before this fix. Mirrors the
      // `swapLocalSessionId` reply-path swap for sessions.
      if (
        entry.entityType === "exercise" &&
        entry.operation === "create" &&
        entry.entityId !== null
      ) {
        try {
          const body = (await response.json()) as { data?: { id?: string } };
          const serverId = body.data?.id;
          if (serverId && serverId !== entry.entityId) {
            storage.swapLocalExerciseId(entry.entityId, serverId);
          }
        } catch (err) {
          console.warn(
            "[sync] POST /exercises succeeded but id-swap failed; local id will reconcile on the next refresh:",
            err,
          );
        }
      }

      // Nutrition-entry create: the optimistic entry (and any DELETE/PUT a fast
      // swipe-delete/edit enqueued while this POST was in flight) still address
      // the `local-…` id. Swap it to the server id so that follow-up mutation
      // hits the real row instead of 404-looping — and so a delete after this
      // point can't orphan a server row. Mirrors the exercise swap above.
      if (
        entry.entityType === "nutrition_entry" &&
        entry.operation === "create" &&
        entry.entityId !== null
      ) {
        try {
          const body = (await response.json()) as { data?: { id?: string } };
          const serverId = body.data?.id;
          if (serverId && serverId !== entry.entityId) {
            storage.swapLocalNutritionEntryId(entry.entityId, serverId);
          }
        } catch (err) {
          console.warn(
            "[sync] POST /nutrition/entries succeeded but id-swap failed; local id will reconcile on the next refresh:",
            err,
          );
        }
      }

      // Workout create: the optimistic workout (and, crucially, any queued
      // `POST /sessions/record` whose serialized payload captured this
      // workout's `local-…` id at session-finish, plus any follow-up
      // PATCH/DELETE) still address the local id. Swap it to the server id so
      // the session record hits the real workout uuid instead of erroring with
      // `invalid input syntax for type uuid` forever (a permanent 500 retry
      // loop the user can only escape by discarding the completed session).
      // Mirrors the exercise/nutrition swaps above.
      if (
        entry.entityType === "workout" &&
        entry.operation === "create" &&
        entry.entityId !== null
      ) {
        try {
          const body = (await response.json()) as { data?: Workout };
          const serverWorkout = body.data ?? null;
          const serverId = serverWorkout?.id;
          if (serverId && serverId !== entry.entityId) {
            storage.swapLocalWorkoutId(entry.entityId, serverId);
          }
          // If this entry had gone terminal, its optimistic row was removed —
          // put the server's copy back rather than leaving the workout (and
          // the quota) missing until the next network refresh.
          if (serverWorkout && serverId) {
            const session = await auth.getSession();
            if (session.ok && session.value) {
              restoreReconciledWorkout(
                storage,
                session.value.userId,
                entry.entityId,
                serverWorkout,
              );
            }
          }
        } catch (err) {
          console.warn(
            "[sync] POST /workouts succeeded but id-swap failed; a session started against this workout may stay stuck until the next full refresh:",
            err,
          );
        }
      }

      // Recipe / meal create: a queued `POST /nutrition/entries` may have
      // frozen this recipe's/meal's `local-…` id as its `recipeId`/`mealId`
      // (user created it, then logged it before the create round-tripped). Swap
      // the local id to the server id so that log hits the real row instead of
      // 404ing (`recipe_not_found`/`meal_not_found`) → `permanently_failed`.
      // Mirrors the workout→session-payload swap above.
      if (
        entry.entityType === "recipe" &&
        entry.operation === "create" &&
        entry.entityId !== null
      ) {
        try {
          const body = (await response.json()) as { data?: { id?: string } };
          const serverId = body.data?.id;
          if (serverId && serverId !== entry.entityId) {
            storage.swapLocalRecipeId(entry.entityId, serverId);
          }
        } catch (err) {
          console.warn(
            "[sync] POST /recipes succeeded but id-swap failed; a log created against this recipe may stay stuck until the next full refresh:",
            err,
          );
        }
      }

      if (
        entry.entityType === "meal" &&
        entry.operation === "create" &&
        entry.entityId !== null
      ) {
        try {
          const body = (await response.json()) as { data?: { id?: string } };
          const serverId = body.data?.id;
          if (serverId && serverId !== entry.entityId) {
            storage.swapLocalMealId(entry.entityId, serverId);
          }
        } catch (err) {
          console.warn(
            "[sync] POST /meals succeeded but id-swap failed; a log created against this meal may stay stuck until the next full refresh:",
            err,
          );
        }
      }

      // A synced recipe / saved-meal edit answers with the server's copy
      // (re-totalled). Non-fatal: the PUT already succeeded and the next
      // read reconciles.
      if (
        (entry.entityType === "recipe" || entry.entityType === "meal") &&
        entry.operation === "update"
      ) {
        try {
          applyLibraryEditSynced(storage, entry, await response.json());
        } catch (err) {
          console.warn(
            "[sync] recipe/meal edit succeeded but response capture failed; the next read reconciles:",
            err,
          );
        }
      }

      // 09: a flushed `POST /notifications/preferences` echoes the
      // server's authoritative merged JSONB column (RETURNING). Reset the
      // local cache to it so an optimistic toggle that raced a concurrent
      // change converges on server-truth. Non-fatal on parse failure: the
      // POST already succeeded, so the entry still marks completed and the
      // cache keeps its optimistic value until the next preferences read.
      if (
        entry.entityType === "notification-preferences" &&
        entry.endpoint === "/notifications/preferences"
      ) {
        try {
          const body = (await response.json()) as {
            data?: Record<string, unknown>;
          };
          if (body.data) {
            // Re-apply toggles still queued behind this one (this entry is
            // already in_flight, so it's excluded) so a concurrent toggle
            // isn't clobbered by this response's merged column.
            storage.cacheNotificationPreferences({
              ...normalizePreferences(body.data),
              ...pendingPreferenceOverrides(storage),
            });
          }
        } catch (err) {
          console.warn(
            "[sync] POST /notifications/preferences succeeded but response capture failed; cache keeps its optimistic value:",
            err,
          );
        }
      }

      // spec-26: a flushed `PUT /nutrition/preferences` echoes the stored row,
      // and it is NOT byte-identical to what was sent — the handler normalises
      // the free-text dislike/like lists on write (accents stripped, lowercased,
      // whitespace collapsed) and stamps `updated_at`. Reset the cache to the
      // server's row so the device stops disagreeing with the server about what
      // the user's dislikes actually are, which matters because those strings are
      // matched against candidate names at generation time.
      //
      // ⚠ Skipped when another preferences write is still QUEUED behind this one.
      // Each write is a full replacement, so overwriting the cache with THIS
      // response would revert the optimistic state of the later edit and the user
      // would watch their newest change disappear until that entry flushed too.
      // (The in-flight entry itself is excluded from `getPendingMutations`.)
      //
      // Non-fatal on parse failure: the PUT already succeeded, so the entry still
      // marks completed and the cache keeps its optimistic value until the next
      // preferences read reconciles it.
      if (
        entry.entityType === "nutrition_preferences" &&
        entry.endpoint === "/nutrition/preferences" &&
        entry.entityId
      ) {
        try {
          const laterWriteQueued = storage
            .getPendingMutations()
            .some(
              (pending) =>
                pending.entityType === "nutrition_preferences" &&
                pending.entityId === entry.entityId,
            );
          if (!laterWriteQueued) {
            const body = (await response.json()) as { data?: unknown };
            // ⚠ SHAPE-CHECKED, not just truthy. Adopting whatever came back would
            // let a partial or unexpected body replace a good cached row with one
            // whose arrays are undefined — and `summarisePreferences` calls
            // `.filter` on `dietaryPatterns`, so the Fuel Targets screen would
            // throw on the next render rather than degrading. The optimistic row
            // is already correct, so refusing a body we cannot read costs nothing.
            if (isMealprintPreferencesEcho(body.data)) {
              storage.cacheMealprintPreferences(entry.entityId, body.data);
            } else {
              console.warn(
                "[sync] PUT /nutrition/preferences returned an unreadable body; cache keeps its optimistic value",
              );
            }
          }
        } catch (err) {
          console.warn(
            "[sync] PUT /nutrition/preferences succeeded but response capture failed; cache keeps its optimistic value:",
            err,
          );
        }
      }

      // 18-habit-setup: a flushed SELF `habit_config` PUT echoes the server's
      // authoritative config (with the real goalId). Re-map it into the config
      // cache so an offline first-enable's optimistic `local-…` goalId is
      // swapped for the server id — the cache is keyed on category, so this
      // de-dupes the grid row (STORY-009 AC 9.3) without a full refresh. The
      // entityId is `${userId}:${category}` (a coach write is `${clientId}:…`,
      // skipped — the coach device doesn't cache the client's config). Non-fatal
      // on parse failure: the PUT already succeeded, so the local id lingers
      // until the next full config refresh reconciles it.
      //
      // Residual fix: if the user tapped that habit's grid cell BEFORE this
      // drain (offline-first — configureHabitCommand and toggleHabitDayCommand
      // both enqueue independently), a `/habit-completions` mutation is queued
      // against the OLD `local-…` goalId — and `cached_habit_completions` may
      // already have a row under it too. Capture the pre-write local goalId
      // and swap it (mirrors `swapLocalSessionId`/`swapLocalExerciseId`) BEFORE
      // overwriting the config cache, so a completion tapped offline doesn't
      // 404 (`goalBelongsToUser` false) and get silently dropped after retries
      // exhaust.
      if (
        entry.entityType === "habit_config" &&
        entry.operation === "update" &&
        entry.endpoint.startsWith("/users/me/habits/") &&
        entry.entityId
      ) {
        try {
          const selfUserId = entry.entityId.split(":")[0];
          const category = entry.entityId.split(":")[1];
          const body = (await response.json()) as {
            data?: HabitConfigEntry;
          };
          if (body.data && selfUserId) {
            const mapped = habitConfigFromEntry(body.data);
            if (mapped) {
              const previous = storage
                .getHabitConfigs(selfUserId)
                .find((c) => c.category === category);
              if (
                previous?.goalId &&
                mapped.goalId &&
                previous.goalId !== mapped.goalId
              ) {
                storage.swapLocalHabitGoalId(previous.goalId, mapped.goalId);
              }
              storage.upsertHabitConfig(selfUserId, mapped);
            }
          }
        } catch (err) {
          console.warn(
            "[sync] PUT habit config succeeded but id-swap failed; local id will reconcile on the next refresh:",
            err,
          );
        }
      }

      // PER-132: a synced Your meals PUT answers with the server's list. Swap
      // each offline meal's `local-…` id (so entries logged into it can sync)
      // and adopt the list unless a newer edit is queued. Non-fatal: the PUT
      // already succeeded, and the next Your meals read reconciles.
      if (entry.entityType === USER_MEALS_ENTITY && entry.entityId) {
        try {
          const body = (await response.json()) as {
            data?: { meals?: UserMeal[] };
          };
          if (Array.isArray(body.data?.meals)) {
            applyUserMealsResponse(storage, entry.entityId, body.data.meals);
          }
        } catch (err) {
          console.warn(
            "[sync] PUT /nutrition/user-meals succeeded but response capture failed; the next read reconciles:",
            err,
          );
        }
      }

      // PER-133: a synced plan create, duplicate or edit answers with the
      // plan. Swap a local id and adopt the server's copy. Non-fatal: the
      // write already succeeded and the next plans read reconciles.
      if (
        entry.entityType === NUTRITION_PLAN_ENTITY &&
        entry.method !== "DELETE"
      ) {
        try {
          applyNutritionPlanSynced(storage, entry, await response.json());
        } catch (err) {
          console.warn(
            "[sync] meal plan write succeeded but response capture failed; the next read reconciles:",
            err,
          );
        }
      }

      // PER-129: a coach-forms write synced. Take the server's copy, swap an
      // offline create's `local-…` id and rebase later queued edits onto the
      // new revision. Non-fatal: the request already succeeded.
      if (COACH_FORMS_ENTITIES.includes(entry.entityType)) {
        try {
          const body = (await response.json()) as { data?: unknown };
          applyCoachFormsSyncSuccess(storage, entry, body.data ?? null);
        } catch (err) {
          console.warn(
            "[sync] coach forms write succeeded but response capture failed; the next read reconciles:",
            err,
          );
        }
      }

      // PER-130: an athlete's queued form response reached the server.
      if (entry.entityType === FORM_RESPONSE_ENTITY) {
        applyFormResponseSynced(storage, entry);
      }
      // PER-247: a queued dismissal reached the server.
      applyFormDismissalSynced(storage, entry);

      // PER-143: a link made offline synced. Swap its `local-…` id in the
      // library, the client tabs and any queued assign. Non-fatal.
      if (entry.entityType === COACH_RESOURCE_ENTITY) {
        try {
          const body = (await response.json()) as { data?: unknown };
          applyCoachResourcesSyncSuccess(storage, entry, body.data ?? null);
        } catch (err) {
          console.warn(
            "[sync] coach resource create succeeded but response capture failed; the next read reconciles:",
            err,
          );
        }
      }

      // PER-125: an invited-client or settings write synced. Take the
      // server's copy, swap an offline profile's `local-…` id and rebase later
      // queued writes. Non-fatal: the request already succeeded.
      if (COACH_CLIENT_ENTITIES.includes(entry.entityType)) {
        try {
          const body =
            entry.method === "DELETE"
              ? {}
              : ((await response.json()) as { data?: unknown });
          applyCoachClientSyncSuccess(storage, entry, body.data ?? null);
        } catch (err) {
          console.warn(
            "[sync] coach client write succeeded but response capture failed; the next read reconciles:",
            err,
          );
        }
      }

      // PER-144: a queued session write synced. Its server copies replace the
      // phone's and later queued edits move to the new revision. A cancel, or
      // an answer that can't be read, still settles its note (PER-247), so a
      // noted row missing from the queue can only have been discarded.
      // Non-fatal: the request already succeeded.
      if (entry.entityType === COACH_SESSION_ENTITY) {
        try {
          let body: unknown = null;
          if (entry.method !== "DELETE") {
            body = await response.json().catch((err: unknown) => {
              console.warn(
                "[sync] coach session write succeeded but its answer couldn't be read; the next read reconciles:",
                err,
              );
              return null;
            });
          }
          applyCoachSessionSyncSuccess(storage, entry, body);
        } catch (err) {
          console.warn(
            "[sync] coach session write succeeded but response capture failed; the next read reconciles:",
            err,
          );
        }
      }

      storage.markMutationCompleted(entry.id);
      succeeded++;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown error";

      // PER-133: a plan edit that lost a revision race (409) keeps the
      // server's copy and is resolved, not failed.
      if (
        err instanceof SyncHttpError &&
        applyNutritionPlanConflict(
          storage,
          entry,
          err.status,
          message.slice(message.indexOf(": ") + 2),
        )
      ) {
        storage.markMutationCompleted(entry.id);
        succeeded++;
        continue;
      }

      // PER-130: a queued form response the server refused for good — 409
      // `request_closed` ("This check-in is no longer needed") or 422
      // `invalid_answers` (back to the form, errors on its questions). It is
      // resolved here and never retried.
      if (
        err instanceof SyncHttpError &&
        applyFormResponseRefusal(
          storage,
          entry,
          err.status,
          message.slice(message.indexOf(": ") + 2),
        )
      ) {
        storage.markMutationCompleted(entry.id);
        succeeded++;
        continue;
      }

      // PER-247: a dismissed form that was answered elsewhere, sent again or
      // is gone.
      if (
        err instanceof SyncHttpError &&
        applyFormDismissalRefusal(
          storage,
          entry,
          err.status,
          message.slice(message.indexOf(": ") + 2),
        )
      ) {
        storage.markMutationCompleted(entry.id);
        succeeded++;
        continue;
      }

      // PER-131: a queued Today "done" for an item the server no longer has
      // (404 `event_not_found`): nothing left to mark, so it's resolved.
      if (
        err instanceof SyncHttpError &&
        (isGoneTodayActioned(entry, err.status) ||
          // PER-242: the same for a notification the user removed.
          isGoneNotificationRemoval(entry, err.status))
      ) {
        storage.markMutationCompleted(entry.id);
        succeeded++;
        continue;
      }

      // A queued edit or delete of a food entry the server no longer has
      // (404 `entry_not_found`): the delete already got its way, the edit lost
      // to a delete made elsewhere. Resolved — a Retry could only 404 again.
      if (
        err instanceof SyncHttpError &&
        isGoneNutritionEntryWrite(
          entry,
          err.status,
          message.slice(message.indexOf(": ") + 2),
        )
      ) {
        storage.markMutationCompleted(entry.id);
        succeeded++;
        continue;
      }

      // PER-246: a "Not now" or "Turn off" with nothing left to turn off.
      if (
        err instanceof SyncHttpError &&
        isGoneTranslationChoice(entry, err.status)
      ) {
        storage.markMutationCompleted(entry.id);
        succeeded++;
        continue;
      }

      // A queued photo day change for a set deleted elsewhere (404).
      if (
        err instanceof SyncHttpError &&
        isGonePhotoSetDateChange(entry, err.status)
      ) {
        storage.markMutationCompleted(entry.id);
        succeeded++;
        continue;
      }

      // PER-144: an athlete's queued answer the server won't take any more
      // (the session was cancelled or has started, or they aren't booked).
      if (
        err instanceof SyncHttpError &&
        isSettledAnswerRefusal(entry, err.status)
      ) {
        storage.markMutationCompleted(entry.id);
        succeeded++;
        continue;
      }

      // A write about something a coach gave the athlete, after coaching
      // ended (404): it's gone, so there's nothing left to send.
      if (err instanceof SyncHttpError && isGoneCoachWrite(entry, err.status)) {
        storage.markMutationCompleted(entry.id);
        succeeded++;
        continue;
      }

      // PER-196: a queued programme assign answered 409 `already_assigned`
      // (often our own earlier attempt, saved before its response was lost).
      // The person has the programme live, as asked, so it's resolved.
      if (
        err instanceof SyncHttpError &&
        isSettledProgramAssignRefusal(
          entry,
          err.status,
          message.slice(message.indexOf(": ") + 2),
        )
      ) {
        storage.markMutationCompleted(entry.id);
        succeeded++;
        continue;
      }

      // ⚠ TRANSPORT failure — `fetch` itself rejected, so we never received an
      // answer and cannot know whether the server saw the request. No attempt was
      // made in the sense the retry budget measures, so charging it is wrong.
      //
      // This is the offline case, and it mattered because the drain does not
      // consult connectivity: it fires on mount, on every foreground transition,
      // on reconnect, from a dozen inline call sites, and (new on this branch) on
      // enqueue. With a 5s→20s backoff, ~25 seconds offline while the user keeps
      // using the app was enough to exhaust an entry — after which it is invisible
      // to every future drain, and `resurrectAndFlush` only rescues
      // `/sessions/record`. A workout created on the tube was simply gone.
      //
      // Deferring instead keeps it retryable, which is correct: an offline device
      // has made no statement about the request's validity. A genuine server
      // rejection still arrives as a `SyncHttpError` and still burns the budget
      // below.
      //
      // "Retryable" and not "retryable indefinitely": past
      // `MAX_TRANSPORT_DEFERRALS` this charges the budget after all, so an endpoint
      // that is permanently unreachable — or a throw from our own request-building
      // code, which lands here too and would otherwise loop invisibly forever —
      // still exhausts and still reaches the user.
      if (!(err instanceof SyncHttpError)) {
        // The deferral ceiling is the OTHER route to a terminal state, and the
        // one an offline create takes — a workout enqueued with no connection
        // exhausts here, not through a SyncHttpError.
        if (deferOrCharge(storage, entry, message, "transport")) {
          await discardOptimisticRowForDeadWorkoutCreate(storage, auth, entry);
        }
        failed++;
        continue;
      }

      // A permanent client error (4xx except 402/408/429) can never succeed on
      // a re-send, so mark it terminally `permanently_failed` NOW — no retry
      // budget burned, no "exhausted retries" masquerade. It still surfaces via
      // getFailedExhaustedEntries + Sentry, and stays recoverable via the Retry
      // CTA (resetFailedEntries) once a fix ships.
      const isPermanent =
        err instanceof SyncHttpError &&
        isPermanentClientError(err.status) &&
        // A 4xx on a mutation still pointing at an unsynced dependency's
        // `local-…` id is deferred, not permanent — it resolves on the next
        // drain once the dependency create's swapLocal*Id lands. Both the body
        // (nested references included) and the endpoint path can carry one.
        !referencesUnsyncedLocalId(entry.payload) &&
        !endpointReferencesUnsyncedLocalId(entry.endpoint);

      // Terminal failure: this attempt exhausts the retry budget, so the drain
      // will never pick this entry up again (`getPendingMutations` gates on
      // `retry_count < max_retries`) — a silently-stuck mutation with no user
      // recovery path. Compute this BEFORE `markMutationFailed`: it reads
      // `entry.retryCount` as the snapshot value (pre-increment) for both the
      // SQLite adapter and the in-memory double (which mutates the live entry).
      const isTerminalFailure =
        isPermanent || entry.retryCount + 1 >= entry.maxRetries;

      if (isPermanent) {
        storage.markMutationPermanentlyFailed(entry.id, message);
      } else {
        storage.markMutationFailed(entry.id, message);
      }
      failed++;
      // Report the terminal failure to Sentry so it isn't invisible (the
      // local-workout-id 500 went unseen for exactly this reason), and drop any
      // sibling now aimed forever at this dead row's local id.
      if (isTerminalFailure) {
        reportTerminalFailure(entry, message);
        collapseStrandedLocalIdSiblings(storage, entry, isPermanent);
        // The drain will never pick this entry up again without an
        // explicit Retry, so the workout it would have created does not exist
        // server-side. Drop the optimistic row it left on screen.
        await discardOptimisticRowForDeadWorkoutCreate(storage, auth, entry);
      }
    }
  }

  // Clean up old completed entries
  storage.pruneCompletedMutations();

  // `processed` counts entries this drain actually OWNED — skipped
  // entries (claimed by a concurrent drain via the conditional
  // `markMutationInFlight`) are NOT included, since they belong to
  // the other drain's `processed` count. With M10.6's 402 path the
  // invariant widens to `processed === succeeded + failed + blocked`.
  return {
    processed: succeeded + failed + blocked,
    succeeded,
    failed,
    blocked,
  };
}

/**
 * Translate a raw 402 response body string into an `EntitlementVerdict`
 * suitable for `storage.markMutationBlocked`. Returns null when the
 * body isn't a parseable JSON object, when the `code` discriminator
 * isn't `"ENTITLEMENT_DENIED"`, or when required fields are missing /
 * wrong-typed. Callers fall back to the generic failure path on null.
 *
 * `blockedAt` is stamped at the verdict-creation moment (now ISO),
 * NOT pulled from the server — useful for "blocked X minutes ago"
 * sort order on the review screen.
 */
function parseEntitlementBlockedVerdict(
  body: string,
): EntitlementVerdict | null {
  const payload = parseEntitlementDeniedResponseText(body);
  if (payload === null) return null;
  return {
    feature: payload.feature as EntitlementVerdict["feature"],
    currentTier: payload.currentTier as EntitlementVerdict["currentTier"],
    upgradeTo: payload.upgradeTo as EntitlementVerdict["upgradeTo"],
    upgradePriceMonthly: payload.upgradePriceMonthly,
    blockedAt: new Date().toISOString(),
    ...(payload.reason !== undefined ? { reason: payload.reason } : {}),
  };
}

// -- PER-132: batched food-log replay ---------------------------------------

/** The server's `MAX_BATCH_ENTRIES`. */
export const NUTRITION_BATCH_MAX = 50;

const NUTRITION_ENTRIES_ENDPOINT = "/nutrition/entries";

/**
 * A queued food log that can ride in a batch: a plain create with its own
 * idempotency key, a readable body, and no reference to a dependency that
 * hasn't synced yet (those wait for their `swapLocal*Id`, then batch).
 */
export function isBatchableNutritionCreate(entry: SyncQueueEntry): boolean {
  return (
    entry.entityType === "nutrition_entry" &&
    entry.operation === "create" &&
    entry.method === "POST" &&
    entry.endpoint === NUTRITION_ENTRIES_ENDPOINT &&
    entry.idempotencyKey !== null &&
    parseObject(entry.payload) !== null &&
    !referencesUnsyncedLocalId(entry.payload)
  );
}

type BatchOutcome = { succeeded: number; failed: number; blocked: number };

type BatchResult =
  | { clientRequestId: string; entry: { id?: string } }
  | { clientRequestId: string; error: string };

/** Charge a server-answered failure; report and collapse it if terminal. */
function chargeAnsweredFailure(
  storage: StoragePort,
  entry: SyncQueueEntry,
  message: string,
  permanent: boolean,
): void {
  const terminal = permanent || entry.retryCount + 1 >= entry.maxRetries;
  if (permanent) storage.markMutationPermanentlyFailed(entry.id, message);
  else storage.markMutationFailed(entry.id, message);
  if (terminal) {
    reportTerminalFailure(entry, message);
    collapseStrandedLocalIdSiblings(storage, entry, permanent);
  }
}

async function authHeaders(auth: AuthPort): Promise<Record<string, string>> {
  const token = await auth.getAccessToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  return headers;
}

/**
 * Send one queued food log on its own (`POST /nutrition/entries` with its
 * `Idempotency-Key`). The fallback when the batch route itself rejects the
 * request, so one malformed entry — or a backend without the route — can't
 * strand the others. Same classification as the main drain.
 */
async function sendSingleNutritionCreate(
  storage: StoragePort,
  auth: AuthPort,
  apiBaseUrl: string,
  entry: SyncQueueEntry,
): Promise<keyof BatchOutcome> {
  try {
    const headers = await authHeaders(auth);
    if (entry.idempotencyKey !== null) {
      headers["Idempotency-Key"] = entry.idempotencyKey;
    }
    const response = await fetch(`${apiBaseUrl}${entry.endpoint}`, {
      method: "POST",
      headers,
      body: entry.payload,
    });
    if (!response.ok) {
      const text = await response.text();
      if (response.status === 402) {
        const verdict = parseEntitlementBlockedVerdict(text);
        if (verdict !== null) {
          storage.markMutationBlocked(entry.id, verdict);
          return "blocked";
        }
      }
      chargeAnsweredFailure(
        storage,
        entry,
        `HTTP ${response.status}: ${text}`,
        isPermanentClientError(response.status) &&
          !referencesUnsyncedLocalId(entry.payload),
      );
      return "failed";
    }
    try {
      const body = (await response.json()) as { data?: { id?: string } };
      const serverId = body.data?.id;
      if (entry.entityId && serverId && serverId !== entry.entityId) {
        storage.swapLocalNutritionEntryId(entry.entityId, serverId);
      }
    } catch (err) {
      console.warn("[sync] food log id-swap failed:", err);
    }
    storage.markMutationCompleted(entry.id);
    return "succeeded";
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    deferOrCharge(storage, entry, message, "transport");
    return "failed";
  }
}

/**
 * Replay queued food logs in one `POST /nutrition/entries/batch` (PER-132,
 * Design D). `first` is already claimed; later batchable entries from the
 * drain's snapshot are claimed and added, up to the server's cap.
 *
 * Every entry carries its queue row's `idempotencyKey` as `clientRequestId`,
 * the same key the single POST sends as `Idempotency-Key` and stored in the
 * same column. So a batch whose response was lost, a part-committed batch, or
 * an entry that went once as a single POST and once in a batch all resolve to
 * one row.
 *
 * Results are per entry, in request order:
 * - an entry → swap the `local-…` id, complete;
 * - an error → deferred if the body still holds a `local-…` reference (it
 *   resolves after that dependency syncs), otherwise permanently failed.
 * A transport failure defers every entry (nothing answered). A whole-batch
 * rejection: 402 blocks them, a permanent 4xx (schema, or a backend without
 * the route) falls back to single sends, anything else is charged.
 */
async function drainNutritionEntryBatch(
  storage: StoragePort,
  auth: AuthPort,
  apiBaseUrl: string,
  first: SyncQueueEntry,
  snapshot: readonly SyncQueueEntry[],
  nowMs: number,
  handled: Set<number>,
): Promise<BatchOutcome> {
  const batch: SyncQueueEntry[] = [first];
  handled.add(first.id);
  for (const candidate of snapshot) {
    if (batch.length >= NUTRITION_BATCH_MAX) break;
    if (handled.has(candidate.id)) continue;
    if (!isBatchableNutritionCreate(candidate)) continue;
    if (!isMutationEligible(storage, candidate, nowMs)) continue;
    const latest = storage.getMutationById(candidate.id);
    if (latest === null || !isBatchableNutritionCreate(latest)) continue;
    if (!storage.markMutationInFlight(candidate.id)) continue;
    handled.add(candidate.id);
    const claimed = storage.getMutationById(candidate.id);
    if (claimed !== null) batch.push(claimed);
  }

  const outcome: BatchOutcome = { succeeded: 0, failed: 0, blocked: 0 };
  const body = JSON.stringify({
    entries: batch.map((e) => ({
      ...parseObject(e.payload),
      clientRequestId: e.idempotencyKey,
    })),
  });

  let response: Response;
  try {
    const headers = await authHeaders(auth);
    for (const e of batch) storage.markMutationDispatched(e.id);
    response = await fetch(`${apiBaseUrl}${NUTRITION_ENTRIES_ENDPOINT}/batch`, {
      method: "POST",
      headers,
      body,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    for (const e of batch) deferOrCharge(storage, e, message, "transport");
    outcome.failed += batch.length;
    return outcome;
  }

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    if (response.status === 402) {
      const verdict = parseEntitlementBlockedVerdict(text);
      if (verdict !== null) {
        for (const e of batch) storage.markMutationBlocked(e.id, verdict);
        outcome.blocked += batch.length;
        return outcome;
      }
    }
    // A permanent 4xx (schema, or no route) — or a repeat server error, which
    // may be one entry the server throws on: send singly, so one bad entry
    // can't fail the whole batch (Inspector Brad, #550). Safe: each single
    // keeps its key. A first 5xx is charged as transient.
    const repeatServerError =
      response.status >= 500 &&
      batch.length > 1 &&
      batch.some((e) => e.retryCount > 0);
    if (isPermanentClientError(response.status) || repeatServerError) {
      for (const e of batch) {
        outcome[
          await sendSingleNutritionCreate(storage, auth, apiBaseUrl, e)
        ]++;
      }
      return outcome;
    }
    for (const e of batch) {
      chargeAnsweredFailure(
        storage,
        e,
        `HTTP ${response.status}: ${text}`,
        false,
      );
    }
    outcome.failed += batch.length;
    return outcome;
  }

  let results: BatchResult[] = [];
  try {
    const parsed = (await response.json()) as {
      data?: { results?: BatchResult[] };
    };
    results = Array.isArray(parsed.data?.results) ? parsed.data.results : [];
  } catch (err) {
    console.warn("[sync] /nutrition/entries/batch reply unreadable:", err);
  }

  batch.forEach((e, i) => {
    const result =
      results[i]?.clientRequestId === e.idempotencyKey
        ? results[i]
        : results.find((r) => r.clientRequestId === e.idempotencyKey);
    if (result && "entry" in result) {
      const serverId = result.entry?.id;
      if (e.entityId && serverId && serverId !== e.entityId) {
        storage.swapLocalNutritionEntryId(e.entityId, serverId);
      }
      storage.markMutationCompleted(e.id);
      outcome.succeeded++;
      return;
    }
    if (result && "error" in result) {
      if (referencesUnsyncedLocalId(e.payload)) {
        storage.markMutationDeferred(e.id, result.error, "resolution");
      } else {
        chargeAnsweredFailure(storage, e, result.error, true);
      }
      outcome.failed++;
      return;
    }
    // Answered 200 without this entry's result: charge it, and the re-send
    // stays safe because the key is unchanged.
    chargeAnsweredFailure(storage, e, "missing batch result", false);
    outcome.failed++;
  });
  return outcome;
}

// -- PER-137 (APP-F1): progress photo upload step -----------------------------

export type ProgressPhotoUploadDeps = {
  /** Reads a photo kept on the phone. Tests inject a fake. */
  readFile?: (uri: string) => Promise<UploadFile>;
  now?: () => number;
};

export type ProgressPhotoUploadResult = {
  uploaded: number;
  retrying: number;
  failed: number;
};

/** One upload pass at a time; a second caller shares the running one. */
let progressPhotoPass: Promise<ProgressPhotoUploadResult> | null = null;

/**
 * Upload the progress photo sets kept on this phone (`pending_progress_photos`),
 * oldest first: create (same `Idempotency-Key` on every try, so a retry gets
 * the same set and fresh links) → PUT each photo straight to storage →
 * complete. Separate from `processSyncQueue` because files don't fit the JSON
 * queue (backend design F, "Offline").
 *
 * - A transport failure, 5xx, 408/429, an upload refused by storage (an
 *   expired link) or an incomplete `complete` retries with back-off and never
 *   gives up: the photos stay on the phone.
 * - Any other 4xx from the API marks the set `rejected`; a photo file that's
 *   gone from the phone marks it `file_missing`. Both stop retrying and show
 *   in the gallery, where the athlete can delete the set.
 * - A set the athlete deletes mid-upload is deleted on the server too.
 */
export function processProgressPhotoUploads(
  storage: StoragePort,
  api: ApiPort,
  userId: string,
  deps: ProgressPhotoUploadDeps = {},
): Promise<ProgressPhotoUploadResult> {
  if (progressPhotoPass) return progressPhotoPass;
  progressPhotoPass = runProgressPhotoPass(storage, api, userId, deps).finally(
    () => {
      progressPhotoPass = null;
    },
  );
  return progressPhotoPass;
}

async function runProgressPhotoPass(
  storage: StoragePort,
  api: ApiPort,
  userId: string,
  deps: ProgressPhotoUploadDeps,
): Promise<ProgressPhotoUploadResult> {
  const now = deps.now ?? Date.now;
  const readFile = deps.readFile ?? readLocalFile;
  const result: ProgressPhotoUploadResult = {
    uploaded: 0,
    retrying: 0,
    failed: 0,
  };
  for (const snapshot of storage.getPendingProgressPhotoSets(userId)) {
    if (snapshot.failed) continue;
    if (Date.parse(snapshot.nextAttemptAt) > now()) continue;
    try {
      const outcome = await uploadPendingPhotoSet(
        storage,
        api,
        userId,
        snapshot.id,
        readFile,
        now,
      );
      if (outcome) result[outcome]++;
    } catch (err) {
      // Our own code threw (never an API answer): retry later like a blip.
      const row = storage.getPendingProgressPhotoSet(snapshot.id);
      if (row) {
        scheduleRetry(
          storage,
          row,
          err instanceof Error ? err.message : "Upload failed",
          now,
        );
      }
      result.retrying++;
    }
  }
  return result;
}

type UploadOutcome = keyof ProgressPhotoUploadResult | null;

function scheduleRetry(
  storage: StoragePort,
  row: PendingProgressPhotoSet,
  message: string,
  now: () => number,
): "retrying" {
  const attempts = row.attempts + 1;
  storage.savePendingProgressPhotoSet({
    ...row,
    attempts,
    lastError: message,
    nextAttemptAt: new Date(now() + nextUploadDelayMs(attempts)).toISOString(),
  });
  return "retrying";
}

function markFailed(
  storage: StoragePort,
  row: PendingProgressPhotoSet,
  failed: NonNullable<PendingProgressPhotoSet["failed"]>,
  message: string,
): "failed" {
  storage.savePendingProgressPhotoSet({
    ...row,
    attempts: row.attempts + 1,
    lastError: message,
    failed,
  });
  return "failed";
}

/**
 * No answer, a server error, or a status worth asking again about: the same
 * line as the JSON queue (`isPermanentClientError`), so an expired session
 * (401) or a 403/402 retries instead of stranding the set (Inspector Brad,
 * #567).
 */
function isRetryableApiError(error: ApiError): boolean {
  if (error.status === undefined) return true;
  return !isPermanentClientError(error.status);
}

/**
 * One set through create → uploads → complete. Returns null when the set
 * went away (deleted on the phone or the server) instead of finishing.
 */
async function uploadPendingPhotoSet(
  storage: StoragePort,
  api: ApiPort,
  userId: string,
  id: string,
  readFile: (uri: string) => Promise<UploadFile>,
  now: () => number,
): Promise<UploadOutcome> {
  let row = storage.getPendingProgressPhotoSet(id);
  if (!row) return null;

  // Read every file first: one that's gone can never upload.
  const files = new Map<string, UploadFile>();
  for (const photo of row.photos) {
    try {
      files.set(photo.pose, await readFile(photo.uri));
    } catch (err) {
      return markFailed(
        storage,
        row,
        "file_missing",
        err instanceof Error ? err.message : "Photo file missing",
      );
    }
  }

  const created = await api.createProgressPhotoSet(
    {
      takenOn: row.takenOn,
      poses: row.photos.map((p) => ({
        pose: p.pose,
        bytes: p.bytes,
        width: p.width,
        height: p.height,
      })),
    },
    row.clientRequestId,
  );
  row = storage.getPendingProgressPhotoSet(id);
  if (!created.ok) {
    if (!row) return null;
    // 409 `set_deleted`: this set was already deleted on the server.
    if (created.error.status === 409) {
      storage.deletePendingProgressPhotoSet(id);
      return null;
    }
    return isRetryableApiError(created.error)
      ? scheduleRetry(storage, row, created.error.message, now)
      : markFailed(storage, row, "rejected", created.error.message);
  }
  const serverSetId = created.value.set.id;
  if (!row) {
    // Deleted on the phone while the create was out.
    enqueueProgressPhotoSetDelete(storage, serverSetId);
    return null;
  }
  if (row.serverSetId !== serverSetId) {
    row = { ...row, serverSetId };
    storage.savePendingProgressPhotoSet(row);
  }

  for (const upload of created.value.uploads) {
    const file = files.get(upload.pose);
    if (!file) continue;
    const put = await api.uploadProgressPhoto(upload, file);
    if (!put.ok) {
      const current = storage.getPendingProgressPhotoSet(id);
      // Storage refuses an expired link with a 4xx: the next try's create
      // returns fresh links, so every upload failure is retried.
      return current
        ? scheduleRetry(storage, current, put.error.message, now)
        : null;
    }
  }

  const done = await api.completeProgressPhotoSet(serverSetId);
  const current = storage.getPendingProgressPhotoSet(id);
  // Deleted on the phone meanwhile: its server delete is already queued.
  if (!current) return null;
  if (!done.ok) {
    if (done.error.status === 404) {
      storage.deletePendingProgressPhotoSet(id);
      return null;
    }
    // 422 `upload_incomplete` means a pose needs uploading again.
    return isRetryableApiError(done.error) || done.error.status === 422
      ? scheduleRetry(storage, current, done.error.message, now)
      : markFailed(storage, current, "rejected", done.error.message);
  }
  // The day was changed after the create landed: move the server copy.
  let uploaded = done.value;
  if (current.takenOn !== uploaded.takenOn) {
    enqueueProgressPhotoSetDate(storage, serverSetId, current.takenOn);
    uploaded = { ...uploaded, takenOn: current.takenOn };
  }
  storage.cacheProgressPhotos(
    userId,
    withSet(storage.getCachedProgressPhotos(userId), uploaded),
  );
  // Keep the phone id → server id link so a delete (or a viewer) still
  // holding the phone id reaches the uploaded set (Inspector Brad, #567).
  recordUploadedPhotoSet(id, serverSetId);
  storage.deletePendingProgressPhotoSet(id);
  return "uploaded";
}
