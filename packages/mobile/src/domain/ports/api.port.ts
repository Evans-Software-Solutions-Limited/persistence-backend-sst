import type {
  ClientWorkout,
  ClientWorkoutError,
  ClientWorkouts,
  FinishedWorkout,
  SaveClientWorkoutInput,
  SavedClientWorkout,
} from "@/domain/models/clientWorkout";
import type { ExerciseHistoryPage } from "@/domain/models/exerciseHistory";
import type { Language } from "@persistence/i18n";
import type { UploadFile } from "@/domain/models/uploadFile";
import type { TogetherCloudApi } from "./togetherCloud.port";
import type { SharingAreas } from "@/domain/models/sharingAreas";
import type { OnePhoneApi } from "./onePhone.port";
import type { TogetherSocialApi } from "./togetherSocial.port";
import type { TogetherOfflineApi } from "./togetherOfflineApi.port";
import type { DashboardPayload } from "@/domain/models/dashboard";
import type {
  BootstrapPayload,
  GetBootstrapParams,
} from "@/domain/models/bootstrap";
import type {
  CreateExerciseInput,
  Exercise,
  ExerciseCategory,
  ExerciseFilters,
} from "@/domain/models/exercise";
import type { ExercisePerformanceSummary } from "@/domain/models/exercisePerformance";
import type {
  Notification,
  NotificationsPage,
} from "@/domain/models/notification";
import type { NotificationPreferences } from "@/domain/models/notification-preferences";
import type {
  CreateLoadoutVariationInput,
  EquipmentScanDraft,
  EquipmentScanInput,
  LoadoutPreview,
  LoadoutPreviewInput,
  SavedGym,
  SavedGymInput,
  SubstitutesQuery,
  SubstitutesResult,
  WorkoutVariationSummary,
} from "@/domain/models/loadout";
import type {
  MealPlan,
  MealprintPreferences,
  MealSuggestInput,
  MealSuggestResult,
  PlanAcceptInput,
  PlanGenerateInput,
  PlanGenerateResult,
  PlanMealLogResult,
  PlanPatchInput,
  PlanReplaceInput,
  PlanSwapInput,
  PlanSwapResult,
  SetMealprintPreferencesInput,
  SupportedLocale,
  RecentMealprint,
  RecentMealprintKind,
} from "@/domain/models/mealprint";
import type { ProfilePageData } from "@/domain/models/profilePage";
import type {
  EmailAnswerInput,
  EmailUpdatesView,
} from "@/domain/models/emailUpdates";
import type {
  AnalyticsEventInput,
  OnboardingState,
  OnboardingUpdateInput,
} from "@/domain/models/onboarding";
import type {
  ReferenceEntry,
  ReferenceListKind,
} from "@/domain/models/reference-list";
import type { ShoppingList } from "@/domain/models/shoppingList";
import type { RecentSetEntry } from "@/domain/ports/storage.port";
import type {
  BillingCycle,
  CancelSubscriptionResult,
  CreateSubscriptionResult,
  MySubscription,
  SubscriptionTier,
  SubscriptionTierName,
} from "@/domain/models/subscription";
import type {
  CreateWorkoutInput as CreateWorkoutDomainInput,
  UpdateWorkoutInput as UpdateWorkoutDomainInput,
  Workout,
  WorkoutHistory,
  WorkoutListType,
  WorkoutQuota,
} from "@/domain/models/workout";
import type { InvitePreview, MyCoaching } from "@/domain/models/myCoaching";
import type {
  AthleteFormRequests,
  FormAnswerUpload,
  FormResponseSubmit,
  AthleteFormHistory,
  MediaView,
} from "@/domain/models/athleteForms";
import type {
  ClientProfileDetail,
  ClientProfileList,
  ClientSettings,
  CoachDeclarationStatus,
  IssuedInvite,
  SetupMealPlan,
  SetupResource,
} from "@/domain/models/coachClientProfiles";
import type {
  ChatChannel,
  ChatToken,
  ChatTranslationAnswer,
} from "@/domain/models/chat";
import type { Result, ApiError } from "@/shared/errors";
import type { ReferralsPort } from "@/domain/ports/referrals.port";
import type { CoachPractice } from "@/domain/models/coachPractice";
import type {
  TranslationConsent,
  TranslationConsentChoice,
  TranslationConsentSource,
} from "@/domain/models/translationConsent";
import type { PaginatedResult, PaginationParams } from "@/shared/types";
import type { PersonalRecord } from "@/domain/models/record";
import type { Achievement } from "@/domain/models/achievement";
import type { HabitCompletion } from "@/domain/models/habit-completion";
import type { Streak } from "@/domain/models/streak";
import type {
  ActiveProgramme,
  HomePayload,
  Rings,
  WeeklyVolume,
  VolumeStats,
  BodyTrendPoint,
} from "@/domain/models/progress";
import type { CoachOverview } from "@/domain/models/coachOverview";
import type {
  CoachCalorieAdherence,
  CoachClientMealPlans,
  CoachRecipeShare,
} from "@/domain/models/coachMealPlans";
import type {
  AiSummaryModule,
  ClientDetail,
  ClientDetailNote,
} from "@/domain/models/clientDetail";
import type { TrainerClient } from "@/domain/models/trainerClient";
import type {
  ClientRelationshipStatus,
  ClientTrainerRelationship,
  RelationshipResponseAction,
  RelationshipResponseResult,
  RespondToClientRequestResult,
} from "@/domain/models/clientRelationship";
import type { TrainerInvitation } from "@/domain/models/trainerInvitation";
import type {
  AcceptInviteCodeApiError,
  AcceptInviteCodeResult,
  TrainerInviteCode,
} from "@/domain/models/trainerInviteCode";
import type {
  AssignProgramInput,
  AssignProgramToMeInput,
  AssignWorkoutInput,
  AthleteProgramDetail,
  CreateProgramInput,
  ProgramAssignmentRow,
  ProgramDetail,
  ProgramSummary,
  UpdateProgramInput,
} from "@/domain/models/program";
import type {
  RemoteHistoryDay,
  RemoteHistoryMonth,
  RemoteMuscleVolume,
  RemoteRecap,
} from "@/domain/models/trainingReads";
import type {
  AiEstimate,
  CreateFoodInput,
  CreateMealInput,
  CreateRecipeInput,
  EditEntryInput,
  EstimatedRecipeMacros,
  EstimateFromPhotoInput,
  EstimateFromTextInput,
  EstimateRecipeInput,
  ExtractedRecipe,
  ExtractRecipePhotoInput,
  Food,
  FuelToday,
  ImportedRecipe,
  LogEntryInput,
  Meal,
  NutritionEntry,
  NutritionTarget,
  Recipe,
  ResolveIngredientInput,
  SetTargetsInput,
  WaterToday,
} from "@/domain/models/nutrition";
import type {
  NutritionPlan,
  NutritionPlansResponse,
  PlansShoppingList,
} from "@/domain/models/nutritionPlans";
import type { UserMealsResponse } from "@/domain/models/userMeals";
import type {
  ClientForm,
  CoachFormStats,
  CoachFormsLibrary,
  FormResponsesPage,
  FormSchedule,
} from "@/domain/models/coachForms";
import type {
  CreatedProgressPhotoSet,
  CreateProgressPhotoSetInput,
  ProgressPhotoSet,
  ProgressPhotosResponse,
  ProgressPhotoUpload,
} from "@/domain/models/progressPhotos";
import type {
  AssignRefusal,
  AssignResultData,
  AthleteResource,
  ClientResource,
  CoachResource,
  NewResourceInput,
  ResourceMediaUpload,
  ResourceSaveError,
  ResourceShares,
} from "@/domain/models/coachResources";
import type {
  CoachPhotosApiError,
  CoachProgressPhotos,
} from "@/domain/models/coachProgressPhotos";
import type {
  CoachFeedPage,
  CoachNotificationSettings,
  CoachNotificationSettingsInput,
  CoachTodayPayload,
} from "@/domain/models/coachNotifications";
import type { CoachTrainingReview } from "@/domain/models/coachTrainingReview";
import type {
  CoachCalendarRange,
  CoachSession,
  CoachSessionPatch,
  CoachSessionWrite,
  MyCoachSessions,
  NewCoachSession,
  SessionScope,
} from "@/domain/models/coachCalendar";
import type {
  CoachClientChanges,
  CoachClientTrainingWeek,
} from "@/domain/models/coachClientSections";
import type { CoachWeeklySummary } from "@/domain/models/coachWeeklySummary";
import type { CoachClientNotesTimeline } from "@/domain/models/coachClientNotes";
import type { CoachClientHabits } from "@/domain/models/coachClientHabits";

/**
 * Port for remote SST API operations.
 * Implementations: SSTApiAdapter (prod), InMemoryApiAdapter (test).
 *
 * Methods are added per-feature milestone. This initial definition
 * covers the foundation endpoints.
 */
export interface ApiPort extends ReferralsPort {
  /** Optional until all environments support offline Together provisioning. */
  togetherOffline?: TogetherOfflineApi;
  togetherCloud?: TogetherCloudApi;
  togetherSocial?: TogetherSocialApi;
  onePhone?: OnePhoneApi;
  /** Health check */
  healthCheck(): Promise<Result<{ status: string }, ApiError>>;

  // -- Profile --
  getProfile(): Promise<Result<ApiProfile, ApiError>>;
  updateProfile(
    data: Partial<ApiProfile>,
  ): Promise<Result<ApiProfile, ApiError>>;

  /**
   * M6: fetch the Profile-tab aggregation payload in a single round trip.
   *
   * Single-envelope response (`{ data: ProfilePageData }`) — adapter
   * unwraps once. No reference-list UUID translation required.
   *
   * Spec: specs/milestones/M6-profile/BACKEND_BRIEF.md
   */
  getProfilePage(): Promise<Result<ProfilePageData, ApiError>>;

  /**
   * M6 PR-3: upload a new avatar via multipart POST. The mobile flow
   * resizes the source image client-side (expo-image-manipulator) to
   * 512×512 JPEG before calling this — server validates content-type
   * (image/jpeg|png|webp) and 5MB cap but does not re-encode. Returns
   * the canonical public S3 URL on success.
   */
  uploadAvatar(
    input: UploadAvatarInput,
  ): Promise<Result<{ avatarUrl: string }, ApiError>>;

  /**
   * M6 PR-3: remove the user's avatar — deletes the S3 object and
   * nulls `profiles.avatar_url`. Idempotent: succeeds whether the
   * object exists in S3 or not.
   */
  deleteAvatar(): Promise<Result<{ avatarUrl: null }, ApiError>>;

  /**
   * App Store Guideline 5.1.1(v): schedule the caller's account for
   * deletion. Cluster 2b revised this from an immediate cascade-purge to a
   * 30-day soft-delete grace period — the backend flags the account
   * (`deletedAt` / `purgeAfter`) rather than deleting it outright, and a
   * background job purges accounts past `purgeAfter`. The caller is still
   * signed out locally on success (mirrors the old contract); signing back
   * in within the grace window routes through the `restore-account` gate
   * (see `AuthGate`, `app/_layout.tsx`) instead of the normal tabs.
   * Idempotent. See specs/08-profile-settings § Revised 2026-06-28
   * (STORY-011) and the Cluster 2b account-deletion soft-delete brief.
   */
  deleteAccount(): Promise<
    Result<{ softDeleted: true; purgeAfter: string }, ApiError>
  >;

  /**
   * Cluster 2b (account-deletion soft-delete): cancel a pending deletion
   * for the authenticated caller (`POST /account/restore`). Only valid
   * while the account is soft-deleted — the backend returns 409 otherwise
   * (`err.status === 409`), which the `RestoreAccountContainer` treats as
   * "nothing to restore" rather than a hard failure. On success, callers
   * must refresh the cached profile page (`useProfilePage().refresh()`) so
   * `deletedAt` clears and `AuthGate` stops redirecting to the restore
   * screen.
   */
  restoreAccount(): Promise<Result<{ restored: true }, ApiError>>;

  // -- Email updates (PER-266) --
  /** The signed-in account's own answer about marketing email. */
  getEmailUpdates(): Promise<Result<EmailUpdatesView, ApiError>>;
  setEmailUpdates(
    input: EmailAnswerInput,
  ): Promise<Result<EmailUpdatesView, ApiError>>;

  // -- Onboarding --
  getOnboarding(): Promise<Result<OnboardingState | null, ApiError>>;
  updateOnboarding(
    input: OnboardingUpdateInput,
  ): Promise<Result<OnboardingState, ApiError>>;
  trackAnalyticsEvent(
    input: AnalyticsEventInput,
  ): Promise<Result<void, ApiError>>;

  // -- Workouts (M2) --
  /**
   * Fetch a workouts list slice for one of the three section types
   * (mine / assigned / default). The double-envelope response carries
   * pagination metadata and (for `type=mine` only) a `quota` block.
   *
   * Spec: specs/04-workout-management/design.md § API Contract > GET /workouts
   */
  getWorkouts(
    params?: GetWorkoutsParams,
  ): Promise<Result<GetWorkoutsResult, ApiError>>;
  getWorkout(id: string): Promise<Result<Workout, ApiError>>;
  /**
   * Per-workout completed-session history for the calling user, feeding the
   * detail hero's history block. `GET /workouts/:id/history` (canRead-gated,
   * user-scoped). Online-direct; the detail container caches the result.
   */
  getWorkoutHistory(id: string): Promise<Result<WorkoutHistory, ApiError>>;
  createWorkout(
    data: CreateWorkoutDomainInput,
  ): Promise<Result<Workout, ApiError>>;
  updateWorkout(
    id: string,
    data: UpdateWorkoutDomainInput,
  ): Promise<Result<Workout, ApiError>>;
  deleteWorkout(id: string): Promise<Result<void, ApiError>>;

  // -- Sessions --
  getSessions(
    params?: PaginationParams & { status?: ApiSession["status"] },
  ): Promise<Result<ApiSession[], ApiError>>;
  getSession(
    id: string,
    options?: { summary?: boolean },
  ): Promise<Result<ApiSession, ApiError>>;
  createSession(
    data: CreateSessionInput,
  ): Promise<Result<ApiSession, ApiError>>;
  updateSession(
    id: string,
    data: UpdateSessionInput,
  ): Promise<Result<ApiSession, ApiError>>;
  deleteSession(id: string): Promise<Result<void, ApiError>>;
  /**
   * The user's most-recent weight+reps for every (exercise, setNumber) they
   * have completed — the server-side source for the local "Previous" hint
   * cache. `GET /sessions/recent-sets` (user-scoped). Lets a fresh install
   * (new phone / App Store install after TestFlight / reinstall) hydrate its
   * empty `recent_sets` cache so previous-set hints appear without re-logging
   * every lift. Together optionally supplies relevant exercises and the
   * original workout start; its refresh merges without replacing newer local
   * entries. Unfiltered bootstrap hydration still runs only for an empty cache.
   */
  getRecentSets(params?: {
    exerciseIds: readonly string[];
    before: string;
  }): Promise<Result<RecentSetEntry[], ApiError>>;

  /**
   * M3: app-launch resume detection. Returns the user's most recent
   * `in_progress` session (if any) — used to populate the
   * `<ResumePrompt>` overlay on app launch ("Continue Push Day?").
   * Returns `null` (Result.ok) when the user has no active session;
   * Result.err only on transport / auth failures.
   *
   * Wraps `GET /sessions?status=in_progress&limit=1`.
   */
  getActiveSession(): Promise<Result<ApiSession | null, ApiError>>;

  /**
   * M3: bulk-record a completed (or cancelled) session in one
   * atomic server-side transaction. The active-session flush path —
   * mobile keeps the active session in local state, then on Finish
   * builds the full `RecordSessionInput` payload and POSTs once via
   * this method.
   *
   * Backend writes session row + every exercise + every set + runs
   * PR detection in one Postgres transaction. Returns the canonical
   * session with server-assigned UUIDs so the mobile sync worker can
   * swap its `local-…` ids for the real ones.
   *
   * Mirrors the legacy `persistence-mobile` repo's `recordWorkout`
   * mutation. Wraps `POST /sessions/record`.
   *
   * NOT idempotent on retry: calling this twice for the same mobile-
   * side session writes two DB sessions. The sync worker is
   * responsible for not retrying past success — typically by
   * checking the queue entry's `committedAt` / response cache before
   * re-firing.
   *
   * Spec: specs/milestones/M3-active-session/BACKEND_BRIEF.md § 7.
   */
  recordSession(
    payload: RecordSessionInput,
  ): Promise<Result<RecordedApiSession, ApiError>>;

  /**
   * M3: create a session_exercise row. Used by the sync queue when
   * flushing a completed session — once the parent session is created
   * server-side, each child exercise is POSTed via this method,
   * carrying the M3 substitution fields (`supersetGroup`,
   * `isSubstituted`, `originalExerciseId`).
   *
   * Mobile DELETE on session_exercise is unused in M3 (substitution
   * flow creates a new row rather than deleting the old one — the old
   * row stays with `isSubstituted: true` to preserve its sets).
   */
  createSessionExercise(
    sessionId: string,
    data: CreateSessionExerciseInput,
  ): Promise<Result<ApiSessionExercise, ApiError>>;

  /**
   * M3: list the user's PRs, optionally filtered by exercise and / or
   * record type. Mobile uses this for (a) quick-fill suggestions
   * during set logging, (b) populating the local cache that the
   * Summary screen's predictive PR detection reads, (c) M4's PR
   * carousel.
   */
  getPersonalRecords(
    params?: GetPersonalRecordsParams,
  ): Promise<Result<ApiPersonalRecord[], ApiError>>;

  /**
   * Seed the adapter's in-memory id→label + name→id reference-list
   * lookups from a previously-cached set of entries (typically loaded
   * from StoragePort at app start). Normally the adapter populates
   * these maps lazily inside `getReferenceList`; this lets a caller
   * prime them without hitting the network so that `getExercises`
   * responses can be enriched with muscle / equipment labels even on
   * cold cache + second-launch paths where no reference-list fetch
   * fires. Safe to call repeatedly; replaces the existing entries.
   */
  hydrateReferenceLabels(
    kind: ReferenceListKind,
    entries: readonly ReferenceEntry[],
  ): void;

  /**
   * Apply the adapter's cached reference-list lookups to an Exercise,
   * stamping `primaryMuscleGroupLabels` / `secondaryMuscleGroupLabels` /
   * `equipmentLabels`. Pure — does not touch storage or network. Safe
   * no-op if the lookups aren't hydrated yet (labels come back empty).
   */
  enrichExerciseLabels(exercise: Exercise): Exercise;

  // -- Exercises --
  /** `language` defaults to the one on screen, as for the two reads below. */
  getExercises(
    filters?: ExerciseFilters,
    offset?: number,
    limit?: number,
    language?: Language,
  ): Promise<Result<PaginatedResult<Exercise>, ApiError>>;
  /**
   * Full-text + trigram search via the backend `/exercises/search`
   * endpoint. Returns ranked results ordered by combined `ts_rank` +
   * `word_similarity` score, scoped to the caller's visible exercise
   * set (system + own customs + connected-PT customs; system-only when
   * unauthenticated).
   *
   * `q` must be at least 2 chars after trim — the backend returns 400
   * otherwise. Callers should guard before calling.
   *
   * `filters` (category / equipment / muscles / difficulty / createdBy)
   * AND-combine with the FTS predicate server-side, so ranking happens
   * within the filtered set. Without this, a search-plus-category-filter
   * combo silently drops matches ranked at position 101+. The `search`
   * field on `filters` is ignored — the explicit `q` argument is
   * authoritative.
   *
   * Returns labels-enriched Exercise entries (same shape as
   * `getExercises`). The adapter applies `enrichExerciseLabels` so
   * containers can render chips without re-stamping.
   *
   * Spec: specs/03-exercise-library/POSTGRES_FTS_INVESTIGATION.md.
   */
  searchExercises(
    q: string,
    filters?: ExerciseFilters,
    offset?: number,
    limit?: number,
  ): Promise<Result<PaginatedResult<Exercise>, ApiError>>;
  getExercise(id: string): Promise<Result<Exercise, ApiError>>;
  /** Current user's aggregated performance metrics for one exercise. */
  getExercisePerformanceSummary(
    exerciseId: string,
  ): Promise<Result<ExercisePerformanceSummary | null, ApiError>>;
  /** Current user's past workouts with one exercise, newest first. */
  getExerciseHistory(
    exerciseId: string,
    cursor?: string,
  ): Promise<Result<ExerciseHistoryPage, ApiError>>;
  createExercise(
    data: CreateExerciseInput,
  ): Promise<Result<Exercise, ApiError>>;
  updateExercise(
    id: string,
    data: Partial<CreateExerciseInput>,
  ): Promise<Result<Exercise, ApiError>>;
  deleteExercise(id: string): Promise<Result<void, ApiError>>;

  /**
   * Fetch a reference-list catalog (muscle groups / equipment / categories)
   * from the backend. Returns `ReferenceEntry[]` — the ApiPort does NOT
   * hold onto the list; the StoragePort caches it separately.
   *
   * Spec: design.md § Reference-List Cache > Port extensions · AC 7.10
   */
  getReferenceList(
    kind: ReferenceListKind,
  ): Promise<Result<ReferenceEntry[], ApiError>>;

  // -- Sets --
  createSet(
    sessionId: string,
    exerciseId: string,
    data: CreateSetInput,
  ): Promise<Result<ApiExerciseSet, ApiError>>;
  updateSet(
    sessionId: string,
    exerciseId: string,
    setId: string,
    data: UpdateSetInput,
  ): Promise<Result<ApiExerciseSet, ApiError>>;
  deleteSet(
    sessionId: string,
    exerciseId: string,
    setId: string,
  ): Promise<Result<void, ApiError>>;

  /**
   * Fetch the Home-tab dashboard aggregation payload (M1).
   *
   * Single-envelope response (`{ data: DashboardPayload }`) — adapter
   * unwraps once. No UUID-typed fields on the payload, so no
   * reference-list enrichment is required.
   *
   * Spec: specs/06-progress-goals/design.md § Dashboard backend contract (M1)
   *       specs/06-progress-goals/requirements.md STORY-005 AC 5.8, STORY-007 AC 7.1
   */
  getDashboard(): Promise<Result<DashboardPayload, ApiError>>;

  // -- Subscriptions (M7 / M10) --
  /**
   * M10: fetch the active subscription-tier catalog. Public read — no
   * auth required (the auth-flow Selection screen renders pre-sign-in).
   *
   * Returns rows in `price_monthly ASC` order, filtered `is_active = true`.
   * Adapter parses the wire's decimal-string prices to numbers.
   *
   * Wraps `GET /subscription-tiers`. Spec: design.md § Backend endpoints.
   */
  getSubscriptionTiers(): Promise<Result<SubscriptionTier[], ApiError>>;

  /**
   * M10: fetch the current user's subscription joined with tier metadata
   * + profile role + trial-eligibility flags.
   *
   * When the user has no `user_subscriptions` row, the backend synthesises
   * a `free`-tier shape so the mobile UI never has to handle a null sub
   * specially (AC 5.4).
   *
   * Wraps `GET /subscriptions/me`. Auth required. Spec: design.md §
   * Backend endpoints.
   */
  getMySubscription(): Promise<Result<MySubscription, ApiError>>;

  /**
   * Force a server-side reconciliation of the caller's RevenueCat customer
   * (re-fetch RevenueCat REST + upsert `user_subscriptions`) and return the
   * refreshed subscription in the SAME shape as `getMySubscription`.
   *
   * The RevenueCat→backend webhook that normally keeps `user_subscriptions`
   * current is async, so a just-completed purchase or restore can leave the
   * DB reporting `free` for a window after RevenueCat/Apple already granted
   * the entitlement. Call this to make the DB deterministically reflect the
   * entitlement on demand — used by the iOS purchase flow to confirm the
   * entitlement server-side before showing the "Activated!" screen, rather
   * than trusting the on-device RevenueCat snapshot alone.
   *
   * Wraps `POST /subscriptions/sync`. Auth required, no request body.
   * Errors: `502` (`subscription_sync_failed`) when RevenueCat REST is
   * unreachable; 500/404 otherwise — all surface as a generic `ApiError`
   * via `mapHttpErrorToApiError`.
   */
  syncSubscription(): Promise<Result<MySubscription, ApiError>>;

  /**
   * Create a Stripe subscription. Folds five flows on the backend (new
   * sub / reinstate / upgrade / downgrade / cycle-change / 3DS), but the
   * mobile contract is a single call — the backend's dispatch precedence
   * decides which path to take based on the authenticated user's most-
   * recent `user_subscriptions` row.
   *
   * M10 extends the M7 contract:
   * - `paymentMethodId` is OPTIONAL on the input. When absent, the
   *   backend requires an existing active subscription (change-of-tier
   *   reuses the customer's default payment method on file). 422 otherwise.
   * - Response carries discriminator fields (`changeType`, `scheduled`,
   *   `effectiveAt`, `isTrial`) so the UI picks the right success-alert
   *   wording without inspecting domain state.
   *
   * Returns the local `subscriptionId` (UUID) + Stripe sub id, plus
   * `requiresAction` as a discriminator. When `requiresAction` is true,
   * mobile presents the `clientSecret` to Stripe's SDK to complete the
   * 3DS challenge; the eventual webhook commits payment_status server-
   * side. When false, `paymentStatus` already reflects the final state.
   *
   * Wraps `POST /subscriptions`. Spec: design.md § POST /subscriptions —
   * extended.
   */
  createSubscription(
    input: CreateSubscriptionInput,
  ): Promise<Result<CreateSubscriptionResult, ApiError>>;

  /**
   * Cancel a subscription either at the end of the billing period
   * (default) or immediately. `subscriptionId` is the local
   * `user_subscriptions.id` UUID, NOT the Stripe `sub_…` id. Backend
   * scopes by both id AND userId — a wrong / missing id returns 404
   * without leaking which.
   *
   * Wraps `POST /subscriptions/:id/cancel`. Unchanged from M7 / PR #70.
   */
  cancelSubscription(
    subscriptionId: string,
    input?: CancelSubscriptionInput,
  ): Promise<Result<CancelSubscriptionResult, ApiError>>;

  // -- Notifications (09) --
  /**
   * List the caller's notifications, newest-first, with keyset (cursor)
   * pagination. Returns the page rows mapped to the domain
   * `Notification` shape, the opaque `nextCursor` for the next (older)
   * page (null when exhausted), and the server-authoritative total
   * `unreadCount` (all unread rows, not just this page).
   *
   * Contract: `GET /notifications?cursor=&limit=&unreadOnly=` (PR #81,
   * realigned offset→cursor in this PR). The adapter maps the wire
   * `AppNotification` (`message` / `isRead` / `data.deepLink`) onto the
   * domain `Notification` (`body` / `readAt` / `deepLink`).
   *
   * Spec: specs/09-notifications-social/design.md § list endpoint.
   */
  getNotifications(
    params?: GetNotificationsParams,
  ): Promise<Result<NotificationsPage, ApiError>>;

  /**
   * Mark a single notification read. Wraps `PATCH /notifications/:id`
   * with body `{ isRead: true }`. Backend uses `COALESCE(read_at, NOW())`
   * so a sync-queue replay preserves the original read moment. Returns
   * the updated row (domain-mapped). 404 → not found / not owned.
   */
  markNotificationRead(id: string): Promise<Result<Notification, ApiError>>;

  /**
   * Mark every unread notification read. Wraps `PATCH /notifications/all`.
   * Returns the count of rows newly flipped (`{ updated }`). Idempotent.
   */
  markAllNotificationsRead(): Promise<Result<{ updated: number }, ApiError>>;

  /**
   * Read the caller's per-type opt-in map. Wraps
   * `GET /notifications/preferences`. The backend applies defaults for
   * missing keys and drops stale keys; the adapter normalises to the
   * known-type-keyed `NotificationPreferences`.
   */
  getNotificationPreferences(): Promise<
    Result<NotificationPreferences, ApiError>
  >;

  /**
   * Merge a partial per-type opt-in map. Wraps
   * `POST /notifications/preferences` — atomic JSONB merge server-side.
   * Returns the FULL merged map (echoed via `RETURNING`, reconciled
   * against defaults) so the client can treat the response as
   * authoritative without a follow-up GET. Sending a key outside the
   * 9-value enum is a 400 — callers must only send known types.
   */
  updateNotificationPreferences(
    partial: NotificationPreferences,
  ): Promise<Result<NotificationPreferences, ApiError>>;

  /**
   * Register this device's push token. Wraps `POST /devices/register`
   * with body `{ deviceToken, platform, deviceInfo? }` (the adapter maps
   * the domain `token` → wire `deviceToken`). Idempotent upsert by
   * `(user_id, device_token)`.
   */
  registerDevice(
    input: RegisterDeviceInput,
  ): Promise<Result<RegisterDeviceResult, ApiError>>;

  /**
   * Stop pushes to this device for the signed-in user. Wraps
   * `POST /devices/unregister` with body `{ deviceToken }`. Called on
   * sign-out, before the session is revoked (the request needs the JWT).
   * Idempotent — an unknown token still succeeds. `signal` aborts the
   * request (sign-out bounds how long it waits and aborts on give-up).
   */
  unregisterDevice(
    input: UnregisterDeviceInput,
    signal?: AbortSignal,
  ): Promise<Result<UnregisterDeviceResult, ApiError>>;

  // -- Goals --
  getGoals(params?: PaginationParams): Promise<Result<ApiGoal[], ApiError>>;
  getGoal(id: string): Promise<Result<ApiGoal, ApiError>>;
  createGoal(data: CreateGoalInput): Promise<Result<ApiGoal, ApiError>>;
  updateGoal(
    id: string,
    data: Partial<CreateGoalInput>,
  ): Promise<Result<ApiGoal, ApiError>>;
  deleteGoal(id: string): Promise<Result<void, ApiError>>;

  // -- Progress / Home (M4 — 06-progress-goals) --
  /** Aggregate cold-start payload (GET /users/me/home). */
  getHome(): Promise<Result<HomePayload, ApiError>>;
  /**
   * One request for the app shell's cold start: every section answers as its
   * single endpoint does. Spec: specs/milestones/COLD-START-BOOTSTRAP/BRIEF.md.
   */
  getBootstrap(
    params: GetBootstrapParams,
  ): Promise<Result<BootstrapPayload, ApiError>>;
  getTodayRings(): Promise<Result<Rings, ApiError>>;
  /** `window` is an `Nd` string (default 7d). */
  getWeeklyVolume(window?: string): Promise<Result<WeeklyVolume, ApiError>>;
  /** `window` ∈ month|quarter|year|lifetime (default month). */
  getVolumeStats(window?: string): Promise<Result<VolumeStats, ApiError>>;
  getRecentPRs(
    limit?: number,
    exerciseId?: string,
  ): Promise<Result<PersonalRecord[], ApiError>>;
  getBodyTrend(window?: string): Promise<Result<BodyTrendPoint[], ApiError>>;
  /**
   * BE-H1 (PER-113, design H) — training reads for what the phone's own
   * training log doesn't reach. New routes; read-only.
   */
  /** `GET /users/me/muscle-volume?days=` (1–92, today included). */
  getMuscleVolume(days: number): Promise<Result<RemoteMuscleVolume, ApiError>>;
  /** `GET /users/me/history?month=YYYY-MM` */
  getHistoryMonth(month: string): Promise<Result<RemoteHistoryMonth, ApiError>>;
  /** `GET /users/me/history?date=YYYY-MM-DD` */
  getHistoryDay(date: string): Promise<Result<RemoteHistoryDay, ApiError>>;
  /** `GET /users/me/recap?period=week|month|3months` */
  getRecap(
    period: RemoteRecap["period"],
  ): Promise<Result<RemoteRecap, ApiError>>;
  getAchievements(): Promise<Result<Achievement[], ApiError>>;
  /** Active streak rows for the You/Progress StreakHero. */
  getStreaks(): Promise<Result<Streak[], ApiError>>;
  getHabitCompletions(params?: {
    goalId?: string;
    window?: string;
    /**
     * Fold in SYNTHETIC derived rows for the Gym/Calories habits — categories
     * that never write a real `habit_completions` row (Gym is a logged
     * workout_session count; Calories is scored off nutrition_entries) — so
     * the Home grid ticks them too (BRIEF-7 QA-1..QA-4). Default false: every
     * other caller of this endpoint is unaffected. A derived row's `id`
     * starts with `derived-` — callers MUST treat it as read-only and never
     * route it through the toggle-habit mutation/sync path.
     */
    includeDerived?: boolean;
  }): Promise<Result<HabitCompletion[], ApiError>>;
  /** Fetch the user's habit config (all 5 categories, enabled or defaults). */
  getHabitConfigs(): Promise<Result<HabitConfigEntry[], ApiError>>;
  /**
   * Enable + configure a self habit (`PUT /users/me/habits/:category/config`,
   * 18-habit-setup). Echoes the live + pending config. 403 when the habit is
   * coach-locked; 422 on out-of-bounds; 404 on an unknown category.
   */
  configureHabit(
    category: string,
    input: ConfigureHabitInput,
  ): Promise<Result<HabitConfigEntry, ApiError>>;
  /**
   * Disable a self habit (`DELETE /users/me/habits/:category`) — deferred to the
   * next Monday server-side. 403 when coach-locked; 404 when not enabled.
   */
  disableHabit(
    category: string,
  ): Promise<Result<{ category: string; disabled: true }, ApiError>>;
  /** Toggle a habit ON for a day (idempotent POST). */
  createHabitCompletion(
    input: CreateHabitCompletionInput,
  ): Promise<Result<HabitCompletion, ApiError>>;
  /** Toggle a habit OFF for a day (idempotent DELETE). */
  deleteHabitCompletion(
    input: DeleteHabitCompletionInput,
  ): Promise<Result<{ deleted: boolean }, ApiError>>;
  /**
   * Manual freeze-token spend (`POST /users/me/streaks/:id/use-token`). Default
   * ("retroactive") protects a streak that has already fallen behind; `skip`
   * proactively covers the current in-progress week (18-habit-setup T-18.5.4 —
   * the setup screen's "Skip this week" CTA), spending 1 token with no count
   * change.
   */
  useFreezeToken(
    streakId: string,
    mode?: "retroactive" | "skip",
  ): Promise<Result<Streak, ApiError>>;

  // -- Coach habit authorship (18-habit-setup § 3.2) --
  //
  // All under `/trainers/me/clients/:clientId`, single `{ data }` envelopes,
  // trainer-role + active-relationship gated server-side (403 not_your_client).
  /**
   * A coach reads a client's habit config from the DB
   * (`GET /trainers/me/clients/:clientId/habits/config`). Same five-category
   * shape as the self GET plus `assignedByUserId` for attribution.
   */
  getClientHabitConfigs(
    clientId: string,
  ): Promise<Result<HabitConfigEntry[], ApiError>>;
  /**
   * A coach sets/edits a client's habit
   * (`PUT /trainers/me/clients/:clientId/habits/:category/config`) — stamps
   * `assigned_by_user_id` + audits. 403 when the habit belongs to a different
   * coach; 422 out-of-bounds.
   */
  configureClientHabit(
    clientId: string,
    category: string,
    input: ConfigureHabitInput,
  ): Promise<Result<HabitConfigEntry, ApiError>>;
  /**
   * A coach disables a habit it assigned
   * (`DELETE /trainers/me/clients/:clientId/habits/:category`).
   */
  disableClientHabit(
    clientId: string,
    category: string,
  ): Promise<Result<{ category: string; disabled: true }, ApiError>>;
  /**
   * A coach reads a client's habit-completion history for the dashboard
   * (`GET /trainers/me/clients/:clientId/habit-completions`). Values come from
   * the DB (locked decision 7 — trainers never touch HealthKit).
   */
  getClientHabitCompletions(
    clientId: string,
    params?: { goalId?: string; window?: string },
  ): Promise<Result<HabitCompletion[], ApiError>>;
  getMeasurements(
    params?: PaginationParams,
  ): Promise<Result<ApiMeasurement[], ApiError>>;
  logMeasurement(
    input: LogMeasurementInput,
  ): Promise<Result<ApiMeasurement, ApiError>>;

  // -- Sleep quick-log (20-sleep-quicklog) --
  //
  // Manual sleep log, mirroring the measurement write above. NOTE the
  // ASYMMETRIC response envelopes: the POST returns the standard `{ data }`
  // shape (unwrapped like every other single-envelope write), but the GET
  // returns `{ sleep }` — the backend's `healthSleepGetHandler` deliberately
  // doesn't reuse the `data` key so a "no record yet" response reads as
  // `{ sleep: null }` rather than an empty `{ data: null }` that's easy to
  // mistake for an error/miss.
  /**
   * Upsert the caller's manual sleep row for the day (`POST /health/sleep`).
   * Backend upserts by `(userId, sleepDate, 'manual')` — re-saving the same
   * `sleepDate` overwrites rather than duplicating. Returns the stored
   * record.
   */
  logSleep(input: LogSleepInput): Promise<Result<ApiSleep, ApiError>>;
  /**
   * The caller's most-authoritative sleep record for a date
   * (`GET /health/sleep?date=`) — most-recent by `created_at` across any
   * `data_source` (manual or device-synced). `null` when no record exists
   * for that day. Online-only: never queued (a direct read, like
   * `getWaterToday`/`getFuelToday`).
   */
  getSleepToday(date: string): Promise<Result<ApiSleep | null, ApiError>>;

  /**
   * Coach logs a measurement (typically weight) on behalf of a client
   * (`POST /trainers/me/clients/:clientId/measurements`). Server-guarded by
   * an active trainer↔client relationship; stamps `loggedByUserId`. The
   * client's app later writes coach-logged weights into HealthKit
   * (`useHealthWeightSync`).
   */
  logClientWeight(
    clientId: string,
    input: LogMeasurementInput,
  ): Promise<Result<ApiMeasurement, ApiError>>;

  /**
   * Coach reads a client's body-measurement trend
   * (`GET /clients/:clientId/body-trend?window=Nd`). Same wire shape as the
   * self route (`getBodyTrend`), so Client Detail reuses `BodyTrendPoint` +
   * `<BodyTrendPresenter>` unchanged. Server-guarded by an active
   * trainer↔client relationship (403 `not_your_client`); days are bucketed
   * in the CLIENT's timezone.
   */
  getClientBodyTrend(
    clientId: string,
    window?: string,
  ): Promise<Result<BodyTrendPoint[], ApiError>>;

  /**
   * Coach reads a client's currently-live programme for the Client Detail
   * `ProgrammeCard` (`GET /trainers/me/clients/:clientId/active-programme`,
   * specs/19-programs AC 4.5). Same `ActiveProgramme` wire shape as the
   * athlete's own Home card, so `<ProgrammeCard>` is reused unchanged. `null`
   * = the client has no live plan-visible programme. Server-guarded by an
   * active trainer↔client relationship (403 `not_your_client`).
   */
  getClientActiveProgramme(
    clientId: string,
  ): Promise<Result<ActiveProgramme | null, ApiError>>;

  /**
   * Coach reads the full Client Detail aggregate for the single-scroll screen
   * (`GET /trainers/me/clients/:clientId`, M8 Coach Phase 5). Single
   * `{ data: ClientDetail }` envelope — the adapter unwraps once; camelCase
   * wire == domain shape (no field mapping). Composes modules a–f + the
   * aiSummary stub + thisWeek + recentSessions + notes server-side. Trainer-
   * role + active-relationship gated (403 verdict body). The active programme
   * is NOT folded in — mobile still consumes `getClientActiveProgramme`
   * separately (avoid churn); the aggregate only uses it for `workoutsPlanned`.
   */
  getClientDetail(clientId: string): Promise<Result<ClientDetail, ApiError>>;

  /**
   * Coach generates (or refreshes) the AI Client Summary for the concluded
   * client-local day (`POST /trainers/me/clients/:clientId/ai-summary`, M8
   * Coach Phase 6). ONLINE-ONLY (like Snap AI — it never enters the sync
   * queue): the container calls this lazily on open when the cached summary is
   * null, and on the explicit Regenerate tap with `manual: true`. The server
   * caps it at one auto-gen + one manual refresh per client per day and returns
   * the fresh `{ data: AiSummaryModule }`; the container then refreshes the
   * aggregate so the card renders the cached row. A 503 (`ai_unavailable`) /
   * 429 (`ai_daily_limit`) / 402 leaves the card on its module-a–f fallback.
   */
  generateClientAiSummary(
    clientId: string,
    manual: boolean,
  ): Promise<Result<AiSummaryModule, ApiError>>;

  /**
   * Coach assigns a goal to a client on their behalf
   * (`POST /trainers/me/clients/:clientId/goals`, Phase 3). The goal is written
   * for the CLIENT with `assigned_by_user_id = trainerId`. Domain failures
   * arrive as a flat `{ code, message }` body — the adapter surfaces `code` on
   * `GoalApiError.goalCode`. 403 `not_assigner` is
   * only possible on the edit path, not here.
   */
  /**
   * Fetch the shared `goal_types` reference catalog (`GET /goal-types`) for the
   * coach's goal-type picker. Authenticated read, no ownership — the same
   * catalog for every user. Sorted server-side (category, then name).
   */
  getGoalTypes(): Promise<Result<GoalType[], ApiError>>;

  assignClientGoal(
    clientId: string,
    input: AssignClientGoalInput,
  ): Promise<Result<ApiGoal, GoalApiError>>;

  /**
   * Coach edits a goal it previously assigned
   * (`PUT /trainers/me/clients/:clientId/goals/:id`, Phase 3 — edit-own only).
   * The server returns 403 `not_assigner` when the caller isn't the goal's
   * assigner; the adapter surfaces it on `GoalApiError.goalCode` so the sheet
   * can render graceful copy without string-matching.
   */
  updateClientGoal(
    clientId: string,
    goalId: string,
    input: UpdateClientGoalInput,
  ): Promise<Result<ApiGoal, GoalApiError>>;

  /**
   * Coach notes CRUD (`/trainers/me/clients/:clientId/notes`, Phase 12). Private
   * to the coach; each write is server-gated (active relationship) + audited.
   * ONLINE-ONLY direct adapter calls (never the sync queue) — the Client Detail
   * container refreshes the aggregate after a write so the Notes card re-reads.
   */
  createClientNote(
    clientId: string,
    input: CreateClientNoteInput,
  ): Promise<Result<ClientDetailNote, ApiError>>;
  updateClientNote(
    clientId: string,
    noteId: string,
    input: UpdateClientNoteInput,
  ): Promise<Result<ClientDetailNote, ApiError>>;
  deleteClientNote(
    clientId: string,
    noteId: string,
  ): Promise<Result<{ deleted: true }, ApiError>>;

  /**
   * Coach sends a client a free-text brief
   * (`POST /trainers/me/clients/:clientId/brief`, M17 Send brief). Server-gated
   * (active relationship) + audited; the client receives a `coach_brief`
   * notification (+ best-effort push) deep-linking their Training page.
   * ONLINE-ONLY direct adapter call (never the sync queue) — same posture as
   * the other coach writes.
   */
  sendClientBrief(
    clientId: string,
    input: SendClientBriefInput,
  ): Promise<Result<SentClientBrief, ApiError>>;

  /**
   * Coach sets/edits a client's daily nutrition target
   * (`PUT /trainers/me/clients/:clientId/nutrition/target`, Phase 3). Stamps
   * `set_by_user_id = trainerId`. Single `{ data: NutritionTarget }` envelope.
   * The one nutrition write in scope for the coach surface.
   */
  setClientNutritionTarget(
    clientId: string,
    input: SetTargetsInput,
  ): Promise<Result<NutritionTarget, ApiError>>;

  // -- Trainers / Coach You (10-trainer-features) --
  /**
   * Fetch the Coach You aggregate (`GET /trainers/me/overview`). Single
   * `{ data: CoachOverview }` envelope — the adapter unwraps once. Trainer-
   * role-gated server-side (403 for non-trainers). camelCase wire shape ==
   * domain shape, so no field mapping is needed.
   */
  getCoachOverview(): Promise<Result<CoachOverview, ApiError>>;

  /**
   * Fetch the trainer's client roster (`GET /trainers/me/clients`). Single
   * `{ data: TrainerClient[] }` envelope — the adapter unwraps once. Trainer-
   * role-gated server-side (403 for non-trainers). Rows arrive pre-sorted by
   * adherence ascending (null last) and the full roster (active + pending);
   * the Clients screen filters by status client-side. camelCase wire shape ==
   * domain shape, so no field mapping is needed.
   */
  getTrainerClients(): Promise<Result<TrainerClient[], ApiError>>;

  /**
   * Remove a client from the trainer's roster
   * (`DELETE /trainers/me/clients/:clientId`, spec 25 coach↔client
   * offboarding AC-1.1–1.6). Soft-ends the relationship (kept for history),
   * deletes the coach's workout/programme assignments to this client, and
   * disables the habits/goals the coach assigned. 404 when the relationship
   * isn't active / isn't owned by the caller / is an AI-trainer relationship
   * (not removable via this route).
   */
  removeClient(clientId: string): Promise<Result<{ ended: true }, ApiError>>;

  /**
   * List the trainer's pending invitations (`GET /trainers/me/invitations`).
   * `{ data: TrainerInvitation[] }` envelope.
   */
  getInvitations(): Promise<Result<TrainerInvitation[], ApiError>>;

  /**
   * Cancel a pending invitation (`DELETE /trainers/me/invitations/:id`),
   * ownership-scoped. 404 when not found / not pending / not owned.
   */
  cancelInvitation(id: string): Promise<Result<{ success: true }, ApiError>>;

  // -- Trainer invite-code / QR (Coach Mode Phase 8 — 10-trainer-features) --
  //
  // Mint/redeem/respond for the reusable-code flow. `{ data }` envelopes on
  // success; the 402 client-seat-cap denial (mint, and accept-at-cap on
  // `respondToClientRelationship`) surfaces through the generic
  // `ApiError.code === "entitlement_denied"` path, NOT a bespoke domain
  // code — containers reuse the existing entitlement handling
  // (`useFeatureGate`).

  /**
   * Mint (or re-fetch a still-live) invite code for the current trainer
   * (`POST /trainers/me/invite-codes`). 403 when the caller isn't a
   * trainer. 402 `ENTITLEMENT_DENIED` when minting a FRESH code would
   * exceed the trainer's client-seat cap (re-fetching an existing live
   * code never hits the cap check).
   */
  createTrainerInviteCode(): Promise<Result<TrainerInviteCode, ApiError>>;

  /**
   * Redeem a trainer's invite code as the current (client) user
   * (`POST /trainers/accept-invite-code`). Creates a client-initiated
   * pending relationship the trainer then accepts/declines via
   * `respondToClientRelationship`. Domain failures arrive as a flat
   * `{ code, message }` body — the adapter surfaces `code` on
   * `AcceptInviteCodeApiError.acceptCode` (mirrors `GoalApiError`):
   * invalid_code (404) | self_invite (400) | exists (409) |
   * code_already_used (409) | coach_client_limit_reached (409) |
   * consent_required (400).
   *
   * 28-coach-data-sharing-consent: `consent`/`consentVersion` are REQUIRED —
   * the redeem is the client's own action, so this is the consent-capture
   * point for the whole client-initiated handshake (the later coach accept,
   * `respondToClientRelationship`, needs no consent of its own). Callers
   * MUST route through `<DataSharingConsentSheet>`'s affirmative checkbox
   * before calling this — see `AcceptInviteContainer`.
   */
  acceptTrainerInviteCode(
    code: string,
    consent: boolean,
    consentVersion: string,
    /** PER-212: the athlete's C11j area ticks; omitted = the legacy set. */
    areas?: SharingAreas,
  ): Promise<Result<AcceptInviteCodeResult, AcceptInviteCodeApiError>>;

  /**
   * The TRAINER's side of the Phase 8 handshake — accept or decline a
   * client who joined via invite code
   * (`POST /trainers/me/relationships/:relationshipId/respond`). 403 when
   * the caller isn't a trainer, 404 when no pending row matches (not
   * owned / already actioned). Accepting can 402 `ENTITLEMENT_DENIED`
   * when the trainer is at their client-seat cap.
   */
  respondToClientRelationship(
    relationshipId: string,
    action: RelationshipResponseAction,
  ): Promise<Result<RespondToClientRequestResult, ApiError>>;

  // -- Nutrition / Fuel (M9 — 13-nutrition-tracking) --
  //
  // Single `{ data }` envelopes (camelCase wire == domain shape, passthrough —
  // the backend parses numeric→number at its repository boundary). Tier-B AI
  // port methods (recognizePhoto/estimateText/extractRecipePhoto) are NOT in M9.

  /**
   * Fuel-screen aggregate (`GET /nutrition/today?date=`). One round-trip:
   * targets + consumed sum + remainingKcal + entriesBySlot. `date` is the
   * user-local YYYY-MM-DD the screen is showing.
   */
  getFuelToday(date: string): Promise<Result<FuelToday, ApiError>>;

  /** A day's entries (`GET /nutrition/entries?date=`), newest first. */
  getNutritionEntries(
    date: string,
  ): Promise<Result<NutritionEntry[], ApiError>>;

  /**
   * The caller's daily target (`GET /nutrition/targets`). `null` when never
   * set — the screen shows the "set your targets" empty state.
   */
  getNutritionTarget(): Promise<Result<NutritionTarget | null, ApiError>>;

  /** Water cups + goal for a day (`GET /nutrition/water/today?date=`). */
  getWaterToday(date: string): Promise<Result<WaterToday, ApiError>>;

  /** The caller's saved recipes (`GET /recipes`); list omits ingredients. */
  getRecipes(): Promise<Result<Recipe[], ApiError>>;

  /** A single recipe with its ingredients (`GET /recipes/:id`). */
  getRecipe(id: string): Promise<Result<Recipe, ApiError>>;

  /** The caller's saved meal presets (`GET /meals`); list omits items. */
  getMeals(): Promise<Result<Meal[], ApiError>>;

  /** Food search across the library + the caller's customs (`GET /foods?query=`). */
  searchFoods(query: string): Promise<Result<Food[], ApiError>>;

  /**
   * Resolve a barcode to a Food (`POST /nutrition/barcode/resolve`). Cache-
   * first server-side then live Open Food Facts. `err.code === "not_found"`
   * (404 `barcode_not_found`) → the user adds the food manually;
   * `err.status === 503` (`food_db_unavailable`) → OFF was rate-limited/down.
   * Online-only — the hook handles the offline cache-fallback path.
   */
  resolveBarcode(code: string): Promise<Result<Food, ApiError>>;

  /**
   * Log an entry (`POST /nutrition/entries`). When `foodId`/`recipeId`/`mealId`
   * is set the server re-derives the authoritative macros from the referenced
   * row × servings, so the client-supplied macros are advisory (optimistic UI).
   */
  logEntry(input: LogEntryInput): Promise<Result<NutritionEntry, ApiError>>;

  /** Edit an owned entry (`PUT /nutrition/entries/:id`); 404 when not owned. */
  editEntry(
    id: string,
    input: EditEntryInput,
  ): Promise<Result<NutritionEntry, ApiError>>;

  /** Delete an owned entry (`DELETE /nutrition/entries/:id`); 404 when not owned. */
  deleteEntry(id: string): Promise<Result<void, ApiError>>;

  /** Upsert the caller's daily target (`PUT /nutrition/targets`). Self-write. */
  setTargets(
    input: SetTargetsInput,
  ): Promise<Result<NutritionTarget, ApiError>>;

  /**
   * Set the day's water cups (`PATCH /nutrition/water/today`) as an ABSOLUTE
   * value (last-write-wins; the offline queue replays it idempotently — never
   * a delta, per BACKEND_BRIEF § 4).
   */
  setWater(date: string, cups: number): Promise<Result<WaterToday, ApiError>>;

  /** Create a custom food (`POST /foods`) — the manual-add path off a barcode miss. */
  createFood(input: CreateFoodInput): Promise<Result<Food, ApiError>>;

  /**
   * Create a recipe (`POST /recipes`). The server materialises macro totals
   * from the ingredients' linked foods (deterministic, no AI).
   */
  createRecipe(input: CreateRecipeInput): Promise<Result<Recipe, ApiError>>;

  /**
   * Scrape a Schema.org recipe from a URL (`POST /recipes/import`) into a
   * manual-create pre-fill. Online-only (external fetch). `err.status === 422`
   * (`no_recipe_microdata`) → the page had no machine-readable recipe.
   */
  importRecipeUrl(url: string): Promise<Result<ImportedRecipe, ApiError>>;

  /** Save a meal preset (`POST /meals`); server materialises totals from items. */
  createMeal(input: CreateMealInput): Promise<Result<Meal, ApiError>>;

  /**
   * M9.5 Tier B — AI photo estimation (`POST /nutrition/ai/estimate`).
   * ONLINE-ONLY, never queued (design.md § Revised 2026-07-03 › Mobile
   * flow). Gated server-side by `ai_access`; a denied caller sees a 402
   * (`err.code === "entitlement_denied"`). Failure modes: `422 ai_unreadable`
   * (refusal/unparseable — status 422), `503 ai_unavailable` (provider
   * outage/timeout — status 503). Callers distinguish by `err.status`
   * (mirrors `useImportRecipeUrl`'s 422 pattern — `ApiError.code` collapses
   * both to `"server"`).
   */
  estimateFromPhoto(
    input: EstimateFromPhotoInput,
  ): Promise<Result<AiEstimate, ApiError>>;

  /**
   * M9.5 Tier B — AI free-text estimation (`POST /nutrition/ai/estimate-text`).
   * Same online-only / gating / error-mapping contract as `estimateFromPhoto`.
   */
  estimateFromText(
    input: EstimateFromTextInput,
  ): Promise<Result<AiEstimate, ApiError>>;

  /**
   * Recipes AI (PR3) — AI photo extraction of a full recipe (cookbook page,
   * screenshot, handwritten card) into a manual-create pre-fill
   * (`POST /nutrition/ai/extract-recipe`). ONLINE-ONLY, never queued — same
   * posture as `estimateFromPhoto`. Gated server-side by `ai_access` (402
   * `entitlement_denied`); daily AI ceiling (429); `422 ai_unreadable`
   * (unparseable photo); `503 ai_unavailable` (provider outage); `413`
   * (image too large). Callers distinguish by `err.status`, mirroring
   * `estimateFromPhoto`'s established pattern.
   */
  extractRecipeFromPhoto(
    input: ExtractRecipePhotoInput,
  ): Promise<Result<ExtractedRecipe, ApiError>>;

  /**
   * Recipes AI (PR3) — resolve a free-text ingredient name to a Food via AI
   * when a manual food search comes up empty
   * (`POST /nutrition/ai/resolve-ingredient`). Creates (and returns) an
   * `ai_recognized` per-100g food. ONLINE-ONLY, never queued. Same gating /
   * error-mapping contract as `extractRecipeFromPhoto`.
   */
  resolveIngredient(
    input: ResolveIngredientInput,
  ): Promise<Result<Food, ApiError>>;

  /**
   * Recipe-import macros fix — AI estimate of a recipe's WHOLE totals (as
   * opposed to `resolveIngredient`'s single-ingredient resolve), used by the
   * create-recipe form's "Estimate whole recipe with AI" action when the
   * ingredients aren't (all) linked to foods
   * (`POST /nutrition/ai/estimate-recipe`). Same gating / error-mapping
   * contract as `resolveIngredient` (402/422/429/503).
   */
  estimateRecipe(
    input: EstimateRecipeInput,
  ): Promise<Result<EstimatedRecipeMacros, ApiError>>;

  // ─── Mealprint (spec-26 Phase 0/1) ─────────────────────────────────────────
  //
  // Two very different postures in one feature, and conflating them is the
  // mistake to avoid:
  //
  //  • **Preferences are ordinary user data.** Neither endpoint is
  //    entitlement-gated — the paywall sits on generation, and gating the read
  //    would stop an expired subscriber seeing or correcting the allergen list
  //    they entered, which is both hostile and a GDPR access problem. Cached in
  //    SQLite and readable offline; the write queues like any other mutation.
  //  • **`suggestMeals` is the paid, online-only surface.** Never queued: a
  //    replayed inference after a reconnect spends a daily allowance on a
  //    request the user abandoned, and the ceiling makes a silent retry
  //    expensive rather than merely wasteful. Same rule as Snap and Loadout.

  /**
   * `GET /nutrition/preferences` — **404-free**. Returns
   * `DEFAULT_MEALPRINT_PREFERENCES` with `isDefault: true` when the user has no
   * row, so no caller needs an "empty or absent?" branch. `isDefault` is the
   * signal the Fuel entry card uses to decide first-run wizard vs. straight in.
   */
  getMealprintPreferences(): Promise<Result<MealprintPreferences, ApiError>>;

  /**
   * `PUT /nutrition/preferences` — upsert. Normalises the free-text lists on
   * write, so the response is the canonical stored form and is what should be
   * cached (not the submitted body).
   *
   * **400 `INVALID_PREFERENCE` names the offending field and value**, and
   * arrives as a flat body rather than the usual `{ error }` envelope — see
   * {@link MealprintApiError} for why that needs its own error type. The closed
   * vocabularies are validated at the edge, so a 400 in practice means a
   * free-text cap was exceeded.
   *
   * ⚠ **The interactive editor does NOT call this today.** The preferences save is
   * offline-capable, so it goes through the sync queue and the drain's raw `fetch`
   * — which means a rejected PUT surfaces on the sync-failure screen as a generic
   * banner, NOT inline with the field name. This method (and
   * `MealprintApiError.preferenceField`) exists for the direct-write path and is
   * exercised by its own adapter tests; the client mirrors the server's caps
   * (`MAX_FREE_TEXT_ITEMS` / `MAX_FREE_TEXT_LENGTH`) and vocabularies, which is
   * what actually makes a 400 unreachable from the UI. Recorded rather than
   * quietly left: a vocabulary skew between server and app is the one way to reach
   * it, and the device would then keep showing chips the server never stored.
   */
  setMealprintPreferences(
    input: SetMealprintPreferencesInput,
  ): Promise<Result<MealprintPreferences, MealprintApiError>>;

  /**
   * `POST /nutrition/ai/meal-suggest` — "what can I eat with what I have left
   * today?" (STORY-003). Premium+ hard gate, **no taster**: a denied caller gets
   * 402 (`err.code === "entitlement_denied"`), and there is no free code path to
   * fall back to. 429 = the 20/day ceiling (`ai_daily_limit`); 422 = the model
   * answered and every suggestion failed server-side verification; 503 = Bedrock
   * is down and there is deliberately **no** deterministic fallback. Callers
   * distinguish by `err.status`, matching `estimateFromPhoto`.
   *
   * ⚠ **An `ok` result can still carry zero suggestions**, and that is an answer
   * rather than a failure — see `MealSuggestResult.emptyReason`. Those paths
   * consumed no inference and no ceiling. Branch on `emptyReason` BEFORE
   * treating an empty list as an error, or the most common early state
   * (`no_candidates`, until the Open Food Facts re-seed lands) renders as a bug.
   */
  suggestMeals(
    input: MealSuggestInput,
  ): Promise<Result<MealSuggestResult, ApiError>>;

  // ─── Mealprint day plans (spec-26 Phase 2) ─────────────────────────────────
  //
  // Same two postures as above, cut a different way:
  //  • `generatePlan` / `swapPlanMeal` are the AI-backed, online-only,
  //    never-queued surfaces (402/429/422/503, matching `suggestMeals`).
  //  • `acceptPlan` / `getActivePlan` / `getPlan` / `patchPlan` / `deletePlan` /
  //    `replacePlanMeal` are all HARD-GATED — retained rows restore when the
  //    subscriber regains entitlement, but are inaccessible during the lapse.
  //    None of them are queued either: a plan accept needs its
  //    server-assigned id back before anything else in the flow can proceed
  //    (the Today view, logging a meal), so — unlike suggestion-logging, which
  //    reuses the already-offline-capable `POST /nutrition/entries` — this
  //    build keeps the whole generate→accept run direct/online, the same
  //    reasoning that keeps generation itself online-only.
  //  • `logPlanMeal` IS offline-queueable (AC 5.2) — see
  //    `application/commands/mealPlan.command.ts`. This method is the direct
  //    call the sync drain makes; the offline path goes through the command,
  //    not through this adapter method directly.

  /**
   * `POST /nutrition/ai/plan-generate` — compose a DAY PLAN draft (AC 4.1,
   * 4.2). Stateless: persists nothing. Same failure taxonomy as `suggestMeals`
   * (402 entitlement / 429 ceiling / 422 unreadable / 503 unavailable), and the
   * same "empty is an answer" rule — `PlanGenerateResult.emptyReason` covers
   * `no_targets`/`no_candidates`, neither of which is an `ApiError`.
   */
  generatePlan(
    input: PlanGenerateInput,
  ): Promise<Result<PlanGenerateResult, ApiError>>;

  /**
   * `POST /nutrition/ai/plan-meal-swap` — regenerate ONE meal, holding the rest
   * (AC 4.4). Same online-only, never-queued posture and failure taxonomy as
   * `generatePlan`. Serves both the pre-accept draft swap and a post-accept
   * edit — the caller supplies `heldTotals`/`dayTarget` either way; nothing is
   * read from a stored plan here.
   */
  swapPlanMeal(input: PlanSwapInput): Promise<Result<PlanSwapResult, ApiError>>;

  /**
   * `POST /nutrition/plans` — ACCEPT a reviewed draft (AC 4.5). The body
   * carries REFERENCES ONLY (ids + servings) — see {@link PlanAcceptInput}
   * and, more importantly, `planAcceptMealInputFromGenerated` in the domain
   * model, which is the ONLY place a draft is turned into this shape. Every
   * macro is recomputed server-side; a client that sent one would have it
   * silently stripped by the route schema.
   *
   * 400 `unresolvable_items` (a referenced id no longer resolves — including
   * the `kind`-ambiguity gap the domain model docstring explains), 422
   * `avoidance_violation` (preferences changed since the draft was generated),
   * 409 `active_plan_exists` (the client can offer "replace today's plan" —
   * archive then retry). All three carry the raw error code so the caller can
   * branch; see {@link MealPlanApiError}.
   */
  acceptPlan(
    input: PlanAcceptInput,
  ): Promise<Result<MealPlan, MealPlanApiError>>;

  /**
   * `GET /nutrition/plans/active?date=` — the active plan for a date, or
   * `null` (200, not 404 — "no plan today" is a normal state). `date` is the
   * DEVICE's local day, matching `getFuelToday`.
   */
  getActivePlan(date: string): Promise<Result<MealPlan | null, ApiError>>;

  /** `GET /nutrition/plans/:id` — 404 when the id isn't the caller's. */
  getPlan(id: string): Promise<Result<MealPlan, MealPlanApiError>>;

  /**
   * `PATCH /nutrition/plans/:id` — archive, or re-date ("use again"). 409
   * `active_plan_exists` when the target date already has an active plan.
   */
  patchPlan(
    id: string,
    input: PlanPatchInput,
  ): Promise<Result<MealPlan, MealPlanApiError>>;

  /**
   * `DELETE /nutrition/plans/:id` — the plan only; logged entries survive
   * (`logged_entry_id` is `SET NULL`, AC 5.4).
   */
  deletePlan(id: string): Promise<Result<{ deleted: true }, ApiError>>;

  /**
   * `POST /nutrition/plans/:id/meals/:mealId/replace` — persist ONE
   * replacement meal into an ALREADY-ACCEPTED plan (a post-accept swap/edit).
   * References only, same recompute-server-side contract as `acceptPlan`.
   */
  replacePlanMeal(
    planId: string,
    mealId: string,
    input: PlanReplaceInput,
  ): Promise<Result<MealPlan, MealPlanApiError>>;

  /**
   * `POST /nutrition/plans/:id/meals/:mealId/log` — log a planned meal (AC
   * 5.2). Deterministic and idempotent (`alreadyLogged: true` on a repeat
   * call) — the DIRECT call; `useLogPlanMeal`/`logPlanMealCommand` are what
   * make this offline-queueable end to end.
   */
  logPlanMeal(
    planId: string,
    mealId: string,
  ): Promise<Result<PlanMealLogResult, ApiError>>;

  /**
   * `GET /nutrition/plans/:id/shopping` — the day-scoped shopping list
   * derived from an accepted plan (spec-26 amendment 2026-08, § B, STORY-006
   * decision B.1). Reads are Mealprint-gated like the other plan reads. Nothing is
   * stored server-side — every call re-derives from `meal_plan_meals` — and
   * nothing is cached client-side either; the checked-off state a caller
   * layers on top is local-only (decision B.2). 404 `not_found` when `id`
   * isn't the caller's plan.
   */
  getShoppingList(planId: string): Promise<Result<ShoppingList, ApiError>>;

  /**
   * PER-132: `GET /nutrition/user-meals` — Your meals in display order (the
   * server seeds the four defaults on first read). Writes go through the sync
   * queue (`PUT /nutrition/user-meals`), never this port.
   */
  getUserMeals(): Promise<Result<UserMealsResponse, ApiError>>;

  /**
   * PER-133: `GET /nutrition/meal-plans?since=` — my plans and plans from
   * coaches (`since` omitted for a full read). Writes go through the sync
   * queue, never this port.
   */
  getNutritionPlans(
    since?: string | null,
  ): Promise<Result<NutritionPlansResponse, ApiError>>;
  /** PER-133: `GET /nutrition/shopping-list` — every added plan, by aisle. */
  getPlansShoppingList(): Promise<Result<PlansShoppingList, ApiError>>;

  // -- Client side of the coach↔client handshake (10-trainer-features) --
  /**
   * List the CURRENT user's trainer relationships as a client
   * (`GET /clients/me/relationships?status=`). Powers the Requests screen
   * (`status=pending`) and the You-page "Your trainer" section
   * (`status=active`). Omitting `status` returns pending + active. Single
   * `{ data: ClientTrainerRelationship[] }` envelope; AI self-relationship is
   * excluded server-side. camelCase wire shape == domain shape.
   */
  getClientRelationships(
    status?: ClientRelationshipStatus,
  ): Promise<Result<ClientTrainerRelationship[], ApiError>>;

  /**
   * Accept or decline a pending coach request
   * (`POST /clients/me/relationships/:relationshipId/respond`). Accept flips
   * the relationship to `active` (the backend trigger then notifies the
   * trainer); decline terminates it. 404 when no pending row matches (not
   * owned / already actioned).
   *
   * 28-coach-data-sharing-consent: `consent`/`consentVersion` are REQUIRED
   * when `action === "accept"` — the backend 400s `consent_required`
   * otherwise (nothing activated). Omitted for `decline` (nothing is being
   * shared). Callers MUST route accept through
   * `<DataSharingConsentSheet>`'s affirmative checkbox before calling this
   * with `action: "accept"` — see `RequestsContainer`.
   *
   * PER-239 PR 2: `areas` is the per-area choice stored on accept. The email
   * invite sends every area off (`NOTHING_SHARED`, Brad 8 Dec 2026), and the
   * athlete turns areas on from their Coach tab.
   */
  respondToRelationship(
    relationshipId: string,
    action: RelationshipResponseAction,
    consent?: boolean,
    consentVersion?: string,
    areas?: SharingAreas,
  ): Promise<Result<RelationshipResponseResult, ApiError>>;

  /**
   * Leave a coach (`DELETE /clients/me/relationships/:relationshipId`, spec
   * 25 coach↔client offboarding AC-2.1–2.4). Same teardown as `removeClient`
   * (assignments removed, coach-set habits/goals disabled, relationship
   * soft-ended), initiated by the client side. 404 when the relationship
   * isn't active / isn't the caller's / is an AI-trainer relationship.
   */
  leaveCoach(
    relationshipId: string,
  ): Promise<Result<{ ended: true }, ApiError>>;

  /**
   * PER-126 (APP-A3): the athlete's active coaches (`GET /users/me/coaching`,
   * design A D3). Feeds the Coach tab chips and You → Coaching; cached in
   * `cached_my_coaches` so both work offline.
   */
  getMyCoaching(): Promise<Result<MyCoaching, ApiError>>;

  // -- PER-130 (APP-C2): the athlete's coach forms (BE-C1, BE-F1) --
  //
  // Sending a form without photos goes through the offline queue
  // (`athleteForms.command.ts`); a form with photos uploads them and sends
  // straight away, with these.

  /** `GET /users/me/form-requests`: pending and missed (still open) forms. */
  getMyFormRequests(): Promise<Result<AthleteFormRequests, ApiError>>;
  /**
   * `POST /users/me/form-requests/:id/response` with `Idempotency-Key`. The
   * raw status and body, so the caller can tell 201 from 409
   * `request_closed` and map 422 `invalid_answers` onto the questions.
   * `prefilled`: ids of kept "Filled for you" answers (PER-154).
   */
  submitFormResponse(
    requestId: string,
    answers: Record<string, unknown>,
    idempotencyKey: string,
    prefilled?: readonly string[],
  ): Promise<Result<FormResponseSubmit, ApiError>>;
  /** `POST /users/me/media/uploads` (`form_answer`, JPEG) with `Idempotency-Key`. */
  createFormAnswerUpload(
    bytes: number,
    idempotencyKey: string,
  ): Promise<Result<FormAnswerUpload, ApiError>>;
  /** PUT a file to its presigned link, with exactly the headers given. */
  putPresignedUpload(
    upload: NonNullable<FormAnswerUpload["upload"]>,
    body: UploadFile,
  ): Promise<Result<void, ApiError>>;

  /**
   * PER-126: what a code leads to before consenting
   * (`GET /invites/:code/preview`). 404 `invalid_code` for an unknown,
   * expired, used or cancelled code; 429 `rate_limited` after too many
   * guesses — both surfaced on `acceptCode`.
   */
  getInvitePreview(
    code: string,
  ): Promise<Result<InvitePreview, AcceptInviteCodeApiError>>;

  // -- Programs (19-programs, Phase 9 mobile — coach F1) --
  //
  // All under `/trainers/me`, single `{ data }` envelopes, trainer-role-gated
  // server-side (403 non-trainer). camelCase wire == domain shape (no
  // snake_case mapping for programs). Domain-coded failures (409/422/403)
  // arrive as a flat `{ code, message }` body — the adapter surfaces `code`
  // on `ProgramApiError.programCode`, mirroring `GoalApiError`.

  /**
   * List the trainer's programmes (`GET /trainers/me/programs`). Single
   * `{ data: ProgramSummary[] }` envelope. `isActive` is NOT on the wire —
   * derive client-side as `activeClientCount > 0`.
   */
  listPrograms(): Promise<Result<ProgramSummary[], ApiError>>;

  /**
   * Fetch a programme's full detail, including its ordered workouts and
   * client assignments (`GET /trainers/me/programs/:id`). 404 `not_found`
   * when not found / not owned.
   */
  getProgram(id: string): Promise<Result<ProgramDetail, ApiError>>;

  /**
   * ATHLETE-facing programme read (`GET /programs/:id`): the programme
   * metadata + its ordered workout cycle + the caller's own assignment
   * context (status + current week). Authorised by the caller being a client
   * of the programme; 404 `not_found` when not assigned / missing (no
   * existence leak). Distinct from `getProgram` (the coach owner-scoped read).
   */
  getAthleteProgram(
    id: string,
  ): Promise<Result<AthleteProgramDetail, ApiError>>;

  /**
   * Create a programme (`POST /trainers/me/programs`). 422
   * `invalid_workouts` when `workoutIds` references a workout the trainer
   * doesn't own / doesn't exist.
   */
  createProgram(
    input: CreateProgramInput,
  ): Promise<Result<ProgramDetail, ProgramApiError>>;

  /**
   * Update a programme (`PUT /trainers/me/programs/:id`); all fields
   * optional (partial update). "Changes apply to future weeks only" — no
   * retroactive rewrite of client progress. 404 `not_found`; 422
   * `invalid_workouts`.
   */
  updateProgram(
    id: string,
    input: UpdateProgramInput,
  ): Promise<Result<ProgramDetail, ProgramApiError>>;

  /**
   * Delete a programme (`DELETE /trainers/me/programs/:id`). 409
   * `PROGRAM_HAS_LIVE_ASSIGNMENTS` when clients are still actively assigned
   * (assigned/started) — the trainer must unassign first. 404 `not_found`.
   */
  deleteProgram(
    id: string,
  ): Promise<Result<{ deleted: true }, ProgramApiError>>;

  /**
   * Assign a programme to a client (`POST /trainers/me/programs/:id/assign`).
   * Returns the raw `ProgramAssignment` DB row (NOT the list-friendly
   * `ProgramAssignmentEntry`). 403 `not_your_client`; 404 `not_found`; 409
   * `already_assigned`; 422 `PROGRAM_EMPTY` (no workouts in the cycle).
   */
  assignProgram(
    programId: string,
    input: AssignProgramInput,
  ): Promise<Result<ProgramAssignmentRow, ProgramApiError>>;

  /**
   * "Me" (C2d, PER-140): assign one of the coach's own programmes to
   * themselves (`POST /users/me/program-assignments`, PER-112). Always
   * `sequence` mode. 403 `planning_not_available` (no trainer role) /
   * `coach_subscription_required`; 404 `not_found`; 409 `already_assigned`
   * (live from a coach); 422 `PROGRAM_EMPTY`. A re-send returns the row.
   */
  assignProgramToMe(
    input: AssignProgramToMeInput,
  ): Promise<Result<ProgramAssignmentRow, ProgramApiError>>;

  /**
   * Unassign a client from a programme
   * (`DELETE /trainers/me/programs/:id/assignments/:assignmentId`). 404
   * when not found / not owned.
   */
  unassignProgram(
    programId: string,
    assignmentId: string,
  ): Promise<Result<{ unassigned: true }, ApiError>>;

  /**
   * Assign a standalone workout to a client
   * (`POST /trainers/me/clients/:clientId/workout-assignments`), independent
   * of any programme. 403 `not_your_client`; 422 `invalid_workout`.
   */
  assignWorkout(
    clientId: string,
    input: AssignWorkoutInput,
  ): Promise<Result<WorkoutAssignmentRow, ProgramApiError>>;

  /**
   * Remove a standalone workout assignment
   * (`DELETE /trainers/me/clients/:clientId/workout-assignments/:id`). 404
   * when not found / not owned; 409 `not_deletable` (e.g. already completed).
   */
  unassignWorkout(
    clientId: string,
    assignmentId: string,
  ): Promise<Result<{ deleted: true }, ProgramApiError>>;

  /**
   * The coach's OPEN assignments for one client, resolved to concrete workouts
   * (`GET /trainers/me/clients/:clientId/workout-assignments`, M18). Feeds the
   * Client Detail "Upcoming sessions" surface that Swap (+ later Start-live)
   * act on. Gated read.
   */
  getClientWorkoutAssignments(
    clientId: string,
  ): Promise<Result<CoachClientAssignment[], ApiError>>;

  /**
   * Swap the workout on an OPEN assignment in place
   * (`PATCH /trainers/me/clients/:clientId/workout-assignments/:id`, M18).
   * Works on ad-hoc rows AND programme occurrences. 403 `not_your_client`;
   * 404 `not_found`; 409 `not_swappable`; 422 `invalid_workout`/`same_workout`.
   * Online-direct (never the sync queue), like the other coach writes.
   */
  swapClientWorkoutAssignment(
    clientId: string,
    assignmentId: string,
    input: SwapWorkoutInput,
  ): Promise<Result<WorkoutAssignmentRow, ProgramApiError>>;

  /**
   * PER-140: the coach's OPEN single workouts (no programme) for one client
   * (`GET …/workout-assignments?scope=single`). A long sequence programme
   * fills the plain list's 20 rows, so the Programmes tab reads singles here.
   */
  getClientSingleWorkouts(
    clientId: string,
  ): Promise<Result<CoachClientAssignment[], ApiError>>;

  // ─── Loadout (spec-21) ─────────────────────────────────────────────────────
  //
  // All ONLINE-DIRECT — never routed through the sync queue. Two reasons, and
  // they are not the same reason:
  //
  //  • The preview and the scan are model-backed. Replaying a queued inference
  //    after a reconnect would spend a daily allowance on a request the user has
  //    long since abandoned, and both carry per-user ceilings that make a silent
  //    retry expensive rather than merely wasteful.
  //  • The saved-gym and variation writes are cheap, but they are inputs the user
  //    is actively reviewing. A queued create that surfaces its 409 duplicate
  //    name or 400 `EQUIPMENT_NOT_AVAILABLE` minutes later has no UI left to
  //    show it in.
  //
  // 402 arrives as `code: "entitlement_denied"` with the structured payload
  // (`upgradeTo: "premium_plus"`, `upgradePriceMonthly`); 422/429/503 arrive as
  // `code: "server"` distinguished by `status`, matching `estimateFromPhoto`.

  /** The caller's saved gyms (`GET /saved-gyms`), newest name order. */
  getSavedGyms(): Promise<Result<SavedGym[], LoadoutApiError>>;

  /**
   * `POST /saved-gyms`. **409 on a duplicate name** (per user, compared on
   * `lower(btrim(name))`) and 400 `UNKNOWN_EQUIPMENT_TYPE` naming the offending
   * ids — both recoverable in the picker, so both are distinguishable via
   * `status`.
   */
  createSavedGym(
    input: SavedGymInput,
  ): Promise<Result<SavedGym, LoadoutApiError>>;

  /** `PATCH /saved-gyms/:id`. Same 409/400 semantics as the create. */
  updateSavedGym(
    id: string,
    input: Partial<SavedGymInput>,
  ): Promise<Result<SavedGym, LoadoutApiError>>;

  /**
   * `DELETE /saved-gyms/:id`. **Variations survive a gym delete** — their
   * `source_gym_id` FK nulls out and `sourceGymName` reads null, so the saved
   * setup remains usable. Say so at the confirmation, or this reads as
   * destructive when it is not.
   */
  deleteSavedGym(id: string): Promise<Result<void, LoadoutApiError>>;

  /**
   * `POST /workouts/:id/loadout/preview` — adapt the workout and PERSIST NOTHING
   * (AC-3.5). Takes exactly one equipment source; see `LoadoutPreviewInput`.
   *
   * The model call is ~2.6 s typical, so bind the `adapting` step to this
   * request rather than to a timer.
   */
  previewLoadout(
    workoutId: string,
    input: LoadoutPreviewInput,
  ): Promise<Result<LoadoutPreview, LoadoutApiError>>;

  /**
   * `POST /workouts/:id/variations` — persist the reviewed plan under the parent.
   *
   * ⚠ Round-trip the preview's rows faithfully, `substitutionReason` included,
   * and set `isUserOverride: true` on any row the user picked from the picker's
   * incompatible list — otherwise the save 400s `EQUIPMENT_NOT_AVAILABLE`.
   */
  createWorkoutVariation(
    parentWorkoutId: string,
    input: CreateLoadoutVariationInput,
  ): Promise<Result<WorkoutVariationSummary, LoadoutApiError>>;

  /**
   * `PUT /workouts/:parentId/variations/:variationId` — replace an owned saved
   * setup in place after re-adaptation, preserving its id and session history.
   */
  replaceWorkoutVariation(
    parentWorkoutId: string,
    variationId: string,
    input: CreateLoadoutVariationInput,
  ): Promise<Result<WorkoutVariationSummary, LoadoutApiError>>;

  /**
   * `GET /workouts/:id/variations` — the parent's "Saved setups" list. Scoped to
   * variations the CALLER created, so a coach never sees an athlete's.
   */
  getWorkoutVariations(
    parentWorkoutId: string,
  ): Promise<Result<WorkoutVariationSummary[], LoadoutApiError>>;

  /**
   * `GET /exercises/substitutes` — the ranked feed behind the equipment-aware
   * swap picker, serving BOTH the Loadout review row and the standalone
   * in-session swap (AC-4.4).
   *
   * ⚠ `best` (compatible, ranked) and `others` (INCOMPATIBLE) are two different
   * claims — see `SubstitutesResult`. Do not merge or co-sort them. Omitting
   * `equipment` is legitimate and yields an empty `best`.
   */
  getExerciseSubstitutes(
    query: SubstitutesQuery,
  ): Promise<Result<SubstitutesResult, LoadoutApiError>>;

  /**
   * `POST /ai/equipment-scan` — a gym photo → a DRAFT equipment list the user
   * confirms (AC-2.3). Persists nothing; confirming never saves a gym.
   *
   * Ceiling is 6/day (429 `ai_daily_limit`). 503 `ai_unavailable` means Bedrock
   * is down and there is **no cheaper fallback** — say the scan is unavailable
   * and point at the manual picker. Do NOT say "try rephrasing": there is no
   * prompt to rephrase, and that copy is the existing mistake at
   * `QuickAddSheetContainer.tsx:267` / `SnapAISheetContainer.tsx:100`.
   */
  scanEquipment(
    input: EquipmentScanInput,
  ): Promise<Result<EquipmentScanDraft, LoadoutApiError>>;

  // -- PER-129 (APP-C1): coach forms reads --
  //
  // Writes (form create/edit, send rules, per-client setup, review) go through
  // the offline queue (`coachForms.command.ts`), never through this port.

  /** `GET /trainers/me/forms?include=templates`: library + current versions. */
  getCoachForms(): Promise<Result<CoachFormsLibrary, ApiError>>;
  /** `GET /trainers/me/forms/stats`: C10g "N/M" counts and totals. */
  getCoachFormStats(): Promise<Result<CoachFormStats, ApiError>>;
  /** `GET /trainers/me/form-schedules`: every send rule. */
  getCoachFormSchedules(): Promise<Result<FormSchedule[], ApiError>>;
  /** `GET /trainers/me/clients/:clientId/forms`: C3.3 "Sent to". */
  getCoachClientForms(
    clientId: string,
  ): Promise<Result<ClientForm[], ApiError>>;
  /** `GET /trainers/me/clients/:clientId/form-responses`, newest first. */
  getCoachFormResponses(
    clientId: string,
    opts?: { formId?: string; cursor?: string; limit?: number },
  ): Promise<Result<FormResponsesPage, ApiError>>;

  // -- PER-137 (APP-F1): progress photos, athlete side (BE-F1) --
  //
  // Deleting a set and the photo-sharing grant go through the offline queue
  // (`progressPhotos.command.ts`). Uploads run in their own step
  // (`processProgressPhotoUploads`), because files don't fit the JSON queue.

  /** `GET /users/me/progress-photos`: ready sets with view links. */
  getProgressPhotos(): Promise<Result<ProgressPhotosResponse, ApiError>>;
  /**
   * `POST /users/me/progress-photos` with `Idempotency-Key`: a retry with
   * the same key returns the same set, with fresh links for poses not done.
   */
  createProgressPhotoSet(
    input: CreateProgressPhotoSetInput,
    idempotencyKey: string,
  ): Promise<Result<CreatedProgressPhotoSet, ApiError>>;
  /** `POST /users/me/progress-photos/:setId/complete`. Idempotent. */
  completeProgressPhotoSet(
    setId: string,
  ): Promise<Result<ProgressPhotoSet, ApiError>>;
  /** PUT one photo straight to storage with the link's exact headers. */
  uploadProgressPhoto(
    upload: ProgressPhotoUpload,
    body: UploadFile,
  ): Promise<Result<void, ApiError>>;

  // -- PER-134 (APP-D3): Mealprint "Save as a plan" (BE-D3) --

  /**
   * `POST /nutrition/meal-plans {fromMealprintPlanId, name?}` with
   * `Idempotency-Key`: a list plan (no days) copied from an accepted
   * Mealprint day. Online only, like the rest of Mealprint. 403
   * `manual_meal_plans`, 404 `mealprint_plan_not_found`, 409
   * `plan_meal_nutrition_unavailable`.
   */
  savePlanFromMealprint(
    input: { fromMealprintPlanId: string; name?: string },
    idempotencyKey: string,
  ): Promise<Result<NutritionPlan, ApiError>>;

  // -- PER-143 (APP-I1): coach resources (BE-I1) --
  //
  // Link creates, assigns made offline and the athlete's opened stamps go
  // through the offline queue (`coachResources.command.ts`). Uploads need a
  // connection: create the upload, PUT the file, then create the resource.

  /** `GET /trainers/me/resources`: the coach's library, newest first. */
  getCoachResources(): Promise<Result<CoachResource[], ApiError>>;
  /** `POST /trainers/me/resources` with `Idempotency-Key`. */
  createCoachResource(
    input: NewResourceInput,
    idempotencyKey: string,
  ): Promise<Result<CoachResource, ResourceSaveError>>;
  /** `DELETE /trainers/me/resources/:id`: also removes it from every client. */
  archiveCoachResource(resourceId: string): Promise<Result<void, ApiError>>;
  /**
   * `POST /trainers/me/resources/assign`. A refusal keeps the server's
   * reason: 403 `resources_off` (C3.9 switch) or `not_your_client`, 404.
   */
  assignCoachResources(
    resourceIds: string[],
    clientIds: string[],
  ): Promise<Result<AssignResultData, AssignRefusal>>;
  /** `GET /trainers/me/clients/:clientId/resources`, with `openedAt`. */
  getCoachClientResources(
    clientId: string,
  ): Promise<Result<ClientResource[], ApiError>>;
  /** `DELETE /trainers/me/clients/:clientId/resources/:assignmentId`. */
  removeCoachClientResource(
    clientId: string,
    assignmentId: string,
  ): Promise<Result<void, ApiError>>;
  /** `POST /trainers/me/media/uploads` `{ purpose: "resource" }`. */
  createCoachResourceUpload(
    contentType: string,
    bytes: number,
    idempotencyKey: string,
  ): Promise<Result<ResourceMediaUpload, ApiError>>;
  /** PUT the file straight to storage with the link's exact headers. */
  putCoachResourceFile(
    upload: NonNullable<ResourceMediaUpload["upload"]>,
    body: UploadFile,
  ): Promise<Result<void, ApiError>>;
  /** `GET /users/me/resources`: the athlete's, from every active coach. */
  getMyResources(): Promise<Result<AthleteResource[], ApiError>>;

  // -- PER-125 (APP-A2): invited clients and C3.9 settings, coach (BE-A1) --
  //
  // Profile, set-up and settings writes go through the offline queue
  // (`coachClientProfiles.command.ts`). Issuing, resending or cancelling a
  // code, copy-from and the declaration need a connection (design A D6).

  /** `GET /trainers/me/client-profiles?status=invited`. */
  getInvitedClientProfiles(): Promise<Result<ClientProfileList, ApiError>>;
  /** `GET /trainers/me/client-profiles/:id`: profile, set-up and code. */
  getClientProfile(id: string): Promise<Result<ClientProfileDetail, ApiError>>;
  /**
   * `POST …/:id/invite` with `Idempotency-Key`: issues the code, or on
   * resend expires the old one and issues a new one (7 days).
   */
  issueClientInvite(
    id: string,
    idempotencyKey: string,
  ): Promise<Result<IssuedInvite, CoachClientApiError>>;
  /** `DELETE …/:id/invite`: expires the code, status `cancelled`. */
  cancelClientInvite(id: string): Promise<Result<void, CoachClientApiError>>;
  /** `POST …/:id/setup/copy-from` from one of the coach's active clients. */
  copyClientSetup(
    id: string,
    sourceClientId: string,
  ): Promise<Result<ClientProfileDetail, CoachClientApiError>>;
  /** `GET /trainers/me/declaration`. */
  getCoachDeclaration(): Promise<Result<CoachDeclarationStatus, ApiError>>;
  /** `POST /trainers/me/declaration`, idempotent. */
  acceptCoachDeclaration(
    statementVersion: string,
    statementTextHash: string | null,
    idempotencyKey: string,
  ): Promise<Result<CoachDeclarationStatus, CoachClientApiError>>;
  /** `GET /trainers/me/clients/:clientId/settings` (defaults when none). */
  getClientSettings(
    clientId: string,
  ): Promise<Result<ClientSettings, ApiError>>;
  /** `GET /trainers/me/meal-plans`: the coach's plans for C11p. */
  getSetupMealPlans(): Promise<Result<SetupMealPlan[], ApiError>>;
  /** `GET /trainers/me/resources`: the coach's library for C11q. */
  getSetupResources(): Promise<Result<SetupResource[], ApiError>>;

  // -- PER-135 (APP-D4): coach meal plans on a client (BE-D2) --
  //
  // Library edits go through the plans queue (`nutritionPlans.command.ts`);
  // these client actions need a connection.

  /** `GET /trainers/me/clients/:clientId/meal-plans`: plans, usage, target. */
  getCoachClientMealPlans(
    clientId: string,
  ): Promise<Result<CoachClientMealPlans, ApiError>>;
  /** `POST …/meal-plans` with `Idempotency-Key`: send a plan with a note. */
  assignCoachMealPlan(
    clientId: string,
    planId: string,
    note: string | null,
    idempotencyKey: string,
  ): Promise<Result<void, ApiError>>;
  /** `PATCH …/meal-plans/:assignmentId`: change the note. */
  updateCoachPlanNote(
    clientId: string,
    assignmentId: string,
    note: string | null,
  ): Promise<Result<void, ApiError>>;
  /** `DELETE …/meal-plans/:assignmentId`: the client stops seeing it. */
  removeCoachPlanAssignment(
    clientId: string,
    assignmentId: string,
  ): Promise<Result<void, ApiError>>;
  /** `POST …/recipes/:recipeId/share`: the client gets their own copy. */
  shareCoachRecipe(
    clientId: string,
    recipeId: string,
  ): Promise<Result<CoachRecipeShare, ApiError>>;
  /** `GET …/adherence?window=7d` → calories, when the coach tracks them. */
  getCoachClientCalorieAdherence(
    clientId: string,
  ): Promise<Result<CoachCalorieAdherence | null, ApiError>>;

  // -- PER-138 (APP-F2): a client's progress photos, coach side (C3.4) --

  /**
   * `GET /trainers/me/clients/:clientId/progress-photos`: the client's ready
   * sets with 5-minute view links. A 403 carries `denial` (switch off, not
   * shared, coaching ended) so the tab can say which.
   */
  getCoachClientProgressPhotos(
    clientId: string,
  ): Promise<Result<CoachProgressPhotos, CoachPhotosApiError>>;

  // -- PER-136 (APP-E1): coach-client messages (BE-E1b) --

  /**
   * `POST /chat/token`: a 24-hour Stream token for the caller's own Stream
   * user. 503 `chat_not_configured` / `chat_unavailable`, 403
   * `chat_not_available` (no active or frozen channel).
   */
  getChatToken(): Promise<Result<ChatToken, ApiError>>;
  /**
   * PER-246: ask again for a message's translation. `translation` is
   * unchecked: `ChatTransportPort.checkTranslation` says whether it is ours.
   */
  retryChatTranslation(
    channelId: string,
    messageId: string,
  ): Promise<Result<ChatTranslationAnswer, ApiError>>;
  /** PER-246: say a message's translation reads wrong. Sends no text. */
  reportChatTranslation(
    channelId: string,
    messageId: string,
  ): Promise<Result<void, ApiError>>;
  /**
   * PER-246: say translated text reads wrong. `ids` are every translation its
   * line stands for: one report. Sends no text.
   */
  reportTranslation(ids: readonly string[]): Promise<Result<void, ApiError>>;
  /**
   * PER-246: where translation stands with each coach or client who uses
   * another language. Empty while it is switched off.
   */
  getTranslationConsents(): Promise<Result<TranslationConsent[], ApiError>>;
  /**
   * PER-246: the client's answer for one coach, and where everything then
   * stands. 409 `consent_wording_changed`: this app asks in older words.
   */
  saveTranslationConsent(
    relationshipId: string,
    choice: TranslationConsentChoice,
    source: TranslationConsentSource,
  ): Promise<Result<TranslationConsent[], ApiError>>;
  /**
   * `GET /chat/channels`: the caller's coaching channels. Coaches see active
   * and frozen; athletes active only.
   */
  getChatChannels(): Promise<Result<ChatChannel[], ApiError>>;

  // -- PER-131 (APP-C3 part 2): coach Notifications, Today and settings --

  /** `GET /trainers/me/notifications?limit=200`: the latest 200 events. */
  getCoachNotifications(): Promise<Result<CoachFeedPage, ApiError>>;
  /** `GET /trainers/me/today`: queue, counts, schedule and strip. */
  getCoachToday(): Promise<Result<CoachTodayPayload, ApiError>>;
  /** `GET /trainers/me/notification-settings` (C6). */
  getCoachNotificationSettings(): Promise<
    Result<CoachNotificationSettings, ApiError>
  >;
  /**
   * `PUT /trainers/me/notification-settings`. Raw, so a 409 carries the
   * server's copy (`current`) and a 400 its `code` and `message`.
   */
  putCoachNotificationSettings(
    input: CoachNotificationSettingsInput,
  ): Promise<Result<CoachNotificationSettings, CoachSettingsSaveError>>;
  // -- PER-142 (APP-H2): a client's training review, coach side (BE-H1) --

  /**
   * `GET /trainers/me/clients/:clientId/training-review?window=7d`: Worked
   * (7 days), Strength over 4 weeks and PRs hit. A 403 / 404 means the
   * coach can no longer see this client.
   */
  getCoachClientTrainingReview(
    clientId: string,
  ): Promise<Result<CoachTrainingReview, ApiError>>;

  // -- PER-153: Stream push devices through the server --

  /**
   * `POST /chat/devices`: give this phone's push token to the caller (the
   * server takes it off any other user first). Athletes only: 403
   * `chat_push_coach` for coaches, 403 `chat_not_available` without a chat.
   */
  registerChatDevice(input: {
    token: string;
    provider: "apn" | "firebase";
  }): Promise<Result<void, ApiError>>;
  /**
   * `POST /chat/devices/remove`: remove the caller's own device. 404
   * `device_not_found` when another user holds it.
   */
  removeChatDevice(token: string): Promise<Result<void, ApiError>>;
  /**
   * `POST /chat/devices/release`: unauthenticated. Release this phone's token
   * from whoever holds it (signed out while offline). Unknown tokens are fine.
   */
  releaseChatDevice(token: string): Promise<Result<void, ApiError>>;

  // -- PER-157: reopening Mealprint shows the last result --

  /**
   * `GET /nutrition/ai/mealprint/recent?kind=&date=`: the newest stored One
   * meal or Whole day result for the day, or null when there's none that
   * still fits. No AI call, no cost. 402 without Premium+.
   */
  getRecentMealprint(
    kind: RecentMealprintKind,
    date: string,
  ): Promise<Result<RecentMealprint | null, ApiError>>;

  // -- PER-144 part 2 (APP-I2 on iPhone): calendar, sessions, bookings --

  /** `GET /trainers/me/calendar?from=&to=` (at most 62 days). */
  getCoachCalendar(
    from: string,
    to: string,
  ): Promise<Result<CoachCalendarRange, ApiError>>;
  /** `POST /trainers/me/sessions`, keyed. Raw, so 422/404 reach the form. */
  createCoachSession(
    input: NewCoachSession,
    idempotencyKey: string,
  ): Promise<Result<CoachSessionWrite, CoachSessionWriteError>>;
  /** `PATCH /trainers/me/sessions/:id?scope=`. A 409 carries `current`. */
  updateCoachSession(
    id: string,
    patch: CoachSessionPatch,
    scope: SessionScope,
  ): Promise<Result<CoachSessionWrite, CoachSessionWriteError>>;
  /** `DELETE /trainers/me/sessions/:id?scope=` (idempotent, 204). */
  cancelCoachSession(
    id: string,
    scope: SessionScope,
  ): Promise<Result<void, ApiError>>;
  /** `GET /users/me/coach-sessions` (the next 62 days by default). */
  getMyCoachSessions(): Promise<Result<MyCoachSessions, ApiError>>;

  // -- PER-155: Library → Resources "Shared with" --

  /**
   * `GET /trainers/me/resources/shared-with`: for each of the coach's own
   * resources, the clients (active relationships only) who have it now.
   * Resources nobody has are absent.
   */
  getCoachResourceShares(): Promise<Result<ResourceShares[], ApiError>>;

  // -- PER-154: the athlete's past forms ("Done and missed") --

  /**
   * `GET /users/me/form-history?limit=50`: completed responses (answers,
   * questions and the coach's reply) and missed forms, newest first, plus
   * the repeating forms a coach has paused for them.
   */
  getMyFormHistory(): Promise<Result<AthleteFormHistory, ApiError>>;
  /** `GET /users/me/media/:mediaId`: a past response's photo (owner only). */
  getMyMediaView(mediaId: string): Promise<Result<MediaView, ApiError>>;

  // -- PER-159: coach client Overview / Training sections --

  /** `GET /trainers/me/clients/:clientId/training-week`: last 7 days. */
  getCoachClientTrainingWeek(
    clientId: string,
  ): Promise<Result<CoachClientTrainingWeek, ApiError>>;
  /** `GET /trainers/me/clients/:clientId/coach-changes`: this coach's. */
  getCoachClientChanges(
    clientId: string,
  ): Promise<Result<CoachClientChanges, ApiError>>;

  // -- PER-128: the coach's AI weekly summary --

  /**
   * `GET /trainers/me/clients/:clientId/ai-summary` (PER-156): the shared
   * cached summary, generated on read when one is due. 403 not your client,
   * 402 no AI access, 429 / 503 only when nothing is cached.
   */
  getCoachClientWeeklySummary(
    clientId: string,
  ): Promise<Result<CoachWeeklySummary, ApiError>>;

  // -- PER-177: meal detail --

  /**
   * `GET /meals/:id`: one saved meal with its items, each carrying its food
   * or recipe so the meal page can list every ingredient. 404 → not found.
   */
  getMeal(id: string): Promise<Result<Meal, ApiError>>;

  // -- PER-213: coach iPhone client Body and Notes tabs --

  /**
   * `GET /trainers/me/clients/:clientId/measurements`: the client's body
   * measurements, newest first (the Body tab's table). Gated by an active
   * relationship (403 `not_your_client`); the read is audited.
   */
  getClientMeasurements(
    clientId: string,
    params?: PaginationParams,
  ): Promise<Result<ApiMeasurement[], ApiError>>;
  /**
   * `GET /trainers/me/clients/:clientId/notes-timeline` (PER-218): this
   * coach's private notes, sent briefs and past session notes for the
   * client, newest first. 403 not your client; 404 on a server without it.
   */
  getCoachClientNotesTimeline(
    clientId: string,
  ): Promise<Result<CoachClientNotesTimeline, ApiError>>;

  // -- PER-214: coach iPhone Quick edit --

  // -- PER-262: a client's workouts, opened and changed by their coach --

  /**
   * `GET /trainers/me/clients/:clientId/workouts`: one row per workout in each
   * programme, in programme order, then the single workouts.
   */
  getClientWorkouts(
    clientId: string,
  ): Promise<Result<ClientWorkouts, ClientWorkoutError>>;
  /**
   * `GET /trainers/me/clients/:clientId/workouts/:workoutId`. The id can be the
   * Library copy's, the client's version's or a one-time copy's: the server
   * finds what the client does next. 404 `workout_not_on_plan`; 403
   * `training_plan_off`.
   */
  getClientWorkout(
    clientId: string,
    workoutId: string,
  ): Promise<Result<ClientWorkout, ClientWorkoutError>>;
  /**
   * `PUT …/workouts/:workoutId`: all of it saves, or none of it does. 409
   * `workout_changed` when it moved on since it was opened.
   */
  saveClientWorkout(
    clientId: string,
    workoutId: string,
    input: SaveClientWorkoutInput,
  ): Promise<Result<SavedClientWorkout, ClientWorkoutError>>;
  /** `DELETE …/workouts/:workoutId/version`: back to the Library copy. */
  removeClientWorkoutVersion(
    clientId: string,
    workoutId: string,
    input: { revision: string; replyFollows?: boolean },
  ): Promise<Result<SavedClientWorkout, ClientWorkoutError>>;
  /**
   * `GET /trainers/me/clients/:clientId/sessions/:sessionId`: finished
   * workouts only. 403 `not_shared` when the client doesn't share workouts.
   */
  getClientFinishedWorkout(
    clientId: string,
    sessionId: string,
  ): Promise<Result<FinishedWorkout, ClientWorkoutError>>;

  // -- PER-212: what the athlete lets each coach see --

  /**
   * `PUT /clients/me/relationships/:relationshipId/sharing`: replace what
   * the athlete lets this coach see (every area). 404 when the relationship
   * isn't the caller's active or pending one with a human coach.
   * PER-239: `consentVersion` is the consent copy the app shows
   * (`CONSENT_VERSION`); the server logs it and stores Sleep only from
   * `v2-2026-12` or later.
   */
  updateCoachSharing(
    relationshipId: string,
    areas: SharingAreas,
    consentVersion: string,
  ): Promise<Result<{ relationshipId: string; areas: SharingAreas }, ApiError>>;

  // -- PER-216: coach iPhone You --

  /**
   * `GET /trainers/me/practice` (PER-217): the coach's practice numbers for
   * this local month. 403 for a non-coach.
   */
  getCoachPractice(): Promise<Result<CoachPractice, ApiError>>;

  // -- PER-191: coach iPhone client tabs --

  /**
   * `GET /trainers/me/clients/:clientId/adherence?window=42d` → `training`:
   * C3.1c's "6-wk" cell, done out of this coach's target. Null when Training
   * isn't tracked or isn't shared.
   */
  getCoachClientSixWeekTraining(
    clientId: string,
  ): Promise<Result<{ done: number; target: number | null } | null, ApiError>>;

  // -- PER-189: coach iPhone client Habits tab --

  /**
   * `GET /trainers/me/clients/:clientId/habits-week?days=28` (PER-218's
   * route): each habit and the days it was done in the last 28. 403 with
   * "Not shared" when the client doesn't share Habits and steps, or
   * `habits_off` when the coach switched Habits off for this client.
   */
  getCoachClientHabits(
    clientId: string,
  ): Promise<Result<CoachClientHabits, ApiError>>;
}

/** A refused session write, with the server's body for the form. */
export type CoachSessionWriteError = ApiError & {
  serverCode?: string;
  body?: unknown;
  /** 409: the server's copy of the session, when it sent one. */
  current?: CoachSession | null;
};

/** A refused settings save, with what the server said. */
export type CoachSettingsSaveError = ApiError & {
  serverCode?: string;
  serverMessage?: string;
  /** 409 `revision_conflict`: the server's copy, when it sent one. */
  current?: CoachNotificationSettings | null;
};

/** An invited-client call refused with the server's own `code`. */
export type CoachClientApiError = ApiError & { serverCode?: string };

/**
 * Every `code` the Loadout handlers actually put on the wire.
 *
 * ⚠ **Transcribed from the handlers, NOT from the repository's result unions.** An
 * earlier version of this list said `duplicate_name` / `unknown_equipment`, which
 * are `SavedGymCreateResult` *statuses* — internal to
 * `savedGymRepository.ts` and never serialised. The handlers translate them to
 * `SAVED_GYM_NAME_TAKEN` / `UNKNOWN_EQUIPMENT_TYPE`, so the container branch this
 * type exists to enable (rename on a 409) could never have fired. Regenerate with:
 *
 *   grep -rn 'code: "' microservices/core/src/application/loadout
 *
 * A `const` array rather than a bare union so the adapter can check membership at
 * runtime — the cast it used instead made the "unknown codes surface as a type
 * error" promise below untrue, including letting `ENTITLEMENT_DENIED` land here off
 * the 402 path.
 */
export const LOADOUT_ERROR_CODES = [
  // preview
  "EQUIPMENT_CONTEXT_REQUIRED",
  "EMPTY_EQUIPMENT_CONTEXT",
  // preview + create-variation
  "PARENT_IS_A_VARIATION",
  "UNKNOWN_SAVED_GYM",
  "UNKNOWN_EQUIPMENT_TYPE",
  // create-variation
  "EXERCISE_NOT_VISIBLE",
  "UNKNOWN_SUBSTITUTED_FROM_EXERCISE",
  "EQUIPMENT_NOT_AVAILABLE",
  // saved gyms
  "SAVED_GYM_NAME_TAKEN",
  // shared
  "not_found",
] as const;

export type LoadoutErrorCode = (typeof LOADOUT_ERROR_CODES)[number];

export function isLoadoutErrorCode(value: unknown): value is LoadoutErrorCode {
  return (
    typeof value === "string" &&
    (LOADOUT_ERROR_CODES as readonly string[]).includes(value)
  );
}

/**
 * `ApiError` plus the Loadout endpoints' flat domain `code`.
 *
 * The Loadout handlers answer `{ code, message }` on their recoverable 400s, and
 * each code has a DIFFERENT remedy in the flow — rename the gym
 * (`SAVED_GYM_NAME_TAKEN`), re-pick the kit (`UNKNOWN_EQUIPMENT_TYPE`), acknowledge
 * the override (`EQUIPMENT_NOT_AVAILABLE`), go to the parent
 * (`PARENT_IS_A_VARIATION`). Collapsing them into one generic server error leaves
 * the container with nothing to branch on, which is exactly how a reviewed
 * adaptation gets lost to an unexplained failure.
 *
 * Absent when the body carried no recognised code — the AI endpoints answer
 * `{ error: "ai_daily_limit" }` and signal through `status`, and 402 carries its own
 * structured entitlement payload.
 */
export type LoadoutApiError = ApiError & {
  loadoutCode?: LoadoutErrorCode;
};

/**
 * `ApiError` extended for `PUT /nutrition/preferences`, whose 400 answers a FLAT
 * `{ code: "INVALID_PREFERENCE", field, value, message }` body rather than the
 * usual `{ error }`.
 *
 * ⚠ **Without this the failure is invisible.** `mapHttpErrorToApiError` reads its
 * message from `body.error` and falls back to `statusText`, which React Native
 * leaves as the empty string — so a rejected save surfaced as a blank error with
 * nothing to show the user and nothing to branch on. The same defect
 * `requestLoadout` exists to fix.
 *
 * `preferenceField` is the offending field name. Undefined for transport/auth
 * errors and for any 400 whose body carried no field.
 */
export type MealprintApiError = ApiError & {
  preferenceField?: string;
};

/**
 * The plan-domain error codes carried on `accept`/`replace`/`patch`/`get`'s flat
 * `{ error: string, ... }` 400/404/409/422 bodies — see each handler's
 * docstring in `microservices/core/src/application/nutrition/mealprint/plans/`.
 *
 * `unresolvableItems` is populated ONLY for `unresolvable_items` — the raw
 * `"food:<id>"`/`"recipe:<id>"`/`"meal:<id>"` strings, unparsed; pass them
 * through `unresolvableCandidateIds` (domain model) to get bare ids.
 * `activePlanDate` is populated ONLY for `active_plan_exists`.
 *
 * `meal_not_found` and `meal_already_logged` are `replace`-only: the read
 * handlers 404 with the shared `not_found` above, never `meal_not_found`.
 * Without a code here, `isMealPlanErrorCode` can't recognise the string and
 * `PlanTodayContainer` has nothing to branch on — the raw wire string would
 * leak as copy (see that container's docstring).
 */
export const MEAL_PLAN_ERROR_CODES = [
  "unresolvable_items",
  "avoidance_violation",
  "portion_violation",
  "active_plan_exists",
  "not_found",
  "no_targets",
  "meal_not_found",
  "meal_already_logged",
] as const;

export type MealPlanErrorCode = (typeof MEAL_PLAN_ERROR_CODES)[number];

export function isMealPlanErrorCode(
  value: unknown,
): value is MealPlanErrorCode {
  return (
    typeof value === "string" &&
    (MEAL_PLAN_ERROR_CODES as readonly string[]).includes(value)
  );
}

export type MealPlanApiError = ApiError & {
  planErrorCode?: MealPlanErrorCode;
  unresolvableItems?: readonly string[];
  activePlanDate?: string;
};

/** Body for `PATCH …/workout-assignments/:id` (M18 Swap). */
export type SwapWorkoutInput = {
  workoutId: string;
};

/**
 * One OPEN assignment resolved to its concrete workout — the coach-side
 * "Upcoming sessions" row (M18). Mirrors the backend `CoachClientAssignment`.
 */
export type CoachClientAssignment = {
  assignmentId: string;
  workoutId: string;
  name: string | null;
  estimatedDurationMinutes: number | null;
  dueDate: string | null;
  status: "assigned" | "started" | "completed" | "skipped";
  isProgrammeOccurrence: boolean;
  occurrenceIndex: number | null;
  isSwapped: boolean;
  /**
   * PER-112: position in a `sequence` programme's order (Next = the lowest
   * open one). Absent for dated and single workouts.
   */
  sequenceIndex?: number;
};

/**
 * `ApiError` extended with the structured programs-domain `code` the
 * backend returns on a flat `{ code, message }` error body (create/update/
 * delete/assign/unassign-workout). `programCode` is undefined for
 * transport/auth errors that don't carry a domain code.
 */
export type ProgramApiError = ApiError & {
  programCode?:
    | "invalid_workouts"
    | "not_found"
    | "PROGRAM_HAS_LIVE_ASSIGNMENTS"
    | "not_your_client"
    | "already_assigned"
    | "PROGRAM_EMPTY"
    | "invalid_workout"
    | "not_deletable"
    // M18 Swap
    | "not_swappable"
    | "same_workout"
    // PER-140 "Me" (POST /users/me/program-assignments)
    | "planning_not_available"
    | "coach_subscription_required";
};

/**
 * Raw DB row returned by
 * `POST /trainers/me/clients/:clientId/workout-assignments`.
 */
export type WorkoutAssignmentRow = {
  id: string;
  clientId: string;
  workoutId: string;
  assignedBy: string;
  dueDate: string | null;
  showInPlan: boolean;
  showInLibrary: boolean;
  trainerNotes: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
};

/**
 * `ApiError` extended with the structured goal-domain `code` the coach
 * on-behalf goal write/edit returns on a flat `{ code, message }` body.
 * `goalCode` is undefined for transport/auth errors that carry no domain code.
 * `not_assigner` (403) is the edit-own guard; `goal_not_found` a raced delete;
 * `no_fields` an empty PUT body.
 */
export type GoalApiError = ApiError & {
  goalCode?: "not_assigner" | "goal_not_found" | "no_fields";
};

/**
 * A row of the shared `goal_types` reference catalog (`GET /goal-types`). Feeds
 * the coach's goal-type picker so assigning a goal is a selection, not a raw
 * UUID entry. `category` groups the picker; `iconName` is an optional glyph key.
 */
export type GoalType = {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  iconName: string | null;
};

/** Body for `POST /trainers/me/clients/:clientId/goals` (coach on-behalf). */
export type AssignClientGoalInput = {
  goalTypeId: string;
  priority?: number;
  isActive?: boolean;
  targetDate?: string;
  notes?: string;
};

/** Body for `PUT /trainers/me/clients/:clientId/goals/:id` (edit-own). */
export type UpdateClientGoalInput = {
  priority?: number;
  isActive?: boolean;
  targetDate?: string;
  notes?: string;
};

/** Body for `POST /trainers/me/clients/:clientId/notes` (private coach note). */
export type CreateClientNoteInput = {
  content: string;
  title?: string;
  noteType?: string;
};

/** Body for `PUT /trainers/me/clients/:clientId/notes/:noteId`. */
export type UpdateClientNoteInput = {
  content?: string;
  title?: string;
  noteType?: string;
};

/** Body for `POST /trainers/me/clients/:clientId/brief` (M17 Send brief). */
export type SendClientBriefInput = {
  /** Free-text brief body, 1–500 chars (trimmed server-side). */
  message: string;
};

/**
 * Minimal slice of the created `coach_brief` notification row the send
 * endpoint returns — the sheet only needs delivery confirmation.
 */
export type SentClientBrief = {
  id: string;
};

// -- API data shapes (mirror backend response types) --

export type CreateHabitCompletionInput = {
  goalId: string;
  /** ISO date/datetime of the toggled day; defaults to now server-side. */
  date?: string;
  value?: number;
};

export type DeleteHabitCompletionInput = {
  goalId: string;
  date?: string;
};

/**
 * A single habit category from GET /users/me/habits/config (self) or
 * GET /trainers/me/clients/:clientId/habits/config (coach). Mirrors the backend
 * `HabitConfigView` (habitConfigRepository.ts) as it flows through the config
 * handlers. `assignedByUserId` is only present on the trainer GET (the coach UI
 * needs it to render attribution); undefined on the self GET.
 *
 * `pending` is the backend's `{ from, config }` envelope — `from` is the Monday
 * the queued edit promotes, `config` the queued fields (`targetValue` /
 * `daysPerWeek` / `tolerancePct`, or `{ enabled: false }` for a queued disable).
 */
export type HabitConfigEntry = {
  category: string;
  enabled: boolean;
  goalId: string | null;
  assignedByCoach: boolean;
  /**
   * The assigning coach's display name for the attribution badge (Phase 11).
   * Null for self-set habits / a nameless coach profile.
   */
  assignedByName?: string | null;
  /** Only on the trainer GET — the coach that assigned the habit (or null). */
  assignedByUserId?: string | null;
  locked: boolean;
  targetValue: number;
  unit: string;
  period: string;
  completionRule: string;
  daysPerWeek: number | null;
  tolerancePct: number | null;
  pending: {
    from: string;
    config: Record<string, unknown>;
  } | null;
};

/** Body for PUT .../habits/:category/config (self + coach). */
export type ConfigureHabitInput = {
  targetValue: number;
  daysPerWeek?: number;
  tolerancePct?: number;
};

/** Wire shape for body_measurements (decimal columns arrive as strings). */
export type ApiMeasurement = {
  id: string;
  userId: string;
  /** NULL = self-logged; set to the trainer's id when a coach logged it. */
  loggedByUserId: string | null;
  weightKg: string | null;
  bodyFatPercentage: string | null;
  chestCm: string | null;
  waistCm: string | null;
  hipsCm: string | null;
  leftArmCm: string | null;
  rightArmCm: string | null;
  leftThighCm: string | null;
  rightThighCm: string | null;
  notes: string | null;
  measuredAt: string | null;
};

/** POST /measurements body — all optional; the weigh-in sheet sends weight/fat/notes. */
export type LogMeasurementInput = {
  weightKg?: number;
  bodyFatPercentage?: number;
  chestCm?: number;
  waistCm?: number;
  hipsCm?: number;
  leftArmCm?: number;
  rightArmCm?: number;
  leftThighCm?: number;
  rightThighCm?: number;
  notes?: string;
  /**
   * ISO timestamp of when the reading was actually taken. Omitted for
   * interactive weigh-ins (the server stamps NOW); set by the HealthKit→server
   * push so a reading imported days later still lands on the right trend day.
   */
  measuredAt?: string;
};

/**
 * Wire shape for `sleep_data` (20-sleep-quicklog). Mirrors the backend's
 * Drizzle-returned row 1:1 — camelCase columns, no field mapping needed.
 * The stage-breakdown columns (`qualityScore`/`deepSleepMinutes`/etc.) exist
 * on the table but are never populated by the manual quick-log (v1 is
 * duration-only) — they're `null` on every manually-logged row.
 */
export type ApiSleep = {
  id: string;
  userId: string;
  sleepDate: string;
  durationMinutes: number | null;
  qualityScore: number | null;
  deepSleepMinutes: number | null;
  lightSleepMinutes: number | null;
  remSleepMinutes: number | null;
  awakeMinutes: number | null;
  sleepStart: string | null;
  sleepEnd: string | null;
  dataSource:
    | "apple_health"
    | "google_fit"
    | "fitbit"
    | "samsung_health"
    | "garmin"
    | "manual"
    | null;
  createdAt: string | null;
};

/**
 * POST /health/sleep body (20-sleep-quicklog, Decision D1: duration input).
 * `sleepStart`/`sleepEnd` are the synthesised HealthKit-style window (wake
 * anchored at 07:00 local on `sleepDate`, `start = end - duration`) — optional
 * on the wire since the backend derives nothing from them beyond storage.
 */
export type LogSleepInput = {
  sleepDate: string;
  durationMinutes: number;
  sleepStart?: string;
  sleepEnd?: string;
};

export type ApiProfile = {
  id: string;
  email: string;
  fullName: string | null;
  role: "user" | "personal_trainer" | "physiotherapist" | "admin";
  fitnessLevel: "beginner" | "intermediate" | "advanced" | "elite" | null;
  /** ISO date string (`YYYY-MM-DD`) or null. Backend accepts this on PATCH
   *  (M0); surfaced on the wire type when Edit Profile started writing it
   *  (08-profile-settings STORY-010). Age is derived client-side, never stored. */
  dateOfBirth?: string | null;
  /** M9: biological-sex input for the Fuel Targets TDEE calculator. Backend
   *  accepts this on PATCH (validated to the three literals + null-to-clear);
   *  null = never set. */
  gender?: "male" | "female" | "other" | null;
  /** M9: height in cm, another TDEE calculator input. Backend has accepted
   *  this on PATCH since M0 (`profiles.height_cm`); added to the wire type
   *  when Edit Profile started writing it. null = never set. */
  heightCm?: number | null;
  /** Independent per-field display-unit preferences — users routinely mix
   *  units (e.g. kg for weight, ft/in for height), so a single combined
   *  metric/imperial toggle can't express the common case. Backend accepts
   *  both on PATCH (`profiles.weight_unit`/`profiles.height_unit`,
   *  migration 20260701120000_split_preferred_units.sql). */
  weightUnit?: "kg" | "lb";
  heightUnit?: "cm" | "ftin";
  avatarUrl: string | null;
  /** M6 PR-4: visibility flag. Backend has accepted this on PATCH from M0;
   *  added to the wire type when Edit Profile started writing it. */
  isProfilePublic?: boolean;
  /** Whether bundled templates appear in the user's workout library. */
  showTemplateWorkouts?: boolean;
  /** PER-246: the language of the app, notifications and emails. */
  language?: "en" | "de" | null;
  /** PER-246: the food market for search and Mealprint; null = never set. */
  nutritionMarket?: SupportedLocale | null;
  createdAt: string;
  updatedAt: string;
  /**
   * Cluster 2b (account-deletion soft-delete): non-null while the account
   * is in its 30-day post-deletion grace period. See
   * `ProfilePageProfile.deletedAt` (`domain/models/profilePage.ts`) for the
   * gating consumer — that's the shape the restore-account flow actually
   * reads; this field is carried here too for wire-type parity with
   * `GET /profile`. Optional/back-compat, same as there.
   */
  deletedAt?: string | null;
  /** Purge date when `deletedAt` is set. See `ProfilePageProfile.purgeAfter`. */
  purgeAfter?: string | null;
};

/**
 * Wire shape for a workout. The M2 backend emits camelCase via Drizzle,
 * so `ApiWorkout` and the domain `Workout` model are structurally
 * identical — the adapter passes payloads through without mapping.
 */
export type ApiWorkout = Workout;

/** M2: query params for the GET /workouts list endpoint. */
export type GetWorkoutsParams = {
  type?: WorkoutListType;
  limit?: number;
  offset?: number;
  /**
   * Trainer-only de-crowding: when true (with type="mine"), the backend
   * restricts to workouts the caller authored AND flagged owner-visible.
   * Sent only for trainers; absent => unchanged behaviour.
   */
  ownerLibraryOnly?: boolean;
};

/**
 * M2: list response. Mirrors the backend's double-envelope `{ data, meta }`
 * after the adapter unwraps once. `quota` is only present when the
 * request was for `type='mine'`; absent for `assigned` / `default`.
 */
export type GetWorkoutsResult = {
  workouts: Workout[];
  total: number;
  quota: WorkoutQuota | null;
};

export type ApiSession = {
  personalRecords?: readonly import("./storage.port").RecordResponseSummaryPR[];
  workoutsThisMonth?: number | null;
  id: string;
  /** The id the phone that recorded it gave it (`RecordSessionInput`). */
  clientSessionId?: string | null;
  userId: string;
  workoutId: string | null;
  name: string | null;
  status: "in_progress" | "completed" | "cancelled";
  startedAt: string;
  completedAt: string | null;
  totalDurationSeconds: number | null;
  activityEnvironment?: "indoor" | "outdoor" | null;
  locationName?: string | null;
  userNotes: string | null;
  createdAt: string;
  updatedAt: string;
  /**
   * Nested session-exercise list. M3 backend's `GET /sessions/:id`
   * returns the parent session row joined with its `session_exercises`
   * children (see `microservices/core/src/application/repositories/
   * sessionRepository.ts:38` `getById`). Optional on the type because
   * list responses (`GET /sessions`) emit the flat row only — only
   * single-session reads include the nested array.
   */
  exercises?: ApiSessionExercise[];
};

/**
 * M3 wire shape for a session_exercise row. Mirrors the columns
 * selected by `SessionRepository.getById` (sessionRepository.ts:56)
 * — including the M3-additive columns `superset_group`,
 * `is_substituted`, `original_exercise_id`.
 */
export type ApiSessionExercise = {
  id: string;
  sessionId: string;
  exerciseId: string;
  sortOrder: number;
  supersetGroup: number | null;
  isSubstituted: boolean;
  originalExerciseId: string | null;
  notes: string | null;
  createdAt: string;
};

/**
 * M3 wire shape for a personal_records row. The `recordType` enum is
 * the canonical Postgres `record_type` enum (`packages/db/src/schema.
 * ts:60`). M3's server-side detection writes `1rm` only; M4 may
 * extend.
 */
export type ApiPersonalRecord = {
  id: string;
  userId: string;
  exerciseId: string;
  recordType: PersonalRecordType;
  /** Wire format is decimal string (e.g. `"120.50"`). Parse on read. */
  value: string;
  setId: string | null;
  achievedAt: string;
};

export type PersonalRecordType =
  | "1rm"
  | "3rm"
  | "5rm"
  | "10rm"
  | "max_reps"
  | "max_weight"
  | "best_time"
  | "longest_distance";

export type ApiExercise = {
  id: string;
  name: string;
  /** Sent only when another language was asked for (PER-246). */
  nameEn?: string;
  description: string | null;
  instructions: string | null;
  category: string;
  difficultyLevel: string;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  equipmentRequired: string[];
  /** Added M0. Backend emits these on GET /exercises and GET /exercises/:id. */
  videoUrl: string | null;
  thumbnailUrl: string | null;
  /**
   * Present on some backend responses (pre-M0) but no longer set by
   * the M0 backend — it derives isCustom client-side from `createdBy
   * !== null`. Kept optional on the wire type so adapters stay
   * tolerant of either shape during the transition.
   */
  isCustom?: boolean;
  createdBy: string | null;
};

export type ApiExerciseSet = {
  id: string;
  sessionExerciseId: string;
  setNumber: number;
  reps: number | null;
  weightKg: number | null;
  durationSeconds: number | null;
  distanceMeters: number | null;
  rpe: number | null;
  isPersonalRecord: boolean;
  /** M3: client marks set complete + server stamps timestamp. */
  isCompleted: boolean;
  completedAt: string | null;
};

export type ApiGoal = {
  id: string;
  userId: string;
  goalTypeId: string;
  priority: number | null;
  targetDate: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  // -- M16 enrichment (GET /goals LEFT JOINs goal_types + profiles) --
  /** `goal_types.name` — null only if the type row is missing. */
  goalTypeName?: string | null;
  goalTypeIconName?: string | null;
  goalTypeCategory?: string | null;
  /** NULL = self-set; non-null = the assigning coach/physio (cross-cuts § 2). */
  assignedByUserId?: string | null;
  /** Assigner display name (`profiles.full_name`); null for self-set goals. */
  assignedByName?: string | null;
  /** M4 progress fields (nullable; no write path yet — carried for later). */
  targetValue?: number | null;
  currentValue?: number | null;
  unit?: string | null;
  notes?: string | null;
};

// -- Input types --
// `CreateWorkoutInput` and `UpdateWorkoutInput` are imported from
// `@/domain/models/workout` (re-exported as `CreateWorkoutDomainInput` /
// `UpdateWorkoutDomainInput`) so the form layer and the API layer share
// one canonical definition.

export type CreateSessionInput = {
  workoutId?: string;
  name?: string;
  status?: "in_progress" | "completed" | "cancelled";
  userNotes?: string;
};

export type UpdateSessionInput = {
  status?: "in_progress" | "completed" | "cancelled";
  userNotes?: string;
  sessionRating?: number;
  overallRpe?: number;
};

export type CreateSetInput = {
  setNumber: number;
  reps?: number;
  weightKg?: number;
  durationSeconds?: number;
  distanceMeters?: number;
  rpe?: number;
  /**
   * M3: clients flip these when a user marks a set done. If
   * `isCompleted: true` is sent without `completedAt`, the server
   * stamps `completedAt = now()` so the two columns stay consistent.
   */
  isCompleted?: boolean;
  completedAt?: string | null;
};

/**
 * M3: PATCH body for `updateSet`. Same field set as `CreateSetInput`
 * with everything optional EXCEPT `setNumber` — set position within
 * an exercise is fixed at creation time. Drag-and-drop set
 * reordering is M11 polish per BRIEF.md, and the backend handler
 * silently ignores `setNumber` on PATCH anyway, so including it on
 * this type would be a typed contract that doesn't match runtime
 * behaviour.
 */
export type UpdateSetInput = {
  reps?: number;
  weightKg?: number;
  durationSeconds?: number;
  distanceMeters?: number;
  rpe?: number;
  isCompleted?: boolean;
  completedAt?: string | null;
};

/**
 * M3: POST body for creating a session_exercise. Includes the new
 * substitution fields (`isSubstituted`, `originalExerciseId`) so a
 * mobile sync flush can replay a substituted exercise as a fresh
 * row pointing back at the original.
 */
export type CreateSessionExerciseInput = {
  exerciseId: string;
  sortOrder?: number;
  notes?: string;
  supersetGroup?: number | null;
  isSubstituted?: boolean;
  originalExerciseId?: string | null;
};

/**
 * M3: GET /personal-records query params. All optional. Mobile uses
 * `exerciseId` to populate quick-fill suggestions while logging sets;
 * M4's PR carousel will issue the unfiltered version.
 */
export type GetPersonalRecordsParams = {
  exerciseId?: string;
  recordType?: PersonalRecordType;
  limit?: number;
  offset?: number;
};

/**
 * M3: payload shape for the bulk-record session flush. Mobile builds
 * this once on Finish from local state, server writes everything in
 * one transaction (root + all exercises + all sets + PR detection).
 *
 * Mostly mirrors `RecordSessionInput` on the backend
 * (microservices/core/src/application/sessions/record/sessionsRecordHandler.ts)
 * — keep the two in sync. `clientSessionId` (M13 sync-hardening) is the
 * one deliberate mobile-only-origin field: it's the local `active_sessions`
 * id (`WorkoutSession.id`) at finalize time, sent so the backend's
 * `(userId, clientSessionId)` unique index can dedupe an ambiguous-success
 * retry instead of writing a duplicate session. `complete-session.command.ts`
 * builds it once at enqueue time and the sync queue resends the exact same
 * serialized payload on every retry, so the id is stable for the entry's
 * whole retry lifecycle — see `swapLocalSessionId` (storage.port.ts), which
 * only rewrites the cache AFTER a successful flush, never a queued payload.
 */
export type RecordSessionInput = {
  /**
   * M13 sync-hardening — see the type-level doc comment above. Optional so
   * older enqueued-but-not-yet-flushed payloads (pre this change) still
   * deserialize; the backend also treats it as optional for legacy/direct-
   * API callers.
   */
  clientSessionId?: string | null;
  workoutId?: string | null;
  name?: string | null;
  startedAt: string;
  completedAt?: string | null;
  status: "completed" | "cancelled";
  totalDurationSeconds?: number | null;
  activityEnvironment?: "indoor" | "outdoor" | null;
  locationName?: string | null;
  userNotes?: string | null;
  sessionRating?: number | null;
  overallRpe?: number | null;
  difficultyRanking?: number | null;
  exercises: {
    exerciseId: string;
    category?: ExerciseCategory | null;
    sortOrder: number;
    supersetGroup?: number | null;
    isSubstituted?: boolean;
    originalExerciseId?: string | null;
    notes?: string | null;
    sets: {
      setNumber: number;
      reps?: number | null;
      weightKg?: string | number | null;
      durationSeconds?: number | null;
      distanceMeters?: string | number | null;
      rpe?: number | null;
      restAfterSeconds?: number | null;
      isCompleted?: boolean;
      completedAt?: string | null;
    }[];
  }[];
};

/**
 * M3: response shape from `POST /sessions/record`. Same as `ApiSession`
 * with the nested `exercises` always populated, and each exercise
 * carrying its own nested `sets[]`. Mobile uses the server-assigned
 * UUIDs to swap its local- prefixed ids in the SQLite mirror.
 */
export type RecordedApiSession = ApiSession & {
  exercises: (ApiSessionExercise & {
    sets: ApiExerciseSet[];
  })[];
};

export type CreateGoalInput = {
  goalTypeId: string;
  priority?: number;
  targetDate?: string;
};

/**
 * M7 / M10: request body for `POST /subscriptions`. `useTrial` is
 * required-explicit (no silent default) — caller decides whether to
 * opt into a trial. Backend rejects an attempt to subscribe to "free"
 * with 400.
 *
 * M10: `paymentMethodId` is OPTIONAL. When omitted the backend
 * requires an existing active subscription (change-of-tier path reuses
 * the customer's default payment method on file); 422 otherwise.
 *
 * Note: this is the mobile-side domain shape. The adapter translates
 * to snake_case wire keys (`tier_name`, `billing_cycle`,
 * `payment_method_id`, `use_trial`) before sending.
 */
export type CreateSubscriptionInput = {
  tierName: SubscriptionTierName;
  billingCycle: BillingCycle;
  paymentMethodId?: string;
  useTrial: boolean;
  platform?: "ios" | "android";
  /**
   * Optional client idempotency token (spec 17 / Phase A). One token per
   * Subscribe attempt; the backend uses it as the base for every outbound
   * Stripe call so a transport retry of the same submission can't create a
   * duplicate subscription / charge. Omitting it is safe — the backend falls
   * back to a deterministic server-side key.
   */
  idempotencyKey?: string;
};

/**
 * M7 / M10: optional body for `POST /subscriptions/:id/cancel`. When
 * `cancelImmediately` is `true` the backend cancels via Stripe with
 * proration; otherwise (default) the sub is cancelled at the end of
 * the current billing period and the row stays accessible until then.
 */
export type CancelSubscriptionInput = {
  cancelImmediately?: boolean;
  /**
   * Optional client idempotency token (spec 17 / Phase A). One token per
   * Cancel confirmation; lets a retried cancel dedupe at the gateway.
   * Omitting it is safe — the backend falls back to a deterministic key.
   */
  idempotencyKey?: string;
};

/**
 * M6 PR-3: multipart avatar upload input. `uri` is the local file:// URI
 * returned by expo-image-picker (after resize via expo-image-manipulator).
 * React Native's FormData accepts the `{ uri, name, type }` shape natively
 * — the SST adapter passes it through to `fetch` without re-reading bytes
 * into JS.
 */
export type UploadAvatarInput = {
  uri: string;
  mimeType: string;
  name?: string;
};

// -- Notifications (09) --

/**
 * Wire shape for a notification row, mirroring the backend
 * `AppNotification` projection (notificationRepository.ts). The adapter
 * maps this onto the domain `Notification`:
 *   - `message`        → `body` (`?? ""`)
 *   - `data.deepLink`  → `deepLink` (when a string; else null)
 *   - `isRead`+`readAt`→ `readAt` (null = unread)
 * `type` stays a raw string so an unknown/future enum value flows
 * through to the forward-compatible renderer rather than throwing.
 */
export type ApiNotification = {
  id: string;
  userId: string;
  type: string;
  title: string;
  message: string | null;
  data: Record<string, unknown>;
  isRead: boolean;
  readAt: string | null;
  relatedEntityType: string | null;
  relatedEntityId: string | null;
  createdAt: string;
};

/**
 * Wire shape for `GET /notifications` (realigned to keyset pagination in
 * this PR). `rows` is the page, `nextCursor` the opaque next-page token
 * (null when exhausted), `unreadCount` the server-authoritative total.
 */
export type ApiNotificationListResponse = {
  rows: ApiNotification[];
  nextCursor: string | null;
  unreadCount: number;
};

/** Query params for `getNotifications`. */
export type GetNotificationsParams = {
  /** Opaque keyset cursor from a prior page's `nextCursor`. */
  cursor?: string;
  /** Page size; backend clamps to [1, 100] (default 50). */
  limit?: number;
  /** When true, only unread rows are returned. */
  unreadOnly?: boolean;
};

/**
 * Domain input for `registerDevice`. `token` is the Expo device push
 * token; the adapter maps it to the wire `deviceToken` field. `platform`
 * matches the backend union (`web` is accepted server-side though mobile
 * only ever sends ios/android).
 */
export type RegisterDeviceInput = {
  token: string;
  platform: "ios" | "android" | "web";
  deviceInfo?: {
    deviceName?: string;
    osVersion?: string;
    appVersion?: string;
    modelName?: string;
  };
};

export type RegisterDeviceResult = {
  id: string;
  registered: true;
};

/** Domain input for `unregisterDevice` — the Expo push token to drop. */
export type UnregisterDeviceInput = {
  token: string;
};

export type UnregisterDeviceResult = {
  unregistered: true;
};
