// Private use character, so it's never in the text itself.
const MARK = "\uE000";

/**
 * A whole sentence with one part drawn in its own style (a name, a date):
 * the words before and after that part. `sentence` gets the mark to put where
 * the part goes, so each language can place it (PER-246).
 *
 * A German date can end in a full stop ("3. Nov."). At the end of a sentence
 * that stop is also the sentence's, so it isn't written twice.
 */
export function aroundPlaceholder(
  sentence: (mark: string) => string,
  part: string,
): { before: string; after: string } {
  const text = sentence(MARK);
  const at = text.indexOf(MARK);
  const after = text.slice(at + 1);
  return {
    before: text.slice(0, at),
    after: after === "." && part.endsWith(".") ? "" : after,
  };
}
