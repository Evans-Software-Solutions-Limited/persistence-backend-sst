import type { ReactNode } from "react";
import { Text, View } from "react-native";

import type { Last7Days } from "@/domain/models/adherence";
import type { ClientDetail } from "@/domain/models/clientDetail";
import type {
  CoachClientChanges,
  CoachClientTrainingWeek,
} from "@/domain/models/coachClientSections";
import type {
  CoachTrainingReview,
  CoachWorkedRow,
} from "@/domain/models/coachTrainingReview";
import type { TrainerClient } from "@/domain/models/trainerClient";
import type { CoachClientAssignment } from "@/domain/ports/api.port";
import type { BodyHeroView } from "@/domain/services/coachClientBody.service";
import type { WeightView } from "@/domain/services/coachClientOverview.service";
import type { ClientProgramme } from "@/domain/services/coachClientProgrammes.service";
import type { WeeklySummaryView } from "@/domain/services/coachWeeklySummary.service";
import {
  AdherenceFigures,
  CalorieDaysPresenter,
  ThisWeekBandPresenter,
} from "@/ui/presenters/coach/AdherencePresenters";
import { ClientBodyTabPresenter } from "@/ui/presenters/coach/ClientBodyTabPresenter";
import { ClientDetailPresenter } from "@/ui/presenters/coach/ClientDetailPresenter";
import { ClientHabitsTabPresenter } from "@/ui/presenters/coach/ClientHabitsTabPresenter";
import { ClientMusclesPresenter } from "@/ui/presenters/coach/ClientMusclesPresenter";
import {
  ClientNotesActions,
  ClientNotesTabPresenter,
} from "@/ui/presenters/coach/ClientNotesTabPresenter";
import {
  ActPill,
  NotesRow,
  NutritionRow,
  PlanLine,
  QuickActionsRow,
  SoFarSection,
  WeightRow,
} from "@/ui/presenters/coach/ClientOverviewRowsPresenter";
import { ClientProgrammesPresenter } from "@/ui/presenters/coach/ClientProgrammesPresenter";
import { ClientRow } from "@/ui/presenters/coach/ClientRow";
import {
  CoachChangesSection,
  OverviewCheckInSection,
  OverviewPhotosSection,
  OverviewTrainingSection,
  RecordsSection,
  TrainingWeekSection,
  type SectionState,
} from "@/ui/presenters/coach/ClientSectionsPresenters";
import { ClientWeeklySummaryPresenter } from "@/ui/presenters/coach/ClientWeeklySummaryPresenter";
import { ClientsListPresenter } from "@/ui/presenters/coach/ClientsListPresenter";
import { ClientNutritionTabPresenter } from "@/ui/presenters/coachMealPlans/ClientNutritionTabPresenter";
import type { Scene } from ".";

const noop = () => undefined;
const coach = (body: ReactNode): Scene => ({
  coach: true,
  render: () => <View style={{ padding: 16, gap: 10 }}>{body}</View>,
});
const full = (body: ReactNode): Scene => ({
  coach: true,
  render: () => <View style={{ flex: 1 }}>{body}</View>,
});

const calories: NonNullable<Last7Days["calories"]> = {
  from: "2026-12-09",
  to: "2026-12-15",
  daysOnTarget: 3,
  daysCounted: 6,
  daysNotLogged: 1,
  perDay: [
    { date: "2026-12-09", kcal: 2400, targetKcal: 2400, result: "on" },
    { date: "2026-12-10", kcal: 1700, targetKcal: 2400, result: "under" },
    { date: "2026-12-11", kcal: 3100, targetKcal: 2400, result: "over" },
    { date: "2026-12-12", kcal: 2350, targetKcal: 2400, result: "on" },
    { date: "2026-12-13", kcal: null, targetKcal: 2400, result: "notLogged" },
    { date: "2026-12-14", kcal: 2000, targetKcal: null, result: "noTarget" },
    { date: "2026-12-15", kcal: 2420, targetKcal: 2400, result: "on" },
  ],
};

const training: NonNullable<Last7Days["training"]> = {
  from: "2026-12-10",
  to: "2026-12-16",
  target: 4,
  done: 3,
  label: "3 of 4 in the last 7 days",
  state: "behind",
};

const note = (id: string, title = "") => ({
  id,
  noteType: "general",
  title,
  content: "Knee felt off Tuesday — swap heavy squat for leg press.",
  createdAt: "2026-12-01T09:00:00.000Z",
});

const detail: ClientDetail = {
  client: {
    id: "c-1",
    name: "Marcus Reid",
    initials: "MR",
    avatarUrl: null,
    status: "active",
    ageYears: 32,
    heightCm: 178,
    preferredUnits: null,
  },
  adherence: {
    overall: 64,
    band: "atRisk",
    categories: [
      {
        label: "Workouts completed",
        pct: 64,
        sub: "Last 28 days",
        available: true,
      },
      {
        label: "Protein target",
        pct: null,
        sub: "Available with Fuel",
        available: false,
      },
    ],
  },
  prs: [],
  volume: {
    weekKg: 14200,
    daily: [
      { date: "2026-12-14", volumeKg: 4000 },
      { date: "2026-12-15", volumeKg: 0 },
      { date: "2026-12-16", volumeKg: 6000 },
    ],
  },
  calorieHit: {
    targetKcal: 2400,
    daysHit: 5,
    daysLogged: 7,
    todayKcal: 1800,
    todayRemainingKcal: 600,
  },
  goal: {
    id: "g-1",
    title: "Add 4 kg lean mass",
    unit: "kg",
    targetDate: "2027-03-01",
    assignedByCoach: true,
    weight: { startKg: 76.1, nowKg: 78.2, targetKg: 80 },
    pct: 0.42,
  },
  habits: null,
  aiSummary: {
    summary: null,
    coversDate: null,
    generatedAt: null,
    canManualRefresh: false,
  },
  thisWeek: {
    workoutsCompleted: 4,
    workoutsPlanned: 5,
    volumeKg: 14200,
    prs: 1,
    checkIns: 6,
  },
  recentSessions: [],
  notes: [note("n-1"), note("n-2", "Sleep"), note("n-3")],
  last7Days: { training, calories },
};

const weight: WeightView = {
  heading: "Weight · 78.2 kg, −0.8",
  spark: {
    path: "M4.0 60.0 L120.0 40.0 L240.0 48.0 L358.0 11.0",
    last: { x: 358, y: 11 },
    targetY: 30,
    targetLabel: "Target 80",
    from: "1 Dec",
    to: "16 Dec",
    label: "Weight from 79 kg to 78.2 kg, target 80 kg",
  },
};

const planLine = {
  name: "Hypertrophy 8wk",
  sub: "Week 2 of 8 · + Mobility",
  count: 2,
};

const detailProps = {
  detail,
  clientName: "Marcus Reid",
  activeProgramme: {
    assignmentId: "a-1",
    programId: "p-1",
    name: "Hypertrophy 8wk",
    week: 2,
    totalWeeks: 8,
    endDate: null,
    startDate: "2026-12-01",
  },
  planLine,
  weight,
  isLoading: false,
  isRefreshing: false,
  error: null,
  onRefresh: noop,
  onBack: noop,
  onAssignWorkout: noop,
  onEditTargets: noop,
  onAssignGoal: noop,
  onSendBrief: noop,
  onAssignProgramme: noop,
  onRemoveClient: noop,
  onMessage: noop,
  onSchedule: noop,
  onOpenTab: noop,
  onLogWeight: noop,
  onAddNote: noop,
  onEditNote: noop,
};

const header = {
  meta: "27 · 181 cm · 82.4 kg · active 2h ago",
  compact: "Lean bulk · wk 6/12 · 82.4 kg",
  pills: [
    { key: "training" as const, text: "4 of 4", tone: "success" as const },
    { key: "week" as const, text: "WK 6/12", tone: "trainer" as const },
    { key: "delivery" as const, text: "In person", tone: "info" as const },
  ],
};

const week: CoachClientTrainingWeek = {
  timezone: "Europe/London",
  from: "2026-12-10",
  to: "2026-12-16",
  days: [
    {
      date: "2026-12-14",
      sessions: [{ id: "s1", name: "Upper A" }],
      record: null,
    },
    {
      date: "2026-12-15",
      sessions: [{ id: "s2", name: "Lower A" }],
      record: { exerciseName: "Squat", recordType: "3rm", value: 142.5 },
    },
    { date: "2026-12-16", sessions: [], record: null },
  ],
  sessions: [
    {
      id: "s2",
      name: "Lower A",
      date: "2026-12-15",
      startedAt: "2026-12-15T07:00:00.000Z",
      durationSeconds: 3660,
      volumeKg: 5300,
      sets: 23,
      record: true,
    },
    {
      id: "s1",
      name: "Upper A",
      date: "2026-12-14",
      startedAt: "2026-12-14T07:00:00.000Z",
      durationSeconds: 3240,
      volumeKg: 800,
      sets: 1,
      record: false,
    },
  ],
  totals: { workouts: 2, durationSeconds: 6900, volumeKg: 6100, sets: 24 },
  prs: 1,
  sessionsTarget: 4,
  asOf: "2026-12-16T08:24:00.000Z",
};

function ready<T>(data: T, offline = false): SectionState<T> {
  return {
    kind: "ready",
    data,
    offline,
    asOf: offline ? "2026-12-16T08:24:00.000Z" : null,
  };
}

const photoSet = {
  id: "set-1",
  dateLabel: "12 Dec",
  photos: [
    { pose: "Front" as const, photo: null },
    { pose: "Side" as const, photo: null },
    { pose: "Back" as const, photo: null },
  ],
};

const changes: CoachClientChanges = {
  changes: (
    [
      "programme_added",
      "workout_added",
      "workout_swapped",
      "workout_removed",
    ] as const
  ).map((kind, i) => ({
    kind,
    at: `2026-12-1${i}T09:00:00.000Z`,
    name: "Upper B",
    fromName: kind === "workout_swapped" ? "Upper A" : null,
  })),
  asOf: "2026-12-16T08:24:00.000Z",
};

const summary: WeeklySummaryView = {
  kind: "ready",
  range: "9–15 Dec",
  week: "week 6 of 12",
  updated: "Updated 3h ago",
  headline:
    "Great training week and steady weight gain, but evening meals slipped twice.",
  lines: [
    {
      area: "training",
      label: "Training",
      status: "good",
      text: "4 of 4 sessions · 3 PRs",
    },
    {
      area: "calories",
      label: "Nutrition",
      status: "check",
      text: "Within 10% of the day’s target on 6 of 7 days",
    },
    {
      area: "checkIns",
      label: "Check-in",
      status: "info",
      text: "Weekly check-in in: energy 4/5",
    },
  ],
  ask: "ask about evening meals on busy work days.",
  offlineAsOf: "09:14",
};

const muscleRow = (
  muscle: CoachWorkedRow["muscle"],
  label: string,
  hardSets: number,
  level: CoachWorkedRow["level"],
  pr = false,
): CoachWorkedRow => ({
  muscle,
  label,
  credit: hardSets,
  hardSets,
  weeklyGuide: 10,
  ratio: Math.min(1, hardSets / 10),
  share: 10,
  level,
  volumeKg: hardSets * 400,
  pr,
});

const lift = (
  muscle: CoachWorkedRow["muscle"],
  name: string,
  change1RmPct: number | null,
  record = false,
) => ({
  muscle,
  exerciseId: name,
  lift: name,
  oneRepMaxKg: change1RmPct === null ? null : 110,
  change1RmPct,
  record,
});

const review: CoachTrainingReview = {
  window: "7d",
  timezone: "Europe/London",
  bodyType: "male",
  from: "2026-12-10",
  to: "2026-12-16",
  strengthFrom: "2026-11-18",
  worked: [
    muscleRow("quads", "Quads", 14, 4, true),
    muscleRow("back", "Back", 13, 4),
    muscleRow("chest", "Chest", 9, 3),
    muscleRow("glutes", "Glutes", 6, 2, true),
    muscleRow("shoulders", "Shoulders", 4, 2),
    muscleRow("core", "Core", 2, 1),
  ],
  strength: [
    lift("quads", "Barbell back squat", 4.2, true),
    lift("chest", "Bench press", 1.6),
    lift("shoulders", "Overhead press", -2),
    lift("back", "Barbell row", null),
  ],
  prsHit: [
    {
      exerciseId: "squat",
      exerciseName: "Barbell back squat",
      recordType: "3rm",
      value: 142.5,
      achievedAt: "2026-12-15T07:40:00.000Z",
      sessionId: "s2",
      setId: null,
      muscles: ["quads", "glutes"],
    },
  ],
  totals: { workouts: 3, durationSeconds: 10800, volumeKg: 26600, sets: 66 },
  asOf: "2026-12-16T08:24:00.000Z",
};

const musclesProps = {
  review,
  denied: false,
  failed: false as const,
  offlineAsOf: "09:14",
  clientFirst: "Sam",
  onRetry: noop,
  onOpenTraining: noop,
};

const client = (
  id: string,
  name: string,
  over: Partial<TrainerClient>,
): TrainerClient => ({
  id,
  name,
  initials: name
    .split(" ")
    .map((w) => w[0])
    .join(""),
  avatarUrl: null,
  status: "active",
  programLabel: null,
  programEndDate: null,
  adherence: 64,
  band: "atRisk",
  lastSeenAt: "2026-12-16T02:00:00.000Z",
  flags: [],
  ...over,
});

const roster: TrainerClient[] = [
  client("c-tom", "Tom Hayward", {
    adherence: 38,
    band: "crisis",
    flags: [{ tone: "error", label: "4d IDLE" }],
    lastSeenAt: "2026-12-12T08:00:00.000Z",
  }),
  client("c-marcus", "Marcus Reid", {
    flags: [{ tone: "ember", label: "2 MISSED" }],
    programLabel: "Strength · Wk 4 / 12",
    checkIn: { state: "overdue", at: "2026-12-13T09:00:00.000Z" },
  }),
  client("c-jonas", "Jonas Berg", {
    adherence: 78,
    band: "wobbling",
    checkIn: { state: "toReview", at: "2026-12-14T09:00:00.000Z" },
  }),
  client("c-aisha", "Aisha Williams", {
    adherence: 88,
    band: "strong",
    checkIn: { state: "reviewed", at: "2026-12-14T09:00:00.000Z" },
    adherenceByArea: {
      training,
      calories: { daysOnTarget: 6, daysCounted: 7, daysNotLogged: 0 },
    },
  }),
  client("c-priya", "Priya Shah", {
    adherence: 100,
    band: "stellar",
    flags: [{ tone: "gold", label: "NEW PR" }],
  }),
  client("c-noah", "Noah Pending", {
    status: "pending",
    adherence: null,
    band: null,
    lastSeenAt: null,
    relationshipId: "r-noah",
    initiatedBy: "client",
  }),
];

const listProps = {
  activeCount: 5,
  searchQuery: "",
  onSearchChange: noop,
  filter: "all" as const,
  onFilterChange: noop,
  isLoading: false,
  isRefreshing: false,
  onRefresh: noop,
  onInvite: noop,
  onOpenClient: noop,
  onSwitchToAthlete: noop,
  onAcceptClient: noop,
  onDeclineClient: noop,
  onMessageClient: noop,
};

const workout = (
  key: string,
  name: string,
  state: ClientProgramme["workouts"][number]["state"],
  ownVersion = false,
) => ({
  key,
  workoutId: key,
  name,
  estimatedDurationMinutes: 50,
  exerciseCount: 6,
  state,
  slot: key,
  ownVersion,
  doneAt: null,
});

const programme: ClientProgramme = {
  programmeId: "p-lean",
  assignmentId: "pa-1",
  name: "Lean bulk",
  line: "Week 6 of 12 · 4 a week · 4 workouts",
  sequence: true,
  nextWorkoutId: "ub",
  workouts: [
    workout("ua", "Upper A", "done"),
    workout("la", "Lower A", "done", true),
    workout("ub", "Upper B", "next"),
    workout("lb", "Lower B", "later"),
  ],
};

const single: CoachClientAssignment = {
  assignmentId: "wa-core",
  workoutId: "w-core",
  name: "Core finisher",
  estimatedDurationMinutes: 12,
  dueDate: "2026-12-18",
  status: "assigned",
  isProgrammeOccurrence: false,
  occurrenceIndex: null,
  isSwapped: true,
};

const programmesProps = {
  status: "ready" as const,
  programmes: [
    programme,
    {
      ...programme,
      programmeId: "p-mob",
      assignmentId: "pa-2",
      name: "Mobility",
    },
  ],
  singles: [single],
  versionLabel: "Sam’s version",
  fallbackLine: "Lean bulk · week 6 of 12",
  onAssignProgramme: noop,
  onAssignWorkout: noop,
  onStartSession: noop,
  onOpenWorkout: noop,
  onSwap: noop,
  onRetry: noop,
};

const bodyHero: BodyHeroView = {
  weight: "82.4",
  unit: "kg",
  pill: { text: "+0.4 · on pace", tone: "ok" },
  chart: {
    path: "M4.0 73.6 L180.0 50.0 L358.0 38.2",
    last: { x: 358, y: 38.2 },
    targetY: 12.4,
    targetLabel: "Target 84",
    from: "16 Sep",
    to: "16 Dec",
    label: "Weight from 80.2 kg to 82.4 kg, target 84 kg",
  },
};

const measures = [
  {
    key: "weight",
    label: "Weight",
    now: "82.4 kg",
    week: "+0.4",
    weekTone: "up" as const,
    start: "80.2",
  },
  {
    key: "bodyFat",
    label: "Body fat",
    now: "14.5 %",
    week: "−0.1",
    weekTone: "muted" as const,
    start: "15.2",
  },
];

const habit = (goalId: string, title: string) => ({
  goalId,
  title,
  squares: Array.from({ length: 14 }, (_, i) => i % 4 !== 2),
  count: "11/14",
  label: `${title}: done 11 of the last 14 days`,
});

const noteEntries = (["private", "brief", "session"] as const).map(
  (kind, i) => ({
    id: kind,
    kind,
    at: `2026-12-1${i}T09:00:00.000Z`,
    text: "Left knee: no deep lunges.",
  }),
);

const planRows = (["done", "waiting", "paused", "review"] as const).map(
  (tone) => ({
    assignmentId: tone,
    name: "Lean bulk",
    planned: "4 meals · 2,400 kcal",
    status: tone,
    tone,
  }),
);

const nutritionProps = {
  clientFirst: "Sam",
  target: "2,400 kcal · 180 P · 260 C · 70 F",
  targetBy: "Set by you",
  rows: planRows,
  loggedThisWeek: "6 of 7 days logged",
  calories: "Within 10% on 3 of 6 days",
  calorieDays: calories,
  planByDate: { "2026-12-12": "Lean bulk" },
  online: true,
  offlineLine: null,
  error: null,
  onAdd: noop,
  onOpen: noop,
  onMore: noop,
  onShareRecipe: noop,
  onRetry: noop,
};

export const coachClientScenes: Record<string, Scene> = {
  "coach-client-detail": full(
    <ClientDetailPresenter {...detailProps} header={header} />,
  ),
  "coach-client-detail-first-week": full(
    <ClientDetailPresenter
      {...detailProps}
      firstWeek
      activeProgramme={null}
      planLine={{ name: null, sub: "No programme yet", count: 0 }}
    />,
  ),
  "coach-client-detail-tab": full(
    <ClientDetailPresenter
      {...detailProps}
      header={header}
      tabStrip={<Text> </Text>}
      tabBody={
        <ClientBodyTabPresenter
          clientFirst="Sam"
          hero={{ kind: "ready", data: bodyHero }}
          rows={{ kind: "ready", data: measures }}
          refused={false}
          onLogWeight={noop}
        />
      }
    />,
  ),
  "coach-client-detail-error": full(
    <ClientDetailPresenter
      {...detailProps}
      detail={null}
      error={{ kind: "api", code: "server", message: "boom" }}
    />,
  ),
  "coach-client-overview-rows": coach(
    <>
      <ActPill label="2 plans" onPress={noop} />
      <PlanLine view={planLine} onOpenPlans={noop} onAssignProgramme={noop} />
      <PlanLine
        view={{ name: null, sub: "No programme", count: 0 }}
        onOpenPlans={noop}
        onAssignProgramme={noop}
      />
      <QuickActionsRow
        onAssignWorkout={noop}
        onEditTargets={noop}
        onAssignGoal={noop}
        onSendBrief={noop}
      />
      <NutritionRow
        calories={calories}
        clientFirst="Sam"
        onOpenNutrition={noop}
      />
      <WeightRow
        view={weight}
        clientFirst="Sam"
        onOpenBody={noop}
        onLog={noop}
      />
      <SoFarSection
        clientFirst="Sam"
        onOpenForm={noop}
        onOpenWorkout={noop}
        items={[
          {
            key: "form-r1",
            kind: "form",
            title: "New client: goals and health",
            sub: "Done Tue",
            at: "2026-12-08T08:00:00Z",
          },
          {
            key: "workout-s1",
            kind: "workout",
            title: "Full body A",
            sub: "Tue · 48 min",
            at: "2026-12-08T18:00:00Z",
          },
        ]}
      />
      <NotesRow
        notes={[note("a"), note("b", "Knee")]}
        onAdd={noop}
        onEdit={noop}
      />
      <NotesRow notes={[]} onAdd={noop} onEdit={noop} />
    </>,
  ),
  "coach-client-body": coach(
    <ClientBodyTabPresenter
      clientFirst="Sam"
      hero={{
        kind: "ready",
        data: { ...bodyHero, pill: { text: "−0.2 · behind", tone: "warn" } },
      }}
      rows={{ kind: "ready", data: measures }}
      refused={false}
      onLogWeight={noop}
    />,
  ),
  "coach-client-body-states": coach(
    <>
      <ClientBodyTabPresenter
        clientFirst="Sam"
        hero={{ kind: "error", onRetry: noop }}
        rows={{ kind: "error", onRetry: noop }}
        refused={false}
        onLogWeight={noop}
      />
      <ClientBodyTabPresenter
        clientFirst="Sam"
        hero={{ kind: "loading" }}
        rows={{ kind: "loading" }}
        refused={false}
        onLogWeight={noop}
      />
      <ClientBodyTabPresenter
        clientFirst="Sam"
        hero={{ kind: "ready", data: null }}
        rows={{ kind: "ready", data: [] }}
        refused={false}
        notShared
        onLogWeight={noop}
      />
    </>,
  ),
  "coach-client-habits": coach(
    <>
      <ClientHabitsTabPresenter
        clientFirst="Sam"
        onEditHabits={noop}
        onAddHabit={noop}
        state={{
          kind: "ready",
          view: {
            rows: [habit("a", "Steps 8,000"), habit("b", "Water 3 L")],
            thisWeek: { done: 9, of: 14 },
            bestStreak: 12,
          },
        }}
      />
      <ClientHabitsTabPresenter
        clientFirst="Sam"
        onEditHabits={noop}
        onAddHabit={noop}
        state={{ kind: "error", onRetry: noop }}
      />
      <ClientHabitsTabPresenter
        clientFirst="Sam"
        onEditHabits={noop}
        onAddHabit={noop}
        state={{ kind: "notShared" }}
      />
    </>,
  ),
  "coach-client-notes": coach(
    <>
      <ClientNotesTabPresenter
        clientFirst="Sam"
        entries={noteEntries}
        counts={{ all: 3, private: 1, brief: 1 }}
        filter="all"
        onFilter={noop}
        partial={{ onRetry: noop }}
        error={null}
        refused={false}
        onEditPrivate={noop}
      />
      <ClientNotesTabPresenter
        clientFirst="Sam"
        entries={null}
        counts={{ all: 0, private: 0, brief: 0 }}
        filter="private"
        onFilter={noop}
        partial={null}
        error={{ onRetry: noop }}
        refused={false}
        onEditPrivate={noop}
      />
      <ClientNotesActions onAddNote={noop} onSendBrief={noop} />
    </>,
  ),
  "coach-client-sections-overview": coach(
    <>
      <OverviewTrainingSection
        state={ready(week, true)}
        clientFirst="Sam"
        onOpenTraining={noop}
      />
      <OverviewCheckInSection
        state={ready({
          title: "Weekly check-in",
          day: "Sun",
          summary: "Energy 4/5 ↑ · sleep 6.5 h",
          isNew: true,
        })}
        clientFirst="Sam"
        onReview={noop}
      />
      <OverviewPhotosSection
        state={ready(photoSet)}
        refusal={null}
        clientFirst="Sam"
        onCompare={noop}
      />
      <OverviewPhotosSection
        state={{ kind: "loading" }}
        refusal="not_shared"
        clientFirst="Sam"
        onCompare={noop}
      />
      <OverviewTrainingSection
        state={{ kind: "error", offline: true }}
        clientFirst="Sam"
        onRetry={noop}
      />
      <OverviewCheckInSection
        state={{ kind: "off" }}
        clientFirst="Sam"
        onReview={noop}
      />
    </>,
  ),
  "coach-client-sections-training": coach(
    <>
      <TrainingWeekSection
        state={ready(week)}
        clientFirst="Sam"
        sixWeek={{ done: 22, target: 24 }}
        onOpenSession={noop}
      />
      <RecordsSection
        state={ready([
          {
            type: "1rm",
            exerciseName: "Squat",
            value: 142.5,
            unit: "kg",
            achievedAt: "2026-12-15T07:40:00.000Z",
          },
          {
            type: "10rm",
            exerciseName: "Hip thrust",
            value: 160,
            unit: "kg",
            achievedAt: null,
          },
        ])}
        clientFirst="Sam"
      />
      <CoachChangesSection
        state={ready(changes)}
        clientFirst="Sam"
        programmeStart="2026-12-01"
      />
      <RecordsSection state={{ kind: "loading" }} clientFirst="Sam" />
    </>,
  ),
  "coach-weekly-summary": coach(
    <>
      <ClientWeeklySummaryPresenter
        place="overview"
        view={summary}
        clientFirst="Sam"
        onRetry={noop}
        onAsk={noop}
      />
      <ClientWeeklySummaryPresenter
        place="row"
        view={summary}
        clientFirst="Sam"
        onRetry={noop}
      />
    </>,
  ),
  "coach-weekly-summary-states": coach(
    <>
      {(
        [
          { kind: "loading" },
          { kind: "generating" },
          { kind: "firstWeek", firstOn: "Monday" },
          { kind: "empty" },
          { kind: "unavailable" },
          { kind: "error", offline: false },
          { kind: "error", offline: true },
        ] as const
      ).map((view, i) => (
        <ClientWeeklySummaryPresenter
          key={i}
          place="overview"
          view={view}
          clientFirst="Sam"
          onRetry={noop}
        />
      ))}
    </>,
  ),
  "coach-muscles-overview": coach(
    <ClientMusclesPresenter {...musclesProps} place="overview" />,
  ),
  "coach-muscles-training": coach(
    <ClientMusclesPresenter {...musclesProps} place="training" />,
  ),
  "coach-muscles-row": coach(
    <>
      <ClientMusclesPresenter {...musclesProps} place="row" />
      <ClientMusclesPresenter
        {...musclesProps}
        place="row"
        review={null}
        failed="server"
      />
    </>,
  ),
  "coach-adherence": coach(
    <>
      <AdherenceFigures
        byArea={{
          training,
          calories: { daysOnTarget: 6, daysCounted: 7, daysNotLogged: 0 },
        }}
      />
      <AdherenceFigures byArea={{}} />
      <ThisWeekBandPresenter
        last7Days={{
          training,
          calories,
          checkIn: {
            state: "missed",
            formTitle: "Weekly check-in",
            sentAt: "2026-12-07T09:00:00.000Z",
            dueAt: "2026-12-09T09:00:00.000Z",
            submittedAt: null,
            late: false,
            reviewed: false,
          },
          forms: {
            outstanding: 2,
            newest: {
              title: "Health questions",
              sentAt: "2026-12-12T09:00:00.000Z",
            },
          },
          nextWorkout: "Upper B",
          caloriesOnTrack: true,
        }}
        offlineLine="Offline · as of 09:14"
        onOpenSettings={noop}
      />
      <CalorieDaysPresenter
        calories={calories}
        planByDate={{ "2026-12-12": "Lean bulk" }}
      />
    </>,
  ),
  "coach-clients-list": full(
    <ClientsListPresenter
      {...listProps}
      clients={roster}
      clientLimit={5}
      atCap
      onUpgrade={noop}
    />,
  ),
  "coach-clients-empty": full(
    <ClientsListPresenter {...listProps} clients={[]} activeCount={0} />,
  ),
  "coach-client-rows": coach(
    <>
      {roster.map((c) => (
        <ClientRow
          key={c.id}
          client={c}
          onPress={noop}
          onAccept={noop}
          onDecline={noop}
          onToggleExpand={noop}
          expanded={c.id === "c-jonas"}
          expandedArea={
            c.id === "c-jonas" ? <AdherenceFigures byArea={{}} /> : null
          }
        />
      ))}
    </>,
  ),
  "coach-client-programmes": full(
    <ClientProgrammesPresenter {...programmesProps} />,
  ),
  "coach-client-programmes-error": full(
    <ClientProgrammesPresenter
      {...programmesProps}
      status="error"
      programmes={[]}
      singles={[]}
    />,
  ),
  "coach-client-nutrition": coach(
    <ClientNutritionTabPresenter {...nutritionProps} />,
  ),
  "coach-client-nutrition-offline": coach(
    <ClientNutritionTabPresenter
      {...nutritionProps}
      online={false}
      offlineLine="Offline · as of 09:14"
      error="Couldn't load."
      rows={[]}
    />,
  ),
};
