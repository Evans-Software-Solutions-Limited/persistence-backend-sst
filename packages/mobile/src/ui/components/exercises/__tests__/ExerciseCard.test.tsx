import { fireEvent } from "@testing-library/react-native";

import type { Exercise } from "@/domain/models/exercise";
import { ExerciseCard } from "@/ui/components/exercises/ExerciseCard";
import { cardPressStyle } from "@/ui/components/exercises/ExerciseCard/ExerciseCard";
import { renderWithTheme } from "../../../../../__tests__/test-utils";

type Node = { children: readonly unknown[] };
const textOf = (node: unknown): string =>
  typeof node === "string"
    ? node
    : (node as Node).children.map(textOf).join("");

const buildExercise = (overrides: Partial<Exercise> = {}): Exercise =>
  ({
    id: "ex-1",
    name: "Bench Press",
    description: "Compound chest press.",
    difficulty: "intermediate",
    primaryMuscleGroups: ["uuid-chest"],
    primaryMuscleGroupLabels: ["Chest"],
    equipment: ["uuid-barbell"],
    equipmentLabels: ["Barbell"],
    isCustom: false,
    ...overrides,
  }) as unknown as Exercise;

describe("ExerciseCard (library)", () => {
  it("shows the name, difficulty, muscles and equipment (canvas T5)", () => {
    const { getByText, getByTestId, queryByText } = renderWithTheme(
      <ExerciseCard
        exercise={buildExercise({
          primaryMuscleGroupLabels: ["Chest", "Triceps"],
          equipmentLabels: ["Barbell", "EZ Bar", "Rack"],
        })}
        onPress={jest.fn()}
        testID="card"
      />,
    );
    expect(getByText("Bench Press")).toBeTruthy();
    expect(getByText("intermediate")).toBeTruthy();
    expect(textOf(getByTestId("card-detail"))).toBe(
      "Chest, triceps · Barbell, EZ bar",
    );
    expect(getByTestId("card").props.accessibilityLabel).toBe(
      "Open Bench Press, intermediate, Chest, triceps, Barbell, EZ bar",
    );
    expect(queryByText("Compound chest press.")).toBeNull();
    expect(queryByText("MINE")).toBeNull();
  });

  it("counts the rest once there are three muscles or more", () => {
    const { getByText } = renderWithTheme(
      <ExerciseCard
        exercise={buildExercise({
          primaryMuscleGroupLabels: ["Quads", "Glutes", "Core"],
        })}
        onPress={jest.fn()}
      />,
    );
    expect(getByText("Quads +2")).toBeTruthy();
  });

  it("marks your own exercise MINE", () => {
    const { getByText, getByTestId } = renderWithTheme(
      <ExerciseCard
        exercise={buildExercise()}
        mine
        onPress={jest.fn()}
        testID="card"
      />,
    );
    expect(getByText("MINE")).toBeTruthy();
    expect(getByTestId("card").props.accessibilityLabel).toContain("yours");
  });

  it("fires onPress with the exercise id", () => {
    const onPress = jest.fn();
    const { getByTestId } = renderWithTheme(
      <ExerciseCard
        exercise={buildExercise({ id: "ex-9" })}
        onPress={onPress}
        testID="card"
      />,
    );
    fireEvent.press(getByTestId("card"));
    expect(onPress).toHaveBeenCalledWith("ex-9");
  });

  it("fires onLongPress with the exercise id when provided", () => {
    const onLongPress = jest.fn();
    const { getByTestId } = renderWithTheme(
      <ExerciseCard
        exercise={buildExercise({ id: "ex-7" })}
        onPress={jest.fn()}
        onLongPress={onLongPress}
        testID="card"
      />,
    );
    fireEvent(getByTestId("card"), "longPress");
    expect(onLongPress).toHaveBeenCalledWith("ex-7");
  });

  it("leaves the detail line out without labels", () => {
    const { queryByTestId } = renderWithTheme(
      <ExerciseCard
        testID="card"
        exercise={buildExercise({
          name: "Bare",
          description: null,
          primaryMuscleGroupLabels: [],
          equipmentLabels: [],
        })}
        onPress={jest.fn()}
      />,
    );
    expect(queryByTestId("card-detail")).toBeNull();
  });

  it("handles undefined label arrays (pre-reference-list) gracefully", () => {
    const { getByText, queryByText } = renderWithTheme(
      <ExerciseCard
        exercise={buildExercise({
          name: "Unlabelled",
          primaryMuscleGroupLabels: undefined,
          equipmentLabels: undefined,
        })}
        onPress={jest.fn()}
      />,
    );
    expect(getByText("Unlabelled")).toBeTruthy();
    expect(queryByText("Chest")).toBeNull();
    expect(queryByText("Barbell")).toBeNull();
  });

  it("dims to 0.9 opacity while pressed", () => {
    expect(cardPressStyle({ pressed: true }).opacity).toBe(0.9);
    expect(cardPressStyle({ pressed: false }).opacity).toBe(1);
  });

  it("skips empty-string labels (unresolved UUIDs) and shows the known ones", () => {
    const { getByTestId } = renderWithTheme(
      <ExerciseCard
        testID="card"
        exercise={buildExercise({
          // Leading "" is an unresolved UUID — must not swallow the row.
          primaryMuscleGroupLabels: ["", "Back"],
          // Empty entries must be dropped, not rendered as ghost pills.
          equipmentLabels: ["", "Barbell", ""],
        })}
        onPress={jest.fn()}
      />,
    );
    expect(textOf(getByTestId("card-detail"))).toBe("Back · Barbell");
  });

  it("leaves the detail line out when every label is an empty string", () => {
    const { queryByTestId } = renderWithTheme(
      <ExerciseCard
        testID="card"
        exercise={buildExercise({
          name: "All Unresolved",
          primaryMuscleGroupLabels: ["", ""],
          equipmentLabels: ["", ""],
        })}
        onPress={jest.fn()}
      />,
    );
    expect(queryByTestId("card-detail")).toBeNull();
  });

  it("shows a thumbnail when the exercise has a photo", () => {
    const { getByTestId, queryByTestId } = renderWithTheme(
      <ExerciseCard
        exercise={buildExercise({ thumbnailUrl: "https://cdn.test/b.jpg" })}
        onPress={jest.fn()}
        testID="card"
      />,
    );
    expect(getByTestId("card-thumbnail").props.source).toEqual({
      uri: "https://cdn.test/b.jpg",
    });
    expect(queryByTestId("card-video")).toBeNull();
  });

  it("shows a play tile when the exercise only has a video", () => {
    const { getByTestId, queryByTestId } = renderWithTheme(
      <ExerciseCard
        exercise={buildExercise({ videoUrl: "https://v.test/a.mp4" })}
        onPress={jest.fn()}
        testID="card"
      />,
    );
    expect(getByTestId("card-video")).toBeTruthy();
    expect(queryByTestId("card-thumbnail")).toBeNull();
  });

  it("shows no media tile when the exercise has no media", () => {
    const { queryByTestId, getByText } = renderWithTheme(
      <ExerciseCard
        exercise={buildExercise()}
        onPress={jest.fn()}
        testID="card"
      />,
    );
    expect(getByText("Bench Press")).toBeTruthy();
    expect(queryByTestId("card-thumbnail")).toBeNull();
    expect(queryByTestId("card-video")).toBeNull();
  });

  it("shows muscles or equipment alone, with no stray dot", () => {
    const detail = (over: Partial<Exercise>) => {
      const view = renderWithTheme(
        <ExerciseCard
          exercise={buildExercise(over)}
          onPress={jest.fn()}
          testID="card"
        />,
      );
      const text = textOf(view.getByTestId("card-detail"));
      view.unmount();
      return text;
    };
    expect(detail({ equipmentLabels: [] })).toBe("Chest");
    expect(detail({ primaryMuscleGroupLabels: [] })).toBe("Barbell");
  });
});
