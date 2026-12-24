/**
 * Local SQLite table names, grouped by the read surface that depends on them.
 *
 * These exist so `StoragePort.subscribe` callers name tables through one
 * reviewed constant instead of scattering string literals across hooks — a
 * typo'd table name in a subscription is silent (you simply never get woken),
 * which is the same failure the change bus was built to remove.
 *
 * Keep in sync with the `CREATE TABLE IF NOT EXISTS` block in
 * `sqlite.adapter.ts`. Regenerate the full list with:
 *   grep -o 'CREATE TABLE IF NOT EXISTS [a-z_]*' \
 *     packages/mobile/src/adapters/storage/sqlite.adapter.ts
 */

/** Workouts list slices + the per-workout detail rows the lists join against. */
export const WORKOUT_TABLES = [
  "cached_workouts",
  "cached_workout_detail",
  "cached_coach_workout_library",
] as const;

/** The exercise library (system rows and locally-created customs alike). */
export const EXERCISE_TABLES = ["cached_exercises"] as const;

/**
 * Nutrition library surfaces, split per resource for the same reason
 * `HOME_TABLES` is narrow — see the note there. `useGetRecipes` reads only
 * `cached_recipes` and `useGetMeals` only `cached_meals`; both previously
 * subscribed to both, so each was woken (and, once a read could return null,
 * would refetch over the network) for the other's local writes.
 */
export const RECIPE_TABLES = ["cached_recipes"] as const;
export const MEAL_TABLES = ["cached_meals"] as const;

/**
 * Mealprint food preferences (spec-26). One table, narrow for the same reason as
 * the two above: the editor writes it optimistically and the entry card and the
 * suggest sheet both read it, so a local write must wake them — but nothing else
 * should.
 */
export const MEALPRINT_PREFERENCE_TABLES = [
  "cached_mealprint_preferences",
] as const;

/**
 * Mealprint ACCEPTED day plans (spec-26 Phase 2). The Fuel card, the ghost
 * rows and the Today/adherence view all read the active-plan-for-a-date row —
 * accept/log/replace/re-date/archive/delete all write or remove it, so a
 * write from any of those has to wake all three readers.
 */
export const MEAL_PLAN_TABLES = ["cached_meal_plans"] as const;

/**
 * Home aggregate payload.
 *
 * ⚠ `cached_dashboard` is deliberately NOT here, despite being the older Home
 * slice of the same shape. These constants name the tables a resource READS, and
 * that contract is load-bearing: `useCachedResource` treats a subscribed table
 * whose row has vanished as an invalidation and kicks a silent network refresh.
 * Listing a table the resource doesn't read turns every unrelated invalidation of
 * it into a wasted round trip — `useGetHome` reads `cached_home` only, so
 * including `cached_dashboard` made `ActiveSessionContainer`'s per-set
 * `invalidateDashboard()` cost a fetch mid-workout where it had been a local
 * re-read. Whichever hook actually reads `cached_dashboard` should declare it.
 */
export const HOME_TABLES = ["cached_home"] as const;

/**
 * Cross-session "Previous" set hints (`recent_sets`). Written by two paths:
 * `completeSessionCommand` when a session finishes ON this device, and
 * `hydrateRecentSetsCommand` which backfills the whole cache from the server on
 * a fresh install. The active-session screen reads this table to show the
 * PREV column, so a write from either path — crucially the async fresh-install
 * backfill that lands AFTER the screen has already mounted and read an empty
 * cache — must wake the read. Without this subscription the backfill is
 * invisible until the screen is re-focused, which is why a fresh install showed
 * blank hints for the whole first workout.
 */
export const RECENT_SETS_TABLES = ["recent_sets"] as const;

/**
 * The outbound mutation queue. Subscribing to this is how a surface learns that
 * a local write became a *pending* write, or that a drain resolved/failed one —
 * it is what lets the sync banner and the "unsynced row" overlay update without
 * polling.
 */
export const SYNC_QUEUE_TABLES = ["sync_queue"] as const;

/**
 * PER-141: the phone's training log of finished workouts. The You page,
 * History and Recap read it; the summary screen writes it.
 */
export const TRAINING_LOG_TABLES = ["training_log"] as const;

/** PER-126: the athlete's coaches (Coach tab, You → Coaching). */
export const MY_COACHES_TABLES = ["cached_my_coaches"] as const;
/** PER-132 Your meals (one list per user). */
export const USER_MEAL_TABLES = ["cached_user_meals"] as const;
/** PER-133 list meal plans (mine + from coaches; one payload per user). */
export const NUTRITION_PLAN_TABLES = ["cached_nutrition_plans"] as const;
/** PER-133 shopping list across plans, with this phone's ticks. */
export const PLANS_SHOPPING_TABLES = ["cached_plans_shopping"] as const;
/** PER-129 coach forms library (with current versions), per coach. */
export const COACH_FORMS_TABLES = [
  "cached_coach_forms",
  "coach_form_conflicts",
] as const;
/** PER-129 send rules, per coach. */
export const COACH_FORM_SCHEDULES_TABLES = [
  "cached_coach_form_schedules",
  "coach_form_conflicts",
] as const;
/** PER-129 C10g counts, per coach. */
export const COACH_FORM_STATS_TABLES = ["cached_coach_form_stats"] as const;
/** PER-129 a client's "Sent to" forms. */
export const COACH_CLIENT_FORMS_TABLES = ["cached_coach_client_forms"] as const;
/** PER-129 a client's form responses. */
export const COACH_FORM_RESPONSES_TABLES = [
  "cached_coach_form_responses",
] as const;
/** PER-137 progress photos: the gallery cache. */
export const PROGRESS_PHOTO_TABLES = ["cached_progress_photos"] as const;
/** PER-137 sets saved on this phone and waiting to upload. */
export const PENDING_PROGRESS_PHOTO_TABLES = [
  "pending_progress_photos",
] as const;
/** PER-130 the athlete's due forms, with their questions. */
export const FORM_REQUESTS_TABLES = ["cached_form_requests"] as const;
/** PER-130 each due form's draft and send state on this phone. */
export const FORM_LOCAL_TABLES = ["form_request_local"] as const;
/** PER-143 the coach's resources library. */
export const COACH_RESOURCES_TABLES = ["cached_coach_resources"] as const;
/** PER-143 a client's Resources tab. */
export const COACH_CLIENT_RESOURCES_TABLES = [
  "cached_coach_client_resources",
] as const;
/** PER-143 the athlete's resources (Coach tab). */
export const MY_RESOURCES_TABLES = ["cached_my_resources"] as const;
/** PER-125 the coach's invited clients (profile, set-up and code). */
export const COACH_CLIENT_PROFILES_TABLES = [
  "cached_coach_client_profiles",
] as const;
/** PER-125 C3.9 settings, per client. */
export const COACH_CLIENT_SETTINGS_TABLES = [
  "cached_coach_client_settings",
] as const;
/** PER-136 coach-client message threads (the inbox). */
export const CHAT_THREAD_TABLES = ["cached_chat_threads"] as const;
/** PER-136 each thread's last 100 messages, and the outbox. */
export const CHAT_MESSAGE_TABLES = [
  "cached_chat_messages",
  "chat_outbox",
] as const;
/** PER-131 the coach's notifications feed (latest 200 events). */
export const COACH_NOTIFICATIONS_TABLES = [
  "cached_coach_notifications",
] as const;
/** PER-131 the coach's Today queue, strip and schedule. */
export const COACH_TODAY_TABLES = ["cached_coach_today"] as const;
/** PER-131 C6 coach notification settings. */
export const COACH_NOTIFICATION_SETTINGS_TABLES = [
  "cached_coach_notification_settings",
] as const;
/** PER-144 the coach's calendar (visible week ± 2 weeks). */
export const COACH_CALENDAR_TABLES = ["cached_coach_calendar"] as const;
/** PER-144 the athlete's upcoming coach sessions. */
export const MY_COACH_SESSIONS_TABLES = ["cached_my_coach_sessions"] as const;
/** PER-155 Library → Resources "Shared with": who has each resource. */
export const COACH_RESOURCE_SHARES_TABLES = [
  "cached_coach_resource_shares",
] as const;
/** PER-154 the athlete's past forms: done, missed and paused. */
export const FORM_HISTORY_TABLES = ["cached_form_history"] as const;
/** PER-216 the coach's practice numbers (Coach You). */
export const COACH_PRACTICE_TABLES = ["cached_coach_practice"] as const;
/** PER-246 where translation stands with each coach or client. */
export const TRANSLATION_CONSENTS_TABLES = [
  "cached_translation_consents",
] as const;
