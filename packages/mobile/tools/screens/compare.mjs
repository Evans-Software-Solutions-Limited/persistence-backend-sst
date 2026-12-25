/** Where two readings of the same scene differ, in words. */
export function colourChanges(before, after) {
  if (before.length !== after.length)
    return [`${before.length} elements became ${after.length}`];
  return before.flatMap((was, i) => {
    const is = after[i];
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
export function darkLeftovers(colours, wrong) {
  const dark = new Set(wrong.anywhere);
  const fills = new Set(wrong.inked);
  const isPage = (el, p) =>
    /^(backgroundColor|stopColor|border\w+Color)$/.test(p) ||
    // A ring around a filled point; an icon is a stroke with no fill.
    (p === "stroke" && el.colours.fill !== "none");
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
