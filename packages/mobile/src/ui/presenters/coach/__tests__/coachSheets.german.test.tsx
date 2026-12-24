import { setCurrentLanguage } from "@persistence/i18n";
import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { useAssignGoalSheet } from "@/state/assign-goal-sheet";
import { useAssignWorkoutSheet } from "@/state/assign-workout-sheet";
import { useSendBriefSheet } from "@/state/send-brief-sheet";
import { setupCoachForms } from "@/ui/containers/__tests__/coachFormsTestKit";
import { leftInEnglish } from "@/ui/presenters/coachForms/__tests__/leftInEnglish";
import { AssignGoalSheet, assignGoalErrorCopy } from "../AssignGoalSheet";
import {
  AssignWorkoutSheet,
  assignWorkoutErrorCopy,
} from "../AssignWorkoutSheet";
import { SendBriefSheet } from "../SendBriefSheet";

const de = () => act(() => setCurrentLanguage("de"));
const en = () => act(() => setCurrentLanguage("en"));

describe("coach sheets in German", () => {
  afterEach(() =>
    act(() => {
      setCurrentLanguage("en");
      useAssignGoalSheet.getState().closeSheet();
      useAssignWorkoutSheet.getState().closeSheet();
      useSendBriefSheet.getState().closeSheet();
    }),
  );

  it("assigns a goal; an error on screen follows the language", async () => {
    const h = setupCoachForms();
    const view = h.render(<AssignGoalSheet />);
    act(() => useAssignGoalSheet.getState().openForCreate("c"));
    fireEvent.press(await view.findByTestId("assign-goal-type-gt-strength"));
    h.api.nextGoalError = { code: "goal_not_found", message: "x" };
    await act(async () => {
      fireEvent.press(view.getByTestId("assign-goal-submit"));
    });
    expect(view.getByText(/^That goal no longer exists/)).toBeTruthy();
    de();
    expect(view.getByText(/^Dieses Ziel gibt es nicht mehr/)).toBeTruthy();
    expect(view.getByPlaceholderText("JJJJ-MM-TT")).toBeTruthy();
    expect(leftInEnglish(view.toJSON() as never)).toEqual([]);
    act(() =>
      useAssignGoalSheet.getState().openForEdit("c", {
        goalId: "g",
        title: "Kraft",
        targetDate: null,
      } as never),
    );
    expect(view.getByText("Ziel bearbeiten")).toBeTruthy();
    expect(view.getByText("Ziel speichern")).toBeTruthy();
    expect(leftInEnglish(view.toJSON() as never)).toEqual([]);
  });

  it("says when the goal types didn't load or there are none", async () => {
    const h = setupCoachForms();
    h.api.shouldFail = true;
    const view = h.render(<AssignGoalSheet />);
    de();
    act(() => useAssignGoalSheet.getState().openForCreate("c"));
    await waitFor(() =>
      expect(
        view.getByText("Die Zielarten konnten nicht geladen werden."),
      ).toBeTruthy(),
    );
    h.api.shouldFail = false;
    h.api.goalTypes = [];
    fireEvent.press(view.getByText("Erneut versuchen"));
    await waitFor(() =>
      expect(view.getByText("Keine Zielarten verfügbar.")).toBeTruthy(),
    );
  });

  it("sends a brief; the failure follows the language", async () => {
    const h = setupCoachForms();
    h.api.shouldFail = true;
    const view = h.render(<SendBriefSheet />);
    act(() => useSendBriefSheet.getState().openSheet("c", "Sam"));
    fireEvent.changeText(view.getByTestId("send-brief-message"), "Hallo");
    await act(async () => {
      fireEvent.press(view.getByTestId("send-brief-submit"));
    });
    expect(view.getByText(/^Couldn’t send the brief/)).toBeTruthy();
    de();
    expect(view.getByText("Kurznachricht für Sam")).toBeTruthy();
    expect(view.getByTestId("send-brief-error").props.children).toMatch(
      /^Die Kurznachricht konnte nicht/,
    );
    expect(leftInEnglish(view.toJSON() as never)).toEqual([]);
  });

  it("assigns a single workout; an error on screen follows the language", async () => {
    const h = setupCoachForms();
    h.api.getWorkouts = (async () => ({
      ok: true,
      value: { workouts: [{ id: "w", name: "Beine" }] },
    })) as never;
    const view = h.render(<AssignWorkoutSheet />);
    act(() => useAssignWorkoutSheet.getState().openSheet("c"));
    fireEvent.press(await view.findByTestId("assign-workout-w"));
    h.api.nextProgramError = { code: "not_your_client", message: "x" };
    await act(async () => {
      fireEvent.press(view.getByTestId("assign-workout-submit"));
    });
    expect(view.getByText(/^You can only assign workouts/)).toBeTruthy();
    de();
    expect(view.getByText(/^Du kannst Workouts nur/)).toBeTruthy();
    expect(view.getByText("Fällig am (optional)")).toBeTruthy();
    expect(leftInEnglish(view.toJSON() as never)).toEqual([]);
  });

  it("sends a typed due date, and holds back one that isn't a date", async () => {
    const h = setupCoachForms();
    h.api.getWorkouts = (async () => ({
      ok: true,
      value: { workouts: [{ id: "w", name: "Beine" }] },
    })) as never;
    const view = h.render(<AssignWorkoutSheet />);
    de();
    act(() => useAssignWorkoutSheet.getState().openSheet("c"));
    fireEvent.press(await view.findByTestId("assign-workout-w"));
    const submit = () => view.getByTestId("assign-workout-submit");
    fireEvent.changeText(view.getByTestId("assign-workout-due"), "morgen");
    expect(submit().props.accessibilityState).toMatchObject({ disabled: true });
    fireEvent.changeText(view.getByTestId("assign-workout-due"), "2026-12-24");
    await act(async () => {
      fireEvent.press(submit());
    });
    expect(h.api.assignWorkoutCalls).toEqual([
      { clientId: "c", input: { workoutId: "w", dueDate: "2026-12-24" } },
    ]);
  });

  it("says there are no workouts when they didn't load", async () => {
    const h = setupCoachForms();
    h.api.shouldFail = true;
    const view = h.render(<AssignWorkoutSheet />);
    de();
    await act(async () => useAssignWorkoutSheet.getState().openSheet("c"));
    expect(view.getByText(/^Keine Workouts zum Zuweisen/)).toBeTruthy();
  });

  it("has its own German for every goal and workout error", () => {
    const read = () => [
      ...(
        ["not_assigner", "goal_not_found", "no_fields", undefined] as const
      ).map(assignGoalErrorCopy),
      ...["invalid_workout", "not_your_client", undefined].map(
        assignWorkoutErrorCopy,
      ),
    ];
    const english = read();
    de();
    const german = read();
    expect(new Set(german).size).toBe(7);
    german.forEach((text, i) => expect(text).not.toBe(english[i]));
    en();
  });
});
