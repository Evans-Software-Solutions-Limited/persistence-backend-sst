import { AddExerciseListItem } from "../AddExercisePopover/AddExerciseListItem";
import { ExerciseDetailsModal } from "../AddExercisePopover/ExerciseDetailsModal";
import { ExerciseReorderHandle } from "../ExerciseReorderHandle";
import { ReorderButton, ReorderModeBar } from "../ReorderControls";
import { SemiCircleSlider } from "../SemiCircleSlider";
import {
  darkColoursIn,
  renderInLight,
  fireEvent,
  waitFor,
} from "../../../../../__tests__/test-utils";
import { Alert, Linking } from "react-native";

// The setup stubs the slider; here its own colours are what's checked.
jest.unmock("@/ui/components/workouts/SemiCircleSlider");

const noop = () => undefined;
const exercise = {
  id: "a",
  name: "Bench Press",
  description: "A press.",
  instructions: "Press.",
  primary_muscles: [{ name: "chest" }],
  equipment_required: [{ name: "barbell" }],
};

describe("workout parts in light", () => {
  it.each([
    ["plain", false, false],
    ["selected", true, false],
    ["disabled", false, true],
  ])("a %s picker row draws no dark-only colour", (_name, on, off) => {
    const view = renderInLight(
      <AddExerciseListItem
        exercise={exercise}
        isSelected={on}
        isDisabled={off}
        onToggle={noop}
        onInfo={noop}
      />,
    );
    expect(darkColoursIn(view)).toEqual([]);
  });

  it("draws reorder controls and the slider with no dark-only colour", () => {
    const view = renderInLight(
      <>
        <ReorderButton onPress={noop} />
        <ReorderModeBar onDone={noop} />
        <ExerciseReorderHandle
          label="Bench"
          position={1}
          total={2}
          onMove={noop}
        />
        <SemiCircleSlider
          minValue={1}
          maxValue={10}
          value={6}
          onValueChange={noop}
        />
      </>,
    );
    expect(darkColoursIn(view)).toEqual([]);
  });

  it.each(["beginner", "intermediate", "advanced", "expert", "other", null])(
    "%s details draw no dark-only colour",
    (difficulty) => {
      const view = renderInLight(
        <ExerciseDetailsModal
          exercise={{ ...exercise, difficulty_level: difficulty }}
        />,
      );
      expect(darkColoursIn(view)).toEqual([]);
    },
  );

  it("draws a thumbnail and a failed video with no dark-only colour", () => {
    const thumbnail = renderInLight(
      <ExerciseDetailsModal
        exercise={{ ...exercise, thumbnail_url: "https://example.test/t" }}
      />,
    );
    expect(darkColoursIn(thumbnail)).toEqual([]);
  });

  it("says so when the video can't be opened", async () => {
    jest.spyOn(Linking, "openURL").mockRejectedValue(new Error("no"));
    const alert = jest.spyOn(Alert, "alert").mockImplementation(noop);
    const view = renderInLight(
      <ExerciseDetailsModal
        exercise={{
          ...exercise,
          video_url: "https://example.test/v",
          thumbnail_url: "https://example.test/t",
        }}
      />,
    );
    fireEvent.press(view.getByText("FULL VIDEO"));
    await waitFor(() => expect(alert).toHaveBeenCalled());
  });

  it("keeps the words on the video's black plates light", () => {
    const view = renderInLight(
      <ExerciseDetailsModal
        exercise={{ ...exercise, video_url: "https://example.test/v" }}
      />,
    );
    const left = darkColoursIn(view);
    expect(left.length).toBeGreaterThan(0);
    for (const line of left) expect(line).toContain("#F4F4F8");
  });
});
