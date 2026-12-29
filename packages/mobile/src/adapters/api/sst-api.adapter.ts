import type {
  EmailAnswerInput,
  EmailUpdatesView,
} from "@/domain/models/emailUpdates";
import type { ExerciseHistoryPage } from "@/domain/models/exerciseHistory";
import {
  type Language,
  currentLanguage,
  serverErrorText,
  t,
} from "@persistence/i18n";
import type {
  ClientWorkout,
  ClientWorkoutError,
  ClientWorkouts,
  FinishedWorkout,
  SaveClientWorkoutInput,
  SavedClientWorkout,
} from "@/domain/models/clientWorkout";
import {
  clientWorkoutFromWire,
  saveBody,
  savedWorkoutFromWire,
  type WireClientWorkout,
  type WireSavedClientWorkout,
} from "./clientWorkoutWire";
import type { UploadFile } from "@/domain/models/uploadFile";
import { uploadBody } from "@/shared/utils/localFile";
import { createOnePhoneApi } from "@/adapters/onePhone/onePhoneApi";
import { langParam } from "@/adapters/api/langParam";
import { createCloudApis } from "@/adapters/together/cloudApi";
import type { SharingAreas } from "@/domain/models/sharingAreas";
import { MAX_IN_FLIGHT_REQUESTS, RequestLimiter } from "./requestLimiter";
import { REQUEST_LOG_CAPACITY, RequestLog } from "./requestLog";
import type { CoachPractice } from "@/domain/models/coachPractice";
import type {
  TranslationConsent,
  TranslationConsentChoice,
  TranslationConsentSource,
} from "@/domain/models/translationConsent";
import { translationChoiceRequest } from "@/domain/services/translationConsent.service";
import { isDiagnosticsAllowed } from "@/diagnostics/allowed";
import type {
  BootstrapPayload,
  BootstrapSectionKey,
  BootstrapSectionResult,
  BootstrapSections,
  GetBootstrapParams,
} from "@/domain/models/bootstrap";
import {
  recoveryCandidate,
  recoveryResult,
} from "@/adapters/together/recoverySchema";
import type {
  TogetherOfflineApi,
  TogetherOfflineApiError,
} from "@/domain/ports/togetherOfflineApi.port";
import {
  credentialValidator,
  object,
  signed,
  uuid,
  integer,
} from "@/adapters/together/security/schema";
import Constants from "expo-constants";
import type { DashboardPayload } from "@/domain/models/dashboard";
import type { AppliedReferral } from "@/domain/models/referral";
import {
  SYSTEM_USER_ID,
  type CreateExerciseInput,
  type EquipmentType,
  type Exercise,
  type ExerciseCategory,
  type ExerciseDifficulty,
  type ExerciseFilters,
  type MuscleGroup,
} from "@/domain/models/exercise";
import type { ExercisePerformanceSummary } from "@/domain/models/exercisePerformance";
import type { ProfilePageData } from "@/domain/models/profilePage";
import {
  ADDED_ONBOARDING_PAGES,
  type AnalyticsEventInput,
  type OnboardingState,
  type OnboardingUpdateInput,
} from "@/domain/models/onboarding";
import type {
  Notification,
  NotificationsPage,
} from "@/domain/models/notification";
import type { NotificationPreferences } from "@/domain/models/notification-preferences";
import { normalizePreferences } from "@/domain/models/notification-preferences";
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
  RecentMealprint,
  RecentMealprintKind,
} from "@/domain/models/mealprint";
import type {
  ReferenceEntry,
  ReferenceListKind,
} from "@/domain/models/reference-list";
import {
  parseShoppingList,
  type ShoppingList,
} from "@/domain/models/shoppingList";
import {
  isLoadoutErrorCode,
  isMealPlanErrorCode,
} from "@/domain/ports/api.port";
import type {
  ApiPort,
  CoachClientApiError,
  CoachSessionWriteError,
  CoachSettingsSaveError,
  LoadoutApiError,
  MealprintApiError,
  MealPlanApiError,
  LoadoutErrorCode,
  ApiNotification,
  ApiNotificationListResponse,
  GetNotificationsParams,
  RegisterDeviceInput,
  RegisterDeviceResult,
  UnregisterDeviceInput,
  UnregisterDeviceResult,
  ApiProfile,
  ApiWorkout,
  ApiSession,
  ApiSessionExercise,
  ApiExercise,
  ApiExerciseSet,
  ApiGoal,
  ApiPersonalRecord,
  CreateSessionExerciseInput,
  GetPersonalRecordsParams,
  GetWorkoutsParams,
  GetWorkoutsResult,
  CreateSessionInput,
  UpdateSessionInput,
  CreateSetInput,
  UpdateSetInput,
  CreateGoalInput,
  RecordSessionInput,
  RecordedApiSession,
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
  GoalApiError,
  GoalType,
  AssignClientGoalInput,
  UpdateClientGoalInput,
  CreateClientNoteInput,
  UpdateClientNoteInput,
  SendClientBriefInput,
  SentClientBrief,
  CoachClientAssignment,
  SwapWorkoutInput,
} from "@/domain/ports/api.port";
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
import type { PersonalRecord } from "@/domain/models/record";
import type { Achievement } from "@/domain/models/achievement";
import type { HabitCompletion } from "@/domain/models/habit-completion";
import type { Streak } from "@/domain/models/streak";
import type { RecentSetEntry } from "@/domain/ports/storage.port";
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
  AcceptInviteCodeErrorCode,
  AcceptInviteCodeResult,
  TrainerInviteCode,
} from "@/domain/models/trainerInviteCode";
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
import type { InvitePreview, MyCoaching } from "@/domain/models/myCoaching";
import {
  pushProviderName,
  type ChatChannel,
  type ChatToken,
  type ChatTranslationAnswer,
} from "@/domain/models/chat";
import type {
  AthleteFormRequests,
  FormAnswerUpload,
  FormResponseSubmit,
  AthleteFormHistory,
  MediaView,
} from "@/domain/models/athleteForms";
import {
  ok,
  fail,
  type Result,
  type ApiError,
  type ApiErrorEntitlementPayload,
} from "@/shared/errors";
import type { PaginatedResult, PaginationParams } from "@/shared/types";
import type {
  RemoteHistoryDay,
  RemoteHistoryMonth,
  RemoteMuscleVolume,
  RemoteRecap,
} from "@/domain/models/trainingReads";
import type { UserMealsResponse } from "@/domain/models/userMeals";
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
import { denialFromResponse } from "@/domain/services/coachProgressPhotos.service";
import {
  COACH_FEED_LIMIT,
  type CoachFeedPage,
  type CoachNotificationSettings,
  type CoachNotificationSettingsInput,
  type CoachTodayPayload,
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

type ApiSuccessResponse<T> = { data: T };
type ApiErrorResponse = { error: string };
type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

function isErrorResponse<T>(body: ApiResponse<T>): body is ApiErrorResponse {
  return "error" in body;
}

const API_URL =
  Constants.expoConfig?.extra?.apiUrl ?? process.env.EXPO_PUBLIC_API_URL ?? "";

/**
 * Resolve the SST API base URL the same way the adapter does.
 * Exported so non-adapter callers (e.g. the sync queue worker, which
 * uses raw `fetch` rather than the adapter's request helpers) can
 * read the configured host without re-implementing the lookup.
 */
export function getApiBaseUrl(): string {
  return API_URL;
}

function validateApiUrl(url: string): void {
  if (!url) {
    throw new Error(
      "Missing API configuration: set apiUrl in app.config extra or EXPO_PUBLIC_API_URL env var",
    );
  }
}

type RequestOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  params?: Record<string, string | number | string[] | undefined>;
  /**
   * Per-request client-side timeout in ms. When set, the request is
   * aborted via AbortController if it doesn't settle in time and the
   * adapter returns `{ code: "timeout" }`. Off by default — only paths
   * with a known UX cost of an open-ended hang opt in (see getDashboard).
   */
  timeoutMs?: number;
  signal?: AbortSignal;
  idempotencyKey?: string;
  /** Strict provisioning responses must never fall back to offline on malformed JSON. */
  validateResponse?: (value: unknown) => boolean;
};

/**
 * Default client-side timeout for the dashboard fetch. The SST dev stage
 * waits out AWS's full Lambda timeout (~30s) when the proxy target isn't
 * running, so without this the cold-start loader spins for half a minute.
 * Tuned to 10s — aggressive enough to surface real connectivity issues,
 * forgiving enough that a cellular round-trip on the live stage normally
 * settles inside the window.
 */
export const DASHBOARD_REQUEST_TIMEOUT_MS = 10_000;
/** The bootstrap composes up to sixteen reads; give it twice the dashboard budget. */
const BOOTSTRAP_REQUEST_TIMEOUT_MS = 20_000;

/** Onboarding routing cannot remain pending forever; expiry enables Retry. */
export const ONBOARDING_REQUEST_TIMEOUT_MS = 10_000;
/** Without `pages` the server leaves out the pages older apps don't have. */
const ONBOARDING_PATH = `/users/me/onboarding?pages=${ADDED_ONBOARDING_PAGES.join(",")}`;

/**
 * SST API adapter implementing ApiPort.
 *
 * Auth token is injected via `setTokenProvider` — called once during
 * app bootstrap from the auth layer. This keeps the API client decoupled
 * from Supabase.
 */
/** Sentinel for "the caller's budget expired while we waited". */
const TIMED_OUT = Symbol("timed-out");

/**
 * Await `promise`, giving up after `timeoutMs`.
 *
 * A timer rather than the request's `AbortSignal`, deliberately: the signal's
 * `abort` event does not reach an `addEventListener` listener under the React
 * Native jest environment, so hanging this off it would have been untestable
 * — and silently inert if the same ever holds on a device. This timer and the
 * fetch controller's are armed at the same moment, so the two waits share one
 * budget instead of stacking.
 *
 * The losing promise is left to settle on its own; nothing rejects, so there
 * is no unhandled rejection.
 */
function withDeadline<T>(
  promise: Promise<T>,
  timeoutMs: number | undefined,
): Promise<T | typeof TIMED_OUT> {
  if (timeoutMs == null) return promise;
  let handle: ReturnType<typeof setTimeout> | undefined;
  const timer = new Promise<typeof TIMED_OUT>((resolve) => {
    handle = setTimeout(() => resolve(TIMED_OUT), timeoutMs);
  });
  return Promise.race([promise, timer]).finally(() => {
    if (handle !== undefined) clearTimeout(handle);
  });
}

export class SSTApiAdapter implements ApiPort {
  private tokenProvider: (() => Promise<string | null>) | null = null;
  /** Cold start mounts many fetching hooks at once; see RequestLimiter. */
  private readonly limiter = new RequestLimiter(MAX_IN_FLIGHT_REQUESTS);
  /** Last requests (method, path, status, timing); read by the hidden request-log screen. Records only where that screen exists. */
  readonly requestLog = new RequestLog(
    REQUEST_LOG_CAPACITY,
    Date.now,
    isDiagnosticsAllowed(),
  );

  /**
   * UUID → display-label lookup per reference-list kind. Populated every
   * time `getReferenceList` or `hydrateReferenceLabels` runs, and used by
   * `enrichExerciseLabels` to resolve the UUID arrays the backend returns
   * for `primary_muscles` / `equipment_required` into human labels for
   * the card.
   *
   * Prefers `displayName` when set, falling back to `name` (which is the
   * actual stored label in the current Supabase schema — see
   * `muscle_groups.name` values like "Shoulders", "Quadriceps").
   *
   * Kept inside the adapter (rather than injecting StoragePort) so the
   * adapter has no cross-port dependency. The application layer owns the
   * canonical cache (StoragePort.getCachedReferenceList); this map is a
   * per-process mirror for the single hot-path label resolution.
   *
   * NOTE: pre-M0 a second `referenceLookup` (name → id) also lived here,
   * consumed by an enum→UUID resolver in `buildExerciseQueryParams`. Once
   * the filter state migrated to UUIDs (see design.md § Hierarchical
   * Filter Modal) that resolver became a no-op and was removed.
   */
  private referenceLabelLookup: Map<ReferenceListKind, Map<string, string>> =
    new Map();

  constructor() {
    validateApiUrl(API_URL);
  }

  setTokenProvider(provider: () => Promise<string | null>): void {
    this.tokenProvider = provider;
  }

  private buildUrl(
    path: string,
    params?: Record<string, string | number | string[] | undefined>,
  ): string {
    const url = new URL(path, API_URL);
    if (params) {
      for (const [key, value] of Object.entries(params)) {
        if (value === undefined) continue;
        if (Array.isArray(value)) {
          // Repeated-key array format for multi-value filters (matches
          // legacy client + M0 backend contract).
          for (const item of value) {
            url.searchParams.append(key, String(item));
          }
        } else {
          url.searchParams.set(key, String(value));
        }
      }
    }
    return url.toString();
  }

  private async request<T>(
    path: string,
    options: RequestOptions = {},
  ): Promise<Result<T, ApiError>> {
    const { method = "GET", body, params, timeoutMs, signal } = options;

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };

    if (options.idempotencyKey !== undefined) {
      headers["Idempotency-Key"] = options.idempotencyKey;
    }

    // Per-request abort wiring. Only allocated when a caller opts into
    // a timeout — fetch otherwise behaves exactly as before, so non-
    // dashboard endpoints are unaffected by this change. The timer is
    // always cleared in `finally`, even if the request rejects.
    //
    // ARMED BEFORE THE TOKEN IS READ, deliberately. The token read is itself a
    // network operation (supabase refreshes the session inside its expiry
    // margin), so starting the clock afterwards left that wait OUTSIDE the
    // caller's budget and simply added to it — a caller asking for 10s could
    // wait 10s plus the whole token bound. It also meant the stated intent for
    // the onboarding read ("cannot remain pending forever") did not hold,
    // because the timer had not started when the wait began.
    const controller = timeoutMs != null ? new AbortController() : null;
    const timeoutHandle =
      controller != null
        ? setTimeout(() => controller.abort(), timeoutMs)
        : null;

    try {
      if (this.tokenProvider) {
        const token = await withDeadline(this.tokenProvider(), timeoutMs);
        if (token === TIMED_OUT) {
          return fail({
            kind: "api",
            code: "timeout",
            message: t("common:api.timedOut", { milliseconds: timeoutMs }),
          });
        }
        if (token) {
          headers["Authorization"] = `Bearer ${token}`;
        }
      }

      const requestSignal = signal ?? controller?.signal;
      const response = await this.limiter.run(
        () =>
          this.requestLog.track(method, path, () =>
            fetch(this.buildUrl(path, params), {
              method,
              headers,
              body: body ? JSON.stringify(body) : undefined,
              signal: requestSignal,
            }),
          ),
        requestSignal,
      );

      if (!response.ok) {
        const errorBody = await response.json().catch(() => null);
        const error: TogetherOfflineApiError = mapHttpErrorToApiError(
          response.status,
          response.statusText,
          errorBody,
        );
        if (
          options.validateResponse &&
          typeof errorBody?.error?.code === "string" &&
          /^[A-Z][A-Z0-9_]{0,63}$/.test(errorBody.error.code)
        ) {
          error.togetherCode = errorBody.error.code;
        }
        return fail(error);
      }

      // Handle 204 No Content (typical for DELETE)
      if (
        response.status === 204 ||
        response.headers.get("content-length") === "0"
      ) {
        return ok(undefined as T);
      }

      let json: T;
      try {
        json = (await response.json()) as T;
      } catch (error) {
        if (
          options.validateResponse &&
          (error instanceof SyntaxError ||
            (typeof error === "object" &&
              error !== null &&
              "name" in error &&
              error.name === "SyntaxError"))
        ) {
          return fail({
            kind: "api",
            code: "server",
            status: response.status,
            message: t("common:api.invalidTogether"),
          });
        }
        throw error;
      }
      return ok(json);
    } catch (err) {
      // AbortError is fetch's signal that the controller fired. Surface
      // it as a distinct `timeout` code so the UI can render a focused
      // "couldn't load — check your connection" state, separate from
      // genuine network errors (DNS, TLS, etc.) which keep `network`.
      const isAbort =
        controller != null &&
        ((err instanceof Error && err.name === "AbortError") ||
          controller.signal.aborted);
      if (isAbort) {
        return fail({
          kind: "api",
          code: "timeout",
          message: t("common:api.timedOut", { milliseconds: timeoutMs }),
        });
      }
      return fail({
        kind: "api",
        code: "network",
        message: err instanceof Error ? err.message : t("common:api.network"),
      });
    } finally {
      if (timeoutHandle != null) clearTimeout(timeoutHandle);
    }
  }

  private async requestEnvelope<T>(
    path: string,
    options: RequestOptions = {},
  ): Promise<Result<T, ApiError>> {
    const result = await this.request<ApiResponse<T>>(path, options);
    if (!result.ok) return result;
    const body = result.value;
    const untrusted: unknown = body;
    if (
      options.validateResponse &&
      (!object(untrusted, ["data"]) ||
        !options.validateResponse(untrusted.data))
    ) {
      return fail({
        kind: "api",
        code: "server",
        message: t("common:api.invalidTogether"),
      });
    }
    if (isErrorResponse(body)) {
      return fail({ kind: "api", code: "server", message: body.error });
    }
    return ok(body.data);
  }

  private readonly cloudApis = createCloudApis(
    (path, options) => this.requestEnvelope(path, options),
    (path, options) => this.request(path, options),
  );
  readonly togetherCloud = this.cloudApis.cloud;
  readonly togetherSocial = this.cloudApis.social;
  readonly onePhone = createOnePhoneApi((path, options) =>
    this.requestEnvelope(path, options),
  );

  readonly togetherOffline: TogetherOfflineApi = {
    recovery: {
      upload: (requestId, body) =>
        this.requestEnvelope("/together/offline/recovery", {
          method: "POST",
          body,
          idempotencyKey: requestId,
          timeoutMs: 15_000,
          validateResponse: (value) => recoveryCandidate(value, true),
        }),
      get: (executionId) =>
        this.requestEnvelope(
          `/together/offline/recovery/${encodeURIComponent(executionId)}`,
          { timeoutMs: 15_000, validateResponse: recoveryCandidate },
        ),
      complete: (executionId, requestId, body) =>
        this.requestEnvelope(
          `/together/offline/recovery/${encodeURIComponent(executionId)}/complete`,
          {
            method: "POST",
            body,
            idempotencyKey: requestId,
            timeoutMs: 15_000,
            validateResponse: recoveryResult,
          },
        ),
    },
    trust: () =>
      this.requestEnvelope("/together/offline/trust", {
        timeoutMs: 10_000,
        validateResponse: (value) =>
          object(value, ["publicKeys", "maxCredentialAgeMs"]) &&
          integer(value.maxCredentialAgeMs) &&
          value.maxCredentialAgeMs > 0 &&
          value.maxCredentialAgeMs <= 86_400_000 &&
          !!value.publicKeys &&
          typeof value.publicKeys === "object" &&
          !Array.isArray(value.publicKeys) &&
          Object.entries(value.publicKeys).length > 0 &&
          Object.entries(value.publicKeys).every(
            ([key, pem]) =>
              /^[A-Za-z0-9_-]{1,64}$/.test(key) &&
              typeof pem === "string" &&
              /^-----BEGIN PUBLIC KEY-----\n[A-Za-z0-9+/]{59}=\n-----END PUBLIC KEY-----\n$/.test(
                pem,
              ),
          ),
      }),
    register: (proof) =>
      this.requestEnvelope("/together/offline/devices", {
        method: "POST",
        body: proof,
        idempotencyKey: proof.payload.requestId,
        timeoutMs: 10_000,
        validateResponse: credentialValidator.Check,
      }),
    friendship: (friendId, requestId) =>
      this.requestEnvelope("/together/offline/friendship-proof", {
        method: "POST",
        body: { friendId },
        idempotencyKey: requestId,
        timeoutMs: 10_000,
        validateResponse: (value) =>
          signed(
            value,
            (payload) =>
              object(payload, [
                "kind",
                "keyId",
                "users",
                "issuedAt",
                "expiresAt",
              ]) &&
              payload.kind === "together-friendship-v1" &&
              typeof payload.keyId === "string" &&
              /^[A-Za-z0-9_-]{1,64}$/.test(payload.keyId) &&
              Array.isArray(payload.users) &&
              payload.users.length === 2 &&
              payload.users.every(uuid) &&
              integer(payload.issuedAt) &&
              integer(payload.expiresAt),
          ),
      }),
  };

  // -- Health --
  async healthCheck() {
    return this.request<{ status: string }>("/health");
  }

  // -- Profile --
  async getProfile() {
    return this.requestEnvelope<ApiProfile>("/profile");
  }

  async updateProfile(data: Partial<ApiProfile>) {
    return this.requestEnvelope<ApiProfile>("/profile", {
      method: "PATCH",
      body: data,
    });
  }

  /**
   * M6: Profile-tab aggregation. Backend returns a single envelope
   * `{ data: ProfilePageData }`; `requestEnvelope<T>` unwraps the
   * one layer.
   *
   * Spec: specs/milestones/M6-profile/BACKEND_BRIEF.md
   */
  async getProfilePage() {
    // Bounded like getHome — a hung profile fetch otherwise leaves the
    // Home header initials / profile screen loading indefinitely.
    return this.requestEnvelope<ProfilePageData>("/profile/page", {
      timeoutMs: DASHBOARD_REQUEST_TIMEOUT_MS,
    });
  }

  /**
   * M6 PR-3: multipart avatar upload. Bypasses the JSON `request` helper
   * because the body is FormData, not JSON, and `fetch` needs to set the
   * `Content-Type: multipart/form-data; boundary=…` header itself —
   * setting it manually clobbers the boundary the runtime injects.
   *
   * React Native's FormData accepts a `{ uri, name, type }` shape as the
   * second arg even though TS types it as `Blob | string`; the native
   * bridge streams the file from disk without reading bytes into JS.
   */
  async uploadAvatar(input: UploadAvatarInput) {
    const formData = new FormData();
    formData.append("file", {
      uri: input.uri,
      name: input.name ?? "avatar.jpg",
      type: input.mimeType,
    } as unknown as Blob);

    const headers: Record<string, string> = {};
    if (this.tokenProvider) {
      const token = await this.tokenProvider();
      if (token) headers["Authorization"] = `Bearer ${token}`;
    }

    try {
      const response = await this.limiter.run(() =>
        this.requestLog.track("POST", "/profile/avatar", () =>
          fetch(this.buildUrl("/profile/avatar"), {
            method: "POST",
            headers,
            body: formData,
          }),
        ),
      );

      if (!response.ok) {
        const errorBody = await response.json().catch(() => null);
        return fail<ApiError>(
          mapHttpErrorToApiError(
            response.status,
            response.statusText,
            errorBody,
          ),
        );
      }

      const body = (await response.json()) as ApiResponse<{
        avatarUrl: string;
      }>;
      if (isErrorResponse(body)) {
        return fail<ApiError>({
          kind: "api",
          code: "server",
          message: body.error,
        });
      }
      return ok(body.data);
    } catch (err) {
      return fail<ApiError>({
        kind: "api",
        code: "network",
        message: err instanceof Error ? err.message : t("common:api.network"),
      });
    }
  }

  async deleteAvatar() {
    return this.requestEnvelope<{ avatarUrl: null }>("/profile/avatar", {
      method: "DELETE",
    });
  }

  /**
   * App Store Guideline 5.1.1(v): schedule the caller's account for
   * deletion (Cluster 2b soft-delete revision). Backend returns
   * `{ softDeleted: true, purgeAfter }` — single envelope, unwrapped via
   * `requestEnvelope`.
   * See specs/08-profile-settings § Revised 2026-06-28 (STORY-011).
   */
  async deleteAccount(): Promise<
    Result<{ softDeleted: true; purgeAfter: string }, ApiError>
  > {
    return this.requestEnvelope<{ softDeleted: true; purgeAfter: string }>(
      "/account",
      { method: "DELETE" },
    );
  }

  /**
   * Cluster 2b (account-deletion soft-delete): cancel a pending deletion
   * for the authenticated caller. Backend returns `{ restored: true }`;
   * 409 when the account isn't currently soft-deleted.
   */
  async restoreAccount(): Promise<Result<{ restored: true }, ApiError>> {
    return this.requestEnvelope<{ restored: true }>("/account/restore", {
      method: "POST",
    });
  }

  async getEmailUpdates(): Promise<Result<EmailUpdatesView, ApiError>> {
    return this.requestEnvelope<EmailUpdatesView>("/me/email-updates", {
      timeoutMs: DASHBOARD_REQUEST_TIMEOUT_MS,
    });
  }

  async setEmailUpdates(
    input: EmailAnswerInput,
  ): Promise<Result<EmailUpdatesView, ApiError>> {
    return this.requestEnvelope<EmailUpdatesView>("/me/email-updates", {
      method: "PUT",
      body: input,
      timeoutMs: DASHBOARD_REQUEST_TIMEOUT_MS,
    });
  }

  async getOnboarding(): Promise<Result<OnboardingState | null, ApiError>> {
    return this.requestEnvelope<OnboardingState | null>(ONBOARDING_PATH, {
      timeoutMs: ONBOARDING_REQUEST_TIMEOUT_MS,
    });
  }

  async updateOnboarding(
    input: OnboardingUpdateInput,
  ): Promise<Result<OnboardingState, ApiError>> {
    return this.requestEnvelope<OnboardingState>(ONBOARDING_PATH, {
      method: "PUT",
      body: input,
    });
  }

  async trackAnalyticsEvent(
    input: AnalyticsEventInput,
  ): Promise<Result<void, ApiError>> {
    return this.requestEnvelope<void>("/analytics/events", {
      method: "POST",
      body: input,
    });
  }

  // -- Workouts (M2) --
  async getWorkouts(
    params?: GetWorkoutsParams,
  ): Promise<Result<GetWorkoutsResult, ApiError>> {
    const queryParams: Record<string, string | number | undefined> = {};
    if (params?.type) queryParams.type = params.type;
    if (params?.limit !== undefined) queryParams.limit = params.limit;
    if (params?.offset !== undefined) queryParams.offset = params.offset;
    // Opt-in only — sent (as a BooleanString) solely when true, so athlete /
    // non-trainer requests stay byte-identical to today.
    if (params?.ownerLibraryOnly) queryParams.ownerLibraryOnly = "true";
    Object.assign(queryParams, langParam());

    // Backend list endpoint is double-envelope `{ data, meta }`. We
    // request the raw envelope (skipping `requestEnvelope`'s single-
    // unwrap) so the meta block is preserved.
    const result = await this.request<{
      data: ApiWorkout[];
      meta: {
        pagination: { limit: number; offset: number; total: number };
        quota?: WorkoutQuota;
      };
    }>("/workouts", { params: queryParams });
    if (!result.ok) return result;
    return ok({
      workouts: result.value.data,
      total: result.value.meta.pagination.total,
      quota: result.value.meta.quota ?? null,
    });
  }

  async getWorkout(id: string): Promise<Result<Workout, ApiError>> {
    return this.requestEnvelope<Workout>(`/workouts/${id}`, {
      params: langParam(),
    });
  }

  async getWorkoutHistory(
    id: string,
  ): Promise<Result<WorkoutHistory, ApiError>> {
    return this.requestEnvelope<WorkoutHistory>(`/workouts/${id}/history`);
  }

  async createWorkout(
    data: CreateWorkoutInput,
  ): Promise<Result<Workout, ApiError>> {
    return this.requestEnvelope<Workout>("/workouts", {
      method: "POST",
      params: langParam(),
      body: data,
    });
  }

  async updateWorkout(
    id: string,
    data: UpdateWorkoutInput,
  ): Promise<Result<Workout, ApiError>> {
    return this.requestEnvelope<Workout>(`/workouts/${id}`, {
      method: "PATCH",
      params: langParam(),
      body: data,
    });
  }

  async deleteWorkout(id: string): Promise<Result<void, ApiError>> {
    return this.request<void>(`/workouts/${id}`, { method: "DELETE" });
  }

  // -- Sessions --
  async getSessions(
    params?: PaginationParams & { status?: ApiSession["status"] },
  ) {
    return this.requestEnvelope<ApiSession[]>("/sessions", { params });
  }

  async getSession(id: string, options?: { summary?: boolean }) {
    return this.requestEnvelope<ApiSession>(
      `/sessions/${id}`,
      options?.summary
        ? { params: { summary: "true", ...langParam() } }
        : undefined,
    );
  }

  async createSession(data: CreateSessionInput) {
    return this.requestEnvelope<ApiSession>("/sessions", {
      method: "POST",
      body: data,
    });
  }

  async updateSession(id: string, data: UpdateSessionInput) {
    return this.requestEnvelope<ApiSession>(`/sessions/${id}`, {
      method: "PATCH",
      body: data,
    });
  }

  async deleteSession(id: string) {
    return this.request<void>(`/sessions/${id}`, { method: "DELETE" });
  }

  async getRecentSets(params?: {
    exerciseIds: readonly string[];
    before: string;
  }) {
    const query = params
      ? `?${new URLSearchParams({ exerciseIds: params.exerciseIds.join(","), before: params.before })}`
      : "";
    return this.requestEnvelope<RecentSetEntry[]>(
      `/sessions/recent-sets${query}`,
      { timeoutMs: 10_000 },
    );
  }

  async recordSession(payload: RecordSessionInput) {
    return this.requestEnvelope<RecordedApiSession>("/sessions/record", {
      method: "POST",
      params: langParam(),
      body: payload,
    });
  }

  async getActiveSession(): Promise<Result<ApiSession | null, ApiError>> {
    // Wraps GET /sessions?status=in_progress&limit=1. M3 surfaces a
    // resumable session via `ActiveSessionBanner` (driven by the
    // local SQLite mirror); this endpoint exists for cross-device
    // resume scenarios (M9+) and is currently unused on the client.
    // Returns ok(null) when the user has no active session — distinct
    // from a transport failure, which still returns Result.err.
    const result = await this.requestEnvelope<ApiSession[]>("/sessions", {
      params: { status: "in_progress", limit: 1 },
    });
    if (!result.ok) return result;
    return ok(result.value[0] ?? null);
  }

  async createSessionExercise(
    sessionId: string,
    data: CreateSessionExerciseInput,
  ) {
    return this.requestEnvelope<ApiSessionExercise>(
      `/sessions/${sessionId}/exercises`,
      { method: "POST", body: data },
    );
  }

  async getPersonalRecords(params?: GetPersonalRecordsParams) {
    return this.requestEnvelope<ApiPersonalRecord[]>("/personal-records", {
      params,
    });
  }

  // -- Exercises --
  async getExercises(
    filters?: ExerciseFilters,
    offset?: number,
    limit?: number,
    language: Language = currentLanguage(),
  ): Promise<Result<PaginatedResult<Exercise>, ApiError>> {
    const params = {
      ...this.buildExerciseQueryParams(filters, offset, limit),
      ...langParam(language),
    };
    const result = await this.requestEnvelope<ApiExercisesPage>("/exercises", {
      params,
    });
    if (!result.ok) return result;
    const data = result.value.data
      .map(mapApiExerciseToDomain)
      .map((ex) => this.enrichExerciseLabels(ex));
    const meta = result.value.meta;
    // Prefer the backend's meta block (M0+) for pagination. Fall back to
    // the legacy cursor/hasMore shape if the server hasn't migrated yet.
    const effectiveOffset = meta?.offset ?? offset ?? 0;
    const hasMore =
      meta != null
        ? effectiveOffset + data.length < meta.total
        : (result.value.hasMore ?? false);
    return ok({
      data,
      cursor: result.value.cursor ?? null,
      hasMore,
    });
  }

  async searchExercises(
    q: string,
    filters?: ExerciseFilters,
    offset?: number,
    limit?: number,
  ): Promise<Result<PaginatedResult<Exercise>, ApiError>> {
    // Reuse the list endpoint's param builder so search inherits the same
    // wire shape for category / equipment / muscles / difficulty /
    // created_by — the search endpoint accepts the same names. The
    // builder's `search` → `q` mapping is overwritten below because the
    // explicit `q` argument is authoritative for search.
    const baseParams =
      this.buildExerciseQueryParams(filters, offset, limit) ?? {};
    const params: Record<string, string | number | string[] | undefined> = {
      ...baseParams,
      ...langParam(),
      q,
    };
    const result = await this.requestEnvelope<ApiExercisesPage>(
      "/exercises/search",
      { params },
    );
    if (!result.ok) return result;
    const data = result.value.data
      .map(mapApiExerciseToDomain)
      .map((ex) => this.enrichExerciseLabels(ex));
    const meta = result.value.meta;
    const effectiveOffset = meta?.offset ?? offset ?? 0;
    const hasMore =
      meta != null ? effectiveOffset + data.length < meta.total : false;
    return ok({
      data,
      cursor: null,
      hasMore,
    });
  }

  async getReferenceList(
    kind: ReferenceListKind,
  ): Promise<Result<ReferenceEntry[], ApiError>> {
    const path = referenceListPath(kind);
    if (kind === "categories") {
      // M0 shim: backend still returns { data: string[] }. Map to
      // ReferenceEntry shape client-side so consumers see a uniform
      // contract across all three kinds. Synthesise `id` from `name`
      // so filter params remain stable across renders.
      const result = await this.requestEnvelope<string[]>(path);
      if (!result.ok) return result;
      const entries: ReferenceEntry[] = result.value.map((name) => ({
        id: name,
        name,
        displayName: null,
      }));
      this.populateReferenceLookup(kind, entries);
      return ok(entries);
    }
    const result = await this.requestEnvelope<RawReferenceEntry[]>(path);
    if (!result.ok) return result;
    const entries = result.value.map(mapRawReferenceEntry);
    this.populateReferenceLookup(kind, entries);
    return ok(entries);
  }

  private populateReferenceLookup(
    kind: ReferenceListKind,
    entries: ReferenceEntry[],
  ): void {
    const idToLabel = new Map<string, string>();
    for (const entry of entries) {
      // Prefer displayName for rendering; fall back to name. This lets
      // future schema migrations populate display_name without any UI
      // change — the lookup keeps returning the right label.
      idToLabel.set(entry.id, entry.displayName ?? entry.name);
    }
    this.referenceLabelLookup.set(kind, idToLabel);
  }

  /**
   * Resolve an array of UUIDs to their display labels via the reference-
   * list cache. Used by `enrichExerciseLabels` to stamp card chips with
   * human labels.
   *
   * Contract: the returned array is **parallel-indexed** with `uuids`.
   * Unresolved ids map to an empty string rather than being silently
   * dropped — otherwise a partial lookup would misalign labels against
   * the caller's id array (ids=[A,B,C], only A+C resolve → labels=
   * ["LabelA","LabelC"] would incorrectly pair "LabelC" with id B at
   * index 1). The card renderer filters empty labels *after* pairing,
   * so the correct id↔label mapping survives.
   *
   * When the kind's lookup hasn't been hydrated yet (no fetch or cache
   * read has run for this `ReferenceListKind`), returns an empty array
   * instead of a length-matched array of empty strings. The renderer
   * treats empty-array as "labels not ready" and falls back to the
   * legacy enum→label map rather than rendering zero chips.
   */
  private resolveUuidsToLabels(
    kind: ReferenceListKind,
    uuids: readonly string[],
  ): string[] {
    const map = this.referenceLabelLookup.get(kind);
    if (!map) return [];
    return uuids.map((uuid) => map.get(uuid) ?? "");
  }

  /**
   * Seed the in-memory lookups from a previously-cached set of entries
   * (typically read from StoragePort at mount, before any network fetch).
   * Replaces existing entries for the kind. Safe to call repeatedly; a
   * later `getReferenceList` response will overwrite with fresher data.
   */
  hydrateReferenceLabels(
    kind: ReferenceListKind,
    entries: readonly ReferenceEntry[],
  ): void {
    this.populateReferenceLookup(kind, [...entries]);
  }

  /**
   * Stamp `primaryMuscleGroupLabels` / `secondaryMuscleGroupLabels` /
   * `equipmentLabels` onto an Exercise using the in-memory reference-
   * list lookup. Exposed as an instance method (not a free function) so
   * downstream flows that read cached Exercises from storage (bypassing
   * the API) can still re-enrich them when the cache pre-dates the
   * reference-list load. Safe no-op if the reference lists haven't been
   * fetched yet — card falls back to the UUID placeholder chip.
   */
  enrichExerciseLabels(exercise: Exercise): Exercise {
    const primary = this.resolveUuidsToLabels(
      "muscle_groups",
      exercise.primaryMuscleGroups as unknown as string[],
    );
    const secondary = this.resolveUuidsToLabels(
      "muscle_groups",
      exercise.secondaryMuscleGroups as unknown as string[],
    );
    const equipment = this.resolveUuidsToLabels(
      "equipment",
      exercise.equipment as unknown as string[],
    );
    return {
      ...exercise,
      primaryMuscleGroupLabels: primary,
      secondaryMuscleGroupLabels: secondary,
      equipmentLabels: equipment,
    };
  }

  /**
   * Build `GET /exercises` query params in the legacy wire format.
   * Repeated-key arrays (passed as arrays; each key emits multiple
   * `?key=value` pairs when serialised by the URL builder).
   *
   * `muscleGroups` / `equipment` values are expected to already be UUIDs
   * (see `ExerciseFilters` docstrings). The legacy enum→UUID translation
   * step was dropped in M0 once the filter modal started sourcing items
   * directly from the reference-list cache — the translation never
   * worked reliably anyway because the enum was case-sensitive against
   * title-case DB rows.
   *
   * Spec: design.md § Backend Endpoints > GET /exercises
   *       · requirements.md AC 7.13
   */
  private buildExerciseQueryParams(
    filters?: ExerciseFilters,
    offset?: number,
    limit?: number,
  ): Record<string, string | number | string[] | undefined> | undefined {
    if (!filters && offset == null && limit == null) return undefined;
    const params: Record<string, string | number | string[] | undefined> = {};
    if (offset != null) params.offset = offset;
    if (limit != null) params.limit = limit;
    if (filters?.search) params.q = filters.search;
    if (filters?.category) params.category = [filters.category];
    if (filters?.difficulties && filters.difficulties.length > 0) {
      params.difficulty_level = [...filters.difficulties];
    }
    if (filters?.createdBy) params.created_by = [filters.createdBy];
    if (filters?.muscleGroups && filters.muscleGroups.length > 0) {
      params.targeted_muscles_any = [...filters.muscleGroups];
    }
    if (filters?.equipment && filters.equipment.length > 0) {
      params.equipment_any = [...filters.equipment];
    }
    return params;
  }

  async getExercise(id: string): Promise<Result<Exercise, ApiError>> {
    const result = await this.requestEnvelope<ApiExercise>(`/exercises/${id}`, {
      params: langParam(),
    });
    if (!result.ok) return result;
    return ok(this.enrichExerciseLabels(mapApiExerciseToDomain(result.value)));
  }

  async getExercisePerformanceSummary(
    exerciseId: string,
  ): Promise<Result<ExercisePerformanceSummary | null, ApiError>> {
    return this.requestEnvelope<ExercisePerformanceSummary | null>(
      `/exercises/${exerciseId}/performance-summary`,
    );
  }

  async getExerciseHistory(
    exerciseId: string,
    cursor?: string,
  ): Promise<Result<ExerciseHistoryPage, ApiError>> {
    return this.requestEnvelope<ExerciseHistoryPage>(
      `/exercises/${exerciseId}/history`,
      {
        ...(cursor ? { params: { cursor } } : {}),
        // Never hand the page something it can't list. New fields are fine.
        validateResponse: (data) =>
          Array.isArray((data as ExerciseHistoryPage | null)?.workouts),
      },
    );
  }

  async createExercise(
    data: CreateExerciseInput,
  ): Promise<Result<Exercise, ApiError>> {
    const result = await this.requestEnvelope<ApiExercise>("/exercises", {
      method: "POST",
      body: mapCreateExerciseInputToApi(data),
    });
    if (!result.ok) return result;
    return ok(this.enrichExerciseLabels(mapApiExerciseToDomain(result.value)));
  }

  async updateExercise(
    id: string,
    data: Partial<CreateExerciseInput>,
  ): Promise<Result<Exercise, ApiError>> {
    const result = await this.requestEnvelope<ApiExercise>(`/exercises/${id}`, {
      method: "PATCH",
      body: mapCreateExerciseInputToApi(data),
    });
    if (!result.ok) return result;
    return ok(this.enrichExerciseLabels(mapApiExerciseToDomain(result.value)));
  }

  async deleteExercise(id: string): Promise<Result<void, ApiError>> {
    return this.request<void>(`/exercises/${id}`, { method: "DELETE" });
  }

  // -- Sets --
  async createSet(sessionId: string, exerciseId: string, data: CreateSetInput) {
    return this.requestEnvelope<ApiExerciseSet>(
      `/sessions/${sessionId}/exercises/${exerciseId}/sets`,
      { method: "POST", body: data },
    );
  }

  async updateSet(
    sessionId: string,
    exerciseId: string,
    setId: string,
    data: UpdateSetInput,
  ) {
    return this.requestEnvelope<ApiExerciseSet>(
      `/sessions/${sessionId}/exercises/${exerciseId}/sets/${setId}`,
      { method: "PATCH", body: data },
    );
  }

  async deleteSet(sessionId: string, exerciseId: string, setId: string) {
    return this.request<void>(
      `/sessions/${sessionId}/exercises/${exerciseId}/sets/${setId}`,
      { method: "DELETE" },
    );
  }

  // -- Dashboard --

  /**
   * Fetch the Home-tab aggregation payload (M1).
   *
   * Single-envelope response — the handler returns
   * `{ data: DashboardPayload }` and `requestEnvelope<T>` unwraps the
   * one layer. No reference-list UUID translation required (no
   * reference-list-typed fields on the payload).
   *
   * Spec: specs/06-progress-goals/design.md § Dashboard backend contract
   *       · requirements.md STORY-005 AC 5.8, STORY-007 AC 7.1
   */
  async getDashboard(): Promise<Result<DashboardPayload, ApiError>> {
    return this.requestEnvelope<DashboardPayload>("/dashboard", {
      params: langParam(),
      timeoutMs: DASHBOARD_REQUEST_TIMEOUT_MS,
    });
  }

  // -- Goals --
  async getGoals(params?: PaginationParams) {
    return this.requestEnvelope<ApiGoal[]>("/goals", { params });
  }

  async getGoal(id: string) {
    return this.requestEnvelope<ApiGoal>(`/goals/${id}`);
  }

  async createGoal(data: CreateGoalInput) {
    return this.requestEnvelope<ApiGoal>("/goals", {
      method: "POST",
      body: data,
    });
  }

  async updateGoal(id: string, data: Partial<CreateGoalInput>) {
    return this.requestEnvelope<ApiGoal>(`/goals/${id}`, {
      method: "PATCH",
      body: data,
    });
  }

  async deleteGoal(id: string) {
    return this.request<void>(`/goals/${id}`, { method: "DELETE" });
  }

  // -- Notifications (09) --
  //
  // GET /notifications returns a FLAT `{ rows, nextCursor, unreadCount }`
  // (not a `{ data }` envelope), so it goes via `request<T>`. The
  // mark-read / mark-all / preferences endpoints return the single
  // `{ data }` envelope and use `requestEnvelope<T>`. The adapter maps
  // the wire `AppNotification` onto the domain `Notification` here so
  // containers/presenters never see `message` / `isRead`.

  async getNotifications(
    params: GetNotificationsParams = {},
  ): Promise<Result<NotificationsPage, ApiError>> {
    const queryParams: Record<string, string | number | undefined> = {
      cursor: params.cursor,
      limit: params.limit,
      unreadOnly: params.unreadOnly === true ? "true" : undefined,
    };
    const result = await this.request<ApiNotificationListResponse>(
      "/notifications",
      { params: queryParams },
    );
    if (!result.ok) return result;
    const body = result.value;
    return ok({
      notifications: (body.rows ?? []).map(mapApiNotification),
      nextCursor: body.nextCursor ?? null,
      unreadCount: body.unreadCount ?? 0,
    });
  }

  async markNotificationRead(
    id: string,
  ): Promise<Result<Notification, ApiError>> {
    const result = await this.requestEnvelope<ApiNotification>(
      `/notifications/${id}`,
      { method: "PATCH", body: { isRead: true } },
    );
    if (!result.ok) return result;
    return ok(mapApiNotification(result.value));
  }

  async markAllNotificationsRead(): Promise<
    Result<{ updated: number }, ApiError>
  > {
    return this.requestEnvelope<{ updated: number }>("/notifications/all", {
      method: "PATCH",
      body: {},
    });
  }

  async getNotificationPreferences(): Promise<
    Result<NotificationPreferences, ApiError>
  > {
    const result = await this.requestEnvelope<Record<string, unknown>>(
      "/notifications/preferences",
    );
    if (!result.ok) return result;
    return ok(normalizePreferences(result.value));
  }

  async updateNotificationPreferences(
    partial: NotificationPreferences,
  ): Promise<Result<NotificationPreferences, ApiError>> {
    const result = await this.requestEnvelope<Record<string, unknown>>(
      "/notifications/preferences",
      { method: "POST", body: partial },
    );
    if (!result.ok) return result;
    return ok(normalizePreferences(result.value));
  }

  async registerDevice(
    input: RegisterDeviceInput,
  ): Promise<Result<RegisterDeviceResult, ApiError>> {
    // Domain `token` → wire `deviceToken`; pass platform + deviceInfo
    // through unchanged.
    const body: Record<string, unknown> = {
      deviceToken: input.token,
      platform: input.platform,
    };
    if (input.deviceInfo !== undefined) {
      body.deviceInfo = input.deviceInfo;
    }
    return this.requestEnvelope<RegisterDeviceResult>("/devices/register", {
      method: "POST",
      body,
    });
  }

  async unregisterDevice(
    input: UnregisterDeviceInput,
    signal?: AbortSignal,
  ): Promise<Result<UnregisterDeviceResult, ApiError>> {
    return this.requestEnvelope<UnregisterDeviceResult>("/devices/unregister", {
      method: "POST",
      body: { deviceToken: input.token },
      signal,
    });
  }

  // -- Subscriptions (M7 / M10) --
  //
  // Write endpoints (POST /subscriptions, POST /subscriptions/:id/cancel)
  // return their data flat — no `{ data }` envelope — so they use
  // `request<T>`. The new M10 read endpoints (`GET /subscription-tiers`,
  // `GET /subscriptions/me`) use the single-envelope shape per design.md
  // and go via `requestEnvelope<T>`.
  //
  // The adapter handles the camelCase domain ↔ snake_case wire mapping
  // at this boundary so containers + presenters never touch snake_case.

  async getSubscriptionTiers() {
    return this.requestEnvelope<WireSubscriptionTier[]>("/subscription-tiers", {
      // No auth — public catalog. The base `request<T>` only attaches
      // the Authorization header when the token provider has a token,
      // so an unauthenticated app launch's catalog fetch still works.
    }).then((result) =>
      result.ok
        ? ok(result.value.map(mapSubscriptionTier))
        : (result as Result<SubscriptionTier[], ApiError>),
    );
  }

  async getMySubscription() {
    return this.requestEnvelope<MySubscription>("/subscriptions/me");
  }

  async getAppliedReferral() {
    return this.requestEnvelope<{ applied: AppliedReferral | null }>(
      "/referrals/me",
    ).then((result) =>
      result.ok
        ? ok(result.value.applied)
        : (result as Result<AppliedReferral | null, ApiError>),
    );
  }

  async claimReferral(code: string, signal?: AbortSignal) {
    return this.requestEnvelope<{ applied: AppliedReferral }>(
      "/referrals/claim",
      { method: "POST", body: { code }, signal },
    ).then((result) =>
      result.ok
        ? ok(result.value.applied)
        : (result as Result<AppliedReferral, ApiError>),
    );
  }

  async removeReferral() {
    return this.requestEnvelope<{ removed: boolean }>("/referrals/me", {
      method: "DELETE",
    });
  }

  async syncSubscription() {
    return this.requestEnvelope<MySubscription>("/subscriptions/sync", {
      method: "POST",
    });
  }

  async createSubscription(
    input: CreateSubscriptionInput,
  ): Promise<Result<CreateSubscriptionResult, ApiError>> {
    const body: Record<string, unknown> = {
      tier_name: input.tierName,
      billing_cycle: input.billingCycle,
      use_trial: input.useTrial,
    };
    if (input.paymentMethodId !== undefined) {
      body.payment_method_id = input.paymentMethodId;
    }
    if (input.platform !== undefined) {
      body.platform = input.platform;
    }
    if (input.idempotencyKey !== undefined) {
      body.idempotency_key = input.idempotencyKey;
    }
    const result = await this.request<WireCreateSubscriptionResponse>(
      "/subscriptions",
      {
        method: "POST",
        body,
      },
    );
    if (!result.ok) return result;
    return ok(mapCreateSubscriptionResponse(result.value));
  }

  async cancelSubscription(
    subscriptionId: string,
    input: CancelSubscriptionInput = {},
  ): Promise<Result<CancelSubscriptionResult, ApiError>> {
    // Always send a JSON body — backend's Elysia validator expects an
    // object (`cancel_immediately` is optional, defaults to false). An
    // empty object is safe and explicit.
    const body: Record<string, unknown> = {};
    if (input.cancelImmediately !== undefined) {
      body.cancel_immediately = input.cancelImmediately;
    }
    if (input.idempotencyKey !== undefined) {
      body.idempotency_key = input.idempotencyKey;
    }
    const result = await this.request<WireCancelSubscriptionResponse>(
      `/subscriptions/${subscriptionId}/cancel`,
      {
        method: "POST",
        body,
      },
    );
    if (!result.ok) return result;
    return ok({
      success: true,
      cancelledAt: result.value.cancelled_at,
      subscriptionEndsAt: result.value.subscription_ends_at,
      message: result.value.message,
    });
  }

  // -- Progress / Home (M4 — 06-progress-goals) --

  async getHome(): Promise<Result<HomePayload, ApiError>> {
    // Same client-side timeout as the dashboard: the Home loader is
    // full-screen, so a request that waits out a slow/cold stage (~30s)
    // strands the user on a spinner. Time out at 10s → the screen falls
    // back to its error state (with retry) instead of an indefinite load.
    const res = await this.requestEnvelope<HomePayload>("/users/me/home", {
      params: langParam(),
      timeoutMs: DASHBOARD_REQUEST_TIMEOUT_MS,
    });
    if (!res.ok) return res;
    return ok({
      ...res.value,
      recentPRs: res.value.recentPRs.map(normalizePersonalRecord),
    });
  }

  async getBootstrap(
    params: GetBootstrapParams,
  ): Promise<Result<BootstrapPayload, ApiError>> {
    type Raw = {
      generatedAt: string;
      sections: Partial<
        Record<BootstrapSectionKey, BootstrapSectionResult<unknown>>
      >;
    };
    const res = await this.requestEnvelope<Raw>("/users/me/bootstrap", {
      params: {
        include: params.include.join(","),
        ownerLibraryOnly: params.ownerLibraryOnly ? "true" : undefined,
        ...langParam(),
      },
      timeoutMs: BOOTSTRAP_REQUEST_TIMEOUT_MS,
      validateResponse: (value) =>
        object(value, ["generatedAt", "sections"]) &&
        typeof value.generatedAt === "string" &&
        !!value.sections &&
        typeof value.sections === "object",
    });
    if (!res.ok) return res;
    // Each section repeats the transform its single-endpoint method applies.
    const map = <K extends BootstrapSectionKey>(
      key: K,
      transform: (raw: unknown) => BootstrapSections[K],
    ): BootstrapSectionResult<BootstrapSections[K]> | undefined => {
      const section = res.value.sections[key];
      if (!section) return undefined;
      if (!section.ok) return { ok: false, error: section.error };
      try {
        return { ok: true, value: transform(section.value) };
      } catch {
        return { ok: false, error: "malformed" };
      }
    };
    const workoutsSlice = (raw: unknown) => {
      const slice = raw as {
        workouts: ApiWorkout[];
        total: number;
        quota?: WorkoutQuota;
      };
      return {
        workouts: slice.workouts,
        total: slice.total,
        quota: slice.quota ?? null,
      };
    };
    const sections: BootstrapPayload["sections"] = {
      home: map("home", (raw) => {
        const home = raw as HomePayload;
        return {
          ...home,
          recentPRs: home.recentPRs.map(normalizePersonalRecord),
        };
      }),
      profile: map("profile", (raw) => raw as ProfilePageData),
      subscription: map("subscription", (raw) => raw as MySubscription),
      tiers: map("tiers", (raw) =>
        (raw as WireSubscriptionTier[]).map(mapSubscriptionTier),
      ),
      onboarding: map("onboarding", (raw) => raw as OnboardingState | null),
      workouts: map("workouts", (raw) => {
        const w = raw as Record<"mine" | "assigned" | "default", unknown>;
        return {
          mine: workoutsSlice(w.mine),
          assigned: workoutsSlice(w.assigned),
          default: workoutsSlice(w.default),
        };
      }),
      notifications: map("notifications", (raw) => {
        const body = raw as ApiNotificationListResponse;
        return {
          notifications: (body.rows ?? []).map(mapApiNotification),
          nextCursor: body.nextCursor ?? null,
          unreadCount: body.unreadCount ?? 0,
        };
      }),
      habitConfig: map("habitConfig", (raw) => raw as HabitConfigEntry[]),
      habitCompletions: map(
        "habitCompletions",
        (raw) => raw as HabitCompletion[],
      ),
      streaks: map("streaks", (raw) => raw as Streak[]),
      achievements: map("achievements", (raw) => raw as Achievement[]),
      volumeStats: map("volumeStats", (raw) => raw as VolumeStats),
      bodyTrend: map("bodyTrend", (raw) => raw as BodyTrendPoint[]),
      recentPRs: map("recentPRs", (raw) =>
        (raw as PersonalRecord[]).map(normalizePersonalRecord),
      ),
      muscleGroups: map("muscleGroups", (raw) => {
        const entries = (raw as RawReferenceEntry[]).map(mapRawReferenceEntry);
        this.populateReferenceLookup("muscle_groups", entries);
        return entries;
      }),
      equipment: map("equipment", (raw) => {
        const entries = (raw as RawReferenceEntry[]).map(mapRawReferenceEntry);
        this.populateReferenceLookup("equipment", entries);
        return entries;
      }),
    };
    for (const key of Object.keys(sections) as BootstrapSectionKey[])
      if (sections[key] === undefined) delete sections[key];
    return ok({ generatedAt: res.value.generatedAt, sections });
  }

  async getTodayRings(): Promise<Result<Rings, ApiError>> {
    return this.requestEnvelope<Rings>("/users/me/today-rings");
  }

  async getWeeklyVolume(
    window?: string,
  ): Promise<Result<WeeklyVolume, ApiError>> {
    return this.requestEnvelope<WeeklyVolume>("/users/me/weekly-volume", {
      params: window ? { window } : undefined,
    });
  }

  async getVolumeStats(
    window?: string,
  ): Promise<Result<VolumeStats, ApiError>> {
    return this.requestEnvelope<VolumeStats>("/users/me/volume-stats", {
      params: window ? { window } : undefined,
    });
  }

  async getRecentPRs(
    limit?: number,
    exerciseId?: string,
  ): Promise<Result<PersonalRecord[], ApiError>> {
    const res = await this.requestEnvelope<PersonalRecord[]>("/users/me/prs", {
      params: {
        ...(limit != null ? { limit } : {}),
        ...(exerciseId ? { exerciseId } : {}),
        ...langParam(),
      },
    });
    if (!res.ok) return res;
    return ok(res.value.map(normalizePersonalRecord));
  }

  async getBodyTrend(
    window?: string,
  ): Promise<Result<BodyTrendPoint[], ApiError>> {
    return this.requestEnvelope<BodyTrendPoint[]>("/users/me/body-trend", {
      params: window ? { window } : undefined,
    });
  }

  async getMuscleVolume(
    days: number,
  ): Promise<Result<RemoteMuscleVolume, ApiError>> {
    return this.requestEnvelope<RemoteMuscleVolume>("/users/me/muscle-volume", {
      params: { days: String(days), ...langParam() },
    });
  }

  async getHistoryMonth(
    month: string,
  ): Promise<Result<RemoteHistoryMonth, ApiError>> {
    return this.requestEnvelope<RemoteHistoryMonth>("/users/me/history", {
      params: { month, ...langParam() },
    });
  }

  async getHistoryDay(
    date: string,
  ): Promise<Result<RemoteHistoryDay, ApiError>> {
    return this.requestEnvelope<RemoteHistoryDay>("/users/me/history", {
      params: { date, ...langParam() },
    });
  }

  async getRecap(
    period: RemoteRecap["period"],
  ): Promise<Result<RemoteRecap, ApiError>> {
    return this.requestEnvelope<RemoteRecap>("/users/me/recap", {
      params: { period, ...langParam() },
    });
  }

  async getAchievements(): Promise<Result<Achievement[], ApiError>> {
    return this.requestEnvelope<Achievement[]>("/users/me/achievements");
  }

  async getStreaks(): Promise<Result<Streak[], ApiError>> {
    return this.requestEnvelope<Streak[]>("/users/me/streaks");
  }

  async getHabitCompletions(params?: {
    goalId?: string;
    window?: string;
    includeDerived?: boolean;
  }): Promise<Result<HabitCompletion[], ApiError>> {
    return this.requestEnvelope<HabitCompletion[]>("/habit-completions", {
      params: {
        goalId: params?.goalId,
        window: params?.window,
        // Omit entirely when false/undefined — the backend default (no
        // derived rows) already matches, so no need to send `includeDerived=false`.
        includeDerived: params?.includeDerived ? "true" : undefined,
      },
    });
  }

  async getHabitConfigs(): Promise<Result<HabitConfigEntry[], ApiError>> {
    return this.requestEnvelope<HabitConfigEntry[]>("/users/me/habits/config");
  }

  async configureHabit(
    category: string,
    input: ConfigureHabitInput,
  ): Promise<Result<HabitConfigEntry, ApiError>> {
    return this.requestEnvelope<HabitConfigEntry>(
      `/users/me/habits/${encodeURIComponent(category)}/config`,
      { method: "PUT", body: input },
    );
  }

  async disableHabit(
    category: string,
  ): Promise<Result<{ category: string; disabled: true }, ApiError>> {
    return this.requestEnvelope<{ category: string; disabled: true }>(
      `/users/me/habits/${encodeURIComponent(category)}`,
      { method: "DELETE" },
    );
  }

  async getClientHabitConfigs(
    clientId: string,
  ): Promise<Result<HabitConfigEntry[], ApiError>> {
    return this.requestEnvelope<HabitConfigEntry[]>(
      `/trainers/me/clients/${encodeURIComponent(clientId)}/habits/config`,
    );
  }

  async configureClientHabit(
    clientId: string,
    category: string,
    input: ConfigureHabitInput,
  ): Promise<Result<HabitConfigEntry, ApiError>> {
    return this.requestEnvelope<HabitConfigEntry>(
      `/trainers/me/clients/${encodeURIComponent(clientId)}/habits/${encodeURIComponent(
        category,
      )}/config`,
      { method: "PUT", body: input },
    );
  }

  async disableClientHabit(
    clientId: string,
    category: string,
  ): Promise<Result<{ category: string; disabled: true }, ApiError>> {
    return this.requestEnvelope<{ category: string; disabled: true }>(
      `/trainers/me/clients/${encodeURIComponent(clientId)}/habits/${encodeURIComponent(
        category,
      )}`,
      { method: "DELETE" },
    );
  }

  async getClientHabitCompletions(
    clientId: string,
    params?: { goalId?: string; window?: string },
  ): Promise<Result<HabitCompletion[], ApiError>> {
    return this.requestEnvelope<HabitCompletion[]>(
      `/trainers/me/clients/${encodeURIComponent(clientId)}/habit-completions`,
      { params },
    );
  }

  async createHabitCompletion(
    input: CreateHabitCompletionInput,
  ): Promise<Result<HabitCompletion, ApiError>> {
    return this.requestEnvelope<HabitCompletion>("/habit-completions", {
      method: "POST",
      body: input,
    });
  }

  async deleteHabitCompletion(
    input: DeleteHabitCompletionInput,
  ): Promise<Result<{ deleted: boolean }, ApiError>> {
    return this.requestEnvelope<{ deleted: boolean }>("/habit-completions", {
      method: "DELETE",
      params: input,
    });
  }

  async useFreezeToken(
    streakId: string,
    mode: "retroactive" | "skip" = "retroactive",
  ): Promise<Result<Streak, ApiError>> {
    return this.requestEnvelope<Streak>(
      `/users/me/streaks/${streakId}/use-token`,
      // The backend defaults an omitted body to "retroactive"; only send the
      // body for a proactive "skip this week" so the existing retroactive
      // callers stay byte-identical.
      mode === "skip"
        ? { method: "POST", body: { mode: "skip" } }
        : { method: "POST" },
    );
  }

  async getMeasurements(
    params?: PaginationParams,
  ): Promise<Result<ApiMeasurement[], ApiError>> {
    return this.requestEnvelope<ApiMeasurement[]>("/measurements", { params });
  }

  async logMeasurement(
    input: LogMeasurementInput,
  ): Promise<Result<ApiMeasurement, ApiError>> {
    return this.requestEnvelope<ApiMeasurement>("/measurements", {
      method: "POST",
      body: input,
    });
  }

  // -- Sleep quick-log (20-sleep-quicklog) --

  async logSleep(input: LogSleepInput): Promise<Result<ApiSleep, ApiError>> {
    return this.requestEnvelope<ApiSleep>("/health/sleep", {
      method: "POST",
      body: input,
    });
  }

  /**
   * `GET /health/sleep` returns `{ sleep }`, NOT the standard `{ data }`
   * envelope — `requestEnvelope` can't be reused here (it always unwraps
   * `.data`). Request the raw body and pluck `.sleep` directly, mirroring
   * `getWorkouts`'s raw-envelope pattern above.
   */
  async getSleepToday(
    date: string,
  ): Promise<Result<ApiSleep | null, ApiError>> {
    const result = await this.request<{ sleep: ApiSleep | null }>(
      "/health/sleep",
      { params: { date } },
    );
    if (!result.ok) return result;
    return ok(result.value.sleep);
  }

  async logClientWeight(
    clientId: string,
    input: LogMeasurementInput,
  ): Promise<Result<ApiMeasurement, ApiError>> {
    return this.requestEnvelope<ApiMeasurement>(
      `/trainers/me/clients/${clientId}/measurements`,
      { method: "POST", body: input },
    );
  }

  async getClientBodyTrend(
    clientId: string,
    window?: string,
  ): Promise<Result<BodyTrendPoint[], ApiError>> {
    return this.requestEnvelope<BodyTrendPoint[]>(
      `/clients/${clientId}/body-trend`,
      { params: window ? { window } : undefined },
    );
  }

  async getClientActiveProgramme(
    clientId: string,
  ): Promise<Result<ActiveProgramme | null, ApiError>> {
    return this.requestEnvelope<ActiveProgramme | null>(
      `/trainers/me/clients/${clientId}/active-programme`,
    );
  }

  async getClientDetail(
    clientId: string,
  ): Promise<Result<ClientDetail, ApiError>> {
    return this.requestEnvelope<ClientDetail>(
      `/trainers/me/clients/${clientId}`,
      { params: langParam() },
    );
  }

  async getGoalTypes(): Promise<Result<GoalType[], ApiError>> {
    return this.requestEnvelope<GoalType[]>("/goal-types");
  }

  async generateClientAiSummary(
    clientId: string,
    manual: boolean,
  ): Promise<Result<AiSummaryModule, ApiError>> {
    return this.requestEnvelope<AiSummaryModule>(
      `/trainers/me/clients/${clientId}/ai-summary`,
      { method: "POST", body: { manual } },
    );
  }

  async assignClientGoal(
    clientId: string,
    input: AssignClientGoalInput,
  ): Promise<Result<ApiGoal, GoalApiError>> {
    return this.requestGoalWrite<ApiGoal>(
      `/trainers/me/clients/${clientId}/goals`,
      { method: "POST", body: input },
    );
  }

  async updateClientGoal(
    clientId: string,
    goalId: string,
    input: UpdateClientGoalInput,
  ): Promise<Result<ApiGoal, GoalApiError>> {
    return this.requestGoalWrite<ApiGoal>(
      `/trainers/me/clients/${clientId}/goals/${goalId}`,
      { method: "PUT", body: input },
    );
  }

  async createClientNote(
    clientId: string,
    input: CreateClientNoteInput,
  ): Promise<Result<ClientDetailNote, ApiError>> {
    return this.requestEnvelope<ClientDetailNote>(
      `/trainers/me/clients/${clientId}/notes`,
      { method: "POST", body: input },
    );
  }

  async updateClientNote(
    clientId: string,
    noteId: string,
    input: UpdateClientNoteInput,
  ): Promise<Result<ClientDetailNote, ApiError>> {
    return this.requestEnvelope<ClientDetailNote>(
      `/trainers/me/clients/${clientId}/notes/${noteId}`,
      { method: "PUT", body: input },
    );
  }

  async deleteClientNote(
    clientId: string,
    noteId: string,
  ): Promise<Result<{ deleted: true }, ApiError>> {
    return this.requestEnvelope<{ deleted: true }>(
      `/trainers/me/clients/${clientId}/notes/${noteId}`,
      { method: "DELETE" },
    );
  }

  async sendClientBrief(
    clientId: string,
    input: SendClientBriefInput,
  ): Promise<Result<SentClientBrief, ApiError>> {
    return this.requestEnvelope<SentClientBrief>(
      `/trainers/me/clients/${clientId}/brief`,
      { method: "POST", body: input },
    );
  }

  async setClientNutritionTarget(
    clientId: string,
    input: SetTargetsInput,
  ): Promise<Result<NutritionTarget, ApiError>> {
    return this.requestEnvelope<NutritionTarget>(
      `/trainers/me/clients/${clientId}/nutrition/target`,
      { method: "PUT", body: input },
    );
  }

  /**
   * Shared write path for the coach on-behalf goal endpoints, which can fail
   * with a flat domain-coded body (`{ code, message }`, e.g. 403
   * `not_assigner`) instead of the usual `{ data }` envelope. Mirrors
   * `requestProgramWrite`: the success body is `{ data: T }`; a non-2xx (or
   * unexpected shape) maps through `mapHttpErrorToApiError` and — when a
   * string `code` is present — stamps it onto `GoalApiError.goalCode`.
   */
  private async requestGoalWrite<T>(
    path: string,
    options: RequestOptions,
  ): Promise<Result<T, GoalApiError>> {
    const result = await this.requestRaw<
      { data: T } | { code: string; message: string }
    >(path, options);
    if (!result.ok) {
      return fail<GoalApiError>(result.error);
    }
    const { status, json } = result.value;
    if (status >= 200 && status < 300 && json !== null && "data" in json) {
      return ok(json.data);
    }
    const code =
      json !== null && "code" in json && typeof json.code === "string"
        ? (json.code as GoalApiError["goalCode"])
        : undefined;
    const message =
      json !== null && "message" in json && typeof json.message === "string"
        ? json.message
        : t("common:api.failed");
    const base = mapHttpErrorToApiError(status, message, json);
    return fail<GoalApiError>(
      code !== undefined ? { ...base, goalCode: code } : base,
    );
  }

  // -- Trainers / Coach You (10-trainer-features) --
  //
  // GET overview + GET invitations are single `{ data }` envelopes (camelCase
  // == domain shape, passthrough). The old invite-by-email POST is retired
  // (410 Gone server-side) and has no client method.

  async getCoachOverview(): Promise<Result<CoachOverview, ApiError>> {
    return this.requestEnvelope<CoachOverview>("/trainers/me/overview");
  }

  async getTrainerClients(): Promise<Result<TrainerClient[], ApiError>> {
    return this.requestEnvelope<TrainerClient[]>("/trainers/me/clients");
  }

  async removeClient(
    clientId: string,
  ): Promise<Result<{ ended: true }, ApiError>> {
    return this.requestEnvelope<{ ended: true }>(
      `/trainers/me/clients/${clientId}`,
      { method: "DELETE" },
    );
  }

  async getInvitations(): Promise<Result<TrainerInvitation[], ApiError>> {
    return this.requestEnvelope<TrainerInvitation[]>(
      "/trainers/me/invitations",
    );
  }

  async cancelInvitation(
    id: string,
  ): Promise<Result<{ success: true }, ApiError>> {
    return this.requestEnvelope<{ success: true }>(
      `/trainers/me/invitations/${id}`,
      { method: "DELETE" },
    );
  }

  // -- Trainer invite-code / QR (Coach Mode Phase 8 — 10-trainer-features) --

  async createTrainerInviteCode(): Promise<
    Result<TrainerInviteCode, ApiError>
  > {
    // Plain `{ data }` envelope — no domain-coded error body beyond the
    // generic 403 (non-trainer) / 402 (client-seat cap) paths, both of
    // which `requestEnvelope` → `mapHttpErrorToApiError` already handle
    // (402 → `entitlement_denied` with the `entitlement` payload attached).
    return this.requestEnvelope<TrainerInviteCode>(
      "/trainers/me/invite-codes",
      { method: "POST" },
    );
  }

  async acceptTrainerInviteCode(
    code: string,
    consent: boolean,
    consentVersion: string,
    areas?: SharingAreas,
  ): Promise<Result<AcceptInviteCodeResult, AcceptInviteCodeApiError>> {
    // `requestRaw` special-case (as for goal writes): success is
    // `{ data: AcceptInviteCodeResult }`; a domain failure is a flat
    // `{ code, message }` body the adapter stamps onto `acceptCode`.
    // 28-coach-data-sharing-consent: `consent`/`consentVersion` are REQUIRED
    // by the backend on this call (400 `consent_required` otherwise) — the
    // caller (`AcceptInviteContainer`, via `<DataSharingConsentSheet>`) has
    // already gated this on the affirmative checkbox before invoking it.
    const result = await this.requestRaw<
      { data: AcceptInviteCodeResult } | { code: string; message: string }
    >("/trainers/accept-invite-code", {
      method: "POST",
      // PER-212: the C11j area ticks (an older backend ignores them).
      body: areas
        ? { code, consent, consentVersion, areas }
        : { code, consent, consentVersion },
    });
    if (!result.ok) {
      return fail<AcceptInviteCodeApiError>(result.error);
    }
    const { status, json } = result.value;
    if (status >= 200 && status < 300 && json !== null && "data" in json) {
      return ok(json.data);
    }
    const domainCode =
      json !== null && "code" in json && typeof json.code === "string"
        ? (json.code as AcceptInviteCodeErrorCode)
        : undefined;
    const message =
      json !== null && "message" in json && typeof json.message === "string"
        ? json.message
        : t("common:api.inviteAccept");
    const base = mapHttpErrorToApiError(status, message, json);
    return fail<AcceptInviteCodeApiError>(
      domainCode !== undefined ? { ...base, acceptCode: domainCode } : base,
    );
  }

  async respondToClientRelationship(
    relationshipId: string,
    action: RelationshipResponseAction,
  ): Promise<Result<RespondToClientRequestResult, ApiError>> {
    // Plain `{ data }` envelope — 403 (non-trainer) / 404 (not found) / 402
    // (accept-at-cap) are all generic `ApiError` paths, no domain code to
    // stamp (unlike `acceptTrainerInviteCode`).
    return this.requestEnvelope<RespondToClientRequestResult>(
      `/trainers/me/relationships/${relationshipId}/respond`,
      { method: "POST", body: { action } },
    );
  }

  // -- Nutrition / Fuel (M9 — 13-nutrition-tracking) --
  //
  // All single `{ data }` envelopes; camelCase wire == domain shape so the
  // adapter passes payloads straight through (no field mapping).

  async getFuelToday(date: string): Promise<Result<FuelToday, ApiError>> {
    return this.requestEnvelope<FuelToday>("/nutrition/today", {
      params: { date },
    });
  }

  async getNutritionEntries(
    date: string,
  ): Promise<Result<NutritionEntry[], ApiError>> {
    return this.requestEnvelope<NutritionEntry[]>("/nutrition/entries", {
      params: { date },
    });
  }

  async getNutritionTarget(): Promise<
    Result<NutritionTarget | null, ApiError>
  > {
    return this.requestEnvelope<NutritionTarget | null>("/nutrition/targets");
  }

  async getWaterToday(date: string): Promise<Result<WaterToday, ApiError>> {
    return this.requestEnvelope<WaterToday>("/nutrition/water/today", {
      params: { date },
    });
  }

  async getRecipes(): Promise<Result<Recipe[], ApiError>> {
    return this.requestEnvelope<Recipe[]>("/recipes");
  }

  async getRecipe(id: string): Promise<Result<Recipe, ApiError>> {
    return this.requestEnvelope<Recipe>(`/recipes/${id}`);
  }

  async getMeals(): Promise<Result<Meal[], ApiError>> {
    return this.requestEnvelope<Meal[]>("/meals");
  }

  async searchFoods(query: string): Promise<Result<Food[], ApiError>> {
    return this.requestEnvelope<Food[]>("/foods", { params: { query } });
  }

  async resolveBarcode(code: string): Promise<Result<Food, ApiError>> {
    return this.requestEnvelope<Food>("/nutrition/barcode/resolve", {
      method: "POST",
      body: { code },
    });
  }

  async logEntry(
    input: LogEntryInput,
  ): Promise<Result<NutritionEntry, ApiError>> {
    return this.requestEnvelope<NutritionEntry>("/nutrition/entries", {
      method: "POST",
      body: input,
    });
  }

  async editEntry(
    id: string,
    input: EditEntryInput,
  ): Promise<Result<NutritionEntry, ApiError>> {
    return this.requestEnvelope<NutritionEntry>(`/nutrition/entries/${id}`, {
      method: "PUT",
      body: input,
    });
  }

  async deleteEntry(id: string): Promise<Result<void, ApiError>> {
    return this.requestEnvelope<void>(`/nutrition/entries/${id}`, {
      method: "DELETE",
    });
  }

  async setTargets(
    input: SetTargetsInput,
  ): Promise<Result<NutritionTarget, ApiError>> {
    return this.requestEnvelope<NutritionTarget>("/nutrition/targets", {
      method: "PUT",
      body: input,
    });
  }

  async setWater(
    date: string,
    cups: number,
  ): Promise<Result<WaterToday, ApiError>> {
    // Absolute `{ cups }` set — the authoritative, idempotently-replayable
    // path (BACKEND_BRIEF § 4). Never a delta.
    return this.requestEnvelope<WaterToday>("/nutrition/water/today", {
      method: "PATCH",
      body: { date, cups },
    });
  }

  async createFood(input: CreateFoodInput): Promise<Result<Food, ApiError>> {
    return this.requestEnvelope<Food>("/foods", {
      method: "POST",
      body: input,
    });
  }

  async createRecipe(
    input: CreateRecipeInput,
  ): Promise<Result<Recipe, ApiError>> {
    return this.requestEnvelope<Recipe>("/recipes", {
      method: "POST",
      body: input,
    });
  }

  async importRecipeUrl(
    url: string,
  ): Promise<Result<ImportedRecipe, ApiError>> {
    return this.requestEnvelope<ImportedRecipe>("/recipes/import", {
      method: "POST",
      body: { url },
    });
  }

  async createMeal(input: CreateMealInput): Promise<Result<Meal, ApiError>> {
    return this.requestEnvelope<Meal>("/meals", {
      method: "POST",
      body: input,
    });
  }

  // -- M9.5 Tier B: AI photo / free-text food estimation --
  //
  // Single `{ data }` envelopes, camelCase == domain shape (passthrough).
  // Online-only — never routed through the sync-queue worker. 402/422/503
  // surface through the normal `requestEnvelope` → `mapHttpErrorToApiError`
  // path (402 → `entitlement_denied`; 422/503 → `server` code, distinguished
  // by `status`, matching `importRecipeUrl`'s established pattern).

  async estimateFromPhoto(
    input: EstimateFromPhotoInput,
  ): Promise<Result<AiEstimate, ApiError>> {
    return this.requestEnvelope<AiEstimate>("/nutrition/ai/estimate", {
      method: "POST",
      body: input,
    });
  }

  async estimateFromText(
    input: EstimateFromTextInput,
  ): Promise<Result<AiEstimate, ApiError>> {
    return this.requestEnvelope<AiEstimate>("/nutrition/ai/estimate-text", {
      method: "POST",
      body: input,
    });
  }

  // -- Recipes AI (PR3): snap-photo extraction + AI ingredient resolve --
  //
  // Single `{ data }` envelopes, camelCase == domain shape (passthrough).
  // Online-only — never routed through the sync-queue worker. 402/422/429/503
  // surface through the normal `requestEnvelope` → `mapHttpErrorToApiError`
  // path (402 → `entitlement_denied`; the rest → `server` code, distinguished
  // by `status`, matching `estimateFromPhoto`'s established pattern).

  async extractRecipeFromPhoto(
    input: ExtractRecipePhotoInput,
  ): Promise<Result<ExtractedRecipe, ApiError>> {
    return this.requestEnvelope<ExtractedRecipe>(
      "/nutrition/ai/extract-recipe",
      { method: "POST", body: input },
    );
  }

  async resolveIngredient(
    input: ResolveIngredientInput,
  ): Promise<Result<Food, ApiError>> {
    return this.requestEnvelope<Food>("/nutrition/ai/resolve-ingredient", {
      method: "POST",
      body: input,
    });
  }

  async estimateRecipe(
    input: EstimateRecipeInput,
  ): Promise<Result<EstimatedRecipeMacros, ApiError>> {
    return this.requestEnvelope<EstimatedRecipeMacros>(
      "/nutrition/ai/estimate-recipe",
      { method: "POST", body: input },
    );
  }

  // -- Mealprint (spec-26 Phase 0/1) --
  //
  // Single `{ data }` envelopes, camelCase == domain shape (passthrough). The
  // preferences pair is unauthenticated-by-entitlement and cheap; `suggestMeals`
  // is the paid, model-backed one and gets the full route window.

  async getMealprintPreferences(): Promise<
    Result<MealprintPreferences, ApiError>
  > {
    return this.requestEnvelope<MealprintPreferences>("/nutrition/preferences");
  }

  async setMealprintPreferences(
    input: SetMealprintPreferencesInput,
  ): Promise<Result<MealprintPreferences, MealprintApiError>> {
    // NOT `requestEnvelope`: the 400 body is flat (`{ code, field, value,
    // message }`), and that path would reduce it to an empty-message
    // `{ code: "server" }` with the field lost. See `requestPreferenceWrite`.
    return this.requestPreferenceWrite<MealprintPreferences>(
      "/nutrition/preferences",
      { method: "PUT", body: input },
    );
  }

  async suggestMeals(
    input: MealSuggestInput,
  ): Promise<Result<MealSuggestResult, ApiError>> {
    return this.requestEnvelope<MealSuggestResult>(
      "/nutrition/ai/meal-suggest",
      {
        method: "POST",
        body: input,
        // The handler budgets itself against `ROUTE_TIMEOUT_MS` (29 s) and does
        // SIX sequential round trips before the model call — auth, entries,
        // targets, preferences, then four candidate queries — so the worst-case
        // successful response lands well after a default client timeout. Giving
        // up earlier than the server does is the expensive failure here: a usage
        // row is written for every inference that reached the provider, so an
        // abandoned request still costs the user one of their 20 daily
        // suggestions. Matches `previewLoadout` / `scanEquipment`.
        timeoutMs: 30_000,
      },
    );
  }

  // -- Mealprint day plans (spec-26 Phase 2) --

  async generatePlan(
    input: PlanGenerateInput,
  ): Promise<Result<PlanGenerateResult, ApiError>> {
    return this.requestEnvelope<PlanGenerateResult>(
      "/nutrition/ai/plan-generate",
      {
        method: "POST",
        body: input,
        // Same budget reasoning as `suggestMeals`: the handler runs several
        // sequential reads before the model call and gives itself up to
        // `ROUTE_TIMEOUT_MS` (29s). Giving up sooner client-side abandons an
        // inference that still costs one of the day's 5 plan-generates.
        timeoutMs: 30_000,
      },
    );
  }

  async swapPlanMeal(
    input: PlanSwapInput,
  ): Promise<Result<PlanSwapResult, ApiError>> {
    return this.requestEnvelope<PlanSwapResult>(
      "/nutrition/ai/plan-meal-swap",
      { method: "POST", body: input, timeoutMs: 30_000 },
    );
  }

  async acceptPlan(
    input: PlanAcceptInput,
  ): Promise<Result<MealPlan, MealPlanApiError>> {
    return this.requestPlan<MealPlan>("/nutrition/plans", {
      method: "POST",
      body: input,
    });
  }

  async getActivePlan(
    date: string,
  ): Promise<Result<MealPlan | null, ApiError>> {
    return this.requestEnvelope<MealPlan | null>("/nutrition/plans/active", {
      params: { date },
    });
  }

  async getPlan(id: string): Promise<Result<MealPlan, MealPlanApiError>> {
    return this.requestPlan<MealPlan>(`/nutrition/plans/${id}`);
  }

  async patchPlan(
    id: string,
    input: PlanPatchInput,
  ): Promise<Result<MealPlan, MealPlanApiError>> {
    return this.requestPlan<MealPlan>(`/nutrition/plans/${id}`, {
      method: "PATCH",
      body: input,
    });
  }

  async deletePlan(id: string): Promise<Result<{ deleted: true }, ApiError>> {
    return this.requestEnvelope<{ deleted: true }>(`/nutrition/plans/${id}`, {
      method: "DELETE",
    });
  }

  async replacePlanMeal(
    planId: string,
    mealId: string,
    input: PlanReplaceInput,
  ): Promise<Result<MealPlan, MealPlanApiError>> {
    return this.requestPlan<MealPlan>(
      `/nutrition/plans/${planId}/meals/${mealId}/replace`,
      { method: "POST", body: input },
    );
  }

  async logPlanMeal(
    planId: string,
    mealId: string,
  ): Promise<Result<PlanMealLogResult, ApiError>> {
    return this.requestEnvelope<PlanMealLogResult>(
      `/nutrition/plans/${planId}/meals/${mealId}/log`,
      { method: "POST" },
    );
  }

  async getShoppingList(
    planId: string,
  ): Promise<Result<ShoppingList, ApiError>> {
    const result = await this.requestEnvelope<ShoppingList>(
      `/nutrition/plans/${planId}/shopping`,
    );
    return result.ok ? ok(parseShoppingList(result.value)) : result;
  }

  async getUserMeals(): Promise<Result<UserMealsResponse, ApiError>> {
    return this.requestEnvelope<UserMealsResponse>("/nutrition/user-meals");
  }

  // PER-133 list meal plans (Design D).
  async getNutritionPlans(
    since?: string | null,
  ): Promise<Result<NutritionPlansResponse, ApiError>> {
    const query = since ? `?since=${encodeURIComponent(since)}` : "";
    return this.requestEnvelope<NutritionPlansResponse>(
      `/nutrition/meal-plans${query}`,
    );
  }

  async getPlansShoppingList(): Promise<Result<PlansShoppingList, ApiError>> {
    return this.requestEnvelope<PlansShoppingList>("/nutrition/shopping-list");
  }

  // -- Client side of the coach↔client handshake (10-trainer-features) --
  async getClientRelationships(
    status?: ClientRelationshipStatus,
  ): Promise<Result<ClientTrainerRelationship[], ApiError>> {
    return this.requestEnvelope<ClientTrainerRelationship[]>(
      "/clients/me/relationships",
      { params: status ? { status } : undefined },
    );
  }

  async respondToRelationship(
    relationshipId: string,
    action: RelationshipResponseAction,
    consent?: boolean,
    consentVersion?: string,
    areas?: SharingAreas,
  ): Promise<Result<RelationshipResponseResult, ApiError>> {
    // 28-coach-data-sharing-consent: consent/consentVersion only matter (and
    // are only sent) on "accept" — the backend 400s consent_required if
    // they're missing there; "decline" needs neither. PER-239 PR 2: the
    // areas ride along on accept when given.
    return this.requestEnvelope<RelationshipResponseResult>(
      `/clients/me/relationships/${relationshipId}/respond`,
      {
        method: "POST",
        body:
          action === "accept"
            ? {
                action,
                consent,
                consentVersion,
                ...(areas ? { areas: { ...areas } } : {}),
              }
            : { action },
      },
    );
  }

  async leaveCoach(
    relationshipId: string,
  ): Promise<Result<{ ended: true }, ApiError>> {
    return this.requestEnvelope<{ ended: true }>(
      `/clients/me/relationships/${relationshipId}`,
      { method: "DELETE" },
    );
  }

  // -- PER-126 (APP-A3): athlete coaching reads --

  async getMyCoaching(): Promise<Result<MyCoaching, ApiError>> {
    return this.requestEnvelope<MyCoaching>("/users/me/coaching");
  }

  // -- PER-130 (APP-C2): the athlete's coach forms --

  async getMyFormRequests(): Promise<Result<AthleteFormRequests, ApiError>> {
    return this.requestEnvelope<AthleteFormRequests>("/users/me/form-requests");
  }

  async submitFormResponse(
    requestId: string,
    answers: Record<string, unknown>,
    idempotencyKey: string,
    prefilled: readonly string[] = [],
  ): Promise<Result<FormResponseSubmit, ApiError>> {
    return this.requestRaw<unknown>(
      `/users/me/form-requests/${encodeURIComponent(requestId)}/response`,
      {
        method: "POST",
        body: prefilled.length > 0 ? { answers, prefilled } : { answers },
        idempotencyKey,
        timeoutMs: 20_000,
      },
    );
  }

  async createFormAnswerUpload(
    bytes: number,
    idempotencyKey: string,
  ): Promise<Result<FormAnswerUpload, ApiError>> {
    return this.requestEnvelope<FormAnswerUpload>("/users/me/media/uploads", {
      method: "POST",
      body: { purpose: "form_answer", contentType: "image/jpeg", bytes },
      idempotencyKey,
      timeoutMs: 20_000,
    });
  }

  /**
   * PUT straight to the private bucket. No auth header: the presigned link
   * is the credential, and its signature pins the key, type and size.
   */
  async putPresignedUpload(
    upload: NonNullable<FormAnswerUpload["upload"]>,
    body: UploadFile,
  ): Promise<Result<void, ApiError>> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 120_000);
    try {
      const response = await fetch(upload.url, {
        method: upload.method,
        headers: upload.headers,
        body: uploadBody(body),
        signal: controller.signal,
      });
      if (!response.ok) {
        return fail(
          mapHttpErrorToApiError(response.status, response.statusText, null),
        );
      }
      return ok(undefined);
    } catch (err) {
      return fail({
        kind: "api",
        code: controller.signal.aborted ? "timeout" : "network",
        message: err instanceof Error ? err.message : t("common:api.network"),
      });
    } finally {
      clearTimeout(timer);
    }
  }

  async getInvitePreview(
    code: string,
  ): Promise<Result<InvitePreview, AcceptInviteCodeApiError>> {
    // Same flat `{ code, message }` error body as `acceptTrainerInviteCode`.
    const result = await this.requestRaw<
      { data: InvitePreview } | { code: string; message: string }
    >(`/invites/${encodeURIComponent(code)}/preview`);
    if (!result.ok) {
      return fail<AcceptInviteCodeApiError>(result.error);
    }
    const { status, json } = result.value;
    if (status >= 200 && status < 300 && json !== null && "data" in json) {
      return ok(json.data);
    }
    const domainCode =
      json !== null && "code" in json && typeof json.code === "string"
        ? (json.code as AcceptInviteCodeErrorCode)
        : undefined;
    const message =
      json !== null && "message" in json && typeof json.message === "string"
        ? json.message
        : t("common:api.inviteLoad");
    const base = mapHttpErrorToApiError(status, message, json);
    return fail<AcceptInviteCodeApiError>(
      domainCode !== undefined ? { ...base, acceptCode: domainCode } : base,
    );
  }

  // -- Programs (19-programs, Phase 9 mobile — coach F1) --
  //
  // GET list/detail are plain `{ data }` envelopes. The write endpoints
  // (create/update/delete/assign/unassign-workout) can fail with a domain
  // `{ code, message }` body (409/422/403) — those go through `requestRaw`
  // so the adapter can stamp `code` onto `ProgramApiError.programCode`,
  // mirroring the goal writes.

  async listPrograms(): Promise<Result<ProgramSummary[], ApiError>> {
    return this.requestEnvelope<ProgramSummary[]>("/trainers/me/programs");
  }

  async getProgram(id: string): Promise<Result<ProgramDetail, ApiError>> {
    return this.requestEnvelope<ProgramDetail>(`/trainers/me/programs/${id}`);
  }

  async getAthleteProgram(
    id: string,
  ): Promise<Result<AthleteProgramDetail, ApiError>> {
    return this.requestEnvelope<AthleteProgramDetail>(`/programs/${id}`);
  }

  async createProgram(
    input: CreateProgramInput,
  ): Promise<Result<ProgramDetail, ProgramApiError>> {
    return this.requestProgramWrite<ProgramDetail>("/trainers/me/programs", {
      method: "POST",
      body: input,
    });
  }

  async updateProgram(
    id: string,
    input: UpdateProgramInput,
  ): Promise<Result<ProgramDetail, ProgramApiError>> {
    return this.requestProgramWrite<ProgramDetail>(
      `/trainers/me/programs/${id}`,
      { method: "PUT", body: input },
    );
  }

  async deleteProgram(
    id: string,
  ): Promise<Result<{ deleted: true }, ProgramApiError>> {
    return this.requestProgramWrite<{ deleted: true }>(
      `/trainers/me/programs/${id}`,
      { method: "DELETE" },
    );
  }

  async assignProgram(
    programId: string,
    input: AssignProgramInput,
  ): Promise<Result<ProgramAssignmentRow, ProgramApiError>> {
    return this.requestProgramWrite<ProgramAssignmentRow>(
      `/trainers/me/programs/${programId}/assign`,
      { method: "POST", body: input },
    );
  }

  async assignProgramToMe(
    input: AssignProgramToMeInput,
  ): Promise<Result<ProgramAssignmentRow, ProgramApiError>> {
    return this.requestProgramWrite<ProgramAssignmentRow>(
      "/users/me/program-assignments",
      { method: "POST", body: input },
    );
  }

  async unassignProgram(
    programId: string,
    assignmentId: string,
  ): Promise<Result<{ unassigned: true }, ApiError>> {
    return this.requestEnvelope<{ unassigned: true }>(
      `/trainers/me/programs/${programId}/assignments/${assignmentId}`,
      { method: "DELETE" },
    );
  }

  async assignWorkout(
    clientId: string,
    input: AssignWorkoutInput,
  ): Promise<Result<WorkoutAssignmentRow, ProgramApiError>> {
    return this.requestProgramWrite<WorkoutAssignmentRow>(
      `/trainers/me/clients/${clientId}/workout-assignments`,
      { method: "POST", body: input },
    );
  }

  async unassignWorkout(
    clientId: string,
    assignmentId: string,
  ): Promise<Result<{ deleted: true }, ProgramApiError>> {
    return this.requestProgramWrite<{ deleted: true }>(
      `/trainers/me/clients/${clientId}/workout-assignments/${assignmentId}`,
      { method: "DELETE" },
    );
  }

  async getClientWorkoutAssignments(
    clientId: string,
  ): Promise<Result<CoachClientAssignment[], ApiError>> {
    // The endpoint wraps the list under `{ data: { assignments } }`.
    const result = await this.requestEnvelope<{
      assignments: CoachClientAssignment[];
    }>(`/trainers/me/clients/${clientId}/workout-assignments`);
    if (!result.ok) return result;
    return ok(result.value.assignments);
  }

  async swapClientWorkoutAssignment(
    clientId: string,
    assignmentId: string,
    input: SwapWorkoutInput,
  ): Promise<Result<WorkoutAssignmentRow, ProgramApiError>> {
    return this.requestProgramWrite<WorkoutAssignmentRow>(
      `/trainers/me/clients/${clientId}/workout-assignments/${assignmentId}`,
      { method: "PATCH", body: input },
    );
  }

  async getClientSingleWorkouts(
    clientId: string,
  ): Promise<Result<CoachClientAssignment[], ApiError>> {
    const result = await this.requestEnvelope<{
      assignments: CoachClientAssignment[];
    }>(`/trainers/me/clients/${clientId}/workout-assignments?scope=single`);
    if (!result.ok) return result;
    return ok(result.value.assignments);
  }

  // ─── Loadout (spec-21) ───────────────────────────────────────────────────
  //
  // Single `{ data }` envelopes, camelCase on the wire == the domain shape, so
  // every one of these is a passthrough with no mapper. That is deliberate on the
  // backend's side (the Loadout handlers were written camelCase-out precisely so
  // the review step could round-trip a preview row back into the save call
  // byte-for-byte) — do NOT add a snake_case mapper here on the assumption that
  // the rest of the API's convention applies.
  //
  // ALL ONLINE-DIRECT, never the sync queue. See the ApiPort docstring for why
  // the model-backed calls and the cheap writes both qualify.
  //
  // 402/422/429/503 surface through `requestEnvelope` → `mapHttpErrorToApiError`
  // (402 → `entitlement_denied` with the structured payload; the rest → `server`,
  // distinguished by `status`), matching `estimateFromPhoto`'s pattern.

  async getSavedGyms(): Promise<Result<SavedGym[], LoadoutApiError>> {
    return this.requestLoadout<SavedGym[]>("/saved-gyms");
  }

  async createSavedGym(
    input: SavedGymInput,
  ): Promise<Result<SavedGym, LoadoutApiError>> {
    return this.requestLoadout<SavedGym>("/saved-gyms", {
      method: "POST",
      body: input,
    });
  }

  async updateSavedGym(
    id: string,
    input: Partial<SavedGymInput>,
  ): Promise<Result<SavedGym, LoadoutApiError>> {
    return this.requestLoadout<SavedGym>(`/saved-gyms/${id}`, {
      method: "PATCH",
      body: input,
    });
  }

  async deleteSavedGym(id: string): Promise<Result<void, LoadoutApiError>> {
    const result = await this.requestLoadout<unknown>(`/saved-gyms/${id}`, {
      method: "DELETE",
    });
    if (!result.ok) return result;
    return ok(undefined);
  }

  async previewLoadout(
    workoutId: string,
    input: LoadoutPreviewInput,
  ): Promise<Result<LoadoutPreview, LoadoutApiError>> {
    return this.requestLoadout<LoadoutPreview>(
      `/workouts/${workoutId}/loadout/preview`,
      {
        method: "POST",
        params: langParam(),
        body: input,
        // The preview makes a Bedrock call (E2: 2.6 s p50, 3.8 s max) and
        // `createWithRetry` can spend 24 s of the route's 29 s budget on the retry
        // path. A shorter client timeout would abandon a request the server is
        // still paying for — and the usage row is written for every inference that
        // reached the provider, so the user would lose one of their daily
        // adaptations to a client-side give-up.
        timeoutMs: 30_000,
      },
    );
  }

  async createWorkoutVariation(
    parentWorkoutId: string,
    input: CreateLoadoutVariationInput,
  ): Promise<Result<WorkoutVariationSummary, LoadoutApiError>> {
    return this.requestLoadout<WorkoutVariationSummary>(
      `/workouts/${parentWorkoutId}/variations`,
      { method: "POST", params: langParam(), body: input },
    );
  }

  async replaceWorkoutVariation(
    parentWorkoutId: string,
    variationId: string,
    input: CreateLoadoutVariationInput,
  ): Promise<Result<WorkoutVariationSummary, LoadoutApiError>> {
    return this.requestLoadout<WorkoutVariationSummary>(
      `/workouts/${parentWorkoutId}/variations/${variationId}`,
      { method: "PUT", body: input },
    );
  }

  async getWorkoutVariations(
    parentWorkoutId: string,
  ): Promise<Result<WorkoutVariationSummary[], LoadoutApiError>> {
    return this.requestLoadout<WorkoutVariationSummary[]>(
      `/workouts/${parentWorkoutId}/variations`,
    );
  }

  async getExerciseSubstitutes(
    query: SubstitutesQuery,
  ): Promise<Result<SubstitutesResult, LoadoutApiError>> {
    const params: Record<string, string | number | string[]> = {
      forExerciseId: query.forExerciseId,
    };
    // OMITTED, not sent empty. The endpoint treats an absent `equipment` as "no
    // kit known" (empty `best`, everything in `others`), which is the standalone
    // in-session swap's case. Sending `equipment: []` instead would be a request
    // for containment against nothing — the same outcome by accident rather than
    // by contract, and it would break if the backend ever validated non-empty.
    if (query.equipment && query.equipment.length > 0) {
      params.equipment = [...query.equipment];
    }
    if (query.limit != null) params.limit = query.limit;
    if (query.search?.trim()) params.search = query.search.trim();
    Object.assign(params, langParam());

    return this.requestLoadout<SubstitutesResult>("/exercises/substitutes", {
      params,
    });
  }

  async scanEquipment(
    input: EquipmentScanInput,
  ): Promise<Result<EquipmentScanDraft, LoadoutApiError>> {
    return this.requestLoadout<EquipmentScanDraft>("/ai/equipment-scan", {
      method: "POST",
      body: input,
      // The scan is the slowest call in the app: E1 measured Opus at mean 10.1 s /
      // max 12.27 s on easy photos, and the server gives it ONE ~20 s attempt
      // (T-E1.6) inside the route's 29 s budget. Anything shorter here would
      // abandon scans the server is about to answer — and at $0.0272 a scan, on a
      // 6/day ceiling, an abandoned request is the most expensive kind of failure
      // in the feature.
      timeoutMs: 30_000,
    });
  }

  /**
   * Shared write path for the programs endpoints that can fail with a flat
   * domain-coded body (`{ code, message }`) instead of the usual `{ data }`
   * envelope. Same `requestRaw` special-case as the goal writes: the
   * success body is `{ data: T }`; a non-2xx (or unexpected shape) response
   * maps through `mapHttpErrorToApiError` and — when a string `code` is
   * present on the body — stamps it onto `ProgramApiError.programCode` so
   * callers can branch without string-matching `message`.
   */
  private async requestProgramWrite<T>(
    path: string,
    options: RequestOptions,
  ): Promise<Result<T, ProgramApiError>> {
    const result = await this.requestRaw<
      { data: T } | { code: string; message: string }
    >(path, options);
    if (!result.ok) {
      return fail<ProgramApiError>(result.error);
    }
    const { status, json } = result.value;
    if (status >= 200 && status < 300 && json !== null && "data" in json) {
      return ok(json.data);
    }
    const code =
      json !== null && "code" in json && typeof json.code === "string"
        ? (json.code as ProgramApiError["programCode"])
        : undefined;
    const message =
      json !== null && "message" in json && typeof json.message === "string"
        ? json.message
        : t("common:api.failed");
    const base = mapHttpErrorToApiError(status, message, json);
    return fail<ProgramApiError>(
      code !== undefined ? { ...base, programCode: code } : base,
    );
  }

  /**
   * Like `request<T>` but returns the HTTP status + parsed JSON body on a
   * settled response (success OR error) so callers that need the structured
   * error body (e.g. the invite flow's `{ code }`) can read it. Only true
   * transport failures (network / abort) return `Result.err`.
   */
  private async requestRaw<T>(
    path: string,
    options: RequestOptions = {},
  ): Promise<Result<{ status: number; json: T | null }, ApiError>> {
    const { method = "GET", body, params, timeoutMs } = options;
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    // PER-130: honoured here too, as in `request()`.
    if (options.idempotencyKey !== undefined) {
      headers["Idempotency-Key"] = options.idempotencyKey;
    }
    // Per-request abort wiring, mirroring `request()`. Added for the Loadout
    // model-backed calls, which need the full API Gateway window AND the domain
    // `code` off the body — before this, `timeoutMs` was silently dropped here, so
    // routing those calls through the raw path to keep their error codes would have
    // quietly cost them their timeouts. Only allocated when a caller opts in, so
    // every existing `requestRaw` consumer is unaffected.
    const controller = timeoutMs != null ? new AbortController() : null;
    const timeoutHandle =
      controller != null
        ? setTimeout(() => controller.abort(), timeoutMs)
        : null;
    try {
      // Read inside the armed window, same reasoning as `request()`.
      if (this.tokenProvider) {
        const token = await withDeadline(this.tokenProvider(), timeoutMs);
        if (token === TIMED_OUT) {
          return fail({
            kind: "api",
            code: "timeout",
            message: t("common:api.timedOut", { milliseconds: timeoutMs }),
          });
        }
        if (token) headers["Authorization"] = `Bearer ${token}`;
      }

      const response = await this.limiter.run(
        () =>
          this.requestLog.track(method, path, () =>
            fetch(this.buildUrl(path, params), {
              method,
              headers,
              body: body ? JSON.stringify(body) : undefined,
              ...(controller ? { signal: controller.signal } : {}),
            }),
          ),
        controller?.signal,
      );
      const json = (await response.json().catch(() => null)) as T | null;
      return ok({ status: response.status, json });
    } catch (err) {
      const aborted = err instanceof Error && err.name === "AbortError";
      return fail({
        kind: "api",
        code: aborted ? "timeout" : "network",
        message: err instanceof Error ? err.message : t("common:api.network"),
      });
    } finally {
      if (timeoutHandle != null) clearTimeout(timeoutHandle);
    }
  }

  /**
   * Shared read/write path for the Loadout endpoints, which answer a flat
   * `{ code, message }` body on their domain 400s rather than the usual
   * `{ error }`.
   *
   * ⚠ **Without this they were unusable.** `requestEnvelope` →
   * `mapHttpErrorToApiError` keeps only `status` and reads the message from
   * `body.error`, so every Loadout 400 collapsed to an indistinguishable
   * `{ code: "server", status: 400 }` with an EMPTY message (RN's `statusText` is
   * `""`). That made `LoadoutPreviewErrorCode`, `CreateVariationErrorCode` and
   * `SavedGymErrorCode` dead types with no producer — and, concretely, the one
   * failure the port docstring warns about most (400 `EQUIPMENT_NOT_AVAILABLE` when
   * a deliberate pick is missing `isUserOverride`) arrived with nothing the
   * container could branch on, losing the user's whole reviewed adaptation to an
   * error it could not explain.
   *
   * Same shape as `requestProgramWrite` below; kept separate because the code union
   * is different and merging them would widen both.
   */
  private async requestLoadout<T>(
    path: string,
    options: RequestOptions = {},
  ): Promise<Result<T, LoadoutApiError>> {
    const result = await this.requestRaw<
      { data: T } | { code: string; message: string }
    >(path, options);
    if (!result.ok) return fail<LoadoutApiError>(result.error);

    const { status, json } = result.value;
    if (status >= 200 && status < 300 && json !== null && "data" in json) {
      return ok(json.data);
    }

    // MEMBERSHIP-CHECKED, not cast. An unchecked `as` made `LoadoutErrorCode`'s
    // stated guarantee untrue — it would happily hold any string the backend sent,
    // including `ENTITLEMENT_DENIED` off the 402 path, so a `switch` over the union
    // would have looked exhaustive while silently falling through.
    const loadoutCode = isLoadoutErrorCode(
      json !== null && "code" in json ? json.code : undefined,
    )
      ? (json as { code: LoadoutErrorCode }).code
      : undefined;
    // Prefer the handler's own `message`; `mapHttpErrorToApiError` would otherwise
    // fall back to `statusText`, which RN leaves empty.
    const message =
      json !== null && "message" in json && typeof json.message === "string"
        ? json.message
        : json !== null && "error" in json && typeof json.error === "string"
          ? json.error
          : t("common:api.failed");

    const base = mapHttpErrorToApiError(status, message, json);
    return fail<LoadoutApiError>(
      loadoutCode !== undefined ? { ...base, loadoutCode } : base,
    );
  }

  /**
   * Write path for `PUT /nutrition/preferences`, whose 400 answers a flat
   * `{ code: "INVALID_PREFERENCE", field, value, message }` body.
   *
   * Same defect and same fix as `requestLoadout`: `mapHttpErrorToApiError` reads
   * its message from `body.error` and falls back to `statusText`, which RN leaves
   * as `""` — so routing this through `requestEnvelope` produced a rejected save
   * with a blank message and no field, i.e. a silent failure on the screen where
   * a user enters allergen data. Kept separate from `requestLoadout` because the
   * carried field is different and merging them would widen both.
   */
  private async requestPreferenceWrite<T>(
    path: string,
    options: RequestOptions = {},
  ): Promise<Result<T, MealprintApiError>> {
    const result = await this.requestRaw<
      { data: T } | { code?: string; field?: string; message?: string }
    >(path, options);
    if (!result.ok) return fail<MealprintApiError>(result.error);

    const { status, json } = result.value;
    if (status >= 200 && status < 300 && json !== null && "data" in json) {
      return ok(json.data);
    }

    // Prefer the handler's own `message`, then the `{ error }` envelope the
    // generic Elysia error path uses, and only then a literal — never
    // `statusText`, which is the empty string on this platform.
    const message =
      json !== null && "message" in json && typeof json.message === "string"
        ? json.message
        : json !== null && "error" in json && typeof json.error === "string"
          ? (json.error as string)
          : t("common:api.preferencesSave");
    const field =
      json !== null && "field" in json && typeof json.field === "string"
        ? json.field
        : undefined;

    const base = mapHttpErrorToApiError(status, message, json);
    return fail<MealprintApiError>(
      field !== undefined ? { ...base, preferenceField: field } : base,
    );
  }

  /**
   * Shared path for the Mealprint plan endpoints, whose domain 400/404/409/422s
   * answer a flat `{ error: string, items?: string[], planDate?: string }` body
   * (see each handler's docstring under
   * `microservices/core/.../nutrition/mealprint/plans/`) rather than the usual
   * `{ data }`/`{ error }` split `requestEnvelope` expects.
   *
   * Same defect class as `requestLoadout`/`requestPreferenceWrite`:
   * `mapHttpErrorToApiError` only reads `body.error` for the MESSAGE, so without
   * this the caller could not branch on `unresolvable_items` vs
   * `active_plan_exists` vs `avoidance_violation` — three failures with three
   * different recoveries (regenerate the flagged meal / offer "replace today's
   * plan" / regenerate the whole draft).
   */
  private async requestPlan<T>(
    path: string,
    options: RequestOptions = {},
  ): Promise<Result<T, MealPlanApiError>> {
    const result = await this.requestRaw<
      { data: T } | { error?: string; items?: string[]; planDate?: string }
    >(path, options);
    if (!result.ok) return fail<MealPlanApiError>(result.error);

    const { status, json } = result.value;
    if (status >= 200 && status < 300 && json !== null && "data" in json) {
      return ok(json.data);
    }

    const errorField =
      json !== null && "error" in json && typeof json.error === "string"
        ? json.error
        : undefined;
    const message = errorField ?? t("common:api.failed");
    const base = mapHttpErrorToApiError(status, message, json);
    const planErrorCode = isMealPlanErrorCode(errorField)
      ? errorField
      : undefined;
    const unresolvableItems =
      json !== null && "items" in json && Array.isArray(json.items)
        ? json.items
        : undefined;
    const activePlanDate =
      json !== null && "planDate" in json && typeof json.planDate === "string"
        ? json.planDate
        : undefined;

    return fail<MealPlanApiError>({
      ...base,
      ...(planErrorCode !== undefined ? { planErrorCode } : {}),
      ...(unresolvableItems !== undefined ? { unresolvableItems } : {}),
      ...(activePlanDate !== undefined ? { activePlanDate } : {}),
    });
  }

  // -- PER-129 (APP-C1): coach forms reads --

  async getCoachForms(): Promise<Result<CoachFormsLibrary, ApiError>> {
    const result = await this.requestEnvelope<{
      forms: CoachFormsLibrary["forms"];
      templates?: CoachFormsLibrary["templates"];
      asOf: string;
    }>("/trainers/me/forms", { params: { include: "templates" } });
    if (!result.ok) return result;
    return ok({
      forms: result.value.forms ?? [],
      templates: result.value.templates ?? [],
      asOf: result.value.asOf,
    });
  }

  async getCoachFormStats(): Promise<Result<CoachFormStats, ApiError>> {
    return this.requestEnvelope<CoachFormStats>("/trainers/me/forms/stats");
  }

  async getCoachFormSchedules(): Promise<Result<FormSchedule[], ApiError>> {
    const result = await this.requestEnvelope<{ schedules: FormSchedule[] }>(
      "/trainers/me/form-schedules",
    );
    if (!result.ok) return result;
    return ok(result.value.schedules ?? []);
  }

  async getCoachClientForms(
    clientId: string,
  ): Promise<Result<ClientForm[], ApiError>> {
    return this.requestEnvelope<ClientForm[]>(
      `/trainers/me/clients/${encodeURIComponent(clientId)}/forms`,
    );
  }

  async getCoachFormResponses(
    clientId: string,
    opts: { formId?: string; cursor?: string; limit?: number } = {},
  ): Promise<Result<FormResponsesPage, ApiError>> {
    const result = await this.request<{
      data: FormResponsesPage["responses"];
      nextCursor?: string | null;
    }>(`/trainers/me/clients/${encodeURIComponent(clientId)}/form-responses`, {
      params: {
        formId: opts.formId,
        cursor: opts.cursor,
        limit: opts.limit,
      },
    });
    if (!result.ok) return result;
    return ok({
      responses: result.value.data ?? [],
      nextCursor: result.value.nextCursor ?? null,
    });
  }

  // -- PER-137 (APP-F1): progress photos (BE-F1) --

  async getProgressPhotos(): Promise<Result<ProgressPhotosResponse, ApiError>> {
    return this.requestEnvelope<ProgressPhotosResponse>(
      "/users/me/progress-photos",
    );
  }

  async createProgressPhotoSet(
    input: CreateProgressPhotoSetInput,
    idempotencyKey: string,
  ): Promise<Result<CreatedProgressPhotoSet, ApiError>> {
    return this.requestEnvelope<CreatedProgressPhotoSet>(
      "/users/me/progress-photos",
      { method: "POST", body: input, idempotencyKey, timeoutMs: 20_000 },
    );
  }

  async completeProgressPhotoSet(
    setId: string,
  ): Promise<Result<ProgressPhotoSet, ApiError>> {
    return this.requestEnvelope<ProgressPhotoSet>(
      `/users/me/progress-photos/${encodeURIComponent(setId)}/complete`,
      { method: "POST", timeoutMs: 20_000 },
    );
  }

  /**
   * PUT straight to the private bucket. No auth header: the presigned link
   * is the credential, and its signature pins the key, type and size, so
   * the headers the server returned are sent exactly as given.
   */
  async uploadProgressPhoto(
    upload: ProgressPhotoUpload,
    body: UploadFile,
  ): Promise<Result<void, ApiError>> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 120_000);
    try {
      const response = await fetch(upload.url, {
        method: upload.method,
        headers: upload.headers,
        body: uploadBody(body),
        signal: controller.signal,
      });
      if (!response.ok) {
        return fail(
          mapHttpErrorToApiError(response.status, response.statusText, null),
        );
      }
      return ok(undefined);
    } catch (err) {
      return fail({
        kind: "api",
        code: controller.signal.aborted ? "timeout" : "network",
        message: err instanceof Error ? err.message : t("common:api.network"),
      });
    } finally {
      clearTimeout(timer);
    }
  }

  // PER-134 (APP-D3): save a Mealprint day as a list plan (BE-D3).
  async savePlanFromMealprint(
    input: { fromMealprintPlanId: string; name?: string },
    idempotencyKey: string,
  ): Promise<Result<NutritionPlan, ApiError>> {
    return this.requestEnvelope<NutritionPlan>("/nutrition/meal-plans", {
      method: "POST",
      body: input,
      idempotencyKey,
    });
  }

  // -- PER-143 (APP-I1): coach resources (BE-I1) --

  async getCoachResources(): Promise<Result<CoachResource[], ApiError>> {
    const result = await this.requestEnvelope<{ resources: CoachResource[] }>(
      "/trainers/me/resources",
    );
    return result.ok ? ok(result.value.resources) : result;
  }

  /** Raw, so a 422's field errors reach the form (`body.errors`). */
  async createCoachResource(
    input: NewResourceInput,
    idempotencyKey: string,
  ): Promise<Result<CoachResource, ResourceSaveError>> {
    const result = await this.requestRaw<{
      data?: CoachResource;
      message?: string;
      error?: string;
    }>("/trainers/me/resources", {
      method: "POST",
      body: input,
      idempotencyKey,
      timeoutMs: 20_000,
    });
    if (!result.ok) return result;
    const { status, json } = result.value;
    if (status >= 200 && status < 300 && json?.data) return ok(json.data);
    return fail({
      ...mapHttpErrorToApiError(status, "", json),
      body: json,
    });
  }

  async archiveCoachResource(
    resourceId: string,
  ): Promise<Result<void, ApiError>> {
    return this.request<void>(
      `/trainers/me/resources/${encodeURIComponent(resourceId)}`,
      { method: "DELETE" },
    );
  }

  /** Raw, so a 403's `code` (`resources_off`) reaches the screen. */
  async assignCoachResources(
    resourceIds: string[],
    clientIds: string[],
  ): Promise<Result<AssignResultData, AssignRefusal>> {
    const result = await this.requestRaw<{
      data?: { created?: number; assignments?: ClientResource[] };
      code?: string;
      message?: string;
      clientIds?: string[];
    }>("/trainers/me/resources/assign", {
      method: "POST",
      body: { resourceIds, clientIds },
      timeoutMs: 20_000,
    });
    if (!result.ok) {
      return fail(
        result.error.code === "network" || result.error.code === "timeout"
          ? { kind: "offline" }
          : { kind: "other", message: result.error.message },
      );
    }
    const { status, json } = result.value;
    if (status >= 200 && status < 300) {
      return ok({
        created: json?.data?.created ?? 0,
        assignments: json?.data?.assignments ?? [],
      });
    }
    const ids = Array.isArray(json?.clientIds) ? json.clientIds : [];
    if (status === 403 && json?.code === "resources_off") {
      return fail({ kind: "resources_off", clientIds: ids });
    }
    if (status === 403 && json?.code === "not_your_client") {
      return fail({ kind: "not_your_client", clientIds: ids });
    }
    if (status === 404) return fail({ kind: "not_found" });
    return fail({
      kind: "other",
      message:
        serverErrorText(json) ??
        json?.message ??
        t("common:api.failedStatus", { status }),
    });
  }

  async getCoachClientResources(
    clientId: string,
  ): Promise<Result<ClientResource[], ApiError>> {
    const result = await this.requestEnvelope<{ resources: ClientResource[] }>(
      `/trainers/me/clients/${encodeURIComponent(clientId)}/resources`,
    );
    return result.ok ? ok(result.value.resources) : result;
  }

  async removeCoachClientResource(
    clientId: string,
    assignmentId: string,
  ): Promise<Result<void, ApiError>> {
    return this.request<void>(
      `/trainers/me/clients/${encodeURIComponent(clientId)}/resources/${encodeURIComponent(assignmentId)}`,
      { method: "DELETE" },
    );
  }

  async createCoachResourceUpload(
    contentType: string,
    bytes: number,
    idempotencyKey: string,
  ): Promise<Result<ResourceMediaUpload, ApiError>> {
    return this.requestEnvelope<ResourceMediaUpload>(
      "/trainers/me/media/uploads",
      {
        method: "POST",
        body: { purpose: "resource", contentType, bytes },
        idempotencyKey,
        timeoutMs: 20_000,
      },
    );
  }

  /** No auth header: the presigned link is the credential. */
  async putCoachResourceFile(
    upload: NonNullable<ResourceMediaUpload["upload"]>,
    body: UploadFile,
  ): Promise<Result<void, ApiError>> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 120_000);
    try {
      const response = await fetch(upload.url, {
        method: upload.method,
        headers: upload.headers,
        body: uploadBody(body),
        signal: controller.signal,
      });
      if (!response.ok) {
        return fail(
          mapHttpErrorToApiError(response.status, response.statusText, null),
        );
      }
      return ok(undefined);
    } catch (err) {
      return fail({
        kind: "api",
        code: controller.signal.aborted ? "timeout" : "network",
        message: err instanceof Error ? err.message : t("common:api.network"),
      });
    } finally {
      clearTimeout(timer);
    }
  }

  async getMyResources(): Promise<Result<AthleteResource[], ApiError>> {
    const result = await this.requestEnvelope<{
      resources: AthleteResource[];
    }>("/users/me/resources");
    return result.ok ? ok(result.value.resources) : result;
  }

  // -- PER-125 (APP-A2): invited clients and C3.9 settings, coach (BE-A1) --

  /** A `{ data }` call whose refusals keep the server's `code`. */
  private async requestCoachClient<T>(
    path: string,
    options: RequestOptions,
    fallback: string,
  ): Promise<Result<T, CoachClientApiError>> {
    const result = await this.requestRaw<{
      data?: T;
      code?: unknown;
      message?: unknown;
    } | null>(path, options);
    if (!result.ok) return fail<CoachClientApiError>(result.error);
    const { status, json } = result.value;
    if (status >= 200 && status < 300) {
      return ok((json?.data ?? undefined) as T);
    }
    const message = typeof json?.message === "string" ? json.message : fallback;
    const base = mapHttpErrorToApiError(status, message, json);
    return fail<CoachClientApiError>(
      typeof json?.code === "string"
        ? { ...base, serverCode: json.code }
        : base,
    );
  }

  async getInvitedClientProfiles(): Promise<
    Result<ClientProfileList, ApiError>
  > {
    const result = await this.request<ClientProfileList>(
      "/trainers/me/client-profiles",
      { params: { status: "invited" } },
    );
    if (!result.ok) return result;
    return ok({
      data: result.value.data ?? [],
      deletedIds: result.value.deletedIds ?? [],
      asOf: result.value.asOf,
    });
  }

  async getClientProfile(
    id: string,
  ): Promise<Result<ClientProfileDetail, ApiError>> {
    return this.requestEnvelope<ClientProfileDetail>(
      `/trainers/me/client-profiles/${encodeURIComponent(id)}`,
    );
  }

  async issueClientInvite(
    id: string,
    idempotencyKey: string,
  ): Promise<Result<IssuedInvite, CoachClientApiError>> {
    return this.requestCoachClient<IssuedInvite>(
      `/trainers/me/client-profiles/${encodeURIComponent(id)}/invite`,
      { method: "POST", idempotencyKey },
      t("common:api.inviteSend"),
    );
  }

  async cancelClientInvite(
    id: string,
  ): Promise<Result<void, CoachClientApiError>> {
    const result = await this.requestCoachClient<unknown>(
      `/trainers/me/client-profiles/${encodeURIComponent(id)}/invite`,
      { method: "DELETE" },
      t("common:api.inviteCancel"),
    );
    return result.ok ? ok(undefined) : result;
  }

  async copyClientSetup(
    id: string,
    sourceClientId: string,
  ): Promise<Result<ClientProfileDetail, CoachClientApiError>> {
    return this.requestCoachClient<ClientProfileDetail>(
      `/trainers/me/client-profiles/${encodeURIComponent(id)}/setup/copy-from`,
      { method: "POST", body: { sourceClientId } },
      t("common:api.setupCopy"),
    );
  }

  async getCoachDeclaration(): Promise<
    Result<CoachDeclarationStatus, ApiError>
  > {
    return this.requestEnvelope<CoachDeclarationStatus>(
      "/trainers/me/declaration",
    );
  }

  async acceptCoachDeclaration(
    statementVersion: string,
    statementTextHash: string | null,
    idempotencyKey: string,
  ): Promise<Result<CoachDeclarationStatus, CoachClientApiError>> {
    return this.requestCoachClient<CoachDeclarationStatus>(
      "/trainers/me/declaration",
      {
        method: "POST",
        idempotencyKey,
        body: {
          statementVersion,
          ...(statementTextHash ? { statementTextHash } : {}),
        },
      },
      t("common:api.declarationSave"),
    );
  }

  async getClientSettings(
    clientId: string,
  ): Promise<Result<ClientSettings, ApiError>> {
    return this.requestEnvelope<ClientSettings>(
      `/trainers/me/clients/${encodeURIComponent(clientId)}/settings`,
    );
  }

  async getSetupMealPlans(): Promise<Result<SetupMealPlan[], ApiError>> {
    const result = await this.requestEnvelope<{ plans?: SetupMealPlan[] }>(
      "/trainers/me/meal-plans",
    );
    return result.ok ? ok(result.value.plans ?? []) : result;
  }

  async getSetupResources(): Promise<Result<SetupResource[], ApiError>> {
    const result = await this.requestEnvelope<{
      resources?: SetupResource[];
    }>("/trainers/me/resources");
    return result.ok ? ok(result.value.resources ?? []) : result;
  }

  // -- PER-135: coach meal plans on a client --

  async getCoachClientMealPlans(
    clientId: string,
  ): Promise<Result<CoachClientMealPlans, ApiError>> {
    return this.requestEnvelope<CoachClientMealPlans>(
      `/trainers/me/clients/${encodeURIComponent(clientId)}/meal-plans`,
    );
  }

  async assignCoachMealPlan(
    clientId: string,
    planId: string,
    note: string | null,
    idempotencyKey: string,
  ): Promise<Result<void, ApiError>> {
    const result = await this.request<unknown>(
      `/trainers/me/clients/${encodeURIComponent(clientId)}/meal-plans`,
      { method: "POST", body: { planId, note }, idempotencyKey },
    );
    return result.ok ? ok(undefined) : result;
  }

  async updateCoachPlanNote(
    clientId: string,
    assignmentId: string,
    note: string | null,
  ): Promise<Result<void, ApiError>> {
    const result = await this.request<unknown>(
      `/trainers/me/clients/${encodeURIComponent(clientId)}/meal-plans/${encodeURIComponent(assignmentId)}`,
      { method: "PATCH", body: { note } },
    );
    return result.ok ? ok(undefined) : result;
  }

  async removeCoachPlanAssignment(
    clientId: string,
    assignmentId: string,
  ): Promise<Result<void, ApiError>> {
    const result = await this.request<unknown>(
      `/trainers/me/clients/${encodeURIComponent(clientId)}/meal-plans/${encodeURIComponent(assignmentId)}`,
      { method: "DELETE" },
    );
    return result.ok ? ok(undefined) : result;
  }

  async shareCoachRecipe(
    clientId: string,
    recipeId: string,
  ): Promise<Result<CoachRecipeShare, ApiError>> {
    const result = await this.requestEnvelope<CoachRecipeShare>(
      `/trainers/me/clients/${encodeURIComponent(clientId)}/recipes/${encodeURIComponent(recipeId)}/share`,
      { method: "POST" },
    );
    if (!result.ok) return result;
    return ok({
      recipeId: result.value.recipeId,
      created: !!result.value.created,
    });
  }

  async getCoachClientCalorieAdherence(
    clientId: string,
  ): Promise<Result<CoachCalorieAdherence | null, ApiError>> {
    const result = await this.requestEnvelope<{
      calories?: CoachCalorieAdherence;
    }>(`/trainers/me/clients/${encodeURIComponent(clientId)}/adherence`, {
      params: { window: "7d" },
    });
    if (!result.ok) return result;
    const c = result.value.calories;
    return ok(
      c
        ? {
            daysOnTarget: c.daysOnTarget,
            daysCounted: c.daysCounted,
            daysNotLogged: c.daysNotLogged,
            // PER-127: the per-day list ("What Sam ate"), when sent.
            ...(Array.isArray(c.perDay) ? { perDay: c.perDay } : {}),
          }
        : null,
    );
  }

  // -- PER-138 (APP-F2): a client's progress photos, coach side --

  /**
   * Read through `requestRaw` so a 403's `code` survives: the tab shows a
   * different state for the photos switch off, photos not shared and
   * coaching ended, and the server's answer always wins.
   */
  async getCoachClientProgressPhotos(
    clientId: string,
  ): Promise<Result<CoachProgressPhotos, CoachPhotosApiError>> {
    const result = await this.requestRaw<{
      data?: CoachProgressPhotos;
      code?: unknown;
      message?: unknown;
      error?: unknown;
    }>(`/trainers/me/clients/${encodeURIComponent(clientId)}/progress-photos`);
    if (!result.ok) return result;
    const { status, json } = result.value;
    if (status >= 200 && status < 300 && json?.data) return ok(json.data);
    const base = mapHttpErrorToApiError(
      status,
      status >= 200 && status < 300 ? t("common:api.unexpected") : "",
      json,
    );
    const denial = denialFromResponse(status, json?.code);
    return fail<CoachPhotosApiError>(denial ? { ...base, denial } : base);
  }

  // -- PER-136 (APP-E1): coach-client messages --

  async getChatToken(): Promise<Result<ChatToken, ApiError>> {
    return this.requestEnvelope<ChatToken>("/chat/token", { method: "POST" });
  }

  async retryChatTranslation(
    channelId: string,
    messageId: string,
  ): Promise<Result<ChatTranslationAnswer, ApiError>> {
    return this.requestEnvelope<ChatTranslationAnswer>(
      `/chat/channels/${encodeURIComponent(channelId)}/messages/${encodeURIComponent(messageId)}/translation`,
      { method: "POST" },
    );
  }

  async reportChatTranslation(
    channelId: string,
    messageId: string,
  ): Promise<Result<void, ApiError>> {
    return this.request<void>(
      `/chat/channels/${encodeURIComponent(channelId)}/messages/${encodeURIComponent(messageId)}/translation/report`,
      { method: "POST" },
    );
  }

  async reportTranslation(
    ids: readonly string[],
  ): Promise<Result<void, ApiError>> {
    return this.request<void>("/translations/report", {
      method: "POST",
      body: { ids },
    });
  }

  async getTranslationConsents(): Promise<
    Result<TranslationConsent[], ApiError>
  > {
    return this.requestEnvelope<TranslationConsent[]>("/translation-consents");
  }

  async saveTranslationConsent(
    relationshipId: string,
    choice: TranslationConsentChoice,
    source: TranslationConsentSource,
  ): Promise<Result<TranslationConsent[], ApiError>> {
    const { endpoint, body } = translationChoiceRequest(
      relationshipId,
      choice,
      source,
    );
    return this.requestEnvelope<TranslationConsent[]>(endpoint, {
      method: "POST",
      body,
    });
  }

  async getChatChannels(): Promise<Result<ChatChannel[], ApiError>> {
    return this.requestEnvelope<ChatChannel[]>("/chat/channels");
  }

  // -- PER-131 (APP-C3 part 2): coach Notifications, Today and settings --

  /** The feed isn't wrapped in `data`: it's `{ data, nextCursor, … }`. */
  async getCoachNotifications(): Promise<Result<CoachFeedPage, ApiError>> {
    const result = await this.request<CoachFeedPage>(
      "/trainers/me/notifications",
      { params: { limit: COACH_FEED_LIMIT, ...langParam() } },
    );
    if (!result.ok) return result;
    const page = result.value;
    if (!page || !Array.isArray(page.data)) {
      return fail({
        kind: "api",
        code: "server",
        message: t("common:api.badFeed"),
      });
    }
    return ok(page);
  }

  async getCoachToday(): Promise<Result<CoachTodayPayload, ApiError>> {
    return this.requestEnvelope<CoachTodayPayload>("/trainers/me/today");
  }

  async getCoachNotificationSettings(): Promise<
    Result<CoachNotificationSettings, ApiError>
  > {
    return this.requestEnvelope<CoachNotificationSettings>(
      "/trainers/me/notification-settings",
    );
  }

  async putCoachNotificationSettings(
    input: CoachNotificationSettingsInput,
  ): Promise<Result<CoachNotificationSettings, CoachSettingsSaveError>> {
    const result = await this.requestRaw<{
      data?: CoachNotificationSettings;
      code?: unknown;
      message?: unknown;
      current?: CoachNotificationSettings;
    }>("/trainers/me/notification-settings", { method: "PUT", body: input });
    if (!result.ok) return result;
    const { status, json } = result.value;
    if (status >= 200 && status < 300 && json?.data) return ok(json.data);
    const base = mapHttpErrorToApiError(
      status,
      status >= 200 && status < 300 ? t("common:api.unexpected") : "",
      json,
    );
    return fail<CoachSettingsSaveError>({
      ...base,
      ...(typeof json?.code === "string" ? { serverCode: json.code } : {}),
      ...(typeof json?.message === "string"
        ? { serverMessage: json.message }
        : {}),
      ...(status === 409 ? { current: json?.current ?? null } : {}),
    });
  }
  // -- PER-142 (APP-H2): a client's training review, coach side --

  async getCoachClientTrainingReview(
    clientId: string,
  ): Promise<Result<CoachTrainingReview, ApiError>> {
    return this.requestEnvelope<CoachTrainingReview>(
      `/trainers/me/clients/${encodeURIComponent(clientId)}/training-review`,
      { params: { window: "7d", ...langParam() } },
    );
  }

  // -- PER-153: Stream push devices through the server. Tokens go in the
  // body, never the URL (the request log records paths). --

  async registerChatDevice(input: {
    token: string;
    provider: "apn" | "firebase";
  }): Promise<Result<void, ApiError>> {
    const result = await this.requestEnvelope<unknown>("/chat/devices", {
      method: "POST",
      body: {
        token: input.token,
        provider: input.provider,
        // The Stream push configuration for this build (`extra.appVariant`).
        pushProviderName: pushProviderName(
          input.provider,
          Constants.expoConfig?.extra?.appVariant,
        ),
      },
      timeoutMs: CHAT_DEVICE_TIMEOUT_MS,
    });
    return result.ok ? ok(undefined) : result;
  }

  async removeChatDevice(token: string): Promise<Result<void, ApiError>> {
    const result = await this.requestEnvelope<unknown>("/chat/devices/remove", {
      method: "POST",
      body: { token },
      timeoutMs: CHAT_DEVICE_TIMEOUT_MS,
    });
    return result.ok ? ok(undefined) : result;
  }

  async releaseChatDevice(token: string): Promise<Result<void, ApiError>> {
    // Unauthenticated on the server; a signed-in caller's JWT is ignored.
    const result = await this.requestEnvelope<unknown>(
      "/chat/devices/release",
      { method: "POST", body: { token }, timeoutMs: CHAT_DEVICE_TIMEOUT_MS },
    );
    return result.ok ? ok(undefined) : result;
  }

  // -- PER-157: reopening Mealprint shows the last result --

  async getRecentMealprint(
    kind: RecentMealprintKind,
    date: string,
  ): Promise<Result<RecentMealprint | null, ApiError>> {
    return this.requestEnvelope<RecentMealprint | null>(
      "/nutrition/ai/mealprint/recent",
      { params: { kind, date } },
    );
  }

  // -- PER-144 part 2 (APP-I2 on iPhone): calendar, sessions, bookings --

  async getCoachCalendar(
    from: string,
    to: string,
  ): Promise<Result<CoachCalendarRange, ApiError>> {
    return this.requestEnvelope<CoachCalendarRange>("/trainers/me/calendar", {
      params: { from, to },
    });
  }

  /** Raw, so a 422/404/409 body reaches the sheet. */
  private async writeCoachSession(
    path: string,
    options: RequestOptions,
  ): Promise<Result<CoachSessionWrite, CoachSessionWriteError>> {
    const result = await this.requestRaw<{
      data?: CoachSession;
      series?: CoachSession[];
      code?: unknown;
      current?: CoachSession;
    }>(path, { ...options, timeoutMs: 20_000 });
    if (!result.ok) return result;
    const { status, json } = result.value;
    if (status >= 200 && status < 300 && json?.data) {
      return ok({ data: json.data, series: json.series ?? [json.data] });
    }
    return fail<CoachSessionWriteError>({
      ...mapHttpErrorToApiError(
        status,
        status >= 200 && status < 300 ? t("common:api.unexpected") : "",
        json,
      ),
      body: json,
      ...(typeof json?.code === "string" ? { serverCode: json.code } : {}),
      ...(status === 409 ? { current: json?.current ?? null } : {}),
    });
  }

  async createCoachSession(
    input: NewCoachSession,
    idempotencyKey: string,
  ): Promise<Result<CoachSessionWrite, CoachSessionWriteError>> {
    return this.writeCoachSession("/trainers/me/sessions", {
      method: "POST",
      body: input,
      idempotencyKey,
    });
  }

  async updateCoachSession(
    id: string,
    patch: CoachSessionPatch,
    scope: SessionScope,
  ): Promise<Result<CoachSessionWrite, CoachSessionWriteError>> {
    return this.writeCoachSession(
      `/trainers/me/sessions/${encodeURIComponent(id)}`,
      { method: "PATCH", body: patch, params: { scope } },
    );
  }

  async cancelCoachSession(
    id: string,
    scope: SessionScope,
  ): Promise<Result<void, ApiError>> {
    return this.request<void>(
      `/trainers/me/sessions/${encodeURIComponent(id)}`,
      { method: "DELETE", params: { scope } },
    );
  }

  async getMyCoachSessions(): Promise<Result<MyCoachSessions, ApiError>> {
    return this.requestEnvelope<MyCoachSessions>("/users/me/coach-sessions");
  }

  // -- PER-155: Library → Resources "Shared with" --

  async getCoachResourceShares(): Promise<Result<ResourceShares[], ApiError>> {
    const result = await this.requestEnvelope<{ sharedWith: ResourceShares[] }>(
      "/trainers/me/resources/shared-with",
    );
    return result.ok ? ok(result.value.sharedWith) : result;
  }

  // -- PER-154: the athlete's past forms --

  async getMyFormHistory(): Promise<Result<AthleteFormHistory, ApiError>> {
    return this.requestEnvelope<AthleteFormHistory>(
      "/users/me/form-history?limit=50",
    );
  }

  async getMyMediaView(mediaId: string): Promise<Result<MediaView, ApiError>> {
    return this.requestEnvelope<MediaView>(
      `/users/me/media/${encodeURIComponent(mediaId)}`,
    );
  }

  // -- PER-159: coach client Overview / Training sections --

  async getCoachClientTrainingWeek(
    clientId: string,
  ): Promise<Result<CoachClientTrainingWeek, ApiError>> {
    return this.requestEnvelope<CoachClientTrainingWeek>(
      `/trainers/me/clients/${encodeURIComponent(clientId)}/training-week`,
      { params: langParam() },
    );
  }

  async getCoachClientChanges(
    clientId: string,
  ): Promise<Result<CoachClientChanges, ApiError>> {
    return this.requestEnvelope<CoachClientChanges>(
      `/trainers/me/clients/${encodeURIComponent(clientId)}/coach-changes`,
    );
  }

  // -- PER-128: the coach's AI weekly summary --

  async getCoachClientWeeklySummary(
    clientId: string,
  ): Promise<Result<CoachWeeklySummary, ApiError>> {
    const result = await this.requestEnvelope<CoachWeeklySummary>(
      `/trainers/me/clients/${encodeURIComponent(clientId)}/ai-summary`,
    );
    if (!result.ok) {
      // A 503 is the AI failing, the server's answer: keep it out of the
      // cold-start retries, which would only call the AI again.
      return result.error.status === 503
        ? fail({ ...result.error, code: "unknown" })
        : result;
    }
    // Stamp the read so an offline copy can say "as of".
    return ok({ ...result.value, readAt: new Date().toISOString() });
  }

  // -- PER-177: meal detail --

  async getMeal(id: string): Promise<Result<Meal, ApiError>> {
    return this.requestEnvelope<Meal>(`/meals/${encodeURIComponent(id)}`);
  }

  // -- PER-213: coach iPhone client Body and Notes tabs --

  async getClientMeasurements(
    clientId: string,
    params?: PaginationParams,
  ): Promise<Result<ApiMeasurement[], ApiError>> {
    return this.requestEnvelope<ApiMeasurement[]>(
      `/trainers/me/clients/${encodeURIComponent(clientId)}/measurements`,
      { params },
    );
  }

  async getCoachClientNotesTimeline(
    clientId: string,
  ): Promise<Result<CoachClientNotesTimeline, ApiError>> {
    return this.requestEnvelope<CoachClientNotesTimeline>(
      `/trainers/me/clients/${encodeURIComponent(clientId)}/notes-timeline`,
    );
  }

  // -- PER-262: a client's workouts, opened and changed by their coach --

  /** Keeps the server's code and what it names, for the form. */
  private async requestClientWorkout<T>(
    path: string,
    options: RequestOptions = {},
  ): Promise<Result<T, ClientWorkoutError>> {
    const result = await this.requestRaw<
      { data: T } | { code?: unknown; index?: unknown; exerciseIds?: unknown }
    >(path, options);
    if (!result.ok) return fail<ClientWorkoutError>(result.error);
    const { status, json } = result.value;
    if (status >= 200 && status < 300 && json !== null && "data" in json) {
      return ok(json.data);
    }
    const body = json !== null && !("data" in json) ? json : {};
    return fail<ClientWorkoutError>({
      ...mapHttpErrorToApiError(status, "", json),
      ...(typeof body.code === "string" ? { serverCode: body.code } : {}),
      ...(typeof body.index === "number" ? { index: body.index } : {}),
      ...(Array.isArray(body.exerciseIds)
        ? {
            exerciseIds: body.exerciseIds.filter(
              (id): id is string => typeof id === "string",
            ),
          }
        : {}),
    });
  }

  private clientWorkoutsPath(clientId: string, workoutId?: string): string {
    const base = `/trainers/me/clients/${encodeURIComponent(clientId)}/workouts`;
    return workoutId ? `${base}/${encodeURIComponent(workoutId)}` : base;
  }

  async getClientWorkouts(
    clientId: string,
  ): Promise<Result<ClientWorkouts, ClientWorkoutError>> {
    return this.requestClientWorkout<ClientWorkouts>(
      this.clientWorkoutsPath(clientId),
      { params: langParam() },
    );
  }

  async getClientWorkout(
    clientId: string,
    workoutId: string,
  ): Promise<Result<ClientWorkout, ClientWorkoutError>> {
    const r = await this.requestClientWorkout<WireClientWorkout>(
      this.clientWorkoutsPath(clientId, workoutId),
      { params: langParam() },
    );
    return r.ok ? ok(clientWorkoutFromWire(r.value)) : r;
  }

  async saveClientWorkout(
    clientId: string,
    workoutId: string,
    input: SaveClientWorkoutInput,
  ): Promise<Result<SavedClientWorkout, ClientWorkoutError>> {
    const r = await this.requestClientWorkout<WireSavedClientWorkout>(
      this.clientWorkoutsPath(clientId, workoutId),
      { method: "PUT", params: langParam(), body: saveBody(input) },
    );
    return r.ok ? ok(savedWorkoutFromWire(r.value)) : r;
  }

  async removeClientWorkoutVersion(
    clientId: string,
    workoutId: string,
    input: { revision: string; replyFollows?: boolean },
  ): Promise<Result<SavedClientWorkout, ClientWorkoutError>> {
    const r = await this.requestClientWorkout<WireSavedClientWorkout>(
      `${this.clientWorkoutsPath(clientId, workoutId)}/version`,
      {
        method: "DELETE",
        params: {
          ...langParam(),
          revision: input.revision,
          ...(input.replyFollows ? { replyFollows: "true" } : {}),
        },
      },
    );
    return r.ok ? ok(savedWorkoutFromWire(r.value)) : r;
  }

  async getClientFinishedWorkout(
    clientId: string,
    sessionId: string,
  ): Promise<Result<FinishedWorkout, ClientWorkoutError>> {
    return this.requestClientWorkout<FinishedWorkout>(
      `/trainers/me/clients/${encodeURIComponent(clientId)}/sessions/${encodeURIComponent(sessionId)}`,
      { params: langParam() },
    );
  }

  // -- PER-212: what the athlete lets each coach see --

  async updateCoachSharing(
    relationshipId: string,
    areas: SharingAreas,
    consentVersion: string,
  ): Promise<
    Result<{ relationshipId: string; areas: SharingAreas }, ApiError>
  > {
    return this.requestEnvelope<{
      relationshipId: string;
      areas: SharingAreas;
    }>(
      `/clients/me/relationships/${encodeURIComponent(relationshipId)}/sharing`,
      { method: "PUT", body: { areas, consentVersion } },
    );
  }

  // -- PER-216: coach iPhone You --

  async getCoachPractice(): Promise<Result<CoachPractice, ApiError>> {
    return this.requestEnvelope<CoachPractice>("/trainers/me/practice", {
      params: langParam(),
    });
  }

  // -- PER-191: coach iPhone client tabs --

  async getCoachClientSixWeekTraining(
    clientId: string,
  ): Promise<Result<{ done: number; target: number | null } | null, ApiError>> {
    const result = await this.requestEnvelope<{
      training?: { done: number; target: number | null };
    }>(`/trainers/me/clients/${encodeURIComponent(clientId)}/adherence`, {
      params: { window: "42d" },
    });
    if (!result.ok) return result;
    const t = result.value.training;
    return ok(t ? { done: t.done, target: t.target ?? null } : null);
  }

  // -- PER-189: coach iPhone client Habits tab --

  async getCoachClientHabits(
    clientId: string,
  ): Promise<Result<CoachClientHabits, ApiError>> {
    return this.requestEnvelope<CoachClientHabits>(
      `/trainers/me/clients/${encodeURIComponent(clientId)}/habits-week`,
      { params: { days: "28" } },
    );
  }
}

/** PER-153: a device call gives up after this, so sign-out never hangs. */
const CHAT_DEVICE_TIMEOUT_MS = 10_000;

/**
 * The PR read endpoints (`/users/me/prs`, `/users/me/home`) omit
 * userId/sessionId/setId from the wire, so normalise to the full
 * PersonalRecord domain shape (the PRCard presenter consumes domain PRs).
 */
function normalizePersonalRecord(pr: PersonalRecord): PersonalRecord {
  return {
    ...pr,
    userId: pr.userId ?? "",
    sessionId: pr.sessionId ?? null,
    setId: pr.setId ?? null,
  };
}

// -- HTTP error → ApiError mapping --

/**
 * Wire shape of the backend's structured entitlement-denied body. The
 * 402-response handler in `microservices/core` emits these field names
 * verbatim — the adapter parses them here at the boundary and converts
 * to camelCase before stamping the `entitlement` payload on `ApiError`.
 *
 * Spec: specs/11-payments-subscriptions/design.md
 *       § Entitlement enforcement (M10.5) > 402 response shape
 *
 * Field origin:
 *   {
 *     "code": "ENTITLEMENT_DENIED",
 *     "error": "Subscription does not include this feature",
 *     "feature": "create_workout",
 *     "current_tier": "basic",
 *     "upgrade_to": "premium",
 *     "upgrade_price_monthly": 14.99
 *   }
 */
type WireEntitlementDeniedBody = {
  code?: unknown;
  error?: unknown;
  feature?: unknown;
  reason?: unknown;
  current_tier?: unknown;
  upgrade_to?: unknown;
  upgrade_price_monthly?: unknown;
};

/**
 * Parse a 402 response body into the camelCase entitlement payload, or
 * return `null` if the body is malformed (missing `code`,
 * `code !== "ENTITLEMENT_DENIED"`, or the four required wire fields
 * aren't shaped as expected). The adapter falls back to a vanilla
 * `server`-code `ApiError` on null — never silently drops the status.
 *
 * Strict on `feature` / `current_tier` (must be strings; absence drops
 * to a plain server error). Lenient on `upgrade_to` (may be null when
 * the user is already at the top tier) and `upgrade_price_monthly`
 * (likewise null).
 */
function parseEntitlementDeniedBody(
  body: unknown,
): ApiErrorEntitlementPayload | null {
  if (body === null || typeof body !== "object") return null;
  const raw = body as WireEntitlementDeniedBody;
  if (raw.code !== "ENTITLEMENT_DENIED") return null;
  if (typeof raw.feature !== "string") return null;
  if (typeof raw.current_tier !== "string") return null;

  const upgradeTo =
    raw.upgrade_to === null || typeof raw.upgrade_to === "string"
      ? (raw.upgrade_to as string | null)
      : undefined;
  if (upgradeTo === undefined) return null;

  const upgradePriceMonthly =
    raw.upgrade_price_monthly === null ||
    typeof raw.upgrade_price_monthly === "number"
      ? (raw.upgrade_price_monthly as number | null)
      : undefined;
  if (upgradePriceMonthly === undefined) return null;

  // `reason` is optional on the wire — lenient parse.
  const reason = typeof raw.reason === "string" ? raw.reason : undefined;

  return {
    feature: raw.feature,
    currentTier: raw.current_tier,
    upgradeTo,
    upgradePriceMonthly,
    ...(reason !== undefined ? { reason } : {}),
  };
}

/**
 * Translate an HTTP non-2xx response into a domain `ApiError`. Lives
 * outside the class so `uploadAvatar` (which has its own fetch loop
 * for multipart FormData) can share the same mapping with the JSON
 * `request<T>` path — keeps the 401 / 404 / 402 / generic-server
 * branches in a single place.
 *
 * 402 + `code: "ENTITLEMENT_DENIED"` body → `ApiError` with code
 * `entitlement_denied` and the `entitlement` payload populated.
 * 402 with a malformed body falls back to a vanilla `server` error
 * (the response status is still preserved on `status` so containers
 * can render a useful fallback).
 *
 * Spec: specs/11-payments-subscriptions/design.md § Mobile feature-gate model
 * Satisfies: requirements.md AC 10.4
 */
export function mapHttpErrorToApiError(
  status: number,
  statusText: string,
  body: unknown,
): ApiError {
  const errorBody = body as {
    error?: unknown;
    message?: unknown;
  } | null;
  const message =
    serverErrorText(body) ??
    (typeof errorBody?.error === "string" ? errorBody.error : null) ??
    (typeof errorBody?.message === "string" ? errorBody.message : null) ??
    (statusText || t("common:api.failed"));

  if (status === 402) {
    const entitlement = parseEntitlementDeniedBody(body);
    if (entitlement !== null) {
      return {
        kind: "api",
        code: "entitlement_denied",
        message,
        status,
        entitlement,
      };
    }
    // 402 with a malformed / missing body: don't swallow the status —
    // surface as a generic server error so the container can still
    // render a fallback. Don't claim it's an entitlement error.
    return {
      kind: "api",
      code: "server",
      message,
      status,
    };
  }

  return {
    kind: "api",
    code:
      status === 401 ? "unauthorized" : status === 404 ? "not_found" : "server",
    message,
    status,
  };
}

// -- Exercise wire-format mapping --

type ApiExercisesPage = {
  data: ApiExercise[];
  /** M0+ pagination envelope from the backend. */
  meta?: { total: number; offset: number; limit: number };
  /** Legacy cursor pagination shape — kept for back-compat transition. */
  cursor?: string | null;
  hasMore?: boolean;
};

/** Raw reference-list row shape from the backend (snake_case). */
type RawReferenceEntry = {
  id: string;
  name: string;
  display_name: string | null;
  /** Loadout grouping (spec-21 § 2.3b) — equipment rows only. */
  category?: string | null;
};

function mapRawReferenceEntry(raw: RawReferenceEntry): ReferenceEntry {
  return {
    id: raw.id,
    name: raw.name,
    displayName: raw.display_name,
    // `?? null` so the KEY IS ALWAYS PRESENT once a response has been mapped.
    // That is what lets `isEquipmentGroupingStale` distinguish "the server says
    // uncategorised" (null) from "this row came from a pre-Loadout cache"
    // (absent) — without it, a returning user's cached list would render every
    // chip under "Other" for up to 24h with nothing able to detect why.
    category: raw.category ?? null,
  };
}

function referenceListPath(kind: ReferenceListKind): string {
  switch (kind) {
    case "muscle_groups":
      return "/exercises/muscle-groups";
    case "equipment":
      return "/exercises/equipment";
    case "categories":
      return "/exercises/categories";
  }
}

function mapApiExerciseToDomain(api: ApiExercise): Exercise {
  // A row is system-authored when it has no owner OR carries the system
  // sentinel. Normalise both to a null `createdBy` so ownership checks
  // (`createdBy === userId`) and the Mine/System quick-filters treat the
  // stock catalogue as un-owned.
  const isSystemAuthored =
    api.createdBy == null || api.createdBy === SYSTEM_USER_ID;
  return {
    id: api.id,
    name: api.name,
    ...(api.nameEn && { nameEn: api.nameEn }),
    description: api.description,
    instructions: api.instructions,
    category: api.category as ExerciseCategory,
    difficulty: api.difficultyLevel as ExerciseDifficulty,
    primaryMuscleGroups: api.primaryMuscles as MuscleGroup[],
    secondaryMuscleGroups: api.secondaryMuscles as MuscleGroup[],
    equipment: api.equipmentRequired as EquipmentType[],
    videoUrl: api.videoUrl ?? null,
    thumbnailUrl: api.thumbnailUrl ?? null,
    // Prefer an explicit wire flag if the backend ever sends one; otherwise
    // derive: custom iff a real (non-system) owner authored it.
    isCustom: api.isCustom ?? !isSystemAuthored,
    createdBy: isSystemAuthored ? null : api.createdBy,
  };
}

/**
 * Map a domain `CreateExerciseInput` (camelCase, enum strings) into the
 * backend's POST /exercises body (snake_case).
 *
 * Muscle / equipment enum arrays are NOT resolved to UUIDs here — the
 * create flow today uses the domain's enum shape; M5's real creator
 * will wire UUID resolution. For M0's __DEV__ hook the backend accepts
 * the payload as long as the UUID arrays are empty / omitted.
 *
 * Spec: design.md § Sync-Queue Wire Format · requirements.md AC 7.15
 */
export function mapCreateExerciseInputToApi(
  input: Partial<CreateExerciseInput>,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  if (input.name !== undefined) payload.name = input.name;
  if (input.description !== undefined) payload.description = input.description;
  if (input.instructions !== undefined)
    payload.instructions = input.instructions;
  if (input.category !== undefined) payload.category = input.category;
  if (input.difficulty !== undefined)
    payload.difficulty_level = input.difficulty;
  if (input.videoUrl !== undefined) payload.video_url = input.videoUrl;
  if (input.thumbnailUrl !== undefined)
    payload.thumbnail_url = input.thumbnailUrl;
  // Muscle / equipment enum arrays reach the backend unchanged when the
  // creator's UUID resolver isn't wired up yet (__DEV__ form typically
  // sends empty arrays). M5's creator will resolve and send UUID arrays.
  if (input.primaryMuscleGroups !== undefined)
    payload.primary_muscles = input.primaryMuscleGroups;
  if (input.secondaryMuscleGroups !== undefined)
    payload.secondary_muscles = input.secondaryMuscleGroups;
  if (input.equipment !== undefined)
    payload.equipment_required = input.equipment;
  return payload;
}

// -- Subscription wire-format mapping --
//
// The backend's `subscription_tiers` rows surface decimal-string prices
// (Postgres numeric / decimal columns) over the wire; the adapter parses
// them to numbers at this boundary so the rest of the mobile app
// (containers / presenters / domain services) only ever sees `number`.

/**
 * Raw row shape returned by `GET /subscription-tiers`. Carries decimal-
 * string prices and JSONB features as the backend emits them.
 */
type WireSubscriptionTier = {
  tierName: SubscriptionTier["tierName"];
  displayName: string;
  description: string | null;
  /** Wire format is decimal string ("9.99"); parsed at this boundary. */
  priceMonthly: string | number;
  priceYearly: string | number | null;
  currency: string;
  features: Record<string, unknown>;
  workoutLimit: number | null;
  aiAccess: boolean;
  aiWorkoutLimit: number;
  gymBuddyAccess: boolean;
  trainerClientLimit: number | null;
  isTrainerTier: boolean;
  analyticsAccess: boolean;
  exportAccess: boolean;
  stripePriceIdMonthly: string | null;
  stripePriceIdYearly: string | null;
};

function parseDecimal(value: string | number): number {
  return typeof value === "number" ? value : Number.parseFloat(value);
}

/**
 * Map the wire `AppNotification` onto the domain `Notification`. Keeps the
 * field-name reconciliation (`message`→`body`, `data.deepLink`→`deepLink`)
 * at the adapter boundary so the rest of the app speaks the domain shape.
 * `type` is passed through as a raw string — an unknown/future enum value
 * reaches the forward-compatible renderer rather than being rejected.
 */
export function mapApiNotification(api: ApiNotification): Notification {
  const data = api.data ?? {};
  // Producers are inconsistent: DB triggers emit `data.deeplink` (lowercase)
  // while handlers/spec use `data.deepLink`. Tolerate both so trigger-emitted
  // deep links (trainer requests, client-accepted, etc.) actually route.
  const rawDeepLink =
    (data as Record<string, unknown>).deepLink ??
    (data as Record<string, unknown>).deeplink;
  return {
    id: api.id,
    type: api.type,
    title: api.title,
    body: api.message ?? "",
    deepLink: typeof rawDeepLink === "string" ? rawDeepLink : null,
    data: api.data ?? {},
    relatedEntityType: api.relatedEntityType ?? null,
    relatedEntityId: api.relatedEntityId ?? null,
    readAt: api.readAt ?? null,
    createdAt: api.createdAt,
  };
}

export function mapSubscriptionTier(
  raw: WireSubscriptionTier,
): SubscriptionTier {
  return {
    tierName: raw.tierName,
    displayName: raw.displayName,
    description: raw.description,
    priceMonthly: parseDecimal(raw.priceMonthly),
    priceYearly:
      raw.priceYearly === null ? null : parseDecimal(raw.priceYearly),
    currency: raw.currency,
    features: raw.features,
    workoutLimit: raw.workoutLimit,
    aiAccess: raw.aiAccess,
    aiWorkoutLimit: raw.aiWorkoutLimit,
    gymBuddyAccess: raw.gymBuddyAccess,
    trainerClientLimit: raw.trainerClientLimit,
    isTrainerTier: raw.isTrainerTier,
    analyticsAccess: raw.analyticsAccess,
    exportAccess: raw.exportAccess,
    stripePriceIdMonthly: raw.stripePriceIdMonthly,
    stripePriceIdYearly: raw.stripePriceIdYearly,
  };
}

/**
 * Wire shape returned by `POST /subscriptions`. snake_case fields as
 * the backend emits them. Includes the M10 discriminators added to
 * the response surface.
 */
type WireCreateSubscriptionResponse = {
  success: true;
  requires_action: boolean;
  subscription_id: string;
  stripe_subscription_id: string;
  trial_ends_at: string | null;
  next_billing_date: string | null;
  payment_status: string;
  client_secret?: string;
  reinstated?: boolean;
  // M10 additions
  change_type: "new" | "upgrade" | "downgrade" | "reinstate" | "cycle_change";
  scheduled: boolean;
  effective_at: string | null;
  is_trial: boolean;
};

export function mapCreateSubscriptionResponse(
  raw: WireCreateSubscriptionResponse,
): CreateSubscriptionResult {
  const result: CreateSubscriptionResult = {
    success: true,
    requiresAction: raw.requires_action,
    subscriptionId: raw.subscription_id,
    stripeSubscriptionId: raw.stripe_subscription_id,
    trialEndsAt: raw.trial_ends_at,
    nextBillingDate: raw.next_billing_date,
    // The wire type widens payment_status to `string` because the
    // backend's enum is the source of truth; cast at the boundary so
    // the domain shape stays strict.
    paymentStatus:
      raw.payment_status as CreateSubscriptionResult["paymentStatus"],
    changeType: raw.change_type,
    scheduled: raw.scheduled,
    effectiveAt: raw.effective_at,
    isTrial: raw.is_trial,
  };
  if (raw.client_secret !== undefined) result.clientSecret = raw.client_secret;
  if (raw.reinstated !== undefined) result.reinstated = raw.reinstated;
  return result;
}

/**
 * Wire shape returned by `POST /subscriptions/:id/cancel`. Unchanged
 * from PR #70 — M10 doesn't touch this endpoint.
 */
type WireCancelSubscriptionResponse = {
  success: true;
  cancelled_at: string;
  subscription_ends_at: string;
  message: string;
};
