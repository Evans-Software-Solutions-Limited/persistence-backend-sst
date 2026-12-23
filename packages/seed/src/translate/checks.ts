/**
 * What a German row has to get right before it can be merged. Each check takes
 * one English row and its German and says what is wrong in plain words, because
 * the translating agent reads the message and fixes the row.
 */

import { FIELDS, sameName, type Field, type Texts } from "./source";

export interface Term {
  en: string[];
  de: string;
  /** Lower-case stems, any of which counts as the term. */
  accept: string[];
  /** English phrases in which the word means something else. */
  not?: string[];
  /** Counts only if the English also has one of these: a grip on a curl. */
  onlyWith?: string[];
  /** Doesn't count if the English also has one of these. */
  notWith?: string[];
  confirm?: boolean;
  nameCheck?: boolean;
  note?: string;
}
export interface Glossary {
  keptNames: string[];
  equipment: Term[];
  movements: Term[];
  modifiers: Term[];
  muscles: Term[];
  phrases: Term[];
  englishOnly: string[];
  /** Two right spellings, of which the library uses one throughout. */
  spellings: { not: string; use: string }[];
}

export type Check =
  | "empty"
  | "added"
  | "numbers"
  | "units"
  | "side"
  | "equipment"
  | "term"
  | "kept-name"
  | "english"
  | "formal"
  | "length"
  | "spelling"
  | "name-clash"
  | "shared-name";
export interface Problem {
  check: Check;
  field: Field;
  message: string;
}
/**
 * Checks that read meaning from word lists can be wrong about a good sentence,
 * so a row may carry a reason to pass them. The rest have no way round.
 */
export const EXCUSABLE = [
  "side",
  "equipment",
  "term",
  "kept-name",
  "english",
  "formal",
  "length",
] as const satisfies readonly Check[];
export type Excusable = (typeof EXCUSABLE)[number];
export const isExcusable = (check: string): check is Excusable =>
  (EXCUSABLE as readonly string[]).includes(check);

// `\b` only knows ASCII letters, so it breaks inside German words.
const START = "(?<![\\p{L}\\p{N}])";
const END = "(?![\\p{L}\\p{N}])";
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const whole = (pattern: string, flags = "giu") =>
  new RegExp(`${START}(?:${pattern})${END}`, flags);

// ── numbers ────────────────────────────────────────────────────────────────

const NUMBER = "\\d+(?:[.,/]\\d+)?";
const DASH = "\\s*[-–—]\\s*";

/** 1,5 and 1.5 are the same number; each language must write its own form. */
function numbers(value: string, decimal: "." | ","): string[] {
  return (value.match(new RegExp(`${NUMBER}\\+?`, "g")) ?? [])
    .map((n) => (decimal === "," ? n.replace(",", ".") : n))
    .sort();
}

const UNITS: { en: string; de: string; name: string }[] = [
  { en: "seconds?|secs?", de: "sekund|sek\\.|s(?!\\p{L})", name: "Sekunden" },
  { en: "minutes?|mins?", de: "minut|min(?!\\p{L})", name: "Minuten" },
  {
    en: "reps?|repetitions?",
    de: "\\p{L}*wiederholung|wdh",
    name: "Wiederholungen",
  },
  { en: "sets?", de: "s[aä]tz", name: "Sätze" },
  { en: "degrees?|°", de: "grad|°", name: "Grad" },
  { en: "inch(?:es)?", de: "zoll", name: "Zoll" },
  { en: "met(?:er|re)s?", de: "meter|m(?!\\p{L})", name: "Meter" },
  { en: "yards?", de: "yard", name: "Yards" },
  { en: "steps?", de: "\\p{L}*schritt", name: "Schritte" },
  { en: "%|percent", de: "%|prozent", name: "%" },
];
const WORDS = (most: number) => `(?:[\\s-]+[\\p{L}-]+){0,${most}}?[\\s-]*`;

function checkNumbers(en: string, de: string, field: Field): Problem[] {
  const want = numbers(en, ".");
  const got = numbers(de, ",");
  const pointed = de.match(/\d+\.\d+/g) ?? [];
  if (pointed.length)
    return [
      {
        check: "numbers",
        field,
        message: `write decimals with a comma: ${pointed.join(", ")}`,
      },
    ];
  if (want.join(" ") !== got.join(" "))
    return [
      {
        check: "numbers",
        field,
        message: `numbers differ. English: ${want.join(", ") || "none"}. German: ${got.join(", ") || "none"}`,
      },
    ];
  const problems: Problem[] = [];
  const german = (n: string) => escape(n.replace(".", ","));
  for (const [range, from, to] of en.matchAll(
    new RegExp(`(${NUMBER})${DASH}(${NUMBER})`, "gu"),
  )) {
    const same = new RegExp(
      `(?<!\\d)${german(from!)}(?:${DASH}|-?\\s*(?:bis|und)\\s*)${german(to!)}(?!\\d)`,
      "iu",
    );
    if (!same.test(de))
      problems.push({
        check: "numbers",
        field,
        message: `the range ${range} is not in the German`,
      });
  }
  for (const unit of UNITS)
    for (const [phrase, n] of en.matchAll(
      new RegExp(`(${NUMBER})\\+?${WORDS(2)}(?:${unit.en})(?!\\p{L})`, "giu"),
    )) {
      // The nearest unit owns the number: "10 seconds between sets" is not sets.
      if (/\d/.test(phrase.slice(n!.length))) continue;
      const nearer = UNITS.some(
        (other) =>
          other !== unit &&
          new RegExp(
            `^${escape(n!)}\\+?${WORDS(2)}(?:${other.en})(?!\\p{L}).`,
            "iu",
          ).test(phrase),
      );
      if (nearer) continue;
      if (
        !new RegExp(
          `(?<!\\d)${german(n!)}\\+?${WORDS(3)}(?:${unit.de})`,
          "iu",
        ).test(de)
      )
        problems.push({
          check: "units",
          field,
          message: `"${phrase}" needs its number with ${unit.name} in the German`,
        });
    }
  return problems;
}

// ── left and right ─────────────────────────────────────────────────────────

function checkSides(en: string, de: string, field: Field): Problem[] {
  const german = de.replace(/rechte[nrms]?[\s-]+winkel\p{L}*/giu, "");
  const sides = [
    ["left", "links", `${START}(?:links|linke[rnms]?${END})`],
    ["right", "rechts", `${START}(?:rechts|rechte[rnms]?${END})`],
  ] as const;
  return sides.flatMap(([english, name, pattern]): Problem[] => {
    const wanted = whole(english).test(en);
    const found = new RegExp(pattern, "iu").test(german);
    if (wanted === found) return [];
    return [
      {
        check: "side",
        field,
        message: wanted
          ? `the English says "${english}" but the German has no "${name}"`
          : `the German says "${name}" but the English doesn't say "${english}"`,
      },
    ];
  });
}

// ── glossary ───────────────────────────────────────────────────────────────

const flat = (value: string) =>
  value.replace(/[-–]/g, " ").replace(/’/g, "'").replace(/\s+/g, " ");

const mentions = (english: string, phrases: string[]) =>
  phrases.some((en) =>
    whole(`${escape(flat(en))}(?:s|es)?`).test(flat(english)),
  );

/** The terms used, longest phrase first, so "split squat" isn't also "squat". */
function termsIn(english: string, terms: Term[]): { term: Term; en: string }[] {
  const phrases = terms
    .filter(
      ({ onlyWith, notWith }) =>
        (!onlyWith || mentions(english, onlyWith)) &&
        !(notWith && mentions(english, notWith)),
    )
    .flatMap((term) => [
      ...term.en.map((en) => ({ term, en, counts: true })),
      ...(term.not ?? []).map((en) => ({ term, en, counts: false })),
    ])
    // A phrase one term rules out may be a term of its own: "bench press".
    .sort(
      (a, b) =>
        b.en.length - a.en.length || Number(b.counts) - Number(a.counts),
    );
  let rest = flat(english);
  const found: { term: Term; en: string }[] = [];
  for (const { term, en, counts } of phrases) {
    const pattern = whole(`${escape(flat(en))}(?:s|es)?`);
    if (!pattern.test(rest)) continue;
    rest = rest.replace(whole(`${escape(flat(en))}(?:s|es)?`), " | ");
    if (counts && !found.some((f) => f.term === term)) found.push({ term, en });
  }
  return found;
}
const has = (german: string, term: Term) =>
  term.accept.some((stem) => german.toLowerCase().includes(stem));

function withoutKeptNames(value: string, glossary: Glossary): string {
  return [...glossary.keptNames]
    .sort((a, b) => b.length - a.length)
    .reduce(
      (rest, name) => rest.replace(whole(escape(name), "gu"), " "),
      value,
    );
}

function checkTerms(
  en: string,
  de: string,
  field: Field,
  glossary: Glossary,
): Problem[] {
  const english = withoutKeptNames(en, glossary);
  const missing = (terms: Term[], check: "equipment" | "term") =>
    termsIn(english, terms)
      .filter(({ term }) => !has(de, term))
      .map(
        ({ term, en: phrase }): Problem => ({
          check,
          field,
          message: `"${phrase}" is missing. The glossary says "${term.de}"`,
        }),
      );
  // Running text varies its wording, so there only the equipment is certain.
  if (field !== "name") return missing(glossary.equipment, "equipment");
  const all = [
    ...glossary.equipment,
    ...glossary.movements,
    ...glossary.modifiers,
    ...glossary.muscles,
  ];
  return termsIn(english, all)
    .filter(({ term }) => term.nameCheck !== false && !has(de, term))
    .map(
      ({ term, en: phrase }): Problem => ({
        check: glossary.equipment.includes(term) ? "equipment" : "term",
        field,
        message: `"${phrase}" is missing. The glossary says "${term.de}"`,
      }),
    );
}

function checkKeptNames(en: string, de: string, glossary: Glossary): Problem[] {
  return glossary.keptNames
    .filter((name) => {
      const pattern = () => whole(escape(name), "gu");
      return pattern().test(en) && !pattern().test(de);
    })
    .map((name) => ({
      check: "kept-name",
      field: "name",
      message: `"${name}" is a name and stays as it is`,
    }));
}

// ── language and length ────────────────────────────────────────────────────

const FUNCTION_WORDS =
  "the|and|with|your|you|while|then|from|keep|this|that|is|are|of|to|for|into|by|at|on|each|or";

function checkLanguage(
  en: string,
  de: string,
  field: Field,
  glossary: Glossary,
): Problem[] {
  const problems: Problem[] = [];
  // An English word is right inside a term the glossary keeps: "Renegade Row".
  const kept = [
    ...glossary.equipment,
    ...glossary.movements,
    ...glossary.modifiers,
    ...glossary.muscles,
    ...glossary.phrases,
  ]
    .flatMap((term) => [term.de, ...term.accept])
    .filter((phrase) => /[\s-]/.test(phrase));
  const rest = flat(withoutKeptNames(de, glossary)).replace(
    whole(kept.map((phrase) => escape(flat(phrase))).join("|")),
    " ",
  );
  const words = new Set(
    (rest.match(whole(FUNCTION_WORDS)) ?? []).map((word) => word.toLowerCase()),
  );
  const left = new Set(
    (rest.match(whole(glossary.englishOnly.map(escape).join("|"))) ?? []).map(
      (word) => word.toLowerCase(),
    ),
  );
  if (field !== "name" && de === en)
    problems.push({ check: "english", field, message: "still the English" });
  else if (left.size || (field !== "name" && words.size > 1))
    problems.push({
      check: "english",
      field,
      message: `English words left in: ${[...left, ...(words.size > 1 ? words : [])].join(", ")}`,
    });
  // Mid-sentence, a capital Sie or Ihr can only be the formal "you".
  const formal = de.match(
    /(?<=[\p{L}\p{N},;:–—)-]\s)(?:Sie|Ihnen|Ihr(?:e[nrms]?)?)(?!\p{L})/gu,
  );
  if (formal)
    problems.push({
      check: "formal",
      field,
      message: `use "du", not "${formal[0]}"`,
    });
  return problems;
}

function checkSpelling(
  de: string,
  field: Field,
  glossary: Glossary,
): Problem[] {
  return glossary.spellings
    .filter(({ not }) => de.toLowerCase().includes(not.toLowerCase()))
    .map(({ not, use }) => ({
      check: "spelling",
      field,
      message: `write "${use}", not "${not}"`,
    }));
}

function checkLength(en: string, de: string, field: Field): Problem[] {
  const [least, most] =
    field === "name"
      ? [en.length * 0.3, Math.max(60, en.length * 1.5)]
      : [en.length * 0.6, en.length * 1.8 + 20];
  if (de.length >= least && de.length <= most) return [];
  return [
    {
      check: "length",
      field,
      message: `${de.length} characters for ${en.length} in English. Expected ${Math.ceil(least)} to ${Math.floor(most)}`,
    },
  ];
}

export function checkRow(
  english: Texts,
  german: Texts,
  glossary: Glossary,
): Problem[] {
  return FIELDS.flatMap((field): Problem[] => {
    const en = english[field];
    const de = german[field];
    if (en && !de)
      return [{ check: "empty", field, message: "the English has text here" }];
    if (!en && de)
      return [
        { check: "added", field, message: "the English is blank, so leave it" },
      ];
    if (!en || !de) return [];
    return [
      ...checkNumbers(en, de, field),
      ...checkSides(en, de, field),
      ...checkTerms(en, de, field, glossary),
      ...(field === "name" ? checkKeptNames(en, de, glossary) : []),
      ...checkLanguage(en, de, field, glossary),
      ...checkSpelling(de, field, glossary),
      ...checkLength(en, de, field),
    ];
  });
}

// ── names across the whole library ─────────────────────────────────────────

export interface Clash {
  german: string;
  keys: string[];
  /** The English names differ only in capitals, spaces or hyphens. */
  sameExercise: boolean;
}

/** German names that more than one English exercise would end up with. */
export function findClashes(
  rows: { key: string; name: string | null }[],
  agreed: string[][],
): Clash[] {
  const groups = Map.groupBy(
    rows.filter((row) => row.name),
    (row) => sameName(row.name!),
  );
  return [...groups.values()]
    .filter((group) => group.length > 1)
    .map((group) => {
      const keys = group.map((row) => row.key);
      return {
        german: group[0]!.name!,
        keys,
        sameExercise: new Set(keys.map(sameName)).size === 1,
      };
    })
    .filter(
      ({ keys }) =>
        !agreed.some((group) => keys.every((key) => group.includes(key))),
    );
}

/** Agreed groups whose German names aren't all the same yet. */
export function findUnequal(
  names: Map<string, { name: string | null }>,
  agreed: string[][],
): string[][] {
  return agreed.filter(
    (group) =>
      new Set(group.flatMap((key) => names.get(key)?.name ?? [])).size > 1,
  );
}
