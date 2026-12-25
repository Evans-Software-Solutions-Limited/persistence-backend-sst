import { coachClientScenes } from "../../../../../tools/screens/scenes/coachClient";
import { coachLibraryScenes } from "../../../../../tools/screens/scenes/coachLibrary";
import { coachTodayScenes } from "../../../../../tools/screens/scenes/coachToday";
import { coachWorkScenes } from "../../../../../tools/screens/scenes/coachWork";
import {
  darkColoursIn,
  renderInLight,
} from "../../../../../__tests__/test-utils";

/** Every state `bun run screens` draws of the coach's screens. */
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
