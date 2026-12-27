import { setCurrentLanguage } from "@persistence/i18n";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import type { ReactElement } from "react";
import type { ProgramSummary } from "@/domain/models/program";
import type { Workout } from "@/domain/models/workout";
import { useAssignProgramSheet } from "@/state/assign-program-sheet";
import { useUserMode } from "@/state/user-mode";
import { ProgrammeCard } from "@/ui/components/composite/ProgrammeCard";
import { setupCoachForms } from "@/ui/containers/__tests__/coachFormsTestKit";
import { AthleteProgramPresenter } from "@/ui/presenters/AthleteProgramPresenter";
import { CoachFormsSection } from "@/ui/presenters/athleteForms/CoachFormsSection";
import {
  leftInEnglish,
  textsOn,
} from "@/ui/presenters/coachForms/__tests__/leftInEnglish";
import { CoachMealPlansLibraryPresenter } from "@/ui/presenters/coachMealPlans/CoachMealPlansLibraryPresenter";
import { AssignProgramSheet, assignErrorCopy } from "../AssignProgramSheet";
import { ClientProgrammesPresenter } from "../ClientProgrammesPresenter";
import { CoachWorkoutLibraryPresenter } from "../CoachWorkoutLibraryPresenter";
import {
  ProgramEditorPresenter,
  type ProgramEditorPresenterProps,
} from "../ProgramEditorPresenter";
import { ProgramsListPresenter } from "../ProgramsListPresenter";
import { makeTrainerClients } from "./trainerClients.fixture";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { settle } from "../../../../../__tests__/settle";

const noop = () => {};
const PROGRAMME: ProgramSummary = {
  id: "p",
  name: "Kraft",
  description: null,
  durationWeeks: 12,
  daysPerWeek: 1,
  workoutCount: 1,
  activeClientCount: 1,
  createdAt: null,
  updatedAt: null,
};

/** Mounts in English, switches to German, and checks nothing stays English. */
function german(ui: ReactElement) {
  const view = renderWithTheme(ui);
  expect(leftInEnglish(view.toJSON() as never)).not.toEqual([]);
  act(() => setCurrentLanguage("de"));
  const check = () => expect(leftInEnglish(view.toJSON() as never)).toEqual([]);
  check();
  return { ...view, check, texts: () => textsOn(view.toJSON() as never) };
}

const editor = (over: Partial<ProgramEditorPresenterProps> = {}) => (
  <ProgramEditorPresenter
    mode="edit"
    name=""
    onNameChange={noop}
    description=""
    onDescriptionChange={noop}
    durationMode="fixed"
    onDurationModeChange={noop}
    durationWeeks={8}
    onDurationWeeksChange={noop}
    daysPerWeek={3}
    onDaysPerWeekChange={noop}
    workouts={[]}
    onMoveWorkout={noop}
    onRemoveWorkout={noop}
    availableWorkouts={[]}
    onAddWorkout={noop}
    assignments={[]}
    onAssignClient={noop}
    onSave={noop}
    saving={false}
    saveError={null}
    canSave
    onDelete={noop}
    deleting={false}
    onBack={noop}
    isLoading={false}
    loadError={null}
    onRetryLoad={noop}
    testID="program-editor"
    {...over}
  />
);

describe("coach programme screens in German", () => {
  afterEach(() => act(() => setCurrentLanguage("en")));

  it("lists programmes, and the filter still sends its stored value", () => {
    const onSegmentChange = jest.fn();
    const list = (programs: ProgramSummary[], searchQuery = "") => (
      <ProgramsListPresenter
        programs={programs}
        searchQuery={searchQuery}
        onSearchChange={noop}
        segment="Active"
        onSegmentChange={onSegmentChange}
        isLoading={false}
        isRefreshing={false}
        onRefresh={noop}
        onCreate={noop}
        onOpenProgram={noop}
      />
    );
    const view = german(
      list([
        PROGRAMME,
        {
          ...PROGRAMME,
          id: "q",
          name: "Basis",
          durationWeeks: null,
          daysPerWeek: 4,
          activeClientCount: 3,
        },
      ]),
    );
    expect(view.getAllByText("AKTIV").length).toBeGreaterThan(0);
    expect(view.getByText("12 WOCHEN")).toBeTruthy();
    expect(view.getByText("FORTLAUFEND")).toBeTruthy();
    expect(view.getByText("1 KUNDE")).toBeTruthy();
    expect(view.getByText("3 KUNDEN")).toBeTruthy();
    expect(view.getByLabelText("Programm: Kraft")).toBeTruthy();
    fireEvent.press(view.getByText("Entwürfe"));
    expect(onSegmentChange).toHaveBeenCalledWith("Drafts");
    view.rerender(list([PROGRAMME], "zzz"));
    view.check();
    view.rerender(list([]));
    view.check();
    expect(view.getByText("Noch keine Programme")).toBeTruthy();
  });

  it("edits a programme: stored values, weeks and statuses", () => {
    const onDurationModeChange = jest.fn();
    const onDurationWeeksChange = jest.fn();
    const person = {
      id: "a",
      clientId: "c",
      clientName: "Priya Shah",
      clientInitials: "PS",
      avatarUrl: null,
      startDate: "2026-06-01",
      endDate: null,
      currentWeek: 3,
    };
    const view = german(
      editor({
        onDurationModeChange,
        onDurationWeeksChange,
        workouts: [
          {
            id: "s",
            workoutId: "w",
            position: 0,
            name: "Beine",
            estimatedDurationMinutes: 45,
          },
        ] as never,
        assignments: ["assigned", "started", "completed", "skipped", "new"].map(
          (status) => ({ ...person, id: status, status }),
        ),
      }),
    );
    for (const text of [
      "Programm bearbeiten",
      "ZUGEWIESEN",
      "GESTARTET",
      "ERLEDIGT",
      "AUSGELASSEN",
      // A status this version doesn't know shows as it is stored.
      "NEW",
    ]) {
      expect(view.getByText(text)).toBeTruthy();
    }
    fireEvent.press(view.getByText("Fortlaufend"));
    expect(onDurationModeChange).toHaveBeenCalledWith("ongoing");
    view.rerender(editor({ durationMode: "ongoing", saving: true }));
    view.check();
    expect(view.getByText("Speichert …")).toBeTruthy();
    view.rerender(editor({ mode: "create", deleting: true }));
    view.check();
    expect(view.getByText("Programm erstellen")).toBeTruthy();
    fireEvent.press(view.getByLabelText("Workout hinzufügen"));
    view.check();
  });

  it("shows a client's programmes and single workouts", () => {
    const page = (
      status: "loading" | "error" | "ready",
      full: boolean,
    ): ReactElement => (
      <ClientProgrammesPresenter
        status={status}
        versionLabel="Version von Sam"
        onOpenWorkout={noop}
        programmes={
          full
            ? [
                {
                  programmeId: "p",
                  assignmentId: "a",
                  name: "Kraft",
                  line: "",
                  sequence: true,
                  nextWorkoutId: "w",
                  workouts: [
                    {
                      key: "k",
                      workoutId: "w",
                      name: "Beine",
                      estimatedDurationMinutes: 50,
                      exerciseCount: 6,
                      state: "next",
                      slot: null,
                      ownVersion: false,
                      doneAt: null,
                    },
                  ],
                },
              ]
            : []
        }
        singles={
          full
            ? [
                {
                  assignmentId: "s",
                  workoutId: "x",
                  name: null,
                  estimatedDurationMinutes: null,
                  dueDate: null,
                  status: "assigned",
                  isProgrammeOccurrence: false,
                  occurrenceIndex: null,
                  isSwapped: false,
                },
              ]
            : []
        }
        fallbackLine=""
        onAssignProgramme={noop}
        onAssignWorkout={noop}
        onStartSession={noop}
        onSwap={noop}
        onRetry={noop}
      />
    );
    const view = german(page("ready", true));
    expect(view.texts().join("|")).toContain("6 Übungen");
    expect(view.getByText("Als Nächstes")).toBeTruthy();
    expect(view.getByText("Einzelnes Workout · jederzeit")).toBeTruthy();
    expect(view.getAllByText("Starten")).toHaveLength(2);
    expect(view.getByText("Tauschen")).toBeTruthy();
    for (const status of ["ready", "loading", "error"] as const) {
      view.rerender(page(status, false));
      view.check();
    }
  });

  it("shows the coach's workout library", () => {
    const workout: Workout = {
      id: "w",
      name: "Beine",
      description: null,
      createdBy: "c",
      visibility: "private",
      estimatedDurationMinutes: 45,
      showInOwnerLibrary: false,
      exercises: [{} as Workout["exercises"][number]],
      createdAt: "",
      updatedAt: "",
    };
    const page = (
      workouts: Workout[],
      error: string | null = null,
      isLoading = false,
    ) => (
      <CoachWorkoutLibraryPresenter
        workouts={workouts}
        error={error}
        isLoading={isLoading}
        isRefreshing={false}
        onRefresh={noop}
        onOpen={noop}
        onCreate={noop}
        onBack={noop}
      />
    );
    const view = german(page([workout]));
    expect(view.texts().join("|")).toContain(
      "1 Übung · Nicht in meinen Workouts",
    );
    view.rerender(page([]));
    view.check();
    view.rerender(page([], "x"));
    view.check();
    view.rerender(page([], null, true));
    view.check();
  });

  it("shows the athlete's programme card, page and check-ins", () => {
    const card = (week: number, totalWeeks: number | null) => (
      <ProgrammeCard
        programName="Kraft"
        week={week}
        totalWeeks={totalWeeks}
        coachName="Ellie"
        onPress={noop}
      />
    );
    const view = german(card(3, 12));
    expect(view.getByText("Woche 3 / 12")).toBeTruthy();
    expect(view.getByText("· noch 9 Wochen")).toBeTruthy();
    view.rerender(card(11, 12));
    expect(view.getByText("· noch 1 Woche")).toBeTruthy();
    view.rerender(card(3, null));
    expect(view.getByText("Woche 3 · fortlaufend")).toBeTruthy();

    const page = (workouts: unknown[]) => (
      <AthleteProgramPresenter
        program={
          {
            ...PROGRAMME,
            status: "started",
            startDate: "2026-12-01",
            endDate: null,
            week: 3,
            workouts,
          } as never
        }
        isLoading={false}
        isRefreshing={false}
        error={null}
        onRefresh={noop}
        onBack={noop}
        onOpenWorkout={noop}
      />
    );
    view.rerender(
      page([
        {
          id: "s",
          workoutId: "w",
          position: 0,
          name: "Beine",
          estimatedDurationMinutes: 45,
        },
      ]),
    );
    view.check();
    expect(view.getByLabelText("Beine öffnen")).toBeTruthy();
    expect(view.texts().join("|")).toContain("45 Min.");
    view.rerender(page([]));
    view.check();

    view.rerender(
      <CoachFormsSection
        toFill={[
          {
            requestId: "a",
            title: "Check-in",
            due: { text: "", tone: "due" },
            detail: "",
            started: false,
          },
        ]}
        done={[
          {
            requestId: "w",
            title: "T",
            subtitle: "",
            waiting: true,
            closed: false,
            missed: false,
            paused: false,
            opens: false,
          },
        ]}
        hasPast={false}
        onDismiss={() => {}}
        onOpenPastList={() => {}}
        offlineNote={null}
        onOpen={noop}
        onOpenPast={noop}
      />,
    );
    view.check();
    expect(view.getByText("1 auszufüllen")).toBeTruthy();
    expect(view.getByLabelText("Check-in ausfüllen")).toBeTruthy();
    expect(view.getByText("Wartet")).toBeTruthy();
  });

  it("shows the nutrition library's three lists", () => {
    const row = { id: "r", title: "Pasta", subtitle: "S", kcal: "1.200" };
    const library = (
      tab: "plans" | "recipes" | "meals",
      rows: (typeof row)[],
    ) => (
      <CoachMealPlansLibraryPresenter
        tab={tab}
        plans={rows}
        recipes={rows}
        meals={rows}
        online
        conflict={false}
        onTab={noop}
        onNew={noop}
        onPlan={noop}
        onPlanMenu={noop}
        onRecipe={noop}
        onImport={noop}
        onDismissConflict={noop}
      />
    );
    const view = german(library("plans", [row]));
    expect(view.getByLabelText("Pasta, S, 1.200 kcal")).toBeTruthy();
    expect(view.getByLabelText("Weitere Aktionen für Pasta")).toBeTruthy();
    for (const tab of ["plans", "recipes", "meals"] as const) {
      view.rerender(library(tab, []));
      view.check();
    }
    expect(view.texts().join("|")).toMatch(/Pläne.*Rezepte.*Gerichte/);
  });

  it("assigns a programme, and explains every refusal", async () => {
    useUserMode.setState({ mode: "coach", isTrainerEligible: true });
    const h = setupCoachForms();
    h.api.trainerClients = makeTrainerClients();
    const view = h.render(<AssignProgramSheet />);
    act(() => useAssignProgramSheet.getState().openSheet("program-1"));
    await waitFor(() =>
      expect(screen.getByTestId("assign-client-c-priya")).toBeTruthy(),
    );
    expect(leftInEnglish(view.toJSON() as never)).not.toEqual([]);
    act(() => setCurrentLanguage("de"));
    fireEvent.press(screen.getByTestId("assign-client-me"));
    fireEvent.press(screen.getByTestId("assign-client-c-priya"));
    await waitFor(() =>
      expect(screen.getByText("An dich und Priya zuweisen")).toBeTruthy(),
    );
    expect(leftInEnglish(view.toJSON() as never)).toEqual([]);

    const codes = [
      "already_assigned",
      "PROGRAM_EMPTY",
      "not_your_client",
      "not_found",
      "planning_not_available",
      "coach_subscription_required",
      undefined,
    ];
    const read = () => [
      ...codes.map((code) => assignErrorCopy(code)),
      assignErrorCopy("already_assigned", true),
    ];
    const inGerman = read();
    act(() => {
      setCurrentLanguage("en");
      useAssignProgramSheet.setState({ open: false, programId: null });
    });
    const inEnglish = read();
    expect(new Set(inGerman).size).toBe(8);
    inGerman.forEach((text, i) => expect(text).not.toBe(inEnglish[i]));
    await settle();
  });
});
