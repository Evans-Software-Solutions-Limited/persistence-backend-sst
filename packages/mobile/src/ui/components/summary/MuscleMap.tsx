import Body from "react-native-body-highlighter";
import { View } from "@tamagui/core";
import type { MuscleShare } from "@/domain/services/workoutSummary";
import { themed, usePalette } from "@/ui/theme/ColourMode";
import type { Palette } from "@/ui/theme/palette";
import { tint } from "@/ui/theme/tint";

/**
 * `n3b_shade` §3: level 1–4 is primary at 25 / 50 / 75 / 100 %. Light starts
 * stronger, in the darker line cyan, so level 1 stands off an idle muscle.
 */
function shades({ color, pick }: Palette) {
  return [
    tint(color.$primaryLine, pick(0.25, 0.34)),
    tint(color.$primaryLine, pick(0.5, 0.56)),
    tint(color.$primaryLine, pick(0.75, 0.78)),
    color.$primaryLine,
  ] as const;
}
/** Faintest to strongest, for anything drawn beside the body map too. */
export const useMuscleShades = themed(shades);

const ALL_PARTS = [
  "abs",
  "adductors",
  "ankles",
  "biceps",
  "calves",
  "chest",
  "deltoids",
  "feet",
  "forearm",
  "gluteal",
  "hamstring",
  "hands",
  "head",
  "knees",
  "lower-back",
  "neck",
  "obliques",
  "quadriceps",
  "tibialis",
  "trapezius",
  "triceps",
  "upper-back",
] as const;

/**
 * Front and back side by side (canvas row 3c, phone 7), shaded per
 * `muscleShare`. One accessibility label covers both figures.
 *
 * PER-142: the coach's map passes its own `colors` (violet steps) and gives
 * some regions a `fill` of their own (gold for a PR, the Strength tones).
 */
export function MuscleMap(p: {
  muscles: {
    regions: readonly (MuscleShare["regions"][number] & { fill?: string })[];
    accessibilityLabel: MuscleShare["accessibilityLabel"];
  };
  /** Figure height; the width is half of it. */
  height?: number;
  /** Space between the front and back figures (summary 22, You page 2). */
  gap?: number;
  /** The figure follows profile sex; male by default (product rule). */
  gender?: "male" | "female";
  /** Shade palette, index = intensity − 1 (cyan steps by default). */
  colors?: readonly string[];
  testID?: string;
}) {
  const { color } = usePalette();
  const cyan = useMuscleShades();
  const scale = (p.height ?? 280) / 400;
  // The library's own parts carry a grey; every region not worked is set to
  // the canvas idle fill, the head a step lighter.
  const worked = new Set<string>(p.muscles.regions.map((r) => r.slug));
  const data = [
    ...p.muscles.regions.map(({ fill, ...r }) =>
      fill ? { ...r, styles: { fill } } : r,
    ),
    ...ALL_PARTS.filter((slug) => !worked.has(slug)).map((slug) => ({
      slug,
      styles: {
        fill: slug === "head" ? color.$surface4 : color.$bodyMapIdle,
      },
    })),
  ];
  const figure = (side: "front" | "back") => (
    <Body
      data={data}
      side={side}
      gender={p.gender ?? "male"}
      scale={scale}
      colors={p.colors ?? cyan}
      border="none"
      hiddenParts={["hair"]}
      defaultFill={color.$bodyMapIdle}
      defaultStroke={color.$bg}
      defaultStrokeWidth={3}
    />
  );
  return (
    <View
      flexDirection="row"
      justifyContent="center"
      gap={p.gap ?? 22}
      accessible
      accessibilityRole="image"
      accessibilityLabel={p.muscles.accessibilityLabel}
      testID={p.testID ?? "muscle-map"}
    >
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {figure("front")}
      </View>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {figure("back")}
      </View>
    </View>
  );
}
