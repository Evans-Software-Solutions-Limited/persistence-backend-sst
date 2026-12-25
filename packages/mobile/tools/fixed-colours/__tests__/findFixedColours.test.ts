import { findFixedColours } from "../findFixedColours";

const found = (source: string) =>
  findFixedColours(source, "Example.tsx").map(({ what }) => what);

describe("findFixedColours", () => {
  it.each([
    ['const a = "#fff";', "#fff"],
    ['const a = "#22D3EE80";', "#22D3EE80"],
    ['const a = "rgba(255,255,255,0.08)";', "rgba(255,255,255,0.08)"],
    ['const a = "0 8px 24px rgba(0,0,0,.4)";', "0 8px 24px rgba(0,0,0,.4)"],
    ["const a = `rgba(1,2,3,${n})`;", "rgba(1,2,3,"],
    ['const a = "hsl(190 80% 50%)";', "hsl(190 80% 50%)"],
    ['<View backgroundColor="$white" />', "$white"],
    ['<View backgroundColor="$primary500" />', "$primary500"],
    ['<Icon color="white" />', "white"],
    ['const s = { shadowColor: on ? "black" : undefined };', "black"],
  ])("finds the colour in %s", (source, what) => {
    expect(found(source)).toEqual([what]);
  });

  it.each([
    'const a = "transparent";',
    '<View backgroundColor="$surface" />',
    "// was #22D3EE\nconst a = 1;",
    'const label = "white"; const order = "Order #12";',
    '<Text testID="white">x</Text>',
  ])("leaves %s alone", (source) => {
    expect(found(source)).toEqual([]);
  });

  it("counts every use of the dark-only tables, and not the palette's", () => {
    expect(
      found(`
        import { color } from "@/ui/theme/tokens";
        const a = color.$bg;
        function Other() {
          const { color } = usePalette();
          return color.$bg;
        }
        const b = color.$surface;
      `),
    ).toEqual(["color", "color"]);
    expect(
      found(`
        import { toneHex, NEUTRAL_HEX as grey } from "./tones";
        const a = [toneHex("gold"), grey.text2];
      `),
    ).toEqual(["toneHex", "NEUTRAL_HEX"]);
    expect(found('import { color } from "d3"; color("x");')).toEqual([]);
  });

  it("finds a bright fill used for words, icons or lines", () => {
    expect(
      found('<Text color={on ? "$primary" : "$text3"} borderColor="$gold" />'),
    ).toEqual(["color: $primary", "borderColor: $gold"]);
    expect(
      found("function A({ color }) { return <Icon color={color.$ember} /> }"),
    ).toEqual(["color: $ember"]);
    expect(found("const s = { borderTopColor: color.$error };")).toEqual([
      "borderTopColor: $error",
    ]);
  });

  it("allows it for a fill, a tint, and the names meant for words", () => {
    expect(
      found(`<View backgroundColor="$primary" borderColor="$primaryLine">
        <Text color="$primaryText" /><Ring tone={"$primary" === x ? 1 : 2} />
      </View>`),
    ).toEqual([]);
  });

  it("allows today's dark value in `pick`, and not the light one", () => {
    expect(found('const a = pick("#00D4FF", color.$primaryLine);')).toEqual([]);
    expect(found('const a = palette.pick("#00D4FF", "#0A7D9B");')).toEqual([
      "#0A7D9B",
    ]);
    expect(found('<Icon color={pick("$primary", "$text")} />')).toEqual([]);
  });

  it("doesn't allow a fill or a name as `pick`'s light value for words", () => {
    expect(found('<Icon color={pick("#00D4FF", color.$primary)} />')).toEqual([
      "color: $primary",
    ]);
    expect(found('<Icon color={pick("#00D4FF", "white")} />')).toEqual([
      "white",
    ]);
    expect(
      found('<View backgroundColor={pick("#00D4FF", color.$primary)} />'),
    ).toEqual([]);
  });

  it("follows a fill into a variable, a table, a call or a list", () => {
    expect(found('const CYAN = "$primary";')).toEqual(["CYAN: $primary"]);
    expect(found('const A = { ghost: { text: "$primary" } };')).toEqual([
      "text: $primary",
    ]);
    expect(found('<Icon color={color["$primary"]} />')).toEqual([
      "color: $primary",
    ]);
    expect(found('draw("$gold");')).toEqual(["$gold"]);
    expect(found('<A colors={["white", "black"]} />')).toEqual([
      "white",
      "black",
    ]);
  });

  it("leaves a fill alone where the name says it is one", () => {
    expect(
      found(`
        const barFill = color.$primary;
        const A = { bg: "$primary", activeBg: "$gold" };
        type Tone = "$primary" | "$gold";
        const on = tone === "$primary";
      `),
    ).toEqual([]);
  });

  it.each([
    'let bg; bg = "$primary";',
    "style.backgroundColor = color.$primary;",
    "<Switch trackColor={{ false: color.$surface3, true: color.$primary }} />",
    "const s = { backgroundColor: interpolateColor(v, [0, 1], [color.$surface3, color.$primary]) };",
    'function pillBg(on) { return on ? "$primary" : "$surface2"; }',
    'const trackFill = (on) => (on ? "$primary" : "$surface2");',
    "const fill = useMemo(() => color.$primary, [color]);",
    "const barFills = { a: color.$primary };",
    'if (["$primary", "$gold"].includes(x)) go();',
  ])("allows the fill in %s", (source) => {
    expect(found(source)).toEqual([]);
  });

  it.each([
    ['let fg; fg = "$bg";', "fg: $bg"],
    ['let words; words = "$primary";', "words: $primary"],
    ['function tone() { return "$gold"; }', "tone: $gold"],
    [
      "const fills = { a: { borderColor: color.$gold } };",
      "borderColor: $gold",
    ],
    ['const useFill = () => <Text color="$gold" />;', "color: $gold"],
    ["<Refresh tintColor={theme.primary.val} />", "tintColor: $primary"],
    ["<Icon color={theme.primary?.val} />", "color: $primary"],
    ["<Icon color={theme?.primary?.val} />", "color: $primary"],
    ["<Icon color={theme.primary!.val} />", "color: $primary"],
    ['<Icon color={theme["primary"]?.val} />', "color: $primary"],
    ["<Icon color={theme.primary?.get()} />", "color: $primary"],
    [
      "const { primary } = useTheme(); <Icon color={primary?.val} />;",
      "color: $primary",
    ],
    [
      "const { primary } = useTheme(); <Icon color={primary.get()} />;",
      "color: $primary",
    ],
    [
      "const { primary: accent } = useTheme(); <Icon color={accent.val} />;",
      "color: $primary",
    ],
    [
      "const { primary: { val } } = useTheme(); <Icon color={val} />;",
      "color: $primary",
    ],
    [
      "function A({ theme: { gold } }) { return <Icon color={gold.val} />; }",
      "color: $gold",
    ],
    [
      "const t = useTheme(); const { val } = t.primary; <Icon color={val} />;",
      "$primary",
    ],
    ["const p = useTheme().primary; <Icon color={p?.val} />;", "p: $primary"],
    ['<Icon color={theme.primary["val"]} />', "color: $primary"],
    ["<Icon color={(theme.primary satisfies X).val} />", "color: $primary"],
    ["<Icon color={(theme.primary ?? theme.text).val} />", "color: $primary"],
    [
      "const { primary } = useTamaguiTheme(); <Icon color={primary.val} />;",
      "color: $primary",
    ],
    [
      "const t = useTamaguiTheme(); <Icon color={t.primary?.val} />;",
      "color: $primary",
    ],
    [
      "const { primary } = theme ?? {}; <Icon color={primary.val} />;",
      "color: $primary",
    ],
    ['void show({ color: "$primary" });', "color: $primary"],
    ["<Icon color={props.theme.primary.val} />", "color: $primary"],
    ["<Icon color={color?.$primary} />", "color: $primary"],
    ["<Icon color={palette?.color?.$gold} />", "color: $gold"],
    ['<Icon color={color?.["$gold"]} />', "color: $gold"],
    [
      'import * as theme from "@/ui/theme"; const a = theme?.color.$text;',
      "color",
    ],
    [
      "const { color: { $primary } } = usePalette(); <Icon color={$primary} />;",
      "color: $primary",
    ],
    [
      'import { toneTokens } from "./tones"; const { base: c } = toneTokens(x); <Icon color={c} />;',
      "color: base",
    ],
  ])("finds the mistake in %s", (source, what) => {
    expect(found(source)).toEqual([what]);
  });

  it("finds the page colour used for words on a solid fill", () => {
    expect(found('<Text color="$bg" />')).toEqual(["color: $bg"]);
    expect(found("<Icon color={on ? color.$bg : color.$text} />")).toEqual([
      "color: $bg",
    ]);
    expect(found('const INK = "$bg";')).toEqual(["INK: $bg"]);
    expect(found('<View backgroundColor="$bg" borderColor="$bg" />')).toEqual(
      [],
    );
  });

  it("finds a tone's fill used for words or lines", () => {
    const from =
      'import { toneTokens } from "./tones"; const t = toneTokens(x);';
    expect(found(`${from} <Text color={t.base} />`)).toEqual(["color: base"]);
    expect(
      found(`${from} <Text color={t.text} backgroundColor={t.base} />`),
    ).toEqual([]);
    expect(found("<Text color={t.base} />")).toEqual([]);
  });

  it.each([
    ['import { darkTheme } from "@/ui/theme"; darkTheme.text2;', "darkTheme"],
    [
      'import { PALETTES } from "@/ui/theme/palette"; PALETTES.dark;',
      "PALETTES",
    ],
    ['import { shadow } from "@/ui/theme/tokens"; shadow.card;', "shadow"],
    ['import { tokens } from "@/ui/theme"; tokens.color;', "tokens"],
    ['import * as t from "@/ui/theme/tokens"; t.color.$text2;', "color"],
    ['import * as t from "@/ui/theme/tokens"; use(t);', "the whole theme"],
    ['export { color } from "@/ui/theme/tokens";', "color"],
    ['export * from "@/ui/theme/tokens";', "the whole theme"],
  ])("finds the dark-only colours in %s", (source, what) => {
    expect(found(source)).toEqual([what]);
  });

  it("allows the hooks, and types", () => {
    expect(
      found(`
        import * as theme from "@/ui/theme";
        import type { tokens } from "@/ui/theme";
        const a = theme.usePalette();
        type T = typeof tokens;
      `),
    ).toEqual([]);
  });

  it("says which line", () => {
    expect(findFixedColours('\n\nconst a = "#fff";', "a.ts")).toEqual([
      { line: 3, what: "#fff" },
    ]);
  });

  it.each([
    "<View backgroundColor={theme.primary?.val} />",
    "<Icon color={theme.colorMuted?.val} />",
    "<Icon color={color?.$primaryText} />",
    'const s = { borderColor: palette?.pick("#00D4FF", x) };',
    'const on = ["$primary"]?.includes(tone);',
    'const a = { color: params?.get("x") };',
    "const bg = useMemo(() => ({ backgroundColor: theme.primary.val }), [theme.primary]);",
    "function A() { if (!theme.primary) return null; }",
    "const { primary } = theme; if (primary) go();",
    'const said = params.error?.get("message");',
    'const c = response.info.get("x"); check(error.val);',
    "const { error, info } = useQuery(); show(error.val, info.get());",
    "const { primary } = useTheme(); <View backgroundColor={primary.get()} />;",
  ])("leaves optional access alone when it's right: %s", (source) => {
    expect(found(source)).toEqual([]);
  });
});
