/**
 * PER-261: the shared parts drawn in light have none of dark's colours.
 */
import { StyleSheet, Text } from "react-native";

import {
  darkColoursIn,
  fireEvent,
  renderInLight,
  renderWithTheme,
} from "../../../../__tests__/test-utils";
import { partsScenes } from "../../../../tools/screens/scenes/parts";
import { buildMilestoneTiers } from "@/ui/containers/buildMilestoneTiers";
import { darkColours, lightColours } from "@/ui/theme/colours";
import { PALETTES } from "@/ui/theme/palette";
import { ConsentSheet } from "../ConsentSheet";
import { MilestonesRowPresenter } from "../MilestonesRowPresenter";
import { TogetherProbePresenter } from "../TogetherProbePresenter";
import { WorkoutRatingPresenter } from "../WorkoutRatingPresenter";
import { EmptyPhotoRow, PhotoRow } from "../progressPhotos/PhotoTile";
import { useShadeFills } from "../you/youKit";

jest.mock("expo-image", () => ({ Image: () => null }));

const noop = () => undefined;

const achievements = [1, 2, 4, 8, 12].map((threshold) => ({
  category: "streak",
  requirements: { streak_type: "workout_streak", threshold },
})) as never;

describe("shared parts in light", () => {
  // The scenes cover each variant. Milestones and photos are below.
  const names = Object.keys(partsScenes).filter(
    (name) => !["parts-milestones", "parts-photos"].includes(name),
  );

  it.each(names)("%s has no dark colour", (name) => {
    const view = renderInLight(partsScenes[name]!.render());
    expect(darkColoursIn(view)).toEqual([]);
  });

  it("draws every milestone tier, earned or not, in light", () => {
    for (const earned of [achievements, []]) {
      const view = renderInLight(
        <MilestonesRowPresenter
          tiers={buildMilestoneTiers(earned, PALETTES.light)}
        />,
      );
      expect(darkColoursIn(view)).toEqual([]);
    }
  });

  it("keeps every tier icon its dark colour in dark", () => {
    const icons = buildMilestoneTiers(achievements, PALETTES.dark).map(
      (tier) => (tier.icon as { props: { color: string } }).props.color,
    );
    expect(icons).toEqual([
      darkColours.$ember,
      darkColours.$primary,
      darkColours.$gold,
      darkColours.$accentTrainer,
      darkColours.$gold,
    ]);
    const [locked] = buildMilestoneTiers([], PALETTES.dark);
    expect((locked!.icon as { props: { color: string } }).props.color).toBe(
      darkColours.$text3,
    );
  });

  it("ticks the consent box in light", () => {
    const view = renderInLight(
      <ConsentSheet
        visible
        onClose={noop}
        onConfirm={noop}
        isSubmitting={false}
        eyebrow="e"
        title="t"
        agree="I agree"
        confirmLabel="Share"
        testIDPrefix="x"
      >
        {null}
      </ConsentSheet>,
    );
    fireEvent.press(view.getByTestId("x-consent-checkbox"));
    expect(darkColoursIn(view)).toEqual([]);
  });

  it("draws the probe's results table in light", () => {
    const op = { totalMs: 1 };
    const view = renderInLight(
      <TogetherProbePresenter
        engine="hermes"
        platform="ios"
        osVersion="18"
        devBuild={false}
        backend="noble"
        progress="Done"
        error={null}
        report={
          {
            benchmarks: [
              { name: "sign", iterations: 1, totalMs: 1, msPerOp: 1 },
            ],
            estimates: [{ participants: 2, sender: op, receiver: op }],
            fixture: { rosterBytes: 1, clonePayloadBytes: 1 },
            environment: { deviceModel: "x" },
          } as never
        }
        onRun={noop}
        onShare={noop}
        onToggleBackend={noop}
      />,
    );
    expect(darkColoursIn(view)).toEqual([]);
  });

  it.each([
    [1, "#34D399"],
    [3, darkColours.$info],
    [5, darkColours.$warning],
    [7, "#FB923C"],
    [10, "#F87171"],
  ])(
    "colours a difficulty of %i for light and keeps dark's",
    (rating, inDark) => {
      const element = (
        <WorkoutRatingPresenter
          initialRating={rating}
          onSubmit={noop}
          onBack={noop}
        />
      );
      const light = renderInLight(element);
      expect(darkColoursIn(light)).toEqual([]);
      light.unmount();
      const dark = renderWithTheme(element);
      expect(
        StyleSheet.flatten(
          dark.getByTestId("workout-rating-message").props.style,
        ).color,
      ).toBe(inDark);
    },
  );

  it("draws empty photo tiles in light", () => {
    const view = renderInLight(<EmptyPhotoRow />);
    expect(darkColoursIn(view)).toEqual([]);
  });

  it("keeps only the chip on a photo dark", () => {
    const view = renderInLight(
      <PhotoRow
        photos={[{ pose: "Front", uri: "u", cacheKey: "k" }]}
        dateLabel="1 Dec"
        onOpen={noop}
      />,
    );
    const left = darkColoursIn(view);
    expect(left.length).toBeGreaterThan(0);
    for (const found of left) {
      expect(found).toMatch(/^Text .*#C2C2CE$/);
    }
  });

  it("shades the legend from the mode's primary", () => {
    function Legend() {
      return <Text>{useShadeFills().join(" ")}</Text>;
    }
    const view = renderInLight(<Legend />);
    expect(view.getByText(new RegExp(lightColours.$primary))).toBeTruthy();
    view.unmount();
    expect(
      renderWithTheme(<Legend />).getByText(
        "rgba(34,211,238,0.25) rgba(34,211,238,0.5) rgba(34,211,238,0.75) #22D3EE",
      ),
    ).toBeTruthy();
  });
});
