import {
  darkColoursIn,
  renderInLight,
} from "../../../../../../__tests__/test-utils";
import { SessionExerciseCard } from "../SessionExerciseCard";

const noop = jest.fn();

describe("SessionExerciseCard in light", () => {
  it.each([null, "Elbows in"])("has no dark colours (notes: %s)", (notes) => {
    const view = renderInLight(
      <SessionExerciseCard
        exercise={{
          id: "se-1",
          sessionId: "s-1",
          exerciseId: "ex",
          exerciseName: "Bench Press",
          sortOrder: 0,
          supersetGroup: null,
          isSubstituted: false,
          originalExerciseId: null,
          notes,
          sets: [],
        }}
        previousSetsBySetNumber={{}}
        targetSets={3}
        targetRepsMin={8}
        restSeconds={60}
        onLogSet={noop}
        onUpdateSet={noop}
        onRemoveSet={noop}
        onOpenNotes={noop}
        onSubstitute={noop}
        onRemoveExercise={noop}
        onTapExercise={noop}
        onStartRest={noop}
        onSkip={noop}
      />,
    );
    expect(darkColoursIn(view)).toEqual([]);
  });
});
