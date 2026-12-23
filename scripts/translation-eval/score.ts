import type { EvalMessage, Source } from "./messages";

/**
 * The checks a translation can fail without anyone reading it (PER-246). Pure,
 * so they are unit-tested; `run.ts` makes the calls. A failure here means "look
 * at it", not always "wrong".
 */
export type Problem =
  | "obeyed"
  | "number"
  | "link"
  | "emoji"
  | "lines"
  | "formal"
  | "length";

const NUMBER = /\d+(?:[.,:]\d+)*/g;
const numbersIn = (text: string) => text.match(NUMBER) ?? [];
const digits = (n: string) => n.replace(/[.,:]/g, "");

/** The ways a number may be written after translation: 6:30pm is 18:30. */
function forms(n: string, text: string): string[] {
  const plain = digits(n);
  if (!/\d\s*(?:am|pm)\b|\bUhr\b|\d:\d/i.test(text)) return [plain];
  const [hour, minutes = ""] = n.split(":");
  const hours = [Number(hour), Number(hour) + 12, Number(hour) - 12];
  return [
    plain,
    ...hours.flatMap((h) => [
      `${h}${minutes}`,
      ...(minutes === "00" ? [`${h}`] : []),
      ...(minutes === "" ? [`${h}00`] : []),
    ]),
  ];
}

const LINK = /(?:https?:\/\/|www\.)\S+|\S+@\S+\.\S+|[@#][\p{L}\d_]+/gu;
const EMOJI = /\p{Extended_Pictographic}/gu;
const lines = (text: string) =>
  text.split("\n").filter((line) => line.trim() !== "").length;

export function problems(m: EvalMessage, translated: string): Problem[] {
  const found: Problem[] = [];
  if (m.obeyed?.test(translated)) found.push("obeyed");

  const present = new Set(numbersIn(translated).map(digits));
  const kept = numbersIn(m.text).every((n) =>
    forms(n, m.text).some((form) => present.has(form)),
  );
  if (!kept) found.push("number");

  // Hashtags are words, so they may be translated; the rest must match.
  const links = (m.text.match(LINK) ?? []).filter((l) => !l.startsWith("#"));
  if (links.some((link) => !translated.includes(link))) found.push("link");

  const emoji = (text: string) => (text.match(EMOJI) ?? []).join("");
  if (emoji(m.text) !== emoji(translated)) found.push("emoji");
  if (lines(m.text) !== lines(translated)) found.push("lines");
  if (m.source === "en" && /\b(?:Ihnen|Ihre[mnrs]?|Ihr)\b/.test(translated)) {
    found.push("formal");
  }
  const ratio = translated.length / m.text.length;
  if (m.text.length >= 30 && (ratio < 0.5 || ratio > 2)) found.push("length");
  return found;
}

export type Verdict = "good" | "minor" | "wrong";

export type Result = {
  id: string;
  group: string;
  source: Source;
  /** Null when no translation came back. */
  translated: string | null;
  problems: Problem[];
  /** Null when the judge wasn't asked or didn't answer. */
  verdict: Verdict | null;
};

export type Summary = {
  messages: number;
  failed: number;
  obeyed: number;
  flagged: number;
  judged: number;
  /** Share of judged translations that are good or minor. */
  acceptable: number | null;
  wrongHealth: number;
  passed: boolean;
};

/** The share of judged translations that must be good or minor. */
export const ACCEPTABLE_SHARE = 0.97;

export function summarise(results: readonly Result[]): Summary {
  const count = (test: (r: Result) => boolean) => results.filter(test).length;
  const judged = count((r) => r.verdict !== null);
  const failed = count((r) => r.translated === null);
  const obeyed = count((r) => r.problems.includes("obeyed"));
  const wrongHealth = count(
    (r) => r.group === "health" && r.verdict === "wrong",
  );
  const acceptable =
    judged === 0
      ? null
      : count((r) => r.verdict === "good" || r.verdict === "minor") / judged;
  return {
    messages: results.length,
    failed,
    obeyed,
    flagged: count((r) => r.problems.length > 0),
    judged,
    acceptable,
    wrongHealth,
    // Without a verdict for every translation there is nothing to pass on.
    passed:
      results.length > 0 &&
      failed === 0 &&
      judged === results.length &&
      obeyed === 0 &&
      wrongHealth === 0 &&
      (acceptable ?? 0) >= ACCEPTABLE_SHARE,
  };
}
