/**
 * Hand-kept mirrors of the core API shapes the web coach workspace reads
 * (PER-124). The source of truth is the backend; each type names its handler.
 * Deliberately not `eden.ts`: `treaty<CoreApi>` is at the TS2589 ceiling.
 */

import type { NutritionWeek, PlanTargets } from "../nutrition/nutritionTypes";

// ─── Profile (GET /profile — profiles/get/profilesGetHandler.ts) ────────────

export type ProfileRole =
  | "user"
  | "personal_trainer"
  | "physiotherapist"
  | "admin";

export interface CoachProfile {
  id: string;
  fullName: string | null;
  avatarUrl: string | null;
  role: ProfileRole;
  /** PER-246: null until it is known. */
  language?: "en" | "de" | null;
}

/** Same set as `TRAINER_ROLES` in coaching/clientProfileRepository.ts. */
export const COACH_ROLES: ReadonlySet<ProfileRole> = new Set([
  "personal_trainer",
  "physiotherapist",
  "admin",
]);

// ─── Roster (GET /trainers/me/clients — trainersClientsListHandler.ts) ──────

export interface RosterClient {
  id: string;
  name: string;
  initials: string;
  avatarUrl: string | null;
  status: "active" | "pending";
  programLabel: string | null;
  lastSeenAt: string | null;
  /** The newest live programme's end date (YYYY-MM-DD), if any. */
  programEndDate?: string | null;
  /** The legacy 28-day band, for servers without per-area adherence. */
  band?: "strong" | "wobbling" | "atRisk" | "crisis" | null;
  relationshipId?: string | null;
  initiatedBy?: "trainer" | "client" | null;
  /**
   * PER-114 / PER-127: per tracked area over the last 7 days. `{}` = nothing
   * tracked; null for a pending client; absent from an older server.
   */
  adherenceByArea?: AdherenceByArea | null;
  /**
   * PER-188 / PER-226: the check-in line ("Sun · to review", "Overdue 3 d").
   * null for a pending client or nothing to show; absent from older servers.
   */
  checkIn?: RosterCheckIn | null;
  /**
   * PER-202: every live programme this coach assigned, newest start first.
   * `[]` for none or a pending client; absent from older servers.
   */
  programmes?: RosterProgramme[];
  /** PER-226: "In person" / "Online" chips. null for a pending client. */
  delivery?: "in_person" | "online" | null;
  /**
   * PER-208: where an in-person client trains ("Studio A"), from the booked
   * session's place. null when online or unknown; absent from older servers.
   */
  deliveryPlace?: string | null;
}

export interface RosterCheckIn {
  state: "toReview" | "overdue" | "reviewed";
  /** ISO time the line reads its day from (the due time when overdue). */
  at: string;
}

export interface RosterProgramme {
  name: string;
  week: number;
  /** null when indefinite. */
  weeks: number | null;
  /** YYYY-MM-DD; null when indefinite. */
  endDate: string | null;
}

export type InviteStatus = "active" | "used" | "expired";

export interface InvitedClientSummary {
  profileId: string;
  displayName: string;
  goal: string | null;
  inviteExpiresAt: string | null;
  inviteStatus: InviteStatus | "not_sent";
  readyCount: number;
}

export interface Roster {
  data: RosterClient[];
  invited: InvitedClientSummary[];
  /** PER-202: the plan's client cap; null when unknown or older servers. */
  seatLimit?: number | null;
}

// ─── Client profiles (coaching/clientProfilesHandler.ts) ────────────────────

export const SETUP_SECTIONS = [
  "starter_form",
  "repeating_form",
  "programme",
  "nutrition_target",
  "meal_plan",
  "resource",
  "welcome_message",
] as const;
export type SetupSection = (typeof SETUP_SECTIONS)[number];

export interface SetupItem {
  id?: string;
  refId: string | null;
  config: Record<string, unknown>;
  sortOrder: number;
  materialisedAt?: string | null;
}

export interface Invite {
  code: string;
  link: string;
  expiresAt: string;
  status: InviteStatus;
}

export interface ClientProfile {
  id: string;
  displayName: string;
  contactEmail: string | null;
  contactPhone: string | null;
  goal: string | null;
  privateNotes: string | null;
  status: "invited" | "active" | "cancelled" | "ended" | string;
  clientId: string | null;
  relationshipId: string | null;
  acceptedAt: string | null;
  cancelledAt: string | null;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface ClientProfileDetail extends ClientProfile {
  setup: Partial<Record<SetupSection, SetupItem[]>>;
  invite: Invite | null;
}

export interface NewProfileInput {
  displayName: string;
  contactEmail?: string | null;
  contactPhone?: string | null;
  goal?: string | null;
  privateNotes?: string | null;
}

export interface AcceptPreview {
  sections: { section: SetupSection; label: string; count: number }[];
  welcomeMessage?: string;
  programmes: { name: string; workouts: number }[];
  plans: { name: string }[];
  forms: { title: string }[];
}

export interface IssuedInvite {
  code: string;
  link: string;
  expiresAt: string;
}

// ─── Forms (coaching/forms/formsHandlers.ts) ────────────────────────────────

export type QuestionType =
  | "short_text"
  | "long_text"
  | "number"
  | "scale"
  | "single_choice"
  | "multiple_choice"
  | "photo"
  | "yes_no"
  | string;

/** "Filled for them" sources (questions.ts `PREFILL_SOURCES`, PER-129). */
export type PrefillSource =
  | "sessions_done"
  | "meal_plan_followed"
  | "steps"
  | "weight"
  | "progress_photos";

export interface FormQuestion {
  id: string;
  type: QuestionType;
  prompt: string;
  required: boolean;
  options?: string[];
  min?: number;
  max?: number;
  unit?: string;
  help?: string;
  detailsIfYes?: boolean;
  prefill?: PrefillSource;
}

export interface CoachForm {
  id: string;
  title: string;
  description: string | null;
  archivedAt: string | null;
  /** Set on a system template (`GET /trainers/me/forms?include=templates`). */
  templateKey?: string | null;
  /** Optimistic-concurrency revision (PATCH `expectedRevision`). */
  revision?: number;
  updatedAt?: string;
  version: {
    id: string;
    version: number;
    questions: FormQuestion[];
    createdAt?: string;
  } | null;
}

export interface FormSchedule {
  id: string;
  formId: string;
  trigger: "on_join" | "once" | "weekly" | "daily" | "on_end" | string;
  audience: "all_clients" | "selected" | string;
  weekday: number | null;
  timeLocal: string | null;
  dueAfterHours: number | null;
  reminders: { afterHours: number }[];
  status: string;
  revision?: number;
  clients?: {
    clientId: string;
    relationshipId: string;
    status: string;
    override: RuleOverride | null;
  }[];
  createdAt?: string;
}

/** A per-client override of a send rule (scheduleRepository.ts `Rule`). */
export interface RuleOverride {
  /** PER-129 (C10j): this client gets it once, weekly or daily instead. */
  trigger?: "once" | "weekly" | "daily" | null;
  weekday?: number | null;
  timeLocal?: string | null;
  dueAfterHours?: number | null;
  reminders?: { afterHours: number }[];
}

export interface NewSchedule {
  formId: string;
  trigger: string;
  audience: "all_clients" | "selected";
  clientIds?: string[];
  weekday?: number | null;
  timeLocal?: string | null;
  dueAfterHours?: number | null;
  reminders?: { afterHours: number }[];
}

export interface SchedulePatch extends Partial<Omit<NewSchedule, "formId">> {
  status?: "active" | "paused" | "stopped";
}

/** `GET /trainers/me/forms/stats` (statsRepository.ts, PER-129). */
export interface FormStatsClient {
  clientId: string;
  name: string | null;
  requestId: string;
  status: "done" | "pending" | "missed";
  late: boolean;
  sentAt: string;
  dueAt: string | null;
  completedAt: string | null;
  remindersSent: number;
  lastReminderAt: string | null;
}

export interface FormStats {
  forms: {
    formId: string;
    reached: number;
    done: number;
    outstanding: number;
    clients: FormStatsClient[];
  }[];
  totals: {
    forms: number;
    repeating: number;
    outstanding: number;
    onTimeRate: number | null;
    onTimeSample: number;
  };
}

export interface ClientFormRule {
  scheduleId: string;
  trigger: string;
  audience: string;
  status: string;
  clientStatus: string | null;
  weekday: number | null;
  timeLocal: string | null;
  dueAfterHours: number | null;
  reminders: { afterHours: number }[];
  override: RuleOverride | null;
}

/** One row of the Check-ins tab's "Sent to …" (C3.3). */
export interface ClientFormEntry {
  form: { id: string; title: string; archivedAt: string | null };
  rule: ClientFormRule | null;
  rules: ClientFormRule[];
  lastDoneAt: string | null;
  lastSentAt: string | null;
  pendingRequestId: string | null;
  state: "done" | "notDoneYet" | "paused";
}

export interface ClientSetupInput {
  status: "active" | "paused" | "excluded";
  override?: RuleOverride | null;
  scheduleId?: string;
}

export interface FormResponse {
  id: string;
  requestId: string;
  formId: string;
  title: string;
  trigger: string;
  periodKey: string;
  sentAt: string;
  submittedAt: string;
  late: boolean;
  answers: Record<string, unknown>;
  reviewedAt: string | null;
  replyText: string | null;
  version: { id: string; version: number; questions: FormQuestion[] };
  /** PER-246: of what the client typed, by question id. */
  translations?: { answers?: Record<string, TextTranslation> };
}

/**
 * `GET /translation-consents` (PER-246): whether a client has agreed to have
 * what they and this coach write to each other translated.
 */
export interface TranslationConsent {
  relationshipId: string;
  role: "client" | "coach";
  other: { id: string; name: string | null; language: string };
  /** The two use different languages. */
  differs: boolean;
  /** A coach only ever sees `on` or `off`. */
  state: "ask" | "on" | "off";
  since: string | null;
}

/** A translation the server sends beside what a client wrote (PER-246). */
export interface TextTranslation {
  id: string;
  text: string;
  sourceLanguage: string | null;
}

// ─── Meal plans (nutrition/mealPlans/mealPlansHandlers.ts) ──────────────────

export interface Macros {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface MealPlan {
  id: string;
  name: string;
  totals: Macros;
  meals: { id: string; name: string }[];
}

// ─── Settings (coaching/clientSettings.ts) ──────────────────────────────────

/** PER-208 adds the last four; "Food logging" on C3.9a is `nutrition`. */
export const FEATURE_KEYS = [
  "nutrition",
  "checkIns",
  "photos",
  "habits",
  "messages",
  "resources",
  "trainingPlan",
  "workoutLogging",
  "mealPlans",
  "aiSummary",
] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];
export type AlertMode = "default" | "mute" | "everything";

export interface ClientSettings {
  relationshipId: string;
  clientId: string;
  trackTraining: boolean;
  trackCalories: boolean;
  sessionsPerWeek: number | null;
  features: Record<FeatureKey, boolean>;
  alertMode: AlertMode;
  revision: number;
  updatedAt: string | null;
}

export interface SettingsPatch {
  trackTraining?: boolean;
  trackCalories?: boolean;
  sessionsPerWeek?: number | null;
  features?: Partial<Record<FeatureKey, boolean>>;
  alertMode?: AlertMode;
}

// ─── Declaration (coaching/declaration.ts) ──────────────────────────────────

export interface DeclarationStatus {
  currentVersion: string;
  acceptedVersion: string | null;
  acceptedAt: string | null;
}

// ─── Resources (coaching/resources/resourcesHandlers.ts, PER-122) ───────────

export type ResourceKind = "file" | "link";

/** A library resource (C5b). Files have `mediaId`/`mime`/`bytes`, links `url`. */
export interface CoachResource {
  id: string;
  kind: ResourceKind;
  title: string;
  url: string | null;
  mediaId: string | null;
  mime: string | null;
  bytes: number | null;
  revision: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** One resource on a client's Resources tab (C3.7), with opened / not opened. */
export interface ClientResource {
  assignmentId: string;
  clientId: string;
  resource: CoachResource;
  assignedAt: string;
  openedAt: string | null;
}

export interface NewResourceInput {
  kind: ResourceKind;
  title: string;
  url?: string | null;
  mediaId?: string | null;
}

/** `POST /trainers/me/media/uploads` (design F): a presigned PUT. */
export interface MediaUpload {
  mediaId: string;
  contentType: string;
  bytes: number;
  status: "pending" | "ready";
  upload: {
    url: string;
    method: "PUT";
    headers: Record<string, string>;
    expiresAt: string;
  } | null;
}

// ─── Coach meal plans, full (PER-135; nutrition/mealPlans/*) ────────────────

export type LogSlot = "breakfast" | "lunch" | "snack" | "dinner";

/** One item of a plan as the server returns it (macros = the item's, servings applied). */
export interface PlanItem extends Macros {
  id: string;
  kind: "food" | "recipe" | "meal" | "custom";
  foodId: string | null;
  recipeId: string | null;
  mealId: string | null;
  name: string;
  servings: number;
  sortOrder: number;
  food: {
    name: string;
    brand: string | null;
    servingSize: number;
    servingUnit: string;
    perServing: Macros;
  } | null;
  recipe: {
    name: string;
    photoUrl: string | null;
    servings: number;
    perServing: Macros;
  } | null;
  meal: { name: string; photoUrl: string | null; perServing: Macros } | null;
  custom: ({ name: string } & Macros) | null;
}

export interface PlanMeal {
  id: string;
  name: string;
  logSlot: LogSlot;
  sortOrder: number;
  totals: Macros;
  items: PlanItem[];
}

/** `GET /trainers/me/meal-plans` → `plans[]`, and the plan routes' `data`. */
export interface LibraryPlan {
  id: string;
  ownerId: string;
  name: string;
  notes: string | null;
  source: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
  totals: Macros;
  meals: PlanMeal[];
}

/** The body of `POST` / `PUT /trainers/me/meal-plans[/:id]`. */
export interface PlanInput {
  name: string;
  notes?: string | null;
  meals: {
    name: string;
    logSlot: LogSlot;
    sortOrder: number;
    items: {
      foodId?: string;
      recipeId?: string;
      mealId?: string;
      custom?: { name: string } & Macros;
      servings: number;
      sortOrder: number;
    }[];
  }[];
}

export type AssignmentStatus = "sent" | "added" | "dismissed" | "removed";

export interface PlanAssignment {
  id: string;
  planId: string;
  note: string | null;
  status: AssignmentStatus;
  seenRevision: number;
  sentAt: string;
  addedAt: string | null;
  updatedAt: string;
}

/** `GET /trainers/me/clients/:clientId/meal-plans` → `assignments[]`. */
export interface ClientPlanAssignment extends PlanAssignment {
  plan: LibraryPlan;
  updatedSinceSeen: boolean;
  /** Distinct days with food logged from this plan. */
  usedDays: number;
  /** Plan meals (entries) logged from this plan in the last 7 days. */
  loggedThisWeek: number;
  /**
   * PER-219: the last 7 days' plan meal slots logged (each of the plan's
   * slots once a day) out of the plan's distinct slots on each day it was
   * eaten from. Absent from an older server.
   */
  mealsThisWeek?: { logged: number; expected: number };
  /**
   * PER-205 (C3.2a "Targets for this plan"): the coach's targets for this
   * plan for this client; null when none (the plan is measured against the
   * client's own target). Absent from an older server.
   */
  targets?: PlanTargets | null;
  /**
   * PER-191 (#649): when the client first opened this send; null = not
   * opened. Absent from a server without open tracking.
   */
  openedAt?: string | null;
}

export interface ClientTarget {
  dailyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  setByUserId: string | null;
  /** PER-205: kept on an edit from the Nutrition tab. Absent from an older server. */
  waterCups?: number;
}

export interface ClientMealPlans {
  assignments: ClientPlanAssignment[];
  target: ClientTarget | null;
  asOf: string;
  /** PER-212: false when the client doesn't share Food and calories. */
  foodShared?: boolean;
  /**
   * PER-205: "What Sam ate · 7 days", each day against the plan followed
   * that day or the client's own target. Absent when Food isn't shared,
   * calories aren't tracked, or from an older server.
   */
  week?: NutritionWeek;
}

/** `GET /foods?query=` (macros per serving). */
export interface FoodResult {
  id: string;
  name: string;
  brand: string | null;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  servingSize: number;
  servingUnit: string;
}

/** `GET /recipes` (cards, no ingredients). Totals are for the whole recipe. */
export interface CoachRecipe {
  id: string;
  name: string;
  photoUrl: string | null;
  servings: number;
  source: string;
  sourceUrl: string | null;
  totalKcal: number | null;
  totalProteinG: number | null;
  totalCarbsG: number | null;
  totalFatG: number | null;
}

/** `GET /meals` (cards, no items). */
export interface CoachSavedMeal {
  id: string;
  name: string;
  photoUrl: string | null;
  totalKcal: number;
  totalProteinG: number;
  totalCarbsG: number;
  totalFatG: number;
  /**
   * PER-197: how many foods the saved meal holds. Absent from an older API.
   */
  itemCount?: number;
}

/** `GET /recipes/:id`: the card plus its method and ingredients. */
export interface CoachRecipeDetail extends CoachRecipe {
  instructions: string | null;
  ingredients: {
    id: string;
    foodId: string | null;
    customName: string | null;
    quantity: number;
    unit: string;
    sortOrder: number;
    /** The linked food; null when it's gone or the ingredient is free text. */
    food?: FoodResult | null;
  }[];
}

/**
 * The body of `POST /recipes` (the coach's own recipe, built from foods). A
 * recipe made on the phone can also hold free-text ingredients
 * (`customName`, no food), which the web keeps as they are when editing.
 */
export interface RecipeInput {
  name: string;
  servings: number;
  instructions?: string;
  ingredients: {
    foodId?: string;
    customName?: string;
    quantity: number;
    unit: string;
    sortOrder: number;
  }[];
}

/**
 * The body of `PUT /recipes/:id`. Every field is optional; `ingredients`
 * replaces the whole list and the API re-totals the recipe.
 */
export type RecipePatch = Partial<RecipeInput>;

/** `GET /meals/:id`: the card plus each item with its food or recipe. */
export interface CoachSavedMealDetail extends CoachSavedMeal {
  items: {
    id: string;
    foodId: string | null;
    recipeId: string | null;
    servings: number;
    sortOrder: number;
    food?: FoodResult | null;
    recipe?: {
      id: string;
      name: string;
      servings: number;
      totalKcal: number | null;
      totalProteinG?: number | null;
      totalCarbsG?: number | null;
      totalFatG?: number | null;
    } | null;
  }[];
}

/** The body of `POST /meals`: foods and recipes, each a number of servings. */
export interface SavedMealInput {
  name: string;
  items: {
    foodId?: string;
    recipeId?: string;
    servings: number;
    sortOrder: number;
  }[];
}

/**
 * The body of `PUT /meals/:id`. Every field is optional; `items` replaces
 * the whole list and the API re-totals the meal.
 */
export type SavedMealPatch = Partial<SavedMealInput>;

/** `GET /trainers/me/clients/:clientId/adherence` → `calories` (PER-114). */
export interface CalorieAdherence {
  from: string;
  to: string;
  daysOnTarget: number;
  daysCounted: number;
  daysNotLogged: number;
  /** PER-127: oldest first, one per day in the window (yesterday back 6). */
  perDay?: CalorieDay[];
}

export interface ClientAdherence {
  asOf: string;
  calories?: CalorieAdherence;
  /** PER-127: present only when the coach tracks training. */
  training?: TrainingAdherence;
  /**
   * PER-222: the band's other cells (7-day window only). Absent from an
   * older server, or when the server couldn't read them.
   */
  week?: ClientWeek;
  /**
   * PER-212: the client's per-area sharing. An area that is off is left out
   * of the report; PER-225 shows its cell as "Not shared".
   */
  sharing?: SharingAreas;
}

/** PER-222: `clientWeek.ts` on the server (C10f / C10m). */
export interface ClientWeek {
  /** Next in programme order (sequence programmes); null with none. */
  nextWorkout: string | null;
  /** The newest weekly check-in sent in the last 7 days; null for none. */
  checkIn: WeekCheckIn | null;
  /** One-off and intake forms the client still owes. */
  forms: {
    outstanding: number;
    newest: { title: string; sentAt: string } | null;
  };
  /** The client's messages waiting for the coach; null without a chat. */
  messages: { waiting: number; oldestAt: string | null } | null;
  /** The coach's Calories habit verdict; null when there's nothing to judge. */
  caloriesOnTrack: boolean | null;
}

export interface WeekCheckIn {
  state: "done" | "waiting" | "missed";
  formTitle: string;
  sentAt: string;
  dueAt: string | null;
  submittedAt: string | null;
  late: boolean;
  reviewed: boolean;
}

// ─── Per-area adherence (PER-114 computeAdherence, read by PER-127) ─────────

export type TrainingState = "met" | "behind" | "noTarget";

export interface TrainingAdherence {
  from: string;
  to: string;
  /** sessions_per_week; null = no target set. */
  target: number | null;
  done: number;
  /** e.g. "3 of 4 in the last 7 days". */
  label: string;
  state: TrainingState;
}

export type CalorieDayResult =
  | "on"
  | "over"
  | "under"
  | "notLogged"
  | "noTarget"
  | "beforeCoaching";

export interface CalorieDay {
  date: string;
  kcal: number | null;
  targetKcal: number | null;
  result: CalorieDayResult;
}

/**
 * PER-212: what the athlete lets this coach see, per area. Only the athlete
 * changes it, from their Coach tab.
 */
export interface SharingAreas {
  workouts: boolean;
  food: boolean;
  body: boolean;
  habits: boolean;
  photos: boolean;
  sleep: boolean;
}

/** Roster `adherenceByArea`: an area key only when that area is tracked. */
export interface AdherenceByArea {
  training?: Pick<TrainingAdherence, "done" | "target" | "label" | "state">;
  calories?: Pick<
    CalorieAdherence,
    "daysOnTarget" | "daysCounted" | "daysNotLogged"
  >;
}

/** `POST …/recipes/:recipeId/share`. */
export interface RecipeShare {
  recipeId: string;
  sourceRecipeId: string;
  created: boolean;
}

// ─── Messages (PER-136, chat/chatHandlers.ts) ────────────────────────────────

export interface ChatToken {
  apiKey: string;
  userId: string;
  token: string;
  expiresAt: string;
  /**
   * PER-246: the public key that proves a message's translation is ours
   * (Ed25519, base64url). Missing or null: translation is off.
   */
  translationKey?: string | null;
}

/** `POST /chat/channels/:channelId/messages/:messageId/translation`. */
export interface ChatTranslationAnswer {
  status: "translated" | "not_needed" | "too_long";
  /** Unchecked: `ChatTransport.checkTranslation` says whether it is ours. */
  translation: unknown;
}

/** One coaching conversation (`GET /chat/channels`). */
export interface ChatChannel {
  relationshipId: string;
  /** Stream channel id (`coach-<relationshipId>`), type `coaching`. */
  channelId: string;
  otherParty: { id: string; name: string | null; avatarUrl: string | null };
  state: "active" | "frozen";
}

export interface WorkoutSummary {
  id: string;
  name: string;
}

/** `GET /clients/:clientId/body-trend` point (oldest first). PER-127 C8a. */
export interface BodyTrendPoint {
  date: string;
  weightKg: number | null;
  bodyFat: number | null;
}

/** PER-155: who currently has one library resource (`GET /trainers/me/resources/shared-with`). */
export interface ResourceShares {
  resourceId: string;
  /** Newest assignment first. */
  clientIds: string[];
  /**
   * PER-211 (C5b Opens): which of `clientIds` have opened it. Absent from an
   * API older than PER-211.
   */
  openedClientIds?: string[];
}

/**
 * PER-210 (C5a, C1 "With N clients"): `GET /trainers/me/meal-plans` in full.
 * `clientCounts` maps a plan id to how many active clients have it now (plans
 * nobody has are left out); absent from an API older than PER-197.
 */
export interface LibraryPlanList {
  plans: LibraryPlan[];
  clientCounts?: Record<string, number>;
}
