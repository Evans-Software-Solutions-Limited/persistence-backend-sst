/**
 * PER-261: what the look over every route found in light, and the screens no
 * other light test draws.
 */
import { act } from "@testing-library/react-native";
import { StyleSheet, Text } from "react-native";

import {
  darkColoursIn,
  renderInLight,
  renderWithTheme,
} from "../../../../__tests__/test-utils";
import { sheetReads } from "../../../../tools/screens/scenes/coachWork";
import { gapsScenes } from "../../../../tools/screens/scenes/gaps";
import { useGoalSheet } from "@/state/goal-sheet";
import { RepRange } from "@/ui/components/foundation/RepRange";
import { DrawerSection } from "@/ui/components/profile/DrawerSection";
import { darkColours, lightColours } from "@/ui/theme/colours";
import { CoachPlanHeader } from "../plan/CoachPlanHeader";
import { PlanGoal } from "../plan/PlanGoal";

const noop = () => undefined;
const styleOf = (node: { props: { style?: unknown } }) =>
  StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;

describe("faint marks in light", () => {
  it.each([
    ["light", renderInLight, lightColours],
    ["dark", renderWithTheme, darkColours],
  ] as const)("draws them to be seen in %s", (mode, render, colours) => {
    const goal = render(
      <PlanGoal
        goal={{
          id: "g",
          title: "Squat 120 kg",
          targetValue: 120,
          currentValue: 100,
          unit: "kg",
          targetDate: null,
        }}
      />,
    );
    const [, fill] = goal
      .getByTestId("train-goal-bar")
      .findAll((node) => typeof node.type === "string");
    expect(styleOf(fill!).backgroundColor).toBe(colours.$primaryLine);
    goal.unmount();

    const header = render(
      <CoachPlanHeader
        coach={{ firstName: "Ellie", initials: "EH", subtitle: "" }}
        messages={{
          latest: { preview: "Hi", time: "Now", quoted: true },
          unread: true,
          onOpen: noop,
        }}
      />,
    );
    expect(
      styleOf(header.getByTestId("coach-tab-messages-unread")).backgroundColor,
    ).toBe(colours.$primaryLine);
    header.unmount();

    const reps = render(<RepRange min={5} max={8} onMin={noop} onMax={noop} />);
    expect(styleOf(reps.getByText("–")).color).toBe(
      mode === "light" ? lightColours.$text3 : darkColours.$text4,
    );
    reps.unmount();

    const menu = render(
      <DrawerSection testID="menu">
        <Text>One</Text>
        <Text>Two</Text>
      </DrawerSection>,
    );
    const lines = menu
      .getByTestId("menu")
      .children.map((row) => styleOf(row as never).borderTopColor);
    expect(lines[1]).toMatch(
      mode === "light" ? /^rgba\((?!255,)/ : /^rgba\(255,255,255,0\.07\)$/,
    );
  });
});

/** Photos and the camera window stay dark in both modes. */
const STAYS_DARK = ["gap-photo-viewer", "gap-photo-compare"];
const CAMERA_WINDOW = "in scan-camera-wrap,";

describe("screens with no other light test", () => {
  it.each(Object.keys(gapsScenes).filter((name) => !STAYS_DARK.includes(name)))(
    "%s has no dark colour",
    (name) => {
      const view = renderInLight(gapsScenes[name]!.render());
      expect(view.toJSON()).not.toBeNull();
      expect(
        darkColoursIn(view).filter((found) => !found.includes(CAMERA_WINDOW)),
      ).toEqual([]);
    },
  );

  describe("the goal sheet, once its goals are read", () => {
    beforeEach(() => {
      sheetReads.answered = true;
    });
    afterEach(() => {
      sheetReads.answered = false;
      act(() => useGoalSheet.getState().closeSheet());
    });

    it.each([
      ["gap-goal-sheet-create", "goal-sheet-type-g0"],
      ["gap-goal-sheet-types-failed", "goal-sheet-types-error"],
    ])("%s has no dark colour", async (name, part) => {
      const view = renderInLight(gapsScenes[name]!.render());
      await view.findByTestId(part);
      expect(darkColoursIn(view)).toEqual([]);
    });
  });
});
