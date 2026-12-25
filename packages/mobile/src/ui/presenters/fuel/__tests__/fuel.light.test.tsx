import { processColor } from "react-native";

import { useMacroColours } from "@/ui/presenters/fuel/FuelLogSummaryPresenter";
import {
  darkColoursIn,
  renderInLight,
  renderWithTheme,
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

describe("a pill's words over its fill, in light", () => {
  /** WCAG contrast of two solid colours, as `#RRGGBB` or `rgb()`. */
  const contrast = (a: string, b: string) => {
    const [x, y] = [a, b].map((colour) => {
      const argb = Number(processColor(colour));
      const [r, g, bl] = [16, 8, 0].map((shift) => {
        const v = ((argb >> shift) & 255) / 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
    });
    return (Math.max(x!, y!) + 0.05) / (Math.min(x!, y!) + 0.05);
  };

  it.each(["protein", "carbs", "fat"] as const)(
    "%s is solid and readable, whatever is behind it",
    (macro) => {
      let seen: ReturnType<typeof useMacroColours> | undefined;
      function Probe() {
        seen = useMacroColours();
        return null;
      }
      renderInLight(<Probe />);
      const { chip, text } = seen!;
      expect(chip[macro]).toMatch(/^rgb\(/);
      expect(contrast(text[macro], chip[macro])).toBeGreaterThanOrEqual(4.5);
    },
  );
});

it("fades the photo behind a long name in light, and leaves dark's alone", () => {
  const scene = fuelScenes["fuel-meal-photo-long"]!;
  const fades = (tree: ReturnType<typeof renderWithTheme>) =>
    tree.UNSAFE_root.findAll(
      (n) => Array.isArray(n.props.colors) && typeof n.type === "string",
    ).length;
  const dark = fades(renderWithTheme(scene.render()));
  expect(fades(renderInLight(scene.render()))).toBe(dark + 2);
});
