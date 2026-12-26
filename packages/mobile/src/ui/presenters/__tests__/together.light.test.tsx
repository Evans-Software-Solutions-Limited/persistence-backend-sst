/**
 * PER-261: Train Together, one phone and sent workouts in light, in every
 * state the preview scenes draw.
 */
import { fireEvent } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import {
  darkColoursIn,
  renderInLight,
  renderWithTheme,
} from "../../../../__tests__/test-utils";
import { togetherScenes } from "../../../../tools/screens/scenes/together";
import { darkColours, lightColours } from "@/ui/theme/colours";
import { useTogetherToneColours } from "../TogetherAthleteAvatar";
import { StatusChip } from "../onePhone/PickPartnersPresenter";
import { TimeChip } from "../onePhone/onePhoneKit";
import { NOW } from "../onePhone/__tests__/onePhoneFixtures";

type View = ReturnType<typeof renderInLight>;
const styleOf = (node: { props: Record<string, unknown> }) =>
  (StyleSheet.flatten(node.props.style as object) ?? {}) as Record<
    string,
    unknown
  >;
const hosts = (view: View) =>
  view.UNSAFE_root.findAll((n) => typeof n.type === "string");
const scene = (name: string) => togetherScenes[name]!.render();
const names = Object.keys(togetherScenes);
/** The camera's own page is dark in both modes. */
const CAMERA = "together-scanner";

describe("every Together state in light", () => {
  it.each(names.filter((n) => n !== CAMERA))(
    "%s has nothing dark left",
    (name) => {
      expect(darkColoursIn(renderInLight(scene(name)))).toEqual([]);
    },
  );

  it.each(names)("%s has a rim on every solid fill", (name) => {
    const fills = new Map<unknown, unknown>([
      [lightColours.$primary, lightColours.$primaryEdge],
      [lightColours.$gold, lightColours.$goldEdge],
      [lightColours.$ember, lightColours.$emberEdge],
      [lightColours.$success, lightColours.$successEdge],
      [lightColours.$warning, lightColours.$warningEdge],
      [lightColours.$error, lightColours.$errorEdge],
      [lightColours.$info, lightColours.$infoEdge],
    ]);
    const bare = hosts(renderInLight(scene(name))).filter((n) => {
      const s = styleOf(n);
      const rim = fills.get(s.backgroundColor);
      return (
        rim && ![s.outlineColor, s.borderColor, s.borderTopColor].includes(rim)
      );
    });
    expect(bare.map((n) => styleOf(n))).toEqual([]);
  });

  it.each(names)("%s has no rim in dark", (name) => {
    const rims = hosts(renderWithTheme(scene(name))).map(
      (n) => styleOf(n).outlineColor,
    );
    expect(rims.filter((c) => c && c !== "transparent")).toEqual([]);
  });
});

it("keeps the scanner's window dark", () => {
  const view = renderInLight(scene(CAMERA));
  const inside = hosts(view).map((n) => styleOf(n).backgroundColor);
  expect(inside).toContain(darkColours.$bg);
  expect(inside).not.toContain(lightColours.$bg);
});

it.each(["together-partners-add", "one-phone-add"])(
  "%s has its QR code on white in light, and as it was in dark",
  (name) => {
    const box = (view: View) =>
      view.queryByTestId("together-partner-qr") ??
      view.getByLabelText("Your QR");
    expect(styleOf(box(renderInLight(scene(name)))).backgroundColor).toBe(
      "#FFFFFF",
    );
    expect(styleOf(box(renderWithTheme(scene(name)))).backgroundColor).toBe(
      "#F4F4F8",
    );
  },
);

describe("partners' colours", () => {
  let tones: ReturnType<typeof useTogetherToneColours>;
  function Read() {
    tones = useTogetherToneColours();
    return null;
  }
  it("are blue, green and gold in light, each with its own line, words, fill and rim", () => {
    renderInLight(<Read />);
    const c = lightColours;
    const seats = ["info", "success", "gold"] as const;
    expect(seats.map((s) => tones.line[s])).toEqual([
      c.$infoLine,
      c.$successLine,
      c.$goldLine,
    ]);
    expect(seats.map((s) => tones.fill[s])).toEqual([
      c.$info,
      c.$success,
      c.$gold,
    ]);
    expect(seats.map((s) => tones.rim[s])).toEqual([
      c.$infoEdge,
      c.$successEdge,
      c.$goldEdge,
    ]);
  });

  it.each([
    ["one-phone-hand-over-1", "$info"],
    ["one-phone-hand-over-2", "$success"],
    ["one-phone-hand-over-3", "$gold"],
  ] as const)(
    "%s passes the phone with a button in that colour",
    (name, fill) => {
      const solid = (view: View) =>
        hosts(view)
          .map(styleOf)
          .find((s) => s.backgroundColor === darkColours[fill]);
      expect(solid(renderInLight(scene(name)))?.outlineColor).toBe(
        lightColours[`${fill}Edge`],
      );
      expect(solid(renderWithTheme(scene(name)))?.outlineColor).toBe(
        "transparent",
      );
    },
  );
});

it("fills a private partner's progress in the seat's colour", () => {
  const fill = (view: View) =>
    hosts(view)
      .map(styleOf)
      .find((s) => s.width === "75%")?.backgroundColor;
  const name = "together-partner-private";
  expect(fill(renderInLight(scene(name)))).toBe(lightColours.$successLine);
  expect(fill(renderWithTheme(scene(name)))).toBe(darkColours.$success);
});

it("outlines a set being changed in cyan and a wrong one in red", () => {
  const view = renderInLight(scene("sent-review"));
  const cells = hosts(view).filter((n) => styleOf(n).width === 64);
  const edges = () =>
    hosts(view)
      .filter((n) => styleOf(n).width === 64)
      .map((n) => styleOf(n).borderColor);
  expect(edges()).toContain(lightColours.$errorLine);
  expect(edges()).not.toContain(lightColours.$primaryLine);
  fireEvent(cells.at(-1)!, "focus");
  expect(edges()).toContain(lightColours.$primaryLine);
  expect(darkColoursIn(view)).toEqual([]);
});

it.each([
  ["cyan", "$primary"],
  ["green", "$success"],
  ["amber", "$ember"],
  ["grey", "$text3"],
] as const)(
  "a %s status is readable in light and as it was in dark",
  (tone, name) => {
    const chip = <StatusChip tone={tone}>Waiting</StatusChip>;
    const light = tone === "grey" ? "$text3" : (`${name}Text` as "$emberText");
    const word = (view: View) => styleOf(view.getByText("Waiting")).color;
    expect(word(renderInLight(chip))).toBe(lightColours[light]);
    expect(word(renderWithTheme(chip))).toBe(darkColours[name]);
  },
);

it("a workout with little time left stays amber, and the rest cyan", () => {
  const chip = (hours: number) => (
    <TimeChip
      expiresAt={new Date(NOW + hours * 3_600_000).toISOString()}
      now={NOW}
    />
  );
  const edge = (view: View, id: string) =>
    styleOf(view.getByTestId(id)).borderColor;
  expect(edge(renderWithTheme(chip(2)), "one-phone-time-soon")).toBe(
    "rgba(251,146,60,0.45)",
  );
  expect(edge(renderWithTheme(chip(30)), "one-phone-time")).toBe(
    "rgba(34,211,238,0.4)",
  );
  expect(edge(renderInLight(chip(2)), "one-phone-time-soon")).toMatch(
    /^rgba\(234,88,12/,
  );
});
