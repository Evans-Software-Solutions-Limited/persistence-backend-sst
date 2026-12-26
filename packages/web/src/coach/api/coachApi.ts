import { serverErrorText, t } from "@persistence/i18n";
import { apiBase } from "@/admin/adminApi";
import {
  endSession,
  getAccessToken,
  loadSession,
  refreshStored,
} from "./coachAuth";
import { withLang } from "../lib/nameLanguage";
import type { PlanTargets } from "../nutrition/nutritionTypes";
import type {
  AcceptPreview,
  ClientProfile,
  ClientProfileDetail,
  ClientSettings,
  ClientFormEntry,
  ClientResource,
  ClientSetupInput,
  CoachResource,
  CoachForm,
  CoachProfile,
  DeclarationStatus,
  FormResponse,
  FormSchedule,
  FormStats,
  FormQuestion,
  IssuedInvite,
  MealPlan,
  MediaUpload,
  NewProfileInput,
  NewResourceInput,
  NewSchedule,
  SchedulePatch,
  Roster,
  SettingsPatch,
  SetupItem,
  SetupSection,
  ClientAdherence,
  ClientMealPlans,
  CoachRecipe,
  CoachRecipeDetail,
  CoachSavedMeal,
  CoachSavedMealDetail,
  FoodResult,
  RecipeInput,
  RecipePatch,
  SavedMealInput,
  SavedMealPatch,
  LibraryPlan,
  LibraryPlanList,
  PlanAssignment,
  PlanInput,
  RecipeShare,
  ChatChannel,
  ChatToken,
  ChatTranslationAnswer,
  TranslationConsent,
  WorkoutSummary,
  BodyTrendPoint,
  ResourceShares,
} from "./types";

/**
 * Fetch wrapper for the coach routes (PER-124). Every call carries the coach's
 * JWT; the API decides what the caller may do. Errors keep the server's
 * `code` (`revision_conflict`, `section_unavailable`, `declaration_required`…)
 * so containers can show the right state. A request that never reached the
 * server is `offline: true`.
 */
export class CoachApiError extends Error {
  readonly status: number;
  readonly code: string | null;
  readonly body: Record<string, unknown> | null;
  readonly offline: boolean;
  constructor(
    status: number,
    body: Record<string, unknown> | null,
    offline = false,
  ) {
    super(
      serverErrorText(body) ??
        (typeof body?.message === "string"
          ? body.message
          : offline
            ? t("webCoach:api.offline")
            : t("common:api.failedStatus", { status })),
    );
    this.name = "CoachApiError";
    this.status = status;
    this.body = body;
    this.offline = offline;
    this.code =
      typeof body?.code === "string"
        ? body.code
        : typeof body?.error === "string"
          ? body.error
          : null;
  }
}

export function isCoachApiError(e: unknown): e is CoachApiError {
  return e instanceof CoachApiError;
}

/**
 * PER-146: the API refuses every coach route without an active coach
 * subscription (403 with this code), including when one lapses mid-session.
 */
export const COACH_SUBSCRIPTION_REQUIRED = "coach_subscription_required";

export function isCoachSubscriptionRequired(e: unknown): boolean {
  return (
    isCoachApiError(e) &&
    e.status === 403 &&
    e.code === COACH_SUBSCRIPTION_REQUIRED
  );
}

const subscriptionRequiredListeners = new Set<() => void>();

/**
 * Called whenever any coach call is refused for want of a coach subscription,
 * so the workspace can leave for the coach plans page. Returns an unsubscribe.
 */
export function onCoachSubscriptionRequired(listener: () => void): () => void {
  subscriptionRequiredListeners.add(listener);
  return () => {
    subscriptionRequiredListeners.delete(listener);
  };
}

export function newIdempotencyKey(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `k-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** The sign-in couldn't be checked (Supabase Auth unreachable): try again. */
export const AUTH_UNAVAILABLE = "auth_unavailable";

export async function coachFetch<T>(
  path: string,
  init: RequestInit = {},
  fetchImpl: typeof fetch = fetch,
): Promise<T> {
  const token = await getAccessToken(fetchImpl);
  if (!token) {
    endSession();
    throw new CoachApiError(401, { message: t("webCoach:api.signedOut") });
  }
  const send = async (bearer: string): Promise<Response> => {
    try {
      return await fetchImpl(`${apiBase()}${path}`, {
        ...init,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${bearer}`,
          ...(init.headers ?? {}),
        },
      });
    } catch {
      throw new CoachApiError(0, null, true);
    }
  };
  let res = await send(token);
  if (res.status === 401) {
    // A 401 can mean an expired token, or that the API couldn't check a good
    // one while Supabase Auth is down. Only GoTrue refusing the refresh token
    // ends the session; an outage keeps it and asks the coach to try again.
    let current = loadSession();
    if (current && current.accessToken !== token) {
      // Another call already refreshed while this request was out: try its
      // token first, and only refresh again if that is refused too.
      res = await send(current.accessToken);
      if (res.status !== 401) return readBody<T>(res);
      current = loadSession();
    }
    const refreshed = current
      ? await refreshStored(current, fetchImpl)
      : ({ kind: "signedOut" } as const);
    if (refreshed.kind === "unavailable") {
      throw new CoachApiError(503, {
        code: AUTH_UNAVAILABLE,
        message: t("webCoach:api.signInUnconfirmed"),
      });
    }
    if (refreshed.kind === "signedOut") {
      // Refused by GoTrue (refreshStored has ended the session), or the coach
      // signed out while the refresh ran: never bring it back.
      throw new CoachApiError(401, { message: t("webCoach:api.signedOut") });
    }
    res = await send(refreshed.session.accessToken);
    if (res.status === 401) {
      // A token GoTrue has just issued (or another call just stored) was
      // refused: the API couldn't check it (e.g. its JWKS fetch failed), not
      // a sign-out. A real revocation shows up as rejected on the next refresh.
      throw new CoachApiError(503, {
        code: AUTH_UNAVAILABLE,
        message: t("webCoach:api.signInUnconfirmed"),
      });
    }
  }
  return readBody<T>(res);
}

async function readBody<T>(res: Response): Promise<T> {
  const text = await res.text();
  let body: Record<string, unknown> | null = null;
  try {
    body = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  } catch {
    body = null;
  }
  if (!res.ok) {
    const error = new CoachApiError(res.status, body);
    if (isCoachSubscriptionRequired(error)) {
      for (const listener of [...subscriptionRequiredListeners]) listener();
    }
    throw error;
  }
  return body as T;
}

const json = (method: string, body?: unknown, headers?: HeadersInit) => ({
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  ...(headers ? { headers } : {}),
});

type Data<T> = { data: T };

export const coachApi = {
  profile: async () => (await coachFetch<Data<CoachProfile>>("/profile")).data,

  roster: () => coachFetch<Roster>("/trainers/me/clients"),

  createProfile: async (input: NewProfileInput, idempotencyKey: string) =>
    (
      await coachFetch<Data<ClientProfile>>(
        "/trainers/me/client-profiles",
        json("POST", input, { "Idempotency-Key": idempotencyKey }),
      )
    ).data,

  profileDetail: async (id: string) =>
    (
      await coachFetch<Data<ClientProfileDetail>>(
        `/trainers/me/client-profiles/${encodeURIComponent(id)}`,
      )
    ).data,

  patchProfile: async (
    id: string,
    fields: Partial<NewProfileInput>,
    expectedRevision?: number,
  ) =>
    (
      await coachFetch<Data<ClientProfile>>(
        `/trainers/me/client-profiles/${encodeURIComponent(id)}`,
        json("PATCH", { ...fields, expectedRevision }),
      )
    ).data,

  replaceSection: async (
    id: string,
    section: SetupSection,
    items: SetupItem[],
    expectedRevision?: number,
  ) =>
    (
      await coachFetch<Data<ClientProfileDetail>>(
        `/trainers/me/client-profiles/${encodeURIComponent(id)}/setup/${section}`,
        json("PUT", {
          items: items.map((i) => ({
            refId: i.refId,
            config: i.config,
            sortOrder: i.sortOrder,
          })),
          expectedRevision,
        }),
      )
    ).data,

  copyFrom: async (
    id: string,
    source: { sourceClientId: string } | { sourceProfileId: string },
  ) =>
    (
      await coachFetch<Data<ClientProfileDetail>>(
        `/trainers/me/client-profiles/${encodeURIComponent(id)}/setup/copy-from`,
        json("POST", source),
      )
    ).data,

  preview: async (id: string) =>
    (
      await coachFetch<Data<AcceptPreview>>(
        `/trainers/me/client-profiles/${encodeURIComponent(id)}/preview`,
      )
    ).data,

  issueInvite: async (id: string, idempotencyKey: string) =>
    (
      await coachFetch<Data<IssuedInvite>>(
        `/trainers/me/client-profiles/${encodeURIComponent(id)}/invite`,
        json("POST", undefined, { "Idempotency-Key": idempotencyKey }),
      )
    ).data,

  cancelInvite: async (id: string) => {
    await coachFetch<null>(
      `/trainers/me/client-profiles/${encodeURIComponent(id)}/invite`,
      json("DELETE"),
    );
  },

  deleteProfile: async (id: string) => {
    await coachFetch<null>(
      `/trainers/me/client-profiles/${encodeURIComponent(id)}`,
      json("DELETE"),
    );
  },

  forms: async () =>
    (await coachFetch<Data<{ forms: CoachForm[] }>>("/trainers/me/forms")).data
      .forms,

  formSchedules: async () =>
    (
      await coachFetch<Data<{ schedules: FormSchedule[] }>>(
        "/trainers/me/form-schedules",
      )
    ).data.schedules,

  // ─── Forms (PER-129, C10 and C3.3) ────────────────────────────────────────

  templates: async () =>
    (
      await coachFetch<Data<{ templates?: CoachForm[] }>>(
        "/trainers/me/forms?include=templates",
      )
    ).data.templates ?? [],

  createFromTemplate: async (templateKey: string, idempotencyKey: string) =>
    (
      await coachFetch<Data<CoachForm>>(
        "/trainers/me/forms",
        json(
          "POST",
          { fromTemplateKey: templateKey },
          { "Idempotency-Key": idempotencyKey },
        ),
      )
    ).data,

  formStats: async () =>
    (await coachFetch<Data<FormStats>>("/trainers/me/forms/stats")).data,

  createForm: async (
    input: {
      title: string;
      description?: string | null;
      questions: FormQuestion[];
    },
    idempotencyKey: string,
  ) =>
    (
      await coachFetch<Data<CoachForm>>(
        "/trainers/me/forms",
        json("POST", input, { "Idempotency-Key": idempotencyKey }),
      )
    ).data,

  patchForm: async (
    id: string,
    patch: {
      title?: string;
      description?: string | null;
      questions?: FormQuestion[];
    },
    expectedRevision?: number,
  ) =>
    (
      await coachFetch<Data<CoachForm>>(
        `/trainers/me/forms/${encodeURIComponent(id)}`,
        json("PATCH", { ...patch, expectedRevision }),
      )
    ).data,

  archiveForm: async (id: string) => {
    await coachFetch<null>(
      `/trainers/me/forms/${encodeURIComponent(id)}`,
      json("DELETE"),
    );
  },

  createSchedule: async (input: NewSchedule, idempotencyKey: string) =>
    (
      await coachFetch<Data<FormSchedule>>(
        "/trainers/me/form-schedules",
        json("POST", input, { "Idempotency-Key": idempotencyKey }),
      )
    ).data,

  patchSchedule: async (
    id: string,
    patch: SchedulePatch,
    expectedRevision?: number,
  ) =>
    (
      await coachFetch<Data<FormSchedule>>(
        `/trainers/me/form-schedules/${encodeURIComponent(id)}`,
        json("PATCH", { ...patch, expectedRevision }),
      )
    ).data,

  clientForms: async (clientId: string) =>
    (
      await coachFetch<Data<ClientFormEntry[]>>(
        `/trainers/me/clients/${encodeURIComponent(clientId)}/forms`,
      )
    ).data,

  clientFormSetup: async (
    clientId: string,
    formId: string,
    input: ClientSetupInput,
  ) =>
    (
      await coachFetch<Data<ClientFormEntry | null>>(
        `/trainers/me/clients/${encodeURIComponent(clientId)}/forms/${encodeURIComponent(formId)}/setup`,
        json("PUT", input),
      )
    ).data,

  responses: async (clientId: string, cursor?: string) => {
    const q = new URLSearchParams({ limit: "50" });
    if (cursor) q.set("cursor", cursor);
    return coachFetch<{ data: FormResponse[]; nextCursor: string | null }>(
      `/trainers/me/clients/${encodeURIComponent(clientId)}/form-responses?${q}`,
    );
  },

  reviewResponse: async (
    clientId: string,
    responseId: string,
    replyText?: string,
  ) =>
    (
      await coachFetch<Data<FormResponse>>(
        `/trainers/me/clients/${encodeURIComponent(clientId)}/form-responses/${encodeURIComponent(responseId)}/review`,
        json("POST", replyText === undefined ? {} : { replyText }),
      )
    ).data,

  mealPlans: async () =>
    (await coachFetch<Data<{ plans: MealPlan[] }>>("/trainers/me/meal-plans"))
      .data.plans,

  settings: async (clientId: string) =>
    (
      await coachFetch<Data<ClientSettings>>(
        `/trainers/me/clients/${encodeURIComponent(clientId)}/settings`,
      )
    ).data,

  patchSettings: async (
    clientId: string,
    patch: SettingsPatch,
    expectedRevision?: number,
  ) =>
    (
      await coachFetch<Data<ClientSettings>>(
        `/trainers/me/clients/${encodeURIComponent(clientId)}/settings`,
        json("PATCH", { ...patch, expectedRevision }),
      )
    ).data,

  endCoaching: async (clientId: string) => {
    await coachFetch<unknown>(
      `/trainers/me/clients/${encodeURIComponent(clientId)}`,
      json("DELETE"),
    );
  },

  declaration: async () =>
    (await coachFetch<Data<DeclarationStatus>>("/trainers/me/declaration"))
      .data,

  acceptDeclaration: async (
    statementVersion: string,
    statementTextHash: string | undefined,
    idempotencyKey: string,
  ) =>
    (
      await coachFetch<Data<DeclarationStatus>>(
        "/trainers/me/declaration",
        json(
          "POST",
          { statementVersion, statementTextHash },
          { "Idempotency-Key": idempotencyKey },
        ),
      )
    ).data,

  // ─── Resources (PER-143: C3.7, C5b) ───────────────────────────────────────

  resources: async () =>
    (
      await coachFetch<Data<{ resources: CoachResource[] }>>(
        "/trainers/me/resources",
      )
    ).data.resources,

  createResource: async (input: NewResourceInput, idempotencyKey: string) =>
    (
      await coachFetch<Data<CoachResource>>(
        "/trainers/me/resources",
        json("POST", input, { "Idempotency-Key": idempotencyKey }),
      )
    ).data,

  /** Deleting from the library removes it from every client (Brad, 26 Nov). */
  archiveResource: async (id: string) => {
    await coachFetch<null>(
      `/trainers/me/resources/${encodeURIComponent(id)}`,
      json("DELETE"),
    );
  },

  assignResources: async (
    resourceIds: string[],
    clientIds: string[],
    idempotencyKey: string,
  ) =>
    (
      await coachFetch<Data<{ created: number }>>(
        "/trainers/me/resources/assign",
        json(
          "POST",
          { resourceIds, clientIds },
          { "Idempotency-Key": idempotencyKey },
        ),
      )
    ).data,

  clientResources: async (clientId: string) =>
    (
      await coachFetch<Data<{ resources: ClientResource[] }>>(
        `/trainers/me/clients/${encodeURIComponent(clientId)}/resources`,
      )
    ).data.resources,

  removeClientResource: async (clientId: string, assignmentId: string) => {
    await coachFetch<null>(
      `/trainers/me/clients/${encodeURIComponent(clientId)}/resources/${encodeURIComponent(assignmentId)}`,
      json("DELETE"),
    );
  },

  createResourceUpload: async (
    contentType: string,
    bytes: number,
    idempotencyKey: string,
  ) =>
    (
      await coachFetch<Data<MediaUpload>>(
        "/trainers/me/media/uploads",
        json(
          "POST",
          { purpose: "resource", contentType, bytes },
          { "Idempotency-Key": idempotencyKey },
        ),
      )
    ).data,

  /**
   * PUT the file straight to the private bucket. No auth header: the
   * presigned link is the credential and pins the type and size, so the
   * server's headers are sent exactly as given.
   */
  putUpload: async (
    upload: NonNullable<MediaUpload["upload"]>,
    file: Blob,
    fetchImpl: typeof fetch = fetch,
  ) => {
    let res: Response;
    try {
      res = await fetchImpl(upload.url, {
        method: upload.method,
        headers: upload.headers,
        body: file,
      });
    } catch {
      throw new CoachApiError(0, null, true);
    }
    if (!res.ok) {
      throw new CoachApiError(res.status, {
        code: "upload_failed",
        message: t("webCoach:api.uploadFailed"),
      });
    }
  },

  // ─── PER-135: meal-plan library (C1) and the Nutrition tab (C3.2) ─────────

  libraryPlans: async () =>
    (
      await coachFetch<Data<{ plans: LibraryPlan[] }>>(
        "/trainers/me/meal-plans",
      )
    ).data.plans,

  createPlan: async (input: PlanInput, idempotencyKey: string) =>
    (
      await coachFetch<Data<LibraryPlan>>(
        "/trainers/me/meal-plans",
        json("POST", input, { "Idempotency-Key": idempotencyKey }),
      )
    ).data,

  replacePlan: async (id: string, input: PlanInput, expectedRevision: number) =>
    (
      await coachFetch<Data<LibraryPlan>>(
        `/trainers/me/meal-plans/${encodeURIComponent(id)}`,
        json("PUT", { ...input, expectedRevision }),
      )
    ).data,

  archivePlan: async (id: string) => {
    await coachFetch<null>(
      `/trainers/me/meal-plans/${encodeURIComponent(id)}`,
      json("DELETE"),
    );
  },

  clientMealPlans: async (clientId: string) =>
    (
      await coachFetch<Data<ClientMealPlans>>(
        `/trainers/me/clients/${encodeURIComponent(clientId)}/meal-plans`,
      )
    ).data,

  assignPlan: async (
    clientId: string,
    planId: string,
    note: string | null,
    idempotencyKey: string,
  ) =>
    (
      await coachFetch<Data<PlanAssignment>>(
        `/trainers/me/clients/${encodeURIComponent(clientId)}/meal-plans`,
        json("POST", { planId, note }, { "Idempotency-Key": idempotencyKey }),
      )
    ).data,

  patchAssignmentNote: async (
    clientId: string,
    assignmentId: string,
    note: string | null,
  ) =>
    (
      await coachFetch<Data<PlanAssignment>>(
        `/trainers/me/clients/${encodeURIComponent(clientId)}/meal-plans/${encodeURIComponent(assignmentId)}`,
        json("PATCH", { note }),
      )
    ).data,

  removeAssignment: async (clientId: string, assignmentId: string) => {
    await coachFetch<null>(
      `/trainers/me/clients/${encodeURIComponent(clientId)}/meal-plans/${encodeURIComponent(assignmentId)}`,
      json("DELETE"),
    );
  },

  /** PER-205 (C3.2a Edit targets): null clears them (the client's own target). */
  setPlanTargets: async (
    clientId: string,
    assignmentId: string,
    targets: PlanTargets | null,
  ) =>
    (
      await coachFetch<Data<{ targets: PlanTargets | null }>>(
        `/trainers/me/clients/${encodeURIComponent(clientId)}/meal-plans/${encodeURIComponent(assignmentId)}/targets`,
        json("PUT", { targets }),
      )
    ).data.targets,

  /**
   * PER-205 ("Days without a plan" Edit): the client's own target, through
   * the coach target route. `waterCups` is the client's current value, kept.
   */
  setClientTarget: async (
    clientId: string,
    target: PlanTargets & { waterCups: number },
  ) => {
    await coachFetch<unknown>(
      `/trainers/me/clients/${encodeURIComponent(clientId)}/nutrition/target`,
      json("PUT", target),
    );
  },

  shareRecipe: async (clientId: string, recipeId: string) =>
    (
      await coachFetch<Data<RecipeShare>>(
        `/trainers/me/clients/${encodeURIComponent(clientId)}/recipes/${encodeURIComponent(recipeId)}/share`,
        json("POST"),
      )
    ).data,

  recipes: async () => (await coachFetch<Data<CoachRecipe[]>>("/recipes")).data,

  savedMeals: async () =>
    (await coachFetch<Data<CoachSavedMeal[]>>("/meals")).data,

  /** The coach's own recipe with its ingredients (404 when not theirs). */
  recipe: async (id: string) =>
    (
      await coachFetch<Data<CoachRecipeDetail>>(
        `/recipes/${encodeURIComponent(id)}`,
      )
    ).data,

  /** A recipe in the coach's own library; the API works out its totals. */
  createRecipe: async (input: RecipeInput) =>
    (await coachFetch<Data<CoachRecipe>>("/recipes", json("POST", input))).data,

  /** Edit a recipe; `ingredients` replaces the list and the API re-totals. */
  updateRecipe: async (id: string, patch: RecipePatch) =>
    (
      await coachFetch<Data<CoachRecipe>>(
        `/recipes/${encodeURIComponent(id)}`,
        json("PUT", patch),
      )
    ).data,

  /** The coach's own saved meal with each food or recipe in it. */
  savedMeal: async (id: string) =>
    (
      await coachFetch<Data<CoachSavedMealDetail>>(
        `/meals/${encodeURIComponent(id)}`,
      )
    ).data,

  /** A saved meal in the coach's own library; the API works out its totals. */
  createSavedMeal: async (input: SavedMealInput) =>
    (await coachFetch<Data<CoachSavedMeal>>("/meals", json("POST", input)))
      .data,

  /** Edit a saved meal; `items` replaces the list and the API re-totals. */
  updateSavedMeal: async (id: string, patch: SavedMealPatch) =>
    (
      await coachFetch<Data<CoachSavedMeal>>(
        `/meals/${encodeURIComponent(id)}`,
        json("PUT", patch),
      )
    ).data,

  searchFoods: async (query: string) =>
    (
      await coachFetch<Data<FoodResult[]>>(
        `/foods?${new URLSearchParams({ query })}`,
      )
    ).data,

  clientAdherence: async (clientId: string) =>
    (
      await coachFetch<Data<ClientAdherence>>(
        `/trainers/me/clients/${encodeURIComponent(clientId)}/adherence?window=7d`,
      )
    ).data,

  // PER-136: coach-client messages (BE-E1b). Not under /trainers/me: both
  // coaches and athletes call these, and the API authorizes them itself.
  chatToken: async () =>
    (await coachFetch<Data<ChatToken>>("/chat/token", json("POST"))).data,

  /** PER-246: which clients have agreed to translation. */
  translationConsents: async () =>
    (await coachFetch<Data<TranslationConsent[]>>("/translation-consents"))
      .data,

  /** PER-246: ask again for a message's translation. */
  retryChatTranslation: async (channelId: string, messageId: string) =>
    (
      await coachFetch<Data<ChatTranslationAnswer>>(
        `/chat/channels/${encodeURIComponent(channelId)}/messages/${encodeURIComponent(messageId)}/translation`,
        json("POST"),
      )
    ).data,

  chatChannels: async () =>
    (await coachFetch<Data<ChatChannel[]>>("/chat/channels")).data,

  /** The coach's own workouts, for linking one in a message (PER-136). */
  workouts: async () =>
    (
      await coachFetch<{ data: WorkoutSummary[] }>(
        withLang("/workouts?type=mine&limit=100&ownerLibraryOnly=true"),
      )
    ).data,

  /** PER-127 (C8a Weight line): a client's weigh-ins over the last 7 days. */
  clientBodyTrend: async (clientId: string) =>
    (
      await coachFetch<Data<BodyTrendPoint[]>>(
        `/clients/${encodeURIComponent(clientId)}/body-trend?window=7d`,
      )
    ).data,
  /** PER-155: which clients currently have each library resource (C5b). */
  resourceShares: async () =>
    (
      await coachFetch<Data<{ sharedWith: ResourceShares[] }>>(
        "/trainers/me/resources/shared-with",
      )
    ).data.sharedWith,
  /**
   * PER-211 (C5b Replace file): change a resource's file (a finished upload's
   * `mediaId`), link or name. `expectedRevision` makes an edit made
   * elsewhere answer 409 `revision_conflict` instead of being overwritten.
   */
  updateResource: async (
    id: string,
    patch: {
      title?: string;
      url?: string;
      mediaId?: string;
      expectedRevision?: number;
    },
  ) =>
    (
      await coachFetch<Data<CoachResource>>(
        `/trainers/me/resources/${encodeURIComponent(id)}`,
        json("PATCH", patch),
      )
    ).data,
  /**
   * PER-210 (C5a): the meal-plan library with each plan's client count
   * (PER-197 `clientCounts`), for the Library's Clients column and pill.
   */
  libraryPlanList: async (): Promise<LibraryPlanList> => {
    const { data } = await coachFetch<Data<LibraryPlanList>>(
      "/trainers/me/meal-plans",
    );
    return { plans: data.plans, clientCounts: data.clientCounts };
  },
};

export type CoachApi = typeof coachApi;
