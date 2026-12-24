import { comparable, sourceCopy } from "./sourceCopy";

/** A file moved to the catalogue: its text before the change, and after. */
export interface ConvertedFile {
  path: string;
  before: string;
  after: string;
}

export interface EnglishChange {
  text: string;
  problem: string;
}

/**
 * Moving copy into the catalogue must not change the English (PER-246). Two
 * questions, over the files a change converts:
 *
 * 1. Is every piece of copy they had still there, in the catalogue or in the
 *    file itself?
 * 2. Did every message the change adds come from one of them?
 *
 * `sources` are files that gave copy to the catalogue and may keep other text
 * of their own. `agreed` lists wording that changed on purpose.
 */
export function englishChanges(input: {
  converted: ConvertedFile[];
  /** Files whose copy the catalogue may take, without being converted. */
  sources?: { path: string; before: string }[];
  catalogueBefore: Record<string, string>;
  catalogueAfter: Record<string, string>;
  agreed: ReadonlySet<string>;
}): EnglishChange[] {
  const problems: EnglishChange[] = [];
  const catalogue = new Set(
    Object.values(input.catalogueAfter).flatMap(comparable),
  );
  const had = new Set<string>();
  for (const { before, path } of input.sources ?? [])
    sourceCopy(before, path).strings.forEach((text) => had.add(text));
  for (const file of input.converted) {
    const before = sourceCopy(file.before, file.path);
    const after = sourceCopy(file.after, file.path);
    before.strings.forEach((text) => had.add(text));
    for (const text of new Set(before.pieces.flat()))
      if (
        !catalogue.has(text) &&
        !after.strings.has(text) &&
        !input.agreed.has(text)
      )
        problems.push({
          text,
          problem: `was in ${file.path}, and isn't in the English catalogue`,
        });
  }
  for (const [key, message] of Object.entries(input.catalogueAfter)) {
    if (input.catalogueBefore[key] === message) continue;
    for (const text of comparable(message))
      if (!had.has(text) && !input.agreed.has(text))
        problems.push({
          text,
          problem: `is new English at ${key}, and wasn't in a converted file`,
        });
  }
  return problems;
}
