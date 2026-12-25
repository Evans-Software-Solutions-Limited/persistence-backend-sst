/**
 * PER-261: You, messages and forms in light, in every state the preview
 * scenes draw, and the colours that must stay as they were in dark.
 */
import { act } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import {
  darkColoursIn,
  fireEvent,
  renderInLight,
  renderWithTheme,
} from "../../../../__tests__/test-utils";
import { messagesScenes } from "../../../../tools/screens/scenes/messages";
import { youScenes } from "../../../../tools/screens/scenes/you";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import { StubHealthAdapter } from "@/adapters/health";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import { StubNotificationsAdapter } from "@/adapters/notifications";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { AVATAR_TONES } from "@/domain/services/chat.service";
import type { Adapters } from "@/shared/types";
import { useGoalSheet } from "@/state/goal-sheet";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { useAvatarColours } from "@/ui/presenters/chat/avatarColours";
import { GoalSheet } from "@/ui/presenters/GoalSheet";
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

  const { $primary, $accentTrainer, $gold, $error, $success } = lightColours;
  const fills: unknown[] = [$primary, $accentTrainer, $gold, $error, $success];

  it.each(names)("%s has a rim on every solid fill", (name) => {
    const bare = drawn(renderInLight(scenes[name]!.render()))
      .map(styleOf)
      .filter(
        (s) =>
          fills.includes(s.backgroundColor) &&
          // The strip behind a swiped notification fills the row's edges.
          s.flex !== 1 &&
          // The muscle map's key matches the body it explains.
          !(s.width === 12 && s.height === 8) &&
          s.outlineWidth !== 1 &&
          !s.borderTopWidth &&
          !s.borderWidth,
      );
    expect(bare).toEqual([]);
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
    // Mine: read, sending and failed.
    for (const id of ["b", "c", "d"]) {
      const bubble = (view: View) =>
        styleOf(view.getByTestId(`chat-bubble-${id}`));
      expect(bubble(light).outlineColor).toBe(lightColours[edge]);
      expect(bubble(dark).outlineColor).toBe("transparent");
      expect(bubble(dark).backgroundColor).toBe(darkColours[fill]);
    }
  });

  it("fades an unsent bubble's fill in light, not its words", () => {
    const { dark, light } = both("chat-athlete");
    const strength = (view: View, id: string) => [
      styleOf(view.getByTestId(`chat-bubble-${id}`)).opacity,
      styleOf(view.getByTestId(`chat-status-${id}`)).opacity,
    ];
    expect(strength(dark, "b")).toEqual([1, 0.65]);
    expect(strength(dark, "d")).toEqual([0.75, 0.65]);
    expect(strength(light, "b")).toEqual([1, 1]);
    expect(strength(light, "d")).toEqual([1, 1]);
    const fill = (id: string) =>
      styleOf(light.getByTestId(`chat-bubble-${id}`)).backgroundColor;
    expect(fill("b")).toBe(lightColours.$primary);
    expect(fill("d")).toBe("rgba(6,182,212,0.75)");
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

it("keeps the five avatar tints as they were in dark, and changes them in light", () => {
  let tints: ReturnType<typeof useAvatarColours>;
  function Tints() {
    tints = useAvatarColours();
    return null;
  }
  renderWithTheme(<Tints />);
  const dark = tints!;
  expect(dark).toEqual({
    blue: { bg: "rgba(96,165,250,0.16)", fg: "#93C5FD" },
    violet: { bg: "rgba(167,139,250,0.16)", fg: "#C4B5FD" },
    green: { bg: "rgba(52,211,153,0.14)", fg: "#6EE7B7" },
    orange: { bg: "rgba(251,146,60,0.14)", fg: "#FDBA74" },
    grey: { bg: "#232735", fg: "#C2C2CE" },
  });
  renderInLight(<Tints />);
  for (const name of AVATAR_TONES)
    expect(tints![name].fg).not.toBe(dark[name].fg);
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
])("%s has the same words in both modes", (name) => {
  const { dark, light } = both(name);
  expect(words(dark).length).toBeGreaterThan(5);
  expect(words(light)).toEqual(words(dark));
});

it("shows a badge not earned yet in a grey you can read in light", () => {
  const { dark, light } = both("you-page");
  const label = (view: View) => styleOf(view.getByText("6w")).color;
  expect(label(dark)).toBe(darkColours.$surface5);
  expect(label(light)).toBe(lightColours.$text3);
});

describe("the goal sheet", () => {
  const sheet = (isLight: boolean, shouldFail = false) => {
    const api = new InMemoryApiAdapter();
    api.shouldFail = shouldFail;
    const auth = new InMemoryAuthAdapter();
    auth.currentSession = {
      accessToken: "a",
      refreshToken: "r",
      userId: "u-1",
      email: "a@x.com",
      expiresAt: Date.now() + 3_600_000,
    };
    const adapters: Adapters = {
      api,
      auth,
      storage: new InMemoryStorageAdapter(),
      health: new StubHealthAdapter(),
      notifications: new StubNotificationsAdapter(),
      netInfo: new InMemoryNetInfoAdapter(true),
    };
    act(() => useGoalSheet.getState().openForCreate([], jest.fn()));
    return (isLight ? renderInLight : renderWithTheme)(
      <AdapterProvider adapters={adapters}>
        <GoalSheet />
      </AdapterProvider>,
    );
  };
  afterEach(() => act(() => useGoalSheet.getState().closeSheet()));

  it("has nothing dark left, before and after picking a goal", async () => {
    const view = sheet(true);
    const goal = await view.findByTestId("goal-sheet-type-gt-strength");
    expect(darkColoursIn(view)).toEqual([]);
    fireEvent.press(goal);
    expect(darkColoursIn(view)).toEqual([]);
    expect(styleOf(view.getByText("Build strength")).color).toBe(
      lightColours.$primaryText,
    );
  });

  it("has nothing dark left when the goals can't load", async () => {
    const view = sheet(true, true);
    await view.findByTestId("goal-sheet-types-error");
    expect(darkColoursIn(view)).toEqual([]);
  });

  it("keeps its dark colours", async () => {
    const view = sheet(false);
    fireEvent.press(await view.findByTestId("goal-sheet-type-gt-strength"));
    expect(styleOf(view.getByText("Build strength")).color).toBe(
      darkColours.$primary,
    );
    const field = styleOf(view.getByTestId("goal-sheet-target-date"));
    expect([field.borderColor, field.backgroundColor, field.color]).toEqual([
      "#232735",
      "#1A1D29",
      "#F4F4F8",
    ]);
  });
});

describe("the lines that show what's chosen, or what to tap", () => {
  const borders = (view: View) =>
    drawn(view)
      .map(styleOf)
      .map((s) => s.borderTopColor ?? s.borderColor);
  const faintEdge = "rgba(167,139,250,0.5)";

  it.each(["form", "form-errors", "chat-inbox"])("%s", (name) => {
    const { dark, light } = both(name);
    expect(borders(dark)).toContain(faintEdge);
    expect(borders(light)).toContain(lightColours.$accentTrainerLine);
    // Half strength is too faint in light, wherever it's drawn.
    expect(borders(light).filter((c) => /,0\.5\)$/.test(String(c)))).toEqual(
      [],
    );
  });

  it("outlines the days a habit isn't set for", () => {
    const pip = (view: View) =>
      drawn(view)
        .map(styleOf)
        .filter((s) => s.width === 13 && s.height === 24)
        .map((s) => s.borderTopColor ?? s.borderColor);
    const { dark, light } = both("you-habits");
    expect(pip(light)).toContain(lightColours.$controlLine);
    expect(pip(dark)).toContain(darkColours.$border2);
  });
});
