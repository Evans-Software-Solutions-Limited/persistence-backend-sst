/** One element as the browser drew it. */
export type Drawn = {
  tag: string;
  /** The testID around it. */
  in: string;
  text: string;
  svg?: boolean;
  colours: Readonly<Record<string, string | undefined>>;
};
/** Colours light shouldn't show: anywhere, as words or lines, as the page. */
export type Wrong = {
  anywhere: readonly string[];
  inked: readonly string[];
  page: string | undefined;
};

/** Where two readings of the same scene differ, in words. */
export function colourChanges(
  before: readonly Drawn[],
  after: readonly Drawn[],
): string[] {
  if (before.length !== after.length)
    return [`${before.length} elements became ${after.length}`];
  return before.flatMap((was, i) => {
    const is = after[i]!;
    const where = `${is.tag.toLowerCase()} in "${is.in}"${is.text ? ` "${is.text}"` : ""}`;
    if (was.tag !== is.tag || was.text !== is.text)
      return [`${where}: was ${was.tag.toLowerCase()} "${was.text}"`];
    const props = new Set([
      ...Object.keys(was.colours),
      ...Object.keys(is.colours),
    ]);
    return [...props]
      .filter((p) => was.colours[p] !== is.colours[p])
      .map((p) => `${where}: ${p} ${was.colours[p]} -> ${is.colours[p]}`);
  });
}

/** Words, lines and icons, but not what's filled in. */
const INKED = /^(color|stroke|placeholder|border\w+Color)$/;

/** Elements drawn in light with a colour only dark has, or a fill as words. */
export function darkLeftovers(
  colours: readonly Drawn[],
  wrong: Wrong,
): string[] {
  const dark = new Set<string | undefined>(wrong.anywhere);
  const fills = new Set<string | undefined>(wrong.inked);
  const isPage = (el: Drawn, p: string) =>
    /^(backgroundColor|stopColor|border\w+Color)$/.test(p) ||
    // A ring around a point of another colour. An icon is a stroke with no
    // fill, a clear one or its own; a fill nobody set reads as black.
    (p === "stroke" &&
      ![
        undefined,
        "none",
        "rgb(0, 0, 0)",
        "rgba(0, 0, 0, 0)",
        el.colours.stroke,
      ].includes(el.colours.fill));
  return colours.flatMap((el) =>
    Object.entries(el.colours)
      .filter(
        ([p, value]) =>
          (dark.has(value) ||
            (INKED.test(p) && fills.has(value)) ||
            (value === wrong.page && isPage(el, p))) &&
          // An svg's own `color` shows only through currentColor.
          !(p === "color" && el.svg),
      )
      .map(
        ([p, value]) =>
          `${el.tag.toLowerCase()} in "${el.in}"${el.text ? ` "${el.text}"` : ""}: ${p} ${value}`,
      ),
  );
}
