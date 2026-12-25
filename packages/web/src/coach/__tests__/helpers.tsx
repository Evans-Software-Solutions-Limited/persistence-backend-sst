/* eslint-disable react-refresh/only-export-components -- test helpers */
import { useEffect, type ReactElement } from "react";
import { render } from "@testing-library/react";
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  parsePath,
} from "react-router";
import {
  QueryClient,
  QueryClientProvider,
  onlineManager,
} from "@tanstack/react-query";
import {
  ClientWorkoutApiContext,
  type ClientWorkoutApi,
} from "../clients/workout/api";
import {
  fakeClientWorkoutApi,
  type FakeClientWorkoutApi,
} from "./clientWorkoutFixtures";
import { vi } from "vitest";
import { CoachApiError, type CoachApi } from "../api/coachApi";
import type {
  ClientFormEntry,
  ClientProfileDetail,
  ClientResource,
  ClientSettings,
  CoachForm,
  CoachResource,
  FormResponse,
  FormSchedule,
  FormStats,
  MealPlan,
  Roster,
} from "../api/types";
import { TranslationConsentsProvider } from "../translation/TranslationConsents";
import { CoachApiContext } from "../hooks/coachQueries";
import { SectionsApiContext, type SectionsApi } from "../clients/sections/api";
import { PhotosApiContext, type PhotosApi } from "../photos/api";
import {
  ADHERENCE,
  CLIENT_MEAL_PLANS,
  FOODS,
  LIBRARY_PLANS,
  RECIPES,
  SAVED_MEALS,
} from "./mealPlanFixtures";
import {
  NotificationsApiContext,
  type NotificationsApi,
} from "../notifications/api";
import {
  fakeNotificationsApi,
  type FakeNotificationsApi,
} from "./notificationsFixtures";
import { LibraryApiContext, type LibraryApi } from "../library/api";
import { fakeLibraryApi, type FakeLibraryApi } from "./libraryFixtures";
import { TrainingApiContext, type TrainingApi } from "../training/api";
import { fakeTrainingApi } from "./trainingFixtures";
import {
  AiSummaryApiContext,
  type AiSummaryApi,
} from "../clients/aiSummary/api";

/** Shared fixtures and a fake API for the coach container tests. */

export const PROFILE_ID = "11111111-1111-4111-8111-111111111111";
export const CLIENT_ID = "22222222-2222-4222-8222-222222222222";

export function detail(
  over: Partial<ClientProfileDetail> = {},
): ClientProfileDetail {
  return {
    id: PROFILE_ID,
    displayName: "Lena Ortiz",
    contactEmail: "lena.ortiz@example.com",
    contactPhone: null,
    goal: "First pull-up, then a strength base",
    privateNotes: "Desk job, left shoulder tight.",
    status: "invited",
    clientId: null,
    relationshipId: null,
    acceptedAt: null,
    cancelledAt: null,
    revision: 3,
    createdAt: "2026-11-20T10:00:00.000Z",
    updatedAt: "2026-11-20T10:00:00.000Z",
    setup: {},
    invite: null,
    ...over,
  };
}

export const FORMS: CoachForm[] = [
  {
    id: "f-goals",
    title: "New client: goals and health",
    description: null,
    archivedAt: null,
    version: {
      id: "v1",
      version: 1,
      questions: Array.from({ length: 14 }, (_, i) => ({
        id: `q${i}`,
        type: i === 0 ? "long_text" : "yes_no",
        prompt:
          i === 0 ? "What do you want from coaching?" : `Question ${i + 1}`,
        required: true,
      })),
    },
  },
  {
    id: "f-life",
    title: "Lifestyle and schedule",
    description: null,
    archivedAt: null,
    version: {
      id: "v2",
      version: 1,
      questions: Array.from({ length: 9 }, (_, i) => ({
        id: `l${i}`,
        type: "short_text",
        prompt: `Life ${i + 1}`,
        required: false,
      })),
    },
  },
  {
    id: "f-weekly",
    title: "Weekly check-in",
    description: null,
    archivedAt: null,
    version: {
      id: "v3",
      version: 1,
      questions: [
        { id: "w1", type: "scale", prompt: "Energy this week", required: true },
      ],
    },
  },
];

export const SCHEDULES: FormSchedule[] = [
  {
    id: "s-weekly",
    formId: "f-weekly",
    trigger: "weekly",
    audience: "selected",
    weekday: 7,
    timeLocal: "09:00",
    dueAfterHours: 27,
    reminders: [{ afterHours: 9 }, { afterHours: 24 }],
    status: "active",
  },
];

export const PLANS: MealPlan[] = [
  {
    id: "p-train",
    name: "Training day meals",
    totals: { kcal: 2450, proteinG: 180, carbsG: 250, fatG: 70 },
    meals: [1, 2, 3, 4, 5].map((n) => ({ id: `m${n}`, name: `Meal ${n}` })),
  },
];

export const ROSTER: Roster = {
  data: [
    {
      id: CLIENT_ID,
      name: "Sam Patel",
      initials: "SP",
      avatarUrl: null,
      status: "active",
      programLabel: "Lean bulk · Wk 6 / 12",
      lastSeenAt: null,
    },
  ],
  invited: [
    {
      profileId: PROFILE_ID,
      displayName: "Lena Ortiz",
      goal: "First pull-up, then a strength base",
      inviteExpiresAt: "2099-01-01T00:00:00.000Z",
      inviteStatus: "active",
      readyCount: 2,
    },
  ],
};

export function settings(over: Partial<ClientSettings> = {}): ClientSettings {
  return {
    relationshipId: "rel-1",
    clientId: CLIENT_ID,
    trackTraining: false,
    trackCalories: true,
    sessionsPerWeek: null,
    features: {
      nutrition: true,
      checkIns: true,
      photos: true,
      habits: true,
      messages: true,
      resources: true,
      trainingPlan: true,
      workoutLogging: true,
      mealPlans: true,
      aiSummary: true,
    },
    alertMode: "default",
    revision: 4,
    updatedAt: null,
    ...over,
  };
}

export function apiError(
  status: number,
  body: Record<string, unknown> | null,
  offline = false,
) {
  return new CoachApiError(status, body, offline);
}

// ─── PER-129 forms fixtures ──────────────────────────────────────────────────

export const STATS: FormStats = {
  forms: [
    {
      formId: "f-weekly",
      reached: 2,
      done: 1,
      outstanding: 1,
      clients: [
        {
          clientId: "c-tom",
          name: "Tom Reid",
          requestId: "r-tom",
          status: "pending",
          late: false,
          sentAt: "2026-11-22T09:00:00.000Z",
          dueAt: "2026-11-23T12:00:00.000Z",
          completedAt: null,
          remindersSent: 1,
          lastReminderAt: "2026-11-22T18:00:00.000Z",
        },
        {
          clientId: CLIENT_ID,
          name: "Sam Patel",
          requestId: "r-sam",
          status: "done",
          late: false,
          sentAt: "2026-11-22T09:00:00.000Z",
          dueAt: "2026-11-23T12:00:00.000Z",
          completedAt: "2026-11-22T10:14:00.000Z",
          remindersSent: 0,
          lastReminderAt: null,
        },
      ],
    },
  ],
  totals: {
    forms: 3,
    repeating: 1,
    outstanding: 1,
    onTimeRate: 0.86,
    onTimeSample: 7,
  },
};

const WEEKLY_QUESTIONS = [
  { id: "w1", type: "scale", prompt: "Energy this week", required: true },
  {
    id: "w2",
    type: "number",
    prompt: "Sleep, average",
    required: false,
    unit: "h",
  },
  { id: "w3", type: "short_text", prompt: "Stress", required: false },
];

export function response(over: Partial<FormResponse> = {}): FormResponse {
  return {
    id: "resp-1",
    requestId: "req-1",
    formId: "f-weekly",
    title: "Weekly check-in",
    trigger: "weekly",
    periodKey: "2026-W47",
    sentAt: "2026-11-22T09:00:00.000Z",
    submittedAt: "2026-11-22T10:14:00.000Z",
    late: false,
    answers: { w1: 4, w2: 6.5, w3: "Work deadline" },
    reviewedAt: null,
    replyText: null,
    version: { id: "v3", version: 1, questions: WEEKLY_QUESTIONS },
    ...over,
  };
}

export const RESPONSES: FormResponse[] = [
  response(),
  response({
    id: "resp-0",
    requestId: "req-0",
    periodKey: "2026-W46",
    submittedAt: "2026-11-15T10:00:00.000Z",
    answers: { w1: 3, w2: 7, w3: "Fine" },
    reviewedAt: "2026-11-15T12:00:00.000Z",
    replyText: "Nice week",
  }),
];

export const CLIENT_FORMS: ClientFormEntry[] = [
  {
    form: { id: "f-weekly", title: "Weekly check-in", archivedAt: null },
    rule: {
      scheduleId: "s-weekly",
      trigger: "weekly",
      audience: "selected",
      status: "active",
      clientStatus: "active",
      weekday: 7,
      timeLocal: "09:00",
      dueAfterHours: 27,
      reminders: [{ afterHours: 9 }],
      override: null,
    },
    rules: [],
    lastDoneAt: "2026-11-22T10:14:00.000Z",
    lastSentAt: "2026-11-22T09:00:00.000Z",
    pendingRequestId: null,
    state: "done",
  },
  {
    form: { id: "f-goals", title: "Progress review", archivedAt: null },
    rule: {
      scheduleId: "s-once",
      trigger: "once",
      audience: "selected",
      status: "active",
      clientStatus: "active",
      weekday: null,
      timeLocal: null,
      dueAfterHours: null,
      reminders: [],
      override: null,
    },
    rules: [],
    lastDoneAt: null,
    lastSentAt: "2026-11-20T09:00:00.000Z",
    pendingRequestId: "req-x",
    state: "notDoneYet",
  },
];

export type FakeApi = { [K in keyof CoachApi]: ReturnType<typeof vi.fn> };

export function fakeApi(over: Partial<FakeApi> = {}): FakeApi {
  const api: FakeApi = {
    profile: vi.fn().mockResolvedValue({
      id: "coach-1",
      fullName: "Ellie Hart",
      avatarUrl: null,
      role: "personal_trainer",
    }),
    roster: vi.fn().mockResolvedValue(ROSTER),
    createProfile: vi.fn(),
    profileDetail: vi.fn().mockResolvedValue(detail()),
    patchProfile: vi.fn(),
    replaceSection: vi.fn(),
    copyFrom: vi.fn(),
    preview: vi.fn().mockResolvedValue({
      sections: [],
      welcomeMessage: "Hi Lena, excited to start.",
      programmes: [],
      plans: [],
      forms: [],
    }),
    issueInvite: vi.fn().mockResolvedValue({
      code: "LN4Q8T",
      link: "persistencemobile://accept-invite?code=LN4Q8T",
      expiresAt: "2099-01-01T00:00:00.000Z",
    }),
    cancelInvite: vi.fn().mockResolvedValue(undefined),
    deleteProfile: vi.fn(),
    forms: vi.fn().mockResolvedValue(FORMS),
    formSchedules: vi.fn().mockResolvedValue(SCHEDULES),
    mealPlans: vi.fn().mockResolvedValue(PLANS),
    templates: vi.fn().mockResolvedValue([]),
    createFromTemplate: vi.fn(),
    formStats: vi.fn().mockResolvedValue(STATS),
    createForm: vi.fn(),
    patchForm: vi.fn(),
    archiveForm: vi.fn(),
    createSchedule: vi.fn(),
    patchSchedule: vi.fn(),
    clientForms: vi.fn().mockResolvedValue(CLIENT_FORMS),
    clientFormSetup: vi.fn(),
    responses: vi.fn().mockResolvedValue({ data: RESPONSES, nextCursor: null }),
    reviewResponse: vi.fn(),
    settings: vi.fn().mockResolvedValue(settings()),
    patchSettings: vi.fn(),
    endCoaching: vi.fn().mockResolvedValue(undefined),
    declaration: vi.fn().mockResolvedValue({
      currentVersion: "2026-11-v1",
      acceptedVersion: "2026-11-v1",
      acceptedAt: "2026-11-20T00:00:00.000Z",
    }),
    acceptDeclaration: vi.fn().mockResolvedValue({
      currentVersion: "2026-11-v1",
      acceptedVersion: "2026-11-v1",
      acceptedAt: "2026-11-23T00:00:00.000Z",
    }),
    // PER-143 resources.
    resources: vi.fn().mockResolvedValue(LIBRARY),
    createResource: vi.fn(),
    archiveResource: vi.fn().mockResolvedValue(undefined),
    assignResources: vi.fn().mockResolvedValue({ created: 1 }),
    clientResources: vi.fn().mockResolvedValue(CLIENT_RESOURCES),
    removeClientResource: vi.fn().mockResolvedValue(undefined),
    createResourceUpload: vi.fn(),
    putUpload: vi.fn().mockResolvedValue(undefined),
    // PER-135: meal-plan library and the Nutrition tab.
    libraryPlans: vi.fn().mockResolvedValue(LIBRARY_PLANS),
    createPlan: vi.fn(),
    replacePlan: vi.fn(),
    archivePlan: vi.fn().mockResolvedValue(undefined),
    clientMealPlans: vi.fn().mockResolvedValue(CLIENT_MEAL_PLANS),
    assignPlan: vi.fn(),
    patchAssignmentNote: vi.fn(),
    removeAssignment: vi.fn().mockResolvedValue(undefined),
    // PER-205: Edit targets and Days without a plan.
    setPlanTargets: vi.fn().mockResolvedValue(null),
    setClientTarget: vi.fn().mockResolvedValue(undefined),
    shareRecipe: vi.fn(),
    recipes: vi.fn().mockResolvedValue(RECIPES),
    savedMeals: vi.fn().mockResolvedValue(SAVED_MEALS),
    searchFoods: vi.fn().mockResolvedValue(FOODS),
    recipe: vi.fn().mockImplementation(async (id: string) => ({
      ...RECIPES.find((r) => r.id === id)!,
      instructions: null,
      ingredients: [],
    })),
    createRecipe: vi.fn(),
    updateRecipe: vi.fn(),
    savedMeal: vi.fn().mockImplementation(async (id: string) => ({
      ...SAVED_MEALS.find((m) => m.id === id)!,
      items: [],
    })),
    createSavedMeal: vi.fn(),
    updateSavedMeal: vi.fn(),
    clientAdherence: vi.fn().mockResolvedValue(ADHERENCE),
    // PER-136: no conversations unless a test adds some.
    chatToken: vi.fn().mockResolvedValue({
      apiKey: "stream-key",
      userId: "coach-1",
      token: "stream-token",
      expiresAt: "2099-01-01T00:00:00.000Z",
    }),
    // PER-246: translation is switched off unless a test turns it on.
    translationConsents: vi.fn().mockResolvedValue([]),
    retryChatTranslation: vi.fn().mockRejectedValue(new Error("off")),
    chatChannels: vi.fn().mockResolvedValue([]),
    workouts: vi.fn().mockResolvedValue([{ id: "w-upper", name: "Upper B" }]),
    // PER-127: no weigh-ins unless a test adds some.
    clientBodyTrend: vi.fn().mockResolvedValue([]),
    // PER-155: the first resource is with Sam; the others with nobody.
    resourceShares: vi
      .fn()
      .mockResolvedValue([{ resourceId: "res-1", clientIds: [CLIENT_ID] }]),
    // PER-211: Replace file / link.
    updateResource: vi.fn(),
    // PER-210: the library with client counts. The plans follow whatever
    // `libraryPlans` returns, so a test overriding that one changes both.
    libraryPlanList: vi.fn(async () => ({
      plans: (await (api.libraryPlans as () => Promise<unknown>)()) as unknown,
      clientCounts: { "plan-train": 3 },
    })),
    ...over,
  };
  return api;
}

// ─── PER-143 resources fixtures ──────────────────────────────────────────────

export function resource(over: Partial<CoachResource> = {}): CoachResource {
  return {
    id: "res-1",
    kind: "file",
    title: "Shopping list · lean bulk",
    url: null,
    mediaId: "media-1",
    mime: "application/pdf",
    bytes: 2_516_582,
    revision: 1,
    archivedAt: null,
    createdAt: "2026-10-20T09:00:00.000Z",
    updatedAt: "2026-10-20T09:00:00.000Z",
    ...over,
  };
}

export const LIBRARY: CoachResource[] = [
  resource(),
  resource({
    id: "res-2",
    kind: "link",
    title: "Studio booking page",
    url: "https://www.studio.example/book",
    mediaId: null,
    mime: null,
    bytes: null,
    createdAt: "2026-10-06T09:00:00.000Z",
  }),
  resource({
    id: "res-3",
    title: "Hip hinge drill",
    mime: "image/png",
    bytes: 860_000,
    mediaId: "media-3",
    createdAt: "2026-09-15T09:00:00.000Z",
  }),
];

export const CLIENT_RESOURCES: ClientResource[] = [
  {
    assignmentId: "as-1",
    clientId: CLIENT_ID,
    resource: LIBRARY[0]!,
    assignedAt: "2026-10-20T10:00:00.000Z",
    openedAt: "2026-10-21T08:00:00.000Z",
  },
  {
    assignmentId: "as-2",
    clientId: CLIENT_ID,
    resource: LIBRARY[1]!,
    assignedAt: "2026-10-06T10:00:00.000Z",
    openedAt: null,
  },
];

let lastPath = "";
let lastState: unknown = null;
export const currentPath = () => lastPath;
export const currentState = () => lastState;

function LocationSpy() {
  const loc = useLocation();
  useEffect(() => {
    lastPath = loc.pathname + loc.search;
    lastState = loc.state;
  }, [loc]);
  return null;
}

/** Render a coach screen at `route`, matched by `path`, with a fake API. */
export function renderCoach(
  ui: ReactElement,
  {
    route,
    path,
    api,
    notifications = fakeNotificationsApi(),
    library = fakeLibraryApi(),
    sections = fakeSectionsApi(),
    photos = fakePhotosApi(),
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    }),
    training = fakeTrainingApi(),
    aiSummary = fakeAiSummaryApi(),
    clientWorkouts = fakeClientWorkoutApi(),
    state = null,
  }: {
    route: string;
    /** PER-262: the router state it opens with. */
    state?: unknown;
    /** PER-262: one client's workouts (none by default). */
    clientWorkouts?: FakeClientWorkoutApi;
    path: string;
    api: FakeApi;
    /** PER-131: the notifications routes (a quiet fake by default). */
    notifications?: FakeNotificationsApi;
    /** PER-152: programmes and workouts (none by default). */
    library?: FakeLibraryApi;
    /** PER-159: the Overview / Training section reads (empty by default). */
    sections?: FakeSectionsApi;
    /** PER-159: the photo route the Overview reads (no sets by default). */
    photos?: FakePhotosApi;
    queryClient?: QueryClient;
    /** PER-142: the training-review read (an empty week by default). */
    training?: TrainingApi;
    /** PER-128: the AI weekly summary read (a first week by default). */
    aiSummary?: FakeAiSummaryApi;
  },
) {
  lastPath = route;
  const utils = render(
    <QueryClientProvider client={queryClient}>
      <CoachApiContext.Provider value={api as unknown as CoachApi}>
        <NotificationsApiContext.Provider
          value={notifications as unknown as NotificationsApi}
        >
          <LibraryApiContext.Provider value={library as unknown as LibraryApi}>
            <TrainingApiContext.Provider value={training}>
              <SectionsApiContext.Provider
                value={sections as unknown as SectionsApi}
              >
                <PhotosApiContext.Provider
                  value={photos as unknown as PhotosApi}
                >
                  <AiSummaryApiContext.Provider
                    value={aiSummary as unknown as AiSummaryApi}
                  >
                    <ClientWorkoutApiContext.Provider
                      value={clientWorkouts as unknown as ClientWorkoutApi}
                    >
                      <MemoryRouter
                        initialEntries={[{ ...parsePath(route), state }]}
                      >
                        <TranslationConsentsProvider>
                          <div className="persistence-coach">
                            <Routes>
                              <Route path={path} element={ui} />
                              <Route path="*" element={<p>elsewhere</p>} />
                            </Routes>
                          </div>
                        </TranslationConsentsProvider>
                        <LocationSpy />
                      </MemoryRouter>
                    </ClientWorkoutApiContext.Provider>
                  </AiSummaryApiContext.Provider>
                </PhotosApiContext.Provider>
              </SectionsApiContext.Provider>
            </TrainingApiContext.Provider>
          </LibraryApiContext.Provider>
        </NotificationsApiContext.Provider>
      </CoachApiContext.Provider>
    </QueryClientProvider>,
  );
  return { ...utils, queryClient };
}

export function setOnline(online: boolean) {
  Object.defineProperty(window.navigator, "onLine", {
    configurable: true,
    get: () => online,
  });
  window.dispatchEvent(new Event(online ? "online" : "offline"));
  onlineManager.setOnline(online);
}

// ─── PER-159: Overview / Training section reads ─────────────────────────────

export type FakeSectionsApi = {
  [K in keyof SectionsApi]: ReturnType<typeof vi.fn>;
};

/** Every section read answers with nothing in it. */
export function fakeSectionsApi(
  over: Partial<FakeSectionsApi> = {},
): FakeSectionsApi {
  return {
    trainingWeek: vi.fn().mockResolvedValue({
      timezone: "Europe/London",
      from: "2026-10-22",
      to: "2026-10-28",
      days: [],
      sessions: [],
      totals: { workouts: 0, durationSeconds: 0, volumeKg: 0, sets: 0 },
      prs: 0,
      sessionsTarget: null,
      asOf: "2026-10-28T12:00:00.000Z",
    }),
    habitsWeek: vi.fn().mockResolvedValue({
      from: "2026-10-22",
      to: "2026-10-28",
      habits: [],
      asOf: "2026-10-28T12:00:00.000Z",
    }),
    coachChanges: vi
      .fn()
      .mockResolvedValue({ changes: [], asOf: "2026-10-28T12:00:00.000Z" }),
    clientDetail: vi.fn().mockResolvedValue({ goal: null, prs: [], notes: [] }),
    bodyTrend: vi.fn().mockResolvedValue([]),
    // PER-221: nothing expected, so the section isn't drawn.
    expectedWeek: vi.fn().mockResolvedValue({
      workout: null,
      forms: [],
      asOf: "2026-10-28T12:00:00.000Z",
    }),
    ...over,
  };
}

export type FakePhotosApi = {
  [K in keyof PhotosApi]: ReturnType<typeof vi.fn>;
};

export function fakePhotosApi(
  over: Partial<FakePhotosApi> = {},
): FakePhotosApi {
  return {
    clientPhotos: vi
      .fn()
      .mockResolvedValue({ sets: [], asOf: "2026-10-28T12:00:00.000Z" }),
    ...over,
  };
}

// ─── PER-128: the AI weekly summary read ────────────────────────────────────

export type FakeAiSummaryApi = {
  [K in keyof AiSummaryApi]: ReturnType<typeof vi.fn>;
};

/** By default every client is in their first week. */
export function fakeAiSummaryApi(
  over: Partial<FakeAiSummaryApi> = {},
): FakeAiSummaryApi {
  return {
    summary: vi.fn().mockResolvedValue({
      state: "firstWeek",
      firstSummaryOn: "2026-11-09",
      summary: null,
      coversDate: "2026-10-28",
      generatedAt: null,
      canManualRefresh: false,
      headline: null,
      areas: [],
      ask: null,
      weekOfProgramme: null,
      refreshing: false,
    }),
    ...over,
  };
}
