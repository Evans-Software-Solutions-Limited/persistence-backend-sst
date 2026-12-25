/**
 * PER-261: You, messages and forms in light, in every state the preview
 * scenes draw, and the colours that must stay as they were in dark.
 */
import { StyleSheet } from "react-native";

import {
  darkColoursIn,
  renderInLight,
  renderWithTheme,
} from "../../../../__tests__/test-utils";
import { messagesScenes } from "../../../../tools/screens/scenes/messages";
import { youScenes } from "../../../../tools/screens/scenes/you";
import { darkColours, lightColours } from "@/ui/theme/colours";

type View = ReturnType<typeof renderInLight>;
type Style = Record<string, unknown>;
const styleOf = (node: { props: Record<string, unknown> }) =>
  (StyleSheet.flatten(node.props.style as object) ?? {}) as Style;
const drawn = (view: View) =>
  view.UNSAFE_root.findAll((n) => typeof n.type === "string");

const scenes = { ...youScenes, ...messagesScenes };
const names = Object.keys(scenes);

describe("You, messages and forms in light", () => {
  // The chip naming a photo's pose sits on the photo, so it stays dark.
  const chips = (tiles: string[]) =>
    tiles.map(
      (tile) => `Text in ${tile}, style.color: $colorSecondary #C2C2CE`,
    );
  const row = (id: string) =>
    chips(["Front", "Side", "Back"].map((pose) => `${id}-tiles-${pose}`));
  const staysDark: Record<string, string[]> = {
    "you-page": row("you-gallery"),
    "you-page-end": row("you-gallery"),
    "you-photos": row("photo-set-a"),
    "you-photos-add": chips(["add-photo-slot-front"]),
    "you-photos-saving": chips(["add-photo-slot-front"]),
    "you-photos-ready": chips(["add-photo-slot-front"]),
  };

  it.each(names)("%s has nothing dark left but photo chips", (name) => {
    expect(darkColoursIn(renderInLight(scenes[name]!.render()))).toEqual(
      staysDark[name] ?? [],
    );
  });

  it.each(names)("%s draws no new outline in dark", (name) => {
    const outlines = drawn(renderWithTheme(scenes[name]!.render())).map(
      (n) => styleOf(n).outlineColor,
    );
    expect(outlines.filter((c) => c && c !== "transparent")).toEqual([]);
  });
});

const both = (name: string) => ({
  dark: renderWithTheme(scenes[name]!.render()),
  light: renderInLight(scenes[name]!.render()),
});

describe("chat bubbles", () => {
  it.each([
    ["chat-athlete", "$primary", "$primaryEdge"],
    ["chat-coach", "$accentTrainer", "$accentTrainerEdge"],
  ] as const)("%s rims its own bubbles in light only", (name, fill, edge) => {
    const { dark, light } = both(name);
    const own = (view: View, colour: string) =>
      drawn(view)
        .map(styleOf)
        .filter((s) => s.backgroundColor === colour && s.outlineWidth === 1);
    const lightOwn = own(light, lightColours[fill]);
    // Three sent by me: read, sending and failed.
    expect(lightOwn).toHaveLength(3);
    for (const s of lightOwn) expect(s.outlineColor).toBe(lightColours[edge]);
    const darkOwn = own(dark, darkColours[fill]);
    expect(darkOwn).toHaveLength(3);
    for (const s of darkOwn) expect(s.outlineColor).toBe("transparent");
  });

  it("only rims Send once there is something to send", () => {
    const rimmed = (name: string) =>
      drawn(renderInLight(scenes[name]!.render()))
        .map(styleOf)
        .filter((s) => s.outlineColor === lightColours.$primaryEdge).length;
    // Typing adds Send's rim to the three bubbles.
    expect(rimmed("chat-athlete-typing") - rimmed("chat-athlete")).toBe(1);
  });
});

describe("the avatar tints", () => {
  it("keep their five dark colours, and are readable in light", () => {
    const colours = (view: View) => {
      const all = drawn(view).map((n) => styleOf(n).color);
      return new Set(all.filter(Boolean));
    };
    const { dark, light } = both("chat-new");
    const shown = colours(dark);
    const tints = ["#93C5FD", "#C4B5FD", "#6EE7B7", "#FDBA74"];
    expect(tints.filter((c) => shown.has(c)).length).toBeGreaterThan(1);
    expect(tints.filter((c) => colours(light).has(c))).toEqual([]);
  });
});

/** Every word on a screen, in order. */
const words = (view: View) =>
  drawn(view)
    .flatMap((n) => n.children)
    .filter((c) => typeof c === "string");

it.each([
  "you-consent",
  "you-consent-agreed",
  "you-privacy",
  "you-privacy-policy",
  "you-terms",
])("%s says the same in light as in dark", (name) => {
  const { dark, light } = both(name);
  expect(words(dark).length).toBeGreaterThan(5);
  expect(words(light)).toEqual(words(dark));
});
