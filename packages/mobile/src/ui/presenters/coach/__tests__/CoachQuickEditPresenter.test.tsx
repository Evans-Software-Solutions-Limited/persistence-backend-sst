import { fireEvent } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { ClientNextSessionPresenter } from "@/ui/presenters/coach/ClientNextSessionPresenter";
import {
  CoachQuickEditPresenter,
  QuickEditSheet,
  type CoachQuickEditPresenterProps,
  type QuickEditSheetProps,
} from "@/ui/presenters/coach/CoachQuickEditPresenter";
import type { ApplyOption } from "@/domain/services/coachQuickEdit.service";

/** A host view's flattened style. */
function style(node: { props: { style?: unknown } }) {
  return StyleSheet.flatten(node.props.style as never) as Record<
    string,
    unknown
  >;
}

describe("ClientNextSessionPresenter (K3b)", () => {
  it("draws Next with no date, the line and the two canvas buttons", () => {
    const onStartSession = jest.fn();
    const onQuickEdit = jest.fn();
    const view = renderWithTheme(
      <ClientNextSessionPresenter
        name="Upper B"
        line="Lean bulk · week 6 · 7 exercises"
        onStartSession={onStartSession}
        onQuickEdit={onQuickEdit}
      />,
    );
    expect(view.getByText("Next")).toBeTruthy();
    expect(view.queryByText(/\d{2}:\d{2}/)).toBeNull();
    expect(view.getByText("Upper B")).toBeTruthy();
    expect(view.getByText("Lean bulk · week 6 · 7 exercises")).toBeTruthy();

    const start = view.getByTestId("client-next-session-start");
    const edit = view.getByTestId("client-next-session-quick-edit");
    expect(
      style(view.getByTestId("client-next-session-start-face")),
    ).toMatchObject({
      height: 42,
      borderTopLeftRadius: 14,
      backgroundColor: "#A78BFA",
    });
    expect(
      style(view.getByTestId("client-next-session-quick-edit-face")),
    ).toMatchObject({
      height: 42,
      borderTopLeftRadius: 14,
      borderTopWidth: 1,
    });
    // 60% / 40% as the canvas splits them.
    expect(StyleSheet.flatten(start.props.style)).toMatchObject({ flex: 3 });
    expect(StyleSheet.flatten(edit.props.style)).toMatchObject({ flex: 2 });

    fireEvent.press(start);
    fireEvent.press(edit);
    expect(onStartSession).toHaveBeenCalledTimes(1);
    expect(onQuickEdit).toHaveBeenCalledTimes(1);
  });
});

const pageProps = (
  over: Partial<CoachQuickEditPresenterProps> = {},
): CoachQuickEditPresenterProps => ({
  status: "ready",
  clientName: "Sam Patel",
  workoutName: "Upper B",
  line: "Lean bulk · week 6 · 2 exercises · ~55 min",
  rows: [
    {
      key: "we-1",
      name: "Bench press",
      line: "4 sets · 8, 6, 6, 5 reps · 2:30 rest",
    },
    {
      key: "we-2",
      name: "Chest-supported row",
      line: "4 sets · 10, 10, 8, 8 reps",
    },
  ],
  activeIndex: null,
  onBack: jest.fn(),
  onDone: jest.fn(),
  onRetry: jest.fn(),
  onOpenExercise: jest.fn(),
  onSwapExercise: jest.fn(),
  onAddExercise: jest.fn(),
  ...over,
});

describe("CoachQuickEditPresenter (C5d)", () => {
  it("draws the eyebrow (no date), the title, the line and numbered rows", () => {
    const p = pageProps({ activeIndex: 0 });
    const view = renderWithTheme(<CoachQuickEditPresenter {...p} />);
    const eyebrow = view.getByTestId("coach-quick-edit-eyebrow");
    expect(eyebrow.props.children).toBe("Sam Patel · Next");
    expect(StyleSheet.flatten(eyebrow.props.style)).toMatchObject({
      textTransform: "uppercase",
      letterSpacing: 2.6,
      color: "#A78BFA",
    });
    expect(view.getByText("Upper B")).toBeTruthy();
    expect(
      view.getByText("Lean bulk · week 6 · 2 exercises · ~55 min"),
    ).toBeTruthy();
    expect(view.getByText("1")).toBeTruthy();
    expect(view.getByText("2")).toBeTruthy();
    expect(view.getByText("4 sets · 8, 6, 6, 5 reps · 2:30 rest")).toBeTruthy();
    // The row being edited is tinted violet, edge to edge.
    expect(
      StyleSheet.flatten(
        view.getByTestId("coach-quick-edit-row-0").props.style,
      ),
    ).toMatchObject({
      backgroundColor: "rgba(167,139,250,0.08)",
      marginLeft: -20,
    });
    expect(
      StyleSheet.flatten(
        view.getByTestId("coach-quick-edit-row-1").props.style,
      ),
    ).toMatchObject({ backgroundColor: "transparent" });
  });

  it("each control calls its handler", () => {
    const p = pageProps();
    const view = renderWithTheme(<CoachQuickEditPresenter {...p} />);
    fireEvent.press(view.getByTestId("coach-quick-edit-back"));
    fireEvent.press(view.getByTestId("coach-quick-edit-done"));
    fireEvent.press(view.getByTestId("coach-quick-edit-row-1-open"));
    fireEvent.press(view.getByLabelText("Swap Bench press"));
    fireEvent.press(view.getByTestId("coach-quick-edit-add"));
    expect(p.onBack).toHaveBeenCalled();
    expect(p.onDone).toHaveBeenCalled();
    expect(p.onOpenExercise).toHaveBeenCalledWith(1);
    expect(p.onSwapExercise).toHaveBeenCalledWith(0);
    expect(p.onAddExercise).toHaveBeenCalled();
  });

  it("shows a partly applied save as an amber notice, and nothing without one", () => {
    const view = renderWithTheme(
      <CoachQuickEditPresenter
        {...pageProps({ notice: "Saved for the rest of Sam’s programme." })}
      />,
    );
    const notice = view.getByTestId("coach-quick-edit-notice");
    expect(notice.props.children).toBe(
      "Saved for the rest of Sam’s programme.",
    );
    expect(StyleSheet.flatten(notice.props.style)).toMatchObject({
      color: "#FBBF24",
    });
    view.unmount();
    expect(
      renderWithTheme(
        <CoachQuickEditPresenter {...pageProps()} />,
      ).queryByTestId("coach-quick-edit-notice"),
    ).toBeNull();
  });

  it("loading, error with Try again, and a finished programme", () => {
    const loading = renderWithTheme(
      <CoachQuickEditPresenter
        {...pageProps({ status: "loading", line: "" })}
      />,
    );
    expect(loading.getByText("Loading the workout…")).toBeTruthy();
    expect(loading.queryByTestId("coach-quick-edit-line")).toBeNull();
    loading.unmount();

    const p = pageProps({ status: "error" });
    const error = renderWithTheme(<CoachQuickEditPresenter {...p} />);
    fireEvent.press(error.getByTestId("coach-quick-edit-retry"));
    expect(p.onRetry).toHaveBeenCalled();
    expect(error.queryByTestId("coach-quick-edit-add")).toBeNull();
    error.unmount();

    const empty = renderWithTheme(
      <CoachQuickEditPresenter {...pageProps({ status: "empty" })} />,
    );
    expect(
      empty.getByText("Every workout in this programme is done."),
    ).toBeTruthy();
  });
});

const OPTIONS: ApplyOption[] = [
  {
    scope: "session",
    title: "This session only",
    detail: "Workout 22 of 48",
    enabled: true,
  },
  {
    scope: "rest",
    title: "Rest of Sam’s programme",
    detail: "Weeks 6–12 · Sam only",
    enabled: true,
  },
  {
    scope: "library",
    title: "The programme in your Library",
    detail: "Sam has their own version of this workout",
    enabled: false,
  },
];

const sheetProps = (
  over: Partial<QuickEditSheetProps> = {},
): QuickEditSheetProps => ({
  visible: true,
  onClose: jest.fn(),
  exerciseName: "Bench press",
  subline: "Sam sets the weight",
  reps: [8, 6, 6, 5],
  rest: "2:30",
  onStep: jest.fn(),
  onAddSet: jest.fn(),
  onSameReps: jest.fn(),
  onSwapExercise: jest.fn(),
  options: OPTIONS,
  scope: "rest",
  onScope: jest.fn(),
  onSave: jest.fn(),
  canSave: true,
  saving: false,
  error: null,
  ...over,
});

describe("QuickEditSheet (C5e)", () => {
  it("draws a row per set, the chips, the rest and the swap row", () => {
    const view = renderWithTheme(<QuickEditSheet {...sheetProps()} />);
    expect(view.getByText("Bench press")).toBeTruthy();
    expect(view.getByText("Sam sets the weight")).toBeTruthy();
    for (const [i, reps] of [8, 6, 6, 5].entries()) {
      expect(view.getByText(`Set ${i + 1}`)).toBeTruthy();
      expect(
        view.getByTestId(`quick-edit-set-${i + 1}-reps`).props.children,
      ).toBe(reps);
    }
    expect(view.getByText("Add set")).toBeTruthy();
    expect(view.getByText("Same reps for all")).toBeTruthy();
    expect(view.getByText("Rest 2:30")).toBeTruthy();
    expect(view.getByText("Swap exercise")).toBeTruthy();
    expect(view.getByText("Apply to")).toBeTruthy();
    expect(view.getByText("Save change")).toBeTruthy();
  });

  it("steppers, chips, swap, scope and save call their handlers", () => {
    const p = sheetProps();
    const view = renderWithTheme(<QuickEditSheet {...p} />);
    fireEvent.press(view.getByLabelText("More reps, set 2"));
    fireEvent.press(view.getByLabelText("Fewer reps, set 4"));
    fireEvent.press(view.getByTestId("quick-edit-add-set"));
    fireEvent.press(view.getByTestId("quick-edit-same-reps"));
    fireEvent.press(view.getByTestId("quick-edit-swap-exercise"));
    fireEvent.press(view.getByTestId("quick-edit-scope-session"));
    fireEvent.press(view.getByTestId("quick-edit-sheet-save"));
    expect(p.onStep).toHaveBeenCalledWith(1, 1);
    expect(p.onStep).toHaveBeenCalledWith(3, -1);
    expect(p.onAddSet).toHaveBeenCalled();
    expect(p.onSameReps).toHaveBeenCalled();
    expect(p.onSwapExercise).toHaveBeenCalled();
    expect(p.onScope).toHaveBeenCalledWith("session");
    expect(p.onSave).toHaveBeenCalled();
  });

  it("the chosen option is checked; a disabled one can't be picked", () => {
    const p = sheetProps();
    const view = renderWithTheme(<QuickEditSheet {...p} />);
    const rest = view.getByTestId("quick-edit-scope-rest");
    expect(rest.props.accessibilityState).toMatchObject({ checked: true });
    expect(style(view.getByTestId("quick-edit-scope-rest-card"))).toMatchObject(
      {
        borderTopColor: "#A78BFA",
        backgroundColor: "rgba(167,139,250,0.10)",
      },
    );
    const library = view.getByTestId("quick-edit-scope-library");
    expect(library.props.accessibilityState).toMatchObject({
      checked: false,
      disabled: true,
    });
    fireEvent.press(library);
    expect(p.onScope).not.toHaveBeenCalled();
  });

  it("limits: no fewer than 1 rep, no more than 100, no more than 20 sets", () => {
    const p = sheetProps({
      reps: [1, 100, ...Array.from({ length: 18 }, () => 5)],
      rest: null,
    });
    const view = renderWithTheme(<QuickEditSheet {...p} />);
    expect(
      view.getByLabelText("Fewer reps, set 1").props.accessibilityState,
    ).toMatchObject({ disabled: true });
    expect(
      view.getByLabelText("More reps, set 2").props.accessibilityState,
    ).toMatchObject({ disabled: true });
    expect(
      view.getByTestId("quick-edit-add-set").props.accessibilityState,
    ).toMatchObject({ disabled: true });
    expect(view.queryByTestId("quick-edit-rest")).toBeNull();
  });

  it("shows the error, and Save waits while saving or invalid", () => {
    const saving = renderWithTheme(
      <QuickEditSheet
        {...sheetProps({
          saving: true,
          error: "Couldn't save the change. Please try again.",
        })}
      />,
    );
    expect(saving.getByText("Saving…")).toBeTruthy();
    expect(saving.getByTestId("quick-edit-sheet-error")).toBeTruthy();
    expect(
      saving.getByTestId("quick-edit-sheet-save").props.accessibilityState,
    ).toMatchObject({ disabled: true });
    saving.unmount();

    const invalid = renderWithTheme(
      <QuickEditSheet {...sheetProps({ canSave: false })} />,
    );
    expect(
      invalid.getByTestId("quick-edit-sheet-save").props.accessibilityState,
    ).toMatchObject({ disabled: true });
  });
});
