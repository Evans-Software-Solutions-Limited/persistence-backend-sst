import { setCurrentLanguage } from "@persistence/i18n";
import { act, fireEvent } from "@testing-library/react-native";

import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { AddExerciseList } from "../AddExercisePopover/AddExerciseList";

const exercise = {
  id: "a",
  name: "Bench Press",
  primary_muscles: [{ name: "Chest" }],
};

afterEach(() => act(() => setCurrentLanguage("en")));

describe("AddExerciseList in German", () => {
  it("translates a memoised row's muscle while mounted, and picks by id", () => {
    const onToggle = jest.fn();
    const screen = renderWithTheme(
      <AddExerciseList
        exercises={[exercise]}
        selectedExerciseIds={[]}
        existingExerciseIds={[]}
        onToggleExercise={onToggle}
        onExerciseInfo={jest.fn()}
        isLoading={false}
      />,
    );
    expect(screen.getByText("Chest")).toBeTruthy();

    act(() => setCurrentLanguage("de"));

    expect(screen.getByText("Brust")).toBeTruthy();
    expect(screen.getByText("Bench Press")).toBeTruthy();
    expect(screen.getByLabelText("Übungsdetails")).toBeTruthy();
    fireEvent.press(screen.getByTestId("exercise-row-a"));
    expect(onToggle).toHaveBeenCalledWith("a");
  });
});
