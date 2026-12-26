import { act, fireEvent } from "@testing-library/react-native";
import { coachClientScenes } from "../../../../../tools/screens/scenes/coachClient";
import { coachLibraryScenes } from "../../../../../tools/screens/scenes/coachLibrary";
import { coachTodayScenes } from "../../../../../tools/screens/scenes/coachToday";
import {
  coachWorkScenes,
  sheetReads,
} from "../../../../../tools/screens/scenes/coachWork";
import {
  darkColoursIn,
  renderInLight,
} from "../../../../../__tests__/test-utils";

/** The first frame of every state `bun run screens` draws for a coach. */
const SCENES = {
  ...coachClientScenes,
  ...coachWorkScenes,
  ...coachTodayScenes,
  ...coachLibraryScenes,
};

describe("the coach's screens in light", () => {
  it.each(Object.keys(SCENES))("%s draws no dark-only colour", (name) => {
    const view = renderInLight(SCENES[name]!.render());
    expect(view.toJSON()).not.toBeNull();
    expect(darkColoursIn(view)).toEqual([]);
  });
});

describe("the coach's assign sheets in light, once their rows arrive", () => {
  beforeEach(() => {
    sheetReads.answered = true;
  });
  afterEach(() => {
    sheetReads.answered = false;
  });

  it.each([
    ["coach-sheet-assign-workout", "assign-workout-w-1"],
    ["coach-sheet-swap-workout", "swap-workout-w-1"],
    ["coach-sheet-assign-goal", "assign-goal-type-g0"],
    ["coach-sheet-assign-programme", "assign-client-c-1"],
    ["coach-sheet-assign-programme-client", "assign-program-p-1"],
  ])("%s draws no dark-only colour, picked or not", async (name, row) => {
    const view = renderInLight(coachWorkScenes[name]!.render());
    await view.findByTestId(row);
    expect(darkColoursIn(view)).toEqual([]);

    const unpicked = JSON.stringify(view.toJSON());
    await act(async () => {
      fireEvent.press(view.getByTestId(row));
    });
    expect(JSON.stringify(view.toJSON())).not.toBe(unpicked);
    expect(darkColoursIn(view)).toEqual([]);
  });
});
