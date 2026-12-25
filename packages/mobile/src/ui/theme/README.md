# Colours, dark and light

Every colour comes from [colours.ts](./colours.ts), which gives each name its
dark and its light value. Light mode changes colours, shadows and imagery and
nothing else: no layout, wording or size changes. **In dark, nothing may
change.**

## Convert a screen

1. Run `bun run colours:check --show src/ui/presenters/Example.tsx` in
   `packages/mobile`. It lists each colour in the file that won't follow the mode.
2. Change them, using the patterns below.
3. Add the screen to `tools/screens/scenes` and run `bun run screens`. Dark must
   say `same`. Look at the light picture beside its board.
4. Add a test that `darkColoursIn(renderInLight(<Example />))` is empty.
5. Run `bun run colours:check --write` to lower the lists, and commit them.

Two finished examples: `ChoicePagePresenter` (Language and Country) is a simple
page. `StepsHistoryPresenter` and `BodyHistoryPresenter`, with
`history/HistoryChart`, are a page with a drawn chart.

## Patterns

**A Tamagui prop** already follows the mode: `backgroundColor="$surface"`.

**Anything else in a component** (an icon, svg, an inline style):

```tsx
const { color, line, edge } = usePalette();
<Icon color={color.$primaryText} />;
```

**A style sheet, or any table of colours, made once at the top of a file:**

```tsx
const useStyles = themedStyles(({ color, line }) => ({
  row: { borderColor: line(0.12), padding: 12 },
}));
const useTones = themed(({ color }) => ({ good: color.$successText }));

function Row() {
  const styles = useStyles(); // the rest of the component stays as it was
}
```

Each mode's sheet is built once, however many rows use it, and a component only
re-renders when the mode changes. Don't call `StyleSheet.create` or build a
colour table inside a component, and don't add a `useMemo` for one.

**A Reanimated worklet** can't call the hooks. Read the colour in the component
and let the worklet use the string:

```tsx
const { color } = usePalette();
const fill = color.$primary;
const style = useAnimatedStyle(() => ({ backgroundColor: fill }), [fill]);
```

Give a variable, key or function that holds a solid fill a name with `fill` or
`bg` in it, as here. Anywhere else, the check takes a bright fill for a mistake.

**A helper outside a component** takes `color`, or the whole palette, as a
parameter.

## Which name

Each accent has three jobs. They're one colour in dark and three in light,
because a bright fill can't be read as words on white.

| For                                       | Use                              |
| ----------------------------------------- | -------------------------------- |
| A solid fill                              | `$primary`                       |
| Words and icons                           | `$primaryText`                   |
| Rings, bars, chart lines, outlines, ticks | `$primaryLine`                   |
| The edge of a solid fill                  | `$primaryEdge` (clear in dark)   |
| Words on a solid fill                     | `$primaryInk`, or `$ink` if none |

| Today                                     | Change it to                              |
| ----------------------------------------- | ----------------------------------------- |
| `rgba(255,255,255,0.08)`                  | `$hairline`                               |
| `rgba(255,255,255,0.06)`                  | `$border`                                 |
| White at any other strength               | `line(0.12)`, with today's number         |
| An accent at a strength, as a fill        | `wash("primary", 0.12)`                   |
| An accent at a strength, as an outline    | `edge("primary", 0.45)`                   |
| `$surface2` on a card that sits on a page | `$cardRaised`                             |
| `$text4` on a placeholder                 | `$placeholder`                            |
| `$text4` on an empty radio or tick box    | `$controlLine`                            |
| `$bg` for words on a solid fill           | `$ink`                                    |
| A black shadow                            | `color.$shadow` with `shadowOpacity(0.4)` |
| A dim layer behind a sheet                | `$scrim`                                  |
| `toneHex`, `TONE_HEX`, `NEUTRAL_HEX`      | `useToneColours()`                        |
| A dark value that isn't in the table      | `pick("#00D4FF", color.$primaryLine)`     |

`line`, `wash`, `edge` and `shadowOpacity` take today's dark strength and work
out light's. The first argument of `pick` is today's value, written out; the
second must be a name from the table.

## Watch out for

- **`$surface2` cards.** The check can't tell a card from a grey well, so it
  passes both. A grey card in the light picture needs `$cardRaised`.
- **Shadows on a Tamagui component.** With a `shadowOpacity` beside it, Tamagui
  drops the alpha from `shadowColor`. Give light a solid colour and put the
  strength in `shadowOpacity`. In dark, keep both exactly as they are.
- **Gold doesn't glow in light.** Use `pick(color.$goldGlow, …)` with a plain
  shadow.
- **A solid fill with no border** gets its edge from `outlineWidth: 1`,
  `outlineColor` and `outlineOffset: -1`. A new border would move things.
- **A ring that cuts a point out of a line** takes the colour behind it:
  `pick(color.$bg, color.$cardRaised)`.
- **`import { color } from "@/ui/theme/tokens"`** is dark for good. It's there
  for files nobody has converted.

## What stays dark

Cameras, the barcode scanner, the photo viewer and photo compare, and the
splash.

- **A whole screen**: wrap it in `<StayDark>` in its route file. It brings
  its own dark page and glow, and takes the status bar while it's on top. See `app/(app)/progress-photo-viewer.tsx`.
- **A dark window in an ordinary page**, such as a camera preview: wrap only the
  window in `<ColourMode mode="dark">`. The words and buttons around it follow
  the mode. See `TogetherScannerPresenter`.

Never put a `<StatusBar>` in a screen: `<AppMode>` at the root keeps it right.

## The setting

Appearance (Automatic, Light, Dark) is in the side menu. The choice is kept on
the phone, in [appearance.ts](./appearance.ts), and everyone starts on dark.

**It's hidden in production until every screen has been checked in light.**
`isAppearanceOffered()` decides, and a build that doesn't say what it is counts
as production. While it's hidden the app is dark, whatever is saved or set on
the phone. To release it, change that one function.

`<AppMode>` in `app/_layout.tsx` also tells the phone which mode to use, so
keyboards, alerts, action sheets and date pickers match without any code of
their own.

## The checks

**`bun run colours:check`** (also in CI) fails on a colour that wouldn't follow
the mode, unless its file is on a list in `fixed-colours/`. There's one list per
area so that two people converting different areas don't touch the same file.

- A number can only go down, and has to match what's in the file.
- A new file can't join a list.
- A renamed file keeps its number. Rename it with `git mv`, then run
  `bun run colours:check --write` to rename it on its list too. A move that also
  rewrites most of the file counts as a new file.
- `same-in-both.json` is for colours that are right in both modes, with how many
  and why. Only a new file can join.
- `unused.json` is for files no route opens. Nobody needs to convert them.

**`bun run screens`** draws every scene in `tools/screens/scenes` before and
after your change, in headless Chrome, and compares the pixels and every colour.
It then compares the styles React Native itself gets, because Chrome doesn't
treat all of them the same way. It takes about 15 seconds and says where the
pictures are.

- `--only=steps,country` draws the scenes that start with those.
- `--base=<ref>` compares with something other than `origin/main`.
- `--leftovers` lists the dark colours still showing in light, and bright fills
  used for words or lines.

It can't show a sheet at its real height, a gesture, an animation, the keyboard,
the status bar, an alert or date picker, or larger text. Check those on a phone.
Chrome also lays some text out a little differently.

**`colours.test.ts`** locks every dark and light value, and checks contrast in
light: 4.5:1 for words, 3:1 for lines and controls. `$text4` and `$text5` are
for disabled things and decoration, and are exempt.
