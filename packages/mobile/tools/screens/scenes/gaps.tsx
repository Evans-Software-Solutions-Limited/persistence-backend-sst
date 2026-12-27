import { View as ThemedView } from "@tamagui/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ComponentProps, type ReactNode } from "react";
import { View } from "react-native";

import type { ClientTrainerRelationship } from "@/domain/models/clientRelationship";
import type {
  ClientResource,
  CoachResource,
} from "@/domain/models/coachResources";
import type { HabitConfig } from "@/domain/models/habit-config";
import type { NutritionTarget } from "@/domain/models/nutrition";
import type { NutritionPlan } from "@/domain/models/nutritionPlans";
import type {
  ActiveProgramme,
  TodaysTrainingItem,
} from "@/domain/models/progress";
import {
  compareWithTarget,
  macrosVsTarget,
} from "@/domain/services/nutritionPlans.service";
import { fail, ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { useGoalSheet } from "@/state/goal-sheet";
import { ReferralCodeEntry } from "@/ui/components/subscription/ReferralCodeEntry";
import { HeaderTextButton } from "@/ui/components/foundation/HeaderBar";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { referralQueryKey } from "@/ui/hooks/useAppliedReferral";
import { EMPTY_FORM_STATE } from "@/ui/hooks/useWorkoutForm";
import { StackHeader } from "@/ui/navigation/StackHeader";
import { PastCheckInsPresenter } from "@/ui/presenters/athleteForms/PastCheckInsPresenter";
import { ClientTrainingPresenter } from "@/ui/presenters/coach/ClientTrainingPresenter";
import { FormPagePresenter } from "@/ui/presenters/coachForms/FormPagePresenter";
import { CoachSharingSection } from "@/ui/presenters/coaching/CoachSharingSection";
import { CoachPlanViewPresenter } from "@/ui/presenters/coachMealPlans/CoachPlanViewPresenter";
import { PlanOpenedSheetPresenter } from "@/ui/presenters/coachMealPlans/PlanOpenedSheetPresenter";
import { PhotoComparePresenter } from "@/ui/presenters/coachPhotos/PhotoComparePresenter";
import { AddResourcesSheetPresenter } from "@/ui/presenters/coachResources/AddResourcesSheetPresenter";
import { ClientResourcesTabPresenter } from "@/ui/presenters/coachResources/ClientResourcesTabPresenter";
import {
  LinkResourceSheetPresenter,
  NameResourceSheetPresenter,
} from "@/ui/presenters/coachResources/ResourceFormSheets";
import { FilterSectionListPresenter } from "@/ui/presenters/FilterSectionListPresenter";
import type { FoodViewProps } from "@/ui/presenters/fuel/FoodViewPresenter";
import { GoalSheet } from "@/ui/presenters/GoalSheet";
import { PlanMealPlan } from "@/ui/presenters/plan/PlanMealPlan";
import { ProgressPhotoViewerPresenter } from "@/ui/presenters/progressPhotos/ProgressPhotoViewerPresenter";
import { RecipeSnapPresenter } from "@/ui/presenters/RecipeSnapPresenter";
import { RequestsPresenter } from "@/ui/presenters/RequestsPresenter";
import { ScanBarcodeSheetPresenter } from "@/ui/presenters/ScanBarcodeSheetPresenter";
import { TrainOverviewPresenter } from "@/ui/presenters/TrainOverviewPresenter";
import { WaterLogSheetPresenter } from "@/ui/presenters/WaterLogSheetPresenter";
import { WorkoutCreatorPresenter } from "@/ui/presenters/WorkoutCreatorPresenter";
import { ColourMode } from "@/ui/theme/ColourMode";
import type { Scene } from ".";
import { sheetReads } from "./coachWork";

const noop = () => undefined;

/** A whole screen or sheet. */
const screen = (body: ReactNode): Scene => ({
  render: () => <View style={{ flex: 1 }}>{body}</View>,
});
const coach = (body: ReactNode): Scene => ({ ...screen(body), coach: true });
/** A part of a screen, with the page's side padding. */
const part = (body: ReactNode): Scene => ({
  render: () => (
    <View style={{ paddingHorizontal: 20, paddingTop: 20 }}>{body}</View>
  ),
});
/** A route that stays dark in both modes. */
const darkRoute = (body: ReactNode) => (
  <ColourMode mode="dark">
    <ThemedView flex={1} backgroundColor="$bg">
      {body}
    </ThemedView>
  </ColourMode>
);

// ── Goal sheet ──────────────────────────────────────────────────────────────

// As in coachWork: the native record draws once, so there reads never answer.
const later = <T,>(value: T) =>
  sheetReads.answered
    ? Promise.resolve(value)
    : new Promise<T>(() => undefined);

const session = {
  accessToken: "t",
  refreshToken: "r",
  userId: "athlete-1",
  email: "athlete@example.test",
  expiresAt: Date.parse("2027-01-01T00:00:00.000Z"),
};

const goalTypes = ["Body weight", "Strength", "Habit"].map((name, i) => ({
  id: `g${i}`,
  name,
  description: i === 0 ? "Reach a target body weight." : null,
  category: "General",
  iconName: null,
}));

const goalAdapters = (types: unknown) =>
  ({
    api: { getGoalTypes: () => later(types) },
    storage: {},
    auth: {
      getSession: () => later(ok(session)),
      getAccessToken: () => later("t"),
      onAuthStateChange: (cb: (s: typeof session) => void) => {
        cb(session);
        return noop;
      },
    },
  }) as unknown as Adapters;

const typesLoaded = goalAdapters(ok(goalTypes));
const typesFailed = goalAdapters(
  fail({ kind: "api", code: "server", message: "Failed" }),
);

function OpenedGoalSheet(p: { open: () => void; adapters: Adapters }) {
  useState(() => p.open());
  return (
    <AdapterProvider adapters={p.adapters}>
      <GoalSheet />
    </AdapterProvider>
  );
}

// ── Train › Plan ────────────────────────────────────────────────────────────

const programme: ActiveProgramme = {
  assignmentId: "pa-1",
  programId: "p-1",
  name: "Strength Foundations",
  week: 4,
  totalWeeks: 12,
  endDate: "2027-02-28",
  startDate: "2026-11-23",
  assignedByName: "Jane Carter",
  scheduleMode: "sequence",
  nextAssignmentId: "a-1",
  weekOfProgramme: { week: 4, of: 12 },
};

const training = (
  id: string,
  name: string,
  dueDate: string | null,
): TodaysTrainingItem => ({
  assignmentId: id,
  workoutId: `w-${id}`,
  name,
  estimatedDurationMinutes: 55,
  dueDate,
  assignedByType: "personal_trainer",
  assignedByName: "Jane Carter",
});

const habit = (
  category: HabitConfig["category"],
  targetValue: number,
  unit: string,
): HabitConfig => ({
  category,
  enabled: true,
  goalId: `habit-${category}`,
  assignedByCoach: true,
  assignedByName: "Jane Carter",
  locked: false,
  targetValue,
  unit,
  period: category === "gym" ? "weekly" : "daily",
  completionRule: category === "gym" ? "count" : "value_gte",
  daysPerWeek: category === "gym" ? null : 5,
  tolerancePct: null,
  pending: null,
});

const target = {
  userId: "athlete-1",
  dailyKcal: 2400,
  proteinG: 180,
  carbsG: 260,
  fatG: 70,
  waterCups: 10,
  preset: null,
  setByUserId: "coach-1",
  setByName: "Jane Carter",
} as unknown as NutritionTarget;

const coaching = {
  coachName: "Jane Carter",
  coachRole: "personal_trainer",
  nutritionTarget: target,
  activeGoal: {
    id: "goal-1",
    title: "Back squat 120 kg",
    targetValue: 120,
    currentValue: 95,
    unit: "kg",
    targetDate: "2027-03-31",
  },
  visibleBriefs: [
    {
      id: "n-1",
      title: "This week",
      content: "Keep the top sets at RPE 8 and film your last squat.",
      createdAt: "2026-12-14T09:00:00.000Z",
    },
    {
      id: "n-2",
      title: null,
      content: "Walk on rest days.",
      createdAt: "2026-12-07T09:00:00.000Z",
    },
  ],
  assignmentLoaded: true,
};

const overview: ComponentProps<typeof TrainOverviewPresenter> = {
  activeProgramme: programme,
  todaysTraining: [training("s-1", "Mobility flow", "2026-12-16")],
  inOrder: [
    training("a-1", "Upper A", null),
    training("a-2", "Lower A", null),
    training("a-3", "Upper B", null),
  ],
  habits: [habit("water", 2.5, "l"), habit("gym", 4, "×")],
  habitHits: (h) => (h.category === "gym" ? 2 : 3),
  isRefreshing: false,
  onRefresh: noop,
  onOpenWorkout: noop,
  onOpenProgramme: noop,
  onManageHabits: noop,
  onOpenNutrition: noop,
  todayISO: "2026-12-16",
  coaching,
  nextExerciseCount: 7,
  mealPlan: (
    <PlanMealPlan
      plan={{ title: "Lean bulk week", meta: "5 meals · 2,380 kcal" }}
      onOpen={noop}
    />
  ),
};

// ── Requests ────────────────────────────────────────────────────────────────

const request: ClientTrainerRelationship = {
  relationshipId: "rel-1",
  trainerId: "trainer-1",
  trainerName: "Jane Carter",
  trainerRole: "personal_trainer",
  trainerAvatarUrl: null,
  status: "pending",
  relationshipReason: "Marathon block",
  since: "2026-12-01T00:00:00.000Z",
  initiatedBy: "trainer",
};

const requests: ComponentProps<typeof RequestsPresenter> = {
  requests: [request],
  pendingIds: new Set<string>(),
  isLoading: false,
  isRefreshing: false,
  error: null,
  onRefresh: noop,
  onBack: noop,
  onAccept: noop,
  onDecline: noop,
  consentVisible: false,
  onConsentClose: noop,
  onConsentConfirm: noop,
  isConsentSubmitting: false,
};

// ── Recipe photo, barcode, water ────────────────────────────────────────────

const snap: ComponentProps<typeof RecipeSnapPresenter> = {
  stage: "permission",
  offline: false,
  onRequestPermission: noop,
  onPickFromLibrary: noop,
  errorMessage: null,
  onRetry: noop,
  onChooseAnother: noop,
  onBack: noop,
};

const food: FoodViewProps = {
  title: "Tikka chicken breast pieces",
  source: { kind: "scanned", text: "Scanned · Open Food Facts" },
  servings: [
    { key: "own", label: "1 serving (240 g)" },
    { key: "100", label: "100 g" },
  ],
  servingKey: "own",
  onSelectServing: noop,
  amountText: "1",
  onChangeAmount: noop,
  weightLabel: "240 g",
  meals: [{ key: "m-4", label: "Meal 4" }],
  mealKey: "m-4",
  mealLabel: "Meal 4",
  chips: [{ label: "1 serving", value: 1, on: true }],
  onPickChip: noop,
  macros: { kcal: 334, proteinG: 69, carbsG: 2, fatG: 5 },
  factsFor: "240 g",
  per100: { kcal: 139, proteinG: 28.75, carbsG: 0.83, fatG: 2.08 },
  confirmLabel: "Log it",
  onConfirm: noop,
  canConfirm: true,
};

const scan: ComponentProps<typeof ScanBarcodeSheetPresenter> = {
  visible: true,
  onClose: noop,
  stage: "scanning",
  hasPermission: true,
  onRequestPermission: noop,
  onBarcodeScanned: noop,
  isResolving: false,
  view: null,
  logLabel: "Log 334 kcal to Meal 4",
  canLog: true,
  onLog: noop,
  onQuickLog: noop,
  onRescan: noop,
};

const water = {
  visible: true,
  onClose: noop,
  cups: 4,
  goal: 10,
  onSetCups: noop,
};

// ── Workout creator, filters ────────────────────────────────────────────────

// The form keeps its (closed) exercise picker mounted, which reads the cache.
const emptyCache = {
  api: {},
  storage: {
    subscribe: () => noop,
    getCachedExercises: () => [],
    getLastSyncedAt: () => "2026-12-16T09:00:00.000Z",
  },
} as unknown as Adapters;
const creatorScene = (over: Partial<typeof creator>): Scene =>
  coach(
    <AdapterProvider adapters={emptyCache}>
      <WorkoutCreatorPresenter {...creator} {...over} />
    </AdapterProvider>,
  );

const creator: ComponentProps<typeof WorkoutCreatorPresenter> = {
  formState: EMPTY_FORM_STATE,
  isSubmitting: false,
  hasAttemptedSubmit: false,
  submitError: null,
  pickerVisible: false,
  isCoachContext: true,
  onSetName: noop,
  onSetDescription: noop,
  onSetVisibility: noop,
  onSetShowInOwnerLibrary: noop,
  onAddExerciseTap: noop,
  onClosePicker: noop,
  onAddExercises: noop,
  onAddSuperset: noop,
  onRemoveExercise: noop,
  onExerciseConfigChange: noop,
  onSubmit: noop,
  onCancel: noop,
};

const filterRows = [
  { key: "muscle", label: "Muscle group", subtitle: "Chest, Back" },
  { key: "equipment", label: "Equipment", subtitle: "Any" },
  { key: "difficulty", label: "Difficulty", subtitle: "Intermediate" },
].map((row) => ({ ...row, onPress: noop }));

// ── Forms ───────────────────────────────────────────────────────────────────

const pastRows = [
  {
    requestId: "r-1",
    title: "Weekly check-in",
    subtitle: "Answered 6 Dec",
    waiting: false,
    closed: false,
    missed: false,
    paused: false,
    opens: true,
    dismissable: false,
  },
  {
    requestId: "r-2",
    title: "Weekly check-in",
    subtitle: "Due 29 Nov",
    waiting: false,
    closed: true,
    missed: true,
    paused: false,
    opens: false,
    dismissable: true,
  },
];

const formPage: ComponentProps<typeof FormPagePresenter> = {
  title: "Weekly check-in",
  subtitle: "6 questions",
  rules: [
    { id: "s-1", title: "Every Sunday", subtitle: "3 clients · 18:00" },
    { id: "s-2", title: "Every 2 weeks", subtitle: "Sam Lee" },
  ],
  outstanding: [
    {
      key: "c-1",
      name: "Sam Lee",
      detail: "Sent 13 Dec",
      pill: { tone: "waiting", text: "Waiting" },
    },
    {
      key: "c-2",
      name: "Ellie Hart",
      detail: "Answered 14 Dec",
      pill: { tone: "review", text: "To review" },
    },
  ],
  found: true,
  offline: false,
  conflict: false,
  isRefreshing: false,
  onRefresh: noop,
  onDismissConflict: noop,
  onBack: noop,
  onSend: noop,
  onEdit: noop,
  onOpenRule: noop,
};

// ── Coach meal plans ────────────────────────────────────────────────────────

const macros = { kcal: 2180, proteinG: 172, carbsG: 240, fatG: 62 };

const planView: ComponentProps<typeof CoachPlanViewPresenter> = {
  name: "Lean bulk week",
  subline: "2 meals · 172P 240C 62F",
  clients: "With 3 clients",
  comparison: compareWithTarget(macros, target),
  planned: macros,
  macros: macrosVsTarget(macros, target),
  meals: [
    {
      id: "m-1",
      name: "Breakfast",
      kcal: "640",
      items: [
        { id: "i-1", name: "Porridge oats", amount: "80 g × 1", kcal: "300" },
        { id: "i-2", name: "Greek yoghurt", amount: "1 portion", kcal: "340" },
      ],
    },
    { id: "m-2", name: "Snack", kcal: "0", items: [] },
  ],
  canAssign: true,
  assignNote: null,
  conflict: false,
  toast: null,
  onDismissToast: noop,
  onBack: noop,
  onEdit: noop,
  onAssign: noop,
  onMore: noop,
  onDismissConflict: noop,
};

const openedPlan = {
  id: "plan-1",
  name: "Lean bulk week",
  totals: macros,
  meals: [
    {
      id: "m-1",
      name: "Breakfast",
      sortOrder: 0,
      totals: { kcal: 640, proteinG: 45, carbsG: 70, fatG: 18 },
      items: [{ name: "Porridge oats" }, { name: "Greek yoghurt" }],
    },
    {
      id: "m-2",
      name: "Lunch",
      sortOrder: 1,
      totals: { kcal: 720, proteinG: 60, carbsG: 80, fatG: 20 },
      items: [],
    },
  ],
} as unknown as NutritionPlan;

// ── Coach resources ─────────────────────────────────────────────────────────

const resource = (
  id: string,
  title: string,
  over: Partial<CoachResource> = {},
): CoachResource => ({
  id,
  kind: "file",
  title,
  url: null,
  mediaId: `media-${id}`,
  mime: "application/pdf",
  bytes: 240_000,
  revision: 1,
  archivedAt: null,
  createdAt: "2026-12-01T09:00:00.000Z",
  updatedAt: "2026-12-01T09:00:00.000Z",
  ...over,
});

const library = [
  resource("r-1", "Warm-up guide"),
  resource("r-2", "Squat depth video", { mime: "video/mp4", bytes: 8_400_000 }),
  resource("r-3", "Protein shopping list", {
    kind: "link",
    url: "https://example.test/protein",
    mediaId: null,
    mime: null,
    bytes: null,
  }),
];

const shared: ClientResource[] = library.map((r, i) => ({
  assignmentId: `as-${i}`,
  clientId: "c-1",
  resource: r,
  assignedAt: "2026-12-10T09:00:00.000Z",
  openedAt: i === 2 ? null : "2026-12-11T09:00:00.000Z",
  openCount: i === 0 ? 3 : i === 1 ? 1 : 0,
}));

const addResources: ComponentProps<typeof AddResourcesSheetPresenter> = {
  visible: true,
  onClose: noop,
  firstName: "Sam",
  candidates: library,
  libraryCount: 3,
  query: "",
  onQuery: noop,
  selected: ["r-2"],
  onToggle: noop,
  busy: false,
  offline: false,
  error: null,
  onUpload: noop,
  onLink: noop,
  onAdd: noop,
};

const clientResources: ComponentProps<typeof ClientResourcesTabPresenter> = {
  firstName: "Sam",
  rows: shared,
  offline: false,
  refused: false,
  notice: null,
  onAdd: noop,
  onRow: noop,
  onDismissRefused: noop,
  onDismissNotice: noop,
};

const link: ComponentProps<typeof LinkResourceSheetPresenter> = {
  visible: true,
  onClose: noop,
  values: { title: "", url: "" },
  errors: {},
  onChange: noop,
  onSave: noop,
  busy: false,
  offline: false,
  error: null,
  hint: "Also goes to your Library.",
};

// ── Sharing, photos, referral ───────────────────────────────────────────────

const areas = {
  workouts: true,
  food: true,
  body: false,
  habits: true,
  photos: false,
  sleep: false,
};

const sharing: ComponentProps<typeof CoachSharingSection> = {
  firstName: "Jane",
  saved: { ...areas, habits: false },
  areas,
  onToggle: noop,
  onToggleAll: noop,
  dirty: true,
  isSaving: false,
  isOffline: false,
  errorMessage: "",
  onSave: noop,
};

const viewer: ComponentProps<typeof ProgressPhotoViewerPresenter> = {
  photo: null,
  pose: "Front",
  dateLabel: "25 Oct 2026",
  takenOn: "2026-10-25",
  maxDate: "2026-12-16",
  data: [
    { value: "82.4 kg", label: "Weight" },
    { value: "17%", label: "Body fat" },
    { value: "-1.8 kg", label: "vs latest" },
  ],
  accessibilityLabel: "Front photo, 25 Oct 2026",
  open: false,
  dates: [],
  onClose: noop,
  onToggle: noop,
  onSelectPose: noop,
  onSelectDate: noop,
  onAdd: noop,
  onChangeDate: noop,
  onDelete: noop,
};

const compare: ComponentProps<typeof PhotoComparePresenter> = {
  state: "ready",
  clientName: "Sam Lee",
  clientFirst: "Sam",
  pose: "Front",
  mode: "overview",
  left: { id: "s-1", dateLabel: "25 Oct", photo: null },
  right: { id: "s-2", dateLabel: "12 Dec", photo: null },
  dates: [
    { id: "s-2", dateLabel: "12 Dec" },
    { id: "s-1", dateLabel: "25 Oct" },
  ],
  strip: {
    weight: { from: "82.4", to: "80.6" },
    weightUnit: "kg",
    bodyFat: { from: "18", to: "16" },
    apart: { value: "7", unit: "wk" },
  },
  thumbs: [
    { id: "s-2", dateLabel: "12 Dec", photo: null, selected: true },
    { id: "s-1", dateLabel: "25 Oct", photo: null, selected: true },
  ],
  wipe: 0.5,
  offline: false,
  onBack: noop,
  onPose: noop,
  onMode: noop,
  onWipe: noop,
  onPick: noop,
  onSwap: noop,
  onRetry: noop,
};

/**
 * The collapsed row (no session, so the read never runs) above the applied
 * code (already in the query cache).
 */
function Referral(p: { applied: boolean }) {
  const [client] = useState(() => {
    const queries = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: Infinity, staleTime: Infinity },
        mutations: { gcTime: Infinity },
      },
    });
    queries.setQueryData(referralQueryKey(session.userId), {
      code: "JANE10",
      label: "Jane Carter",
      lockedAt: null,
    });
    return queries;
  });
  const [adapters] = useState(
    () =>
      ({
        api: {},
        auth: {
          getSession: () => new Promise(() => undefined),
          onAuthStateChange: (cb: (s: typeof session) => void) => {
            if (p.applied) cb(session);
            return noop;
          },
        },
      }) as unknown as Adapters,
  );
  return (
    <QueryClientProvider client={client}>
      <AdapterProvider adapters={adapters}>
        <ReferralCodeEntry />
      </AdapterProvider>
    </QueryClientProvider>
  );
}

export const gapsScenes: Record<string, Scene> = {
  "gap-goal-sheet-create": screen(
    <OpenedGoalSheet
      adapters={typesLoaded}
      open={() => useGoalSheet.getState().openForCreate([])}
    />,
  ),
  "gap-goal-sheet-edit": screen(
    <OpenedGoalSheet
      adapters={typesLoaded}
      open={() =>
        useGoalSheet.getState().openForEdit({
          goalId: "goal-1",
          goalTypeName: "Body weight",
          targetDate: "2027-03-31",
        })
      }
    />,
  ),
  "gap-goal-sheet-types-failed": screen(
    <OpenedGoalSheet
      adapters={typesFailed}
      open={() => useGoalSheet.getState().openForCreate([])}
    />,
  ),
  "gap-train-overview": screen(<TrainOverviewPresenter {...overview} />),
  "gap-train-overview-empty": screen(
    <TrainOverviewPresenter
      {...overview}
      activeProgramme={null}
      todaysTraining={[]}
      inOrder={[]}
      habits={[]}
      coaching={{
        ...coaching,
        nutritionTarget: null,
        activeGoal: null,
        visibleBriefs: [],
      }}
      mealPlan={null}
    />,
  ),
  "gap-train-overview-all-done": screen(
    <TrainOverviewPresenter
      {...overview}
      activeProgramme={{ ...programme, nextAssignmentId: null }}
      todaysTraining={[]}
      inOrder={[]}
      allDone
    />,
  ),
  "gap-requests": screen(<RequestsPresenter {...requests} />),
  "gap-requests-empty": screen(
    <RequestsPresenter {...requests} requests={[]} />,
  ),
  "gap-requests-error": screen(
    <RequestsPresenter
      {...requests}
      requests={[]}
      error={{ kind: "api", code: "server", message: "Failed" }}
    />,
  ),
  "gap-requests-consent": screen(
    <RequestsPresenter {...requests} consentVisible />,
  ),
  "gap-recipe-snap-permission": screen(<RecipeSnapPresenter {...snap} />),
  "gap-recipe-snap-offline": screen(<RecipeSnapPresenter {...snap} offline />),
  "gap-recipe-snap-extracting": screen(
    <RecipeSnapPresenter {...snap} stage="extracting" />,
  ),
  "gap-recipe-snap-error": screen(
    <RecipeSnapPresenter
      {...snap}
      stage="error"
      errorMessage="Couldn't read that photo. Try a clearer one."
    />,
  ),
  "gap-scan-no-permission": screen(
    <ScanBarcodeSheetPresenter {...scan} hasPermission={false} />,
  ),
  "gap-scan-scanning": screen(<ScanBarcodeSheetPresenter {...scan} />),
  "gap-scan-found": screen(
    <ScanBarcodeSheetPresenter {...scan} stage="found" view={food} />,
  ),
  "gap-scan-not-found": screen(
    <ScanBarcodeSheetPresenter {...scan} stage="not-found" />,
  ),
  "gap-scan-offline": screen(
    <ScanBarcodeSheetPresenter {...scan} stage="offline" />,
  ),
  "gap-scan-unavailable": screen(
    <ScanBarcodeSheetPresenter {...scan} stage="unavailable" />,
  ),
  "gap-water-sheet": screen(<WaterLogSheetPresenter {...water} />),
  "gap-water-sheet-loading": screen(
    <WaterLogSheetPresenter {...water} loading />,
  ),
  "gap-workout-creator": creatorScene({}),
  "gap-workout-creator-error": creatorScene({
    hasAttemptedSubmit: true,
    submitError: "Couldn't save the workout. Try again.",
  }),
  "gap-filter-sections": screen(
    <FilterSectionListPresenter rows={filterRows} />,
  ),
  "gap-past-check-ins": screen(
    <PastCheckInsPresenter
      rows={pastRows}
      isLoading={false}
      onOpen={noop}
      onClose={noop}
    />,
  ),
  "gap-past-check-ins-empty": screen(
    <PastCheckInsPresenter
      rows={[]}
      isLoading={false}
      onOpen={noop}
      onClose={noop}
    />,
  ),
  "gap-client-training": coach(
    <ClientTrainingPresenter activeProgramme={programme} />,
  ),
  "gap-client-training-no-programme": coach(
    <ClientTrainingPresenter activeProgramme={null} />,
  ),
  "gap-form-page": coach(<FormPagePresenter {...formPage} />),
  "gap-form-page-missing": coach(
    <FormPagePresenter {...formPage} found={false} />,
  ),
  "gap-form-page-offline-conflict": coach(
    <FormPagePresenter {...formPage} offline conflict rules={[]} />,
  ),
  "gap-coach-plan-view": coach(<CoachPlanViewPresenter {...planView} />),
  "gap-coach-plan-view-conflict": coach(
    <CoachPlanViewPresenter
      {...planView}
      conflict
      toast="Sent to Sam"
      canAssign={false}
      assignNote="Needs a connection"
    />,
  ),
  "gap-plan-opened-sheet": coach(
    <PlanOpenedSheetPresenter
      visible
      plan={openedPlan}
      target={target}
      clientFirst="Sam"
      online
      onEdit={noop}
      onClose={noop}
    />,
  ),
  "gap-add-resources": coach(<AddResourcesSheetPresenter {...addResources} />),
  "gap-add-resources-empty": coach(
    <AddResourcesSheetPresenter
      {...addResources}
      candidates={[]}
      libraryCount={0}
      selected={[]}
    />,
  ),
  "gap-add-resources-error": coach(
    <AddResourcesSheetPresenter
      {...addResources}
      offline
      error="Couldn't add those. Try again."
    />,
  ),
  "gap-client-resources": coach(
    <ClientResourcesTabPresenter {...clientResources} />,
  ),
  "gap-client-resources-empty": coach(
    <ClientResourcesTabPresenter {...clientResources} rows={[]} />,
  ),
  "gap-client-resources-refused": coach(
    <ClientResourcesTabPresenter
      {...clientResources}
      offline
      refused
      notice="Added 2 resources"
    />,
  ),
  "gap-client-resources-loading": coach(
    <ClientResourcesTabPresenter {...clientResources} rows={null} />,
  ),
  "gap-link-resource": coach(<LinkResourceSheetPresenter {...link} />),
  "gap-link-resource-errors": coach(
    <LinkResourceSheetPresenter
      {...link}
      values={{ title: "", url: "not a link" }}
      errors={{ title: "Add a name.", url: "Enter a full web address." }}
      offline
      error="Couldn't add the link."
    />,
  ),
  "gap-name-resource": coach(
    <NameResourceSheetPresenter
      visible
      onClose={noop}
      values={{ title: "Meal prep photo" }}
      errors={{}}
      onChange={noop}
      onSave={noop}
      busy={false}
      error={null}
      hint="Also goes to your Library."
    />,
  ),
  "gap-coach-sharing": part(<CoachSharingSection {...sharing} />),
  "gap-coach-sharing-error": part(
    <CoachSharingSection
      {...sharing}
      errorMessage="Couldn't save. Try again."
    />,
  ),
  "gap-coach-sharing-offline": part(
    <CoachSharingSection {...sharing} isOffline />,
  ),
  "gap-photo-viewer": screen(
    darkRoute(<ProgressPhotoViewerPresenter {...viewer} />),
  ),
  "gap-photo-compare": coach(darkRoute(<PhotoComparePresenter {...compare} />)),
  "gap-referral-entry": part(
    <>
      <Referral applied={false} />
      <Referral applied />
    </>,
  ),
  "gap-stack-header": screen(
    <StackHeader
      title="Notifications"
      onBack={noop}
      action={<HeaderTextButton label="Edit" tone="primary" onPress={noop} />}
    />,
  ),
};
