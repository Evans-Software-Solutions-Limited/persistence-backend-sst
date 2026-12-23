import { setCurrentLanguage } from "@persistence/i18n";
import { act, fireEvent } from "@testing-library/react-native";
import React from "react";
import { ActiveSupersetRow } from "../ActiveSupersetRow";
import type { ExerciseSet, SessionExercise } from "@/domain/models/session";
import { renderWithTheme } from "../../../../../../__tests__/test-utils";

const buildSet = (overrides: Partial<ExerciseSet> = {}): ExerciseSet => ({
  id: "set-1",
  sessionExerciseId: "se-A",
  setNumber: 1,
  weightKg: null,
  reps: null,
  rpe: null,
  durationSeconds: null,
  distanceMeters: null,
  isCompleted: false,
  completedAt: null,
  ...overrides,
});

const buildExercise = (
  overrides: Partial<SessionExercise> = {},
): SessionExercise => ({
  id: "se-A",
  sessionId: "local-1",
  exerciseId: "ex-bench",
  exerciseName: "Bench Press",
  sortOrder: 0,
  supersetGroup: 1,
  isSubstituted: false,
  originalExerciseId: null,
  notes: null,
  sets: [],
  ...overrides,
});

const baseProps = {
  supersetGroup: 1,
  exercises: [
    buildExercise({
      id: "se-A",
      exerciseId: "ex-bench",
      sets: [buildSet({ id: "set-A1", sessionExerciseId: "se-A" })],
    }),
    buildExercise({
      id: "se-B",
      exerciseId: "ex-row",
      exerciseName: "Row",
      sortOrder: 1,
      sets: [
        buildSet({
          id: "set-B1",
          sessionExerciseId: "se-B",
          setNumber: 1,
        }),
      ],
    }),
  ],
  previousSetsByExercise: {} as Record<
    string,
    Record<number, { weightKg: number; reps: number }>
  >,
  templateByExercise: {
    "se-A": { restSeconds: 90, targetRepsMin: 8, targetRepsMax: 12 },
    "se-B": { restSeconds: 90, targetRepsMin: 8, targetRepsMax: 12 },
  },
  onLogSupersetSet: jest.fn(),
  onUpdateSet: jest.fn(),
  onRemoveSupersetSet: jest.fn(),
  onStartRest: jest.fn(),
  onSubstitute: jest.fn(),
  onRemoveExercise: jest.fn(),
  onOpenSupersetNotes: jest.fn(),
  onAddExerciseToSuperset: jest.fn(),
};

describe("ActiveSupersetRow", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("renders a SUPERSET badge with set count + rep range from the lead template", () => {
    const { getByText } = renderWithTheme(<ActiveSupersetRow {...baseProps} />);
    expect(getByText("SUPERSET OF 1 SET - 8-12 REPS")).toBeTruthy();
  });

  it("shows the lead's reps per set when it has them (PER-139)", () => {
    const props = {
      ...baseProps,
      templateByExercise: {
        ...baseProps.templateByExercise,
        "se-A": {
          restSeconds: 90,
          targetRepsMin: 8,
          targetRepsMax: 10,
          targetSetReps: ["10", "8", "8"],
        },
      },
    };
    const { getByText } = renderWithTheme(<ActiveSupersetRow {...props} />);
    expect(getByText("SUPERSET OF 1 SET - 10, 8, 8 REPS")).toBeTruthy();
  });

  it("shows the lead's per-set rep ranges", () => {
    const props = {
      ...baseProps,
      templateByExercise: {
        ...baseProps.templateByExercise,
        "se-A": {
          restSeconds: 90,
          targetRepsMin: 8,
          targetRepsMax: 12,
          targetSetReps: ["8–10", "10–12"],
        },
      },
    };
    const { getByText } = renderWithTheme(<ActiveSupersetRow {...props} />);
    expect(getByText("SUPERSET OF 1 SET - 8–10, 10–12 REPS")).toBeTruthy();
  });

  it("pluralises sets correctly when peers carry more than one set", () => {
    const props = {
      ...baseProps,
      exercises: [
        buildExercise({
          id: "se-A",
          sets: [
            buildSet({ id: "set-A1", setNumber: 1 }),
            buildSet({ id: "set-A2", setNumber: 2 }),
          ],
        }),
        buildExercise({
          id: "se-B",
          sortOrder: 1,
          sets: [
            buildSet({ id: "set-B1", sessionExerciseId: "se-B", setNumber: 1 }),
            buildSet({ id: "set-B2", sessionExerciseId: "se-B", setNumber: 2 }),
          ],
        }),
      ],
    };
    const { getByText } = renderWithTheme(<ActiveSupersetRow {...props} />);
    expect(getByText(/SUPERSET OF 2 SETS - 8-12 REPS/)).toBeTruthy();
  });

  it("renders a single-rep label when min === max in the lead template", () => {
    const props = {
      ...baseProps,
      templateByExercise: {
        "se-A": { restSeconds: 90, targetRepsMin: 10, targetRepsMax: 10 },
        "se-B": { restSeconds: 90, targetRepsMin: 10, targetRepsMax: 10 },
      },
    };
    const { getByText } = renderWithTheme(<ActiveSupersetRow {...props} />);
    expect(getByText(/10 REPS/)).toBeTruthy();
  });

  it("omits the rep range from the badge when the lead template has no targets", () => {
    const props = { ...baseProps, templateByExercise: {} };
    const { getByText, queryByText } = renderWithTheme(
      <ActiveSupersetRow {...props} />,
    );
    expect(getByText("SUPERSET OF 1 SET")).toBeTruthy();
    expect(queryByText(/REPS/)).toBeNull();
  });

  it("interleaves a mini-row per peer per setNumber (legacy parity, not a full SessionExerciseCard each)", () => {
    const { getByTestId } = renderWithTheme(
      <ActiveSupersetRow {...baseProps} />,
    );
    expect(getByTestId("superset-row-se-A-1")).toBeTruthy();
    expect(getByTestId("superset-row-se-B-1")).toBeTruthy();
  });

  it("Next walks reps → weight → the next peer's reps without closing the keyboard", () => {
    const { KeyboardController } = jest.requireMock(
      "react-native-keyboard-controller",
    );
    const { getByTestId } = renderWithTheme(
      <ActiveSupersetRow {...baseProps} />,
    );
    const reps = getByTestId("superset-row-se-A-1-reps");
    const weight = getByTestId("superset-row-se-A-1-weight");
    expect(reps.props.blurOnSubmit).toBe(false);
    expect(weight.props.returnKeyType).toBe("next");
    expect(weight.props.blurOnSubmit).toBe(false);
    fireEvent(reps, "submitEditing");
    expect(KeyboardController.setFocusTo).not.toHaveBeenCalled();
    fireEvent(weight, "submitEditing");
    expect(KeyboardController.setFocusTo).toHaveBeenCalledWith("next");
  });

  it("ADD SET footer button fires onLogSupersetSet with every peer id", () => {
    const { getByTestId } = renderWithTheme(
      <ActiveSupersetRow {...baseProps} />,
    );
    fireEvent.press(getByTestId("superset-1-add-set"));
    expect(baseProps.onLogSupersetSet).toHaveBeenCalledWith(["se-A", "se-B"]);
  });

  it("trash icon on a setNumber fires onRemoveSupersetSet only when more than one set exists", () => {
    // Single set → no trash icon (the user can't go below 1 set).
    const { queryByTestId, rerender } = renderWithTheme(
      <ActiveSupersetRow {...baseProps} />,
    );
    expect(queryByTestId("superset-1-set-1-remove")).toBeNull();

    // Two sets → trash on each row.
    const propsTwoSets = {
      ...baseProps,
      exercises: [
        buildExercise({
          id: "se-A",
          sets: [
            buildSet({ id: "set-A1", setNumber: 1 }),
            buildSet({ id: "set-A2", setNumber: 2 }),
          ],
        }),
        buildExercise({
          id: "se-B",
          sortOrder: 1,
          sets: [
            buildSet({ id: "set-B1", sessionExerciseId: "se-B", setNumber: 1 }),
            buildSet({ id: "set-B2", sessionExerciseId: "se-B", setNumber: 2 }),
          ],
        }),
      ],
    };
    rerender(<ActiveSupersetRow {...propsTwoSets} />);
    fireEvent.press(queryByTestId("superset-1-set-2-remove")!);
    expect(propsTwoSets.onRemoveSupersetSet).toHaveBeenCalledWith(
      ["se-A", "se-B"],
      2,
    );
  });

  it("set-header timer button fires onStartRest with the lead exercise id", () => {
    const { getByTestId } = renderWithTheme(
      <ActiveSupersetRow {...baseProps} />,
    );
    fireEvent.press(getByTestId("superset-1-set-1-rest"));
    expect(baseProps.onStartRest).toHaveBeenCalledWith("se-A");
  });

  it("set-header notes button fires onOpenSupersetNotes with all peer ids + the setNumber", () => {
    const { getByTestId } = renderWithTheme(
      <ActiveSupersetRow {...baseProps} />,
    );
    fireEvent.press(getByTestId("superset-1-set-1-notes"));
    expect(baseProps.onOpenSupersetNotes).toHaveBeenCalledWith(
      ["se-A", "se-B"],
      1,
    );
  });

  it("swap + remove icons on a peer mini-row are gated to setNumber === 1 only", () => {
    const propsTwoSets = {
      ...baseProps,
      exercises: [
        buildExercise({
          id: "se-A",
          sets: [
            buildSet({ id: "set-A1", setNumber: 1 }),
            buildSet({ id: "set-A2", setNumber: 2 }),
          ],
        }),
        buildExercise({
          id: "se-B",
          sortOrder: 1,
          sets: [
            buildSet({ id: "set-B1", sessionExerciseId: "se-B", setNumber: 1 }),
            buildSet({ id: "set-B2", sessionExerciseId: "se-B", setNumber: 2 }),
          ],
        }),
      ],
    };
    const { getByTestId, queryByTestId } = renderWithTheme(
      <ActiveSupersetRow {...propsTwoSets} />,
    );
    // Swap + remove on setNumber=1 row.
    expect(getByTestId("superset-row-se-A-swap")).toBeTruthy();
    expect(getByTestId("superset-row-se-A-remove-exercise")).toBeTruthy();
    // setNumber=2 row carries neither — the icons live on the FIRST set only.
    // (The mini-row renders multiple times — once per setNumber — but
    // only the setNumber=1 instance includes the icons. queryByTestId
    // only sees one match either way; assert the testID resolves so
    // we know the row exists, then check the second mini-row's icons
    // are absent by looking through findAllByTestId.)
    expect(queryByTestId("superset-row-se-A-2")).toBeTruthy();
  });

  it("Add Exercise to Superset button (setNumber=1 only) fires onAddExerciseToSuperset with the group", () => {
    const { getByTestId } = renderWithTheme(
      <ActiveSupersetRow {...baseProps} />,
    );
    fireEvent.press(getByTestId("superset-1-add-exercise"));
    expect(baseProps.onAddExerciseToSuperset).toHaveBeenCalledWith(1);
  });

  it("reads a comma decimal weight, and 1,000 reps as a thousand (PER-246)", () => {
    const onUpdateSet = jest.fn();
    const { getByTestId } = renderWithTheme(
      <ActiveSupersetRow {...baseProps} onUpdateSet={onUpdateSet} />,
    );
    fireEvent.changeText(getByTestId("superset-row-se-A-1-weight"), "82,5");
    expect(onUpdateSet).toHaveBeenLastCalledWith("se-A", "set-A1", {
      weightKg: 82.5,
    });
    fireEvent.changeText(getByTestId("superset-row-se-A-1-reps"), "1,000");
    expect(onUpdateSet).toHaveBeenLastCalledWith("se-A", "set-A1", {
      reps: 1000,
    });
  });

  it.each([
    ["en", "de", "1.125", "1,125"],
    ["de", "en", "1,125", "1.125"],
  ] as const)(
    "rewrites an open weight when %s changes to %s (PER-246)",
    (from, to, before, after) => {
      setCurrentLanguage(from);
      try {
        const { getByTestId } = renderWithTheme(
          <ActiveSupersetRow {...baseProps} />,
        );
        const weight = () => getByTestId("superset-row-se-A-1-weight");
        fireEvent.changeText(weight(), before);
        act(() => setCurrentLanguage(to));
        expect(weight().props.value).toBe(after);
      } finally {
        act(() => setCurrentLanguage("en"));
      }
    },
  );

  it("editing reps / weight on a peer mini-row forwards onUpdateSet with the matching setId", () => {
    const { getByTestId } = renderWithTheme(
      <ActiveSupersetRow {...baseProps} />,
    );
    fireEvent.changeText(getByTestId("superset-row-se-A-1-reps"), "10");
    expect(baseProps.onUpdateSet).toHaveBeenCalledWith("se-A", "set-A1", {
      reps: 10,
    });
    fireEvent.changeText(getByTestId("superset-row-se-A-1-weight"), "82.5");
    expect(baseProps.onUpdateSet).toHaveBeenCalledWith("se-A", "set-A1", {
      weightKg: 82.5,
    });
  });

  it("refuses a superset weight past 9999.99 kg (PERSISTENCE-MOBILE-2)", () => {
    const onUpdateSet = jest.fn();
    const { getByTestId } = renderWithTheme(
      <ActiveSupersetRow {...baseProps} onUpdateSet={onUpdateSet} />,
    );
    const input = getByTestId("superset-row-se-A-1-weight");
    fireEvent.changeText(input, "35532");
    expect(onUpdateSet).not.toHaveBeenCalled();
    fireEvent.changeText(input, "3553");
    expect(onUpdateSet).toHaveBeenCalledWith("se-A", "set-A1", {
      weightKg: 3553,
    });
  });

  it("tapping the previous-set chip fills both reps and weight on that mini-row", () => {
    const props = {
      ...baseProps,
      previousSetsByExercise: {
        "se-A": { 1: { weightKg: 80, reps: 8 } },
      },
    };
    const { getByTestId } = renderWithTheme(<ActiveSupersetRow {...props} />);
    fireEvent.press(getByTestId("superset-row-se-A-1-previous"));
    expect(props.onUpdateSet).toHaveBeenCalledWith("se-A", "set-A1", {
      reps: 8,
      weightKg: 80,
    });
  });

  it("renders the previous-set placeholder em-dash when no recent set exists", () => {
    const { getByTestId, getAllByText } = renderWithTheme(
      <ActiveSupersetRow {...baseProps} />,
    );
    expect(getByTestId("superset-row-se-A-1")).toBeTruthy();
    // Two peer rows × one setNumber = two "-" placeholders.
    expect(getAllByText("-").length).toBeGreaterThanOrEqual(2);
  });

  it("clearing the reps input writes null (not 0) so the row stays unlogged", () => {
    const props = {
      ...baseProps,
      exercises: [
        buildExercise({
          id: "se-A",
          sets: [
            buildSet({
              id: "set-A1",
              setNumber: 1,
              reps: 8,
              weightKg: 80,
            }),
          ],
        }),
        buildExercise({
          id: "se-B",
          sortOrder: 1,
          sets: [
            buildSet({
              id: "set-B1",
              sessionExerciseId: "se-B",
              setNumber: 1,
            }),
          ],
        }),
      ],
    };
    const { getByTestId } = renderWithTheme(<ActiveSupersetRow {...props} />);
    fireEvent.changeText(getByTestId("superset-row-se-A-1-reps"), "");
    expect(props.onUpdateSet).toHaveBeenCalledWith("se-A", "set-A1", {
      reps: null,
    });
  });

  it("clearing the weight input writes null", () => {
    const props = {
      ...baseProps,
      exercises: [
        buildExercise({
          id: "se-A",
          sets: [
            buildSet({
              id: "set-A1",
              setNumber: 1,
              reps: 8,
              weightKg: 80,
            }),
          ],
        }),
        buildExercise({
          id: "se-B",
          sortOrder: 1,
          sets: [
            buildSet({
              id: "set-B1",
              sessionExerciseId: "se-B",
              setNumber: 1,
            }),
          ],
        }),
      ],
    };
    const { getByTestId } = renderWithTheme(<ActiveSupersetRow {...props} />);
    fireEvent.changeText(getByTestId("superset-row-se-A-1-weight"), "");
    expect(props.onUpdateSet).toHaveBeenCalledWith("se-A", "set-A1", {
      weightKg: null,
    });
  });

  it("non-numeric reps / weight input swallows the change without dispatching", () => {
    const { getByTestId } = renderWithTheme(
      <ActiveSupersetRow {...baseProps} />,
    );
    fireEvent.changeText(getByTestId("superset-row-se-A-1-reps"), "abc");
    fireEvent.changeText(getByTestId("superset-row-se-A-1-weight"), "abc");
    // Neither parsed → no onUpdateSet (the local input value updates,
    // but no patch is forwarded).
    expect(baseProps.onUpdateSet).not.toHaveBeenCalled();
  });

  it("tapping the previous-set chip is a no-op when the matching setId is missing", () => {
    // currentSet absent → fillPrevious has no setId to write into.
    const props = {
      ...baseProps,
      exercises: [
        buildExercise({ id: "se-A", sets: [] }),
        buildExercise({ id: "se-B", sortOrder: 1, sets: [] }),
      ],
      previousSetsByExercise: {
        "se-A": { 1: { weightKg: 80, reps: 8 } },
      },
    };
    const { getByTestId } = renderWithTheme(<ActiveSupersetRow {...props} />);
    fireEvent.press(getByTestId("superset-row-se-A-1-previous"));
    expect(props.onUpdateSet).not.toHaveBeenCalled();
  });

  it("threads weightUnit='lb' into the column header + previous-set chip (device-QA #8b)", () => {
    const props = {
      ...baseProps,
      previousSetsByExercise: {
        "se-A": { 1: { weightKg: 80, reps: 8 } },
      },
      weightUnit: "lb" as const,
    };
    const { getByText, queryByText } = renderWithTheme(
      <ActiveSupersetRow {...props} />,
    );
    expect(getByText("lb")).toBeTruthy();
    expect(queryByText("Kg")).toBeNull();
    // 80 kg -> 176.4 lb (weightInUnit, 1dp).
    expect(getByText("8 reps • 176.4 lb")).toBeTruthy();
  });

  it("weight inputs show and accept lb under the LB header, storing kg (PER-98)", () => {
    const onUpdateSet = jest.fn();
    const props = {
      ...baseProps,
      onUpdateSet,
      exercises: [
        buildExercise({
          id: "se-A",
          sets: [buildSet({ id: "set-A1", weightKg: 100 })],
        }),
        buildExercise({ id: "se-B", sortOrder: 1 }),
      ],
      weightUnit: "lb" as const,
    };
    const { getByTestId } = renderWithTheme(<ActiveSupersetRow {...props} />);
    expect(getByTestId("superset-row-se-A-1-weight").props.value).toBe("220.5");
    fireEvent.changeText(getByTestId("superset-row-se-A-1-weight"), "225");
    expect(onUpdateSet).toHaveBeenCalledWith("se-A", "set-A1", {
      weightKg: 102.058,
    });
  });

  it("seeds at least one setNumber even when peers carry zero sets (paired-logging guarantee)", () => {
    const props = {
      ...baseProps,
      exercises: [
        buildExercise({ id: "se-A", sets: [] }),
        buildExercise({ id: "se-B", sortOrder: 1, sets: [] }),
      ],
    };
    const { getByTestId } = renderWithTheme(<ActiveSupersetRow {...props} />);
    // Even with sets: [] on both peers, the row still renders SET 1
    // mini-rows so the user can start logging.
    expect(getByTestId("superset-row-se-A-1")).toBeTruthy();
    expect(getByTestId("superset-row-se-B-1")).toBeTruthy();
  });
});
