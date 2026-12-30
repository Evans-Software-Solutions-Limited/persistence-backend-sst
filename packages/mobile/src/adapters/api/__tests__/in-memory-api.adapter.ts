import type {
  EmailAnswerInput,
  EmailUpdatesView,
} from "@/domain/models/emailUpdates";
import type {
  ClientWorkout,
  ClientWorkoutError,
  ClientWorkouts,
  FinishedWorkout,
  SaveClientWorkoutInput,
  SavedClientWorkout,
} from "@/domain/models/clientWorkout";
import type { Language } from "@persistence/i18n";
import type { DashboardPayload } from "@/domain/models/dashboard";
import type { SharingAreas } from "@/domain/models/sharingAreas";
import type {
  BootstrapPayload,
  BootstrapSectionKey,
  BootstrapSectionResult,
  BootstrapSections,
  GetBootstrapParams,
} from "@/domain/models/bootstrap";
import type { AppliedReferral } from "@/domain/models/referral";
import type {
  CreateExerciseInput,
  Exercise,
  ExerciseFilters,
} from "@/domain/models/exercise";
import type { ProfilePageData } from "@/domain/models/profilePage";
import type {
  AnalyticsEventInput,
  OnboardingState,
  OnboardingUpdateInput,
} from "@/domain/models/onboarding";
import type {
  Notification,
  NotificationsPage,
} from "@/domain/models/notification";
import type { NotificationPreferences } from "@/domain/models/notification-preferences";
import type {
  ReferenceEntry,
  ReferenceListKind,
} from "@/domain/models/reference-list";
import type { ShoppingList } from "@/domain/models/shoppingList";
import type { RecentSetEntry } from "@/domain/ports/storage.port";
import { filterExercises } from "@/domain/services/exercise.service";
import {
  computeConsumed,
  computeRemaining,
  groupBySlot,
  scaleFoodMacros,
  scaleRecipeMacros,
} from "@/domain/services/nutrition.service";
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
  ApiPort,
  GetNotificationsParams,
  RegisterDeviceInput,
  RegisterDeviceResult,
  UnregisterDeviceInput,
  UnregisterDeviceResult,
  ApiProfile,
  ApiSession,
  ApiSessionExercise,
  ApiExerciseSet,
  ApiPersonalRecord,
  ApiGoal,
  GetWorkoutsParams,
  GetWorkoutsResult,
  GetPersonalRecordsParams,
  CreateSessionInput,
  CreateSessionExerciseInput,
  RecordSessionInput,
  RecordedApiSession,
  UpdateSessionInput,
  UpdateSetInput,
  CreateSetInput,
  CreateGoalInput,
  UploadAvatarInput,
  CreateSubscriptionInput,
  CancelSubscriptionInput,
  ApiMeasurement,
  LogMeasurementInput,
  ApiSleep,
  LogSleepInput,
  CreateHabitCompletionInput,
  DeleteHabitCompletionInput,
  HabitConfigEntry,
  ConfigureHabitInput,
  ProgramApiError,
  WorkoutAssignmentRow,
  CoachClientAssignment,
  SwapWorkoutInput,
  GoalApiError,
  GoalType,
  AssignClientGoalInput,
  UpdateClientGoalInput,
  CreateClientNoteInput,
  UpdateClientNoteInput,
  SendClientBriefInput,
  SentClientBrief,
  MealprintApiError,
  MealPlanApiError,
  CoachSettingsSaveError,
  CoachSessionWriteError,
} from "@/domain/ports/api.port";
import { DEFAULT_MEALPRINT_PREFERENCES } from "@/domain/models/mealprint";
import type { CoachTrainingReview } from "@/domain/models/coachTrainingReview";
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
  RecentMealprint,
  RecentMealprintKind,
} from "@/domain/models/mealprint";
import type {
  AiSummaryModule,
  ClientDetail,
  ClientDetailNote,
} from "@/domain/models/clientDetail";
import type { PersonalRecord } from "@/domain/models/record";
import type { Achievement } from "@/domain/models/achievement";
import type { HabitCompletion } from "@/domain/models/habit-completion";
import type { Streak } from "@/domain/models/streak";
import type {
  HomePayload,
  Rings,
  WeeklyVolume,
  VolumeStats,
  BodyTrendPoint,
  ActiveProgramme,
  TodaysTrainingItem,
} from "@/domain/models/progress";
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
  CancelSubscriptionResult,
  CreateSubscriptionResult,
  MySubscription,
  SubscriptionTier,
} from "@/domain/models/subscription";
import type {
  CreateWorkoutInput,
  UpdateWorkoutInput,
  Workout,
  WorkoutHistory,
  WorkoutQuota,
} from "@/domain/models/workout";
import type { CoachOverview } from "@/domain/models/coachOverview";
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
  AcceptInviteCodeErrorCode,
  AcceptInviteCodeResult,
  TrainerInviteCode,
} from "@/domain/models/trainerInviteCode";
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
import { ok, fail, type Result, type ApiError } from "@/shared/errors";
import type { PaginatedResult, PaginationParams } from "@/shared/types";
import type {
  RemoteHistoryDay,
  RemoteHistoryMonth,
  RemoteMuscleVolume,
  RemoteRecap,
} from "@/domain/models/trainingReads";
import type { InvitePreview, MyCoaching } from "@/domain/models/myCoaching";
import type {
  ChatChannel,
  ChatToken,
  ChatTranslationAnswer,
} from "@/domain/models/chat";
import type {
  AthleteFormRequests,
  FormAnswerUpload,
  FormResponseSubmit,
  AthleteFormHistory,
  MediaView,
} from "@/domain/models/athleteForms";
import type { UserMeal, UserMealsResponse } from "@/domain/models/userMeals";
import type {
  NutritionPlan,
  NutritionPlansResponse,
  PlansShoppingList,
} from "@/domain/models/nutritionPlans";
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
  PhotoSharingStatus,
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
import type { CoachClientApiError } from "@/domain/ports/api.port";
import type {
  ClientProfile,
  ClientProfileDetail,
  ClientProfileList,
  ClientSettings,
  CoachDeclarationStatus,
  IssuedInvite,
  SetupMealPlan,
  SetupResource,
} from "@/domain/models/coachClientProfiles";
import type {
  CoachCalorieAdherence,
  CoachClientMealPlans,
  CoachRecipeShare,
} from "@/domain/models/coachMealPlans";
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
import type {
  CalendarFormDue,
  CoachCalendarRange,
  CoachSession,
  CoachSessionPatch,
  CoachSessionWrite,
  MyCoachSession,
  MyCoachSessions,
  NewCoachSession,
  SessionScope,
} from "@/domain/models/coachCalendar";
import {
  applyCancel,
  applyPatch,
  localSessions,
  scopeIds,
} from "@/domain/services/coachCalendar.service";
import type {
  CoachClientChanges,
  CoachClientTrainingWeek,
} from "@/domain/models/coachClientSections";
import type { CoachWeeklySummary } from "@/domain/models/coachWeeklySummary";
import type { CoachPractice } from "@/domain/models/coachPractice";
import type {
  TranslationConsent,
  TranslationConsentChoice,
  TranslationConsentSource,
} from "@/domain/models/translationConsent";
import type { CoachClientNotesTimeline } from "@/domain/models/coachClientNotes";
import type { CoachClientHabits } from "@/domain/models/coachClientHabits";

/**
 * In-memory API adapter for testing.
 * Stores data in arrays, returns it directly.
 */
export class InMemoryApiAdapter implements ApiPort {
  onboarding: OnboardingState | null = null;
  analyticsEvents: AnalyticsEventInput[] = [];
  public profiles: ApiProfile[] = [];
  public workouts: Workout[] = [];
  public workoutQuota: WorkoutQuota | null = null;
  /** Optional per-workout history presets keyed by workoutId (tests set these). */
  public workoutHistory: Map<string, WorkoutHistory> = new Map();
  public sessions: ApiSession[] = [];
  public exercises: Exercise[] = [];
  public sets: ApiExerciseSet[] = [];
  public personalRecords: ApiPersonalRecord[] = [];
  public goals: ApiGoal[] = [];
  public referenceLists: Partial<Record<ReferenceListKind, ReferenceEntry[]>> =
    {};
  public dashboard: DashboardPayload | null = null;
  public profilePage: ProfilePageData | null = null;
  public shouldFail = false;
  public failError: ApiError = {
    kind: "api",
    code: "server",
    message: "Test error",
  };

  private mayFail<T>(value: T): Result<T, ApiError> {
    if (this.shouldFail) return fail(this.failError);
    return ok(value);
  }

  async healthCheck() {
    return this.mayFail({ status: "ok" });
  }

  async getProfile() {
    const profile = this.profiles[0];
    if (!profile)
      return fail<ApiError>({
        kind: "api",
        code: "not_found",
        message: "No profile",
      });
    return this.mayFail(profile);
  }

  async updateProfile(data: Partial<ApiProfile>) {
    const result = this.mayFail(undefined);
    if (!result.ok) return fail<ApiError>(result.error);
    if (this.profiles[0]) {
      this.profiles[0] = { ...this.profiles[0], ...data };
    }
    return this.getProfile();
  }

  /** 30-day grace period the soft-delete fixture stamps on `purgeAfter`. */
  private static readonly SOFT_DELETE_GRACE_MS = 30 * 24 * 60 * 60 * 1000;

  async deleteAccount(): Promise<
    Result<{ softDeleted: true; purgeAfter: string }, ApiError>
  > {
    const result = this.mayFail(undefined);
    if (!result.ok) return fail<ApiError>(result.error);
    const deletedAt = new Date().toISOString();
    const purgeAfter = new Date(
      Date.now() + InMemoryApiAdapter.SOFT_DELETE_GRACE_MS,
    ).toISOString();
    if (this.profiles[0]) {
      this.profiles[0] = { ...this.profiles[0], deletedAt, purgeAfter };
    }
    if (this.profilePage) {
      this.profilePage = {
        ...this.profilePage,
        profile: { ...this.profilePage.profile, deletedAt, purgeAfter },
      };
    }
    return ok({ softDeleted: true, purgeAfter });
  }

  async restoreAccount(): Promise<Result<{ restored: true }, ApiError>> {
    const result = this.mayFail(undefined);
    if (!result.ok) return fail<ApiError>(result.error);
    const wasSoftDeleted =
      (this.profiles[0]?.deletedAt ?? this.profilePage?.profile.deletedAt) !=
      null;
    if (!wasSoftDeleted) {
      return fail<ApiError>({
        kind: "api",
        code: "server",
        status: 409,
        message: "Account is not scheduled for deletion",
      });
    }
    if (this.profiles[0]) {
      this.profiles[0] = {
        ...this.profiles[0],
        deletedAt: null,
        purgeAfter: null,
      };
    }
    if (this.profilePage) {
      this.profilePage = {
        ...this.profilePage,
        profile: {
          ...this.profilePage.profile,
          deletedAt: null,
          purgeAfter: null,
        },
      };
    }
    return ok({ restored: true });
  }

  emailUpdates: EmailUpdatesView = {
    status: "not_asked",
    basis: null,
    answeredAt: null,
  };
  emailAnswers: EmailAnswerInput[] = [];

  async getEmailUpdates(): Promise<Result<EmailUpdatesView, ApiError>> {
    return ok(this.emailUpdates);
  }

  async setEmailUpdates(
    input: EmailAnswerInput,
  ): Promise<Result<EmailUpdatesView, ApiError>> {
    this.emailAnswers.push(input);
    this.emailUpdates = {
      status: input.wants ? "on" : "off",
      basis: input.wants ? "consent" : null,
      answeredAt: new Date().toISOString(),
    };
    return ok(this.emailUpdates);
  }

  async getOnboarding(): Promise<Result<OnboardingState | null, ApiError>> {
    return ok(this.onboarding);
  }

  async updateOnboarding(
    input: OnboardingUpdateInput,
  ): Promise<Result<OnboardingState, ApiError>> {
    const now = new Date().toISOString();
    const current = this.onboarding;
    if (current && current.status !== "in_progress") return ok(current);
    this.onboarding = {
      userId: current?.userId ?? "user-1",
      ...input,
      updatedAt: now,
    };
    return ok(this.onboarding);
  }

  async trackAnalyticsEvent(
    input: AnalyticsEventInput,
  ): Promise<Result<void, ApiError>> {
    this.analyticsEvents.push(input);
    return ok(undefined);
  }

  async getWorkouts(
    params?: GetWorkoutsParams,
  ): Promise<Result<GetWorkoutsResult, ApiError>> {
    const type = params?.type ?? "mine";
    const filtered = this.workouts.filter((w) => {
      if (type === "mine")
        return (
          w.createdBy === "test-user" &&
          // Trainer de-crowd: opt-in filter to owner-visible only.
          (!params?.ownerLibraryOnly || w.showInOwnerLibrary !== false)
        );
      if (type === "default")
        return w.visibility === "public" && w.createdBy !== "test-user";
      return true; // assigned: in-memory fake doesn't track assignments
    });
    // The server's default page is 20 rows.
    const from = params?.offset ?? 0;
    return this.mayFail<GetWorkoutsResult>({
      workouts: filtered.slice(from, from + (params?.limit ?? 20)),
      total: filtered.length,
      quota: type === "mine" ? this.workoutQuota : null,
    });
  }

  async getWorkout(id: string): Promise<Result<Workout, ApiError>> {
    const w = this.workouts.find((w) => w.id === id);
    if (!w)
      return fail<ApiError>({
        kind: "api",
        code: "not_found",
        message: "Workout not found",
      });
    return this.mayFail(w);
  }

  async getWorkoutHistory(
    id: string,
  ): Promise<Result<WorkoutHistory, ApiError>> {
    const preset = this.workoutHistory.get(id);
    return this.mayFail<WorkoutHistory>(
      preset ?? {
        completedCount: 0,
        lastCompletedAt: null,
        avgDurationSeconds: null,
        lastSession: null,
      },
    );
  }

  async createWorkout(
    data: CreateWorkoutInput,
  ): Promise<Result<Workout, ApiError>> {
    const id = `workout-${this.workouts.length + 1}`;
    const now = new Date().toISOString();
    const workout: Workout = {
      id,
      name: data.name,
      description: data.description ?? null,
      createdBy: "test-user",
      visibility: data.visibility ?? "private",
      estimatedDurationMinutes: data.estimatedDurationMinutes ?? 30,
      showInOwnerLibrary: data.showInOwnerLibrary ?? true,
      exercises: data.exercises.map((ex, idx) => ({
        id: `we-${id}-${idx}`,
        exerciseId: ex.exerciseId,
        sortOrder: ex.sortOrder,
        supersetGroup: ex.supersetGroup ?? null,
        targetSets: ex.targetSets ?? null,
        targetRepsMin: ex.targetRepsMin ?? 1,
        targetRepsMax: ex.targetRepsMax ?? 1,
        targetDurationSeconds: ex.targetDurationSeconds ?? null,
        restSeconds: ex.restSeconds ?? 90,
        notes: ex.notes ?? null,
        exercise: null,
      })),
      createdAt: now,
      updatedAt: now,
    };
    this.workouts.push(workout);
    return this.mayFail(workout);
  }

  async updateWorkout(
    id: string,
    data: UpdateWorkoutInput,
  ): Promise<Result<Workout, ApiError>> {
    const idx = this.workouts.findIndex((w) => w.id === id);
    if (idx === -1)
      return fail<ApiError>({
        kind: "api",
        code: "not_found",
        message: "Not found",
      });
    const result = this.mayFail(undefined);
    if (!result.ok) return fail<ApiError>(result.error);
    const existing = this.workouts[idx];
    const updated: Workout = {
      ...existing,
      ...(data.name !== undefined && { name: data.name }),
      ...(data.description !== undefined && { description: data.description }),
      ...(data.visibility !== undefined && { visibility: data.visibility }),
      ...(data.estimatedDurationMinutes !== undefined && {
        estimatedDurationMinutes: data.estimatedDurationMinutes,
      }),
      ...(data.showInOwnerLibrary !== undefined && {
        showInOwnerLibrary: data.showInOwnerLibrary,
      }),
      ...(data.exercises !== undefined && {
        exercises: data.exercises.map((ex, exIdx) => ({
          id: `we-${id}-${exIdx}`,
          exerciseId: ex.exerciseId,
          sortOrder: ex.sortOrder,
          supersetGroup: ex.supersetGroup ?? null,
          targetSets: ex.targetSets ?? null,
          targetRepsMin: ex.targetRepsMin ?? 1,
          targetRepsMax: ex.targetRepsMax ?? 1,
          targetDurationSeconds: ex.targetDurationSeconds ?? null,
          restSeconds: ex.restSeconds ?? 90,
          notes: ex.notes ?? null,
          exercise: null,
        })),
      }),
      updatedAt: new Date().toISOString(),
    };
    this.workouts[idx] = updated;
    return ok(updated);
  }

  async deleteWorkout(id: string): Promise<Result<void, ApiError>> {
    this.workouts = this.workouts.filter((w) => w.id !== id);
    return this.mayFail(undefined);
  }

  async getSessions(
    params?: PaginationParams & { status?: ApiSession["status"] },
  ) {
    const from = params?.offset ?? 0;
    return this.mayFail(
      this.sessions
        .filter((s) => !params?.status || s.status === params.status)
        .slice(from, from + (params?.limit ?? 20)),
    );
  }

  async getSession(id: string) {
    const s = this.sessions.find((s) => s.id === id);
    if (!s)
      return fail<ApiError>({
        kind: "api",
        code: "not_found",
        message: "Not found",
      });
    return this.mayFail(s);
  }

  async createSession(data: CreateSessionInput) {
    const session: ApiSession = {
      id: `session-${this.sessions.length + 1}`,
      userId: "test-user",
      workoutId: data.workoutId ?? null,
      name: data.name ?? null,
      status: data.status ?? "in_progress",
      startedAt: new Date().toISOString(),
      completedAt: null,
      totalDurationSeconds: null,
      userNotes: data.userNotes ?? null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.sessions.push(session);
    return this.mayFail(session);
  }

  async updateSession(id: string, data: UpdateSessionInput) {
    const idx = this.sessions.findIndex((s) => s.id === id);
    if (idx === -1)
      return fail<ApiError>({
        kind: "api",
        code: "not_found",
        message: "Not found",
      });
    const result = this.mayFail(undefined);
    if (!result.ok) return fail<ApiError>(result.error);
    this.sessions[idx] = {
      ...this.sessions[idx],
      ...data,
      updatedAt: new Date().toISOString(),
    };
    return ok(this.sessions[idx]);
  }

  async deleteSession(id: string) {
    this.sessions = this.sessions.filter((s) => s.id !== id);
    return this.mayFail(undefined);
  }

  async getActiveSession() {
    const active = this.sessions.find((s) => s.status === "in_progress");
    return this.mayFail(active ?? null);
  }

  /** Settable fixture for the recent-sets hydration path. */
  recentSets: RecentSetEntry[] = [];

  async getRecentSets() {
    return this.mayFail(this.recentSets);
  }

  async recordSession(payload: RecordSessionInput) {
    const sessionId = `local-recorded-session-${this.sessions.length + 1}`;
    const session: RecordedApiSession = {
      id: sessionId,
      userId: "test-user",
      workoutId: payload.workoutId ?? null,
      name: payload.name ?? null,
      status: payload.status,
      startedAt: payload.startedAt,
      completedAt: payload.completedAt ?? null,
      totalDurationSeconds: payload.totalDurationSeconds ?? null,
      userNotes: payload.userNotes ?? null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      exercises: payload.exercises.map((ex, exIdx) => ({
        id: `local-recorded-ex-${sessionId}-${exIdx}`,
        sessionId,
        exerciseId: ex.exerciseId,
        sortOrder: ex.sortOrder,
        supersetGroup: ex.supersetGroup ?? null,
        isSubstituted: ex.isSubstituted ?? false,
        originalExerciseId: ex.originalExerciseId ?? null,
        notes: ex.notes ?? null,
        createdAt: new Date().toISOString(),
        sets: ex.sets.map((set, setIdx) => ({
          id: `local-recorded-set-${sessionId}-${exIdx}-${setIdx}`,
          sessionExerciseId: `local-recorded-ex-${sessionId}-${exIdx}`,
          setNumber: set.setNumber,
          reps: set.reps ?? null,
          weightKg:
            set.weightKg !== undefined && set.weightKg !== null
              ? Number(set.weightKg)
              : null,
          durationSeconds: set.durationSeconds ?? null,
          distanceMeters:
            set.distanceMeters !== undefined && set.distanceMeters !== null
              ? Number(set.distanceMeters)
              : null,
          rpe: set.rpe ?? null,
          isPersonalRecord: false,
          isCompleted: set.isCompleted ?? false,
          completedAt: set.completedAt ?? null,
        })),
      })),
    };
    // Also store the flat session record so getSession / getSessions
    // can find it by id afterwards.
    this.sessions.push({
      id: session.id,
      userId: session.userId,
      workoutId: session.workoutId,
      name: session.name,
      status: session.status,
      startedAt: session.startedAt,
      completedAt: session.completedAt,
      totalDurationSeconds: session.totalDurationSeconds,
      userNotes: session.userNotes,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
    });
    return this.mayFail(session);
  }

  async createSessionExercise(
    sessionId: string,
    data: CreateSessionExerciseInput,
  ) {
    const created: ApiSessionExercise = {
      id: `local-session-exercise-${Date.now()}`,
      sessionId,
      exerciseId: data.exerciseId,
      sortOrder: data.sortOrder ?? 1,
      supersetGroup: data.supersetGroup ?? null,
      isSubstituted: data.isSubstituted ?? false,
      originalExerciseId: data.originalExerciseId ?? null,
      notes: data.notes ?? null,
      createdAt: new Date().toISOString(),
    };
    return this.mayFail(created);
  }

  /**
   * Filter the seeded `personalRecords` array by the same params the
   * SST adapter forwards to `GET /personal-records` (`exerciseId`,
   * `recordType`, plus `limit` / `offset` for the trim window).
   *
   * Tests can seed via `api.personalRecords.push(...)` to drive the
   * quick-fill / Summary-screen flows that the SST adapter would
   * otherwise hit over HTTP. Default-empty when nothing's seeded
   * keeps the existing zero-config tests passing.
   */
  async getPersonalRecords(params?: GetPersonalRecordsParams) {
    let records = this.personalRecords;
    if (params?.exerciseId) {
      records = records.filter((r) => r.exerciseId === params.exerciseId);
    }
    if (params?.recordType) {
      records = records.filter((r) => r.recordType === params.recordType);
    }
    const offset = params?.offset ?? 0;
    const limit = params?.limit ?? records.length;
    return this.mayFail(records.slice(offset, offset + limit));
  }

  /**
   * No-op in tests — the in-memory adapter doesn't resolve UUIDs because
   * its `exercises` array holds domain-shape rows with labels already
   * provided by test fixtures. Kept to satisfy the ApiPort interface.
   */
  hydrateReferenceLabels(
    _kind: ReferenceListKind,
    _entries: readonly ReferenceEntry[],
  ): void {
    // intentionally empty — see docstring
  }

  /**
   * Identity in tests. The SST adapter's enrichment reads from its own
   * in-memory reverse-lookup; the in-memory adapter stores Exercise rows
   * that already carry the shape test code asserts on.
   */
  enrichExerciseLabels(exercise: Exercise): Exercise {
    return exercise;
  }

  async getExercises(
    filters?: ExerciseFilters,
    _offset?: number,
    _limit?: number,
    _language?: Language,
  ): Promise<Result<PaginatedResult<Exercise>, ApiError>> {
    const filtered = filters
      ? filterExercises(this.exercises, filters)
      : this.exercises;
    const page: PaginatedResult<Exercise> = {
      data: filtered,
      cursor: null,
      hasMore: false,
    };
    return this.mayFail(page);
  }

  async searchExercises(
    q: string,
    filters?: ExerciseFilters,
    _offset?: number,
    _limit?: number,
  ): Promise<Result<PaginatedResult<Exercise>, ApiError>> {
    // Use the same domain-service filter to keep test fixtures simple —
    // the in-memory adapter doesn't model FTS ranking, so it falls back
    // to filterExercises with the search term + all other axes. Real
    // ranking is exercised by the SSTApiAdapter against the live backend.
    const filtered = filterExercises(this.exercises, {
      ...(filters ?? {}),
      search: q,
    });
    const page: PaginatedResult<Exercise> = {
      data: filtered,
      cursor: null,
      hasMore: false,
    };
    return this.mayFail(page);
  }

  async getReferenceList(
    kind: ReferenceListKind,
  ): Promise<Result<ReferenceEntry[], ApiError>> {
    return this.mayFail(this.referenceLists[kind] ?? []);
  }

  async getDashboard(): Promise<Result<DashboardPayload, ApiError>> {
    if (this.dashboard === null) {
      return fail<ApiError>({
        kind: "api",
        code: "not_found",
        message: "No dashboard fixture configured",
      });
    }
    return this.mayFail(this.dashboard);
  }

  /** Count of `getProfilePage` calls (refresh-path assertions). */
  public getProfilePageCalls = 0;

  async getProfilePage(): Promise<Result<ProfilePageData, ApiError>> {
    this.getProfilePageCalls += 1;
    if (this.profilePage === null) {
      return fail<ApiError>({
        kind: "api",
        code: "not_found",
        message: "No profile-page fixture configured",
      });
    }
    return this.mayFail(this.profilePage);
  }

  public uploadAvatarCalls: UploadAvatarInput[] = [];
  public nextAvatarUrl = "https://test-avatars/test-user/avatar.jpg";

  async uploadAvatar(
    input: UploadAvatarInput,
  ): Promise<Result<{ avatarUrl: string }, ApiError>> {
    this.uploadAvatarCalls.push(input);
    const result = this.mayFail({ avatarUrl: this.nextAvatarUrl });
    if (!result.ok) return result;
    if (this.profiles[0]) {
      this.profiles[0] = { ...this.profiles[0], avatarUrl: this.nextAvatarUrl };
    }
    if (this.profilePage) {
      this.profilePage = {
        ...this.profilePage,
        profile: {
          ...this.profilePage.profile,
          avatarUrl: this.nextAvatarUrl,
        },
      };
    }
    return result;
  }

  public deleteAvatarCalls = 0;

  async deleteAvatar(): Promise<Result<{ avatarUrl: null }, ApiError>> {
    this.deleteAvatarCalls += 1;
    const result = this.mayFail({ avatarUrl: null as null });
    if (!result.ok) return result;
    if (this.profiles[0]) {
      this.profiles[0] = { ...this.profiles[0], avatarUrl: null };
    }
    if (this.profilePage) {
      this.profilePage = {
        ...this.profilePage,
        profile: { ...this.profilePage.profile, avatarUrl: null },
      };
    }
    return result;
  }

  async getExercise(id: string) {
    const e = this.exercises.find((e) => e.id === id);
    if (!e)
      return fail<ApiError>({
        kind: "api",
        code: "not_found",
        message: "Not found",
      });
    return this.mayFail(e);
  }

  public exercisePerformanceSummaryByExercise: Record<
    string,
    | import("@/domain/models/exercisePerformance").ExercisePerformanceSummary
    | null
  > = {};

  async getExercisePerformanceSummary(exerciseId: string) {
    return this.mayFail(
      this.exercisePerformanceSummaryByExercise[exerciseId] ?? null,
    );
  }

  /** Pages of an exercise's history by `exerciseId`, or `exerciseId:cursor`. */
  exerciseHistoryPages: Record<
    string,
    import("@/domain/models/exerciseHistory").ExerciseHistoryPage
  > = {};

  async getExerciseHistory(exerciseId: string, cursor?: string) {
    return this.mayFail(
      this.exerciseHistoryPages[
        cursor ? `${exerciseId}:${cursor}` : exerciseId
      ] ?? { overview: null, workouts: [], nextCursor: null },
    );
  }

  async createExercise(data: CreateExerciseInput) {
    const exercise: Exercise = {
      id: `exercise-${this.exercises.length + 1}`,
      name: data.name,
      description: data.description ?? null,
      instructions: data.instructions ?? null,
      category: data.category,
      difficulty: data.difficulty,
      primaryMuscleGroups: data.primaryMuscleGroups,
      secondaryMuscleGroups: data.secondaryMuscleGroups ?? [],
      equipment: data.equipment,
      videoUrl: null,
      thumbnailUrl: null,
      isCustom: true,
      createdBy: "test-user",
    };
    const result = this.mayFail(exercise);
    if (!result.ok) return fail<ApiError>(result.error);
    this.exercises.push(exercise);
    return ok(exercise);
  }

  async updateExercise(id: string, data: Partial<CreateExerciseInput>) {
    const idx = this.exercises.findIndex((e) => e.id === id);
    if (idx === -1)
      return fail<ApiError>({
        kind: "api",
        code: "not_found",
        message: "Not found",
      });
    const result = this.mayFail(undefined);
    if (!result.ok) return fail<ApiError>(result.error);
    const existing = this.exercises[idx];
    const updated: Exercise = {
      ...existing,
      name: data.name ?? existing.name,
      description: data.description ?? existing.description,
      instructions: data.instructions ?? existing.instructions,
      category: data.category ?? existing.category,
      difficulty: data.difficulty ?? existing.difficulty,
      primaryMuscleGroups:
        data.primaryMuscleGroups ?? existing.primaryMuscleGroups,
      secondaryMuscleGroups:
        data.secondaryMuscleGroups ?? existing.secondaryMuscleGroups,
      equipment: data.equipment ?? existing.equipment,
    };
    this.exercises[idx] = updated;
    return ok(updated);
  }

  async deleteExercise(id: string) {
    this.exercises = this.exercises.filter((e) => e.id !== id);
    return this.mayFail(undefined);
  }

  async createSet(
    _sessionId: string,
    _exerciseId: string,
    data: CreateSetInput,
  ) {
    const set: ApiExerciseSet = {
      id: `set-${this.sets.length + 1}`,
      sessionExerciseId: _exerciseId,
      setNumber: data.setNumber,
      reps: data.reps ?? null,
      weightKg: data.weightKg ?? null,
      durationSeconds: data.durationSeconds ?? null,
      distanceMeters: data.distanceMeters ?? null,
      rpe: data.rpe ?? null,
      isPersonalRecord: false,
      isCompleted: data.isCompleted ?? false,
      completedAt: data.completedAt ?? null,
    };
    this.sets.push(set);
    return this.mayFail(set);
  }

  async updateSet(
    _sessionId: string,
    _exerciseId: string,
    setId: string,
    data: UpdateSetInput,
  ) {
    const idx = this.sets.findIndex((s) => s.id === setId);
    if (idx === -1)
      return fail<ApiError>({
        kind: "api",
        code: "not_found",
        message: "Not found",
      });
    const result = this.mayFail(undefined);
    if (!result.ok) return fail<ApiError>(result.error);
    this.sets[idx] = { ...this.sets[idx], ...data };
    return ok(this.sets[idx]);
  }

  async deleteSet(_sessionId: string, _exerciseId: string, setId: string) {
    this.sets = this.sets.filter((s) => s.id !== setId);
    return this.mayFail(undefined);
  }

  async getGoals(_params?: PaginationParams) {
    return this.mayFail(this.goals);
  }

  async getGoal(id: string) {
    const g = this.goals.find((g) => g.id === id);
    if (!g)
      return fail<ApiError>({
        kind: "api",
        code: "not_found",
        message: "Not found",
      });
    return this.mayFail(g);
  }

  async createGoal(data: CreateGoalInput) {
    const goal: ApiGoal = {
      id: `goal-${this.goals.length + 1}`,
      userId: "test-user",
      goalTypeId: data.goalTypeId,
      priority: data.priority ?? null,
      targetDate: data.targetDate ?? null,
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.goals.push(goal);
    return this.mayFail(goal);
  }

  async updateGoal(id: string, data: Partial<CreateGoalInput>) {
    const idx = this.goals.findIndex((g) => g.id === id);
    if (idx === -1)
      return fail<ApiError>({
        kind: "api",
        code: "not_found",
        message: "Not found",
      });
    const result = this.mayFail(undefined);
    if (!result.ok) return fail<ApiError>(result.error);
    this.goals[idx] = {
      ...this.goals[idx],
      ...data,
      updatedAt: new Date().toISOString(),
    };
    return ok(this.goals[idx]);
  }

  async deleteGoal(id: string) {
    this.goals = this.goals.filter((g) => g.id !== id);
    return this.mayFail(undefined);
  }

  // -- Subscriptions (M7 / M10) --
  //
  // The in-memory model records what mobile-side code asked for + replays
  // a stub response. The webhook + DB-trigger semantics that make the
  // backend code interesting are out of scope here; tests that need to
  // exercise those should use a real DB integration setup.

  /** Catalog used by `getSubscriptionTiers`. */
  public subscriptionTiers: SubscriptionTier[] = [];

  /** Per-user current subscription used by `getMySubscription`. */
  public mySubscription: MySubscription | null = null;
  public appliedReferral: AppliedReferral | null = null;
  public claimReferralCalls: string[] = [];

  async getAppliedReferral() {
    return this.mayFail<AppliedReferral | null>(this.appliedReferral);
  }

  async claimReferral(code: string, signal?: AbortSignal) {
    this.claimReferralCalls.push(code);
    if (signal?.aborted) {
      return fail<ApiError>({
        kind: "api",
        code: "network",
        message: "Request cancelled",
      });
    }
    const result = this.mayFail<AppliedReferral>({
      code,
      label: code,
      partnerName: null,
      lockedAt: null,
    });
    if (result.ok) this.appliedReferral = result.value;
    return result;
  }

  async removeReferral() {
    const removed = this.appliedReferral !== null;
    this.appliedReferral = null;
    return this.mayFail({ removed });
  }

  async getSubscriptionTiers() {
    return this.mayFail<SubscriptionTier[]>([...this.subscriptionTiers]);
  }

  async getMySubscription() {
    if (!this.mySubscription) {
      return fail<ApiError>({
        kind: "api",
        code: "not_found",
        message: "No subscription",
      });
    }
    return this.mayFail<MySubscription>(this.mySubscription);
  }

  /** Count of `syncSubscription` calls. */
  public syncSubscriptionCalls = 0;

  /**
   * Value returned by `syncSubscription` on success. `null` (the default)
   * falls back to `mySubscription`, since a real server-side reconcile
   * normally reflects the same row `getMySubscription` reads. Set
   * explicitly when a test needs the synced result to diverge from the
   * `/subscriptions/me` snapshot — e.g. modelling a restore/purchase that
   * confirms a paid tier while the on-device snapshot still reads free.
   */
  public nextSyncSubscriptionResult: MySubscription | null = null;

  /**
   * When set, `syncSubscription` returns this `ApiError` instead of a
   * success value — consumed once, mirroring `nextCreateInviteCodeError`.
   * Use to simulate the backend's `502 subscription_sync_failed`
   * (RevenueCat REST unreachable) from `POST /subscriptions/sync`.
   */
  public nextSyncSubscriptionError: ApiError | null = null;

  async syncSubscription(): Promise<Result<MySubscription, ApiError>> {
    this.syncSubscriptionCalls += 1;
    if (this.shouldFail) {
      return fail<ApiError>(this.failError);
    }
    if (this.nextSyncSubscriptionError !== null) {
      const error = this.nextSyncSubscriptionError;
      this.nextSyncSubscriptionError = null;
      return fail<ApiError>(error);
    }
    const sub = this.nextSyncSubscriptionResult ?? this.mySubscription;
    if (!sub) {
      return fail<ApiError>({
        kind: "api",
        code: "not_found",
        message: "No subscription",
      });
    }
    return this.mayFail<MySubscription>(sub);
  }

  /**
   * Last `createSubscription` input captured, so containers + presenters
   * can be asserted against the exact payload they sent. `null` until
   * the first call.
   */
  public lastCreateSubscriptionInput: CreateSubscriptionInput | null = null;
  /** Counter — convenient for "called exactly once" assertions. */
  public createSubscriptionCalls = 0;

  /**
   * Next response to return from `createSubscription`. Defaults to a
   * minimal happy-path payload; tests can swap to a `requiresAction`
   * shape via `setNextCreateSubscriptionResponse({ requiresAction: true,
   * clientSecret: "pi_…" })`.
   */
  public nextCreateSubscriptionResponse: CreateSubscriptionResult = {
    success: true,
    requiresAction: false,
    subscriptionId: "us_test_1",
    stripeSubscriptionId: "sub_test_1",
    trialEndsAt: null,
    nextBillingDate: null,
    paymentStatus: "active",
    changeType: "new",
    scheduled: false,
    effectiveAt: null,
    isTrial: false,
  };

  setNextCreateSubscriptionResponse(
    next: Partial<CreateSubscriptionResult>,
  ): void {
    this.nextCreateSubscriptionResponse = {
      ...this.nextCreateSubscriptionResponse,
      ...next,
    };
  }

  async createSubscription(input: CreateSubscriptionInput) {
    this.createSubscriptionCalls += 1;
    this.lastCreateSubscriptionInput = input;
    return this.mayFail<CreateSubscriptionResult>(
      this.nextCreateSubscriptionResponse,
    );
  }

  /** Captures the (subscriptionId, input) pair for the last cancel call. */
  public lastCancelSubscription: {
    subscriptionId: string;
    input: CancelSubscriptionInput;
  } | null = null;
  public cancelSubscriptionCalls = 0;
  public nextCancelSubscriptionResponse: CancelSubscriptionResult = {
    success: true,
    cancelledAt: "2026-05-21T00:00:00.000Z",
    subscriptionEndsAt: "2026-06-01T00:00:00.000Z",
    message: "Subscription will be cancelled at the end of the billing period",
  };

  async cancelSubscription(
    subscriptionId: string,
    input: CancelSubscriptionInput = {},
  ) {
    this.cancelSubscriptionCalls += 1;
    this.lastCancelSubscription = { subscriptionId, input };
    return this.mayFail<CancelSubscriptionResult>(
      this.nextCancelSubscriptionResponse,
    );
  }

  // -- Notifications (09) --
  public notifications: Notification[] = [];
  public notificationsNextCursor: string | null = null;
  public notificationsUnreadCount = 0;
  public notificationPreferences: NotificationPreferences = {};
  public registeredDevices: RegisterDeviceInput[] = [];
  public unregisteredDevices: UnregisterDeviceInput[] = [];
  public lastPreferencesUpdate: NotificationPreferences | null = null;
  /** Captures every `getNotifications` params for assertions. */
  public getNotificationsCalls: (GetNotificationsParams | undefined)[] = [];

  async getNotifications(
    params?: GetNotificationsParams,
  ): Promise<Result<NotificationsPage, ApiError>> {
    this.getNotificationsCalls.push(params);
    const rows =
      params?.unreadOnly === true
        ? this.notifications.filter((n) => n.readAt === null)
        : this.notifications;
    return this.mayFail<NotificationsPage>({
      notifications: rows,
      nextCursor: this.notificationsNextCursor,
      unreadCount: this.notificationsUnreadCount,
    });
  }

  async markNotificationRead(
    id: string,
  ): Promise<Result<Notification, ApiError>> {
    const guard = this.mayFail(undefined);
    if (!guard.ok) return fail<ApiError>(guard.error);
    const idx = this.notifications.findIndex((n) => n.id === id);
    if (idx === -1) {
      return fail<ApiError>({
        kind: "api",
        code: "not_found",
        message: "Notification not found",
      });
    }
    const existing = this.notifications[idx];
    const updated: Notification = {
      ...existing,
      readAt: existing.readAt ?? new Date().toISOString(),
    };
    this.notifications[idx] = updated;
    return ok(updated);
  }

  async markAllNotificationsRead(): Promise<
    Result<{ updated: number }, ApiError>
  > {
    const guard = this.mayFail(undefined);
    if (!guard.ok) return fail<ApiError>(guard.error);
    let updated = 0;
    const now = new Date().toISOString();
    this.notifications = this.notifications.map((n) => {
      if (n.readAt === null) {
        updated += 1;
        return { ...n, readAt: now };
      }
      return n;
    });
    return ok({ updated });
  }

  async getNotificationPreferences(): Promise<
    Result<NotificationPreferences, ApiError>
  > {
    return this.mayFail<NotificationPreferences>({
      ...this.notificationPreferences,
    });
  }

  async updateNotificationPreferences(
    partial: NotificationPreferences,
  ): Promise<Result<NotificationPreferences, ApiError>> {
    const guard = this.mayFail(undefined);
    if (!guard.ok) return fail<ApiError>(guard.error);
    this.lastPreferencesUpdate = partial;
    this.notificationPreferences = {
      ...this.notificationPreferences,
      ...partial,
    };
    return ok({ ...this.notificationPreferences });
  }

  async registerDevice(
    input: RegisterDeviceInput,
  ): Promise<Result<RegisterDeviceResult, ApiError>> {
    const guard = this.mayFail(undefined);
    if (!guard.ok) return fail<ApiError>(guard.error);
    this.registeredDevices.push(input);
    return ok<RegisterDeviceResult>({
      id: `device-${this.registeredDevices.length}`,
      registered: true,
    });
  }

  public lastUnregisterSignal: AbortSignal | undefined;
  async unregisterDevice(
    input: UnregisterDeviceInput,
    signal?: AbortSignal,
  ): Promise<Result<UnregisterDeviceResult, ApiError>> {
    this.lastUnregisterSignal = signal;
    const guard = this.mayFail(undefined);
    if (!guard.ok) return fail<ApiError>(guard.error);
    this.unregisteredDevices.push(input);
    return ok<UnregisterDeviceResult>({ unregistered: true });
  }

  // -- Progress / Home (M4 — 06-progress-goals) --
  public habitCompletions: HabitCompletion[] = [];
  public measurements: ApiMeasurement[] = [];
  public recentPRs: PersonalRecord[] = [];
  public achievements: Achievement[] = [];
  public bodyTrend: BodyTrendPoint[] = [];
  /** BE-H1 reads (PER-113), keyed by days / month / date / period. */
  public muscleVolume = new Map<number, RemoteMuscleVolume>();
  public historyMonths = new Map<string, RemoteHistoryMonth>();
  public historyDays = new Map<string, RemoteHistoryDay>();
  public recaps = new Map<string, RemoteRecap>();
  public nextRings: Rings = {
    move: { current: 0, target: 10000, pct: 0, unit: "steps" },
    train: { current: 0, target: 500, pct: 0, unit: "kcal" },
    fuel: "gated",
    todayPct: 0,
  };
  public nextWeeklyVolume: WeeklyVolume = {
    days: [],
    totalKg: 0,
    deltaPct: null,
    workouts: { completed: 0, target: 5 },
  };
  public nextVolumeStats: VolumeStats = {
    window: "month",
    workouts: 0,
    totalKg: 0,
    totalTonnes: 0,
    adherencePct: null,
    byMuscle: [],
  };
  /** 19-programs Phase 9 F2 fixture for `getHome`'s `activeProgramme`. */
  public nextActiveProgramme: ActiveProgramme | null = null;
  /** 19-programs Phase 9 F2 fixture for `getHome`'s `todaysTraining`. */
  public nextTodaysTraining: TodaysTrainingItem[] = [];

  async getHome() {
    return this.mayFail<HomePayload>({
      rings: this.nextRings,
      micro: { streak: 0, water: null, strain: null, sleep: null },
      weeklyVolume: this.nextWeeklyVolume,
      recentPRs: this.recentPRs,
      habits: [],
      todayWorkout: [],
      activeProgramme: this.nextActiveProgramme,
      todaysTraining: this.nextTodaysTraining,
    });
  }
  public getBootstrapCalls: GetBootstrapParams[] = [];
  async getBootstrap(
    params: GetBootstrapParams,
  ): Promise<Result<BootstrapPayload, ApiError>> {
    this.getBootstrapCalls.push(params);
    if (this.shouldFail) return fail(this.failError);
    const include = new Set(params.include);
    const section = async <K extends BootstrapSectionKey>(
      key: K,
      load: () => Promise<Result<BootstrapSections[K], ApiError>>,
    ): Promise<BootstrapSectionResult<BootstrapSections[K]> | undefined> => {
      if (!include.has(key)) return undefined;
      const result = await load();
      return result.ok
        ? { ok: true, value: result.value }
        : { ok: false, error: result.error.message };
    };
    const slice = async (type: "mine" | "assigned" | "default") => {
      const result = await this.getWorkouts({
        type,
        ownerLibraryOnly: type === "mine" ? params.ownerLibraryOnly : undefined,
      });
      if (!result.ok) throw result.error;
      return result.value;
    };
    const sections: BootstrapPayload["sections"] = {
      home: await section("home", () => this.getHome()),
      profile: await section("profile", () => this.getProfilePage()),
      subscription: await section("subscription", () =>
        this.getMySubscription(),
      ),
      tiers: await section("tiers", () => this.getSubscriptionTiers()),
      onboarding: await section("onboarding", () => this.getOnboarding()),
      workouts: await section("workouts", async () =>
        ok({
          mine: await slice("mine"),
          assigned: await slice("assigned"),
          default: await slice("default"),
        }),
      ),
      notifications: await section("notifications", () =>
        this.getNotifications({ unreadOnly: true }),
      ),
      habitConfig: await section("habitConfig", () => this.getHabitConfigs()),
      habitCompletions: await section("habitCompletions", () =>
        this.getHabitCompletions({ window: "7d", includeDerived: true }),
      ),
      streaks: await section("streaks", () => this.getStreaks()),
      achievements: await section("achievements", () => this.getAchievements()),
      volumeStats: await section("volumeStats", () =>
        this.getVolumeStats("month"),
      ),
      bodyTrend: await section("bodyTrend", () => this.getBodyTrend("30d")),
      recentPRs: await section("recentPRs", () => this.getRecentPRs(20)),
      muscleGroups: await section("muscleGroups", () =>
        this.getReferenceList("muscle_groups"),
      ),
      equipment: await section("equipment", () =>
        this.getReferenceList("equipment"),
      ),
    };
    for (const key of Object.keys(sections) as BootstrapSectionKey[])
      if (sections[key] === undefined) delete sections[key];
    return ok({ generatedAt: new Date().toISOString(), sections });
  }
  async getTodayRings() {
    return this.mayFail<Rings>(this.nextRings);
  }
  async getWeeklyVolume(_window?: string) {
    return this.mayFail<WeeklyVolume>(this.nextWeeklyVolume);
  }
  async getVolumeStats(_window?: string) {
    return this.mayFail<VolumeStats>(this.nextVolumeStats);
  }
  async getRecentPRs(limit?: number, exerciseId?: string) {
    const records = exerciseId
      ? this.recentPRs.filter((record) => record.exerciseId === exerciseId)
      : this.recentPRs;
    return this.mayFail<PersonalRecord[]>(
      limit != null ? records.slice(0, limit) : records,
    );
  }
  async getBodyTrend(_window?: string) {
    return this.mayFail<BodyTrendPoint[]>(this.bodyTrend);
  }
  private found<T>(value: T | undefined): Result<T, ApiError> {
    if (value === undefined)
      return fail({ kind: "api", code: "not_found", message: "Not seeded" });
    return this.mayFail<T>(value);
  }
  async getMuscleVolume(days: number) {
    return this.found(this.muscleVolume.get(days));
  }
  async getHistoryMonth(month: string) {
    return this.found(this.historyMonths.get(month));
  }
  async getHistoryDay(date: string) {
    return this.found(this.historyDays.get(date));
  }
  async getRecap(period: RemoteRecap["period"]) {
    return this.found(this.recaps.get(period));
  }
  async getAchievements() {
    return this.mayFail<Achievement[]>(this.achievements);
  }
  public streaks: Streak[] = [];
  async getStreaks() {
    return this.mayFail<Streak[]>(this.streaks);
  }
  async getHabitCompletions(params?: {
    goalId?: string;
    window?: string;
    includeDerived?: boolean;
  }) {
    // Fixture-driven test double: `includeDerived` doesn't derive anything
    // itself (that's a backend concern) — tests that want a derived row in
    // the mix seed one directly into `habitCompletions` (id `derived-…`) and
    // can assert on `includeDerived` via `this.lastGetHabitCompletionsParams`.
    this.lastGetHabitCompletionsParams = params ?? null;
    const rows = params?.goalId
      ? this.habitCompletions.filter((h) => h.goalId === params.goalId)
      : this.habitCompletions;
    return this.mayFail<HabitCompletion[]>(rows);
  }
  /** Records the last `getHabitCompletions` call's params for assertions. */
  public lastGetHabitCompletionsParams: {
    goalId?: string;
    window?: string;
    includeDerived?: boolean;
  } | null = null;
  /** Settable habit-config fixture (self). */
  public habitConfigs: HabitConfigEntry[] = [];
  /** Settable habit-config fixture (per client, coach reads). */
  public clientHabitConfigs: Record<string, HabitConfigEntry[]> = {};
  /** Records the last configure/disable calls so container tests can assert. */
  public configureHabitCalls: {
    clientId?: string;
    category: string;
    input: ConfigureHabitInput;
  }[] = [];
  public disableHabitCalls: { clientId?: string; category: string }[] = [];

  async getHabitConfigs() {
    return this.mayFail<HabitConfigEntry[]>(this.habitConfigs);
  }
  async configureHabit(category: string, input: ConfigureHabitInput) {
    this.configureHabitCalls.push({ category, input });
    const existing = this.habitConfigs.find((c) => c.category === category);
    const echoed: HabitConfigEntry = {
      category,
      enabled: true,
      goalId: existing?.goalId ?? `goal-${category}`,
      assignedByCoach: existing?.assignedByCoach ?? false,
      locked: existing?.locked ?? false,
      targetValue: input.targetValue,
      unit: existing?.unit ?? "",
      period: existing?.period ?? "daily",
      completionRule: existing?.completionRule ?? "value_gte",
      daysPerWeek: input.daysPerWeek ?? existing?.daysPerWeek ?? null,
      tolerancePct: input.tolerancePct ?? existing?.tolerancePct ?? null,
      pending: null,
    };
    return this.mayFail<HabitConfigEntry>(echoed);
  }
  async disableHabit(category: string) {
    this.disableHabitCalls.push({ category });
    return this.mayFail<{ category: string; disabled: true }>({
      category,
      disabled: true,
    });
  }
  async getClientHabitConfigs(clientId: string) {
    return this.mayFail<HabitConfigEntry[]>(
      this.clientHabitConfigs[clientId] ?? [],
    );
  }
  async configureClientHabit(
    clientId: string,
    category: string,
    input: ConfigureHabitInput,
  ) {
    this.configureHabitCalls.push({ clientId, category, input });
    const echoed: HabitConfigEntry = {
      category,
      enabled: true,
      goalId: `goal-${category}`,
      assignedByCoach: true,
      assignedByUserId: "test-user",
      locked: true,
      targetValue: input.targetValue,
      unit: "",
      period: "daily",
      completionRule: "value_gte",
      daysPerWeek: input.daysPerWeek ?? null,
      tolerancePct: input.tolerancePct ?? null,
      pending: null,
    };
    return this.mayFail<HabitConfigEntry>(echoed);
  }
  async disableClientHabit(clientId: string, category: string) {
    this.disableHabitCalls.push({ clientId, category });
    return this.mayFail<{ category: string; disabled: true }>({
      category,
      disabled: true,
    });
  }
  async getClientHabitCompletions(
    _clientId: string,
    params?: { goalId?: string; window?: string },
  ) {
    const rows = params?.goalId
      ? this.habitCompletions.filter((h) => h.goalId === params.goalId)
      : this.habitCompletions;
    return this.mayFail<HabitCompletion[]>(rows);
  }
  async createHabitCompletion(input: CreateHabitCompletionInput) {
    const row: HabitCompletion = {
      id: `habit-${this.habitCompletions.length + 1}`,
      userId: "test-user",
      goalId: input.goalId,
      completedAt: input.date ?? new Date().toISOString(),
      value: input.value ?? null,
    };
    this.habitCompletions.push(row);
    return this.mayFail<HabitCompletion>(row);
  }
  async deleteHabitCompletion(input: DeleteHabitCompletionInput) {
    const before = this.habitCompletions.length;
    this.habitCompletions = this.habitCompletions.filter(
      (h) => h.goalId !== input.goalId,
    );
    return this.mayFail<{ deleted: boolean }>({
      deleted: this.habitCompletions.length < before,
    });
  }
  public useFreezeTokenCalls: {
    streakId: string;
    mode: "retroactive" | "skip";
  }[] = [];
  async useFreezeToken(
    streakId: string,
    mode: "retroactive" | "skip" = "retroactive",
  ) {
    this.useFreezeTokenCalls.push({ streakId, mode });
    return this.mayFail<Streak>({
      id: streakId,
      userId: "test-user",
      streakType: "workout_streak",
      sourceGoalId: null,
      period: "weekly",
      currentCount: 1,
      longestCount: 1,
      lastPeriodEnd: "2026-06-07",
      freezeTokens: 0,
      status: "active",
    });
  }
  async getMeasurements(_params?: PaginationParams) {
    return this.mayFail<ApiMeasurement[]>(this.measurements);
  }
  async logMeasurement(input: LogMeasurementInput) {
    const row: ApiMeasurement = {
      id: `measurement-${this.measurements.length + 1}`,
      userId: "test-user",
      loggedByUserId: null,
      weightKg: input.weightKg != null ? String(input.weightKg) : null,
      bodyFatPercentage:
        input.bodyFatPercentage != null
          ? String(input.bodyFatPercentage)
          : null,
      chestCm: null,
      waistCm: null,
      hipsCm: null,
      leftArmCm: null,
      rightArmCm: null,
      leftThighCm: null,
      rightThighCm: null,
      notes: input.notes ?? null,
      measuredAt: new Date().toISOString(),
    };
    this.measurements.push(row);
    return this.mayFail<ApiMeasurement>(row);
  }

  /** Sleep records keyed by `sleepDate` — mirrors the backend's one-manual-
   * row-per-day upsert (20-sleep-quicklog). */
  public sleepRecords: Map<string, ApiSleep> = new Map();
  private sleepSeq = 0;

  async logSleep(input: LogSleepInput): Promise<Result<ApiSleep, ApiError>> {
    this.sleepSeq += 1;
    const record: ApiSleep = {
      id: `sleep-${this.sleepSeq}`,
      userId: "test-user",
      sleepDate: input.sleepDate,
      durationMinutes: input.durationMinutes,
      qualityScore: null,
      deepSleepMinutes: null,
      lightSleepMinutes: null,
      remSleepMinutes: null,
      awakeMinutes: null,
      sleepStart: input.sleepStart ?? null,
      sleepEnd: input.sleepEnd ?? null,
      dataSource: "manual",
      createdAt: new Date().toISOString(),
    };
    this.sleepRecords.set(input.sleepDate, record);
    return this.mayFail<ApiSleep>(record);
  }

  async getSleepToday(
    date: string,
  ): Promise<Result<ApiSleep | null, ApiError>> {
    return this.mayFail<ApiSleep | null>(this.sleepRecords.get(date) ?? null);
  }

  /** Captures logClientWeight calls for assertions. */
  public logClientWeightCalls: {
    clientId: string;
    input: LogMeasurementInput;
  }[] = [];

  async logClientWeight(clientId: string, input: LogMeasurementInput) {
    this.logClientWeightCalls.push({ clientId, input });
    const row: ApiMeasurement = {
      id: `measurement-${this.measurements.length + 1}`,
      userId: clientId,
      loggedByUserId: "trainer-test",
      weightKg: input.weightKg != null ? String(input.weightKg) : null,
      bodyFatPercentage:
        input.bodyFatPercentage != null
          ? String(input.bodyFatPercentage)
          : null,
      chestCm: null,
      waistCm: null,
      hipsCm: null,
      leftArmCm: null,
      rightArmCm: null,
      leftThighCm: null,
      rightThighCm: null,
      notes: input.notes ?? null,
      measuredAt: new Date().toISOString(),
    };
    return this.mayFail<ApiMeasurement>(row);
  }

  /** Fixture for `getClientBodyTrend`, keyed by clientId (default: empty). */
  public clientBodyTrends: Record<string, BodyTrendPoint[]> = {};

  async getClientBodyTrend(clientId: string, _window?: string) {
    return this.mayFail<BodyTrendPoint[]>(
      this.clientBodyTrends[clientId] ?? [],
    );
  }

  /** Fixture for `getClientActiveProgramme`, keyed by clientId (default null). */
  public clientActiveProgrammes: Record<string, ActiveProgramme | null> = {};
  public getClientActiveProgrammeCalls: string[] = [];

  async getClientActiveProgramme(clientId: string) {
    this.getClientActiveProgrammeCalls.push(clientId);
    return this.mayFail<ActiveProgramme | null>(
      this.clientActiveProgrammes[clientId] ?? null,
    );
  }

  // -- Client Detail aggregate (M8 Coach Phase 5) --
  /** Fixture for `getClientDetail`, keyed by clientId. */
  public clientDetails: Record<string, ClientDetail> = {};
  public getClientDetailCalls: string[] = [];
  /** Captures every on-behalf goal assign. */
  public assignClientGoalCalls: {
    clientId: string;
    input: AssignClientGoalInput;
  }[] = [];
  /** Captures every on-behalf goal edit. */
  public updateClientGoalCalls: {
    clientId: string;
    goalId: string;
    input: UpdateClientGoalInput;
  }[] = [];
  /** Captures every on-behalf nutrition-target write. */
  public setClientNutritionTargetCalls: {
    clientId: string;
    input: SetTargetsInput;
  }[] = [];
  /**
   * When set, the next goal write returns this domain error instead of
   * success (drives the `not_assigner` 403 test path). One-shot.
   */
  public nextGoalError: {
    code: NonNullable<GoalApiError["goalCode"]>;
    message: string;
  } | null = null;

  async getClientDetail(
    clientId: string,
  ): Promise<Result<ClientDetail, ApiError>> {
    this.getClientDetailCalls.push(clientId);
    const detail = this.clientDetails[clientId];
    if (detail === undefined) {
      return fail<ApiError>({
        kind: "api",
        code: "not_found",
        message: "No client detail fixture configured",
      });
    }
    return this.mayFail<ClientDetail>(detail);
  }

  /** Captures every AI-summary generate/refresh (online-only, no queue). */
  public generateClientAiSummaryCalls: { clientId: string; manual: boolean }[] =
    [];
  /** Fixture the next generate resolves to (default a generated stub). */
  public nextAiSummary: AiSummaryModule = {
    summary: "Generated summary.",
    coversDate: "2026-07-07",
    generatedAt: "2026-07-08T06:00:00.000Z",
    canManualRefresh: true,
  };

  async generateClientAiSummary(
    clientId: string,
    manual: boolean,
  ): Promise<Result<AiSummaryModule, ApiError>> {
    this.generateClientAiSummaryCalls.push({ clientId, manual });
    return this.mayFail<AiSummaryModule>(this.nextAiSummary);
  }

  private failGoal(): Result<ApiGoal, GoalApiError> | null {
    if (this.shouldFail) {
      return fail<GoalApiError>(this.failError as GoalApiError);
    }
    if (this.nextGoalError !== null) {
      const { code, message } = this.nextGoalError;
      this.nextGoalError = null;
      return fail<GoalApiError>({
        kind: "api",
        code: "server",
        message,
        status: code === "not_assigner" ? 403 : 400,
        goalCode: code,
      });
    }
    return null;
  }

  /** Fixture for `getGoalTypes` (default a small catalog). */
  public goalTypes: GoalType[] = [
    {
      id: "gt-strength",
      name: "Build strength",
      description: null,
      category: "Performance",
      iconName: null,
    },
    {
      id: "gt-lose-weight",
      name: "Lose weight",
      description: null,
      category: "Body composition",
      iconName: null,
    },
  ];
  public getGoalTypesCalls = 0;

  async getGoalTypes(): Promise<Result<GoalType[], ApiError>> {
    this.getGoalTypesCalls += 1;
    return this.mayFail<GoalType[]>(this.goalTypes);
  }

  async assignClientGoal(
    clientId: string,
    input: AssignClientGoalInput,
  ): Promise<Result<ApiGoal, GoalApiError>> {
    this.assignClientGoalCalls.push({ clientId, input });
    const failure = this.failGoal();
    if (failure) return failure;
    const goal: ApiGoal = {
      id: `goal-${this.goals.length + 1}`,
      userId: clientId,
      goalTypeId: input.goalTypeId,
      priority: input.priority ?? 1,
      targetDate: input.targetDate ?? null,
      isActive: input.isActive ?? true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.goals.push(goal);
    return ok(goal);
  }

  async updateClientGoal(
    clientId: string,
    goalId: string,
    input: UpdateClientGoalInput,
  ): Promise<Result<ApiGoal, GoalApiError>> {
    this.updateClientGoalCalls.push({ clientId, goalId, input });
    const failure = this.failGoal();
    if (failure) return failure;
    const now = new Date().toISOString();
    const existing = this.goals.find((g) => g.id === goalId);
    const goal: ApiGoal = {
      id: goalId,
      userId: clientId,
      goalTypeId: existing?.goalTypeId ?? "goal-type-1",
      priority: input.priority ?? existing?.priority ?? 1,
      targetDate: input.targetDate ?? existing?.targetDate ?? null,
      isActive: input.isActive ?? existing?.isActive ?? true,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    return ok(goal);
  }

  /** Captures + fixtures for coach notes CRUD. */
  public createClientNoteCalls: {
    clientId: string;
    input: CreateClientNoteInput;
  }[] = [];
  public updateClientNoteCalls: {
    clientId: string;
    noteId: string;
    input: UpdateClientNoteInput;
  }[] = [];
  public deleteClientNoteCalls: { clientId: string; noteId: string }[] = [];

  async createClientNote(
    clientId: string,
    input: CreateClientNoteInput,
  ): Promise<Result<ClientDetailNote, ApiError>> {
    this.createClientNoteCalls.push({ clientId, input });
    const note: ClientDetailNote = {
      id: `note-${this.createClientNoteCalls.length}`,
      noteType: input.noteType ?? "general",
      title: input.title ?? "",
      content: input.content,
      createdAt: new Date().toISOString(),
    };
    return this.mayFail<ClientDetailNote>(note);
  }

  async updateClientNote(
    clientId: string,
    noteId: string,
    input: UpdateClientNoteInput,
  ): Promise<Result<ClientDetailNote, ApiError>> {
    this.updateClientNoteCalls.push({ clientId, noteId, input });
    const note: ClientDetailNote = {
      id: noteId,
      noteType: input.noteType ?? "general",
      title: input.title ?? "",
      content: input.content ?? "",
      createdAt: new Date().toISOString(),
    };
    return this.mayFail<ClientDetailNote>(note);
  }

  async deleteClientNote(
    clientId: string,
    noteId: string,
  ): Promise<Result<{ deleted: true }, ApiError>> {
    this.deleteClientNoteCalls.push({ clientId, noteId });
    return this.mayFail<{ deleted: true }>({ deleted: true });
  }

  /** Captures for the coach Send-brief write (M17). */
  public sendClientBriefCalls: {
    clientId: string;
    input: SendClientBriefInput;
  }[] = [];

  async sendClientBrief(
    clientId: string,
    input: SendClientBriefInput,
  ): Promise<Result<SentClientBrief, ApiError>> {
    this.sendClientBriefCalls.push({ clientId, input });
    return this.mayFail<SentClientBrief>({
      id: `brief-${this.sendClientBriefCalls.length}`,
    });
  }

  async setClientNutritionTarget(
    clientId: string,
    input: SetTargetsInput,
  ): Promise<Result<NutritionTarget, ApiError>> {
    this.setClientNutritionTargetCalls.push({ clientId, input });
    if (this.shouldFail) return fail<ApiError>(this.failError);
    const next: NutritionTarget = {
      userId: clientId,
      dailyKcal: input.dailyKcal,
      proteinG: input.proteinG,
      carbsG: input.carbsG,
      fatG: input.fatG,
      waterCups: input.waterCups,
      preset: input.preset ?? "custom",
      setByUserId: "trainer-test",
      setByName: "Coach Test",
      updatedAt: new Date().toISOString(),
    };
    return ok(next);
  }

  // -- Trainers / Coach You (10-trainer-features) --
  public coachOverview: CoachOverview | null = null;
  public invitations: TrainerInvitation[] = [];
  public cancelInvitationCalls: string[] = [];
  /** Count of `getCoachOverview` calls (refresh-path assertions). */
  public getCoachOverviewCalls = 0;
  /** Count of `getInvitations` calls (dedup-guard assertions). */
  public getInvitationsCalls = 0;
  /** Roster fixture returned by `getTrainerClients`. Defaults to empty. */
  public trainerClients: TrainerClient[] = [];
  /** Count of `getTrainerClients` calls (refresh-path assertions). */
  public getTrainerClientsCalls = 0;

  async getCoachOverview(): Promise<Result<CoachOverview, ApiError>> {
    this.getCoachOverviewCalls += 1;
    if (this.coachOverview === null) {
      return fail<ApiError>({
        kind: "api",
        code: "not_found",
        message: "No coach overview fixture configured",
      });
    }
    return this.mayFail<CoachOverview>(this.coachOverview);
  }

  async getTrainerClients(): Promise<Result<TrainerClient[], ApiError>> {
    this.getTrainerClientsCalls += 1;
    return this.mayFail<TrainerClient[]>([...this.trainerClients]);
  }

  /** Captures `removeClient` calls (spec 25 coach↔client offboarding F1). */
  public removeClientCalls: string[] = [];

  async removeClient(
    clientId: string,
  ): Promise<Result<{ ended: true }, ApiError>> {
    this.removeClientCalls.push(clientId);
    const result = this.mayFail<{ ended: true }>({ ended: true });
    if (result.ok) {
      this.trainerClients = this.trainerClients.filter(
        (c) => c.id !== clientId,
      );
    }
    return result;
  }

  async getInvitations(): Promise<Result<TrainerInvitation[], ApiError>> {
    this.getInvitationsCalls += 1;
    return this.mayFail<TrainerInvitation[]>([...this.invitations]);
  }

  async cancelInvitation(
    id: string,
  ): Promise<Result<{ success: true }, ApiError>> {
    this.cancelInvitationCalls.push(id);
    const result = this.mayFail<{ success: true }>({ success: true });
    if (result.ok) {
      this.invitations = this.invitations.filter((inv) => inv.id !== id);
    }
    return result;
  }

  // -- Trainer invite-code / QR (Coach Mode Phase 8 — 10-trainer-features) --

  /** Count of `createTrainerInviteCode` calls (no request body to capture). */
  public createInviteCodeCalls = 0;
  /** Next success value returned by `createTrainerInviteCode`. */
  public nextInviteCode: TrainerInviteCode = {
    id: "invite-code-1",
    code: "AB23CD",
    expiresAt: "2099-01-01T00:00:00.000Z",
    isExisting: false,
  };
  /**
   * When set, `createTrainerInviteCode` returns this `ApiError` instead of
   * `nextInviteCode` — consumed once. Set an `entitlement_denied` /
   * `status: 402` error to simulate the client-seat-cap denial, or a plain
   * `server` / `status: 403` error for the non-trainer path.
   */
  public nextCreateInviteCodeError: ApiError | null = null;

  async createTrainerInviteCode(): Promise<
    Result<TrainerInviteCode, ApiError>
  > {
    this.createInviteCodeCalls += 1;
    if (this.shouldFail) {
      return fail<ApiError>(this.failError);
    }
    if (this.nextCreateInviteCodeError !== null) {
      const error = this.nextCreateInviteCodeError;
      this.nextCreateInviteCodeError = null;
      return fail<ApiError>(error);
    }
    return ok(this.nextInviteCode);
  }

  /** Captures every `acceptTrainerInviteCode` request for assertions. */
  public acceptInviteCodeCalls: string[] = [];
  /** Captures the consent/consentVersion args passed to `acceptTrainerInviteCode`. */
  public acceptInviteCodeConsentCalls: {
    consent: boolean;
    consentVersion: string;
    areas?: SharingAreas;
  }[] = [];
  /** Next success value returned by `acceptTrainerInviteCode`. */
  public nextAcceptInviteCodeResult: AcceptInviteCodeResult = {
    success: true,
    relationshipId: "rel-1",
    trainerName: "Test Trainer",
    message: "You are now connected with Test Trainer",
  };
  /**
   * When set, `acceptTrainerInviteCode` returns this domain error instead
   * of `nextAcceptInviteCodeResult` — consumed once. Mirrors
   * `nextInviteError`.
   */
  public nextAcceptInviteCodeError: {
    code: AcceptInviteCodeErrorCode;
    message: string;
  } | null = null;

  async acceptTrainerInviteCode(
    code: string,
    consent: boolean,
    consentVersion: string,
    areas?: SharingAreas,
  ): Promise<Result<AcceptInviteCodeResult, AcceptInviteCodeApiError>> {
    this.acceptInviteCodeCalls.push(code);
    this.acceptInviteCodeConsentCalls.push(
      areas ? { consent, consentVersion, areas } : { consent, consentVersion },
    );
    if (this.shouldFail) {
      return fail<AcceptInviteCodeApiError>(
        this.failError as AcceptInviteCodeApiError,
      );
    }
    if (this.nextAcceptInviteCodeError !== null) {
      const { code: errorCode, message } = this.nextAcceptInviteCodeError;
      this.nextAcceptInviteCodeError = null;
      const status =
        errorCode === "invalid_code"
          ? 404
          : errorCode === "self_invite"
            ? 400
            : 409; // exists | code_already_used | coach_client_limit_reached
      return fail<AcceptInviteCodeApiError>({
        kind: "api",
        code: "server",
        message,
        status,
        acceptCode: errorCode,
      });
    }
    return ok(this.nextAcceptInviteCodeResult);
  }

  /**
   * Next success value returned by `respondToClientRelationship`. Callers
   * that need per-call variation (e.g. echoing `relationshipId`/`action`)
   * can override this before invoking.
   */
  public nextRespondToClientResult: RespondToClientRequestResult = {
    success: true,
    relationshipId: "rel-1",
    clientId: "client-1",
    status: "active",
  };
  /**
   * When set, `respondToClientRelationship` returns this `ApiError` instead
   * of `nextRespondToClientResult` — consumed once. Set an
   * `entitlement_denied` / `status: 402` error to simulate the accept-at-cap
   * denial.
   */
  public nextRespondToClientError: ApiError | null = null;
  /** Captures every `respondToClientRelationship` call for assertions. */
  public respondToClientRelationshipCalls: {
    relationshipId: string;
    action: RelationshipResponseAction;
  }[] = [];

  async respondToClientRelationship(
    relationshipId: string,
    action: RelationshipResponseAction,
  ): Promise<Result<RespondToClientRequestResult, ApiError>> {
    this.respondToClientRelationshipCalls.push({ relationshipId, action });
    if (this.shouldFail) {
      return fail<ApiError>(this.failError);
    }
    if (this.nextRespondToClientError !== null) {
      const error = this.nextRespondToClientError;
      this.nextRespondToClientError = null;
      return fail<ApiError>(error);
    }
    return ok({
      ...this.nextRespondToClientResult,
      relationshipId,
      status: action === "accept" ? "active" : "declined",
    });
  }

  // -- Nutrition / Fuel (M9) --

  /** Food library fixture (search + barcode resolve read this). */
  public foods: Food[] = [];
  /** Logged entries fixture; `logEntry`/`editEntry`/`deleteEntry` mutate it. */
  public nutritionEntries: NutritionEntry[] = [];
  public nutritionTarget: NutritionTarget | null = null;
  /** Water cups keyed by YYYY-MM-DD. */
  public water: Record<string, number> = {};
  public recipes: Recipe[] = [];
  public meals: Meal[] = [];
  /** When set, `resolveBarcode` returns this error instead of searching foods. */
  public nextBarcodeError: { status: number; message: string } | null = null;
  /** Pre-fill returned by `importRecipeUrl` (null → 422 no_recipe_microdata). */
  public importedRecipe: ImportedRecipe | null = null;
  public logEntryCalls: LogEntryInput[] = [];
  public setWaterCalls: { date: string; cups: number }[] = [];
  private seq = 0;
  private id(prefix: string): string {
    this.seq += 1;
    return `${prefix}-${this.seq}`;
  }

  async getFuelToday(date: string): Promise<Result<FuelToday, ApiError>> {
    const entries = this.nutritionEntries.filter((e) =>
      e.loggedAt.startsWith(date),
    );
    const macro = computeConsumed(entries);
    const waterCups = this.water[date] ?? 0;
    return this.mayFail<FuelToday>({
      date,
      targets: this.nutritionTarget,
      consumed: { ...macro, waterCups },
      remainingKcal: computeRemaining(this.nutritionTarget, macro),
      entriesBySlot: groupBySlot(entries),
    });
  }

  async getNutritionEntries(
    date: string,
  ): Promise<Result<NutritionEntry[], ApiError>> {
    return this.mayFail<NutritionEntry[]>(
      this.nutritionEntries.filter((e) => e.loggedAt.startsWith(date)),
    );
  }

  async getNutritionTarget(): Promise<
    Result<NutritionTarget | null, ApiError>
  > {
    return this.mayFail<NutritionTarget | null>(this.nutritionTarget);
  }

  async getWaterToday(date: string): Promise<Result<WaterToday, ApiError>> {
    return this.mayFail<WaterToday>({
      cups: this.water[date] ?? 0,
      goal: this.nutritionTarget?.waterCups ?? 8,
    });
  }

  async getRecipes(): Promise<Result<Recipe[], ApiError>> {
    // List view omits ingredients (matches the backend payload-size choice).
    return this.mayFail<Recipe[]>(
      this.recipes.map((r) => ({ ...r, ingredients: [] })),
    );
  }

  async getRecipe(id: string): Promise<Result<Recipe, ApiError>> {
    const recipe = this.recipes.find((r) => r.id === id);
    if (!recipe)
      return fail<ApiError>({
        kind: "api",
        code: "not_found",
        message: "recipe_not_found",
        status: 404,
      });
    return this.mayFail<Recipe>(recipe);
  }

  async getMeals(): Promise<Result<Meal[], ApiError>> {
    return this.mayFail<Meal[]>(this.meals.map((m) => ({ ...m, items: [] })));
  }

  async searchFoods(query: string): Promise<Result<Food[], ApiError>> {
    const q = query.toLowerCase();
    return this.mayFail<Food[]>(
      this.foods.filter((f) => f.name.toLowerCase().includes(q)),
    );
  }

  async resolveBarcode(code: string): Promise<Result<Food, ApiError>> {
    if (this.nextBarcodeError) {
      const { status, message } = this.nextBarcodeError;
      return fail<ApiError>({
        kind: "api",
        code: status === 404 ? "not_found" : "server",
        message,
        status,
      });
    }
    const food = this.foods.find((f) => f.barcode === code);
    if (!food)
      return fail<ApiError>({
        kind: "api",
        code: "not_found",
        message: "barcode_not_found",
        status: 404,
      });
    return this.mayFail<Food>(food);
  }

  async logEntry(
    input: LogEntryInput,
  ): Promise<Result<NutritionEntry, ApiError>> {
    this.logEntryCalls.push(input);
    if (this.shouldFail) return fail<ApiError>(this.failError);
    // Mirror the server's macro authority: re-derive from the referenced food.
    let macro = {
      kcal: input.kcal ?? 0,
      proteinG: input.proteinG ?? 0,
      carbsG: input.carbsG ?? 0,
      fatG: input.fatG ?? 0,
    };
    if (input.foodId) {
      const food = this.foods.find((f) => f.id === input.foodId);
      if (food) macro = scaleFoodMacros(food, input.servings);
    }
    const entry: NutritionEntry = {
      id: this.id("entry"),
      userId: this.profiles[0]?.id ?? "test-user",
      foodId: input.foodId ?? null,
      recipeId: input.recipeId ?? null,
      mealId: input.mealId ?? null,
      mealSlot: input.mealSlot,
      servings: input.servings,
      ...macro,
      loggedAt: input.loggedAt,
      loggedByUserId: null,
      aiEstimated: false,
      aiConfidence: null,
      customName: null,
    };
    this.nutritionEntries.push(entry);
    return ok(entry);
  }

  async editEntry(
    id: string,
    input: EditEntryInput,
  ): Promise<Result<NutritionEntry, ApiError>> {
    if (this.shouldFail) return fail<ApiError>(this.failError);
    const idx = this.nutritionEntries.findIndex((e) => e.id === id);
    if (idx === -1)
      return fail<ApiError>({
        kind: "api",
        code: "not_found",
        message: "entry_not_found",
        status: 404,
      });
    const updated = { ...this.nutritionEntries[idx], ...input };
    this.nutritionEntries[idx] = updated;
    return ok(updated);
  }

  async deleteEntry(id: string): Promise<Result<void, ApiError>> {
    if (this.shouldFail) return fail<ApiError>(this.failError);
    const before = this.nutritionEntries.length;
    this.nutritionEntries = this.nutritionEntries.filter((e) => e.id !== id);
    if (this.nutritionEntries.length === before)
      return fail<ApiError>({
        kind: "api",
        code: "not_found",
        message: "entry_not_found",
        status: 404,
      });
    return ok(undefined);
  }

  async setTargets(
    input: SetTargetsInput,
  ): Promise<Result<NutritionTarget, ApiError>> {
    if (this.shouldFail) return fail<ApiError>(this.failError);
    const next: NutritionTarget = {
      userId: this.profiles[0]?.id ?? "test-user",
      dailyKcal: input.dailyKcal,
      proteinG: input.proteinG,
      carbsG: input.carbsG,
      fatG: input.fatG,
      waterCups: input.waterCups,
      preset: input.preset ?? "custom",
      // Self-write leaves any existing trainer attribution untouched.
      setByUserId: this.nutritionTarget?.setByUserId ?? null,
      setByName: this.nutritionTarget?.setByName ?? null,
      updatedAt: new Date().toISOString(),
    };
    this.nutritionTarget = next;
    return ok(next);
  }

  async setWater(
    date: string,
    cups: number,
  ): Promise<Result<WaterToday, ApiError>> {
    this.setWaterCalls.push({ date, cups });
    if (this.shouldFail) return fail<ApiError>(this.failError);
    const next = Math.max(0, Math.trunc(cups));
    this.water[date] = next;
    return ok({ cups: next, goal: this.nutritionTarget?.waterCups ?? 8 });
  }

  async createFood(input: CreateFoodInput): Promise<Result<Food, ApiError>> {
    if (this.shouldFail) return fail<ApiError>(this.failError);
    const food: Food = {
      id: this.id("food"),
      name: input.name,
      brand: input.brand ?? null,
      barcode: input.barcode ?? null,
      kcal: input.kcal,
      proteinG: input.proteinG,
      carbsG: input.carbsG,
      fatG: input.fatG,
      servingSize: input.servingSize,
      servingUnit: input.servingUnit,
      servingQuantity: null,
      source: "user",
      createdBy: this.profiles[0]?.id ?? "test-user",
    };
    this.foods.push(food);
    return ok(food);
  }

  async createRecipe(
    input: CreateRecipeInput,
  ): Promise<Result<Recipe, ApiError>> {
    if (this.shouldFail) return fail<ApiError>(this.failError);
    // Materialise totals from the ingredients' linked foods × quantity.
    const totals = input.ingredients.reduce(
      (acc, ing) => {
        const food = ing.foodId
          ? this.foods.find((f) => f.id === ing.foodId)
          : undefined;
        if (!food) return acc;
        return {
          kcal: acc.kcal + food.kcal * ing.quantity,
          proteinG: acc.proteinG + food.proteinG * ing.quantity,
          carbsG: acc.carbsG + food.carbsG * ing.quantity,
          fatG: acc.fatG + food.fatG * ing.quantity,
        };
      },
      { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
    );
    const recipe: Recipe = {
      id: this.id("recipe"),
      userId: this.profiles[0]?.id ?? "test-user",
      name: input.name,
      photoUrl: input.photoUrl ?? null,
      servings: input.servings,
      instructions: input.instructions ?? null,
      source: "manual",
      sourceUrl: null,
      totalKcal: Math.round(totals.kcal),
      totalProteinG: Math.round(totals.proteinG),
      totalCarbsG: Math.round(totals.carbsG),
      totalFatG: Math.round(totals.fatG),
      ingredients: input.ingredients.map((ing) => ({
        id: this.id("ing"),
        foodId: ing.foodId ?? null,
        customName: ing.customName ?? null,
        quantity: ing.quantity,
        unit: ing.unit,
        sortOrder: ing.sortOrder,
      })),
    };
    this.recipes.push(recipe);
    return ok(recipe);
  }

  async importRecipeUrl(
    url: string,
  ): Promise<Result<ImportedRecipe, ApiError>> {
    if (this.shouldFail) return fail<ApiError>(this.failError);
    if (!this.importedRecipe)
      return fail<ApiError>({
        kind: "api",
        code: "server",
        message: "no_recipe_microdata",
        status: 422,
      });
    return ok({ ...this.importedRecipe, sourceUrl: url });
  }

  async createMeal(input: CreateMealInput): Promise<Result<Meal, ApiError>> {
    if (this.shouldFail) return fail<ApiError>(this.failError);
    // Materialise totals from food items (per-serving × servings) + recipe
    // items (recipe total / recipe servings × servings).
    const totals = input.items.reduce(
      (acc, it) => {
        if (it.foodId) {
          const food = this.foods.find((f) => f.id === it.foodId);
          if (food) {
            const m = scaleFoodMacros(food, it.servings);
            return {
              kcal: acc.kcal + m.kcal,
              proteinG: acc.proteinG + m.proteinG,
              carbsG: acc.carbsG + m.carbsG,
              fatG: acc.fatG + m.fatG,
            };
          }
        }
        if (it.recipeId) {
          const recipe = this.recipes.find((r) => r.id === it.recipeId);
          if (recipe) {
            const m = scaleRecipeMacros(recipe, it.servings);
            return {
              kcal: acc.kcal + m.kcal,
              proteinG: acc.proteinG + m.proteinG,
              carbsG: acc.carbsG + m.carbsG,
              fatG: acc.fatG + m.fatG,
            };
          }
        }
        return acc;
      },
      { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
    );
    const meal: Meal = {
      id: this.id("meal"),
      userId: this.profiles[0]?.id ?? "test-user",
      name: input.name,
      photoUrl: input.photoUrl ?? null,
      totalKcal: Math.round(totals.kcal),
      totalProteinG: Math.round(totals.proteinG),
      totalCarbsG: Math.round(totals.carbsG),
      totalFatG: Math.round(totals.fatG),
      items: input.items.map((it) => ({
        id: this.id("item"),
        foodId: it.foodId ?? null,
        recipeId: it.recipeId ?? null,
        servings: it.servings,
        sortOrder: it.sortOrder,
      })),
    };
    this.meals.push(meal);
    return ok(meal);
  }

  // -- M9.5 Tier B: AI photo / free-text food estimation --

  /** Canned estimate `estimateFromPhoto`/`estimateFromText` return by default. */
  public aiEstimate: AiEstimate = {
    foods: [
      {
        name: "Grilled chicken breast",
        quantity: 180,
        unit: "g",
        estimatedGrams: 180,
        kcal: 300,
        proteinG: 56,
        carbsG: 0,
        fatG: 7,
        confidence: 0.94,
      },
    ],
    overallConfidence: 0.94,
    notes: null,
  };
  /** When set, both AI estimate methods return this error instead. */
  public nextAiEstimateError: { status: number; message: string } | null = null;
  public estimateFromPhotoCalls: EstimateFromPhotoInput[] = [];
  public estimateFromTextCalls: EstimateFromTextInput[] = [];

  async estimateFromPhoto(
    input: EstimateFromPhotoInput,
  ): Promise<Result<AiEstimate, ApiError>> {
    this.estimateFromPhotoCalls.push(input);
    if (this.nextAiEstimateError) {
      const { status, message } = this.nextAiEstimateError;
      return fail<ApiError>({ kind: "api", code: "server", message, status });
    }
    return this.mayFail<AiEstimate>(this.aiEstimate);
  }

  async estimateFromText(
    input: EstimateFromTextInput,
  ): Promise<Result<AiEstimate, ApiError>> {
    this.estimateFromTextCalls.push(input);
    if (this.nextAiEstimateError) {
      const { status, message } = this.nextAiEstimateError;
      return fail<ApiError>({ kind: "api", code: "server", message, status });
    }
    return this.mayFail<AiEstimate>(this.aiEstimate);
  }

  // -- Recipes AI (PR3): snap-photo extraction + AI ingredient resolve --

  /** Canned extraction `extractRecipeFromPhoto` returns by default. */
  public extractedRecipe: ExtractedRecipe = {
    title: "Chicken & rice bowl",
    servings: 2,
    timeMinutes: 25,
    ingredients: [
      { name: "Chicken breast", quantity: 300, unit: "g" },
      { name: "Jasmine rice", quantity: 200, unit: "g" },
    ],
    steps: ["Marinate the chicken.", "Cook the rice.", "Assemble."],
    confidence: 0.96,
    notes: null,
  };
  /** When set, `extractRecipeFromPhoto`, `resolveIngredient`, AND
   * `estimateRecipe` return this error instead. */
  public nextRecipeAiError: { status: number; message: string } | null = null;
  public extractRecipeFromPhotoCalls: ExtractRecipePhotoInput[] = [];
  public resolveIngredientCalls: ResolveIngredientInput[] = [];
  /** Canned whole-recipe estimate `estimateRecipe` returns by default. */
  public estimatedRecipeMacros: EstimatedRecipeMacros = {
    kcal: 620,
    proteinG: 40,
    carbsG: 55,
    fatG: 22,
    confidence: 0.82,
  };
  public estimateRecipeCalls: EstimateRecipeInput[] = [];

  async extractRecipeFromPhoto(
    input: ExtractRecipePhotoInput,
  ): Promise<Result<ExtractedRecipe, ApiError>> {
    this.extractRecipeFromPhotoCalls.push(input);
    if (this.nextRecipeAiError) {
      const { status, message } = this.nextRecipeAiError;
      return fail<ApiError>({ kind: "api", code: "server", message, status });
    }
    return this.mayFail<ExtractedRecipe>(this.extractedRecipe);
  }

  async resolveIngredient(
    input: ResolveIngredientInput,
  ): Promise<Result<Food, ApiError>> {
    this.resolveIngredientCalls.push(input);
    if (this.nextRecipeAiError) {
      const { status, message } = this.nextRecipeAiError;
      return fail<ApiError>({ kind: "api", code: "server", message, status });
    }
    const food: Food = {
      id: this.id("ai-food"),
      name: input.name,
      brand: null,
      barcode: null,
      kcal: 150,
      proteinG: 10,
      carbsG: 15,
      fatG: 5,
      servingSize: 100,
      servingUnit: "g",
      servingQuantity: null,
      source: "ai_recognized",
      createdBy: null,
    };
    this.foods.push(food);
    return this.mayFail<Food>(food);
  }

  async estimateRecipe(
    input: EstimateRecipeInput,
  ): Promise<Result<EstimatedRecipeMacros, ApiError>> {
    this.estimateRecipeCalls.push(input);
    if (this.nextRecipeAiError) {
      const { status, message } = this.nextRecipeAiError;
      return fail<ApiError>({ kind: "api", code: "server", message, status });
    }
    return this.mayFail<EstimatedRecipeMacros>(this.estimatedRecipeMacros);
  }

  /** Client-side relationships fixture (Requests screen + You section). */
  public clientRelationships: ClientTrainerRelationship[] = [];
  /** Captures respondToRelationship calls for assertions. */
  public respondToRelationshipCalls: {
    relationshipId: string;
    action: RelationshipResponseAction;
    consent?: boolean;
    consentVersion?: string;
    areas?: SharingAreas;
  }[] = [];

  async getClientRelationships(
    status?: ClientRelationshipStatus,
  ): Promise<Result<ClientTrainerRelationship[], ApiError>> {
    const rows = status
      ? this.clientRelationships.filter((r) => r.status === status)
      : this.clientRelationships;
    return this.mayFail<ClientTrainerRelationship[]>([...rows]);
  }

  async respondToRelationship(
    relationshipId: string,
    action: RelationshipResponseAction,
    consent?: boolean,
    consentVersion?: string,
    areas?: SharingAreas,
  ): Promise<Result<RelationshipResponseResult, ApiError>> {
    this.respondToRelationshipCalls.push({
      relationshipId,
      action,
      consent,
      consentVersion,
      ...(areas ? { areas } : {}),
    });
    const result = this.mayFail<RelationshipResponseResult>({
      relationshipId,
      trainerId: "trainer-test",
      status: action === "accept" ? "active" : "terminated",
    });
    if (result.ok) {
      this.clientRelationships = this.clientRelationships.filter(
        (r) => r.relationshipId !== relationshipId,
      );
    }
    return result;
  }

  /** Captures `leaveCoach` calls (spec 25 coach↔client offboarding F1). */
  public leaveCoachCalls: string[] = [];

  async leaveCoach(
    relationshipId: string,
  ): Promise<Result<{ ended: true }, ApiError>> {
    this.leaveCoachCalls.push(relationshipId);
    const result = this.mayFail<{ ended: true }>({ ended: true });
    if (result.ok) {
      this.clientRelationships = this.clientRelationships.filter(
        (r) => r.relationshipId !== relationshipId,
      );
    }
    return result;
  }

  // -- PER-126 (APP-A3): athlete coaching reads --

  /** Fixture for `getMyCoaching`. Leaving a coach drops it from `coaches`. */
  public myCoaching: MyCoaching = { coaches: [], asOf: "2026-11-23T09:00:00Z" };
  public getMyCoachingCalls = 0;

  async getMyCoaching(): Promise<Result<MyCoaching, ApiError>> {
    this.getMyCoachingCalls += 1;
    return this.mayFail<MyCoaching>({
      ...this.myCoaching,
      coaches: this.myCoaching.coaches.filter((c) =>
        this.leaveCoachCalls.every((id) => id !== c.relationshipId),
      ),
    });
  }

  // -- PER-130 (APP-C2): the athlete's coach forms --

  /** Fixture for `getMyFormRequests`. */
  public formRequests: AthleteFormRequests = {
    requests: [],
    asOf: "2026-11-26T09:00:00Z",
  };
  public getMyFormRequestsCalls = 0;

  async getMyFormRequests(): Promise<Result<AthleteFormRequests, ApiError>> {
    this.getMyFormRequestsCalls += 1;
    return this.mayFail<AthleteFormRequests>(
      JSON.parse(JSON.stringify(this.formRequests)) as AthleteFormRequests,
    );
  }

  /** Answers for `submitFormResponse`, in order; then 201. */
  public submitFormResponseResults: Result<FormResponseSubmit, ApiError>[] = [];
  public submitFormResponseCalls: {
    requestId: string;
    answers: Record<string, unknown>;
    idempotencyKey: string;
    prefilled?: string[];
  }[] = [];

  async submitFormResponse(
    requestId: string,
    answers: Record<string, unknown>,
    idempotencyKey: string,
    prefilled: readonly string[] = [],
  ): Promise<Result<FormResponseSubmit, ApiError>> {
    this.submitFormResponseCalls.push({
      requestId,
      answers,
      idempotencyKey,
      ...(prefilled.length > 0 ? { prefilled: [...prefilled] } : {}),
    });
    return (
      this.submitFormResponseResults.shift() ??
      ok({ status: 201, json: { data: { id: `resp-${requestId}` } } })
    );
  }

  /** Answers for `createFormAnswerUpload`, in order; then a fresh upload. */
  public formUploadResults: Result<FormAnswerUpload, ApiError>[] = [];
  public createFormAnswerUploadCalls: {
    bytes: number;
    idempotencyKey: string;
  }[] = [];

  async createFormAnswerUpload(
    bytes: number,
    idempotencyKey: string,
  ): Promise<Result<FormAnswerUpload, ApiError>> {
    this.createFormAnswerUploadCalls.push({ bytes, idempotencyKey });
    const n = this.createFormAnswerUploadCalls.length;
    return (
      this.formUploadResults.shift() ??
      ok({
        mediaId: `media-${n}`,
        status: "pending",
        upload: {
          url: `https://bucket.example/${n}`,
          method: "PUT",
          headers: { "Content-Type": "image/jpeg" },
          expiresAt: "2026-11-26T10:00:00Z",
        },
      })
    );
  }

  public putPresignedUploadResults: Result<void, ApiError>[] = [];
  public putPresignedUploadCalls: { url: string; size: number }[] = [];

  async putPresignedUpload(
    upload: NonNullable<FormAnswerUpload["upload"]>,
    body: Blob,
  ): Promise<Result<void, ApiError>> {
    this.putPresignedUploadCalls.push({ url: upload.url, size: body.size });
    return this.putPresignedUploadResults.shift() ?? ok(undefined);
  }

  /** Previews by upper-case code; an unknown code answers 404 `invalid_code`. */
  public invitePreviews: Record<string, InvitePreview> = {};
  public getInvitePreviewCalls: string[] = [];
  /** When set, the next `getInvitePreview` returns this domain error. */
  public nextInvitePreviewError: {
    code: AcceptInviteCodeErrorCode;
    status: number;
    message: string;
  } | null = null;

  async getInvitePreview(
    code: string,
  ): Promise<Result<InvitePreview, AcceptInviteCodeApiError>> {
    this.getInvitePreviewCalls.push(code);
    if (this.shouldFail) {
      return fail<AcceptInviteCodeApiError>(
        this.failError as AcceptInviteCodeApiError,
      );
    }
    const err = this.nextInvitePreviewError;
    if (err !== null) {
      this.nextInvitePreviewError = null;
      return fail<AcceptInviteCodeApiError>({
        kind: "api",
        code: "server",
        message: err.message,
        status: err.status,
        acceptCode: err.code,
      });
    }
    const preview = this.invitePreviews[code.toUpperCase()];
    if (!preview) {
      return fail<AcceptInviteCodeApiError>({
        kind: "api",
        code: "not_found",
        message: "Invalid or expired invite code.",
        status: 404,
        acceptCode: "invalid_code",
      });
    }
    return ok(preview);
  }

  // -- Programs (19-programs, Phase 9 mobile — coach F1) --

  /** List fixture returned by `listPrograms`. Defaults to empty. */
  public programs: ProgramSummary[] = [];
  /** Detail fixture returned by `getProgram`. Defaults to null (404). */
  public programDetail: ProgramDetail | null = null;
  /** Count of `listPrograms` calls (refresh-path assertions). */
  public listProgramsCalls = 0;
  public getProgramCalls: string[] = [];
  public createProgramCalls: CreateProgramInput[] = [];
  public updateProgramCalls: { id: string; input: UpdateProgramInput }[] = [];
  public deleteProgramCalls: string[] = [];
  public assignProgramCalls: {
    programId: string;
    input: AssignProgramInput;
  }[] = [];
  public assignProgramToMeCalls: AssignProgramToMeInput[] = [];
  public unassignProgramCalls: {
    programId: string;
    assignmentId: string;
  }[] = [];
  public assignWorkoutCalls: { clientId: string; input: AssignWorkoutInput }[] =
    [];
  public unassignWorkoutCalls: {
    clientId: string;
    assignmentId: string;
  }[] = [];
  /**
   * When set, the next mutating programs call (create/update/delete/assign/
   * unassign-workout) fails with this domain-coded error instead of
   * succeeding. Mirrors `nextInviteError`. Consumed once per call — tests
   * re-set it between assertions if they need repeated failures.
   */
  public nextProgramError: {
    code:
      | "invalid_workouts"
      | "not_found"
      | "PROGRAM_HAS_LIVE_ASSIGNMENTS"
      | "not_your_client"
      | "already_assigned"
      | "PROGRAM_EMPTY"
      | "invalid_workout"
      | "not_deletable"
      | "not_swappable"
      | "same_workout"
      | "planning_not_available"
      | "coach_subscription_required";
    message: string;
  } | null = null;

  private programErrorStatus(
    code: NonNullable<InMemoryApiAdapter["nextProgramError"]>["code"],
  ): number {
    switch (code) {
      case "invalid_workouts":
      case "invalid_workout":
      case "PROGRAM_EMPTY":
      case "same_workout":
        return 422;
      case "not_found":
        return 404;
      case "not_your_client":
      case "planning_not_available":
      case "coach_subscription_required":
        return 403;
      case "already_assigned":
      case "PROGRAM_HAS_LIVE_ASSIGNMENTS":
      case "not_deletable":
      case "not_swappable":
        return 409;
    }
  }

  private failProgram<T>(): Result<T, ProgramApiError> | null {
    if (this.shouldFail) {
      return fail<ProgramApiError>(this.failError as ProgramApiError);
    }
    if (this.nextProgramError !== null) {
      const { code, message } = this.nextProgramError;
      this.nextProgramError = null;
      return fail<ProgramApiError>({
        kind: "api",
        code: "server",
        message,
        status: this.programErrorStatus(code),
        programCode: code,
      });
    }
    return null;
  }

  async listPrograms(): Promise<Result<ProgramSummary[], ApiError>> {
    this.listProgramsCalls += 1;
    return this.mayFail<ProgramSummary[]>([...this.programs]);
  }

  /** Detail fixture returned by `getAthleteProgram`. Defaults to null (404). */
  public athleteProgramDetail: AthleteProgramDetail | null = null;
  public getAthleteProgramCalls: string[] = [];

  async getAthleteProgram(
    id: string,
  ): Promise<Result<AthleteProgramDetail, ApiError>> {
    this.getAthleteProgramCalls.push(id);
    if (
      this.athleteProgramDetail === null ||
      this.athleteProgramDetail.id !== id
    ) {
      return fail<ApiError>({
        kind: "api",
        code: "not_found",
        message: "Programme not found",
        status: 404,
      });
    }
    return this.mayFail<AthleteProgramDetail>(this.athleteProgramDetail);
  }

  async getProgram(id: string): Promise<Result<ProgramDetail, ApiError>> {
    this.getProgramCalls.push(id);
    if (this.programDetail === null || this.programDetail.id !== id) {
      return fail<ApiError>({
        kind: "api",
        code: "not_found",
        message: "Program not found",
        status: 404,
      });
    }
    return this.mayFail<ProgramDetail>(this.programDetail);
  }

  async createProgram(
    input: CreateProgramInput,
  ): Promise<Result<ProgramDetail, ProgramApiError>> {
    this.createProgramCalls.push(input);
    const failure = this.failProgram<ProgramDetail>();
    if (failure) return failure;
    const now = new Date().toISOString();
    const detail: ProgramDetail = {
      id: `program-${this.programs.length + 1}`,
      name: input.name,
      description: input.description ?? null,
      durationWeeks: input.durationWeeks,
      daysPerWeek: input.daysPerWeek,
      workoutCount: input.workoutIds.length,
      activeClientCount: 0,
      createdAt: now,
      updatedAt: now,
      workouts: input.workoutIds.map((workoutId, idx) => ({
        id: `pw-${idx}`,
        workoutId,
        position: idx,
        name: `Workout ${idx + 1}`,
        estimatedDurationMinutes: null,
      })),
      assignments: [],
    };
    this.programs.push(detail);
    this.programDetail = detail;
    return ok(detail);
  }

  async updateProgram(
    id: string,
    input: UpdateProgramInput,
  ): Promise<Result<ProgramDetail, ProgramApiError>> {
    this.updateProgramCalls.push({ id, input });
    const failure = this.failProgram<ProgramDetail>();
    if (failure) return failure;
    if (this.programDetail === null || this.programDetail.id !== id) {
      return fail<ProgramApiError>({
        kind: "api",
        code: "not_found",
        message: "Program not found",
        status: 404,
        programCode: "not_found",
      });
    }
    const updated: ProgramDetail = {
      ...this.programDetail,
      ...(input.name !== undefined && { name: input.name }),
      ...(input.description !== undefined && {
        description: input.description,
      }),
      ...(input.durationWeeks !== undefined && {
        durationWeeks: input.durationWeeks,
      }),
      ...(input.daysPerWeek !== undefined && {
        daysPerWeek: input.daysPerWeek,
      }),
      ...(input.workoutIds !== undefined && {
        workoutCount: input.workoutIds.length,
        workouts: input.workoutIds.map((workoutId, idx) => ({
          id: `pw-${idx}`,
          workoutId,
          position: idx,
          name: `Workout ${idx + 1}`,
          estimatedDurationMinutes: null,
        })),
      }),
      updatedAt: new Date().toISOString(),
    };
    this.programDetail = updated;
    this.programs = this.programs.map((p) => (p.id === id ? updated : p));
    return ok(updated);
  }

  async deleteProgram(
    id: string,
  ): Promise<Result<{ deleted: true }, ProgramApiError>> {
    this.deleteProgramCalls.push(id);
    const failure = this.failProgram<{ deleted: true }>();
    if (failure) return failure;
    this.programs = this.programs.filter((p) => p.id !== id);
    if (this.programDetail?.id === id) this.programDetail = null;
    return ok({ deleted: true });
  }

  async assignProgram(
    programId: string,
    input: AssignProgramInput,
  ): Promise<Result<ProgramAssignmentRow, ProgramApiError>> {
    this.assignProgramCalls.push({ programId, input });
    const failure = this.failProgram<ProgramAssignmentRow>();
    if (failure) return failure;
    const now = new Date().toISOString();
    return ok<ProgramAssignmentRow>({
      id: `assignment-${this.assignProgramCalls.length}`,
      programId,
      clientId: input.clientId,
      assignedBy: "trainer-test",
      startDate: input.startDate ?? now.slice(0, 10),
      endDate: null,
      status: "assigned",
      showInPlan: input.showInPlan ?? true,
      showInLibrary: input.showInLibrary ?? true,
      createdAt: now,
      updatedAt: now,
    });
  }

  async assignProgramToMe(
    input: AssignProgramToMeInput,
  ): Promise<Result<ProgramAssignmentRow, ProgramApiError>> {
    this.assignProgramToMeCalls.push(input);
    const failure = this.failProgram<ProgramAssignmentRow>();
    if (failure) return failure;
    const now = new Date().toISOString();
    return ok<ProgramAssignmentRow>({
      id: `me-assignment-${this.assignProgramToMeCalls.length}`,
      programId: input.programId,
      clientId: "me",
      assignedBy: "me",
      startDate: now.slice(0, 10),
      endDate: null,
      status: "assigned",
      showInPlan: input.showInPlan ?? true,
      showInLibrary: input.showInLibrary ?? true,
      createdAt: now,
      updatedAt: now,
    });
  }

  async unassignProgram(
    programId: string,
    assignmentId: string,
  ): Promise<Result<{ unassigned: true }, ApiError>> {
    this.unassignProgramCalls.push({ programId, assignmentId });
    return this.mayFail<{ unassigned: true }>({ unassigned: true });
  }

  async assignWorkout(
    clientId: string,
    input: AssignWorkoutInput,
  ): Promise<Result<WorkoutAssignmentRow, ProgramApiError>> {
    this.assignWorkoutCalls.push({ clientId, input });
    const failure = this.failProgram<WorkoutAssignmentRow>();
    if (failure) return failure;
    const now = new Date().toISOString();
    return ok<WorkoutAssignmentRow>({
      id: `wa-${this.assignWorkoutCalls.length}`,
      clientId,
      workoutId: input.workoutId,
      assignedBy: "trainer-test",
      dueDate: input.dueDate ?? null,
      showInPlan: input.showInPlan ?? true,
      showInLibrary: input.showInLibrary ?? true,
      trainerNotes: input.trainerNotes ?? null,
      status: "assigned",
      createdAt: now,
      updatedAt: now,
    });
  }

  async unassignWorkout(
    clientId: string,
    assignmentId: string,
  ): Promise<Result<{ deleted: true }, ProgramApiError>> {
    this.unassignWorkoutCalls.push({ clientId, assignmentId });
    const failure = this.failProgram<{ deleted: true }>();
    if (failure) return failure;
    return ok({ deleted: true });
  }

  /** Fixtures + captures for the M18 coach client-assignments surface. */
  public clientWorkoutAssignments: Record<string, CoachClientAssignment[]> = {};
  public swapClientWorkoutAssignmentCalls: {
    clientId: string;
    assignmentId: string;
    input: SwapWorkoutInput;
  }[] = [];

  async getClientWorkoutAssignments(
    clientId: string,
  ): Promise<Result<CoachClientAssignment[], ApiError>> {
    if (this.shouldFail) return fail<ApiError>(this.failError);
    return ok(this.clientWorkoutAssignments[clientId] ?? []);
  }

  async swapClientWorkoutAssignment(
    clientId: string,
    assignmentId: string,
    input: SwapWorkoutInput,
  ): Promise<Result<WorkoutAssignmentRow, ProgramApiError>> {
    this.swapClientWorkoutAssignmentCalls.push({
      clientId,
      assignmentId,
      input,
    });
    const failure = this.failProgram<WorkoutAssignmentRow>();
    if (failure) return failure;
    const now = new Date().toISOString();
    return ok<WorkoutAssignmentRow>({
      id: assignmentId,
      clientId,
      workoutId: input.workoutId,
      assignedBy: "trainer-test",
      dueDate: null,
      showInPlan: true,
      showInLibrary: true,
      trainerNotes: null,
      status: "assigned",
      createdAt: now,
      updatedAt: now,
    });
  }

  /** PER-140: mirrors `?scope=single` — the fixture's single workouts only. */
  public getClientSingleWorkoutsCalls: string[] = [];
  async getClientSingleWorkouts(
    clientId: string,
  ): Promise<Result<CoachClientAssignment[], ApiError>> {
    this.getClientSingleWorkoutsCalls.push(clientId);
    if (this.shouldFail) return fail<ApiError>(this.failError);
    return ok(
      (this.clientWorkoutAssignments[clientId] ?? []).filter(
        (a) => !a.isProgrammeOccurrence,
      ),
    );
  }

  // ─── Loadout (spec-21) ─────────────────────────────────────────────────────
  //
  // Real in-memory behaviour rather than fixed stubs, because the two rules the
  // containers have to get right are both stateful: the duplicate-name 409 and the
  // `isUserOverride` requirement on the save path. A stub that always succeeds
  // would let a container that never sets `isUserOverride` pass its tests and then
  // 400 on a device.

  public savedGyms: SavedGym[] = [];
  /** Set by tests to script the preview; otherwise every row comes back kept. */
  public loadoutPreview: LoadoutPreview | null = null;
  public workoutVariations: Map<string, WorkoutVariationSummary[]> = new Map();
  public substitutes: SubstitutesResult = {
    best: [],
    others: [],
    meta: { truncated: false },
  };
  public equipmentScanDraft: EquipmentScanDraft | null = null;
  /**
   * Equipment ids the save path will treat as available. Left null = containment
   * is not enforced; set it to make `EQUIPMENT_NOT_AVAILABLE` reachable.
   */
  public saveContextEquipmentIds: string[] | null = null;
  /**
   * `exerciseId` → the equipment ids that exercise REQUIRES. Mirrors
   * `ExerciseRepository.findEquipmentRequirements`, which is what the real save
   * path consults. Tests populate this alongside `saveContextEquipmentIds` to make
   * `EQUIPMENT_NOT_AVAILABLE` reachable.
   */
  public exerciseEquipment: Map<string, string[]> = new Map();
  public createVariationCalls: {
    parentWorkoutId: string;
    input: CreateLoadoutVariationInput;
  }[] = [];
  public replaceVariationCalls: {
    parentWorkoutId: string;
    variationId: string;
    input: CreateLoadoutVariationInput;
  }[] = [];
  public previewLoadoutCalls: {
    workoutId: string;
    input: LoadoutPreviewInput;
  }[] = [];
  public scanEquipmentCalls: EquipmentScanInput[] = [];

  private static normaliseGymName(name: string): string {
    // Mirrors the backend's `lower(btrim(name))` expression index, so a test that
    // passes here is a test that would pass against Postgres.
    return name.trim().toLowerCase();
  }

  async getSavedGyms(): Promise<Result<SavedGym[], ApiError>> {
    return this.mayFail([...this.savedGyms]);
  }

  async createSavedGym(
    input: SavedGymInput,
  ): Promise<Result<SavedGym, ApiError>> {
    if (this.shouldFail) return fail<ApiError>(this.failError);
    const key = InMemoryApiAdapter.normaliseGymName(input.name);
    if (
      this.savedGyms.some(
        (gym) => InMemoryApiAdapter.normaliseGymName(gym.name) === key,
      )
    ) {
      return fail<ApiError>({
        kind: "api",
        code: "server",
        message: "A gym with that name already exists",
        status: 409,
        // ⚠ The WIRE code, transcribed from `savedGymsCreateHandler.ts:50` —
        // not the repository's `duplicate_name` status, which the handler
        // translates and never serialises. Without it, `LoadoutApiError.loadoutCode`
        // is always undefined here, so a container branching on a duplicate name
        // (rename prompt vs generic failure) cannot be tested at all, and a
        // container branching on the WRONG code passes.
        loadoutCode: "SAVED_GYM_NAME_TAKEN",
      } as ApiError);
    }
    const now = new Date().toISOString();
    const gym: SavedGym = {
      id: `gym-${this.savedGyms.length + 1}`,
      name: input.name,
      equipmentTypeIds: [...input.equipmentTypeIds],
      createdAt: now,
      updatedAt: now,
    };
    this.savedGyms.push(gym);
    return ok(gym);
  }

  async updateSavedGym(
    id: string,
    input: Partial<SavedGymInput>,
  ): Promise<Result<SavedGym, ApiError>> {
    if (this.shouldFail) return fail<ApiError>(this.failError);
    const index = this.savedGyms.findIndex((gym) => gym.id === id);
    if (index === -1) {
      return fail<ApiError>({
        kind: "api",
        code: "not_found",
        message: "Saved gym not found",
        status: 404,
      });
    }
    if (input.name != null) {
      const key = InMemoryApiAdapter.normaliseGymName(input.name);
      if (
        this.savedGyms.some(
          (gym, i) =>
            i !== index &&
            InMemoryApiAdapter.normaliseGymName(gym.name) === key,
        )
      ) {
        return fail<ApiError>({
          kind: "api",
          code: "server",
          message: "A gym with that name already exists",
          status: 409,
          // Wire code from `savedGymsUpdateHandler.ts:57`. See the create path.
          loadoutCode: "SAVED_GYM_NAME_TAKEN",
        } as ApiError);
      }
    }
    const existing = this.savedGyms[index] as SavedGym;
    const updated: SavedGym = {
      ...existing,
      ...(input.name != null ? { name: input.name } : {}),
      ...(input.equipmentTypeIds != null
        ? { equipmentTypeIds: [...input.equipmentTypeIds] }
        : {}),
      updatedAt: new Date().toISOString(),
    };
    this.savedGyms[index] = updated;
    return ok(updated);
  }

  async deleteSavedGym(id: string): Promise<Result<void, ApiError>> {
    if (this.shouldFail) return fail<ApiError>(this.failError);
    const index = this.savedGyms.findIndex((gym) => gym.id === id);
    if (index === -1) {
      return fail<ApiError>({
        kind: "api",
        code: "not_found",
        message: "Saved gym not found",
        status: 404,
      });
    }
    this.savedGyms.splice(index, 1);
    // Variations deliberately survive: the backend nulls `source_gym_id` rather
    // than cascading, so a test asserting the saved setup disappears here would be
    // asserting the opposite of the real behaviour.
    return ok(undefined);
  }

  async previewLoadout(
    workoutId: string,
    input: LoadoutPreviewInput,
  ): Promise<Result<LoadoutPreview, ApiError>> {
    this.previewLoadoutCalls.push({ workoutId, input });
    if (this.shouldFail) return fail<ApiError>(this.failError);

    const hasGym = input.savedGymId != null;
    const hasIds = input.equipmentTypeIds != null;
    if (hasGym === hasIds) {
      // The real 400. Modelled because "exactly one source" is the single easiest
      // thing for a container to get wrong when it threads both through one state
      // object.
      return fail<ApiError>({
        kind: "api",
        code: "server",
        message: "Provide exactly one of savedGymId or equipmentTypeIds",
        status: 400,
      });
    }
    if (this.loadoutPreview) return ok(this.loadoutPreview);

    const equipmentTypeIds = hasGym
      ? [
          ...(this.savedGyms.find((gym) => gym.id === input.savedGymId)
            ?.equipmentTypeIds ?? []),
        ]
      : [...(input.equipmentTypeIds ?? [])];

    return ok({
      workoutId,
      parentName: "Test workout",
      savedGymId: input.savedGymId ?? null,
      equipmentTypeIds,
      rows: [],
      meta: {
        keptCount: 0,
        swappedCount: 0,
        unresolvedCount: 0,
        intensityMismatchCount: 0,
        candidateCount: 0,
        candidatePoolTruncated: false,
        modelId: null,
      },
    });
  }

  async createWorkoutVariation(
    parentWorkoutId: string,
    input: CreateLoadoutVariationInput,
  ): Promise<Result<WorkoutVariationSummary, ApiError>> {
    this.createVariationCalls.push({ parentWorkoutId, input });
    if (this.shouldFail) return fail<ApiError>(this.failError);

    // Containment on rows NOT flagged as a deliberate override — the asymmetry the
    // real save path enforces (AC-4.2). This is what makes a container that forgets
    // `isUserOverride: true` fail in tests instead of on a device.
    //
    // ⚠ Checks the SUBSTITUTE's own equipment requirements, mirroring
    // `workoutVariationsCreateHandler`'s `findEquipmentRequirements` lookup. An
    // earlier version checked `substitutionReason.missingEquipment`, which is the
    // SOURCE row's gap — by construction the ids the kit lacks — and that got the
    // check backwards in both directions: every faithfully round-tripped
    // `equipment_unavailable` row failed even though its substitute was compatible
    // (inviting a container author to "fix" it by stamping `isUserOverride` on
    // everything, disabling the server's real check), while a manual override on a
    // KEPT row — `missingEquipment: []` — sailed through and then 400'd on device,
    // which is the exact scenario this exists to catch.
    // `?.length` not truthiness: `[]` is truthy, and the real handler SKIPS
    // containment entirely for an empty context
    // (`workoutVariationsCreateHandler.ts:243`). Without this a test setting an
    // empty kit would see the double reject every non-override row.
    if (this.saveContextEquipmentIds?.length) {
      const available = new Set(this.saveContextEquipmentIds);
      const offending = input.exercises.find((row) => {
        if (row.isUserOverride === true) return false;
        // Absent from the map = requires nothing, matching the real handler's
        // treatment of a row whose exercise vanished between preview and save.
        const required = this.exerciseEquipment.get(row.exerciseId) ?? [];
        return required.some((id) => !available.has(id));
      });
      if (offending) {
        return fail<ApiError>({
          kind: "api",
          code: "server",
          message:
            "One or more exercises need equipment this setup does not have. Flag the row as a user override to keep it anyway.",
          status: 400,
          loadoutCode: "EQUIPMENT_NOT_AVAILABLE",
        } as ApiError);
      }
    }

    const now = new Date().toISOString();
    const sourceGym =
      this.savedGyms.find((gym) => gym.id === input.sourceGymId) ?? null;
    const frozenEquipment = input.sourceEquipmentTypeIds
      ? [...input.sourceEquipmentTypeIds]
      : sourceGym
        ? [...sourceGym.equipmentTypeIds]
        : [];
    const variation: WorkoutVariationSummary = {
      id: `variation-${this.createVariationCalls.length}`,
      name: input.name,
      description: input.description ?? null,
      parentWorkoutId,
      variationKind: "loadout",
      sourceGymId: input.sourceGymId ?? null,
      sourceGymName: sourceGym?.name ?? null,
      sourceEquipmentTypeIds: frozenEquipment,
      currentSourceGymEquipmentTypeIds: sourceGym
        ? [...sourceGym.equipmentTypeIds]
        : null,
      currentSourceGymUpdatedAt: sourceGym?.updatedAt ?? null,
      estimatedDurationMinutes: input.estimatedDurationMinutes ?? null,
      swapCount: input.exercises.filter(
        (row) => row.substitutedFromExerciseId != null,
      ).length,
      createdAt: now,
      updatedAt: now,
    };
    const existing = this.workoutVariations.get(parentWorkoutId) ?? [];
    this.workoutVariations.set(parentWorkoutId, [variation, ...existing]);
    return ok(variation);
  }

  async replaceWorkoutVariation(
    parentWorkoutId: string,
    variationId: string,
    input: CreateLoadoutVariationInput,
  ): Promise<Result<WorkoutVariationSummary, ApiError>> {
    this.replaceVariationCalls.push({
      parentWorkoutId,
      variationId,
      input,
    });
    if (this.shouldFail) return fail<ApiError>(this.failError);

    const variations = this.workoutVariations.get(parentWorkoutId) ?? [];
    const index = variations.findIndex((item) => item.id === variationId);
    if (index === -1) {
      return fail<ApiError>({
        kind: "api",
        code: "not_found",
        message: "Saved setup not found",
        status: 404,
      });
    }

    if (this.saveContextEquipmentIds?.length) {
      const available = new Set(this.saveContextEquipmentIds);
      const offending = input.exercises.find((row) => {
        if (row.isUserOverride === true) return false;
        const required = this.exerciseEquipment.get(row.exerciseId) ?? [];
        return required.some((id) => !available.has(id));
      });
      if (offending) {
        return fail<ApiError>({
          kind: "api",
          code: "server",
          message:
            "One or more exercises need equipment this setup does not have. Flag the row as a user override to keep it anyway.",
          status: 400,
          loadoutCode: "EQUIPMENT_NOT_AVAILABLE",
        } as ApiError);
      }
    }

    const previous = variations[index] as WorkoutVariationSummary;
    const sourceGym =
      this.savedGyms.find((gym) => gym.id === input.sourceGymId) ?? null;
    const frozenEquipment = input.sourceEquipmentTypeIds
      ? [...input.sourceEquipmentTypeIds]
      : sourceGym
        ? [...sourceGym.equipmentTypeIds]
        : [];
    const replacement: WorkoutVariationSummary = {
      ...previous,
      name: input.name,
      description: input.description ?? null,
      sourceGymId: input.sourceGymId ?? null,
      sourceGymName: sourceGym?.name ?? null,
      sourceEquipmentTypeIds: frozenEquipment,
      currentSourceGymEquipmentTypeIds: sourceGym
        ? [...sourceGym.equipmentTypeIds]
        : null,
      currentSourceGymUpdatedAt: sourceGym?.updatedAt ?? null,
      estimatedDurationMinutes: input.estimatedDurationMinutes ?? null,
      swapCount: input.exercises.filter(
        (row) => row.substitutedFromExerciseId != null,
      ).length,
      updatedAt: new Date().toISOString(),
    };
    const next = [...variations];
    next[index] = replacement;
    this.workoutVariations.set(parentWorkoutId, next);
    return ok(replacement);
  }

  async getWorkoutVariations(
    parentWorkoutId: string,
  ): Promise<Result<WorkoutVariationSummary[], ApiError>> {
    return this.mayFail([
      ...(this.workoutVariations.get(parentWorkoutId) ?? []),
    ]);
  }

  async getExerciseSubstitutes(
    query: SubstitutesQuery,
  ): Promise<Result<SubstitutesResult, ApiError>> {
    if (this.shouldFail) return fail<ApiError>(this.failError);
    // With no kit, `best` is empty by design and everything is in `others` — the
    // standalone in-session swap's case (AC-4.4).
    if (!query.equipment || query.equipment.length === 0) {
      return ok({
        best: [],
        others: [...this.substitutes.best, ...this.substitutes.others],
        meta: this.substitutes.meta,
      });
    }
    return ok(this.substitutes);
  }

  async scanEquipment(
    input: EquipmentScanInput,
  ): Promise<Result<EquipmentScanDraft, ApiError>> {
    this.scanEquipmentCalls.push(input);
    if (this.shouldFail) return fail<ApiError>(this.failError);
    return ok(
      this.equipmentScanDraft ?? {
        detected: [],
        unmatched: [],
        notes: null,
        modelId: "test-model",
      },
    );
  }

  // ─── Mealprint (spec-26 Phase 0/1) ─────────────────────────────────────────

  /**
   * Canned `GET /nutrition/preferences`. Defaults to the DEFAULT shape with
   * `isDefault: true` — the real endpoint's no-row answer, and the state every
   * first-run test starts from.
   */
  public mealprintPreferences: MealprintPreferences = {
    userId: "user-1",
    ...DEFAULT_MEALPRINT_PREFERENCES,
    dietaryPatterns: [],
    avoidAllergens: [],
    avoidFoods: [],
    likedFoods: [],
    updatedAt: null,
    isDefault: true,
  };
  public setMealprintPreferencesCalls: SetMealprintPreferencesInput[] = [];
  /**
   * Canned 400 for the preference write.
   *
   * ⚠ Carries `preferenceField` so a test can prove the editor surfaces the
   * FIELD and the server's message rather than a generic failure — the whole
   * reason `requestPreferenceWrite` exists instead of `requestEnvelope`.
   */
  public nextPreferenceWriteError: {
    status: number;
    message: string;
    field?: string;
  } | null = null;

  /**
   * Canned `POST /nutrition/ai/meal-suggest`. Defaults to an EMPTY
   * `no_candidates` result, because that is the real state on staging until the
   * Open Food Facts re-seed lands and a fake whose default is a happy path
   * hides it.
   */
  public mealSuggestResult: MealSuggestResult = {
    suggestions: [],
    emptyReason: "no_candidates",
    remaining: null,
    containsUnverified: false,
    partialEnforcementOnly: false,
    labelCheckRequired: true,
  };
  public suggestMealsCalls: MealSuggestInput[] = [];
  /** Canned 402/422/429/503 for the suggest call. */
  public nextMealSuggestError: { status: number; message: string } | null =
    null;

  async getMealprintPreferences(): Promise<
    Result<MealprintPreferences, ApiError>
  > {
    return this.mayFail<MealprintPreferences>(this.mealprintPreferences);
  }

  async setMealprintPreferences(
    input: SetMealprintPreferencesInput,
  ): Promise<Result<MealprintPreferences, MealprintApiError>> {
    this.setMealprintPreferencesCalls.push(input);
    if (this.nextPreferenceWriteError) {
      const { status, message, field } = this.nextPreferenceWriteError;
      const error: MealprintApiError = {
        kind: "api",
        code: "server",
        message,
        status,
      };
      return fail<MealprintApiError>(
        field !== undefined ? { ...error, preferenceField: field } : error,
      );
    }
    if (this.shouldFail) return fail<MealprintApiError>(this.failError);
    // Echo the write back the way the real endpoint does: the stored row, with
    // `isDefault` now false. Tests that assert the cache holds the SERVER's
    // shape (not the submitted body) depend on this being a fresh object.
    this.mealprintPreferences = {
      ...this.mealprintPreferences,
      dietaryPatterns: [...input.dietaryPatterns],
      avoidAllergens: [...input.avoidAllergens],
      avoidFoods: [...input.avoidFoods],
      likedFoods: [...input.likedFoods],
      mealsPerDay: input.mealsPerDay,
      effortLevel: input.effortLevel,
      locale: input.locale,
      updatedAt: "2026-08-03T12:00:00.000Z",
      isDefault: false,
    };
    return ok(this.mealprintPreferences);
  }

  async suggestMeals(
    input: MealSuggestInput,
  ): Promise<Result<MealSuggestResult, ApiError>> {
    this.suggestMealsCalls.push(input);
    if (this.nextMealSuggestError) {
      const { status, message } = this.nextMealSuggestError;
      return fail<ApiError>({ kind: "api", code: "server", message, status });
    }
    return this.mayFail<MealSuggestResult>(this.mealSuggestResult);
  }

  // ─── Mealprint day plans (spec-26 Phase 2) ─────────────────────────────────

  public planGenerateResult: PlanGenerateResult = {
    meals: [],
    emptyReason: "no_candidates",
    target: null,
    totals: null,
    withinTolerance: false,
    labelCheckRequired: true,
  };
  public generatePlanCalls: PlanGenerateInput[] = [];
  public nextPlanGenerateError: { status: number; message: string } | null =
    null;

  public planSwapResult: PlanSwapResult = {
    meal: null,
    emptyReason: "no_candidates",
    labelCheckRequired: true,
  };
  public swapPlanMealCalls: PlanSwapInput[] = [];
  public nextPlanSwapError: { status: number; message: string } | null = null;

  /** Plans keyed by id — the store `acceptPlan` writes into and every other
   * plan method reads/mutates. */
  public plans = new Map<string, MealPlan>();
  /** Active plan per `date` — `null` is a valid stored value ("no plan"). */
  public activePlanByDate = new Map<string, MealPlan | null>();
  public acceptPlanCalls: PlanAcceptInput[] = [];
  public nextAcceptPlanError: MealPlanApiError | null = null;
  public nextGetPlanError: MealPlanApiError | null = null;
  public nextPatchPlanError: MealPlanApiError | null = null;
  public replacePlanMealCalls: {
    planId: string;
    mealId: string;
    input: PlanReplaceInput;
  }[] = [];
  public nextReplacePlanMealError: MealPlanApiError | null = null;
  public logPlanMealCalls: { planId: string; mealId: string }[] = [];
  public nextLogPlanMealError: { status: number; message: string } | null =
    null;
  /** Shopping lists keyed by plan id — seed via `.set(planId, list)`. */
  public shoppingListByPlanId = new Map<string, ShoppingList>();
  public nextGetShoppingListError: { status: number; message: string } | null =
    null;

  async generatePlan(
    input: PlanGenerateInput,
  ): Promise<Result<PlanGenerateResult, ApiError>> {
    this.generatePlanCalls.push(input);
    if (this.nextPlanGenerateError) {
      const { status, message } = this.nextPlanGenerateError;
      return fail<ApiError>({ kind: "api", code: "server", message, status });
    }
    return this.mayFail<PlanGenerateResult>(this.planGenerateResult);
  }

  async swapPlanMeal(
    input: PlanSwapInput,
  ): Promise<Result<PlanSwapResult, ApiError>> {
    this.swapPlanMealCalls.push(input);
    if (this.nextPlanSwapError) {
      const { status, message } = this.nextPlanSwapError;
      return fail<ApiError>({ kind: "api", code: "server", message, status });
    }
    return this.mayFail<PlanSwapResult>(this.planSwapResult);
  }

  async acceptPlan(
    input: PlanAcceptInput,
  ): Promise<Result<MealPlan, MealPlanApiError>> {
    this.acceptPlanCalls.push(input);
    if (this.nextAcceptPlanError)
      return fail<MealPlanApiError>(this.nextAcceptPlanError);
    if (this.shouldFail) return fail<MealPlanApiError>(this.failError);

    const plan: MealPlan = {
      id: `plan-${this.plans.size + 1}`,
      userId: "user-1",
      status: "active",
      planDate: input.planDate,
      groupId: input.groupId ?? null,
      mealsPerDay: input.meals.length,
      effortLevel: "balanced",
      targetKcal: 2200,
      targetProteinG: 160,
      targetCarbsG: 220,
      targetFatG: 70,
      source: "ai",
      createdByUserId: null,
      createdAt: "2026-08-05T12:00:00.000Z",
      acceptedAt: "2026-08-05T12:00:00.000Z",
      meals: input.meals.map((meal, index) => ({
        id: `plan-meal-${this.plans.size + 1}-${index}`,
        sortOrder: index,
        label: meal.label,
        logSlot: meal.logSlot,
        recipeId: meal.recipeId ?? null,
        mealId: meal.mealId ?? null,
        items: meal.items ?? null,
        kcal: 500,
        proteinG: 35,
        carbsG: 50,
        fatG: 15,
        aiReason: meal.aiReason ?? null,
        state: "planned",
        loggedEntryId: null,
      })),
    };
    this.plans.set(plan.id, plan);
    this.activePlanByDate.set(plan.planDate, plan);
    return ok(plan);
  }

  async getActivePlan(
    date: string,
  ): Promise<Result<MealPlan | null, ApiError>> {
    if (this.shouldFail) return fail<ApiError>(this.failError);
    return ok(this.activePlanByDate.get(date) ?? null);
  }

  async getPlan(id: string): Promise<Result<MealPlan, MealPlanApiError>> {
    if (this.nextGetPlanError)
      return fail<MealPlanApiError>(this.nextGetPlanError);
    const plan = this.plans.get(id);
    if (!plan) {
      return fail<MealPlanApiError>({
        kind: "api",
        code: "server",
        message: "not_found",
        status: 404,
        planErrorCode: "not_found",
      });
    }
    return ok(plan);
  }

  async patchPlan(
    id: string,
    input: PlanPatchInput,
  ): Promise<Result<MealPlan, MealPlanApiError>> {
    if (this.nextPatchPlanError)
      return fail<MealPlanApiError>(this.nextPatchPlanError);
    const plan = this.plans.get(id);
    if (!plan) {
      return fail<MealPlanApiError>({
        kind: "api",
        code: "server",
        message: "not_found",
        status: 404,
        planErrorCode: "not_found",
      });
    }
    const updated: MealPlan =
      "status" in input
        ? { ...plan, status: "archived" }
        : { ...plan, planDate: input.planDate, status: "active" };
    this.plans.set(id, updated);
    this.activePlanByDate.set(updated.planDate, updated);
    return ok(updated);
  }

  async deletePlan(id: string): Promise<Result<{ deleted: true }, ApiError>> {
    if (this.shouldFail) return fail<ApiError>(this.failError);
    this.plans.delete(id);
    return ok({ deleted: true });
  }

  async replacePlanMeal(
    planId: string,
    mealId: string,
    input: PlanReplaceInput,
  ): Promise<Result<MealPlan, MealPlanApiError>> {
    this.replacePlanMealCalls.push({ planId, mealId, input });
    if (this.nextReplacePlanMealError)
      return fail<MealPlanApiError>(this.nextReplacePlanMealError);
    const plan = this.plans.get(planId);
    if (!plan) {
      return fail<MealPlanApiError>({
        kind: "api",
        code: "server",
        message: "not_found",
        status: 404,
        planErrorCode: "not_found",
      });
    }
    const updated: MealPlan = {
      ...plan,
      meals: plan.meals.map((meal) =>
        meal.id === mealId
          ? {
              ...meal,
              label: input.label,
              logSlot: input.logSlot,
              recipeId: input.recipeId ?? null,
              mealId: input.mealId ?? null,
              items: input.items ?? null,
              aiReason: input.aiReason ?? null,
              state: "planned",
              loggedEntryId: null,
            }
          : meal,
      ),
    };
    this.plans.set(planId, updated);
    this.activePlanByDate.set(updated.planDate, updated);
    return ok(updated);
  }

  async logPlanMeal(
    planId: string,
    mealId: string,
  ): Promise<Result<PlanMealLogResult, ApiError>> {
    this.logPlanMealCalls.push({ planId, mealId });
    if (this.nextLogPlanMealError) {
      const { status, message } = this.nextLogPlanMealError;
      return fail<ApiError>({ kind: "api", code: "server", message, status });
    }
    const plan = this.plans.get(planId);
    const meal = plan?.meals.find((m) => m.id === mealId);
    if (!plan || !meal) {
      return fail<ApiError>({
        kind: "api",
        code: "server",
        message: "meal_not_found",
        status: 404,
      });
    }
    if (meal.state === "logged" && meal.loggedEntryId) {
      return ok({
        planMealId: meal.id,
        loggedEntryId: meal.loggedEntryId,
        alreadyLogged: true,
      });
    }
    const entryId = `entry-${mealId}`;
    const updated: MealPlan = {
      ...plan,
      meals: plan.meals.map((m) =>
        m.id === mealId ? { ...m, state: "logged", loggedEntryId: entryId } : m,
      ),
    };
    this.plans.set(planId, updated);
    this.activePlanByDate.set(updated.planDate, updated);
    return ok({
      planMealId: mealId,
      loggedEntryId: entryId,
      alreadyLogged: false,
    });
  }

  async getShoppingList(
    planId: string,
  ): Promise<Result<ShoppingList, ApiError>> {
    if (this.nextGetShoppingListError) {
      const { status, message } = this.nextGetShoppingListError;
      return fail<ApiError>({
        kind: "api",
        code: status === 404 ? "not_found" : "server",
        message,
        status,
      });
    }
    const list = this.shoppingListByPlanId.get(planId);
    if (!list) {
      return fail<ApiError>({
        kind: "api",
        code: "not_found",
        message: "not_found",
        status: 404,
      });
    }
    return ok(list);
  }

  // PER-132 Your meals. Seeded like the server: four defaults on first read.
  userMeals: UserMeal[] | null = null;
  nextGetUserMealsError: { status: number; message: string } | null = null;
  async getUserMeals(): Promise<Result<UserMealsResponse, ApiError>> {
    if (this.nextGetUserMealsError) {
      const { status, message } = this.nextGetUserMealsError;
      this.nextGetUserMealsError = null;
      return fail<ApiError>({ kind: "api", code: "server", message, status });
    }
    if (this.userMeals === null) {
      const now = new Date().toISOString();
      this.userMeals = (
        [
          ["breakfast", "Breakfast"],
          ["lunch", "Lunch"],
          ["snack", "Snack"],
          ["dinner", "Dinner"],
        ] as const
      ).map(([slot, name], i) => ({
        id: `00000000-0000-4000-8000-00000000000${i + 1}`,
        name,
        logSlot: slot,
        sortOrder: i,
        defaultKey: slot,
        clientRequestId: null,
        archivedAt: null,
        updatedAt: now,
      }));
    }
    return this.mayFail<UserMealsResponse>({
      meals: this.userMeals.map((m) => ({ ...m })),
      asOf: new Date().toISOString(),
    });
  }

  // PER-133 list meal plans. Tests seed `nutritionPlans` / `plansShopping`.
  nutritionPlans: NutritionPlansResponse = {
    mine: [],
    fromCoaches: [],
    deletedIds: [],
    asOf: "2026-11-23T10:00:00.000Z",
  };
  nutritionPlansCalls: (string | null)[] = [];
  async getNutritionPlans(
    since?: string | null,
  ): Promise<Result<NutritionPlansResponse, ApiError>> {
    this.nutritionPlansCalls.push(since ?? null);
    return this.mayFail<NutritionPlansResponse>(
      JSON.parse(JSON.stringify(this.nutritionPlans)) as NutritionPlansResponse,
    );
  }
  plansShopping: PlansShoppingList = {
    aisles: [],
    totalItems: 0,
    plans: [],
    asOf: "2026-11-23T10:00:00.000Z",
  };
  async getPlansShoppingList(): Promise<Result<PlansShoppingList, ApiError>> {
    return this.mayFail<PlansShoppingList>(
      JSON.parse(JSON.stringify(this.plansShopping)) as PlansShoppingList,
    );
  }

  // -- PER-129 (APP-C1): coach forms reads --

  /** Fixtures for the coach forms reads. */
  public coachFormsLibrary: CoachFormsLibrary = {
    forms: [],
    templates: [],
    asOf: "2026-11-24T09:00:00Z",
  };
  public coachFormStats: CoachFormStats = {
    forms: [],
    totals: {
      forms: 0,
      repeating: 0,
      outstanding: 0,
      onTimeRate: null,
      onTimeSample: 0,
    },
    asOf: "2026-11-24T09:00:00Z",
  };
  public coachFormSchedules: FormSchedule[] = [];
  public coachClientForms: Record<string, ClientForm[]> = {};
  public coachFormResponses: Record<string, FormResponsesPage["responses"]> =
    {};
  public coachFormsCalls: string[] = [];

  async getCoachForms(): Promise<Result<CoachFormsLibrary, ApiError>> {
    this.coachFormsCalls.push("forms");
    return this.mayFail(JSON.parse(JSON.stringify(this.coachFormsLibrary)));
  }

  async getCoachFormStats(): Promise<Result<CoachFormStats, ApiError>> {
    this.coachFormsCalls.push("stats");
    return this.mayFail(JSON.parse(JSON.stringify(this.coachFormStats)));
  }

  async getCoachFormSchedules(): Promise<Result<FormSchedule[], ApiError>> {
    this.coachFormsCalls.push("schedules");
    return this.mayFail(JSON.parse(JSON.stringify(this.coachFormSchedules)));
  }

  async getCoachClientForms(
    clientId: string,
  ): Promise<Result<ClientForm[], ApiError>> {
    this.coachFormsCalls.push(`client-forms:${clientId}`);
    return this.mayFail(
      JSON.parse(JSON.stringify(this.coachClientForms[clientId] ?? [])),
    );
  }

  async getCoachFormResponses(
    clientId: string,
  ): Promise<Result<FormResponsesPage, ApiError>> {
    this.coachFormsCalls.push(`responses:${clientId}`);
    return this.mayFail({
      responses: JSON.parse(
        JSON.stringify(this.coachFormResponses[clientId] ?? []),
      ),
      nextCursor: null,
    });
  }

  // -- PER-137 (APP-F1): progress photos — a small fake of BE-F1 --
  progressPhotoSets: ProgressPhotoSet[] = [];
  photoSharing: PhotoSharingStatus = {
    needsPrompt: false,
    coaches: [],
    consentVersion: "photos-v1",
    copy: "Share your progress photos with your coaches.",
  };
  /** Scripted failures, consumed one per call, per method. */
  progressPhotoFailures: {
    list: ApiError[];
    create: ApiError[];
    upload: ApiError[];
    complete: ApiError[];
  } = { list: [], create: [], upload: [], complete: [] };
  progressPhotoCalls: string[] = [];
  /** Idempotency key → set id, like the server's `client_request_id`. */
  private progressPhotoKeys = new Map<string, string>();
  /** `setId:pose` uploaded. */
  progressPhotoUploaded = new Set<string>();
  private nextProgressPhotoId = 1;

  async getProgressPhotos(): Promise<Result<ProgressPhotosResponse, ApiError>> {
    this.progressPhotoCalls.push("list");
    const failure = this.progressPhotoFailures.list.shift();
    if (failure) return fail(failure);
    return this.mayFail(
      JSON.parse(
        JSON.stringify({
          sets: this.progressPhotoSets.filter((s) => s.status === "ready"),
          photoSharing: this.photoSharing,
          asOf: "2026-11-25T10:00:00.000Z",
        }),
      ) as ProgressPhotosResponse,
    );
  }

  private photoUploadsFor(set: ProgressPhotoSet): ProgressPhotoUpload[] {
    return set.photos
      .filter((p) => !this.progressPhotoUploaded.has(`${set.id}:${p.pose}`))
      .map((p) => ({
        pose: p.pose,
        url: `https://bucket.test/${set.id}/${p.pose}.jpg?sig=1`,
        method: "PUT" as const,
        headers: {
          "Content-Type": "image/jpeg",
          "Content-Length": String(p.bytes),
        },
        expiresAt: "2026-11-25T10:10:00.000Z",
      }));
  }

  async createProgressPhotoSet(
    input: CreateProgressPhotoSetInput,
    idempotencyKey: string,
  ): Promise<Result<CreatedProgressPhotoSet, ApiError>> {
    this.progressPhotoCalls.push(`create:${idempotencyKey}`);
    const failure = this.progressPhotoFailures.create.shift();
    if (failure) return fail(failure);
    const existing = this.progressPhotoKeys.get(idempotencyKey);
    let set = this.progressPhotoSets.find((s) => s.id === existing);
    if (existing && !set) {
      return fail<ApiError>({
        kind: "api",
        code: "unknown",
        status: 409,
        message: "That photo set was deleted",
      });
    }
    if (!set) {
      const id = `set-${this.nextProgressPhotoId++}`;
      const now = "2026-11-25T10:00:00.000Z";
      set = {
        id,
        takenOn: input.takenOn,
        source: "self",
        status: "pending",
        createdAt: now,
        updatedAt: now,
        photos: input.poses.map((p) => ({
          id: `${id}-${p.pose}`,
          pose: p.pose,
          bytes: p.bytes,
          width: p.width ?? null,
          height: p.height ?? null,
          url: `https://view.test/${id}/${p.pose}.jpg`,
          expiresAt: "2026-11-25T10:15:00.000Z",
        })),
        weight: null,
        bodyFat: null,
      };
      this.progressPhotoSets.push(set);
      this.progressPhotoKeys.set(idempotencyKey, id);
    }
    return ok(
      JSON.parse(
        JSON.stringify({ set, uploads: this.photoUploadsFor(set) }),
      ) as CreatedProgressPhotoSet,
    );
  }

  async uploadProgressPhoto(
    upload: ProgressPhotoUpload,
    body: Blob,
  ): Promise<Result<void, ApiError>> {
    this.progressPhotoCalls.push(`upload:${upload.pose}:${body.size}`);
    const failure = this.progressPhotoFailures.upload.shift();
    if (failure) return fail(failure);
    const match =
      /^https:\/\/bucket\.test\/([^/]+)\/(front|side|back)\.jpg/.exec(
        upload.url,
      );
    if (match) this.progressPhotoUploaded.add(`${match[1]}:${match[2]}`);
    return ok(undefined);
  }

  async completeProgressPhotoSet(
    setId: string,
  ): Promise<Result<ProgressPhotoSet, ApiError>> {
    this.progressPhotoCalls.push(`complete:${setId}`);
    const failure = this.progressPhotoFailures.complete.shift();
    if (failure) return fail(failure);
    const set = this.progressPhotoSets.find((s) => s.id === setId);
    if (!set) {
      return fail<ApiError>({
        kind: "api",
        code: "not_found",
        status: 404,
        message: "Photo set not found",
      });
    }
    if (this.photoUploadsFor(set).length > 0) {
      return fail<ApiError>({
        kind: "api",
        code: "unknown",
        status: 422,
        message: "Some photos haven't finished uploading",
      });
    }
    set.status = "ready";
    return ok(JSON.parse(JSON.stringify(set)) as ProgressPhotoSet);
  }

  // -- PER-134 (APP-D3): Mealprint "Save as a plan" --

  /** Every save-from-Mealprint call, with its Idempotency-Key. */
  public mealprintSaves: {
    input: { fromMealprintPlanId: string; name?: string };
    key: string;
  }[] = [];
  /** Queue failures for the next save-from-Mealprint calls. */
  public mealprintSaveFailures: ApiError[] = [];

  async savePlanFromMealprint(
    input: { fromMealprintPlanId: string; name?: string },
    idempotencyKey: string,
  ): Promise<Result<NutritionPlan, ApiError>> {
    this.mealprintSaves.push({ input, key: idempotencyKey });
    const failure = this.mealprintSaveFailures.shift();
    if (failure) return fail(failure);
    const plan: NutritionPlan = {
      id: `plan-from-${input.fromMealprintPlanId}`,
      ownerId: "user-1",
      name: input.name ?? "Mealprint",
      notes: null,
      source: "mealprint",
      sourcePlanId: input.fromMealprintPlanId,
      revision: 1,
      archivedAt: null,
      createdAt: "2026-11-26T10:00:00.000Z",
      updatedAt: "2026-11-26T10:00:00.000Z",
      meals: [],
      totals: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
    };
    return ok(plan);
  }

  // -- PER-143 (APP-I1): coach resources --

  coachResources: CoachResource[] = [];
  coachClientResources = new Map<string, ClientResource[]>();
  myResources: AthleteResource[] = [];
  /** Clients whose C3.9 Resources switch is off (assign → 403). */
  resourcesOffClients = new Set<string>();
  resourceCalls: string[] = [];
  /** Idempotency-Key of each `createCoachResource` call, in order. */
  resourceKeysSent: string[] = [];
  resourceFailures: {
    list: ApiError[];
    create: ResourceSaveError[];
    archive: ApiError[];
    assign: AssignRefusal[];
    client: ApiError[];
    remove: ApiError[];
    upload: ApiError[];
    put: ApiError[];
    mine: ApiError[];
  } = {
    list: [],
    create: [],
    archive: [],
    assign: [],
    client: [],
    remove: [],
    upload: [],
    put: [],
    mine: [],
  };
  private resourceKeys = new Map<string, string>();

  async getCoachResources(): Promise<Result<CoachResource[], ApiError>> {
    this.resourceCalls.push("list");
    const failure = this.resourceFailures.list.shift();
    if (failure) return fail(failure);
    return ok(
      JSON.parse(
        JSON.stringify(this.coachResources.filter((r) => !r.archivedAt)),
      ) as CoachResource[],
    );
  }

  async createCoachResource(
    input: NewResourceInput,
    idempotencyKey: string,
  ): Promise<Result<CoachResource, ResourceSaveError>> {
    this.resourceCalls.push(`create:${input.kind}:${input.title}`);
    this.resourceKeysSent.push(idempotencyKey);
    const failure = this.resourceFailures.create.shift();
    if (failure) return fail(failure);
    const existing = this.coachResources.find(
      (r) => r.id === this.resourceKeys.get(idempotencyKey),
    );
    if (existing) return ok({ ...existing });
    const now = new Date().toISOString();
    const resource: CoachResource = {
      id: `srv-res-${this.coachResources.length + 1}`,
      kind: input.kind,
      title: input.title,
      url: input.url ?? null,
      mediaId: input.mediaId ?? null,
      mime: input.mediaId ? "image/jpeg" : null,
      bytes: input.mediaId ? 1000 : null,
      revision: 1,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.coachResources.unshift(resource);
    this.resourceKeys.set(idempotencyKey, resource.id);
    return ok({ ...resource });
  }

  async archiveCoachResource(
    resourceId: string,
  ): Promise<Result<void, ApiError>> {
    this.resourceCalls.push(`archive:${resourceId}`);
    const failure = this.resourceFailures.archive.shift();
    if (failure) return fail(failure);
    this.coachResources = this.coachResources.filter(
      (r) => r.id !== resourceId,
    );
    for (const [clientId, list] of this.coachClientResources) {
      this.coachClientResources.set(
        clientId,
        list.filter((a) => a.resource.id !== resourceId),
      );
    }
    return ok(undefined);
  }

  async assignCoachResources(
    resourceIds: string[],
    clientIds: string[],
  ): Promise<Result<AssignResultData, AssignRefusal>> {
    this.resourceCalls.push(
      `assign:${resourceIds.join(",")}>${clientIds.join(",")}`,
    );
    const failure = this.resourceFailures.assign.shift();
    if (failure) return fail(failure);
    const off = clientIds.filter((c) => this.resourcesOffClients.has(c));
    if (off.length > 0) return fail({ kind: "resources_off", clientIds: off });
    let created = 0;
    for (const clientId of clientIds) {
      const list = this.coachClientResources.get(clientId) ?? [];
      for (const id of resourceIds) {
        const resource = this.coachResources.find((r) => r.id === id);
        if (!resource) return fail({ kind: "not_found" });
        if (list.some((a) => a.resource.id === id)) continue;
        created++;
        list.unshift({
          assignmentId: `srv-as-${clientId}-${id}`,
          clientId,
          resource: { ...resource },
          assignedAt: new Date().toISOString(),
          openedAt: null,
        });
      }
      this.coachClientResources.set(clientId, list);
    }
    const assignments = clientIds.flatMap((clientId) =>
      (this.coachClientResources.get(clientId) ?? []).filter((a) =>
        resourceIds.includes(a.resource.id),
      ),
    );
    return ok({
      created,
      assignments: JSON.parse(JSON.stringify(assignments)) as ClientResource[],
    });
  }

  async getCoachClientResources(
    clientId: string,
  ): Promise<Result<ClientResource[], ApiError>> {
    this.resourceCalls.push(`client:${clientId}`);
    const failure = this.resourceFailures.client.shift();
    if (failure) return fail(failure);
    return ok(
      JSON.parse(
        JSON.stringify(this.coachClientResources.get(clientId) ?? []),
      ) as ClientResource[],
    );
  }

  async removeCoachClientResource(
    clientId: string,
    assignmentId: string,
  ): Promise<Result<void, ApiError>> {
    this.resourceCalls.push(`remove:${clientId}:${assignmentId}`);
    const failure = this.resourceFailures.remove.shift();
    if (failure) return fail(failure);
    this.coachClientResources.set(
      clientId,
      (this.coachClientResources.get(clientId) ?? []).filter(
        (a) => a.assignmentId !== assignmentId,
      ),
    );
    return ok(undefined);
  }

  async createCoachResourceUpload(
    contentType: string,
    bytes: number,
    idempotencyKey: string,
  ): Promise<Result<ResourceMediaUpload, ApiError>> {
    this.resourceCalls.push(`upload:${contentType}:${bytes}`);
    const failure = this.resourceFailures.upload.shift();
    if (failure) return fail(failure);
    return ok({
      mediaId: `media-${idempotencyKey}`,
      contentType,
      bytes,
      status: "pending",
      upload: {
        url: `https://bucket.test/resources/${idempotencyKey}`,
        method: "PUT",
        headers: { "content-type": contentType },
        expiresAt: "2099-01-01T00:00:00.000Z",
      },
    });
  }

  async putCoachResourceFile(
    upload: NonNullable<ResourceMediaUpload["upload"]>,
    body: Blob,
  ): Promise<Result<void, ApiError>> {
    this.resourceCalls.push(`put:${upload.url}:${body.size}`);
    const failure = this.resourceFailures.put.shift();
    if (failure) return fail(failure);
    return ok(undefined);
  }

  async getMyResources(): Promise<Result<AthleteResource[], ApiError>> {
    this.resourceCalls.push("mine");
    const failure = this.resourceFailures.mine.shift();
    if (failure) return fail(failure);
    return ok(
      JSON.parse(JSON.stringify(this.myResources)) as AthleteResource[],
    );
  }

  // -- PER-125 (APP-A2): invited clients and C3.9 settings --
  public invitedProfiles: ClientProfile[] = [];
  public clientProfiles: Record<string, ClientProfileDetail> = {};
  public clientSettings: Record<string, ClientSettings> = {};
  public setupMealPlans: SetupMealPlan[] = [];
  public setupResources: SetupResource[] = [];
  public declaration: CoachDeclarationStatus = {
    currentVersion: "2026-11-v1",
    acceptedVersion: "2026-11-v1",
    acceptedAt: "2026-11-20T09:00:00Z",
  };
  /** The next refusal per online action (status + server code). */
  public coachClientFailures: Partial<
    Record<"issue" | "cancel" | "copy" | "declaration", CoachClientApiError>
  > = {};
  public coachClientCalls: string[] = [];
  private nextClientInviteCode = 1;

  private refuse(
    action: "issue" | "cancel" | "copy" | "declaration",
  ): CoachClientApiError | null {
    const failure = this.coachClientFailures[action];
    if (!failure) return null;
    delete this.coachClientFailures[action];
    return failure;
  }

  private static copyOf<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
  }

  async getInvitedClientProfiles(): Promise<
    Result<ClientProfileList, ApiError>
  > {
    this.coachClientCalls.push("list");
    return this.mayFail({
      data: InMemoryApiAdapter.copyOf(this.invitedProfiles),
      deletedIds: [],
      asOf: "2026-11-27T09:00:00Z",
    });
  }

  async getClientProfile(
    id: string,
  ): Promise<Result<ClientProfileDetail, ApiError>> {
    this.coachClientCalls.push(`detail:${id}`);
    if (this.shouldFail) return fail(this.failError);
    const hit = this.clientProfiles[id];
    if (!hit) {
      return fail<ApiError>({
        kind: "api",
        code: "not_found",
        status: 404,
        message: "Client profile not found",
      });
    }
    return ok(InMemoryApiAdapter.copyOf(hit));
  }

  async issueClientInvite(
    id: string,
    idempotencyKey: string,
  ): Promise<Result<IssuedInvite, CoachClientApiError>> {
    this.coachClientCalls.push(`issue:${id}:${idempotencyKey}`);
    const refused = this.refuse("issue");
    if (refused) return fail(refused);
    const code = `LN4Q8${this.nextClientInviteCode++}`;
    const invite: IssuedInvite = {
      code,
      link: `https://persistence.app/invite/${code}`,
      expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
    };
    const profile = this.clientProfiles[id];
    if (profile) profile.invite = { ...invite, status: "active" };
    return ok(invite);
  }

  async cancelClientInvite(
    id: string,
  ): Promise<Result<void, CoachClientApiError>> {
    this.coachClientCalls.push(`cancel:${id}`);
    const refused = this.refuse("cancel");
    if (refused) return fail(refused);
    const profile = this.clientProfiles[id];
    if (profile) {
      profile.status = "cancelled";
      if (profile.invite) profile.invite.status = "expired";
    }
    return ok(undefined);
  }

  async copyClientSetup(
    id: string,
    sourceClientId: string,
  ): Promise<Result<ClientProfileDetail, CoachClientApiError>> {
    this.coachClientCalls.push(`copy:${id}:${sourceClientId}`);
    const refused = this.refuse("copy");
    if (refused) return fail(refused);
    const hit = this.clientProfiles[id];
    if (!hit) {
      return fail<CoachClientApiError>({
        kind: "api",
        code: "not_found",
        status: 404,
        message: "Client profile not found",
        serverCode: "not_found",
      });
    }
    return ok(InMemoryApiAdapter.copyOf(hit));
  }

  async getCoachDeclaration(): Promise<
    Result<CoachDeclarationStatus, ApiError>
  > {
    this.coachClientCalls.push("declaration");
    return this.mayFail({ ...this.declaration });
  }

  async acceptCoachDeclaration(
    statementVersion: string,
    statementTextHash: string | null,
    idempotencyKey: string,
  ): Promise<Result<CoachDeclarationStatus, CoachClientApiError>> {
    this.coachClientCalls.push(
      `accept-declaration:${statementVersion}:${statementTextHash ? "hash" : "none"}:${idempotencyKey ? "key" : ""}`,
    );
    const refused = this.refuse("declaration");
    if (refused) return fail(refused);
    this.declaration = {
      ...this.declaration,
      acceptedVersion: statementVersion,
      acceptedAt: "2026-11-27T09:00:00Z",
    };
    return ok({ ...this.declaration });
  }

  async getClientSettings(
    clientId: string,
  ): Promise<Result<ClientSettings, ApiError>> {
    this.coachClientCalls.push(`settings:${clientId}`);
    if (this.shouldFail) return fail(this.failError);
    const hit = this.clientSettings[clientId];
    if (!hit) {
      return fail<ApiError>({
        kind: "api",
        code: "not_found",
        status: 404,
        message: "Not found",
      });
    }
    return ok(InMemoryApiAdapter.copyOf(hit));
  }

  async getSetupMealPlans(): Promise<Result<SetupMealPlan[], ApiError>> {
    this.coachClientCalls.push("meal-plans");
    return this.mayFail(InMemoryApiAdapter.copyOf(this.setupMealPlans));
  }

  async getSetupResources(): Promise<Result<SetupResource[], ApiError>> {
    this.coachClientCalls.push("resources");
    return this.mayFail(InMemoryApiAdapter.copyOf(this.setupResources));
  }

  // -- PER-135: coach meal plans on a client --

  coachClientMealPlans: Record<string, CoachClientMealPlans> = {};
  coachCalorieAdherence: Record<string, CoachCalorieAdherence | null> = {};
  /** Every coach meal-plan call, e.g. `assign:c1:p1:Note:key`. */
  coachMealPlanCalls: string[] = [];
  /** Queued failures, consumed one per call of that kind. */
  coachMealPlanFailures: {
    read: ApiError[];
    assign: ApiError[];
    note: ApiError[];
    remove: ApiError[];
    share: ApiError[];
  } = { read: [], assign: [], note: [], remove: [], share: [] };
  private coachSharedRecipes = new Set<string>();

  async getCoachClientMealPlans(
    clientId: string,
  ): Promise<Result<CoachClientMealPlans, ApiError>> {
    this.coachMealPlanCalls.push(`read:${clientId}`);
    const failure = this.coachMealPlanFailures.read.shift();
    if (failure) return fail(failure);
    const value = this.coachClientMealPlans[clientId] ?? {
      assignments: [],
      target: null,
      asOf: "2026-11-26T10:00:00.000Z",
    };
    return ok(JSON.parse(JSON.stringify(value)) as CoachClientMealPlans);
  }

  async assignCoachMealPlan(
    clientId: string,
    planId: string,
    note: string | null,
    idempotencyKey: string,
  ): Promise<Result<void, ApiError>> {
    this.coachMealPlanCalls.push(
      `assign:${clientId}:${planId}:${note ?? ""}:${idempotencyKey}`,
    );
    const failure = this.coachMealPlanFailures.assign.shift();
    return failure ? fail(failure) : ok(undefined);
  }

  async updateCoachPlanNote(
    clientId: string,
    assignmentId: string,
    note: string | null,
  ): Promise<Result<void, ApiError>> {
    this.coachMealPlanCalls.push(
      `note:${clientId}:${assignmentId}:${note ?? ""}`,
    );
    const failure = this.coachMealPlanFailures.note.shift();
    return failure ? fail(failure) : ok(undefined);
  }

  async removeCoachPlanAssignment(
    clientId: string,
    assignmentId: string,
  ): Promise<Result<void, ApiError>> {
    this.coachMealPlanCalls.push(`remove:${clientId}:${assignmentId}`);
    const failure = this.coachMealPlanFailures.remove.shift();
    if (failure) return fail(failure);
    const current = this.coachClientMealPlans[clientId];
    if (current) {
      current.assignments = current.assignments.filter(
        (a) => a.id !== assignmentId,
      );
    }
    return ok(undefined);
  }

  async shareCoachRecipe(
    clientId: string,
    recipeId: string,
  ): Promise<Result<CoachRecipeShare, ApiError>> {
    this.coachMealPlanCalls.push(`share:${clientId}:${recipeId}`);
    const failure = this.coachMealPlanFailures.share.shift();
    if (failure) return fail(failure);
    const key = `${clientId}:${recipeId}`;
    const created = !this.coachSharedRecipes.has(key);
    this.coachSharedRecipes.add(key);
    return ok({ recipeId: `copy-${recipeId}`, created });
  }

  async getCoachClientCalorieAdherence(
    clientId: string,
  ): Promise<Result<CoachCalorieAdherence | null, ApiError>> {
    return ok(this.coachCalorieAdherence[clientId] ?? null);
  }

  // -- PER-138 (APP-F2): a client's progress photos, coach side --

  /** Ready sets per client, as the coach route returns them. */
  coachClientPhotoSets: Map<string, ProgressPhotoSet[]> = new Map();
  /** Queued failures for the next coach photo reads (403s carry `denial`). */
  coachClientPhotoFailures: CoachPhotosApiError[] = [];
  coachClientPhotoCalls: string[] = [];

  async getCoachClientProgressPhotos(
    clientId: string,
  ): Promise<Result<CoachProgressPhotos, CoachPhotosApiError>> {
    this.coachClientPhotoCalls.push(clientId);
    const failure = this.coachClientPhotoFailures.shift();
    if (failure) return fail(failure);
    const sets = (this.coachClientPhotoSets.get(clientId) ?? []).filter(
      (s) => s.status === "ready",
    );
    return ok(
      JSON.parse(
        JSON.stringify({ sets, asOf: "2026-11-27T10:00:00.000Z" }),
      ) as CoachProgressPhotos,
    );
  }

  // -- PER-136 (APP-E1): coach-client messages --

  public chatToken: ChatToken = {
    apiKey: "stream-key",
    userId: "user-1",
    token: "stream-token",
    expiresAt: "2026-11-30T10:00:00.000Z",
  };
  /** Answers for `getChatToken`, in order; then `chatToken`. */
  public chatTokenResults: Result<ChatToken, ApiError>[] = [];
  public getChatTokenCalls = 0;

  async getChatToken(): Promise<Result<ChatToken, ApiError>> {
    this.getChatTokenCalls += 1;
    return this.chatTokenResults.shift() ?? this.mayFail({ ...this.chatToken });
  }

  /** Answers for `retryChatTranslation`, in order; then a failure. */
  public chatTranslationResults: Result<ChatTranslationAnswer, ApiError>[] = [];
  public chatTranslationCalls: { channelId: string; messageId: string }[] = [];

  async retryChatTranslation(
    channelId: string,
    messageId: string,
  ): Promise<Result<ChatTranslationAnswer, ApiError>> {
    this.chatTranslationCalls.push({ channelId, messageId });
    return (
      this.chatTranslationResults.shift() ??
      fail({
        kind: "api",
        code: "server",
        status: 502,
        message: "We couldn't translate that message.",
      })
    );
  }

  /** Answers for `reportChatTranslation`, in order; then success. */
  public chatTranslationReportResults: Result<void, ApiError>[] = [];
  public chatTranslationReports: { channelId: string; messageId: string }[] =
    [];

  async reportChatTranslation(
    channelId: string,
    messageId: string,
  ): Promise<Result<void, ApiError>> {
    this.chatTranslationReports.push({ channelId, messageId });
    return this.chatTranslationReportResults.shift() ?? ok(undefined);
  }

  /** Answers for `reportTranslation`, in order; then success. */
  public translationReportResults: Result<void, ApiError>[] = [];
  public translationReports: string[][] = [];

  async reportTranslation(
    ids: readonly string[],
  ): Promise<Result<void, ApiError>> {
    this.translationReports.push([...ids]);
    return this.translationReportResults.shift() ?? ok(undefined);
  }

  /** What `getTranslationConsents` answers. Empty: switched off. */
  public translationConsents: TranslationConsent[] = [];
  /** Failures for `getTranslationConsents`, in order; then the list. */
  public translationConsentsErrors: ApiError[] = [];
  public translationConsentsCalls = 0;

  async getTranslationConsents(): Promise<
    Result<TranslationConsent[], ApiError>
  > {
    this.translationConsentsCalls += 1;
    const error = this.translationConsentsErrors.shift();
    return error ? fail(error) : ok(structuredClone(this.translationConsents));
  }

  /** Failures for `saveTranslationConsent`, in order; then it is saved. */
  public translationChoiceErrors: ApiError[] = [];
  public translationChoices: {
    relationshipId: string;
    choice: TranslationConsentChoice;
    source: TranslationConsentSource;
  }[] = [];

  async saveTranslationConsent(
    relationshipId: string,
    choice: TranslationConsentChoice,
    source: TranslationConsentSource,
  ): Promise<Result<TranslationConsent[], ApiError>> {
    this.translationChoices.push({ relationshipId, choice, source });
    const error = this.translationChoiceErrors.shift();
    if (error) return fail(error);
    this.translationConsents = this.translationConsents.map((c) =>
      c.relationshipId !== relationshipId
        ? c
        : choice === "agree"
          ? { ...c, state: "on", since: "2026-12-24T09:00:00.000Z" }
          : { ...c, state: "off", since: null },
    );
    return ok(structuredClone(this.translationConsents));
  }

  public chatChannels: ChatChannel[] = [];
  /** Answers for `getChatChannels`, in order; then `chatChannels`. */
  public chatChannelsResults: Result<ChatChannel[], ApiError>[] = [];
  public getChatChannelsCalls = 0;

  async getChatChannels(): Promise<Result<ChatChannel[], ApiError>> {
    this.getChatChannelsCalls += 1;
    return (
      this.chatChannelsResults.shift() ??
      this.mayFail(
        JSON.parse(JSON.stringify(this.chatChannels)) as ChatChannel[],
      )
    );
  }

  // -- PER-131 (APP-C3 part 2): coach Notifications, Today and settings --

  public coachFeed: CoachFeedPage = {
    data: [],
    nextCursor: null,
    unreadCount: 0,
  };
  /** Answers for `getCoachNotifications`, in order; then `coachFeed`. */
  public coachFeedResults: Result<CoachFeedPage, ApiError>[] = [];
  public getCoachNotificationsCalls = 0;

  async getCoachNotifications(): Promise<Result<CoachFeedPage, ApiError>> {
    this.getCoachNotificationsCalls += 1;
    return (
      this.coachFeedResults.shift() ??
      this.mayFail(JSON.parse(JSON.stringify(this.coachFeed)) as CoachFeedPage)
    );
  }

  public coachToday: CoachTodayPayload = {
    queue: [],
    counts: { total: 0, byKind: {} },
    schedule: [],
    strip: {},
  };
  /** Answers for `getCoachToday`, in order; then `coachToday`. */
  public coachTodayResults: Result<CoachTodayPayload, ApiError>[] = [];
  public getCoachTodayCalls = 0;

  async getCoachToday(): Promise<Result<CoachTodayPayload, ApiError>> {
    this.getCoachTodayCalls += 1;
    return (
      this.coachTodayResults.shift() ??
      this.mayFail(
        JSON.parse(JSON.stringify(this.coachToday)) as CoachTodayPayload,
      )
    );
  }

  public coachNotificationSettings: CoachNotificationSettings = {
    channels: {},
    defaults: {},
    quietHours: { enabled: false, from: null, until: null },
    timeZone: "Europe/London",
    emailAvailable: false,
    revision: 0,
    updatedAt: null,
  };
  /** Answers for `getCoachNotificationSettings`, in order. */
  public coachNotificationSettingsResults: Result<
    CoachNotificationSettings,
    ApiError
  >[] = [];

  async getCoachNotificationSettings(): Promise<
    Result<CoachNotificationSettings, ApiError>
  > {
    return (
      this.coachNotificationSettingsResults.shift() ??
      this.mayFail(
        JSON.parse(
          JSON.stringify(this.coachNotificationSettings),
        ) as CoachNotificationSettings,
      )
    );
  }

  /** Answers for `putCoachNotificationSettings`, in order. */
  public putCoachNotificationSettingsResults: (
    | Result<CoachNotificationSettings, CoachSettingsSaveError>
    | Promise<Result<CoachNotificationSettings, CoachSettingsSaveError>>
  )[] = [];
  public putCoachNotificationSettingsCalls: CoachNotificationSettingsInput[] =
    [];

  async putCoachNotificationSettings(
    input: CoachNotificationSettingsInput,
  ): Promise<Result<CoachNotificationSettings, CoachSettingsSaveError>> {
    this.putCoachNotificationSettingsCalls.push(
      JSON.parse(JSON.stringify(input)) as CoachNotificationSettingsInput,
    );
    const queued = this.putCoachNotificationSettingsResults.shift();
    if (queued) return queued;
    const s = this.coachNotificationSettings;
    this.coachNotificationSettings = {
      ...s,
      channels: { ...s.channels, ...(input.channels ?? {}) },
      quietHours: input.quietHours ?? s.quietHours,
      revision: s.revision + 1,
    };
    return this.mayFail(
      JSON.parse(
        JSON.stringify(this.coachNotificationSettings),
      ) as CoachNotificationSettings,
    );
  }

  // -- PER-142 (APP-H2): a client's training review, coach side --

  /** The review per client; a client with none answers 404. */
  public coachTrainingReviews = new Map<string, CoachTrainingReview>();
  /** Answers for the next reads, in order, before the map is used. */
  public coachTrainingResults: Result<CoachTrainingReview, ApiError>[] = [];
  public coachTrainingCalls: string[] = [];

  async getCoachClientTrainingReview(
    clientId: string,
  ): Promise<Result<CoachTrainingReview, ApiError>> {
    this.coachTrainingCalls.push(clientId);
    const next = this.coachTrainingResults.shift();
    if (next) return next;
    const review = this.coachTrainingReviews.get(clientId);
    if (!review) {
      return fail({
        kind: "api",
        code: "not_found",
        message: "Not your client",
        status: 404,
      });
    }
    return this.mayFail(
      JSON.parse(JSON.stringify(review)) as CoachTrainingReview,
    );
  }

  // -- PER-153: Stream push devices through the server --

  /** The server's record: which user holds each push token. */
  public chatDeviceHolders = new Map<string, string>();
  /** Every device call, in order. */
  public chatDeviceCalls: {
    op: "register" | "remove" | "release";
    token: string;
    userId?: string;
  }[] = [];
  /** Answers per call, in order; then the modelled server answers. */
  public chatDeviceResults: {
    register: Result<void, ApiError>[];
    remove: Result<void, ApiError>[];
    release: Result<void, ApiError>[];
  } = { register: [], remove: [], release: [] };

  /** The signed-in user the authenticated device routes act for. */
  private get chatDeviceUser(): string {
    return this.chatToken.userId;
  }

  async registerChatDevice(input: {
    token: string;
    provider: "apn" | "firebase";
  }): Promise<Result<void, ApiError>> {
    const userId = this.chatDeviceUser;
    this.chatDeviceCalls.push({ op: "register", token: input.token, userId });
    const queued = this.chatDeviceResults.register.shift();
    if (queued) return queued;
    // The server moves the token: any other holder loses it.
    this.chatDeviceHolders.set(input.token, userId);
    return ok(undefined);
  }

  async removeChatDevice(token: string): Promise<Result<void, ApiError>> {
    const userId = this.chatDeviceUser;
    this.chatDeviceCalls.push({ op: "remove", token, userId });
    const queued = this.chatDeviceResults.remove.shift();
    if (queued) return queued;
    const holder = this.chatDeviceHolders.get(token);
    if (holder && holder !== userId) {
      return fail({
        kind: "api",
        code: "not_found",
        status: 404,
        message: "That device isn't registered to you.",
      });
    }
    this.chatDeviceHolders.delete(token);
    return ok(undefined);
  }

  async releaseChatDevice(token: string): Promise<Result<void, ApiError>> {
    this.chatDeviceCalls.push({ op: "release", token });
    const queued = this.chatDeviceResults.release.shift();
    if (queued) return queued;
    this.chatDeviceHolders.delete(token);
    return ok(undefined);
  }

  // -- PER-157: reopening Mealprint shows the last result --

  /** What `getRecentMealprint` answers, per kind. Null by default. */
  public recentMealprint: Partial<
    Record<RecentMealprintKind, RecentMealprint>
  > = {};
  public getRecentMealprintCalls: {
    kind: RecentMealprintKind;
    date: string;
  }[] = [];

  async getRecentMealprint(
    kind: RecentMealprintKind,
    date: string,
  ): Promise<Result<RecentMealprint | null, ApiError>> {
    this.getRecentMealprintCalls.push({ kind, date });
    return this.mayFail<RecentMealprint | null>(
      this.recentMealprint[kind] ?? null,
    );
  }

  // -- PER-144 part 2 (APP-I2 on iPhone): calendar, sessions, bookings --

  public calendarSessions: CoachSession[] = [];
  public calendarFormsDue: CalendarFormDue[] = [];
  public getCoachCalendarCalls: { from: string; to: string }[] = [];
  /** Answers for `getCoachCalendar`, in order. */
  public getCoachCalendarResults: (
    | Result<CoachCalendarRange, ApiError>
    | Promise<Result<CoachCalendarRange, ApiError>>
  )[] = [];

  async getCoachCalendar(
    from: string,
    to: string,
  ): Promise<Result<CoachCalendarRange, ApiError>> {
    this.getCoachCalendarCalls.push({ from, to });
    const queued = this.getCoachCalendarResults.shift();
    if (queued) return queued;
    const inRange = (iso: string) => iso >= from && iso < to;
    return this.mayFail({
      from,
      to,
      sessions: JSON.parse(
        JSON.stringify(
          this.calendarSessions.filter((s) => inRange(s.startsAt)),
        ),
      ) as CoachSession[],
      formsDue: this.calendarFormsDue.filter((f) => inRange(f.dueAt)),
      asOf: "2026-11-30T12:00:00.000Z",
    });
  }

  public createCoachSessionCalls: { input: NewCoachSession; key: string }[] =
    [];
  public createCoachSessionResults: (
    | Result<CoachSessionWrite, CoachSessionWriteError>
    | Promise<Result<CoachSessionWrite, CoachSessionWriteError>>
  )[] = [];
  private nextSessionId = 1;

  async createCoachSession(
    input: NewCoachSession,
    idempotencyKey: string,
  ): Promise<Result<CoachSessionWrite, CoachSessionWriteError>> {
    this.createCoachSessionCalls.push({ input, key: idempotencyKey });
    const queued = this.createCoachSessionResults.shift();
    if (queued) return queued;
    if (this.shouldFail) return fail(this.failError);
    const id = `s-${this.nextSessionId++}`;
    const series = localSessions(input, id, {
      names: {},
      workoutName: input.workoutId ? "Workout" : null,
      nowIso: "2026-11-30T12:00:00.000Z",
    }).map((s, i) => ({ ...s, id: i === 0 ? id : `${id}-${i + 1}` }));
    this.calendarSessions.push(...series);
    return ok({ data: series[0]!, series });
  }

  public updateCoachSessionCalls: {
    id: string;
    patch: CoachSessionPatch;
    scope: SessionScope;
  }[] = [];
  public updateCoachSessionResults: (
    | Result<CoachSessionWrite, CoachSessionWriteError>
    | Promise<Result<CoachSessionWrite, CoachSessionWriteError>>
  )[] = [];

  async updateCoachSession(
    id: string,
    patch: CoachSessionPatch,
    scope: SessionScope,
  ): Promise<Result<CoachSessionWrite, CoachSessionWriteError>> {
    this.updateCoachSessionCalls.push({ id, patch, scope });
    const queued = this.updateCoachSessionResults.shift();
    if (queued) return queued;
    if (this.shouldFail) return fail(this.failError);
    const target = this.calendarSessions.find((s) => s.id === id);
    if (!target) {
      return fail<CoachSessionWriteError>({
        kind: "api",
        code: "not_found",
        message: "Session not found",
        status: 404,
        serverCode: "session_not_found",
      });
    }
    const touched = scopeIds(this.calendarSessions, target, scope);
    this.calendarSessions = applyPatch(
      this.calendarSessions,
      id,
      patch,
      scope,
      {
        nowIso: "2026-11-30T12:00:00.000Z",
      },
    ).map((s) => (touched.has(s.id) ? { ...s, revision: s.revision + 1 } : s));
    const series = this.calendarSessions.filter((s) => touched.has(s.id));
    return ok({ data: series.find((s) => s.id === id)!, series });
  }

  public cancelCoachSessionCalls: { id: string; scope: SessionScope }[] = [];
  public cancelCoachSessionResults: Result<void, ApiError>[] = [];

  async cancelCoachSession(
    id: string,
    scope: SessionScope,
  ): Promise<Result<void, ApiError>> {
    this.cancelCoachSessionCalls.push({ id, scope });
    const queued = this.cancelCoachSessionResults.shift();
    if (queued) return queued;
    this.calendarSessions = applyCancel(
      this.calendarSessions,
      id,
      scope,
      "2026-11-30T12:00:00.000Z",
    );
    return this.mayFail(undefined);
  }

  public mySessions: MyCoachSession[] = [];
  public getMyCoachSessionsResults: Result<MyCoachSessions, ApiError>[] = [];

  async getMyCoachSessions(): Promise<Result<MyCoachSessions, ApiError>> {
    const queued = this.getMyCoachSessionsResults.shift();
    if (queued) return queued;
    return this.mayFail({
      sessions: JSON.parse(JSON.stringify(this.mySessions)) as MyCoachSession[],
      from: "2026-11-30T00:00:00.000Z",
      to: "2027-01-31T00:00:00.000Z",
      asOf: "2026-11-30T12:00:00.000Z",
    });
  }

  // -- PER-155: Library → Resources "Shared with" --

  public resourceShares: ResourceShares[] = [];
  /** Answers for `getCoachResourceShares`, in order; then `resourceShares`. */
  public resourceSharesResults: (
    | Result<ResourceShares[], ApiError>
    | Promise<Result<ResourceShares[], ApiError>>
  )[] = [];
  public getCoachResourceSharesCalls = 0;

  async getCoachResourceShares(): Promise<Result<ResourceShares[], ApiError>> {
    this.getCoachResourceSharesCalls += 1;
    return (
      this.resourceSharesResults.shift() ??
      this.mayFail(
        JSON.parse(JSON.stringify(this.resourceShares)) as ResourceShares[],
      )
    );
  }

  // -- PER-154 --

  /** Fixture for `getMyFormHistory`. */
  public formHistory: AthleteFormHistory = {
    items: [],
    paused: [],
    nextCursor: null,
    asOf: "2026-11-29T09:00:00Z",
  };
  public getMyFormHistoryCalls = 0;

  async getMyFormHistory(): Promise<Result<AthleteFormHistory, ApiError>> {
    this.getMyFormHistoryCalls += 1;
    return this.mayFail<AthleteFormHistory>(
      JSON.parse(JSON.stringify(this.formHistory)) as AthleteFormHistory,
    );
  }

  public getMyMediaViewCalls: string[] = [];

  async getMyMediaView(mediaId: string): Promise<Result<MediaView, ApiError>> {
    this.getMyMediaViewCalls.push(mediaId);
    return this.mayFail<MediaView>({
      mediaId,
      contentType: "image/jpeg",
      url: `https://media.test/${mediaId}`,
      expiresAt: "2026-11-29T09:15:00Z",
    });
  }

  // -- PER-159: coach client Overview / Training sections --

  /** Per client; a client with none answers an empty week. */
  public coachTrainingWeeks = new Map<string, CoachClientTrainingWeek>();
  public coachTrainingWeekCalls: string[] = [];
  /** Failures for the next training-week reads, in order. */
  public coachTrainingWeekFailures: ApiError[] = [];

  async getCoachClientTrainingWeek(
    clientId: string,
  ): Promise<Result<CoachClientTrainingWeek, ApiError>> {
    this.coachTrainingWeekCalls.push(clientId);
    const failure = this.coachTrainingWeekFailures.shift();
    if (failure) return fail(failure);
    const week: CoachClientTrainingWeek = this.coachTrainingWeeks.get(
      clientId,
    ) ?? {
      timezone: "Europe/London",
      from: "2026-11-21",
      to: "2026-11-27",
      days: [],
      sessions: [],
      totals: { workouts: 0, durationSeconds: 0, volumeKg: 0, sets: 0 },
      prs: 0,
      sessionsTarget: null,
      asOf: "2026-11-27T10:00:00.000Z",
    };
    return ok(JSON.parse(JSON.stringify(week)) as CoachClientTrainingWeek);
  }

  /** Per client; a client with none answers no changes. */
  public coachChanges = new Map<string, CoachClientChanges>();
  public coachChangesCalls: string[] = [];
  public coachChangesFailures: ApiError[] = [];

  async getCoachClientChanges(
    clientId: string,
  ): Promise<Result<CoachClientChanges, ApiError>> {
    this.coachChangesCalls.push(clientId);
    const failure = this.coachChangesFailures.shift();
    if (failure) return fail(failure);
    const changes = this.coachChanges.get(clientId) ?? {
      changes: [],
      asOf: "2026-11-27T10:00:00.000Z",
    };
    return ok(JSON.parse(JSON.stringify(changes)) as CoachClientChanges);
  }

  // -- PER-128: the coach's AI weekly summary --

  /** Per client; a client with none answers its first week. */
  public weeklySummaries = new Map<string, CoachWeeklySummary>();
  public weeklySummaryCalls: string[] = [];
  public weeklySummaryFailures: ApiError[] = [];

  async getCoachClientWeeklySummary(
    clientId: string,
  ): Promise<Result<CoachWeeklySummary, ApiError>> {
    this.weeklySummaryCalls.push(clientId);
    const failure = this.weeklySummaryFailures.shift();
    if (failure) return fail(failure);
    const summary: CoachWeeklySummary = this.weeklySummaries.get(clientId) ?? {
      state: "firstWeek",
      firstSummaryOn: "2026-12-04",
      summary: null,
      coversDate: "2026-11-30",
      generatedAt: null,
      canManualRefresh: false,
      headline: null,
      areas: [],
      ask: null,
      weekOfProgramme: null,
      refreshing: false,
    };
    return ok(JSON.parse(JSON.stringify(summary)) as CoachWeeklySummary);
  }

  // -- PER-177: meal detail --

  async getMeal(id: string): Promise<Result<Meal, ApiError>> {
    const meal = this.meals.find((m) => m.id === id);
    if (!meal)
      return fail<ApiError>({
        kind: "api",
        code: "not_found",
        message: "meal_not_found",
        status: 404,
      });
    return this.mayFail<Meal>(meal);
  }

  // -- PER-213: coach iPhone client Body and Notes tabs --

  /** Fixture for `getClientMeasurements`, keyed by clientId (newest first). */
  public clientMeasurements = new Map<string, ApiMeasurement[]>();
  public clientMeasurementsCalls: {
    clientId: string;
    params?: PaginationParams;
  }[] = [];
  public clientMeasurementsFailures: ApiError[] = [];
  async getClientMeasurements(clientId: string, params?: PaginationParams) {
    this.clientMeasurementsCalls.push({ clientId, params });
    const failure = this.clientMeasurementsFailures.shift();
    if (failure) return fail(failure);
    return ok(
      JSON.parse(
        JSON.stringify(this.clientMeasurements.get(clientId) ?? []),
      ) as ApiMeasurement[],
    );
  }

  /** Fixture for `getCoachClientNotesTimeline`, keyed by clientId. */
  public notesTimelines = new Map<string, CoachClientNotesTimeline>();
  public notesTimelineCalls: string[] = [];
  public notesTimelineFailures: ApiError[] = [];
  async getCoachClientNotesTimeline(clientId: string) {
    this.notesTimelineCalls.push(clientId);
    const failure = this.notesTimelineFailures.shift();
    if (failure) return fail(failure);
    const timeline = this.notesTimelines.get(clientId) ?? {
      entries: [],
      asOf: "2026-12-04T10:00:00.000Z",
    };
    return ok(JSON.parse(JSON.stringify(timeline)) as CoachClientNotesTimeline);
  }

  // -- PER-262: a client's workouts --
  /** Per client; a client with none answers no workouts. */
  public clientWorkouts = new Map<string, ClientWorkouts>();
  /** By workout id. A missing one answers `workout_not_on_plan`. */
  public clientWorkoutDetails = new Map<string, ClientWorkout>();
  /** By session id. A missing one answers `workout_session_not_found`. */
  public clientFinishedWorkouts = new Map<string, FinishedWorkout>();
  /** Queued failures for the next PER-262 calls, oldest first. */
  public clientWorkoutFailures: ClientWorkoutError[] = [];
  /** Queued failures for the next saves only. */
  public clientWorkoutSaveFailures: ClientWorkoutError[] = [];
  /** What the next save answers, over the defaults. */
  public savedClientWorkout: Partial<SavedClientWorkout> = {};
  public clientWorkoutCalls: string[] = [];
  public saveClientWorkoutCalls: {
    clientId: string;
    workoutId: string;
    input: SaveClientWorkoutInput;
  }[] = [];
  public removeClientWorkoutVersionCalls: {
    clientId: string;
    workoutId: string;
    input: { revision: string; replyFollows?: boolean };
  }[] = [];

  private clientWorkoutAnswer<T>(
    value: T | undefined,
    serverCode: string,
  ): Result<T, ClientWorkoutError> {
    const failure = this.clientWorkoutFailures.shift();
    if (failure) return fail(failure);
    if (value === undefined)
      return fail<ClientWorkoutError>({
        kind: "api",
        code: "not_found",
        message: serverCode,
        status: 404,
        serverCode,
      });
    return ok(JSON.parse(JSON.stringify(value)) as T);
  }

  async getClientWorkouts(
    clientId: string,
  ): Promise<Result<ClientWorkouts, ClientWorkoutError>> {
    this.clientWorkoutCalls.push(`list:${clientId}`);
    return this.clientWorkoutAnswer(
      this.clientWorkouts.get(clientId) ?? {
        workouts: [],
        sharing: { workouts: true },
      },
      "not_your_client",
    );
  }

  async getClientWorkout(
    clientId: string,
    workoutId: string,
  ): Promise<Result<ClientWorkout, ClientWorkoutError>> {
    this.clientWorkoutCalls.push(`open:${clientId}:${workoutId}`);
    return this.clientWorkoutAnswer(
      this.clientWorkoutDetails.get(workoutId),
      "workout_not_on_plan",
    );
  }

  private savedAnswer(workoutId: string): SavedClientWorkout {
    return {
      changeId: "change-1",
      workoutId,
      name: this.clientWorkoutDetails.get(workoutId)?.workout.name ?? "",
      version: "ongoing",
      changes: [],
      alsoChanged: [],
      clientsChanged: [],
      clientsKept: [],
      ...this.savedClientWorkout,
    };
  }

  async saveClientWorkout(
    clientId: string,
    workoutId: string,
    input: SaveClientWorkoutInput,
  ): Promise<Result<SavedClientWorkout, ClientWorkoutError>> {
    this.saveClientWorkoutCalls.push({ clientId, workoutId, input });
    const failure = this.clientWorkoutSaveFailures.shift();
    if (failure) return fail(failure);
    return ok(this.savedAnswer(workoutId));
  }

  async removeClientWorkoutVersion(
    clientId: string,
    workoutId: string,
    input: { revision: string; replyFollows?: boolean },
  ): Promise<Result<SavedClientWorkout, ClientWorkoutError>> {
    this.removeClientWorkoutVersionCalls.push({ clientId, workoutId, input });
    const failure = this.clientWorkoutSaveFailures.shift();
    if (failure) return fail(failure);
    return ok({ ...this.savedAnswer(workoutId), version: "library" });
  }

  async getClientFinishedWorkout(
    clientId: string,
    sessionId: string,
  ): Promise<Result<FinishedWorkout, ClientWorkoutError>> {
    this.clientWorkoutCalls.push(`finished:${clientId}:${sessionId}`);
    return this.clientWorkoutAnswer(
      this.clientFinishedWorkouts.get(sessionId),
      "workout_session_not_found",
    );
  }

  // -- PER-212: what the athlete lets each coach see --

  public coachSharingCalls: {
    relationshipId: string;
    areas: SharingAreas;
    consentVersion: string;
  }[] = [];
  public coachSharingFailures: ApiError[] = [];
  async updateCoachSharing(
    relationshipId: string,
    areas: SharingAreas,
    consentVersion: string,
  ) {
    this.coachSharingCalls.push({
      relationshipId,
      areas: { ...areas },
      consentVersion,
    });
    const failure = this.coachSharingFailures.shift();
    if (failure) return fail(failure);
    // The server's coach list now carries the new choice.
    this.myCoaching = {
      ...this.myCoaching,
      coaches: this.myCoaching.coaches.map((c) =>
        c.relationshipId === relationshipId
          ? { ...c, sharing: { ...areas } }
          : c,
      ),
    };
    return ok({ relationshipId, areas: { ...areas } });
  }

  // -- PER-216: coach iPhone You --

  /** `getCoachPractice` answers this; null fails with `coachPracticeError`. */
  public coachPractice: CoachPractice | null = null;
  public coachPracticeError: ApiError = {
    kind: "api",
    code: "network",
    message: "offline",
  };
  public coachPracticeCalls = 0;
  async getCoachPractice(): Promise<Result<CoachPractice, ApiError>> {
    this.coachPracticeCalls += 1;
    return this.coachPractice
      ? ok(JSON.parse(JSON.stringify(this.coachPractice)) as CoachPractice)
      : fail(this.coachPracticeError);
  }

  // -- PER-191: coach iPhone client tabs --

  /** Keyed by client id; absent reads as not tracked (null). */
  public coachSixWeekTraining: Record<
    string,
    { done: number; target: number | null } | ApiError
  > = {};

  async getCoachClientSixWeekTraining(
    clientId: string,
  ): Promise<Result<{ done: number; target: number | null } | null, ApiError>> {
    const v = this.coachSixWeekTraining[clientId];
    if (v && "kind" in v) return fail(v);
    return ok(v ?? null);
  }

  // -- PER-189: coach iPhone client Habits tab --

  /** Keyed by client id; absent reads as no habits. */
  public coachClientHabits: Record<string, CoachClientHabits | ApiError> = {};
  public coachClientHabitsCalls: string[] = [];

  async getCoachClientHabits(
    clientId: string,
  ): Promise<Result<CoachClientHabits, ApiError>> {
    this.coachClientHabitsCalls.push(clientId);
    const v = this.coachClientHabits[clientId];
    if (v && "kind" in v) return fail(v);
    return ok(
      v
        ? (JSON.parse(JSON.stringify(v)) as CoachClientHabits)
        : {
            from: "2026-11-09",
            to: "2026-12-06",
            habits: [],
            asOf: "2026-12-07T10:00:00.000Z",
          },
    );
  }
}
