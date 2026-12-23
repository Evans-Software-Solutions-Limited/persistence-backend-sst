import { fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { TodaysTrainingSection } from "@/ui/components/composite/TodaysTrainingSection";
import type { TodaysTrainingItem } from "@/domain/models/progress";

function item(over: Partial<TodaysTrainingItem> = {}): TodaysTrainingItem {
  return {
    assignmentId: "a-1",
    workoutId: "w-1",
    name: "Lower A",
    estimatedDurationMinutes: 45,
    dueDate: "2026-07-09",
    assignedByType: "personal_trainer",
    assignedByName: "Coach Jane",
    ...over,
  };
}

const TODAY = "2026-07-09";

describe("<TodaysTrainingSection>", () => {
  it("renders nothing when empty", () => {
    const { queryByTestId } = renderWithTheme(
      <TodaysTrainingSection
        items={[]}
        onOpenWorkout={jest.fn()}
        testID="train-todays-training"
      />,
    );
    expect(queryByTestId("train-todays-training")).toBeNull();
  });

  it("renders a named coach-attribution line + Today due label", () => {
    const { getByText } = renderWithTheme(
      <TodaysTrainingSection
        items={[item()]}
        onOpenWorkout={jest.fn()}
        todayISO={TODAY}
        testID="train-todays-training"
      />,
    );
    expect(getByText("Lower A")).toBeTruthy();
    expect(getByText("Set by Coach Coach Jane · 45 min · Today")).toBeTruthy();
  });

  it("says a coach set it when the coach name is unresolved", () => {
    const { getByText } = renderWithTheme(
      <TodaysTrainingSection
        items={[item({ assignedByName: null })]}
        onOpenWorkout={jest.fn()}
        todayISO={TODAY}
      />,
    );
    expect(getByText("Set by coach · 45 min · Today")).toBeTruthy();
  });

  it("attributes a physio with the role-neutral 'Set by' prefix", () => {
    const { getByText } = renderWithTheme(
      <TodaysTrainingSection
        items={[
          item({ assignedByType: "physiotherapist", assignedByName: "Dr Lee" }),
        ]}
        onOpenWorkout={jest.fn()}
        todayISO={TODAY}
      />,
    );
    expect(getByText("Set by Dr Lee · 45 min · Today")).toBeTruthy();
  });

  it("says a physio set it when the name is unresolved", () => {
    const { getByText } = renderWithTheme(
      <TodaysTrainingSection
        items={[
          item({ assignedByType: "physiotherapist", assignedByName: null }),
        ]}
        onOpenWorkout={jest.fn()}
        todayISO={TODAY}
      />,
    );
    expect(getByText("From physio · 45 min · Today")).toBeTruthy();
  });

  it("a later workout shows its date, a dateless one nothing, and a nameless one reads Workout", () => {
    const { getByText } = renderWithTheme(
      <TodaysTrainingSection
        items={[
          item({ dueDate: "2026-07-12", assignedByName: "Jane" }),
          item({
            assignmentId: "a-2",
            workoutId: "w-2",
            name: null,
            dueDate: null,
            assignedByType: null,
          }),
        ]}
        onOpenWorkout={jest.fn()}
        todayISO={TODAY}
      />,
    );
    expect(getByText("Set by Coach Jane · 45 min · 2026-07-12")).toBeTruthy();
    expect(getByText("Workout")).toBeTruthy();
    expect(getByText("45 min")).toBeTruthy();
  });

  it("marks a past due date Overdue and fires onOpenWorkout", () => {
    const onOpen = jest.fn();
    const { getByText, getByTestId } = renderWithTheme(
      <TodaysTrainingSection
        items={[item({ dueDate: "2026-07-01", assignedByType: null })]}
        onOpenWorkout={onOpen}
        todayISO={TODAY}
      />,
    );
    // Nobody to name: just how long and when.
    expect(getByText("45 min · Overdue")).toBeTruthy();
    fireEvent.press(getByTestId("todays-training-w-1"));
    expect(onOpen).toHaveBeenCalledWith("w-1");
  });
});
