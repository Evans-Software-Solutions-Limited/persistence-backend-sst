import { darkLeftovers } from "../compare";

const PAGE = "rgb(10, 11, 18)";
const drawn = (tag: string, colours: Record<string, string>) =>
  darkLeftovers([{ tag, in: "x", text: "", svg: true, colours }], {
    page: PAGE,
    anywhere: [],
    inked: [],
  });

describe("darkLeftovers", () => {
  it.each([
    ["a line, whose fill nobody set", "line", "rgb(0, 0, 0)"],
    ["an icon with no fill", "path", "none"],
    ["an icon with a clear fill", "path", "rgba(0, 0, 0, 0)"],
    ["an icon filled with its own colour", "path", PAGE],
  ])("leaves ink on %s", (_, tag, fill) => {
    expect(drawn(tag, { fill, stroke: PAGE })).toEqual([]);
  });

  it.each(["rgb(10, 125, 155)", 'url("#g")'])(
    "finds a ring in dark's page around a point of %s",
    (fill) => {
      expect(drawn("circle", { fill, stroke: PAGE })).toEqual([
        `circle in "x": stroke ${PAGE}`,
      ]);
    },
  );

  it("finds dark's page behind something", () => {
    expect(drawn("div", { backgroundColor: PAGE })).toEqual([
      `div in "x": backgroundColor ${PAGE}`,
    ]);
  });
});
