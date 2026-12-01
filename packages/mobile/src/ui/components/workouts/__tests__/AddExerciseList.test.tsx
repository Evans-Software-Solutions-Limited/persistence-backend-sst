import { fireEvent, render } from "@testing-library/react-native";
import { ScrollView } from "react-native";

// spec-12.5 (PER-163): count real row renders through a spy item.
const mockItemRender = jest.fn();
jest.mock(
  "@/ui/components/workouts/AddExercisePopover/AddExerciseListItem",
  () => {
    const { Pressable, Text } = jest.requireActual("react-native");
    const React = jest.requireActual("react") as typeof import("react");
    return {
      AddExerciseListItem: (props: {
        exercise: { id: string; name: string };
        isSelected: boolean;
        isDisabled?: boolean;
        onToggle: () => void;
        onInfo: () => void;
      }) => {
        mockItemRender(props.exercise.id);
        return React.createElement(
          Pressable,
          {
            testID: `exercise-row-${props.exercise.id}`,
            onPress: props.onToggle,
            onLongPress: props.onInfo,
            accessibilityState: {
              selected: props.isSelected,
              disabled: props.isDisabled,
            },
          },
          React.createElement(Text, null, props.exercise.name),
        );
      },
    };
  },
);
jest.mock("@/ui/components/PLogoDrawLoader", () => ({
  PLogoDrawLoader: () => {
    const { Text } = jest.requireActual("react-native");
    return <Text>loading</Text>;
  },
}));

// eslint-disable-next-line import/first
import { AddExerciseList } from "../AddExercisePopover/AddExerciseList";

const EXERCISES = [
  { id: "a", name: "Squat" },
  { id: "b", name: "Bench" },
  { id: "c", name: "Row" },
];

function rendersOf(id: string): number {
  return mockItemRender.mock.calls.filter(([x]) => x === id).length;
}

beforeEach(() => mockItemRender.mockClear());

describe("AddExerciseList", () => {
  it("renders every exercise in a FlashList, marking selected and existing rows", () => {
    const v = render(
      <AddExerciseList
        exercises={EXERCISES}
        selectedExerciseIds={["b"]}
        onToggleExercise={jest.fn()}
        onExerciseInfo={jest.fn()}
        isLoading={false}
        existingExerciseIds={["c"]}
      />,
    );
    // The jest FlashList mock is a View with this testID.
    expect(v.getByTestId("flash-list")).toBeTruthy();
    expect(v.UNSAFE_queryAllByType(ScrollView)).toHaveLength(0);
    expect(v.getByTestId("exercise-row-b").props.accessibilityState).toEqual({
      selected: true,
      disabled: false,
    });
    expect(v.getByTestId("exercise-row-c").props.accessibilityState).toEqual({
      selected: false,
      disabled: true,
    });
  });

  it("doesn't re-render rows on an unrelated parent update; calls the newest handlers", () => {
    const firstToggle = jest.fn();
    const v = render(
      <AddExerciseList
        exercises={EXERCISES}
        selectedExerciseIds={[]}
        onToggleExercise={firstToggle}
        onExerciseInfo={jest.fn()}
        isLoading={false}
        existingExerciseIds={[]}
      />,
    );
    const toggle = jest.fn();
    const info = jest.fn();
    // The popovers pass fresh functions (and arrays) on every render.
    v.rerender(
      <AddExerciseList
        exercises={EXERCISES}
        selectedExerciseIds={[]}
        onToggleExercise={toggle}
        onExerciseInfo={info}
        isLoading={false}
        existingExerciseIds={[]}
      />,
    );
    expect(rendersOf("a")).toBe(1);
    expect(rendersOf("b")).toBe(1);

    fireEvent.press(v.getByTestId("exercise-row-a"));
    fireEvent(v.getByTestId("exercise-row-b"), "longPress");
    expect(toggle).toHaveBeenCalledWith("a");
    expect(info).toHaveBeenCalledWith("b");
    expect(firstToggle).not.toHaveBeenCalled();
  });

  it("re-renders only the row that was ticked", () => {
    const toggle = jest.fn();
    const info = jest.fn();
    const v = render(
      <AddExerciseList
        exercises={EXERCISES}
        selectedExerciseIds={[]}
        onToggleExercise={toggle}
        onExerciseInfo={info}
        isLoading={false}
        existingExerciseIds={[]}
      />,
    );
    v.rerender(
      <AddExerciseList
        exercises={EXERCISES}
        selectedExerciseIds={["c"]}
        onToggleExercise={toggle}
        onExerciseInfo={info}
        isLoading={false}
        existingExerciseIds={[]}
      />,
    );
    expect(rendersOf("c")).toBe(2);
    expect(rendersOf("a")).toBe(1);
    expect(rendersOf("b")).toBe(1);
  });

  it("keeps the loading and empty states in a ScrollView with the popover's content style", () => {
    const loading = render(
      <AddExerciseList
        exercises={[]}
        selectedExerciseIds={[]}
        onToggleExercise={jest.fn()}
        onExerciseInfo={jest.fn()}
        isLoading
        existingExerciseIds={[]}
        contentContainerStyle={{ flexGrow: 1 }}
      />,
    );
    expect(loading.getByText("loading")).toBeTruthy();
    expect(
      loading.UNSAFE_getByType(ScrollView).props.contentContainerStyle,
    ).toEqual({ flexGrow: 1 });

    const empty = render(
      <AddExerciseList
        exercises={[]}
        selectedExerciseIds={[]}
        onToggleExercise={jest.fn()}
        onExerciseInfo={jest.fn()}
        isLoading={false}
        existingExerciseIds={[]}
      />,
    );
    expect(empty.getByText("No exercises found")).toBeTruthy();
    expect(empty.queryByTestId("flash-list")).toBeNull();
    expect(
      empty.UNSAFE_getByType(ScrollView).props.contentContainerStyle,
    ).toBeUndefined();
  });
});
