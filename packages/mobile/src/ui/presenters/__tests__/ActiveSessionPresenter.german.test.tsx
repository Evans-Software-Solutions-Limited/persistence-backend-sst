import { act } from "@testing-library/react-native";
import { setCurrentLanguage } from "@persistence/i18n";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { ActiveSessionPresenter } from "../ActiveSessionPresenter";

const noop = jest.fn();

describe("ActiveSessionPresenter in German", () => {
  afterEach(() => act(() => setCurrentLanguage("en")));

  it("changes the open set table and keeps the saved session name", () => {
    const r = renderWithTheme(
      <ActiveSessionPresenter
        sessionName="Quick Workout"
        startedAt="2026-05-05T10:00:00.000Z"
        exercises={[
          {
            id: "se-1",
            sessionId: "local-1",
            exerciseId: "ex-bench",
            exerciseName: "Bench Press",
            sortOrder: 0,
            supersetGroup: null,
            isSubstituted: false,
            originalExerciseId: null,
            notes: null,
            sets: [],
          },
        ]}
        previousSetsByExercise={{}}
        templateByExercise={{
          "se-1": {
            restSeconds: 90,
            targetSets: 1,
            targetRepsMin: 8,
            targetRepsMax: 10,
          },
        }}
        restTimer={{
          isActive: false,
          remainingSeconds: 0,
          totalSeconds: 0,
          progress: 0,
          onSkip: noop,
          onDismiss: noop,
        }}
        onLogSet={noop}
        onUpdateSet={noop}
        onRemoveSet={noop}
        onOpenNotes={noop}
        onOpenSupersetNotes={noop}
        onSubstitute={noop}
        onRemoveExercise={noop}
        onTapExercise={noop}
        onLogSupersetSet={noop}
        onRemoveSupersetSet={noop}
        onAddExercise={noop}
        onAddExerciseToSuperset={noop}
        onStartRest={noop}
        onMinimize={noop}
        onDiscard={noop}
        onFinish={noop}
      />,
    );
    expect(r.getByText("Quick Workout")).toBeTruthy();
    expect(r.getByText("1 set × 8-10 reps")).toBeTruthy();
    expect(r.getByText("90S REST")).toBeTruthy();
    act(() => setCurrentLanguage("de"));
    expect(r.getByText("Schnelles Workout")).toBeTruthy();
    expect(r.getByText("1 Satz × 8-10 Wdh.")).toBeTruthy();
    expect(r.getByText("SATZ")).toBeTruthy();
    expect(r.getByText("ZULETZT")).toBeTruthy();
    expect(r.getByText("WDH.")).toBeTruthy();
    expect(r.getByText("90S PAUSE")).toBeTruthy();
    expect(r.getByText("Workout beenden")).toBeTruthy();
  });
});
