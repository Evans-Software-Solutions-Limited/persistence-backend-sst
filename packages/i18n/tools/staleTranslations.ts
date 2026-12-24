import type { Catalogue } from "../src/areas";
import { flatten } from "../src/checks";

/** packages/i18n at one commit: its files, by path from that folder. */
export interface Snapshot {
  readonly files: readonly string[];
  readonly read: (file: string) => string;
}
type Texts = Readonly<Record<string, string>>;
/** By key: the new English, and for each language why its text still fits. */
type Agreed = Readonly<Record<string, Texts>>;

const jsonIn = <T>({ files, read }: Snapshot, folder: string) =>
  files
    .filter((file) => file.startsWith(`${folder}/`) && file.endsWith(".json"))
    .map((file) => {
      try {
        return [
          file.slice(folder.length + 1, -".json".length),
          JSON.parse(read(file)) as T,
        ] as const;
      } catch (cause) {
        throw new Error(`${file} can't be read: ${cause}`);
      }
    });

/** Every text in a language, as `train:sets_other`, from the files there are. */
export const textsIn = (snapshot: Snapshot, language: string): Texts =>
  Object.fromEntries(
    jsonIn<Catalogue>(snapshot, `catalogues/${language}`).flatMap(
      ([area, catalogue]) =>
        flatten(catalogue).map(([key, text]) => [`${area}:${key}`, text]),
    ),
  );

const agreedIn = (snapshot: Snapshot): Agreed =>
  Object.assign(
    {},
    ...jsonIn<Agreed>(snapshot, "agreed-translations").map(([, list]) => list),
  );

/**
 * The English a translation is read against. A plural form English doesn't
 * have (Polish "few") says what the English plural says.
 */
const englishFor = (key: string, english: Texts): string | undefined =>
  english[key] ?? english[key.replace(/_(zero|two|few|many)$/, "_other")];

export interface Stale {
  key: string;
  english: string;
  languages: string[];
}

/**
 * Every translation that still says what the old English said (PER-242).
 *
 * The text at a key is stale when the English there changed and it didn't. It
 * is also stale when it was moved from another key, which now has a different
 * text or is gone, and has never stood for this English.
 */
export function staleTranslations(
  then: Snapshot,
  now: Snapshot,
  languages: readonly string[],
): Stale[] {
  const english = { before: textsIn(then, "en"), after: textsIn(now, "en") };
  const agreed = { before: agreedIn(then), after: agreedIn(now) };
  /** Given in this change, for this exact English: an old reason is spent. */
  const hasReason = (key: string, language: string, says: string) => {
    const [old, entry] = [agreed.before[key], agreed.after[key]];
    return (
      entry?.english === says &&
      !!entry[language]?.trim() &&
      (old?.english !== says || old[language] !== entry[language])
    );
  };

  const stale = new Map<string, Stale>();
  for (const language of languages) {
    const before = textsIn(then, language);
    const after = textsIn(now, language);
    /** What each text stood for, and whether a key has stopped using it. */
    const old = new Map<string, { stoodFor: Set<unknown>; moved: boolean }>();
    for (const [key, text] of Object.entries(before)) {
      const found = old.get(text) ?? { stoodFor: new Set(), moved: false };
      found.stoodFor.add(englishFor(key, english.before));
      found.moved ||= after[key] !== text;
      old.set(text, found);
    }
    for (const [key, text] of Object.entries(after)) {
      const says = englishFor(key, english.after);
      // No English at all: the catalogue tests report that.
      if (says === undefined) continue;
      if (key in before && says === englishFor(key, english.before)) continue;
      const from = old.get(text);
      const kept = before[key] === text;
      if (!kept && (!from?.moved || from.stoodFor.has(says))) continue;
      if (hasReason(key, language, says)) continue;
      const found = stale.get(key) ?? { key, english: says, languages: [] };
      found.languages.push(language);
      stale.set(key, found);
    }
  }
  return [...stale.values()];
}
