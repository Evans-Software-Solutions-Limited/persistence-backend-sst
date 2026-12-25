import {
  darkColoursIn,
  renderInLight,
} from "../../../../../__tests__/test-utils";
import { fuelScenes } from "../../../../../tools/screens/scenes/fuel";
import { fuelPlansScenes } from "../../../../../tools/screens/scenes/fuelPlans";

const scenes = Object.entries({ ...fuelScenes, ...fuelPlansScenes });
/** The photo being read or logged has a dark window around it. */
const PHOTO = /^fuel-snap(-reading)?$/;

describe("Fuel in light", () => {
  it.each(scenes.filter(([name]) => !PHOTO.test(name)))(
    "%s has no dark colours",
    (_name, scene) => {
      expect(darkColoursIn(renderInLight(scene.render()))).toEqual([]);
    },
  );

  it.each(scenes.filter(([name]) => PHOTO.test(name)))(
    "%s is dark around the photo and nowhere else",
    (_name, scene) => {
      const dark = darkColoursIn(renderInLight(scene.render()));
      expect(dark.length).toBeGreaterThan(0);
      expect(
        dark.filter((d) => !/ in snap-(photo|recognizing)/.test(d)),
      ).toEqual([]);
    },
  );
});
