import { useState, type ReactElement, type ReactNode } from "react";
import { View } from "react-native";

import type { ProgramSummary } from "@/domain/models/program";
import type { TrainerClient } from "@/domain/models/trainerClient";
import type { FinishedRow } from "@/domain/services/clientWorkoutView.service";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { useAssignGoalSheet } from "@/state/assign-goal-sheet";
import { useAssignProgramSheet } from "@/state/assign-program-sheet";
import { useAssignWorkoutSheet } from "@/state/assign-workout-sheet";
import { useCoachNoteSheet } from "@/state/coach-note-sheet";
import { useEditNutritionTargetsSheet } from "@/state/edit-nutrition-targets-sheet";
import { useSendBriefSheet } from "@/state/send-brief-sheet";
import { useSwapWorkoutSheet } from "@/state/swap-workout-sheet";
import { useUserMode } from "@/state/user-mode";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { AssignGoalSheet } from "@/ui/presenters/coach/AssignGoalSheet";
import { AssignProgramSheet } from "@/ui/presenters/coach/AssignProgramSheet";
import { AssignWorkoutSheet } from "@/ui/presenters/coach/AssignWorkoutSheet";
import { ClientNextSessionPresenter } from "@/ui/presenters/coach/ClientNextSessionPresenter";
import {
  QuickEditSheet,
  SaveChangeSheet,
  SwapExerciseSheet,
} from "@/ui/presenters/coach/ClientWorkoutSheets";
import {
  CoachQuickEditPresenter,
  type CoachQuickEditPresenterProps,
} from "@/ui/presenters/coach/CoachQuickEditPresenter";
import { CoachNoteSheet } from "@/ui/presenters/coach/CoachNoteSheet";
import { EditNutritionTargetsSheet } from "@/ui/presenters/coach/EditNutritionTargetsSheet";
import { FinishedWorkoutPresenter } from "@/ui/presenters/coach/FinishedWorkoutPresenter";
import { ProgramEditorPresenter } from "@/ui/presenters/coach/ProgramEditorPresenter";
import { ProgramsListPresenter } from "@/ui/presenters/coach/ProgramsListPresenter";
import { SendBriefSheet } from "@/ui/presenters/coach/SendBriefSheet";
import { SwapWorkoutSheet } from "@/ui/presenters/coach/SwapWorkoutSheet";
import { LogClientWeightPresenter } from "@/ui/presenters/LogClientWeightPresenter";
import type { Scene } from ".";

const noop = () => undefined;
const coach = (body: ReactNode): Scene => ({
  coach: true,
  render: () => <View style={{ flex: 1 }}>{body}</View>,
});

const programme = (
  id: string,
  name: string,
  over: Partial<ProgramSummary> = {},
): ProgramSummary => ({
  id,
  name,
  description: "Upper and lower, four days a week.",
  durationWeeks: 8,
  daysPerWeek: 4,
  workoutCount: 4,
  activeClientCount: 3,
  createdAt: "2026-11-01T09:00:00.000Z",
  updatedAt: "2026-12-01T09:00:00.000Z",
  ...over,
});

const programmes = [
  programme("p-1", "Lean bulk"),
  programme("p-2", "Strength base", {
    activeClientCount: 0,
    durationWeeks: null,
  }),
];

const person = (id: string, name: string): TrainerClient => ({
  id,
  name,
  initials: name
    .split(" ")
    .map((w) => w[0])
    .join(""),
  avatarUrl: null,
  status: "active",
  programLabel: "Strength · Wk 4 / 12",
  programEndDate: null,
  adherence: 80,
  band: "strong",
  lastSeenAt: null,
  flags: [],
});

const workouts = [
  { id: "w-1", name: "Upper A" },
  { id: "w-2", name: "Lower A" },
];

/** Every read the sheets make, answered from memory. */
const answers: Record<string, unknown> = {
  getWorkouts: { workouts },
  getGoalTypes: ["Body weight", "Strength", "Habit"].map((name, i) => ({
    id: `g${i}`,
    name,
    description: null,
    category: "General",
    iconName: null,
  })),
  getCachedTrainerClients: [
    person("c-1", "Sam Lee"),
    person("c-2", "Ellie Hart"),
  ],
  getCachedPrograms: programmes,
  getUncompletedMutations: [],
};

const session = {
  accessToken: "t",
  refreshToken: "r",
  userId: "coach-1",
  email: "coach@example.test",
  expiresAt: Date.now() + 60_000,
};

/**
 * The native record draws once and stops, so there the reads never answer:
 * an answer after its render would be a React warning, which fails a test.
 * A test that waits for the rows sets `answered` itself.
 */
export const sheetReads = { answered: typeof document !== "undefined" };
const later = <T,>(value: T) =>
  sheetReads.answered
    ? Promise.resolve(value)
    : new Promise<T>(() => undefined);

const answering = (answer: (name: string) => unknown) =>
  new Proxy(
    {},
    { get: (_, name) => () => answer(String(name)) },
  ) as unknown as never;

const adapters: Adapters = {
  api: answering((name) => later(ok(answers[name] ?? []))),
  storage: answering((name) =>
    name.endsWith("Age") ? new Date().toISOString() : (answers[name] ?? null),
  ),
  auth: {
    getSession: () => later(ok(session)),
    getAccessToken: () => later("t"),
    onAuthStateChange: (cb: (s: typeof session) => void) => {
      cb(session);
      return noop;
    },
  } as unknown as Adapters["auth"],
  netInfo: {
    isConnected: () => later(true),
    subscribe: () => noop,
  } as unknown as Adapters["netInfo"],
  health: answering(() => null),
  notifications: answering(() => null),
};

/** A sheet that reads a store: open it once, before it first draws. */
function Opened(p: { open: () => void; children: ReactElement }) {
  useState(() => p.open());
  return <AdapterProvider adapters={adapters}>{p.children}</AdapterProvider>;
}
const sheet = (open: () => void, el: ReactElement) =>
  coach(<Opened open={open}>{el}</Opened>);

const quickEdit: CoachQuickEditPresenterProps = {
  status: "ready",
  eyebrow: "Next session · Sam",
  workoutName: "Upper B",
  versionLabel: "Sam’s version",
  line: "Lean bulk · week 6 of 12",
  problem: null,
  asked: null,
  banner: null,
  versionLines: [],
  onBackToLibrary: null,
  rows: [
    {
      key: "a",
      name: "Bench press",
      planned: "8, 6, 6, 5 · Rest 2:30",
      detail: { text: "Last 92.5 kg × 8, 6, 6, 5", tone: "last" },
      changed: false,
      error: null,
    },
    {
      key: "b",
      name: "Barbell row",
      planned: "10, 10, 10 · Rest 1:30",
      detail: { text: "Last 60 kg × 10, 8, 7", tone: "short" },
      changed: false,
      error: null,
    },
  ],
  canSave: false,
  backLabel: "Sam",
  onBack: noop,
  onSave: noop,
  onOpenExercise: noop,
  onSwapExercise: noop,
  onAddExercise: noop,
  onStartSession: noop,
};

const changedRows: CoachQuickEditPresenterProps["rows"] = [
  ...quickEdit.rows,
  {
    key: "c",
    name: "Hammer curl",
    planned: "12, 12 · Rest 1:00",
    detail: { text: "Was Cable curl", tone: "was" },
    changed: true,
    error: null,
  },
];

const finishedRows: FinishedRow[] = [
  {
    key: "a",
    name: "Bench press",
    runs: [
      {
        weight: "80 kg",
        sets: [
          { text: "8", short: false },
          { text: "8", short: false },
          { text: "5", short: true },
        ],
      },
    ],
    planned: "Planned 8, 8, 8",
    insteadOf: null,
    note: "Shoulder felt tight on the last set.",
  },
  {
    key: "b",
    name: "Hammer curl",
    runs: [{ weight: null, sets: [{ text: "12", short: false }] }],
    planned: null,
    insteadOf: "Was Cable curl",
    note: null,
  },
];

const finished = {
  status: "ready" as const,
  eyebrow: "Sam · Tue 15 Dec",
  name: "Upper A",
  stats: [
    { value: "54", unit: "min", label: "Time" },
    { value: "22", unit: "", label: "Sets" },
    { value: "6.1", unit: "t", label: "Lifted" },
    { value: "8", unit: "/10", label: "Effort" },
  ],
  rows: finishedRows,
  problem: null,
  onRetry: noop,
  onChange: noop,
  onBack: noop,
};

const stepper = {
  visible: true,
  onClose: noop,
  exerciseName: "Bench press",
  lastTime: "Last 92.5 kg × 8, 6, 6, 5",
  clientNote: "Left shoulder a bit sore.",
  sets: [
    { label: "8", canStepDown: true, canStepUp: true },
    { label: "6", canStepDown: false, canStepUp: true },
    { label: "6", canStepDown: true, canStepUp: false },
  ],
  timed: false,
  canAddSet: true,
  rest: "2:30",
  canRestDown: true,
  canRestUp: false,
  note: "",
  noteOpen: false,
  noteLabel: "Note for Sam",
  canRemove: true,
  onStep: noop,
  onAddSet: noop,
  onRemoveSet: noop,
  onRest: noop,
  onSwapExercise: noop,
  onOpenNote: noop,
  onNote: noop,
  onRemove: noop,
};

const swap = {
  visible: true,
  onClose: noop,
  exerciseName: "Cable curl",
  query: "curl",
  onQuery: noop,
  status: "ready" as const,
  matches: true,
  choices: [
    { id: "a", name: "Hammer curl", detail: "Biceps · Dumbbell" },
    { id: "b", name: "Preacher curl", detail: "Biceps · Machine" },
  ],
  pickedId: "a",
  onPick: noop,
  onSwap: noop,
  onRetry: noop,
};

const save = {
  visible: true,
  onClose: noop,
  summary: "Swapped Cable curl for Hammer curl",
  options: [
    {
      scope: "client" as const,
      title: "Sam, from now on",
      detail: "Sam gets their own version.",
      enabled: true,
    },
    {
      scope: "next" as const,
      title: "Next time only",
      detail: "Just the next session.",
      enabled: true,
    },
    {
      scope: "everyone" as const,
      title: "Everyone",
      detail: "Sam has their own version.",
      enabled: false,
    },
  ],
  scope: "client" as const,
  onScope: noop,
  alsoSwap: [
    { id: "x", title: "Also in Upper A", detail: "Cable curl" },
    { id: "y", title: "Also in Arms", detail: "Cable curl" },
  ],
  ticked: ["x"],
  onTick: noop,
  note: "Sam sees the change straight away.",
  saveLabel: "Save for Sam",
  saving: false,
  canSave: true,
  error: "Couldn't save. Try again.",
  onSave: noop,
};

const editor = {
  mode: "edit" as const,
  name: "Lean bulk",
  onNameChange: noop,
  description: "Upper and lower, four days a week.",
  onDescriptionChange: noop,
  durationMode: "fixed" as const,
  onDurationModeChange: noop,
  durationWeeks: 8,
  onDurationWeeksChange: noop,
  daysPerWeek: 4,
  onDaysPerWeekChange: noop,
  workouts: workouts.map((w) => ({ workoutId: w.id, name: w.name })),
  onMoveWorkout: noop,
  onRemoveWorkout: noop,
  availableWorkouts: workouts,
  onAddWorkout: noop,
  assignments: [
    {
      id: "a-1",
      clientId: "c-1",
      clientName: "Sam Lee",
      clientInitials: "SL",
      avatarUrl: null,
      startDate: "2026-11-02",
      endDate: null,
      status: "started",
      currentWeek: 6,
    },
  ],
  onAssignClient: noop,
  onSave: noop,
  saving: false,
  saveError: "Couldn't save the programme.",
  canSave: true,
  onDelete: noop,
  onBack: noop,
};

const list = {
  programs: programmes,
  searchQuery: "",
  onSearchChange: noop,
  segment: "Active" as const,
  onSegmentChange: noop,
  isLoading: false,
  isRefreshing: false,
  onRefresh: noop,
  onCreate: noop,
  onOpenProgram: noop,
};

export const coachWorkScenes: Record<string, Scene> = {
  "coach-next-session": coach(
    <View style={{ padding: 16 }}>
      <ClientNextSessionPresenter
        name="Upper B"
        line="7 exercises · about 55 min"
        onStartSession={noop}
        onQuickEdit={noop}
      />
    </View>,
  ),
  "coach-quick-edit": coach(<CoachQuickEditPresenter {...quickEdit} />),
  "coach-quick-edit-changed": coach(
    <CoachQuickEditPresenter
      {...quickEdit}
      rows={changedRows}
      canSave
      banner={{
        tone: "info",
        text: "Sam has their own version of this workout.",
        action: { label: "See changes", onPress: noop },
      }}
      versionLines={["Swapped Cable curl for Hammer curl"]}
      onBackToLibrary={noop}
    />,
  ),
  "coach-quick-edit-warning": coach(
    <CoachQuickEditPresenter
      {...quickEdit}
      canSave
      banner={{
        tone: "warning",
        text: "Sam is doing this workout now.",
        action: { label: "Reload", onPress: noop },
      }}
      rows={changedRows.map((r, i) =>
        i === 0 ? { ...r, error: "Reps must be between 1 and 100." } : r,
      )}
    />,
  ),
  "coach-quick-edit-asked": coach(
    <CoachQuickEditPresenter
      {...quickEdit}
      asked={{
        kind: "message",
        initials: "SL",
        lead: "Sam asked",
        text: "Can we swap the curls? My elbow hurts.",
      }}
    />,
  ),
  "coach-quick-edit-checkin": coach(
    <CoachQuickEditPresenter
      {...quickEdit}
      asked={{
        kind: "checkIn",
        initials: "SL",
        answers: [{ id: "a", prompt: "Any pain?", answer: "Left elbow." }],
      }}
    />,
  ),
  "coach-quick-edit-problem": coach(
    <CoachQuickEditPresenter
      {...quickEdit}
      status="problem"
      problem={{
        title: "Couldn't load",
        text: "Check your connection and try again.",
        action: { label: "Try again", onPress: noop },
      }}
    />,
  ),
  "coach-sheet-quick-edit": coach(<QuickEditSheet {...stepper} />),
  "coach-sheet-quick-edit-note": coach(
    <QuickEditSheet {...stepper} noteOpen note="Keep elbows in." />,
  ),
  "coach-sheet-swap-exercise": coach(<SwapExerciseSheet {...swap} />),
  "coach-sheet-swap-exercise-failed": coach(
    <SwapExerciseSheet
      {...swap}
      status="failed"
      choices={[]}
      pickedId={null}
    />,
  ),
  "coach-sheet-save-change": coach(<SaveChangeSheet {...save} />),
  "coach-finished-workout": coach(<FinishedWorkoutPresenter {...finished} />),
  "coach-finished-workout-problem": coach(
    <FinishedWorkoutPresenter
      {...finished}
      status="problem"
      rows={[]}
      stats={[]}
      problem={{ text: "Couldn't load the workout.", canRetry: true }}
      onChange={null}
    />,
  ),
  "coach-sheet-swap-workout": sheet(
    () =>
      useSwapWorkoutSheet.getState().openSheet("c-1", "a-1", "Core finisher"),
    <SwapWorkoutSheet />,
  ),
  "coach-sheet-assign-programme": sheet(
    () => {
      useUserMode.setState({ isTrainerEligible: true });
      useAssignProgramSheet.getState().openSheet("p-1");
    },
    <AssignProgramSheet />,
  ),
  "coach-sheet-assign-programme-client": sheet(
    () => {
      useUserMode.setState({ isTrainerEligible: true });
      useAssignProgramSheet.getState().openForClient("c-1");
    },
    <AssignProgramSheet />,
  ),
  "coach-sheet-assign-workout": sheet(
    () => useAssignWorkoutSheet.getState().openSheet("c-1"),
    <AssignWorkoutSheet />,
  ),
  "coach-sheet-assign-goal": sheet(
    () => useAssignGoalSheet.getState().openForCreate("c-1"),
    <AssignGoalSheet />,
  ),
  "coach-sheet-edit-goal": sheet(
    () =>
      useAssignGoalSheet.setState({
        open: true,
        clientId: "c-1",
        editGoal: {
          goalId: "g-1",
          title: "Add 4 kg lean mass",
          targetDate: "soon",
        },
      }),
    <AssignGoalSheet />,
  ),
  "coach-sheet-send-brief": sheet(
    () => useSendBriefSheet.getState().openSheet("c-1", "Sam Lee"),
    <SendBriefSheet />,
  ),
  "coach-sheet-note": sheet(
    () => useCoachNoteSheet.getState().openForCreate("c-1"),
    <CoachNoteSheet />,
  ),
  "coach-sheet-note-edit": sheet(
    () =>
      useCoachNoteSheet.getState().openForEdit("c-1", {
        noteId: "n-1",
        content: "Left knee: no deep lunges.",
      }),
    <CoachNoteSheet />,
  ),
  "coach-sheet-nutrition-targets": sheet(
    () =>
      useEditNutritionTargetsSheet.getState().openSheet("c-1", {
        dailyKcal: 2400,
        proteinG: 180,
        carbsG: 260,
        fatG: 70,
        waterCups: 10,
        ageYears: 32,
        heightCm: 178,
      }),
    <EditNutritionTargetsSheet />,
  ),
  "coach-log-weight": coach(
    <LogClientWeightPresenter
      clientName="Sam Lee"
      saving={false}
      success={false}
      error="Couldn't save. Try again."
      onSave={noop}
      onBack={noop}
    />,
  ),
  "coach-log-weight-saved": coach(
    <LogClientWeightPresenter
      clientName="Sam Lee"
      saving={false}
      success
      onSave={noop}
      onBack={noop}
    />,
  ),
  "coach-program-editor": coach(<ProgramEditorPresenter {...editor} />),
  "coach-program-editor-new": coach(
    <ProgramEditorPresenter
      {...editor}
      mode="create"
      name=""
      description=""
      durationMode="ongoing"
      workouts={[]}
      assignments={[]}
      saveError={null}
      canSave={false}
    />,
  ),
  "coach-programs-list": coach(<ProgramsListPresenter {...list} />),
  "coach-programs-drafts": coach(
    <ProgramsListPresenter {...list} segment="Drafts" />,
  ),
  "coach-programs-empty": coach(
    <ProgramsListPresenter {...list} programs={[]} />,
  ),
};
