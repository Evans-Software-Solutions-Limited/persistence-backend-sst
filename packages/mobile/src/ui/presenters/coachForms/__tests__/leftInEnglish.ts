import de from "../../../../../../i18n/catalogues/de/coachTools.json";
import en from "../../../../../../i18n/catalogues/en/coachTools.json";

/** What `toJSON()` gives for one element. */
type RenderedNode = {
  props: Record<string, unknown>;
  children: (RenderedNode | string)[] | null;
};

function flatten(node: object, path = ""): Record<string, string> {
  return Object.entries(node).reduce<Record<string, string>>(
    (out, [key, value]) =>
      typeof value === "string"
        ? { ...out, [path + key]: value }
        : { ...out, ...flatten(value as object, `${path}${key}.`) },
    {},
  );
}

const german = flatten(de);
/** English texts whose German differs, so seeing one means it was missed. */
const english = new Set(
  Object.entries(flatten(en))
    .filter(([key, text]) => german[key] !== text)
    .map(([, text]) => text),
);
for (const text of Object.values(german)) english.delete(text);

const READ_PROPS = ["accessibilityLabel", "accessibilityHint", "placeholder"];

/** Everything the rendered tree shows or reads out. */
export function textsOn(
  tree: RenderedNode | RenderedNode[] | string | null,
): string[] {
  if (tree === null) return [];
  if (typeof tree === "string") return [tree];
  if (Array.isArray(tree)) return tree.flatMap((node) => textsOn(node));
  const strings = (tree.children ?? []).filter(
    (c): c is string => typeof c === "string",
  );
  return [
    ...(strings.length > 0 ? [strings.join("")] : []),
    ...READ_PROPS.map((p) => tree.props[p]).filter(
      (v): v is string => typeof v === "string",
    ),
    ...(tree.children ?? []).flatMap((c) =>
      typeof c === "string" ? [] : textsOn(c),
    ),
  ];
}

/** The coach tools texts a German screen still shows in English. */
export function leftInEnglish(tree: Parameters<typeof textsOn>[0]): string[] {
  return textsOn(tree).filter((text) => english.has(text.trim()));
}
