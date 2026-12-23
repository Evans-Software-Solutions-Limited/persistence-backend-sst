import { setCurrentLanguage } from "@persistence/i18n";
import { act, fireEvent } from "@testing-library/react-native";

import { EMPTY_FORM_STATE } from "@/ui/hooks/useWorkoutForm";
import { WorkoutCreatorPresenter } from "../WorkoutCreatorPresenter";
import { renderWithTheme } from "../../../../__tests__/test-utils";

jest.mock("@/ui/components/workouts/AddExercisePopover", () => ({
  AddExercisePopover: () => null,
}));

afterEach(() => act(() => setCurrentLanguage("en")));

describe("the workout form in German", () => {
  it("changes while open, and still sends the English visibility", () => {
    const onSetVisibility = jest.fn();
    const noop = jest.fn();
    const screen = renderWithTheme(
      <WorkoutCreatorPresenter
        formState={EMPTY_FORM_STATE}
        isSubmitting={false}
        hasAttemptedSubmit={false}
        submitError={null}
        pickerVisible={false}
        isCoachContext={false}
        onSetName={noop}
        onSetDescription={noop}
        onSetVisibility={onSetVisibility}
        onSetShowInOwnerLibrary={noop}
        onAddExerciseTap={noop}
        onClosePicker={noop}
        onAddExercises={noop}
        onAddSuperset={noop}
        onRemoveExercise={noop}
        onExerciseConfigChange={noop}
        onSubmit={noop}
        onCancel={noop}
      />,
    );
    expect(screen.getByText("Friends")).toBeTruthy();

    act(() => setCurrentLanguage("de"));

    expect(screen.getByText("Workout erstellen")).toBeTruthy();
    expect(screen.getByText("Übungen · 0")).toBeTruthy();
    fireEvent.press(screen.getByText("Freunde"));
    expect(onSetVisibility).toHaveBeenCalledWith("friends");
  });
});
