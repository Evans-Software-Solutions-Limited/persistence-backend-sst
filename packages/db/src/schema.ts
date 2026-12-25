import {
  type AnyPgColumn,
  smallint,
  boolean,
  check,
  date,
  decimal,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  time,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// ─── Enums ────────────────────────────────────────────────────────────────────

export const userRoleEnum = pgEnum("user_role", [
  "user",
  "personal_trainer",
  "physiotherapist",
  "admin",
]);

export const fitnessLevelEnum = pgEnum("fitness_level", [
  "beginner",
  "intermediate",
  "advanced",
  "elite",
]);

export const exerciseDifficultyEnum = pgEnum("exercise_difficulty", [
  "beginner",
  "intermediate",
  "advanced",
  "expert",
]);

export const exerciseCategoryEnum = pgEnum("exercise_category", [
  "strength",
  "cardio",
  "flexibility",
  "balance",
  "plyometric",
  "olympic",
  "mobility",
]);

export const workoutVisibilityEnum = pgEnum("workout_visibility", [
  "private",
  "friends",
  "public",
]);

export const sessionStatusEnum = pgEnum("session_status", [
  "in_progress",
  "completed",
  "cancelled",
]);

export const recordTypeEnum = pgEnum("record_type", [
  "1rm",
  "3rm",
  "5rm",
  "10rm",
  "max_reps",
  "max_weight",
  // Highest weight × reps in a single set, per exercise. Surfaced
  // alongside `1rm` + `max_weight` on the session-summary screen
  // (PR detection broadened in supabase/migrations/
  // 20260512090238_m3_record_type_max_volume.sql).
  "max_volume",
  "best_time",
  "longest_distance",
]);

export const achievementCategoryEnum = pgEnum("achievement_category", [
  "workout_count",
  "personal_record",
  "streak",
  "social",
  "special",
]);

export const friendshipStatusEnum = pgEnum("friendship_status", [
  "pending",
  "accepted",
  "blocked",
]);

export const ptRelationshipStatusEnum = pgEnum("pt_relationship_status", [
  "pending",
  "active",
  "inactive",
  "terminated",
]);

export const assignmentStatusEnum = pgEnum("assignment_status", [
  "assigned",
  "started",
  "completed",
  "skipped",
]);

export const goalStatusEnum = pgEnum("goal_status", [
  "active",
  "completed",
  "abandoned",
]);

export const goalTypeEnum = pgEnum("goal_type", [
  "strength",
  "endurance",
  "weight_loss",
  "muscle_gain",
  "habit_building",
  "custom",
]);

export const messageRoleEnum = pgEnum("message_role", [
  "user",
  "assistant",
  "system",
]);

export const healthProviderEnum = pgEnum("health_provider", [
  "apple_health",
  "google_fit",
  "fitbit",
  "samsung_health",
  "garmin",
  // specs/20-sleep-quicklog — manual sleep quick-log data_source. Added via
  // its own migration (ALTER TYPE ... ADD VALUE IF NOT EXISTS), never in the
  // same transaction as a query using it (Postgres restriction).
  "manual",
]);

export const syncStatusEnum = pgEnum("sync_status", [
  "connected",
  "disconnected",
  "error",
]);

export const notificationTypeEnum = pgEnum("notification_type", [
  "workout_assigned",
  "friend_request",
  "pt_request",
  "pt_accepted",
  "physio_request",
  "physio_accepted",
  "workout_reminder",
  "goal_milestone",
  "trainer_feedback",
  // M4 (06-progress-goals) streak events. Companion enum migration:
  // 20260607120000_m4_notification_type_streak_values.sql. Enum ownership is
  // 09-notifications-social's per cross-cuts § 5; M4 sequences the ADD VALUE.
  "streak_milestone",
  "streak_at_risk",
  "freeze_token_applied",
  // M9 (13-nutrition-tracking) nutrition-streak event. Companion enum
  // migration: 20260621120100_m9_notification_type_target_hit.sql. Enum
  // ownership is 09-notifications-social's per cross-cuts § 5; M9 sequences
  // the ADD VALUE before the nutrition-streak cron emits.
  "daily_nutrition_target_hit",
  // M8 (10-trainer-features) trainer on-behalf / assignment events. Companion
  // enum migration: 20260705150000_coach_notification_type_on_behalf_values.sql.
  // Enum ownership is 09-notifications-social's per cross-cuts § 5; Phase 3
  // (10.3) sequences the ADD VALUE before the on-behalf handlers emit.
  // (workout_assigned already exists above — the workout-assignment handler
  // reuses it.)
  "goal_assigned_by_trainer",
  "workout_logged_on_behalf",
  "measurement_logged_on_behalf",
  "nutrition_target_set_by_trainer",
  // M17 (Send brief) — coach → client free-text brief; the notification row
  // is the deliverable and deep-links to the athlete Training page. Companion
  // enum migration: 20260709120000_coach_brief_notification_type.sql.
  "coach_brief",
  // Trainer-client-caps — a client's join was rejected because the trainer is
  // at their plan's client-slot limit. Notifies the TRAINER (best-effort,
  // post-commit) with the upgrade pointer. Companion enum migration:
  // 20260711120000_trainer_client_limit_reached_notification_type.sql.
  "trainer_client_limit_reached",
  // Coach Mode Phase 8 — a coach accepted a client-initiated (invite-code)
  // pending relationship; sent to the ATHLETE. Companion enum migration:
  // 20260711140100_coach_request_accepted_notification_type.sql.
  "coach_request_accepted",
  // 25-coach-client-offboarding — a coach↔client relationship ended. Sent to
  // the COUNTERPARTY (client when the coach removed them; coach when the
  // client left), best-effort post-commit. Companion enum migration:
  // 20260720120100_coaching_relationship_ended_notification_type.sql.
  "coaching_relationship_ended",
  // Subscription-transfer notice — sent to the app account that LOST a
  // subscription when RevenueCat transferred it to another account (Apple binds
  // the sub to the APPLE ID, and Restore Purchases re-attaches it to whichever
  // app account is signed in). The move is reversible in one tap, so the point of
  // the notice is to make a silent disappearance actionable. Companion enum
  // migration: 20260728120000_subscription_transferred_notification_type.sql.
  "subscription_transferred",
  // Design D (PER-118) — a coach sent the client a meal plan. Added in
  // 20261121000118_meal_plans_coach_assignments.sql.
  "meal_plan_assigned",
  // Design C (PER-117) — a coach's push about a client (`coach_event`, to the
  // coach) and an athlete's due form and its reminders. Added in
  // 20261123120117_coach_events_notifications.sql.
  "coach_event",
  "form_request",
  "form_reminder",
  // Design I (PER-123) — an athlete's coach booking: booked, moved, cancelled
  // or its reminder (`data.action`). Added in
  // 20261125123634_coach_sessions_calendar.sql.
  "coach_session",
  // A coach invited the email an existing account uses; the athlete's
  // notification opens the accept-invite screen with the code. Added in
  // 20261210120000_coach_invite_notification_type.sql.
  "coach_invite",
  // The athlete's one unread in-app row per coaching thread for new messages
  // from their coach (never pushed). Added in
  // 20261210120100_coach_message_notification_type.sql.
  "coach_message",
  // One-phone partner workouts (PER-253): a workout a partner logged for you,
  // its reminders, and the outcome of one you sent (`data.action`). Added in
  // 20261222092000_sent_workout_notification_type.sql.
  "sent_workout",
]);

// M4 (06-progress-goals) — streak engine period types. cross-cuts § 3.1.
// Migration: 20260607120100_m4_progress_schema.sql.
export const streakTypeEnum = pgEnum("streak_type_enum", [
  "workout_streak", // weekly
  "habit_streak", // daily
  "measurement_streak", // weekly
  "nutrition_streak", // daily (M9-gated)
]);

// 18-habit-setup — habit categories + completion rules. cross-cuts § 3.7.
// Migration: 20260623120000_habit_setup_schema.sql.
export const habitCategoryEnum = pgEnum("habit_category_enum", [
  "water",
  "gym",
  "steps",
  "sleep",
  "calories",
]);

export const habitCompletionRuleEnum = pgEnum("habit_completion_rule_enum", [
  "count", // ≥ target qualifying events in the period (Gym: weekly sessions)
  "value_gte", // ≥ days_per_week days whose value ≥ target (Water/Steps/Sleep)
  "within_tolerance", // ≥ days_per_week days within target ± tolerance% (Calories)
]);

export const noteTypeEnum = pgEnum("note_type", [
  "progress",
  "injury",
  "milestone",
  "concern",
  "general",
]);

// 10-trainer-features — audit of every trainer on-behalf write. cross-cuts § 1.4.
// Migration: 20260705140000_trainer_actions_audit.sql. Append-only.
export const actionTypeEnum = pgEnum("action_type_enum", [
  "workout_logged_on_behalf",
  "measurement_logged_on_behalf",
  "nutrition_entry_logged_on_behalf",
  "goal_assigned",
  "nutrition_target_set",
  "workout_assigned",
  "client_note_added",
  "client_note_updated",
  "client_note_deleted",
  // Ad-hoc workout-assignment delete (DELETE
  // /trainers/me/clients/:clientId/workout-assignments/:id) — the create path
  // (workout_assigned) has audited since Phase 3; this closes the gap on the
  // delete path (cross-cuts § 1.4.2). Companion enum migration:
  // 20260706170000_workout_unassigned_audit_value.sql.
  "workout_unassigned",
  // M17 (Send brief) — POST /trainers/me/clients/:clientId/brief. The client's
  // notification row + this audit row land in ONE transaction (cross-cuts
  // § 1.4.2). Companion enum migration:
  // 20260709120100_coach_brief_sent_audit_value.sql.
  "brief_sent",
  // M18 (Live-session / Swap) — PATCH .../workout-assignments/:id replaces the
  // assignment's workout in place. Companion enum migration:
  // 20260709130000_workout_swapped_audit_value.sql.
  "workout_swapped",
  // Coach Mode Phase 8 — the coach accept/decline of a client-initiated
  // (invite-code) pending relationship
  // (POST /trainers/me/relationships/:id/respond). Companion enum migration:
  // 20260711140200_client_request_response_audit_values.sql.
  "client_request_accepted",
  "client_request_declined",
  // 25-coach-client-offboarding — a coach↔client relationship was ended
  // (coach removed a client, or a client left a coach). The soft-end UPDATE +
  // the assignment-teardown deletes + this audit row land in ONE transaction
  // (cross-cuts § 1.4.2). `payload.initiatedBy` records the direction.
  // Companion enum migration:
  // 20260720120000_relationship_terminated_audit_value.sql.
  "relationship_terminated",
  // Design D (PER-118) — a coach sent a meal plan / shared a recipe copy.
  // Added in 20261121000118_meal_plans_coach_assignments.sql.
  "meal_plan_assigned",
  "recipe_shared",
]);

// ─── Lookup & Metadata ────────────────────────────────────────────────────────

export const muscleGroups = pgTable("muscle_groups", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  description: text("description"),
  displayName: text("display_name"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const muscleCategories = pgTable("muscle_categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  description: text("description"),
  sortOrder: integer("sort_order").default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const muscleGroupCategories = pgTable(
  "muscle_group_categories",
  {
    muscleGroupId: uuid("muscle_group_id")
      .notNull()
      .references(() => muscleGroups.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => muscleCategories.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.muscleGroupId, t.categoryId] })],
);

// ⚠ `description` is declared here but does NOT exist in the live Supabase
// database (see memory/project_supabase_db_as_is). A bare `select()` over this
// table therefore 500s on Postgres's "column description does not exist" —
// every query must project explicitly. `exerciseRepository.getEquipmentTypes`
// carries the same warning at its call site.
export const equipmentTypes = pgTable("equipment_types", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  description: text("description"),
  // Loadout (spec-21 § 2.3b): picker grouping — free_weights | machines |
  // cables | bodyweight | cardio | accessories. Nullable; an uncategorised row
  // renders under "Other" rather than disappearing (AC-2.2).
  category: text("category"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

// Loadout (spec-21 § 2.1) — a user's named equipment sets ("Hotel gym",
// "Garage"), used as the equipment context for an adaptation. Supersedes
// `profiles.available_equipment`, which is write-only and unvalidated and stays
// unread. Backend-only: RLS on with zero policies (see the migration).
//
// `equipmentTypeIds` cannot carry a FK — Postgres has no array-element FKs — so
// `SavedGymRepository` validates every id against `equipment_types` and 400s
// otherwise. Same posture as `exercises.equipmentRequired`.
export const savedGyms = pgTable(
  "saved_gyms",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    equipmentTypeIds: uuid("equipment_type_ids").array().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    // Per-user name uniqueness (AC-7.4) is CASE- AND WHITESPACE-INSENSITIVE in
    // the database: the real index is on `(user_id, lower(btrim(name)))`.
    // Drizzle's `.on()` takes columns, not expressions, so this mirror
    // deliberately declares the bare-column form — it exists to record the
    // index's NAME and rough shape, not to reproduce its predicate. The
    // authoritative definition is `saved_gyms_user_name_key` in
    // `20260726120000_saved_gyms.sql`.
    //
    // Nothing depends on this mirror being expression-accurate: the repository
    // detects a duplicate by CATCHING the unique violation and mapping it to 409
    // — deliberately NOT by a pre-flight SELECT, which would be racy. Do not
    // "simplify" that catch away on the strength of this comment.
    uniqueIndex("saved_gyms_user_name_key").on(t.userId, t.name),
    index("saved_gyms_user_created_idx").on(t.userId, t.createdAt.desc()),
  ],
);

export const accessibilityTags = pgTable("accessibility_tags", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  description: text("description"),
  category: text("category"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const goalTypes = pgTable("goal_types", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  description: text("description"),
  category: text("category"),
  iconName: text("icon_name"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

// ─── User Profiles ────────────────────────────────────────────────────────────

export const profiles = pgTable("profiles", {
  id: uuid("id").primaryKey(),
  email: text("email").unique(),
  fullName: text("full_name"),
  username: text("username").unique(),
  avatarUrl: text("avatar_url"),
  role: userRoleEnum("role").default("user"),
  fitnessLevel: fitnessLevelEnum("fitness_level").default("beginner"),
  dateOfBirth: text("date_of_birth"),
  // 'male' | 'female' | 'other' | null — biological-sex input for the Fuel
  // Targets Mifflin-St Jeor TDEE calculator (M9). CHECK-constrained in
  // migration 20260630120000_add_profile_gender.sql. NULL = never set.
  gender: text("gender"),
  heightCm: decimal("height_cm", { precision: 5, scale: 2 }),
  weightKg: decimal("weight_kg", { precision: 5, scale: 2 }),
  availableEquipment: uuid("available_equipment").array().default([]),
  accessibilityNeeds: uuid("accessibility_needs").array().default([]),
  // Unused — superseded by the independent weightUnit/heightUnit below
  // (migration 20260701120000_split_preferred_units.sql). Kept on the
  // schema since the column is still live in the DB and `dashboardRepository`
  // still projects it on the wire; no mobile UI reads it anymore.
  preferredUnits: text("preferred_units").default("metric"),
  // 'kg' | 'lb' — display-unit preference for the weigh-in sheet's weight
  // toggle. CHECK-constrained in migration
  // 20260701120000_split_preferred_units.sql. Independent of heightUnit
  // below (users routinely mix e.g. kg + ft/in).
  weightUnit: text("weight_unit").default("kg"),
  // 'cm' | 'ftin' — display-unit preference for Edit Profile's height
  // toggle. CHECK-constrained in migration
  // 20260701120000_split_preferred_units.sql.
  heightUnit: text("height_unit").default("cm"),
  // M4: IANA timezone identifier for user-local streak period rollover
  // (cross-cuts § 3.4). Migration 20260607120100_m4_progress_schema.sql.
  timezone: text("timezone").notNull().default("Europe/London"),
  // PER-246: 'en-GB' | 'de-DE' | null — the food market for search and
  // Mealprint, NOT the app language. NULL = never set (see
  // `resolveNutritionMarket`). CHECK-constrained in migration
  // 20261222150000_food_markets.sql.
  nutritionMarket: text("nutrition_market"),
  // PER-246: 'en' | 'de' — the language the app, notifications and emails use.
  // NULL = never set, read as English.
  // CHECK-constrained in migration 20261223100000_profile_language.sql.
  language: text("language"),
  isProfilePublic: boolean("is_profile_public").default(false),
  // User-facing workout-library preference. Existing and new users retain
  // the current behaviour unless they explicitly hide bundled templates.
  showTemplateWorkouts: boolean("show_template_workouts")
    .notNull()
    .default(true),
  subscriptionId: uuid("subscription_id"),
  hasUsedUserTrial: boolean("has_used_user_trial").default(false),
  hasUsedTrainerTrial: boolean("has_used_trainer_trial").default(false),
  primaryGoalId: uuid("primary_goal_id").references(() => goalTypes.id),
  /**
   * Per-type notification preference map. Stored as JSONB on the profile
   * row to avoid a separate table for what is in practice a tiny,
   * low-frequency payload. Empty object (`{}`) is the default and reads
   * back as "all enabled" once the read handler applies defaults. Unknown
   * keys in the JSONB are dropped on the way out by the handler.
   *
   * Migration:
   *   supabase/migrations/20260527000000_m7_notification_preferences.sql
   *
   * Brad confirmed JSONB-on-profiles (option B) over a separate
   * `notification_preferences` table — matches the legacy app's pattern of
   * keeping user prefs on the profile row + one additive migration vs a
   * new table + RLS policies. See
   * specs/09-notifications-social/design.md § Notification preferences.
   */
  notificationPreferences: jsonb("notification_preferences")
    .notNull()
    .$type<Record<string, boolean>>()
    .default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  // 30-day soft-delete cooling-off (Cluster 2a). NULL/NULL = active account —
  // every existing row and every newly-created one. `DELETE /account` stamps
  // both; `POST /account/restore` clears both within the window; the nightly
  // purge worker hard-deletes once `now() >= purgeAfter`. Migration:
  // 20260713120000_account_soft_delete.sql.
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  purgeAfter: timestamp("purge_after", { withTimezone: true }),
  // Marketing-measurement consent (spec-30 R2.7). NULLABLE: NULL = never asked
  // (distinct from explicit false); both fail closed. Gates Meta CAPI forwarding
  // of user-attributed conversion events. Migration:
  // 20260813120000_profiles_marketing_consent.sql.
  marketingConsent: boolean("marketing_consent"),
});

// Spec 31 — one durable onboarding progress row per user. Feature data entered
// during onboarding remains in its canonical tables; this row owns orchestration
// progress and recommendation intent only.
export const onboardingStates = pgTable(
  "onboarding_states",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => profiles.id, { onDelete: "cascade" }),
    version: integer("version").notNull().default(1),
    currentPage: text("current_page").notNull().default("welcome"),
    completedPages: text("completed_pages").array().notNull().default([]),
    skippedPages: text("skipped_pages").array().notNull().default([]),
    status: text("status").notNull().default("in_progress"),
    path: text("path"),
    coachClientBand: text("coach_client_band"),
    coachTrainsSelf: boolean("coach_trains_self"),
    intentKeys: text("intent_keys").array().notNull().default([]),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    dismissedAt: timestamp("dismissed_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check("onboarding_states_version_check", sql`${t.version} = 1`),
    check(
      "onboarding_states_page_check",
      sql`${t.currentPage} IN ('language', 'welcome', 'profile', 'health', 'role', 'habits', 'nutrition', 'train', 'recommendation')`,
    ),
    check(
      "onboarding_states_status_check",
      sql`${t.status} IN ('in_progress', 'completed', 'dismissed')`,
    ),
    check(
      "onboarding_states_path_check",
      sql`${t.path} IS NULL OR ${t.path} IN ('athlete', 'coach')`,
    ),
    check(
      "onboarding_states_coach_band_check",
      sql`${t.coachClientBand} IS NULL OR ${t.coachClientBand} IN ('1_5', '6_15', '16_30')`,
    ),
    check(
      "onboarding_states_completed_pages_check",
      sql`${t.completedPages} <@ ARRAY['language', 'welcome', 'profile', 'health', 'role', 'habits', 'nutrition', 'train', 'recommendation']::text[]`,
    ),
    check(
      "onboarding_states_skipped_pages_check",
      sql`${t.skippedPages} <@ ARRAY['language', 'welcome', 'profile', 'health', 'role', 'habits', 'nutrition', 'train', 'recommendation']::text[]`,
    ),
    check(
      "onboarding_states_intent_keys_check",
      sql`${t.intentKeys} <@ ARRAY['nutrition_barcode', 'nutrition_meal_plans', 'nutrition_photo_estimate', 'nutrition_mealprint', 'training_three_workouts', 'training_unlimited_workouts', 'training_loadout']::text[]`,
    ),
  ],
);

// ─── Subscriptions ────────────────────────────────────────────────────────────

export const subscriptionTiers = pgTable("subscription_tiers", {
  id: uuid("id").primaryKey().defaultRandom(),
  tierName: text("tier_name").notNull().unique(),
  displayName: text("display_name").notNull(),
  description: text("description"),
  priceMonthly: decimal("price_monthly", { precision: 10, scale: 2 }).notNull(),
  priceYearly: decimal("price_yearly", { precision: 10, scale: 2 }),
  currency: text("currency").default("GBP"),
  features: jsonb("features")
    .notNull()
    .$type<Record<string, unknown>>()
    .default({}),
  workoutLimit: integer("workout_limit"),
  aiAccess: boolean("ai_access").default(false),
  aiWorkoutLimit: integer("ai_workout_limit").default(0),
  gymBuddyAccess: boolean("gym_buddy_access").default(false),
  gymBuddyCanCreateWorkouts: boolean("gym_buddy_can_create_workouts").default(
    false,
  ),
  gymBuddyCanSuggestWorkouts: boolean("gym_buddy_can_suggest_workouts").default(
    false,
  ),
  trainerClientLimit: integer("trainer_client_limit"),
  isTrainerTier: boolean("is_trainer_tier").default(false),
  analyticsAccess: boolean("analytics_access").default(false),
  exportAccess: boolean("export_access").default(false),
  // Gates the adaptive-workout suite (Loadout + Mealprint). Added by
  // supabase/migrations/20260725194527_premium_plus_tier.sql — M19-P0,
  // spec-21 § 9.1. The `loadout` EntitlementFeature gate itself is a
  // later Phase-0 slice; this column just carries the flag.
  loadoutAccess: boolean("loadout_access").notNull().default(false),
  // Gates Mealprint (spec-26 § 3) via the `meal_ai` EntitlementFeature. Added
  // by supabase/migrations/20260803120200_mealprint_access.sql.
  //
  // ⚠ Deliberately NOT a synonym for `loadoutAccess`: this is TRUE for
  // `premium_plus` only, whereas `loadoutAccess` is also true for all three
  // trainer tiers. Mealprint has no coach surface in v1, so granting it to a
  // £14.99 trainer tier would widen the known Loadout price hole for no
  // product benefit — the migration carries the full rationale.
  mealprintAccess: boolean("mealprint_access").notNull().default(false),
  // Per-user AI spend budget, USD per rolling 30 days (spec-29 Phase 1,
  // `20261102120000_ai_monthly_budget.sql`). NULL = not configured, which the
  // budget check treats as zero — it fails closed, never open.
  aiMonthlyBudgetUsd: decimal("ai_monthly_budget_usd", {
    precision: 8,
    scale: 2,
  }),
  isActive: boolean("is_active").default(true),
  stripePriceIdMonthly: text("stripe_price_id_monthly"),
  stripePriceIdYearly: text("stripe_price_id_yearly"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const userSubscriptions = pgTable(
  "user_subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    tierName: text("tier_name")
      .notNull()
      .references(() => subscriptionTiers.tierName),
    currency: text("currency").default("GBP"),
    paymentStatus: text("payment_status").default("pending"),
    startsAt: timestamp("starts_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }),
    billingCycle: text("billing_cycle").default("monthly"),
    nextBillingDate: timestamp("next_billing_date", { withTimezone: true }),
    externalSubscriptionId: text("external_subscription_id"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [
    // One LIVE subscription per user. Live = active|pending|trialing|past_due.
    // Terminal statuses (cancelled|expired|incomplete_expired) are excluded so
    // a user can resubscribe. `trialing` + `past_due` were added in spec 17 /
    // Phase A (migration 20260605120000) — the prior ('active','pending')
    // predicate left a hole where two concurrent new-trial sign-ups each
    // inserted a `trialing` row, yielding two billable Stripe subs. Keep this
    // predicate VERBATIM in lockstep with that migration.
    uniqueIndex("user_subscriptions_active_unique")
      .on(t.userId)
      .where(
        sql`payment_status IN ('active', 'pending', 'trialing', 'past_due')`,
      ),
    // One row per external (store) subscription id — the RevenueCat synthetic
    // `rc_<appUserId>` and the Stripe `sub_…` id. Prevents duplicate grants from
    // the non-atomic find->insert in the webhook paths and enables the idempotent
    // `INSERT ... ON CONFLICT (external_subscription_id)` upsert in
    // SubscriptionRepository.upsertByExternalId. Partial predicate is mandatory:
    // the column is nullable (free-tier / legacy rows) and multiple NULLs must
    // stay allowed. Keep this predicate VERBATIM in lockstep with migration
    // 20260717120000_user_subscriptions_external_id_unique.sql (spec-12.13).
    uniqueIndex("user_subscriptions_external_id_unique")
      .on(t.externalSubscriptionId)
      .where(sql`external_subscription_id IS NOT NULL`),
  ],
);

export const subscriptionLimits = pgTable(
  "subscription_limits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    limitType: text("limit_type").notNull(),
    currentCount: integer("current_count").default(0),
    limitValue: integer("limit_value"),
    resetDate: timestamp("reset_date", { withTimezone: true }).defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [
    uniqueIndex("subscription_limits_user_type_idx").on(t.userId, t.limitType),
  ],
);

/**
 * Idempotency log for Stripe webhook events.
 *
 * The webhook handler inserts the Stripe-assigned `event_id` BEFORE
 * dispatching to side effects, using ON CONFLICT DO NOTHING for dedup.
 * Stripe's at-least-once delivery guarantees mean a duplicate event will
 * eventually arrive; without this table the legacy webhook would re-run
 * mutations on every retry.
 *
 * Schema mirrors `supabase/migrations/20260520120000_stripe_webhook_events.sql`.
 */
export const stripeWebhookEvents = pgTable("stripe_webhook_events", {
  eventId: text("event_id").primaryKey(),
  type: text("type").notNull(),
  processedAt: timestamp("processed_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  // Durable-claim lifecycle (spec 17 / Phase B): processing | done | failed.
  // Dedupe skips only `done`; `failed` / stale `processing` are re-claimable.
  // Defaults to 'done' so pre-existing (already-processed) rows keep deduping.
  status: text("status").notNull().default("done"),
  attempts: integer("attempts").notNull().default(0),
  lastError: text("last_error"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/**
 * RevenueCat webhook event idempotency + lifecycle log (M12 — RevenueCat
 * fronts both Apple IAP + Stripe). Mirrors `stripeWebhookEvents`: RevenueCat
 * delivers at-least-once and unordered, so the handler claims each event by
 * `event_id` before re-fetching the customer and upserting `user_subscriptions`.
 *
 * Schema mirrors `supabase/migrations/20260626120000_revenuecat_webhook_events.sql`.
 */
export const revenuecatWebhookEvents = pgTable("revenuecat_webhook_events", {
  eventId: text("event_id").primaryKey(),
  type: text("type").notNull(),
  processedAt: timestamp("processed_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  // Durable-claim lifecycle: processing | done | failed. Dedupe skips only
  // `done`; `failed` / stale `processing` are re-claimable. Defaults to 'done'
  // so any pre-existing (already-processed) rows keep deduping.
  status: text("status").notNull().default("done"),
  attempts: integer("attempts").notNull().default(0),
  lastError: text("last_error"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/**
 * Append-only ledger of `user_subscriptions.payment_status` transitions
 * (spec 17 / Phase D). Insert-only — never updated or deleted. Not FK-cascaded
 * so the audit trail outlives the subscription row it describes.
 */
export const subscriptionStatusTransitions = pgTable(
  "subscription_status_transitions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userSubscriptionId: uuid("user_subscription_id").notNull(),
    userId: uuid("user_id"),
    fromStatus: text("from_status"),
    toStatus: text("to_status").notNull(),
    source: text("source").notNull(),
    stripeEventId: text("stripe_event_id"),
    blocked: boolean("blocked").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
);

// ─── Exercises ────────────────────────────────────────────────────────────────

export const exercises = pgTable("exercises", {
  id: uuid("id").primaryKey().defaultRandom(),
  // Client-supplied idempotency key (see
  // 20260727120100_client_request_id_idempotency.sql). Nullable — legacy rows and
  // direct-API callers have none, and NULLs are DISTINCT in a Postgres unique
  // index, so they never conflict with each other.
  //
  // ⚠ The unique index on (created_by, client_request_id) must stay FULL, not
  // partial. `onConflictDoNothing({ target })` emits no index predicate, and
  // Postgres cannot infer a partial index without a matching one — it raises 42P10
  // on every keyed insert instead. Do not "tidy" this into a partial index to match
  // the nullability; the migration and
  // core/…/repositories/__tests__/clientRequestIdIdempotency.test.ts both spell out
  // why.
  //
  // ⚠ Declaring the column here puts it in Drizzle's explicit SELECT list, so
  // MIGRATE BEFORE DEPLOY is mandatory: a Lambda carrying this schema against a
  // database without the column fails every READ of this table with 42703, not just
  // the keyed creates.
  clientRequestId: text("client_request_id"),
  name: text("name").notNull(),
  description: text("description"),
  instructions: text("instructions"),
  videoUrl: text("video_url"),
  thumbnailUrl: text("thumbnail_url"),
  category: exerciseCategoryEnum("category").default("strength"),
  difficultyLevel:
    exerciseDifficultyEnum("difficulty_level").default("beginner"),
  regionType: text("region_type"),
  movementType: text("movement_type"),
  primaryMuscles: uuid("primary_muscles").array().default([]),
  secondaryMuscles: uuid("secondary_muscles").array().default([]),
  equipmentRequired: uuid("equipment_required").array().default([]),
  accessibilityRequirements: uuid("accessibility_requirements")
    .array()
    .default([]),
  accessibilityModifications: text("accessibility_modifications"),
  createdBy: uuid("created_by").references(() => profiles.id, {
    onDelete: "cascade",
  }),
  isPublic: boolean("is_public").default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

// ─── Workouts ─────────────────────────────────────────────────────────────────

export const workouts = pgTable("workouts", {
  id: uuid("id").primaryKey().defaultRandom(),
  // Client-supplied idempotency key — see the `exercises` twin above.
  clientRequestId: text("client_request_id"),
  name: text("name").notNull(),
  description: text("description"),
  createdBy: uuid("created_by").references(() => profiles.id, {
    onDelete: "cascade",
  }),
  visibility: workoutVisibilityEnum("visibility").default("private"),
  estimatedDurationMinutes: integer("estimated_duration_minutes")
    .notNull()
    .default(30),
  // Owner-visibility: does this workout appear in its author's personal
  // "My Workouts"? Distinct from workout_assignments.show_in_library (assigned
  // occurrence in the CLIENT's library) and the visibility enum (social
  // sharing). Default true — pre-existing + athlete-authored workouts are
  // personal; coach-authored workouts are created with false by the app.
  showInOwnerLibrary: boolean("show_in_owner_library").notNull().default(true),
  // ─── Loadout (spec-21 § 2.2) — parent ↔ variation linkage ───────────────
  // The workout this row is a variation OF. NULL for ordinary workouts (which
  // is every row that predates Loadout). ON DELETE SET NULL: deleting a parent
  // PROMOTES its variations to standalone workouts rather than destroying them
  // (AC-5.4) — which is also what makes the `parentWorkoutId IS NULL` library
  // predicate compose correctly.
  parentWorkoutId: uuid("parent_workout_id").references(
    (): AnyPgColumn => workouts.id,
    { onDelete: "set null" },
  ),
  // Constrained in the database to NULL | 'loadout'
  // (workouts_variation_kind_check) so a future kind is a reviewed migration.
  variationKind: text("variation_kind"),
  // The saved gym this was adapted for; NULL for an ad-hoc equipment context.
  sourceGymId: uuid("source_gym_id").references(() => savedGyms.id, {
    onDelete: "set null",
  }),
  // FROZEN SNAPSHOT of the equipment context, deliberately not derived from
  // sourceGymId — a gym can be renamed, re-kitted or deleted and the variation
  // must still describe what it was built for (AC-5.2 / AC-7.3).
  sourceEquipmentTypeIds: uuid("source_equipment_type_ids").array(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const workoutExercises = pgTable(
  "workout_exercises",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workoutId: uuid("workout_id")
      .notNull()
      .references(() => workouts.id, { onDelete: "cascade" }),
    exerciseId: uuid("exercise_id")
      .notNull()
      .references(() => exercises.id, { onDelete: "cascade" }),
    sortOrder: integer("sort_order").notNull(),
    supersetGroup: integer("superset_group"),
    targetSets: integer("target_sets"),
    targetRepsMin: integer("target_reps_min").notNull().default(1),
    targetRepsMax: integer("target_reps_max").notNull().default(1),
    targetDurationSeconds: integer("target_duration_seconds"),
    restSeconds: integer("rest_seconds").default(90),
    notes: text("notes"),
    // ─── Loadout (spec-21 § 2.3) — per-row swap provenance ───────────────
    // The exercise this row replaced; NULL = not a swap. Swap COUNT is derived
    // from this column (`count(substituted_from_exercise_id)`), never stored,
    // so it cannot drift from the rows it describes.
    substitutedFromExerciseId: uuid("substituted_from_exercise_id").references(
      () => exercises.id,
      { onDelete: "set null" },
    ),
    // jsonb, not text: a structured, localisable reason code
    // `{ code, missingEquipment, matchedOn }` (design § 7.2). The mobile layer
    // renders copy from the code, so no UI strings live in the backend.
    substitutionReason: jsonb("substitution_reason"),
    // The user deliberately chose this exercise (AC-4.3), which lets the save
    // path skip containment re-verification for THIS row only. ⚠ Client-supplied
    // on create — a quality signal, never a security fact (design § 7.1).
    isUserOverride: boolean("is_user_override").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  // Mirrors the indexes `001_initial_schema.sql:699-702` already creates. Two of
  // them are redundant with each other (same single column, different names) —
  // that is pre-existing and tidying it is out of scope; they are recorded here
  // so nobody "adds the missing workout_id index" and silently creates a THIRD
  // duplicate on a hot write path (CREATE INDEX IF NOT EXISTS matches on NAME,
  // not definition).
  (t) => [
    index("idx_workout_exercises_workout").on(t.workoutId),
    // Redundant with the line above — same column, different name. Pre-existing.
    index("idx_workout_exercises_workout_id").on(t.workoutId),
    index("idx_workout_exercises_exercise").on(t.exerciseId),
    index("idx_workout_exercises_superset")
      .on(t.workoutId, t.supersetGroup)
      .where(sql`${t.supersetGroup} is not null`),
  ],
);

// ─── Reps per set (PER-111, design G part 1) ─────────────────────────────────
// One optional row per prescribed set (10 / 8 / 8). No rows = today's single
// range. When rows exist, the parent row's target_sets / target_reps_min /
// target_reps_max always hold the derived count / lowest / highest reps, so
// 1.2.0 readers stay correct. Migration
// 20261123230809_workout_exercise_set_targets.sql.
export const workoutExerciseSetTargets = pgTable(
  "workout_exercise_set_targets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workoutExerciseId: uuid("workout_exercise_id")
      .notNull()
      .references(() => workoutExercises.id, { onDelete: "cascade" }),
    // 1–20 (CHECK in the migration).
    setNumber: smallint("set_number").notNull(),
    // 1–100 (CHECK in the migration). The exact reps, or the bottom of a range.
    targetReps: smallint("target_reps").notNull(),
    // Top of the set's rep range ("8–10"); null = a single value. Above
    // target_reps and at most 100 (CHECK). Migration
    // 20261210120000_workout_exercise_set_target_ranges.sql.
    targetRepsMax: smallint("target_reps_max"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    // The migration's UNIQUE constraint, whose backing index has this name.
    uniqueIndex("workout_exercise_set_targets_exercise_set_key").on(
      t.workoutExerciseId,
      t.setNumber,
    ),
  ],
);

// ─── Workout Sessions ──────────────────────────────────────────────────────────

export const workoutSessions = pgTable(
  "workout_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    workoutId: uuid("workout_id").references(() => workouts.id, {
      onDelete: "set null",
    }),
    // M4 / cross-cuts § 1.1: NULL = self-logged; non-NULL = trainer logged on
    // behalf of user_id. M8 populates. Migration in m4_progress_schema.sql.
    loggedByUserId: uuid("logged_by_user_id").references(() => profiles.id),
    // M13 sync-hardening: client-generated stable id (the mobile
    // `active_sessions` local row id) for `POST /sessions/record` retry-dedup.
    // NULL for legacy / direct-API writes that don't supply one — NULLs are
    // distinct in a Postgres unique index, so existing rows never collide.
    clientSessionId: text("client_session_id"),
    name: text("name"),
    status: sessionStatusEnum("status").default("in_progress"),
    startedAt: timestamp("started_at", { withTimezone: true }).defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    totalDurationSeconds: integer("total_duration_seconds"),
    activityEnvironment: text("activity_environment"),
    locationName: text("location_name"),
    userNotes: text("user_notes"),
    trainerFeedback: text("trainer_feedback"),
    sessionRating: integer("session_rating"),
    overallRpe: integer("overall_rpe"),
    difficultyRanking: integer("difficulty_ranking"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [
    // M13 sync-hardening: dedup a retried `/sessions/record` submit. Scoped to
    // the session owner (the on-behalf path passes the client's id as user_id),
    // so a coach recording for two clients never collides. NULLs are distinct →
    // no backfill needed for the historical rows.
    uniqueIndex("workout_sessions_user_client_session_idx").on(
      t.userId,
      t.clientSessionId,
    ),
  ],
);

export const sessionExercises = pgTable("session_exercises", {
  id: uuid("id").primaryKey().defaultRandom(),
  sessionId: uuid("session_id")
    .notNull()
    .references(() => workoutSessions.id, { onDelete: "cascade" }),
  exerciseId: uuid("exercise_id")
    .notNull()
    .references(() => exercises.id, { onDelete: "cascade" }),
  exerciseCategory: exerciseCategoryEnum("exercise_category"),
  sortOrder: integer("sort_order").notNull(),
  supersetGroup: integer("superset_group"),
  isSubstituted: boolean("is_substituted").notNull().default(false),
  originalExerciseId: uuid("original_exercise_id").references(
    () => exercises.id,
    { onDelete: "set null" },
  ),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const exerciseSets = pgTable("exercise_sets", {
  id: uuid("id").primaryKey().defaultRandom(),
  sessionExerciseId: uuid("session_exercise_id")
    .notNull()
    .references(() => sessionExercises.id, { onDelete: "cascade" }),
  setNumber: integer("set_number").notNull(),
  reps: integer("reps"),
  weightKg: decimal("weight_kg", { precision: 6, scale: 2 }),
  durationSeconds: integer("duration_seconds"),
  distanceMeters: decimal("distance_meters", { precision: 8, scale: 2 }),
  rpe: integer("rpe"),
  restAfterSeconds: integer("rest_after_seconds"),
  isPersonalRecord: boolean("is_personal_record").default(false),
  isCompleted: boolean("is_completed").notNull().default(false),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

// ─── Personal Records ──────────────────────────────────────────────────────────

export const personalRecords = pgTable(
  "personal_records",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    exerciseId: uuid("exercise_id")
      .notNull()
      .references(() => exercises.id, { onDelete: "cascade" }),
    recordType: recordTypeEnum("record_type").notNull(),
    value: decimal("value", { precision: 10, scale: 2 }).notNull(),
    setId: uuid("set_id").references(() => exerciseSets.id, {
      onDelete: "set null",
    }),
    achievedAt: timestamp("achieved_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [
    uniqueIndex("personal_records_user_exercise_type_idx").on(
      t.userId,
      t.exerciseId,
      t.recordType,
    ),
  ],
);

// ─── Body Measurements ────────────────────────────────────────────────────────

export const bodyMeasurements = pgTable("body_measurements", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  // M4 / cross-cuts § 1.1: NULL = self-logged; non-NULL = trainer logged on
  // behalf. M8 populates. Migration in m4_progress_schema.sql.
  loggedByUserId: uuid("logged_by_user_id").references(() => profiles.id),
  weightKg: decimal("weight_kg", { precision: 5, scale: 2 }),
  bodyFatPercentage: decimal("body_fat_percentage", { precision: 4, scale: 2 }),
  chestCm: decimal("chest_cm", { precision: 5, scale: 2 }),
  waistCm: decimal("waist_cm", { precision: 5, scale: 2 }),
  hipsCm: decimal("hips_cm", { precision: 5, scale: 2 }),
  leftArmCm: decimal("left_arm_cm", { precision: 5, scale: 2 }),
  rightArmCm: decimal("right_arm_cm", { precision: 5, scale: 2 }),
  leftThighCm: decimal("left_thigh_cm", { precision: 5, scale: 2 }),
  rightThighCm: decimal("right_thigh_cm", { precision: 5, scale: 2 }),
  notes: text("notes"),
  measuredAt: timestamp("measured_at", { withTimezone: true }).defaultNow(),
});

// ─── Achievements ────────────────────────────────────────────────────────────

export const achievements = pgTable("achievements", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  description: text("description"),
  category: achievementCategoryEnum("category").notNull(),
  requirements: jsonb("requirements").$type<Record<string, unknown>>(),
  iconUrl: text("icon_url"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const userAchievements = pgTable(
  "user_achievements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    achievementId: uuid("achievement_id")
      .notNull()
      .references(() => achievements.id, { onDelete: "cascade" }),
    unlockedAt: timestamp("unlocked_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [
    uniqueIndex("user_achievements_user_achievement_idx").on(
      t.userId,
      t.achievementId,
    ),
  ],
);

// ─── Social - Friendships ────────────────────────────────────────────────────

export const friendships = pgTable(
  "friendships",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    friendId: uuid("friend_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    status: friendshipStatusEnum("status").default("pending"),
    initiatedBy: uuid("initiated_by")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [uniqueIndex("friendships_user_friend_idx").on(t.userId, t.friendId)],
);

// ─── PT/Physio - Client Relationships ──────────────────────────────────────────

export const ptClientRelationships = pgTable(
  "pt_client_relationships",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    trainerId: uuid("trainer_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    status: ptRelationshipStatusEnum("status").default("pending"),
    isAiTrainer: boolean("is_ai_trainer").default(false),
    // Which party created the pending relationship — drives who accepts it and
    // who the notification trigger targets (Coach Mode Phase 8). 'trainer' =
    // email-invite (client accepts); 'client' = invite-code redeem (coach
    // accepts). Defaults 'trainer' so every historical row + email invite keeps
    // the M10 client-accept behaviour. Migration:
    // 20260711140000_pt_relationship_initiated_by.sql (text + CHECK, not an
    // enum, to keep the migration a single idempotent ADD COLUMN).
    initiatedBy: text("initiated_by").notNull().default("trainer"),
    relationshipReason: text("relationship_reason"),
    startDate: text("start_date"),
    endDate: text("end_date"),
    notes: text("notes"),
    // Current-consent stamp (28-coach-data-sharing-consent). Set on grant
    // (email-invite accept / invite-code redeem), cleared to NULL on
    // withdraw/termination (Leave Coach / Remove Client) — a cheap "is
    // consent currently in force" read. The full grant/withdraw HISTORY
    // (across re-invite cycles, since this row is revived, not re-inserted)
    // lives in the append-only `data_sharing_consents` table below.
    // Migration: 20260720230030_data_sharing_consents.sql.
    consentGivenAt: timestamp("consent_given_at", { withTimezone: true }),
    consentVersion: text("consent_version"),
    // PER-108 (design A, D1). Set whenever status BECOMES active, by the
    // `pt_client_relationships_activated_at` trigger — so every accept path
    // stamps it. Design B uses it as the coaching start date. Migration:
    // 20261120120000_coaching_relationships_client_profiles.sql.
    activatedAt: timestamp("activated_at", { withTimezone: true }),
    // The invited profile this relationship came from (personal code accept).
    clientProfileId: uuid("client_profile_id").references(
      (): AnyPgColumn => coachClientProfiles.id,
      { onDelete: "set null" },
    ),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [
    uniqueIndex("pt_client_relationships_trainer_client_idx").on(
      t.trainerId,
      t.clientId,
    ),
  ],
);

// ─── Data-Sharing Consents (28-coach-data-sharing-consent) ─────────────────────
// Append-only accountability log (UK GDPR Art 5(2)/Art 9(2)(a)) of every
// coach data-sharing consent grant/withdraw event. One row per event, so the
// full history survives a re-invite cycle (the relationship row is revived,
// not re-inserted — a column on that row alone would lose prior cycles).
// Migration: 20260720230030_data_sharing_consents.sql.
export const dataSharingConsents = pgTable(
  "data_sharing_consents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    trainerId: uuid("trainer_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    action: text("action").notNull(),
    consentVersion: text("consent_version").notNull(),
    // 'invite_accept' | 'invite_code_redeem' | 'personal_invite_redeem' |
    // 'photo_sharing_prompt' | 'sharing_areas_update' | 'sleep_area_reset'
    // (PER-239, migration 20261208120000) | 'leave_coach' | 'coach_removed'.
    // ConsentSource in core relationships/consent.ts; no CHECK constraint.
    source: text("source").notNull(),
    // PER-212: the per-area choice this event recorded ({workouts, food,
    // body, habits, photos, sleep}); null on rows from before areas existed
    // and on withdrawals. Migration: 20261205160000_coach_data_sharing_areas.sql.
    areas: jsonb("areas").$type<Record<string, boolean>>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("data_sharing_consents_client_trainer_ts").on(
      t.clientId,
      t.trainerId,
      t.createdAt.desc(),
    ),
    check(
      "data_sharing_consents_action_check",
      sql`${t.action} IN ('grant', 'withdraw')`,
    ),
  ],
);

// ─── Trainer Actions Audit ────────────────────────────────────────────────────
// Every trainer on-behalf write logs one row here INSIDE the same transaction as
// the target-row write (cross-cuts § 1.4.2). Append-only; retention forever.
// Migration: 20260705140000_trainer_actions_audit.sql.
export const trainerActionsAudit = pgTable(
  "trainer_actions_audit",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    trainerId: uuid("trainer_id")
      .notNull()
      .references(() => profiles.id),
    clientId: uuid("client_id")
      .notNull()
      .references(() => profiles.id),
    actionType: actionTypeEnum("action_type").notNull(),
    targetTable: text("target_table").notNull(),
    targetRowId: uuid("target_row_id").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("trainer_actions_audit_client_ts").on(t.clientId, t.createdAt.desc()),
    index("trainer_actions_audit_trainer_ts").on(
      t.trainerId,
      t.createdAt.desc(),
    ),
  ],
);

// ─── Client Data Access Log (specs/27-coach-health-data-read-audit) ─────────
// Append-only audit of coach READS of client health/fitness data (UK GDPR Art
// 5(2) accountability) — the read-side counterpart to trainerActionsAudit
// above, which only covers WRITES. Populated by `auditClientDataRead`
// (application/relationships/auditClientDataRead.ts), called AFTER
// `assertTrainerCanActForClient` passes so only authorized reads are logged.
// De-duped within a rolling window per (trainer, client, category) — see the
// helper. Retention: 12 months, pruned by `cleanup_old_health_data()`.
// Migration: 20260721000000_client_data_access_log.sql.
export const clientDataAccessLog = pgTable(
  "client_data_access_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    trainerId: uuid("trainer_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    dataCategory: text("data_category").notNull(),
    route: text("route").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("client_data_access_log_client_ts").on(
      t.clientId,
      t.createdAt.desc(),
    ),
    index("client_data_access_log_trainer_client_ts").on(
      t.trainerId,
      t.clientId,
      t.createdAt.desc(),
    ),
  ],
);

// ─── Client AI Summaries (Coach Mode Phase 6) ────────────────────────────────
//
// One row per (trainer, client, concluded client-local day) — the cache behind
// the coach's Client Detail "AI weekly summary" card (design.md § Module g).
// UNIQUE(trainer_id, client_id, covers_date) is the once-a-day cap; the manual
// refresh overwrites the row and bumps refresh_count (blocked at 1 ⇒ ≤2
// inferences/client/day). Backend-only (RLS on, no policies — see migration).
export const clientAiSummaries = pgTable(
  "client_ai_summaries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    trainerId: uuid("trainer_id")
      .notNull()
      .references(() => profiles.id),
    clientId: uuid("client_id")
      .notNull()
      .references(() => profiles.id),
    coversDate: date("covers_date").notNull(),
    summary: text("summary").notNull(),
    model: text("model").notNull(),
    refreshCount: integer("refresh_count").notNull().default(0),
    generatedAt: timestamp("generated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    // PER-115 (design B migration 3): the summary by area. Nullable — rows
    // written before it have only `summary`, which is still written for
    // 1.2.0 bundles (the headline and area lines joined).
    headline: text("headline"),
    areas:
      jsonb("areas").$type<
        { area: string; status: "good" | "check" | "info"; text: string }[]
      >(),
    ask: text("ask"),
    weekOfProgramme: jsonb("week_of_programme").$type<{
      week: number;
      of: number | null;
    }>(),
    // PER-156: a hash of the evidence the summary was made from. The read
    // reuses the latest row while the current evidence hashes the same. Null
    // on rows written before it (treated as stale).
    evidenceKey: text("evidence_key"),
    // PER-156: the concluded client-local day on which a read last checked
    // the evidence and kept this row (it still matched, or there was nothing
    // to regenerate from). The aggregate keeps showing the row for that day,
    // so 1.2.0 phones don't re-POST on every open. Null until kept once.
    confirmedCoversDate: date("confirmed_covers_date"),
  },
  (t) => [
    uniqueIndex("client_ai_summaries_trainer_client_date_key").on(
      t.trainerId,
      t.clientId,
      t.coversDate,
    ),
    index("client_ai_summaries_trainer_client_date").on(
      t.trainerId,
      t.clientId,
      t.coversDate.desc(),
    ),
  ],
);

// ─── Workout Assignments ──────────────────────────────────────────────────────

export const workoutAssignments = pgTable(
  "workout_assignments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    trainerId: uuid("trainer_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    workoutId: uuid("workout_id")
      .notNull()
      .references(() => workouts.id, { onDelete: "cascade" }),
    // M18 Swap — when a coach swaps this assignment's workout, the ORIGINAL
    // workout id is preserved here (COALESCE-first: survives re-swaps). NULL =
    // never swapped. For a programme occurrence this flags "override of the
    // programmed workout" while the programAssignmentId link stays intact.
    // Migration: 20260709130100_workout_assignments_swapped_from.sql.
    swappedFromWorkoutId: uuid("swapped_from_workout_id").references(
      () => workouts.id,
      { onDelete: "set null" },
    ),
    assignedDate: text("assigned_date").notNull(),
    dueDate: text("due_date"),
    status: assignmentStatusEnum("status").default("assigned"),
    completedSessionId: uuid("completed_session_id").references(
      () => workoutSessions.id,
      { onDelete: "set null" },
    ),
    trainerNotes: text("trainer_notes"),
    // NULL = ad-hoc single-workout assignment; non-NULL = a materialised
    // occurrence of a programme assignment (specs/19-programs D2).
    programAssignmentId: uuid("program_assignment_id").references(
      () => programAssignments.id,
      { onDelete: "cascade" },
    ),
    /** 0-based occurrence number within its programme assignment; NULL ad-hoc. */
    occurrenceIndex: integer("occurrence_index"),
    // PER-112 (design G part 2): 0-based position in programme order for a
    // `sequence` programme assignment (no due date; Next = the lowest not yet
    // completed). NULL for dated occurrences and ad-hoc rows.
    // Migration: 20261125101831_programme_sequence_mode.sql.
    sequenceIndex: integer("sequence_index"),
    showInPlan: boolean("show_in_plan").notNull().default(true),
    showInLibrary: boolean("show_in_library").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [
    // Materialisation idempotency — concurrent horizon top-ups race safely
    // via ON CONFLICT DO NOTHING against this index.
    uniqueIndex("workout_assignments_pa_occurrence_uq")
      .on(t.programAssignmentId, t.occurrenceIndex)
      .where(sql`${t.programAssignmentId} is not null`),
    index("workout_assignments_client_due_idx").on(t.clientId, t.dueDate),
    index("workout_assignments_program_sequence_idx")
      .on(t.programAssignmentId, t.sequenceIndex)
      .where(sql`${t.sequenceIndex} is not null`),
  ],
);

// ─── Workout Programs ─────────────────────────────────────────────────────────

// Flat-cycle model per specs/19-programs (D1): a programme is an ordered
// cycle of workouts. duration_weeks NULL = INDEFINITE programme (ongoing —
// e.g. weight loss); days_per_week drives occurrence scheduling.
export const workoutPrograms = pgTable("workout_programs", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  description: text("description"),
  durationWeeks: integer("duration_weeks"),
  daysPerWeek: integer("days_per_week").notNull().default(3),
  createdBy: uuid("created_by").references(() => profiles.id, {
    onDelete: "cascade",
  }),
  isPublic: boolean("is_public").default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const programWorkouts = pgTable(
  "program_workouts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    programId: uuid("program_id")
      .notNull()
      .references(() => workoutPrograms.id, { onDelete: "cascade" }),
    workoutId: uuid("workout_id")
      .notNull()
      .references(() => workouts.id, { onDelete: "cascade" }),
    /** 0-based order within the cycle; the same workout may repeat. */
    position: integer("position").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [
    uniqueIndex("program_workouts_program_position_uq").on(
      t.programId,
      t.position,
    ),
  ],
);

/** How a programme assignment's workouts are laid out (design G part 2). */
export type ProgramScheduleMode = "dated" | "sequence";

// One row per programme→client assignment. end_date stored at assign time
// (NULL = indefinite). At most one LIVE (assigned/started) row per
// (programme, client) — enforced by a partial unique index in SQL; Drizzle's
// uniqueIndex().where() mirrors it below.
export const programAssignments = pgTable(
  "program_assignments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    programId: uuid("program_id")
      .notNull()
      .references(() => workoutPrograms.id, { onDelete: "cascade" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    // Nullable + ON DELETE SET NULL (Cluster 2a, migration
    // 20260713120000_account_soft_delete.sql) — this is a coach's attribution
    // on the CLIENT's row, so deleting the coach's account must preserve the
    // client's assignment, not delete it. NULL = the assigning coach no
    // longer has an account.
    assignedBy: uuid("assigned_by").references(() => profiles.id, {
      onDelete: "set null",
    }),
    startDate: text("start_date").notNull(),
    endDate: text("end_date"),
    status: assignmentStatusEnum("status").notNull().default("assigned"),
    // Programme-level defaults copied onto materialised occurrences (D3).
    showInPlan: boolean("show_in_plan").notNull().default(true),
    showInLibrary: boolean("show_in_library").notNull().default(true),
    // PER-112 (design G part 2): 'dated' (default; every pre-existing row)
    // or 'sequence' (no dates: workouts in programme order with Next).
    // start_date is still filled with the assignment date for old readers.
    // Migration: 20261125101831_programme_sequence_mode.sql.
    scheduleMode: text("schedule_mode")
      .$type<ProgramScheduleMode>()
      .notNull()
      .default("dated"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [
    uniqueIndex("program_assignments_live_uq")
      .on(t.programId, t.clientId)
      .where(sql`${t.status} in ('assigned', 'started')`),
    index("program_assignments_client_status_idx").on(t.clientId, t.status),
    index("program_assignments_assigned_by_idx").on(t.assignedBy),
  ],
);

// ─── Goals ────────────────────────────────────────────────────────────────────

export const userGoals = pgTable(
  "user_goals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    goalTypeId: uuid("goal_type_id")
      .notNull()
      .references(() => goalTypes.id, { onDelete: "cascade" }),
    priority: integer("priority").default(1),
    isActive: boolean("is_active").default(true),
    targetDate: text("target_date"),
    notes: text("notes"),
    // M4 / cross-cuts § 2: NULL = self-set; non-NULL = trainer who assigned.
    assignedByUserId: uuid("assigned_by_user_id").references(() => profiles.id),
    // M4: goal-progress extension (nullable; existing goals unaffected).
    targetValue: numeric("target_value"),
    currentValue: numeric("current_value"),
    unit: text("unit"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [
    uniqueIndex("user_goals_user_goal_type_idx").on(t.userId, t.goalTypeId),
    index("user_goals_assigned_by_idx").on(t.assignedByUserId),
  ],
);

// ─── Streaks / Habits / Volume (M4 — 06-progress-goals) ─────────────────────
// cross-cuts § 3. Migration 20260607120100_m4_progress_schema.sql.

export const userStreaks = pgTable(
  "user_streaks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    streakType: streakTypeEnum("streak_type").notNull(),
    sourceGoalId: uuid("source_goal_id").references(() => userGoals.id, {
      onDelete: "cascade",
    }),
    period: text("period").notNull(), // 'daily' | 'weekly' | 'monthly'
    currentCount: integer("current_count").notNull().default(0),
    longestCount: integer("longest_count").notNull().default(0),
    lastPeriodEnd: date("last_period_end").notNull(),
    freezeTokens: integer("freeze_tokens").notNull().default(0),
    status: text("status").notNull().default("active"), // active | broken | paused
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [
    // Partial unique: one goal-driven streak per (user, goal); ad-hoc streaks
    // (source_goal_id IS NULL) are exempt.
    uniqueIndex("user_streaks_user_source_goal_uq")
      .on(t.userId, t.sourceGoalId)
      .where(sql`${t.sourceGoalId} IS NOT NULL`),
    // 18-habit-setup: one collection habit streak per user (source_goal_id
    // NULL is exempt from the index above, so it needs its own guard).
    uniqueIndex("user_streaks_collection_habit_uq")
      .on(t.userId)
      .where(
        sql`${t.streakType} = 'habit_streak' AND ${t.sourceGoalId} IS NULL`,
      ),
    // 20260809120000: one ad-hoc workout streak per user. This also makes the
    // lazy first-session seed safe when two completed-session events race.
    uniqueIndex("user_streaks_workout_singleton_uq")
      .on(t.userId)
      .where(
        sql`${t.streakType} = 'workout_streak' AND ${t.sourceGoalId} IS NULL`,
      ),
    index("user_streaks_user_status").on(t.userId, t.status),
    check(
      "user_streaks_period_chk",
      sql`${t.period} IN ('daily','weekly','monthly')`,
    ),
    check(
      "user_streaks_status_chk",
      sql`${t.status} IN ('active','broken','paused')`,
    ),
  ],
);

export const habitCompletions = pgTable(
  "habit_completions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    goalId: uuid("goal_id")
      .notNull()
      .references(() => userGoals.id, { onDelete: "cascade" }),
    completedAt: timestamp("completed_at", { withTimezone: true }).notNull(),
    // User-local calendar date of completed_at, computed by the writer from
    // profiles.timezone. Uniqueness buckets on this (not a UTC day) so non-UTC
    // users' completions aren't dropped — see migration comment + PR #116.
    localCompletedDate: date("local_completed_date").notNull(),
    value: numeric("value"),
  },
  (t) => [
    // One completion per user / goal / user-local day.
    uniqueIndex("habit_completions_user_goal_local_day_uq").on(
      t.userId,
      t.goalId,
      t.localCompletedDate,
    ),
    index("habit_completions_user_goal_ts").on(
      t.userId,
      t.goalId,
      sql`${t.completedAt} DESC`,
    ),
  ],
);

// ─── Habit Setup (18-habit-setup) ───────────────────────────────────────────
// cross-cuts § 3.7. Migration 20260623120000_habit_setup_schema.sql.

// One row per enabled habit (1:1 with its user_goals row). period +
// completion_rule are server-derived from the category. days_per_week is the
// weekly slack (NULL for Gym). effective_from gates the first week the habit
// counts toward the collection streak; pending_config/pending_from carry a
// deferred edit promoted at the weekly rollover (anti-gaming — an edit never
// changes the in-progress week's bar).
export const habitConfigs = pgTable(
  "habit_configs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    goalId: uuid("goal_id")
      .notNull()
      .references(() => userGoals.id, { onDelete: "cascade" }),
    category: habitCategoryEnum("category").notNull(),
    targetValue: numeric("target_value").notNull(),
    unit: text("unit").notNull(),
    period: text("period").notNull(), // 'daily' | 'weekly'
    completionRule: habitCompletionRuleEnum("completion_rule").notNull(),
    daysPerWeek: integer("days_per_week"), // 1..7 for daily habits; NULL for Gym
    tolerancePct: numeric("tolerance_pct"), // calories leniency; NULL otherwise
    effectiveFrom: date("effective_from").notNull(),
    pendingConfig: jsonb("pending_config").$type<Record<string, unknown>>(),
    pendingFrom: date("pending_from"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("habit_configs_goal_uq").on(t.goalId),
    uniqueIndex("habit_configs_user_cat_uq").on(t.userId, t.category),
    index("habit_configs_user_idx").on(t.userId),
    check("habit_configs_period_chk", sql`${t.period} IN ('daily','weekly')`),
    check(
      "habit_configs_dpw_chk",
      sql`${t.daysPerWeek} IS NULL OR ${t.daysPerWeek} BETWEEN 1 AND 7`,
    ),
    check("habit_configs_target_chk", sql`${t.targetValue} > 0`),
  ],
);

// Planned pause for the habit collection. goal_id NULL = all habits (default;
// scheduled from Home). ≥24h-advance + end-early are handler-enforced.
export const streakHolidays = pgTable(
  "streak_holidays",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    goalId: uuid("goal_id").references(() => userGoals.id, {
      onDelete: "cascade",
    }),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("streak_holidays_user_idx").on(t.userId, t.startDate),
    check("streak_holidays_range_chk", sql`${t.endDate} >= ${t.startDate}`),
  ],
);

export const weeklyVolumePerUser = pgTable(
  "weekly_volume_per_user",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    weekStart: date("week_start").notNull(), // Monday 00:00 user-local
    volumeKg: numeric("volume_kg").notNull().default("0"),
    sessionCount: integer("session_count").notNull().default(0),
    computedAt: timestamp("computed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("weekly_volume_per_user_user_week_uq").on(
      t.userId,
      t.weekStart,
    ),
    index("weekly_volume_per_user_user_week").on(
      t.userId,
      sql`${t.weekStart} DESC`,
    ),
  ],
);

export const volumeByMusclePerUser = pgTable(
  "volume_by_muscle_per_user",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    windowStart: date("window_start").notNull(),
    windowKind: text("window_kind").notNull(), // month|quarter|year|lifetime
    muscleGroup: text("muscle_group").notNull(), // muscle_groups.name (lowercase)
    volumeKg: numeric("volume_kg").notNull().default("0"),
    computedAt: timestamp("computed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("volume_by_muscle_per_user_uq").on(
      t.userId,
      t.windowStart,
      t.windowKind,
      t.muscleGroup,
    ),
    index("volume_by_muscle_per_user_user_window").on(
      t.userId,
      t.windowKind,
      sql`${t.windowStart} DESC`,
    ),
    check(
      "volume_by_muscle_window_kind_chk",
      sql`${t.windowKind} IN ('month','quarter','year','lifetime')`,
    ),
  ],
);

export const aiGoals = pgTable("ai_goals", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  goalType: goalTypeEnum("goal_type").notNull(),
  goalTypeId: uuid("goal_type_id").references(() => goalTypes.id),
  title: text("title").notNull(),
  description: text("description"),
  isAiGenerated: boolean("is_ai_generated").default(false),
  targetMetrics: jsonb("target_metrics").$type<Record<string, unknown>>(),
  targetDate: text("target_date"),
  status: goalStatusEnum("status").default("active"),
  currentProgress: jsonb("current_progress").$type<Record<string, unknown>>(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

// ─── AI Conversations ────────────────────────────────────────────────────────

export const aiConversations = pgTable("ai_conversations", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  role: messageRoleEnum("role").notNull(),
  content: text("content").notNull(),
  context: jsonb("context").$type<Record<string, unknown>>(),
  conversationSessionId: uuid("conversation_session_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

// ─── Health Integration ───────────────────────────────────────────────────────

export const healthSyncConnections = pgTable(
  "health_sync_connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    provider: healthProviderEnum("provider").notNull(),
    status: syncStatusEnum("status").default("connected"),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [
    uniqueIndex("health_sync_connections_user_provider_idx").on(
      t.userId,
      t.provider,
    ),
  ],
);

export const dailyActivityData = pgTable(
  "daily_activity_data",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    activityDate: text("activity_date").notNull(),
    steps: integer("steps"),
    activeMinutes: integer("active_minutes"),
    caloriesBurned: integer("calories_burned"),
    distanceMeters: integer("distance_meters"),
    flightsClimbed: integer("flights_climbed"),
    restingHeartRate: integer("resting_heart_rate"),
    dataSource: healthProviderEnum("data_source"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [
    uniqueIndex("daily_activity_data_user_date_source_idx").on(
      t.userId,
      t.activityDate,
      t.dataSource,
    ),
  ],
);

export const sleepData = pgTable(
  "sleep_data",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    sleepDate: text("sleep_date").notNull(),
    durationMinutes: integer("duration_minutes"),
    qualityScore: integer("quality_score"),
    deepSleepMinutes: integer("deep_sleep_minutes"),
    lightSleepMinutes: integer("light_sleep_minutes"),
    remSleepMinutes: integer("rem_sleep_minutes"),
    awakeMinutes: integer("awake_minutes"),
    sleepStart: timestamp("sleep_start", { withTimezone: true }),
    sleepEnd: timestamp("sleep_end", { withTimezone: true }),
    dataSource: healthProviderEnum("data_source"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [
    uniqueIndex("sleep_data_user_date_source_idx").on(
      t.userId,
      t.sleepDate,
      t.dataSource,
    ),
  ],
);

// ─── Notifications ────────────────────────────────────────────────────────────

export const notifications = pgTable("notifications", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  type: notificationTypeEnum("type").notNull(),
  title: text("title").notNull(),
  message: text("message"),
  // PER-246: which template wrote title and message, and with what values.
  // Null for text without one, and for rows from before
  // 20261223200000_notification_templates.sql.
  templateKey: text("template_key"),
  templateParams: jsonb("params").$type<Record<string, unknown>>(),
  data: jsonb("data").$type<Record<string, unknown>>(),
  isRead: boolean("is_read").default(false),
  readAt: timestamp("read_at", { withTimezone: true }),
  relatedEntityType: text("related_entity_type"),
  relatedEntityId: uuid("related_entity_id"),
  // PER-242: when the user removed it from their list. The row stays, because
  // several senders check for it before they push again.
  dismissedAt: timestamp("dismissed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

// ─── Trainer Invitations ──────────────────────────────────────────────────────

export const trainerInvitations = pgTable(
  "trainer_invitations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    trainerId: uuid("trainer_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    clientEmail: text("client_email").notNull(),
    relationshipReason: text("relationship_reason"),
    status: text("status").default("pending"),
    invitedAt: timestamp("invited_at", { withTimezone: true }).defaultNow(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("trainer_invitations_unique_pending")
      .on(t.trainerId, t.clientEmail)
      .where(sql`status = 'pending'`),
  ],
);

// ─── Trainer Invite Codes ─────────────────────────────────────────────────────

export const trainerInviteCodes = pgTable(
  "trainer_invite_codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    trainerId: uuid("trainer_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    status: text("status").notNull().default("active"),
    usedBy: uuid("used_by").references(() => profiles.id, {
      onDelete: "set null",
    }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    // PER-108: set on a PERSONAL code (one invited client, 7-day expiry).
    // NULL = today's general code, unchanged.
    clientProfileId: uuid("client_profile_id").references(
      (): AnyPgColumn => coachClientProfiles.id,
      { onDelete: "cascade" },
    ),
    // Idempotency-Key of the personal-code issue request (offline contract).
    clientRequestId: text("client_request_id"),
  },
  (t) => [
    uniqueIndex("trainer_invite_codes_code_active_uq")
      .on(t.code)
      .where(sql`status = 'active'`),
    // "At most one active GENERAL code per trainer" — first added in
    // 20260625120000_trainer_invite_codes.sql, predicate loosened by
    // 20261120120000_coaching_relationships_client_profiles.sql so personal
    // codes don't count. Declared here so the Drizzle schema stays in parity
    // with the DB (avoids drizzle-kit flagging it for drop).
    uniqueIndex("trainer_invite_codes_trainer_active_uq")
      .on(t.trainerId)
      .where(sql`status = 'active' AND client_profile_id IS NULL`),
    // One live personal code per invited profile.
    uniqueIndex("trainer_invite_codes_profile_active_uq")
      .on(t.clientProfileId)
      .where(sql`status = 'active'`),
    uniqueIndex("trainer_invite_codes_client_request_uq").on(
      t.trainerId,
      t.clientRequestId,
    ),
  ],
);

// ─── Coaching relationships and client onboarding (PER-108, design A) ────────
// Migration: 20261120120000_coaching_relationships_client_profiles.sql, which
// also carries the CHECK constraints (lengths, status/section/alert_mode
// vocabularies). All four tables are service-role only (RLS on, no policies).

/** The invited client: a profile the coach prepares before they accept. */
export const coachClientProfiles = pgTable(
  "coach_client_profiles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    trainerId: uuid("trainer_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    displayName: text("display_name").notNull(),
    contactEmail: text("contact_email"),
    contactPhone: text("contact_phone"),
    goal: text("goal"),
    privateNotes: text("private_notes"),
    // 'invited' | 'active' | 'cancelled' | 'ended'
    status: text("status").notNull().default("invited"),
    // CASCADE: purging the athlete's account must take the accepted profile
    // (their name, contact details, the coach's notes) with it.
    clientId: uuid("client_id").references(() => profiles.id, {
      onDelete: "cascade",
    }),
    relationshipId: uuid("relationship_id").references(
      (): AnyPgColumn => ptClientRelationships.id,
      { onDelete: "set null" },
    ),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    // Tombstone so `?since=` lists can report deletedIds (offline contract).
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    revision: integer("revision").notNull().default(1),
    clientRequestId: text("client_request_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("coach_client_profiles_client_request_uq").on(
      t.trainerId,
      t.clientRequestId,
    ),
    index("coach_client_profiles_trainer_status_idx").on(t.trainerId, t.status),
    index("coach_client_profiles_relationship_idx").on(t.relationshipId),
  ],
);

export type CoachClientProfile = typeof coachClientProfiles.$inferSelect;

/** What's ready for an invited client before they accept (C11l–r). */
export const coachClientSetupItems = pgTable(
  "coach_client_setup_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => coachClientProfiles.id, { onDelete: "cascade" }),
    // 'starter_form' | 'repeating_form' | 'programme' | 'nutrition_target'
    // | 'meal_plan' | 'resource' | 'welcome_message'
    section: text("section").notNull(),
    refId: uuid("ref_id"),
    config: jsonb("config")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    sortOrder: integer("sort_order").notNull(),
    materialisedAt: timestamp("materialised_at", { withTimezone: true }),
    materialisedRefId: uuid("materialised_ref_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("coach_client_setup_items_ref_uq")
      .on(t.profileId, t.section, t.refId)
      .where(sql`ref_id IS NOT NULL`),
    index("coach_client_setup_items_profile_idx").on(
      t.profileId,
      t.section,
      t.sortOrder,
    ),
  ],
);

export type CoachClientSetupItem = typeof coachClientSetupItems.$inferSelect;

/** Per-relationship coach settings (C3.9). */
export const coachClientSettings = pgTable(
  "coach_client_settings",
  {
    relationshipId: uuid("relationship_id")
      .primaryKey()
      .references(() => ptClientRelationships.id, { onDelete: "cascade" }),
    trainerId: uuid("trainer_id").notNull(),
    clientId: uuid("client_id").notNull(),
    trackTraining: boolean("track_training").notNull().default(false),
    trackCalories: boolean("track_calories").notNull().default(false),
    sessionsPerWeek: smallint("sessions_per_week"),
    features: jsonb("features")
      .$type<Record<string, boolean>>()
      .notNull()
      .default({}),
    // 'default' | 'mute' | 'everything'
    alertMode: text("alert_mode").notNull().default("default"),
    revision: integer("revision").notNull().default(1),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("coach_client_settings_trainer_client_idx").on(
      t.trainerId,
      t.clientId,
    ),
    index("coach_client_settings_client_idx").on(t.clientId),
  ],
);

export type CoachClientSettingsRow = typeof coachClientSettings.$inferSelect;

/** The dated coach declaration (D6b). Append-only. */
export const trainerDeclarations = pgTable(
  "trainer_declarations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    trainerId: uuid("trainer_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    statementVersion: text("statement_version").notNull(),
    statementTextHash: text("statement_text_hash"),
    acceptedAt: timestamp("accepted_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    clientRequestId: text("client_request_id"),
  },
  (t) => [
    uniqueIndex("trainer_declarations_trainer_version_uq").on(
      t.trainerId,
      t.statementVersion,
    ),
    uniqueIndex("trainer_declarations_client_request_uq").on(
      t.trainerId,
      t.clientRequestId,
    ),
  ],
);

// ─── Coach forms (PER-116, design C D1, migration 20261120235941) ────────────

/** A coach's form, or a system template (`trainerId` null + `templateKey`). */
export const coachForms = pgTable(
  "coach_forms",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    trainerId: uuid("trainer_id").references(() => profiles.id, {
      onDelete: "cascade",
    }),
    templateKey: text("template_key"),
    title: text("title").notNull(),
    description: text("description"),
    currentVersionId: uuid("current_version_id"),
    available: boolean("available").notNull().default(true),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    revision: integer("revision").notNull().default(1),
    clientRequestId: text("client_request_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("coach_forms_template_key_uq").on(t.templateKey),
    uniqueIndex("coach_forms_client_request_uq").on(
      t.trainerId,
      t.clientRequestId,
    ),
    index("coach_forms_trainer_updated_idx").on(t.trainerId, t.updatedAt),
  ],
);

export type CoachForm = typeof coachForms.$inferSelect;

/** Immutable question sets (a DB trigger refuses UPDATE). */
export const coachFormVersions = pgTable(
  "coach_form_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    formId: uuid("form_id")
      .notNull()
      .references(() => coachForms.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    questions: jsonb("questions").$type<unknown[]>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("coach_form_versions_form_version_uq").on(t.formId, t.version),
  ],
);

export type CoachFormVersion = typeof coachFormVersions.$inferSelect;

/** The coach's send rule. */
export const coachFormSchedules = pgTable(
  "coach_form_schedules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    trainerId: uuid("trainer_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    formId: uuid("form_id")
      .notNull()
      .references(() => coachForms.id, { onDelete: "cascade" }),
    // 'on_join' | 'once' | 'weekly' | 'daily' | 'on_end'
    trigger: text("trigger").notNull(),
    // 'all_clients' | 'selected'
    audience: text("audience").notNull(),
    weekday: smallint("weekday"),
    timeLocal: time("time_local"),
    dueAfterHours: integer("due_after_hours"),
    reminders: jsonb("reminders")
      .$type<{ afterHours: number }[]>()
      .notNull()
      .default([]),
    // 'active' | 'paused' | 'stopped'
    status: text("status").notNull().default("active"),
    revision: integer("revision").notNull().default(1),
    clientRequestId: text("client_request_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("coach_form_schedules_client_request_uq").on(
      t.trainerId,
      t.clientRequestId,
    ),
    index("coach_form_schedules_trainer_status_idx").on(t.trainerId, t.status),
    index("coach_form_schedules_form_idx").on(t.formId),
  ],
);

export type CoachFormSchedule = typeof coachFormSchedules.$inferSelect;

/** Targets for `selected`, plus a per-client pause, stop or rule (C10j). */
export const coachFormScheduleClients = pgTable(
  "coach_form_schedule_clients",
  {
    scheduleId: uuid("schedule_id")
      .notNull()
      .references(() => coachFormSchedules.id, { onDelete: "cascade" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    relationshipId: uuid("relationship_id")
      .notNull()
      .references(() => ptClientRelationships.id, { onDelete: "cascade" }),
    // 'active' | 'paused' | 'excluded'
    status: text("status").notNull().default("active"),
    override: jsonb("override").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.scheduleId, t.relationshipId] }),
    index("coach_form_schedule_clients_relationship_idx").on(t.relationshipId),
  ],
);

export type CoachFormScheduleClient =
  typeof coachFormScheduleClients.$inferSelect;

/** One per (relationship, form, trigger, period): the generators' anchor. */
export const coachFormRequests = pgTable(
  "coach_form_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    trainerId: uuid("trainer_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    relationshipId: uuid("relationship_id")
      .notNull()
      .references(() => ptClientRelationships.id, { onDelete: "cascade" }),
    formId: uuid("form_id")
      .notNull()
      .references(() => coachForms.id, { onDelete: "cascade" }),
    formVersionId: uuid("form_version_id")
      .notNull()
      .references(() => coachFormVersions.id, { onDelete: "cascade" }),
    scheduleId: uuid("schedule_id").references(() => coachFormSchedules.id, {
      onDelete: "set null",
    }),
    trigger: text("trigger").notNull(),
    periodKey: text("period_key").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
    dueAt: timestamp("due_at", { withTimezone: true }),
    // 'pending' | 'completed' | 'missed' | 'cancelled'
    status: text("status").notNull().default("pending"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    late: boolean("late").notNull().default(false),
    remindersSent: smallint("reminders_sent").notNull().default(0),
    // PER-247: hides it from the athlete's own lists only. Never sent to a
    // coach: to them it's still missed.
    athleteDismissedAt: timestamp("athlete_dismissed_at", {
      withTimezone: true,
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("coach_form_requests_period_uq").on(
      t.relationshipId,
      t.formId,
      t.trigger,
      t.periodKey,
    ),
    index("coach_form_requests_client_status_idx").on(
      t.clientId,
      t.status,
      t.sentAt,
    ),
    index("coach_form_requests_client_updated_idx").on(t.clientId, t.updatedAt),
    index("coach_form_requests_trainer_client_idx").on(
      t.trainerId,
      t.clientId,
      t.sentAt.desc(),
    ),
    index("coach_form_requests_schedule_idx").on(t.scheduleId),
  ],
);

export type CoachFormRequest = typeof coachFormRequests.$inferSelect;

/** The athlete's answers, a snapshot against the request's own version. */
export const coachFormResponses = pgTable(
  "coach_form_responses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => coachFormRequests.id, { onDelete: "cascade" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    answers: jsonb("answers").$type<Record<string, unknown>>().notNull(),
    submittedAt: timestamp("submitted_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewedBy: uuid("reviewed_by").references(() => profiles.id, {
      onDelete: "set null",
    }),
    replyText: text("reply_text"),
    clientRequestId: text("client_request_id"),
  },
  (t) => [
    uniqueIndex("coach_form_responses_request_uq").on(t.requestId),
    uniqueIndex("coach_form_responses_client_request_uq").on(
      t.clientId,
      t.clientRequestId,
    ),
    index("coach_form_responses_client_submitted_idx").on(
      t.clientId,
      t.submittedAt.desc(),
    ),
  ],
);

export type CoachFormResponse = typeof coachFormResponses.$inferSelect;

// ─── Coach events and notification settings (PER-117, design C D4) ──────────
// Migration: 20261123120117_coach_events_notifications.sql.

export const coachEvents = pgTable(
  "coach_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    trainerId: uuid("trainer_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").references(() => profiles.id, {
      onDelete: "cascade",
    }),
    relationshipId: uuid("relationship_id").references(
      () => ptClientRelationships.id,
      { onDelete: "cascade" },
    ),
    kind: text("kind").notNull(),
    entityType: text("entity_type"),
    entityId: uuid("entity_id"),
    payload: jsonb("payload")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    occurredAt: timestamp("occurred_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    readAt: timestamp("read_at", { withTimezone: true }),
    actionedAt: timestamp("actioned_at", { withTimezone: true }),
    /** PER-242: hidden from the Notifications page only. */
    dismissedAt: timestamp("dismissed_at", { withTimezone: true }),
    pushState: text("push_state", {
      enum: ["none", "pending", "held", "sent", "skipped"],
    })
      .notNull()
      .default("none"),
    dedupeKey: text("dedupe_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("coach_events_dedupe_uq").on(t.trainerId, t.dedupeKey),
    index("coach_events_trainer_occurred_idx").on(
      t.trainerId,
      t.occurredAt.desc(),
    ),
    index("coach_events_trainer_client_occurred_idx").on(
      t.trainerId,
      t.clientId,
      t.occurredAt.desc(),
    ),
    index("coach_events_trainer_updated_idx").on(t.trainerId, t.updatedAt),
    index("coach_events_push_due_idx")
      .on(t.pushState, t.occurredAt)
      .where(sql`${t.pushState} in ('pending', 'held')`),
  ],
);

export type CoachEvent = typeof coachEvents.$inferSelect;

export const coachNotificationSettings = pgTable(
  "coach_notification_settings",
  {
    trainerId: uuid("trainer_id")
      .primaryKey()
      .references(() => profiles.id, { onDelete: "cascade" }),
    channels: jsonb("channels")
      .$type<Record<string, string>>()
      .notNull()
      .default({}),
    quietEnabled: boolean("quiet_enabled").notNull().default(false),
    quietFrom: time("quiet_from"),
    quietUntil: time("quiet_until"),
    revision: integer("revision").notNull().default(1),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
);

export type CoachNotificationSettingsRow =
  typeof coachNotificationSettings.$inferSelect;

export const coachSchedulerRuns = pgTable(
  "coach_scheduler_runs",
  {
    job: text("job").notNull(),
    runKey: text("run_key").notNull(),
    ranAt: timestamp("ran_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.job, t.runKey] }),
    index("coach_scheduler_runs_ran_at_idx").on(t.ranAt),
  ],
);

export type TrainerInviteCode = typeof trainerInviteCodes.$inferSelect;
export type NewTrainerInviteCode = typeof trainerInviteCodes.$inferInsert;

// ─── User Devices ────────────────────────────────────────────────────────────

export const userDevices = pgTable(
  "user_devices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    deviceToken: text("device_token").notNull(),
    platform: text("platform").notNull(),
    deviceInfo: jsonb("device_info")
      .$type<Record<string, unknown>>()
      .default({}),
    isActive: boolean("is_active").default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [
    uniqueIndex("user_devices_user_token_idx").on(t.userId, t.deviceToken),
  ],
);

// ─── Subscription Price History ───────────────────────────────────────────────

export const subscriptionPriceHistory = pgTable("subscription_price_history", {
  id: uuid("id").primaryKey().defaultRandom(),
  tierName: text("tier_name")
    .notNull()
    .references(() => subscriptionTiers.tierName, { onDelete: "cascade" }),
  priceMonthlyOld: decimal("price_monthly_old", { precision: 10, scale: 2 }),
  priceMonthlyNew: decimal("price_monthly_new", { precision: 10, scale: 2 }),
  priceYearlyOld: decimal("price_yearly_old", { precision: 10, scale: 2 }),
  priceYearlyNew: decimal("price_yearly_new", { precision: 10, scale: 2 }),
  currency: text("currency").default("GBP"),
  changedBy: uuid("changed_by").references(() => profiles.id),
  changeReason: text("change_reason"),
  changedAt: timestamp("changed_at", { withTimezone: true }).defaultNow(),
});

// ─── Trainer Client Notes ────────────────────────────────────────────────────

export const trainerClientNotes = pgTable(
  "trainer_client_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    trainerId: uuid("trainer_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    noteType: noteTypeEnum("note_type").default("progress"),
    title: text("title").notNull(),
    content: text("content").notNull(),
    isPrivate: boolean("is_private").default(false),
    sessionId: uuid("session_id").references(() => workoutSessions.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
  },
  // Mirrors the real DB (migration 20260117234613): plain per-column indexes and
  // a composite FK to pt_client_relationships — there is NO unique constraint on
  // (trainer_id, client_id), so a coach keeps MANY notes per client. (An earlier
  // schema mirror wrongly declared a uniqueIndex here, which never existed in
  // Supabase; corrected 2026-07-09 with the notes-CRUD work.)
  (t) => [
    index("idx_trainer_client_notes_trainer").on(t.trainerId),
    index("idx_trainer_client_notes_client").on(t.clientId),
    index("idx_trainer_client_notes_type").on(t.noteType),
    index("idx_trainer_client_notes_created").on(t.createdAt.desc()),
  ],
);

// ─── Type Exports ────────────────────────────────────────────────────────────

export type MuscleGroup = typeof muscleGroups.$inferSelect;
export type NewMuscleGroup = typeof muscleGroups.$inferInsert;

export type MuscleCategory = typeof muscleCategories.$inferSelect;
export type NewMuscleCategory = typeof muscleCategories.$inferInsert;

export type EquipmentType = typeof equipmentTypes.$inferSelect;
export type NewEquipmentType = typeof equipmentTypes.$inferInsert;

export type SavedGym = typeof savedGyms.$inferSelect;
export type NewSavedGym = typeof savedGyms.$inferInsert;

export type AccessibilityTag = typeof accessibilityTags.$inferSelect;
export type NewAccessibilityTag = typeof accessibilityTags.$inferInsert;

export type GoalType = typeof goalTypes.$inferSelect;
export type NewGoalType = typeof goalTypes.$inferInsert;

export type Profile = typeof profiles.$inferSelect;
export type NewProfile = typeof profiles.$inferInsert;

export type SubscriptionTier = typeof subscriptionTiers.$inferSelect;
export type NewSubscriptionTier = typeof subscriptionTiers.$inferInsert;

export type UserSubscription = typeof userSubscriptions.$inferSelect;
export type NewUserSubscription = typeof userSubscriptions.$inferInsert;

export type SubscriptionLimit = typeof subscriptionLimits.$inferSelect;
export type NewSubscriptionLimit = typeof subscriptionLimits.$inferInsert;

export type Exercise = typeof exercises.$inferSelect;
export type NewExercise = typeof exercises.$inferInsert;

export type Workout = typeof workouts.$inferSelect;
export type NewWorkout = typeof workouts.$inferInsert;

export type WorkoutExercise = typeof workoutExercises.$inferSelect;
export type NewWorkoutExercise = typeof workoutExercises.$inferInsert;
export type WorkoutExerciseSetTarget =
  typeof workoutExerciseSetTargets.$inferSelect;

export type WorkoutSession = typeof workoutSessions.$inferSelect;
export type NewWorkoutSession = typeof workoutSessions.$inferInsert;

export type SessionExercise = typeof sessionExercises.$inferSelect;
export type NewSessionExercise = typeof sessionExercises.$inferInsert;

export type ExerciseSet = typeof exerciseSets.$inferSelect;
export type NewExerciseSet = typeof exerciseSets.$inferInsert;

export type PersonalRecord = typeof personalRecords.$inferSelect;
export type NewPersonalRecord = typeof personalRecords.$inferInsert;

export type BodyMeasurement = typeof bodyMeasurements.$inferSelect;
export type NewBodyMeasurement = typeof bodyMeasurements.$inferInsert;

export type Achievement = typeof achievements.$inferSelect;
export type NewAchievement = typeof achievements.$inferInsert;

export type UserAchievement = typeof userAchievements.$inferSelect;
export type NewUserAchievement = typeof userAchievements.$inferInsert;

export type Friendship = typeof friendships.$inferSelect;
export type NewFriendship = typeof friendships.$inferInsert;

export type PtClientRelationship = typeof ptClientRelationships.$inferSelect;
export type NewPtClientRelationship = typeof ptClientRelationships.$inferInsert;

export type DataSharingConsent = typeof dataSharingConsents.$inferSelect;
export type NewDataSharingConsent = typeof dataSharingConsents.$inferInsert;

export type TrainerActionAudit = typeof trainerActionsAudit.$inferSelect;
export type NewTrainerActionAudit = typeof trainerActionsAudit.$inferInsert;
export type ClientDataAccessLog = typeof clientDataAccessLog.$inferSelect;
export type NewClientDataAccessLog = typeof clientDataAccessLog.$inferInsert;
export type ClientAiSummary = typeof clientAiSummaries.$inferSelect;
export type NewClientAiSummary = typeof clientAiSummaries.$inferInsert;
export type ActionType = (typeof actionTypeEnum.enumValues)[number];

export type WorkoutAssignment = typeof workoutAssignments.$inferSelect;
export type NewWorkoutAssignment = typeof workoutAssignments.$inferInsert;

export type WorkoutProgram = typeof workoutPrograms.$inferSelect;
export type NewWorkoutProgram = typeof workoutPrograms.$inferInsert;

export type ProgramWorkout = typeof programWorkouts.$inferSelect;
export type NewProgramWorkout = typeof programWorkouts.$inferInsert;

export type ProgramAssignment = typeof programAssignments.$inferSelect;
export type NewProgramAssignment = typeof programAssignments.$inferInsert;

export type UserGoal = typeof userGoals.$inferSelect;
export type NewUserGoal = typeof userGoals.$inferInsert;

export type UserStreak = typeof userStreaks.$inferSelect;
export type NewUserStreak = typeof userStreaks.$inferInsert;

export type HabitCompletion = typeof habitCompletions.$inferSelect;
export type NewHabitCompletion = typeof habitCompletions.$inferInsert;

export type HabitConfig = typeof habitConfigs.$inferSelect;
export type NewHabitConfig = typeof habitConfigs.$inferInsert;

export type StreakHoliday = typeof streakHolidays.$inferSelect;
export type NewStreakHoliday = typeof streakHolidays.$inferInsert;

export type WeeklyVolumePerUser = typeof weeklyVolumePerUser.$inferSelect;
export type NewWeeklyVolumePerUser = typeof weeklyVolumePerUser.$inferInsert;

export type VolumeByMusclePerUser = typeof volumeByMusclePerUser.$inferSelect;
export type NewVolumeByMusclePerUser =
  typeof volumeByMusclePerUser.$inferInsert;

export type AiGoal = typeof aiGoals.$inferSelect;
export type NewAiGoal = typeof aiGoals.$inferInsert;

export type AiConversation = typeof aiConversations.$inferSelect;
export type NewAiConversation = typeof aiConversations.$inferInsert;

export type HealthSyncConnection = typeof healthSyncConnections.$inferSelect;
export type NewHealthSyncConnection = typeof healthSyncConnections.$inferInsert;

export type DailyActivityData = typeof dailyActivityData.$inferSelect;
export type NewDailyActivityData = typeof dailyActivityData.$inferInsert;

export type SleepData = typeof sleepData.$inferSelect;
export type NewSleepData = typeof sleepData.$inferInsert;

export type Notification = typeof notifications.$inferSelect;
export type NewNotification = typeof notifications.$inferInsert;

export type TrainerInvitation = typeof trainerInvitations.$inferSelect;
export type NewTrainerInvitation = typeof trainerInvitations.$inferInsert;

export type UserDevice = typeof userDevices.$inferSelect;
export type NewUserDevice = typeof userDevices.$inferInsert;

export type SubscriptionPriceHistory =
  typeof subscriptionPriceHistory.$inferSelect;
export type NewSubscriptionPriceHistory =
  typeof subscriptionPriceHistory.$inferInsert;

export type TrainerClientNote = typeof trainerClientNotes.$inferSelect;
export type NewTrainerClientNote = typeof trainerClientNotes.$inferInsert;

// ─── M9 (13-nutrition-tracking) — Nutrition (Fuel) Tier-A ───────────────────
// Migration: 20260621120000_m9_nutrition_schema.sql (+ the target-hit enum
// value in 20260621120100_*). FK-dependency order mirrors the migration.

export const foods = pgTable(
  "foods",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    brand: text("brand"),
    // Not globally unique — the OFF/curated catalogue is deduped by the
    // partial unique index below; private user foods may reuse a barcode.
    barcode: text("barcode"),
    kcal: numeric("kcal").notNull(),
    proteinG: numeric("protein_g").notNull(),
    carbsG: numeric("carbs_g").notNull(),
    fatG: numeric("fat_g").notNull(),
    servingSize: numeric("serving_size").notNull(),
    servingUnit: text("serving_unit").notNull(),
    // Real pack serving size (grams), from OFF `serving_quantity`. Macros stay
    // per-100g (serving_size=100); this is a display/scale multiplier for the
    // scan sheet's "Serving" tab so it can mean the real pack (e.g. 220 g) not
    // a flat 100 g. Nullable: OFF often omits it, and pre-existing seeded rows
    // are null (Serving tab falls back to serving_size for those).
    servingQuantity: numeric("serving_quantity"),
    // Mealprint (spec-26 § 2.1) — OFF tag arrays, added by
    // supabase/migrations/20260803120000_foods_mealprint_tags.sql.
    //
    // ⚠ NULL MEANS UNKNOWN, AND UNKNOWN IS NEVER SAFE. `avoidanceFilter`
    // excludes a row with NULL `allergenTags` from every allergen-filtered pool
    // (AC 2.2) — a user food or an AI-recognised food has no OFF tags and must
    // not be offered to someone avoiding peanuts on the strength of its name.
    // Do NOT `.notNull().default([])` these: an empty array means "verified to
    // contain none of the 14 allergens", which is a materially different and
    // far stronger claim than "we don't know".
    allergenTags: text("allergen_tags").array(),
    categoryTags: text("category_tags").array(),
    localeTags: text("locale_tags").array(),
    // PER-246: OFF `ingredients_analysis_tags` ('en:vegan', …). NULL = unknown,
    // which the German market never treats as vegan or vegetarian. Added by
    // supabase/migrations/20261222150000_food_markets.sql.
    ingredientsAnalysisTags: text("ingredients_analysis_tags").array(),
    // External nutrition rows are fail-closed. OFF occasionally publishes kcal
    // and kJ values that contradict each other; those rows remain auditable in
    // the catalogue but cannot be searched, logged, or offered by Mealprint.
    nutritionDataValid: boolean("nutrition_data_valid").notNull().default(true),
    nutritionDataIssue: text("nutrition_data_issue"),
    // 'user' | 'openfoodfacts' | 'ai_recognized'
    source: text("source").notNull().default("user"),
    createdBy: uuid("created_by").references(() => profiles.id),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [
    index("foods_source_idx").on(t.source),
    // Dedup the shareable (OFF/curated) catalogue by barcode without blocking
    // private user foods that reuse one. Seed/delta upserts conflict-target
    // this partial index (PR #124 review — High).
    uniqueIndex("foods_barcode_shareable_uq")
      .on(t.barcode)
      .where(sql`source <> 'user' AND barcode IS NOT NULL`),
    index("foods_barcode_idx").on(t.barcode),
    // Food search: `name ILIKE '%text%'`, three letters or more.
    index("foods_name_trgm_idx").using("gin", t.name.op("gin_trgm_ops")),
    index("foods_created_by_idx")
      .on(t.createdBy)
      .where(sql`${t.createdBy} is not null`),
  ],
);

export const recipes = pgTable(
  "recipes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id),
    name: text("name").notNull(),
    photoUrl: text("photo_url"),
    servings: numeric("servings").notNull().default("1"),
    instructions: text("instructions"),
    // 'manual' | 'url_import' | 'ai_extracted' | 'ai_generated'
    // ⚠ Unconstrained at the DB level — there has never been a CHECK on this
    // column. 'ai_generated' (Mealprint plan-accept, spec-26 Phase 2) therefore
    // needed no migration; do not write an ALTER for a constraint that does not
    // exist. See 20260804120000_mealprint_plans.sql.
    source: text("source").notNull().default("manual"),
    sourceUrl: text("source_url"),
    totalKcal: numeric("total_kcal"), // materialised from ingredients
    totalProteinG: numeric("total_protein_g"),
    totalCarbsG: numeric("total_carbs_g"),
    totalFatG: numeric("total_fat_g"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    // Design D (PER-118) — attribution for a coach → client share or a copy
    // made by Duplicate. ⚠ MIGRATE BEFORE DEPLOY (every recipe SELECT lists
    // them). 20261121000118_meal_plans_coach_assignments.sql.
    sourceRecipeId: uuid("source_recipe_id").references(
      (): AnyPgColumn => recipes.id,
      { onDelete: "set null" },
    ),
    sharedByUserId: uuid("shared_by_user_id").references(() => profiles.id, {
      onDelete: "set null",
    }),
  },
  (t) => [
    index("recipes_user_idx").on(t.userId),
    // FULL unique (42P10): one copy per source per account.
    uniqueIndex("recipes_user_source_recipe_idx").on(
      t.userId,
      t.sourceRecipeId,
    ),
  ],
);

export const recipeIngredients = pgTable(
  "recipe_ingredients",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    recipeId: uuid("recipe_id")
      .notNull()
      .references(() => recipes.id, { onDelete: "cascade" }),
    foodId: uuid("food_id").references(() => foods.id),
    customName: text("custom_name"), // when not linked to a food row
    quantity: numeric("quantity").notNull(),
    unit: text("unit").notNull(),
    sortOrder: integer("sort_order").notNull(),
  },
  (t) => [index("recipe_ingredients_recipe_idx").on(t.recipeId)],
);

export const meals = pgTable(
  "meals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id),
    name: text("name").notNull(),
    photoUrl: text("photo_url"),
    totalKcal: numeric("total_kcal").notNull(),
    totalProteinG: numeric("total_protein_g").notNull(),
    totalCarbsG: numeric("total_carbs_g").notNull(),
    totalFatG: numeric("total_fat_g").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [index("meals_user_idx").on(t.userId)],
);

export const mealItems = pgTable(
  "meal_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    mealId: uuid("meal_id")
      .notNull()
      .references(() => meals.id, { onDelete: "cascade" }),
    foodId: uuid("food_id").references(() => foods.id, {
      onDelete: "set null",
    }),
    recipeId: uuid("recipe_id").references(() => recipes.id, {
      onDelete: "set null",
    }),
    servings: numeric("servings").notNull(),
    sortOrder: integer("sort_order").notNull(),
  },
  (t) => [index("meal_items_meal_idx").on(t.mealId)],
);

// Design D "Your meals" (N1b) — a person's own named meals. See
// supabase/migrations/20261120143109_your_meals_entry_idempotency.sql.
// `logSlot` maps each meal onto the four old slots so older bundles still place
// every entry; `defaultKey` marks the four seeded defaults.
export const userMeals = pgTable(
  "user_meals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    logSlot: text("log_slot").notNull(),
    defaultKey: text("default_key"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    clientRequestId: text("client_request_id"),
  },
  (t) => [
    index("user_meals_user_sort_idx").on(t.userId, t.sortOrder),
    uniqueIndex("user_meals_user_default_key_idx")
      .on(t.userId, t.defaultKey)
      .where(sql`${t.defaultKey} IS NOT NULL`),
    // ⚠ FULL, not partial — see the nutrition_entries twin below.
    uniqueIndex("user_meals_user_client_request_idx").on(
      t.userId,
      t.clientRequestId,
    ),
    check(
      "user_meals_name_len_chk",
      sql`char_length(${t.name}) BETWEEN 1 AND 40`,
    ),
    check(
      "user_meals_log_slot_chk",
      sql`${t.logSlot} IN ('breakfast','lunch','snack','dinner')`,
    ),
  ],
);

export const nutritionEntries = pgTable(
  "nutrition_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id),
    // ON DELETE SET NULL — macros are denormalised below, so deleting the
    // source food/recipe/meal preserves logged history (and never 500s the
    // delete via FK RESTRICT). Review fix (PR #124).
    foodId: uuid("food_id").references(() => foods.id, {
      onDelete: "set null",
    }), // nullable one-off
    recipeId: uuid("recipe_id").references(() => recipes.id, {
      onDelete: "set null",
    }),
    mealId: uuid("meal_id").references(() => meals.id, {
      onDelete: "set null",
    }),
    mealSlot: text("meal_slot").notNull(),
    servings: numeric("servings").notNull(),
    kcal: numeric("kcal").notNull(), // denormalised for fast reads
    proteinG: numeric("protein_g").notNull(),
    carbsG: numeric("carbs_g").notNull(),
    fatG: numeric("fat_g").notNull(),
    loggedAt: timestamp("logged_at", { withTimezone: true }).notNull(),
    // cross-cuts § 1.1 — M8 trainer-on-behalf; NULL = self-logged
    loggedByUserId: uuid("logged_by_user_id").references(() => profiles.id),
    aiEstimated: boolean("ai_estimated").notNull().default(false),
    aiConfidence: numeric("ai_confidence"), // 0..1, populated when ai_estimated (M9.5)
    // Client-supplied label for one-off/AI-estimated entries (no foodId/recipeId/
    // mealId) — stored and returned verbatim, never derived or validated server-side.
    customName: text("custom_name"),
    // Design D (PER-109) — `userMealId` in the API. NULL for entries logged by
    // older bundles; reads group those under the default meal for their slot.
    userMealId: uuid("user_meal_id").references(() => userMeals.id, {
      onDelete: "set null",
    }),
    // Provenance only, no FK (the plan may be deleted; history stays).
    sourcePlanId: uuid("source_plan_id"),
    sourcePlanMealId: uuid("source_plan_meal_id"),
    // `Idempotency-Key` / batch `clientRequestId`. ⚠ MIGRATE BEFORE DEPLOY —
    // declaring these columns puts them in every SELECT on this table.
    clientRequestId: text("client_request_id"),
  },
  (t) => [
    index("nutrition_entries_user_date").on(t.userId, t.loggedAt),
    // ⚠ FULL unique, not partial: Drizzle's onConflict target emits no
    // predicate, so a partial index raises 42P10 on every keyed insert.
    uniqueIndex("nutrition_entries_user_client_request_idx").on(
      t.userId,
      t.clientRequestId,
    ),
    index("nutrition_entries_user_slot_date").on(
      t.userId,
      t.mealSlot,
      t.loggedAt,
    ),
    check(
      "nutrition_entries_meal_slot_chk",
      sql`${t.mealSlot} IN ('breakfast','lunch','snack','dinner')`,
    ),
  ],
);

export const nutritionTargets = pgTable("nutrition_targets", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => profiles.id),
  dailyKcal: numeric("daily_kcal").notNull(),
  proteinG: numeric("protein_g").notNull(),
  carbsG: numeric("carbs_g").notNull(),
  fatG: numeric("fat_g").notNull(),
  waterCups: integer("water_cups").notNull().default(8),
  preset: text("preset").default("custom"),
  // cross-cuts § 1.5 — trainer attribution (M8 writes via the trainer route)
  setByUserId: uuid("set_by_user_id").references(() => profiles.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

/**
 * Design B D1 (PER-114) — append-only history of `nutrition_targets`, written
 * by the `nutrition_targets_record_history` trigger (so old app bundles record
 * it too). Target for a day = the latest row with `effective_at` <= the end of
 * that day in the athlete's time zone. Backfilled rows have `effective_at` =
 * epoch. Created by supabase/migrations/20261121000100_nutrition_target_history.sql.
 */
export const nutritionTargetHistory = pgTable(
  "nutrition_target_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    dailyKcal: numeric("daily_kcal").notNull(),
    proteinG: numeric("protein_g").notNull(),
    carbsG: numeric("carbs_g").notNull(),
    fatG: numeric("fat_g").notNull(),
    setByUserId: uuid("set_by_user_id").references(() => profiles.id, {
      onDelete: "set null",
    }),
    effectiveAt: timestamp("effective_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("nutrition_target_history_user_effective_idx").on(
      t.userId,
      t.effectiveAt.desc(),
    ),
  ],
);

/**
 * Mealprint (spec-26 § 2.2) — one row per user, upsert semantics like
 * `nutritionTargets`. Read by EVERY Mealprint generation, so the live values
 * always govern (AC 1.3); nothing snapshots them except an accepted plan.
 *
 * Created by supabase/migrations/20260803120100_nutrition_preferences.sql, which
 * also carries CHECK constraints on `dietaryPatterns`, `avoidAllergens`,
 * `mealsPerDay` and `effortLevel`. Drizzle cannot express those, so the
 * vocabularies are ALSO validated in `mealprint/preferences/vocabulary.ts` —
 * the handler check names the offending value in a 400, the DB constraint is the
 * backstop that stops an unknown pattern being stored at all. An unknown pattern
 * would be silently ignored by `avoidanceFilter`, i.e. a user who chose "vegan"
 * gets meat.
 */
export const nutritionPreferences = pgTable("nutrition_preferences", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => profiles.id, { onDelete: "cascade" }),
  // NOT NULL DEFAULT '{}' on every array — a nullable exclusion list would give
  // two encodings of "nothing avoided", and a null reaching the filter reads as
  // "no filter", which is the unsafe direction.
  dietaryPatterns: text("dietary_patterns")
    .array()
    .notNull()
    .default(sql`'{}'`),
  avoidAllergens: text("avoid_allergens")
    .array()
    .notNull()
    .default(sql`'{}'`),
  avoidFoods: text("avoid_foods")
    .array()
    .notNull()
    .default(sql`'{}'`),
  likedFoods: text("liked_foods")
    .array()
    .notNull()
    .default(sql`'{}'`),
  mealsPerDay: integer("meals_per_day").notNull().default(4),
  effortLevel: text("effort_level").notNull().default("balanced"),
  locale: text("locale").notNull().default("en-GB"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/**
 * Mealprint (spec-26 AC 7.2) — append-only "hard to find near me" signal. No UI
 * reads it; the user-visible effect of that tap is the
 * `nutritionPreferences.avoidFoods` append. This table exists for the aggregate
 * catalogue-curation backlog, so a lost row is harmless.
 */
export const mealprintIngredientFeedback = pgTable(
  "mealprint_ingredient_feedback",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    // Both nullable, with a DB CHECK requiring at least one: the affordance sits
    // on catalogue ingredients (which have an id) and on AI-composed ones (which
    // may only have a name).
    foodId: uuid("food_id").references(() => foods.id, {
      onDelete: "set null",
    }),
    customName: text("custom_name"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("mealprint_ingredient_feedback_food_idx").on(t.foodId),
    index("mealprint_ingredient_feedback_user_created_idx").on(
      t.userId,
      t.createdAt.desc(),
    ),
  ],
);

/**
 * Mealprint (spec-26) Phase 2 — one row per planned day. A week plan (Phase 3)
 * is seven rows sharing a `groupId`.
 *
 * ⚠ `mealsPerDay`, `effortLevel` and the four targets are SNAPSHOTS taken at
 * accept, not live joins to `nutritionPreferences` / `nutritionTargets`. A user
 * who re-cuts their macros must not retroactively change what an already
 * accepted plan was aiming at — that is what keeps adherence honest.
 *
 * Migration: `20260804120000_mealprint_plans.sql`.
 */
export const mealPlans = pgTable(
  "meal_plans",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    // 'draft' | 'active' | 'archived' (DB CHECK meal_plans_status_known).
    // ⚠ No current path writes 'draft': plan-generate is stateless and returns
    // a payload (design § 3). The state exists for Phase 3's async week
    // generation, which cannot be stateless.
    status: text("status").notNull().default("draft"),
    planDate: date("plan_date").notNull(),
    // NULL for a single day; shared across the seven rows of a week.
    groupId: uuid("group_id"),
    mealsPerDay: integer("meals_per_day").notNull(),
    // 'quick' | 'balanced' | 'high_maintenance' — mirrors
    // `nutritionPreferences.effortLevel`'s vocabulary.
    effortLevel: text("effort_level").notNull(),
    targetKcal: numeric("target_kcal").notNull(),
    targetProteinG: numeric("target_protein_g").notNull(),
    targetCarbsG: numeric("target_carbs_g").notNull(),
    targetFatG: numeric("target_fat_g").notNull(),
    // 'ai' | 'manual' | 'coach'
    source: text("source").notNull().default("ai"),
    // Future coach-authored plans. Deliberately NOT defaulted to userId, so
    // "a coach made this" stays distinguishable from "we do not know".
    createdByUserId: uuid("created_by_user_id").references(() => profiles.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  },
  (t) => [
    // ⚠ The partial unique index (one ACTIVE plan per user per date) is NOT
    // expressible here — Drizzle's uniqueIndex has no WHERE clause in this
    // version, and the constraint lives in the migration as
    // `meal_plans_one_active_per_date`. It is what makes "replace today's plan"
    // safe under a double tap, so a reader must not conclude from this file
    // that two active plans are possible.
    index("meal_plans_user_date_idx").on(t.userId, t.planDate.desc()),
    index("meal_plans_group_idx").on(t.groupId),
  ],
);

/**
 * Mealprint (spec-26) Phase 2 — the meals of one planned day.
 *
 * Macros are denormalised so a meal stays readable after the recipe or saved
 * meal it came from is deleted (both FKs are SET NULL). Same reasoning as
 * `nutritionEntries` storing macros at write time.
 */
export const mealPlanMeals = pgTable(
  "meal_plan_meals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // CASCADE is correct here and only here — a meal has no meaning without
    // its plan.
    planId: uuid("plan_id")
      .notNull()
      .references(() => mealPlans.id, { onDelete: "cascade" }),
    sortOrder: integer("sort_order").notNull(),
    label: text("label").notNull(),
    // ⚠ MUST stay in step with `nutritionEntries.mealSlot`'s vocabulary — the
    // log path copies this value straight onto the entry, so a value legal
    // here and illegal there fails at write time rather than as a 400.
    logSlot: text("log_slot").notNull(),
    // All three backings are nullable and there is deliberately no XOR check:
    // SET NULL means a formerly recipe-backed row legitimately becomes
    // source-less, and the denormalised macros are what keep it readable.
    recipeId: uuid("recipe_id").references(() => recipes.id, {
      onDelete: "set null",
    }),
    mealId: uuid("meal_id").references(() => meals.id, {
      onDelete: "set null",
    }),
    // [{ foodId, servings }] — shape validated in the handler, not the DB.
    items: jsonb("items"),
    kcal: numeric("kcal").notNull(),
    proteinG: numeric("protein_g").notNull(),
    carbsG: numeric("carbs_g").notNull(),
    fatG: numeric("fat_g").notNull(),
    aiReason: text("ai_reason"),
    // 'planned' | 'logged' | 'skipped'
    state: text("state").notNull().default("planned"),
    // ⚠ SET NULL, never CASCADE. Deleting a PLAN cascades to its meals but must
    // never reach the food log, and deleting an ENTRY must unlink rather than
    // delete the planned meal (AC 5.4). A cascade in either direction would let
    // plan tidy-up silently destroy logged nutrition data.
    loggedEntryId: uuid("logged_entry_id").references(
      () => nutritionEntries.id,
      { onDelete: "set null" },
    ),
  },
  (t) => [
    uniqueIndex("meal_plan_meals_plan_order_idx").on(t.planId, t.sortOrder),
    index("meal_plan_meals_entry_idx").on(t.loggedEntryId),
  ],
);

// ─── Design D (PER-118): list meal plans and coach assignments ────────────────
// 20261121000118_meal_plans_coach_assignments.sql. A plan is a named list of
// meals with no dates and no target of its own. The owner reads and writes; an
// assigned client reads only (`NutritionPlanRepository.getReadable`).
export const nutritionPlans = pgTable(
  "nutrition_plans",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    notes: text("notes"),
    // 'manual' | 'mealprint' | 'coach' | 'duplicate' (DB CHECK).
    source: text("source").notNull().default("manual"),
    // Provenance only, no FK.
    sourcePlanId: uuid("source_plan_id"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    revision: integer("revision").notNull().default(1),
    clientRequestId: text("client_request_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("nutrition_plans_owner_client_request_idx").on(
      t.ownerId,
      t.clientRequestId,
    ),
    index("nutrition_plans_owner_updated_idx").on(t.ownerId, t.updatedAt),
  ],
);

export const nutritionPlanMeals = pgTable(
  "nutrition_plan_meals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    planId: uuid("plan_id")
      .notNull()
      .references(() => nutritionPlans.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    logSlot: text("log_slot").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [index("nutrition_plan_meals_plan_idx").on(t.planId, t.sortOrder)],
);

export const nutritionPlanItems = pgTable(
  "nutrition_plan_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    planMealId: uuid("plan_meal_id")
      .notNull()
      .references(() => nutritionPlanMeals.id, { onDelete: "cascade" }),
    // Exactly one of the four is set (DB CHECK). No FKs: deleting a recipe a
    // plan lists must not fail; `displayName` keeps the item readable.
    foodId: uuid("food_id"),
    recipeId: uuid("recipe_id"),
    mealId: uuid("meal_id"),
    custom: jsonb("custom").$type<{
      name: string;
      kcal: number;
      proteinG: number;
      carbsG: number;
      fatG: number;
    }>(),
    displayName: text("display_name").notNull().default(""),
    servings: numeric("servings").notNull(),
    // Computed by the server on write.
    kcal: numeric("kcal").notNull(),
    proteinG: numeric("protein_g").notNull(),
    carbsG: numeric("carbs_g").notNull(),
    fatG: numeric("fat_g").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [index("nutrition_plan_items_meal_idx").on(t.planMealId, t.sortOrder)],
);

export const nutritionPlanAssignments = pgTable(
  "nutrition_plan_assignments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    planId: uuid("plan_id")
      .notNull()
      .references(() => nutritionPlans.id, { onDelete: "cascade" }),
    trainerId: uuid("trainer_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    relationshipId: uuid("relationship_id")
      .notNull()
      .references(() => ptClientRelationships.id, { onDelete: "cascade" }),
    note: text("note"),
    // 'sent' | 'added' | 'dismissed' | 'removed' (DB CHECK).
    status: text("status").notNull().default("sent"),
    seenRevision: integer("seen_revision").notNull().default(0),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
    addedAt: timestamp("added_at", { withTimezone: true }),
    removedAt: timestamp("removed_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    clientRequestId: text("client_request_id"),
    // PER-191 (C3.2b "Sent 2 days ago · not opened"): the client's first
    // open. 20261206120100_meal_plan_assignment_opened_at.sql.
    openedAt: timestamp("opened_at", { withTimezone: true }),
  },
  (t) => [
    // ⚠ The partial unique `nutrition_plan_assignments_live_idx`
    // (plan_id, relationship_id) WHERE status <> 'removed' lives in the
    // migration only; writes use a target-less ON CONFLICT DO NOTHING.
    uniqueIndex("nutrition_plan_assignments_trainer_client_request_idx").on(
      t.trainerId,
      t.clientRequestId,
    ),
    index("nutrition_plan_assignments_client_idx").on(t.clientId, t.updatedAt),
    index("nutrition_plan_assignments_relationship_idx").on(t.relationshipId),
  ],
);

export const shoppingListPlans = pgTable(
  "shopping_list_plans",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    // Exactly one of the two is set (DB CHECK).
    nutritionPlanId: uuid("nutrition_plan_id").references(
      () => nutritionPlans.id,
      { onDelete: "cascade" },
    ),
    mealPlanId: uuid("meal_plan_id").references(() => mealPlans.id, {
      onDelete: "cascade",
    }),
    addedAt: timestamp("added_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("shopping_list_plans_user_nutrition_plan_idx").on(
      t.userId,
      t.nutritionPlanId,
    ),
    uniqueIndex("shopping_list_plans_user_meal_plan_idx").on(
      t.userId,
      t.mealPlanId,
    ),
  ],
);

export const waterLog = pgTable(
  "water_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id),
    cups: integer("cups").notNull(),
    loggedDate: date("logged_date").notNull(),
  },
  (t) => [uniqueIndex("water_log_user_date_uq").on(t.userId, t.loggedDate)],
);

// One row per AI request (cross-cuts § 4.2). Daily ceilings count these rows and
// the monthly budget sums their cost (`ai/aiBudget.ts`).
export const aiUsageLog = pgTable(
  "ai_usage_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id),
    endpoint: text("endpoint").notNull(),
    requestSizeBytes: integer("request_size_bytes"),
    responseSizeBytes: integer("response_size_bytes"),
    ms: integer("ms"),
    // PER-104: what the call really cost. Null on older rows and on calls that
    // failed before the provider reported usage. `inputTokens` counts cached
    // prompt tokens too; `costUsd` prices them at their own rate.
    provider: text("provider"),
    model: text("model"),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    costUsd: numeric("cost_usd", { precision: 12, scale: 8 }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [index("ai_usage_log_user_ts").on(t.userId, t.createdAt)],
);

/**
 * Growth instrumentation (spec-30 / M20-P1) — first-party analytics event log.
 *
 * Append-only funnel store AND the Meta Conversions API outbox: server-derived
 * events land here best-effort, and the `meta-capi-forward` cron forwards rows
 * with `metaForwardedAt IS NULL`. Authoritative DDL:
 * `supabase/migrations/20260812120000_analytics_events.sql`.
 *
 * ⚠ NO PII at rest (spec-30 HC-4): `properties` carries value/currency/audience/
 * tier/store only — never email or name. `userId` is nullable + ON DELETE SET
 * NULL (a lead has no user; account deletion de-identifies, not cascade-wipes).
 *
 * The partial pending index (`… WHERE meta_forwarded_at IS NULL`) is declared
 * here in bare-column form only — Drizzle's `.on()` takes columns, not
 * expressions — so this records the index NAME and rough shape; the migration
 * carries the real partial predicate (same convention as `aiJobs` below).
 */
export const analyticsEvents = pgTable(
  "analytics_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").references(() => profiles.id, {
      onDelete: "set null",
    }),
    eventName: text("event_name").notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    properties: jsonb("properties")
      .notNull()
      .$type<Record<string, unknown>>()
      .default({}),
    source: text("source").notNull().default("server"),
    eventId: text("event_id"),
    metaForwardedAt: timestamp("meta_forwarded_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("analytics_events_name_occurred_idx").on(t.eventName, t.occurredAt),
    index("analytics_events_created_at_idx").on(t.createdAt),
    index("analytics_events_meta_pending_idx").on(t.occurredAt),
    // Partial UNIQUE on (event_name, event_id) — idempotency for at-least-once
    // emit paths. Scoped BY NAME, not on `event_id` alone: one founding checkout
    // reuses a single id for both `checkout_started` and `purchase`, because the
    // browser pixel and the server CAPI copy dedupe at Meta per
    // (event_name, event_id). A global unique on `event_id` made the webhook's
    // `purchase` insert a silent no-op under `ON CONFLICT DO NOTHING`, and the
    // funnel lost every server-side purchase.
    // Recorded name+shape only — the real `WHERE event_id IS NOT NULL` predicate
    // lives in the migration (Drizzle `.on()` takes columns, not expressions).
    uniqueIndex("analytics_events_name_event_id_key").on(
      t.eventName,
      t.eventId,
    ),
  ],
);

export type AnalyticsEventRow = typeof analyticsEvents.$inferSelect;
export type NewAnalyticsEventRow = typeof analyticsEvents.$inferInsert;

/**
 * Shared async-job spine — `specs/_shared/async-jobs/design.md` § 2.
 *
 * Work that outlives the 29 s request ceiling: Loadout programme adaptation
 * (spec-21 Phase 4), Mealprint week plans (spec-26 Phase 3), program import.
 * THIS ROW is the durable state; SQS is only the wake-up, and is treated as
 * at-least-once throughout.
 *
 * Authoritative DDL: `20260802120000_ai_jobs.sql`. Two things this mirror
 * deliberately does not reproduce, both documented there:
 *
 *   - `kind` carries **no** CHECK constraint, unlike every other constrained
 *     text column in this file. The TypeScript kind registry is the authority,
 *     so adding a job kind is not a shared-migration change.
 *   - the partial indexes (`… WHERE status = 'running'`, `… WHERE status IN
 *     (…)`) are declared here in their bare-column form. Drizzle's `.on()`
 *     takes columns, not expressions, so this records the index NAME and rough
 *     shape only — same convention as `saved_gyms_user_name_key` above.
 */
export const aiJobs = pgTable(
  "ai_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // CASCADE, unlike aiUsageLog's bare reference: a job row holds a generated
    // artefact (an adapted programme, a week of meals), so it is user content
    // rather than telemetry. The cascade is also what puts this table inside
    // the existing account-purge sweep without touching that sweep.
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    status: text("status").notNull().default("queued"),
    // Opaque to the spine — only the registered kind interprets these.
    input: jsonb("input").notNull(),
    checkpoint: jsonb("checkpoint"),
    result: jsonb("result"),
    error: jsonb("error"),
    progressDone: integer("progress_done").notNull().default(0),
    progressTotal: integer("progress_total").notNull().default(0),
    // TWO bounds, both enforced inside the claim UPDATE. `attempts` counts
    // CONSECUTIVE STALLS and resets to 0 on any completed step (a time-budget
    // yield is not a failure); `invocations` is the absolute backstop that
    // `attempts` cannot be precisely because it resets. See the migration.
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(3),
    invocations: integer("invocations").notNull().default(0),
    maxInvocations: integer("max_invocations").notNull().default(20),
    clientRequestId: text("client_request_id"),
    heartbeatAt: timestamp("heartbeat_at", { withTimezone: true }),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("ai_jobs_user_created_idx").on(t.userId, t.createdAt.desc()),
    // FULL unique index, deliberately not partial — see the migration for the
    // 42P10 hazard a `WHERE client_request_id IS NOT NULL` predicate creates
    // with Drizzle's `onConflictDoNothing({ target })`. The repository detects
    // a replay by CATCHING this violation, never by a pre-flight SELECT, which
    // would be racy between two concurrent enqueues of the same key.
    uniqueIndex("ai_jobs_user_kind_client_request_idx").on(
      t.userId,
      t.kind,
      t.clientRequestId,
    ),
    // One in-flight job per user per kind — the cost control the read-then-write
    // daily ceiling cannot be, since one unit here is up to ~120 inferences.
    //
    // ⚠ THE PREDICATE IS DECLARED, unlike the bare-column mirrors above, and that
    // exception is deliberate. Those predicates are cosmetic (an expression
    // rendered as a column, same rows); THIS one decides which rows conflict.
    // Dropped, the mirror describes a FULL unique index — one job per kind
    // FOREVER, terminal rows included — so `db:push` / `db:generate` would emit
    // DDL that permanently locks a user out after their first job.
    uniqueIndex("ai_jobs_one_inflight_per_kind_idx")
      .on(t.userId, t.kind)
      .where(sql`${t.status} IN ('queued', 'running')`),
    index("ai_jobs_running_heartbeat_idx").on(t.heartbeatAt),
    index("ai_jobs_terminal_finished_idx").on(t.finishedAt),
    // Backs the queued-stale reaper, which measures from `updated_at` — `queued`
    // means either "never started" or "released by a yield", and only
    // `updated_at` distinguishes them.
    index("ai_jobs_queued_updated_idx").on(t.updatedAt),
  ],
);

export type Food = typeof foods.$inferSelect;
export type NewFood = typeof foods.$inferInsert;
export type Recipe = typeof recipes.$inferSelect;
export type NewRecipe = typeof recipes.$inferInsert;
export type RecipeIngredient = typeof recipeIngredients.$inferSelect;
export type NewRecipeIngredient = typeof recipeIngredients.$inferInsert;
export type Meal = typeof meals.$inferSelect;
export type NewMeal = typeof meals.$inferInsert;
export type MealItem = typeof mealItems.$inferSelect;
export type NewMealItem = typeof mealItems.$inferInsert;
export type NutritionEntry = typeof nutritionEntries.$inferSelect;
export type NewNutritionEntry = typeof nutritionEntries.$inferInsert;
export type UserMeal = typeof userMeals.$inferSelect;
export type NutritionPlan = typeof nutritionPlans.$inferSelect;
export type NutritionPlanMeal = typeof nutritionPlanMeals.$inferSelect;
export type NutritionPlanItem = typeof nutritionPlanItems.$inferSelect;
export type NutritionPlanAssignment =
  typeof nutritionPlanAssignments.$inferSelect;
export type NutritionTarget = typeof nutritionTargets.$inferSelect;
export type NewNutritionTarget = typeof nutritionTargets.$inferInsert;
export type WaterLog = typeof waterLog.$inferSelect;
export type NewWaterLog = typeof waterLog.$inferInsert;
export type AiUsageLog = typeof aiUsageLog.$inferSelect;
export type NewAiUsageLog = typeof aiUsageLog.$inferInsert;
export type AiJob = typeof aiJobs.$inferSelect;
export type NewAiJob = typeof aiJobs.$inferInsert;

// Add missing import for sql
import { sql } from "drizzle-orm";

// ─── FOUNDING-OFFER · referral attribution + founding grants + admin audit ────
// specs/milestones/FOUNDING-OFFER/BACKEND_BRIEF.md § 1. Mirrors
// 20260904120000_founding_offer_referrals.sql (index parity kept here so
// drizzle-kit never flags the partial unique index for drop).

export const referralCodes = pgTable(
  "referral_codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Canonical upper-case `[A-Z0-9]{4,24}` — UNIQUE. */
    code: text("code").notNull().unique(),
    displayCode: text("display_code").notNull(),
    label: text("label").notNull(),
    partnerName: text("partner_name"),
    kind: text("kind").notNull(),
    status: text("status").notNull().default("active"),
    /** `null` = unlimited. */
    maxRedemptions: integer("max_redemptions"),
    redemptionCount: integer("redemption_count").notNull().default(0),
    startsAt: timestamp("starts_at", { withTimezone: true }),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    campaignSlug: text("campaign_slug"),
    notes: text("notes"),
    createdBy: uuid("created_by").references(() => profiles.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check("referral_codes_code_format_ck", sql`${t.code} ~ '^[A-Z0-9]{4,24}$'`),
    check(
      "referral_codes_kind_ck",
      sql`${t.kind} IN ('vendor', 'campaign', 'founding', 'internal')`,
    ),
    check(
      "referral_codes_status_ck",
      sql`${t.status} IN ('active', 'paused', 'archived')`,
    ),
  ],
);

export type ReferralCode = typeof referralCodes.$inferSelect;
export type NewReferralCode = typeof referralCodes.$inferInsert;

export const referralRedemptions = pgTable(
  "referral_redemptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    codeId: uuid("code_id")
      .notNull()
      .references(() => referralCodes.id),
    /** UNIQUE — one attribution per user (BRIEF D5). */
    userId: uuid("user_id")
      .notNull()
      .unique()
      .references(() => profiles.id, { onDelete: "cascade" }),
    source: text("source").notNull(),
    /** Set at first paid conversion; the attribution is immutable afterwards. */
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    replacedCodeId: uuid("replaced_code_id").references(() => referralCodes.id),
    createdBy: uuid("created_by").references(() => profiles.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("referral_redemptions_code_id_idx").on(t.codeId),
    check(
      "referral_redemptions_source_ck",
      sql`${t.source} IN ('app', 'admin', 'web_link')`,
    ),
  ],
);

export type ReferralRedemption = typeof referralRedemptions.$inferSelect;
export type NewReferralRedemption = typeof referralRedemptions.$inferInsert;

export const foundingGrants = pgTable(
  "founding_grants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** NULL while pending or after profile deletion; appliedAt distinguishes them. */
    userId: uuid("user_id").references(() => profiles.id, {
      onDelete: "set null",
    }),
    /** Lower-cased. The key a pending grant is applied on. */
    email: text("email").notNull(),
    tierName: text("tier_name")
      .notNull()
      .references(() => subscriptionTiers.tierName),
    months: integer("months").notNull().default(6),
    grantKind: text("grant_kind").notNull().default("founding"),
    /** Optional contribution in pence; independent from entitlement. */
    amountMinor: integer("amount_minor").notNull().default(0),
    currency: text("currency").notNull().default("GBP"),
    paymentMethod: text("payment_method"),
    paymentReference: text("payment_reference"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    referralCodeId: uuid("referral_code_id").references(() => referralCodes.id),
    subscriptionId: uuid("subscription_id").references(
      () => userSubscriptions.id,
      { onDelete: "set null" },
    ),
    /** Immutable issuer UUID retained even if the administrator is deleted. */
    grantedBy: uuid("granted_by").notNull(),
    invitedAt: timestamp("invited_at", { withTimezone: true }),
    appliedAt: timestamp("applied_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokeReason: text("revoke_reason"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("founding_grants_user_id_idx").on(t.userId),
    // One LIVE founding grant per user — parity with the SQL partial index.
    uniqueIndex("founding_grants_user_active_uq")
      .on(t.userId)
      .where(sql`revoked_at IS NULL AND user_id IS NOT NULL`),
    uniqueIndex("founding_grants_email_pending_uq")
      .on(sql`lower(${t.email})`)
      .where(sql`revoked_at IS NULL AND applied_at IS NULL`),
    index("founding_grants_email_idx").on(sql`lower(${t.email})`),
    check(
      "founding_grants_payment_method_ck",
      sql`${t.paymentMethod} IN ('bank_transfer', 'stripe_link', 'card_in_person', 'stripe_checkout', 'other')`,
    ),
    check(
      "founding_grants_grant_kind_ck",
      sql`${t.grantKind} IN ('founding', 'complimentary')`,
    ),
    check("founding_grants_months_ck", sql`${t.months} BETWEEN 1 AND 120`),
    check(
      "founding_grants_contribution_ck",
      sql`(${t.amountMinor} = 0 AND ${t.paymentMethod} IS NULL AND ${t.paymentReference} IS NULL AND ${t.paidAt} IS NULL) OR (${t.amountMinor} > 0 AND ${t.paymentMethod} IS NOT NULL AND ${t.paidAt} IS NOT NULL)`,
    ),
  ],
);

export type FoundingGrant = typeof foundingGrants.$inferSelect;
export type NewFoundingGrant = typeof foundingGrants.$inferInsert;

export const foundingPoolLimits = pgTable(
  "founding_pool_limits",
  {
    pool: text("pool").primaryKey(),
    cap: integer("cap").notNull(),
    updatedBy: uuid("updated_by"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      "founding_pool_limits_pool_ck",
      sql`${t.pool} IN ('consumer', 'coach')`,
    ),
    check("founding_pool_limits_cap_ck", sql`${t.cap} >= 0`),
  ],
);

export type FoundingPoolLimit = typeof foundingPoolLimits.$inferSelect;

export const adminAuditLog = pgTable(
  "admin_audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorId: uuid("actor_id").notNull(),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id"),
    before: jsonb("before").$type<Record<string, unknown> | null>(),
    after: jsonb("after").$type<Record<string, unknown> | null>(),
    reason: text("reason"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("admin_audit_log_entity_idx").on(t.entityType, t.entityId),
    index("admin_audit_log_created_at_idx").on(t.createdAt),
    uniqueIndex("admin_audit_log_founding_apply_deferred_uq")
      .on(t.action, t.entityId)
      .where(
        sql`action = 'founding_grant.apply_deferred' AND entity_id IS NOT NULL`,
      ),
  ],
);

export type AdminAuditLogEntry = typeof adminAuditLog.$inferSelect;
export type NewAdminAuditLogEntry = typeof adminAuditLog.$inferInsert;

/**
 * A founding purchase in flight (FOUNDING-OFFER BRIEF § 2, 2026-09-05
 * amendment). Mirrors 20260905140000_founding_checkout_sessions.sql.
 *
 * Two things Stripe cannot hold for us: a POOL SEAT while the buyer is on
 * Stripe's page — capacity counts grants, and a grant only exists after
 * payment — and the ATTRIBUTION the webhook needs when it comes back
 * (referral code, campaign slug, Meta click ids, consent).
 *
 * `stripeSessionId` is UNIQUE: webhook delivery is at-least-once, so it is
 * what makes a redelivered completion land on the same row.
 */
export const foundingCheckoutSessions = pgTable(
  "founding_checkout_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    stripeSessionId: text("stripe_session_id").notNull().unique(),
    email: text("email").notNull(),
    /** Immutable checkout owner; deliberately survives account deletion for audit. */
    accountId: uuid("account_id"),
    tierName: text("tier_name")
      .notNull()
      .references(() => subscriptionTiers.tierName),
    months: integer("months").notNull(),
    amountMinor: integer("amount_minor").notNull(),
    currency: text("currency").notNull().default("GBP"),
    referralCode: text("referral_code"),
    campaignSlug: text("campaign_slug"),
    status: text("status").notNull().default("open"),
    /** Mirrors the Session's own expiry; a lapsed hold counts for nothing. */
    holdExpiresAt: timestamp("hold_expires_at", {
      withTimezone: true,
    }).notNull(),
    grantId: uuid("grant_id").references(() => foundingGrants.id, {
      onDelete: "set null",
    }),
    eventId: text("event_id"),
    fbc: text("fbc"),
    fbp: text("fbp"),
    marketingConsent: boolean("marketing_consent").notNull().default(false),
  },
  (t) => [
    index("founding_checkout_sessions_hold_idx").on(
      t.status,
      t.holdExpiresAt,
      t.tierName,
    ),
    index("founding_checkout_sessions_email_idx").on(t.email),
    index("founding_checkout_sessions_account_idx").on(
      t.accountId,
      t.status,
      t.holdExpiresAt,
    ),
    check(
      "founding_checkout_sessions_email_lower_ck",
      sql`${t.email} = lower(${t.email})`,
    ),
    check("founding_checkout_sessions_months_ck", sql`${t.months} IN (6, 12)`),
    check("founding_checkout_sessions_amount_ck", sql`${t.amountMinor} >= 0`),
    check(
      "founding_checkout_sessions_status_ck",
      sql`${t.status} IN ('open', 'completed', 'expired', 'refunded')`,
    ),
    check(
      "founding_checkout_sessions_code_ck",
      sql`${t.referralCode} IS NULL OR ${t.referralCode} ~ '^[A-Z0-9]{4,24}$'`,
    ),
    check(
      "founding_checkout_sessions_campaign_ck",
      sql`${t.campaignSlug} IS NULL OR ${t.campaignSlug} ~ '^[a-z0-9-]{1,32}$'`,
    ),
  ],
);

export type FoundingCheckoutSession =
  typeof foundingCheckoutSessions.$inferSelect;
export type NewFoundingCheckoutSession =
  typeof foundingCheckoutSessions.$inferInsert;

/** Durable refund intent: committed before Stripe, one full-refund operation per grant. */
export const foundingRefunds = pgTable(
  "founding_refunds",
  {
    grantId: uuid("grant_id")
      .primaryKey()
      .references(() => foundingGrants.id),
    refundId: text("refund_id").unique(),
    status: text("status").notNull().default("requested"),
    reason: text("reason").notNull(),
    actorId: uuid("actor_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      "founding_refunds_status_ck",
      sql`${t.status} IN ('requested', 'pending', 'requires_action', 'succeeded', 'failed', 'canceled')`,
    ),
  ],
);
export type FoundingRefund = typeof foundingRefunds.$inferSelect;

/** One-time purchase-email proof, bound to an existing authenticated account. */
export const foundingClaimChallenges = pgTable(
  "founding_claim_challenges",
  {
    id: uuid("id").primaryKey(),
    grantId: uuid("grant_id").references(() => foundingGrants.id, {
      onDelete: "set null",
    }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    accountEmail: text("account_email").notNull(),
    purchaseEmail: text("purchase_email").notNull(),
    otpHash: text("otp_hash"),
    attempts: integer("attempts").notNull().default(0),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (t) => [
    index("founding_claim_challenges_expiry_idx").on(t.expiresAt),
    index("founding_claim_challenges_account_idx").on(t.accountId),
  ],
);
export type FoundingClaimChallenge =
  typeof foundingClaimChallenges.$inferSelect;

// ─── MARKETING-PLANS · admin marketing plans, channels, codes, metrics ───────
// specs/milestones/MARKETING-PLANS/BRIEF.md § WP4. Mirrors
// 20260907120000_marketing_plans.sql. Admin-only: RLS is enabled with no
// policies, so every read and write goes through the core API behind
// adminGuard. `campaign_slug` is deliberately NOT an FK anywhere below — the
// slug map lives in packages/web as code, and printed artwork depends on those
// slugs outliving any row.

export const marketingPlans = pgTable(
  "marketing_plans",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    status: text("status").notNull().default("draft"),
    objective: text("objective"),
    hypothesis: text("hypothesis"),
    decisionRule: text("decision_rule"),
    /** Rails this plan runs, e.g. `['founding_access', 'store_offer']`. */
    offerLanes: text("offer_lanes").array().notNull().default([]),
    budgetCapMinor: integer("budget_cap_minor"),
    currency: text("currency").notNull().default("GBP"),
    startsOn: date("starts_on"),
    endsOn: date("ends_on"),
    /** The brief, pasted as markdown and rendered read-only. ≤ 64 KB. */
    briefMd: text("brief_md"),
    createdBy: uuid("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("marketing_plans_status_idx").on(t.status, t.createdAt),
    check("marketing_plans_slug_ck", sql`${t.slug} ~ '^[a-z0-9-]{3,48}$'`),
    check(
      "marketing_plans_status_ck",
      sql`${t.status} IN ('draft', 'active', 'paused', 'complete')`,
    ),
    check(
      "marketing_plans_budget_ck",
      sql`${t.budgetCapMinor} IS NULL OR ${t.budgetCapMinor} >= 0`,
    ),
    check(
      "marketing_plans_brief_ck",
      sql`${t.briefMd} IS NULL OR length(${t.briefMd}) <= 65536`,
    ),
    check(
      "marketing_plans_dates_ck",
      sql`${t.endsOn} IS NULL OR ${t.startsOn} IS NULL OR ${t.endsOn} >= ${t.startsOn}`,
    ),
  ],
);

export type MarketingPlan = typeof marketingPlans.$inferSelect;
export type NewMarketingPlan = typeof marketingPlans.$inferInsert;

export const marketingPlanChannels = pgTable(
  "marketing_plan_channels",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    planId: uuid("plan_id")
      .notNull()
      .references(() => marketingPlans.id, { onDelete: "cascade" }),
    campaignSlug: text("campaign_slug").notNull(),
    label: text("label").notNull(),
    placement: text("placement"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("marketing_plan_channels_plan_idx").on(t.planId),
    uniqueIndex("marketing_plan_channels_plan_slug_uq").on(
      t.planId,
      t.campaignSlug,
    ),
    check(
      "marketing_plan_channels_slug_ck",
      sql`${t.campaignSlug} ~ '^[a-z0-9-]{1,32}$'`,
    ),
  ],
);

export type MarketingPlanChannel = typeof marketingPlanChannels.$inferSelect;
export type NewMarketingPlanChannel = typeof marketingPlanChannels.$inferInsert;

/**
 * A MIRROR of an offer configured in App Store Connect / the Play Console.
 * Display and edit only — price, cap, expiry and eligibility are set there,
 * nothing in this milestone calls the ASC API, and these rows can drift.
 */
export const marketingPlanStoreOffers = pgTable(
  "marketing_plan_store_offers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    planId: uuid("plan_id")
      .notNull()
      .references(() => marketingPlans.id, { onDelete: "cascade" }),
    platform: text("platform").notNull(),
    code: text("code").notNull(),
    tierName: text("tier_name")
      .notNull()
      .references(() => subscriptionTiers.tierName),
    durationMonths: integer("duration_months").notNull(),
    priceMinor: integer("price_minor").notNull(),
    currency: text("currency").notNull().default("GBP"),
    maxRedemptions: integer("max_redemptions"),
    expiresOn: date("expires_on"),
    campaignSlug: text("campaign_slug"),
    redemptionUrl: text("redemption_url"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("marketing_plan_store_offers_plan_idx").on(t.planId),
    uniqueIndex("marketing_plan_store_offers_plan_code_uq").on(
      t.planId,
      t.platform,
      t.code,
    ),
    check(
      "marketing_plan_store_offers_platform_ck",
      sql`${t.platform} IN ('ios', 'android')`,
    ),
    check(
      "marketing_plan_store_offers_code_ck",
      sql`${t.code} ~ '^[A-Z0-9]{3,64}$'`,
    ),
    check(
      "marketing_plan_store_offers_months_ck",
      sql`${t.durationMonths} IN (1, 2, 3, 6, 12)`,
    ),
    check("marketing_plan_store_offers_price_ck", sql`${t.priceMinor} >= 0`),
    check(
      "marketing_plan_store_offers_max_ck",
      sql`${t.maxRedemptions} IS NULL OR ${t.maxRedemptions} >= 0`,
    ),
    check(
      "marketing_plan_store_offers_slug_ck",
      sql`${t.campaignSlug} IS NULL OR ${t.campaignSlug} ~ '^[a-z0-9-]{1,32}$'`,
    ),
  ],
);

export type MarketingPlanStoreOffer =
  typeof marketingPlanStoreOffers.$inferSelect;
export type NewMarketingPlanStoreOffer =
  typeof marketingPlanStoreOffers.$inferInsert;

/** Existing referral codes linked to a plan. Link only — never creation. */
export const marketingPlanCodes = pgTable(
  "marketing_plan_codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    planId: uuid("plan_id")
      .notNull()
      .references(() => marketingPlans.id, { onDelete: "cascade" }),
    referralCodeId: uuid("referral_code_id")
      .notNull()
      .references(() => referralCodes.id),
    campaignSlug: text("campaign_slug"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("marketing_plan_codes_plan_idx").on(t.planId),
    index("marketing_plan_codes_code_idx").on(t.referralCodeId),
    uniqueIndex("marketing_plan_codes_plan_code_uq").on(
      t.planId,
      t.referralCodeId,
    ),
    check(
      "marketing_plan_codes_slug_ck",
      sql`${t.campaignSlug} IS NULL OR ${t.campaignSlug} ~ '^[a-z0-9-]{1,32}$'`,
    ),
  ],
);

export type MarketingPlanCode = typeof marketingPlanCodes.$inferSelect;
export type NewMarketingPlanCode = typeof marketingPlanCodes.$inferInsert;

/**
 * Off-platform numbers, hand-entered. `campaignSlug` NULL = the whole plan.
 *
 * The upsert key is a UNIQUE INDEX on `(plan_id, COALESCE(campaign_slug, '*'),
 * metric_date)`, not a UNIQUE constraint on the three columns: NULL is
 * distinct from NULL under UNIQUE, so a plain constraint would let every
 * whole-plan row for a date duplicate — the row the weekly form writes most
 * often. Recorded here in bare-column form (Drizzle's `.on()` takes columns,
 * not expressions); the migration carries the real COALESCE expression, the
 * same convention `analyticsEvents` and `aiJobs` use for their partial
 * indexes.
 */
export const marketingPlanMetrics = pgTable(
  "marketing_plan_metrics",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    planId: uuid("plan_id")
      .notNull()
      .references(() => marketingPlans.id, { onDelete: "cascade" }),
    campaignSlug: text("campaign_slug"),
    metricDate: date("metric_date").notNull(),
    spendMinor: integer("spend_minor"),
    impressions: integer("impressions"),
    clicks: integer("clicks"),
    landingViews: integer("landing_views"),
    /** ASC / Play offer-code redemptions, read off their dashboards. */
    storeRedemptions: integer("store_redemptions"),
    notes: text("notes"),
    recordedBy: uuid("recorded_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("marketing_plan_metrics_plan_date_idx").on(t.planId, t.metricDate),
    uniqueIndex("marketing_plan_metrics_upsert_uq").on(
      t.planId,
      t.campaignSlug,
      t.metricDate,
    ),
    check(
      "marketing_plan_metrics_slug_ck",
      sql`${t.campaignSlug} IS NULL OR ${t.campaignSlug} ~ '^[a-z0-9-]{1,32}$'`,
    ),
    check(
      "marketing_plan_metrics_spend_ck",
      sql`${t.spendMinor} IS NULL OR ${t.spendMinor} >= 0`,
    ),
    check(
      "marketing_plan_metrics_impressions_ck",
      sql`${t.impressions} IS NULL OR ${t.impressions} >= 0`,
    ),
    check(
      "marketing_plan_metrics_clicks_ck",
      sql`${t.clicks} IS NULL OR ${t.clicks} >= 0`,
    ),
    check(
      "marketing_plan_metrics_landing_views_ck",
      sql`${t.landingViews} IS NULL OR ${t.landingViews} >= 0`,
    ),
    check(
      "marketing_plan_metrics_redemptions_ck",
      sql`${t.storeRedemptions} IS NULL OR ${t.storeRedemptions} >= 0`,
    ),
  ],
);

export type MarketingPlanMetric = typeof marketingPlanMetrics.$inferSelect;
export type NewMarketingPlanMetric = typeof marketingPlanMetrics.$inferInsert;

// BUSINESS-VOUCHERS: private API-managed records; immutable redemption audit
// intentionally survives deletion of profiles and user_subscriptions.
export const businessVoucherBatches = pgTable(
  "business_voucher_batches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessName: text("business_name").notNull(),
    reference: text("reference"),
    tierName: text("tier_name")
      .notNull()
      .references(() => subscriptionTiers.tierName),
    months: integer("months").notNull(),
    allowedDomains: text("allowed_domains").array().notNull().default([]),
    redeemBy: timestamp("redeem_by", { withTimezone: true }),
    createdBy: uuid("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      "business_voucher_batches_months_check",
      sql`${t.months} BETWEEN 1 AND 120`,
    ),
    check(
      "business_voucher_batches_tier_name_check",
      sql`${t.tierName} <> 'free'`,
    ),
  ],
);
export const businessVouchers = pgTable(
  "business_vouchers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => businessVoucherBatches.id),
    codeHash: text("code_hash").notNull().unique(),
    codeHint: text("code_hint").notNull(),
    employeeEmail: text("employee_email"),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    redeemedAt: timestamp("redeemed_at", { withTimezone: true }),
    accountId: uuid("account_id"),
    accountEmail: text("account_email"),
    eligibilityEmail: text("eligibility_email"),
    subscriptionId: uuid("subscription_id"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("business_vouchers_batch_idx").on(t.batchId),
    uniqueIndex("business_vouchers_employee_uq")
      .on(t.batchId, t.employeeEmail)
      .where(sql`${t.employeeEmail} IS NOT NULL`),
    index("business_vouchers_account_idx")
      .on(t.accountId)
      .where(sql`${t.accountId} IS NOT NULL`),
  ],
);
export const businessVoucherChallenges = pgTable(
  "business_voucher_challenges",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    voucherId: uuid("voucher_id")
      .notNull()
      .references(() => businessVouchers.id),
    accountId: uuid("account_id").notNull(),
    accountEmail: text("account_email").notNull(),
    eligibilityEmail: text("eligibility_email").notNull(),
    otpHash: text("otp_hash"),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    attempts: integer("attempts").notNull().default(0),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("business_voucher_challenges_expiry_idx")
      .on(t.expiresAt)
      .where(sql`${t.completedAt} IS NULL`),
    index("business_voucher_challenges_completed_idx")
      .on(t.completedAt)
      .where(sql`${t.completedAt} IS NOT NULL`),
  ],
);
export const businessVoucherRateLimits = pgTable(
  "business_voucher_rate_limits",
  {
    key: text("key").primaryKey(),
    attempts: integer("attempts").notNull(),
    resetsAt: timestamp("resets_at", { withTimezone: true }).notNull(),
  },
  (t) => [index("business_voucher_rate_limits_expiry_idx").on(t.resetsAt)],
);

// Together backend tables; references retain the existing profile/workout identity.
export * from "./togetherSharedSchema";
export * from "./togetherSchema";
export * from "./socialSchema";
// PER-123 (design I): coach calendar sessions and attendees.
export * from "./coachSessionsSchema";

export * from "./togetherOfflineSchema";
export * from "./togetherSentSchema";
export * from "./exerciseTranslationsSchema";
export * from "./contentTranslationsSchema";
export * from "./translationConsentsSchema";
// PER-164: the oldest app version each platform may still run.
export * from "./appMinimumVersionsSchema";
// PER-121 (design F): progress photos and private media.
export * from "./progressPhotosSchema";
// PER-122 (design I): coach resources library and assignments.
export * from "./coachResourcesSchema";
// PER-120 (design E): coach–client chat channels (Stream).
export * from "./chatSchema";
// PER-156: AI weekly summary generation leases.
export * from "./aiSummaryCacheSchema";
// PER-157: Mealprint result cache (reuse a recent result when nothing changed).
export * from "./mealprintCacheSchema";
// PER-212: what each athlete lets each coach see, per area (canvas C11j).
export * from "./coachDataSharingAreasSchema";
// PER-205: per-plan targets on a coach's plan sent to a client (canvas C3.2a).
export * from "./mealPlanTargetsSchema";
