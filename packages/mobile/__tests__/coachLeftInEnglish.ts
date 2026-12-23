import { setCurrentLanguage } from "@persistence/i18n";
import { act } from "@testing-library/react-native";
import de from "../../i18n/catalogues/de/coach.json";
import en from "../../i18n/catalogues/en/coach.json";

/** What `toJSON()` gives for one element. */
type RenderedNode = {
  props: Record<string, unknown>;
  children: (RenderedNode | string)[] | null;
};
type Tree = RenderedNode | RenderedNode[] | string | null;

function flatten(node: object, path = ""): Record<string, string> {
  return Object.fromEntries(
    Object.entries(node).flatMap(([key, value]) =>
      typeof value === "string"
        ? [[path + key, value]]
        : Object.entries(flatten(value as object, `${path}${key}.`)),
    ),
  );
}

const german = flatten(de);
const sameInGerman = new Set(Object.values(german));
const LETTERS = /[a-z]{3}/i;
const words = (text: string) => text.replace(/\{\{\w+\}\}/g, "");
/** A count only fits a number, so "{{count}} plan" isn't "To plan". */
const pattern = (text: string) =>
  new RegExp(
    `^${text
      .split(/(\{\{\w+\}\})/)
      .map((part) =>
        /^\{\{(count|number)\}\}$/.test(part)
          ? "[\\d.,]+"
          : /^\{\{\w+\}\}$/.test(part)
            ? ".+?"
            : part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      )
      .join("")}$`,
  );
/** "Rest des Programms" also fits the English "Rest {{time}}". */
const germanPatterns = Object.values(german)
  .filter((text) => words(text).trim().length > 5)
  .map(pattern);
/** Each English text as a pattern, unless German has the same words. */
const english = Object.values(flatten(en))
  .filter((text) => !sameInGerman.has(text))
  .filter((text) => LETTERS.test(words(text)))
  .map(pattern);

const READ_PROPS = ["accessibilityLabel", "accessibilityHint", "placeholder"];

/** Everything the rendered tree shows or reads out. */
function textsOn(tree: Tree): string[] {
  if (tree === null) return [];
  if (typeof tree === "string") return [tree];
  if (Array.isArray(tree)) return tree.flatMap(textsOn);
  const children = tree.children ?? [];
  const own = children.filter((c): c is string => typeof c === "string");
  return [
    ...(own.length > 0 ? [own.join("")] : []),
    ...READ_PROPS.map((p) => tree.props[p]).filter(
      (v): v is string => typeof v === "string",
    ),
    ...children.flatMap((c) => (typeof c === "string" ? [] : textsOn(c))),
  ];
}

/** The coach texts a mounted screen shows in English. */
export function coachEnglishOn(view: { toJSON(): unknown }): string[] {
  return textsOn(view.toJSON() as Tree).filter(
    (text) =>
      english.some((p) => p.test(text.trim())) &&
      !germanPatterns.some((p) => p.test(text.trim())),
  );
}

/**
 * Changes a mounted English screen to German and gives the coach texts still
 * in English. `typed` are words a person wrote that match one of ours.
 */
export function leftAfterGerman(
  view: { toJSON(): unknown },
  typed: readonly string[] = [],
): string[] {
  expect(coachEnglishOn(view)).not.toEqual([]);
  act(() => setCurrentLanguage("de"));
  return coachEnglishOn(view).filter((text) => !typed.includes(text));
}

/** For `afterEach`: the other tests read English. */
export const backToEnglish = () => act(() => setCurrentLanguage("en"));
