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

  it("says which line", () => {
    expect(findFixedColours('\n\nconst a = "#fff";', "a.ts")).toEqual([
      { line: 3, what: "#fff" },
    ]);
  });
});
