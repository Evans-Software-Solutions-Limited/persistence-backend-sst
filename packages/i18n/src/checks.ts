import type { Catalogue } from "./areas";

/** { a: { b: "x" } } → [["a.b", "x"]]. */
export function flatten(catalogue: Catalogue, prefix = ""): [string, string][] {
  return Object.entries(catalogue).flatMap(([key, value]) =>
    typeof value === "string"
      ? [[prefix + key, value] as [string, string]]
      : flatten(value, `${prefix}${key}.`),
  );
}

const placeholders = (text: string) =>
  [...text.matchAll(/\{\{\s*([^\s},]+)[^}]*\}\}/g)]
    .map((match) => match[1])
    .sort()
    .join(", ");

const ENGLISH_FORMS = ["one", "other"];
const PLURAL = /^(.*)_(zero|one|two|few|many|other)$/;

/**
 * Everything that would show a person a gap, a wrong value or a raw key.
 * `forms` are the plural forms the language has, from `PLURALS`.
 */
export function catalogueProblems(
  english: Catalogue,
  translated: Catalogue,
  forms: readonly string[] = ENGLISH_FORMS,
): string[] {
  const problems: string[] = [];
  const source = new Map(flatten(english));
  const target = new Map(flatten(translated));
  const expected = new Map<string, string>();
  for (const [key, text] of source) {
    const [, base, form] = PLURAL.exec(key) ?? [];
    if (base === undefined) {
      expected.set(key, text);
      continue;
    }
    for (const needed of ENGLISH_FORMS)
      if (!source.has(`${base}_${needed}`))
        problems.push(`${base}_${needed}: missing from the English`);
    if (forms.includes(form!)) expected.set(key, text);
    // The forms English doesn't have say what its plural says.
    if (form === "other")
      for (const extra of forms)
        if (!ENGLISH_FORMS.includes(extra))
          expected.set(`${base}_${extra}`, text);
  }
  for (const [key, text] of expected) {
    const translation = target.get(key);
    if (translation === undefined) {
      problems.push(`${key}: not translated`);
    } else if (translation.trim() === "") {
      problems.push(`${key}: the translation is blank`);
    } else if (placeholders(text) !== placeholders(translation)) {
      problems.push(
        `${key}: placeholders differ (${placeholders(text) || "none"} / ${placeholders(translation) || "none"})`,
      );
    }
  }
  for (const key of target.keys()) {
    if (!expected.has(key))
      problems.push(`${key}: not in the English catalogue`);
  }
  return problems;
}

/**
 * Identifies the pair of texts a reviewer approved. Changing either one gives
 * a different stamp, which puts the text back in the queue (FNV-1a, 32-bit:
 * it spots an edit, it isn't a security check).
 */
export function reviewStamp(english: string, translation: string): string {
  let hash = 0x811c9dc5;
  for (const char of JSON.stringify([english, translation])) {
    hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

/** The keys a native speaker still has to approve. */
export function waitingForReview(
  english: Catalogue,
  translated: Catalogue,
  approved: Readonly<Record<string, string>>,
): string[] {
  const source = new Map(flatten(english));
  return flatten(translated)
    .filter(
      ([key, text]) =>
        approved[key] !== reviewStamp(source.get(key) ?? "", text),
    )
    .map(([key]) => key);
}
