import { act, fireEvent } from "@testing-library/react-native";
import React from "react";
import { Dimensions, StyleSheet, type ViewStyle } from "react-native";

import type { ExerciseSet, SessionExercise } from "@/domain/models/session";
import type { Workout, WorkoutExercise } from "@/domain/models/workout";
import { buildWorkoutSummary } from "@/domain/services/workoutSummary";
import { ExerciseConfigCard } from "@/ui/components/workouts/ExerciseConfigCard";
import { SETTLE_MS } from "@/ui/components/workouts/ReorderableList";
import { color } from "@/ui/theme/tokens";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import {
  mockRowHeight,
  reorderableTestApi,
} from "../../../../__tests__/reorderable-test-api";
import { ActiveSessionPresenter } from "../ActiveSessionPresenter";
import { LoadoutEntryCard } from "../loadout/LoadoutEntryCard";
import { SavedSetupsSection } from "../loadout/SavedSetupsSection";
import { TogetherStartRow } from "../TogetherStartRow";
import { WorkoutDetailPresenter } from "../WorkoutDetailPresenter";
import { WorkoutDetailsPresenter } from "../WorkoutDetailsPresenter";
import { WorkoutFormBody } from "../WorkoutFormBody";

/**
 * The flat workout screens (PER-261, canvas FW1 to FW4): lines instead of
 * boxes, on the open workout, the editor, the details after finishing and the
 * details box while logging.
 */

jest.mock("expo-router", () => ({
  __esModule: true,
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
}));
jest.mock("@/ui/components/workouts/AddExercisePopover", () => ({
  AddExercisePopover: () => null,
}));

type Q = ReturnType<typeof renderWithTheme>;

const styleOf = (q: Q, testID: string): ViewStyle =>
  StyleSheet.flatten(q.getByTestId(testID).props.style) ?? {};

/** A box is a fill, round corners, or a line down both sides. */
const expectNoBox = (style: ViewStyle) => {
  expect(style.backgroundColor ?? "transparent").toBe("transparent");
  expect(style.borderRadius ?? 0).toBe(0);
  // Tamagui writes each corner out.
  expect(style.borderTopLeftRadius ?? 0).toBe(0);
  expect(style.borderWidth ?? 0).toBe(0);
  expect(style.borderRightWidth ?? 0).toBe(0);
};

const before = Dimensions.get("window");
const textSize = (fontScale: number) =>
  act(() => Dimensions.set({ window: { ...before, fontScale } }));
// Jest's own phone has text at double size.
beforeEach(() => textSize(1));
afterEach(() => jest.useRealTimers());
afterEach(() => act(() => Dimensions.set({ window: before })));

const planned = (
  id: string,
  sortOrder: number,
  supersetGroup: number | null = null,
): WorkoutExercise => ({
  id: `we-${id}`,
  exerciseId: id,
  sortOrder,
  supersetGroup,
  targetSets: 3,
  targetRepsMin: 8,
  targetRepsMax: 8,
  targetDurationSeconds: null,
  restSeconds: 60,
  notes: null,
  exercise: {
    id,
    name: `Exercise ${id}`,
    category: "strength",
    difficultyLevel: "intermediate",
    videoUrl: null,
    thumbnailUrl: null,
  },
});

const workout: Workout = {
  id: "w-1",
  name: "Lower Body B",
  description: null,
  createdBy: "me",
  visibility: "private",
  estimatedDurationMinutes: 45,
  showInOwnerLibrary: true,
  exercises: [
    planned("a", 0),
    planned("b", 1),
    planned("c", 2, 1),
    planned("d", 3, 1),
    planned("e", 4),
  ],
  createdAt: "2026-04-28T00:00:00Z",
  updatedAt: "2026-04-28T00:00:00Z",
};

const openWorkout = (
  over: Partial<React.ComponentProps<typeof WorkoutDetailPresenter>> = {},
) =>
  renderWithTheme(
    <WorkoutDetailPresenter
      workout={workout}
      history={null}
      isHistoryLoading={false}
      muscles={["Chest"]}
      equipmentLabel={null}
      isOwner
      isLoading={false}
      error={null}
      onClose={jest.fn()}
      onEdit={jest.fn()}
      onStartWorkout={jest.fn()}
      onExercisePress={jest.fn()}
      {...over}
    />,
  );

describe("the open workout", () => {
  it("draws the top, the history and every exercise without a box", () => {
    const q = openWorkout({
      history: {
        completedCount: 2,
        lastCompletedAt: "2026-04-28T00:00:00Z",
        avgDurationSeconds: 1800,
        lastSession: null,
      },
    });
    for (const id of [
      "workout-detail-hero",
      "workout-detail-history",
      ...["a", "b", "c", "d", "e"].map((x) => `workout-detail-exercise-${x}`),
    ])
      expectNoBox(styleOf(q, id));
  });

  it("joins a superset with one line, and never doubles a line around it", () => {
    const q = openWorkout();
    expect(styleOf(q, "workout-detail-superset-A-line")).toMatchObject({
      borderLeftWidth: 3,
      borderLeftColor: color.$primary,
    });
    const lines = (id: string) => {
      const s = styleOf(q, `workout-detail-exercise-${id}`);
      return [s.borderTopWidth ?? 0, s.borderBottomWidth ?? 0];
    };
    expect(lines("a")).toEqual([0, 1]);
    expect(lines("b")).toEqual([0, 0]); // the superset starts next
    expect(lines("c")).toEqual([0, 1]);
    expect(lines("d")).toEqual([0, 0]); // the superset's own end
    expect(lines("e")).toEqual([1, 1]);
  });

  it("writes Start workout in the ink made for the bright fill", () => {
    const q = openWorkout();
    const start = q.getByTestId("workout-detail-start");
    expect(StyleSheet.flatten(start.props.style).backgroundColor).toBe(
      color.$primary,
    );
    expect(
      StyleSheet.flatten(q.getByText("Start workout").props.style).color,
    ).toBe(color.$primaryInk);
    const icon = start.findAll((n) => n.props.name === "play")[0]!;
    expect(icon.props.color).toBe(color.$primaryInk);
  });

  it("tags an exercise the coach changed, without tinting its row", () => {
    const q = openWorkout({ changedBy: new Map([["b", "Changed by Ellie"]]) });
    expect(q.getByText("Changed by Ellie")).toBeTruthy();
    expect(q.queryByTestId("workout-detail-changed-a")).toBeNull();
    expectNoBox(styleOf(q, "workout-detail-exercise-b"));
  });

  it("shows Adapt to your gym and Saved setups flat, still pressable", () => {
    const onPress = jest.fn();
    const entry = renderWithTheme(
      <LoadoutEntryCard locked={false} onPress={onPress} />,
    );
    expectNoBox(styleOf(entry, "loadout-entry-card"));
    fireEvent.press(entry.getByTestId("loadout-entry-card"));
    expect(onPress).toHaveBeenCalledTimes(1);
    entry.unmount();

    const onOpen = jest.fn();
    const setups = renderWithTheme(
      <SavedSetupsSection
        onOpenVariation={onOpen}
        variations={[
          {
            id: "v",
            name: "Hotel",
            description: null,
            parentWorkoutId: "w-1",
            variationKind: null,
            sourceGymId: null,
            sourceGymName: null,
            sourceEquipmentTypeIds: null,
            estimatedDurationMinutes: null,
            swapCount: 1,
            createdAt: null,
            updatedAt: null,
          },
        ]}
      />,
    );
    const row = styleOf(setups, "loadout-variation-v");
    expectNoBox(row);
    expect(row.borderLeftWidth).toBeUndefined();
    expect(row.minHeight).toBeGreaterThanOrEqual(44);
    fireEvent.press(setups.getByTestId("loadout-variation-v"));
    expect(onOpen).toHaveBeenCalledWith("v");
  });
});

describe("the Train together strip", () => {
  const strip = (flat?: boolean) => {
    const onStart = jest.fn();
    const q = renderWithTheme(
      <TogetherStartRow detail="Nearby" onStart={onStart} flat={flat} />,
    );
    fireEvent.press(q.getByTestId("together-start"));
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(q.getByRole("button").props.accessibilityState).toMatchObject({
      disabled: false,
    });
    expect(q.getByText("Start")).toBeTruthy();
    return q;
  };

  it("keeps its box in the lobby, which passes nothing", () => {
    expect(styleOf(strip(), "together-workout-strip")).toMatchObject({
      minHeight: 44,
      paddingTop: 8,
      paddingBottom: 8,
      paddingLeft: 10,
      paddingRight: 10,
      backgroundColor: color.$surface,
      borderTopColor: color.$border,
      borderTopLeftRadius: 14,
      borderTopWidth: 1,
      borderRightWidth: 1,
    });
  });

  it("is a line above and a 44pt Start on the open workout", () => {
    const q = strip(true);
    const style = styleOf(q, "together-workout-strip");
    expectNoBox(style);
    expect(style.borderTopWidth).toBe(1);
    expect(styleOf(q, "together-start")).toMatchObject({
      minHeight: 44,
      opacity: 1,
    });
    // It dims under the finger.
    fireEvent(q.getByTestId("together-start"), "responderGrant", {
      persist: () => {},
      nativeEvent: {},
    });
    expect(styleOf(q, "together-start").opacity).toBe(0.8);
  });
});

const row = {
  exercise_name: "Romanian Deadlift",
  target_sets: 2,
  target_reps_min: 8,
  target_reps_max: 8,
  rest_seconds: 60,
  superset_group: null as number | null,
  set_reps: null,
};

const card = (
  over: Partial<React.ComponentProps<typeof ExerciseConfigCard>> = {},
) =>
  renderWithTheme(
    <ExerciseConfigCard
      exercise={row}
      index={1}
      onRemove={jest.fn()}
      onConfigChange={jest.fn()}
      onToggleExpanded={jest.fn()}
      {...over}
    />,
  );

describe("an exercise in the editor", () => {
  it("has a line under it and no box", () => {
    const q = card();
    const style = styleOf(q, "exercise-card");
    expectNoBox(style);
    expect(style).toMatchObject({
      borderBottomWidth: 1,
      borderBottomColor: color.$border3,
    });
    expect(style.borderTopWidth ?? 0).toBe(0);
  });

  it("has red lines above and below when Save can't accept it", () => {
    const q = card({ error: "Reps go from 1 to 100." });
    const style = styleOf(q, "exercise-card");
    expectNoBox(style);
    expect(style).toMatchObject({
      borderTopWidth: 1,
      borderTopColor: color.$error,
      borderBottomWidth: 1,
      borderBottomColor: color.$error,
      // Over the line of the exercise before, not beside it.
      marginTop: -1,
    });
    expect(q.getByTestId("exercise-error").props.children).toBe(
      "Reps go from 1 to 100.",
    );
  });

  it("draws its piece of a superset's line, which the last one closes", () => {
    const exercise = { ...row, superset_group: 1 };
    const first = card({
      exercise,
      isSupersetStart: true,
      supersetLetter: "A",
    });
    expect(first.getByText("SUPERSET A")).toBeTruthy();
    expect(styleOf(first, "superset-side")).toMatchObject({
      borderLeftWidth: 3,
      borderLeftColor: color.$primary,
    });
    expect(styleOf(first, "exercise-card").borderBottomWidth).toBe(1);
    first.unmount();

    const last = card({ exercise, isSupersetEnd: true });
    expect(last.queryByText("SUPERSET A")).toBeNull();
    expect(styleOf(last, "superset-side").borderLeftWidth).toBe(3);
    expect(styleOf(last, "exercise-card").borderBottomWidth ?? 0).toBe(0);
    last.unmount();

    // An error still shows on the last one, inside the line.
    const broken = card({ exercise, isSupersetEnd: true, error: "No" });
    expect(styleOf(broken, "superset-side").borderLeftColor).toBe(
      color.$primary,
    );
    expect(styleOf(broken, "exercise-card")).toMatchObject({
      borderBottomWidth: 1,
      borderBottomColor: color.$error,
    });
  });

  it("gives every button a 44pt box", () => {
    const q = card();
    const least = (testID: string) => {
      const node = q.getByTestId(testID);
      const boxes = node
        .findAll((n) => typeof n.type === "string")
        .map((n) => StyleSheet.flatten(n.props.style) ?? {});
      return Math.max(
        ...boxes.map((b) => Number(b.height ?? b.minHeight ?? 0)),
      );
    };
    for (const id of [
      "exercise-header",
      "toggle-button",
      "remove-button",
      "set-0-remove",
      "add-set",
      "same-reps",
      "rest-dec",
      "rest-inc",
    ])
      expect([id, least(id) >= 44]).toEqual([id, true]);
  });

  it("puts a set's reps on a second line from text size 1.3, and no sooner", () => {
    const rows = (scale: number) => {
      textSize(scale);
      const onSetRange = jest.fn();
      const q = card({ onSetRange });
      const count = q.getByTestId("set-row-0").children.length;
      fireEvent.changeText(q.getByTestId("set-0-min"), "6");
      expect(onSetRange).toHaveBeenCalledWith(0, { min: 6 });
      expect(q.getAllByText("Reps")).toHaveLength(2);
      q.unmount();
      return count;
    };
    expect(rows(1)).toBe(1);
    expect(rows(1.29)).toBe(1);
    expect(rows(1.3)).toBe(2);
    expect(rows(2)).toBe(2);
  });
});

const editor = (
  over: Partial<React.ComponentProps<typeof WorkoutFormBody>> = {},
) =>
  renderWithTheme(
    <WorkoutFormBody
      formState={{
        name: "Push",
        description: "",
        visibility: "private",
        showInOwnerLibrary: true,
        exercises: ["Press", "Row"].map((exercise_name, i) => ({
          ...row,
          exercise_name,
          id: `f-${i}`,
          exercise_id: `ex-${i}`,
          sort_order: i,
        })),
      }}
      isSubmitting={false}
      hasAttemptedSubmit={false}
      submitError={null}
      pickerVisible={false}
      isCoachContext={false}
      onSetName={jest.fn()}
      onSetDescription={jest.fn()}
      onSetVisibility={jest.fn()}
      onSetShowInOwnerLibrary={jest.fn()}
      onAddExerciseTap={jest.fn()}
      onClosePicker={jest.fn()}
      onAddExercises={jest.fn()}
      onAddSuperset={jest.fn()}
      onRemoveExercise={jest.fn()}
      onExerciseConfigChange={jest.fn()}
      onReorderExercise={jest.fn()}
      onSubmit={jest.fn()}
      onCancel={jest.fn()}
      headerTitle="Edit Workout"
      backTestID="back"
      saveLabel="Update workout"
      ownerToggleSub="Owner copy"
      {...over}
    />,
  );

/** Let a dropped row finish sliding into place. */
const settle = () => act(() => jest.advanceTimersByTime(SETTLE_MS));

/** The list places rows by the height each row really draws. */
const expectRowsToFit = (q: Q, id: string) => {
  for (const scale of [1, 2, 3]) {
    textSize(scale);
    const drawn = StyleSheet.flatten(
      q.getAllByTestId("compact-reorder-row")[0]!.props.style,
    ).height;
    expect(mockRowHeight(id)).toBe(drawn);
  }
};

const lifted = (q: Q) =>
  q
    .getAllByTestId("compact-reorder-row")
    .map((r) => StyleSheet.flatten(r.props.style).shadowOpacity ?? 0);

describe("the editor", () => {
  it("keeps the boxes on the name, the description and visibility", () => {
    const q = editor();
    for (const id of ["workout-name-input", "workout-description-input"])
      expect(styleOf(q, id)).toMatchObject({
        borderWidth: 1,
        borderRadius: 10,
      });
    expect(q.getByTestId("visibility-private")).toBeTruthy();
    expect(q.queryByTestId("owner-library-row")).toBeNull();
  });

  it("shows the coach the same page with one more row, flat", () => {
    const onSetShowInOwnerLibrary = jest.fn();
    const q = editor({ isCoachContext: true, onSetShowInOwnerLibrary });
    expectNoBox(styleOf(q, "owner-library-row"));
    fireEvent(
      q.getByTestId("show-in-owner-library-toggle"),
      "valueChange",
      false,
    );
    expect(onSetShowInOwnerLibrary).toHaveBeenCalledWith(false);
    expect(q.getAllByTestId("exercise-card")).toHaveLength(2);
  });

  it("tells the reorder list how tall its rows are at every text size", () => {
    const q = editor();
    fireEvent.press(q.getByTestId("reorder-exercises"));
    expectRowsToFit(q, "f-0");
  });

  it("lifts the dragged row, and only until it has landed", () => {
    jest.useFakeTimers();
    const q = editor();
    fireEvent.press(q.getByTestId("reorder-exercises"));
    expect(lifted(q)).toEqual([0, 0]);
    reorderableTestApi.dragStart("f-1");
    expect(lifted(q)).toEqual([0, 0.6]);
    reorderableTestApi.drop("f-1", 1);
    expect(lifted(q)).toEqual([0, 0.6]);
    settle();
    expect(lifted(q)).toEqual([0, 0]);
  });

  it("hides a landing row's words under the row after it", () => {
    jest.useFakeTimers();
    const q = editor();
    fireEvent.press(q.getByTestId("reorder-exercises"));
    const covers = () => q.queryAllByTestId("compact-reorder-row-cover").length;
    reorderableTestApi.dragStart("f-0");
    reorderableTestApi.drop("f-0", 0);
    expect(covers()).toBe(1);
    settle();
    expect(covers()).toBe(0);
  });
});

const done = (id: string, weightKg: number): ExerciseSet => ({
  id,
  sessionExerciseId: "x",
  setNumber: 1,
  weightKg,
  reps: 8,
  rpe: null,
  durationSeconds: null,
  distanceMeters: null,
  isCompleted: true,
  completedAt: null,
});
const logged = (i: number): SessionExercise => ({
  id: `se-${i}`,
  sessionId: "s",
  exerciseId: `ex-${i}`,
  exerciseName: `Exercise ${i}`,
  sortOrder: i,
  supersetGroup: null,
  isSubstituted: false,
  originalExerciseId: null,
  notes: null,
  sets: [done(`set-${i}`, 60)],
});

it("details: a line between exercises, none under the totals' own", () => {
  const q = renderWithTheme(
    <WorkoutDetailsPresenter
      model={buildWorkoutSummary(
        {
          id: "s",
          userId: "me",
          workoutId: null,
          name: "Lower",
          status: "completed",
          startedAt: "2026-10-23T12:00:00.000Z",
          completedAt: "2026-10-23T12:52:00.000Z",
          notes: null,
          exercises: [logged(0), logged(1)],
        },
        3120,
        [],
      )}
      recordsCount={0}
      rating={null}
      onBack={jest.fn()}
      onShare={jest.fn()}
    />,
  );
  const first = styleOf(q, "workout-details-exercise-se-0");
  const second = styleOf(q, "workout-details-exercise-se-1");
  expectNoBox(first);
  expectNoBox(second);
  expect(first.borderTopWidth ?? 0).toBe(0);
  expect(second.borderTopWidth).toBe(1);
});

describe("logging", () => {
  const logging = (
    over: Partial<React.ComponentProps<typeof ActiveSessionPresenter>> = {},
  ) =>
    renderWithTheme(
      <ActiveSessionPresenter
        sessionName="Push Day"
        startedAt="2026-05-05T10:00:00.000Z"
        exercises={[logged(0), logged(1)]}
        previousSetsByExercise={{}}
        templateByExercise={{ "ex-0": { category: "cardio", restSeconds: 90 } }}
        restTimer={{
          isActive: false,
          remainingSeconds: 0,
          totalSeconds: 0,
          progress: 0,
          onSkip: jest.fn(),
          onDismiss: jest.fn(),
        }}
        onLogSet={jest.fn()}
        onUpdateSet={jest.fn()}
        onRemoveSet={jest.fn()}
        onOpenNotes={jest.fn()}
        onOpenSupersetNotes={jest.fn()}
        onSubstitute={jest.fn()}
        onRemoveExercise={jest.fn()}
        onTapExercise={jest.fn()}
        onLogSupersetSet={jest.fn()}
        onRemoveSupersetSet={jest.fn()}
        onAddExercise={jest.fn()}
        onAddExerciseToSuperset={jest.fn()}
        onStartRest={jest.fn()}
        onMinimize={jest.fn()}
        onDiscard={jest.fn()}
        onFinish={jest.fn()}
        onReorderExercise={jest.fn()}
        {...over}
      />,
    );

  it("a coach's details lose their box; the fields keep theirs, at 44pt", () => {
    const q = logging({
      retroactive: true,
      retrospectiveCompletedAt: "2026-05-05T10:00:00.000Z",
      onRetrospectiveDateChange: jest.fn(),
      activityEnvironment: "outdoor",
    });
    expectNoBox(styleOf(q, "session-activity-meta"));
    for (const id of [
      "retrospective-workout-duration",
      "session-location",
      "session-environment-indoor",
      "session-environment-outdoor",
    ])
      expect(styleOf(q, id)).toMatchObject({ minHeight: 44, borderWidth: 1 });
  });

  it("tells the reorder list how tall its rows are at every text size", () => {
    const q = logging();
    fireEvent.press(q.getByTestId("reorder-exercises"));
    expectRowsToFit(q, reorderableTestApi.rows()[0]!);
  });

  it("writes Add exercise on an empty workout in the dark ink", () => {
    const onAddExercise = jest.fn();
    const q = logging({ exercises: [], onAddExercise });
    const add = q.getByTestId("active-session-empty-add");
    const label = add.findAll((n) => n.type === ("Text" as never))[0]!;
    expect(StyleSheet.flatten(label.props.style).color).toBe(color.$primaryInk);
    const icon = add.findAll((n) => n.props.name === "add")[0]!;
    expect(icon.props.color).toBe(color.$primaryInk);
    fireEvent.press(add);
    expect(onAddExercise).toHaveBeenCalledTimes(1);
  });

  it("lifts the dragged row while reordering", () => {
    jest.useFakeTimers();
    const q = logging();
    fireEvent.press(q.getByTestId("reorder-exercises"));
    const id = reorderableTestApi.rows()[0]!;
    reorderableTestApi.dragStart(id);
    expect(lifted(q)).toEqual([0.6, 0]);
    reorderableTestApi.drop(id, 0);
    // The next row hides the dropped one's words while it slides home.
    expect(q.getAllByTestId("compact-reorder-row-cover")).toHaveLength(1);
    settle();
    expect(lifted(q)).toEqual([0, 0]);
  });
});
