/**
 * The German side: one result file per batch, so agents working on different
 * batches never write the same file, and the state of every row worked out
 * from those files each time. Nothing else remembers progress, which is what
 * makes it safe to stop at any point.
 */

import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import {
  checkRow,
  findClashes,
  isExcusable,
  type Clash,
  type Excusable,
  type Glossary,
  type Problem,
} from "./checks";
import {
  englishTexts,
  FIELDS,
  sourceHash,
  type Batch,
  type CatalogueRow,
  type Field,
  type Texts,
} from "./source";

/** Why a word-list check is wrong about the German in one field. */
export type Exceptions = Partial<
  Record<Field, Partial<Record<Excusable, string>>>
>;
export interface ResultRow extends Texts {
  key: string;
  source_hash: string;
  /** A second agent has compared this row with its English. */
  second_pass: boolean;
  exceptions?: Exceptions;
}
export interface Note {
  en: string;
  note: string;
}
export interface ResultFile {
  batch: string;
  notes: Note[];
  rows: ResultRow[];
}

export class KitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "KitError";
  }
}

export interface Paths {
  /** `packages/seed/data` */
  data: string;
}
export const paths = ({ data }: Paths) => {
  const de = join(data, "translation", "de");
  return {
    catalogue: join(data, "exercises.json"),
    merged: join(data, "exercises.de.json"),
    batches: join(de, "batches.json"),
    glossary: join(de, "glossary.json"),
    shared: join(de, "shared-names.json"),
    results: join(de, "results"),
    work: join(de, "work"),
  };
};

export function readJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new KitError(`${file} can't be read: ${(error as Error).message}`);
  }
}
/** Written whole or not at all, so a stopped run leaves no half file. */
export function writeText(file: string, content: string): void {
  mkdirSync(dirname(file), { recursive: true });
  const part = `${file}.${process.pid}.part`;
  writeFileSync(part, content);
  renameSync(part, file);
}
export const writeJson = (file: string, value: unknown) =>
  writeText(file, `${JSON.stringify(value, null, 2)}\n`);

// ── reading what an agent wrote ────────────────────────────────────────────

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const FIELD_NAMES: readonly string[] = FIELDS;

function parseExceptions(value: unknown, where: string): Exceptions {
  if (!isRecord(value))
    throw new KitError(`${where}: exceptions is not an object`);
  const exceptions: Exceptions = {};
  for (const [field, checks] of Object.entries(value)) {
    if (!FIELD_NAMES.includes(field) || !isRecord(checks))
      throw new KitError(
        `${where}: exceptions go under their field, such as {"name": {"term": "why"}}`,
      );
    const reasons: Partial<Record<Excusable, string>> = {};
    for (const [check, reason] of Object.entries(checks)) {
      if (!isExcusable(check))
        throw new KitError(`${where}: "${check}" can't have an exception`);
      if (typeof reason !== "string" || reason.trim().length < 10)
        throw new KitError(
          `${where}: the ${check} exception needs a real reason`,
        );
      reasons[check] = reason.trim();
    }
    exceptions[field as Field] = reasons;
  }
  return exceptions;
}

/** Rejects wrong types and unknown properties; `null` and "" both mean blank. */
export function parseRow(
  value: unknown,
  where: string,
  extra: readonly string[] = [],
): { key: string } & Partial<Texts> & Pick<ResultRow, "exceptions"> {
  if (!isRecord(value) || typeof value.key !== "string")
    throw new KitError(`${where}: every row needs a "key"`);
  const row: { key: string } & Partial<Texts> & Pick<ResultRow, "exceptions"> =
    { key: value.key };
  for (const [name, content] of Object.entries(value)) {
    if (name === "key" || extra.includes(name)) continue;
    if (name === "exceptions") {
      row.exceptions = parseExceptions(content, `${where}, ${value.key}`);
      continue;
    }
    if (!FIELD_NAMES.includes(name))
      throw new KitError(`${where}, ${value.key}: unknown property "${name}"`);
    if (content !== null && typeof content !== "string")
      throw new KitError(`${where}, ${value.key}: ${name} is not text`);
    row[name as Field] = content?.trim() || null;
  }
  return row;
}

export function parseNotes(value: unknown, where: string): Note[] {
  if (value === undefined) return [];
  if (!Array.isArray(value))
    throw new KitError(`${where}: notes is not a list`);
  return value.map((note: unknown) => {
    if (
      !isRecord(note) ||
      typeof note.en !== "string" ||
      typeof note.note !== "string"
    )
      throw new KitError(`${where}: a note needs "en" and "note"`);
    return { en: note.en, note: note.note };
  });
}

function parseResultFile(file: string): ResultFile {
  const where = basename(file);
  const value = readJson(file);
  if (!isRecord(value) || !Array.isArray(value.rows))
    throw new KitError(`${where}: needs "batch" and "rows"`);
  if (value.batch !== basename(file, ".json"))
    throw new KitError(`${where}: says it is batch "${String(value.batch)}"`);
  return {
    batch: value.batch,
    notes: parseNotes(value.notes, where),
    rows: value.rows.map((raw: unknown) => {
      const row = parseRow(raw, where, ["source_hash", "second_pass"]);
      const { source_hash, second_pass } = raw as Record<string, unknown>;
      if (typeof source_hash !== "string" || typeof second_pass !== "boolean")
        throw new KitError(
          `${where}, ${row.key}: result files are written by "save", not by hand`,
        );
      return {
        key: row.key,
        name: row.name ?? null,
        description: row.description ?? null,
        instructions: row.instructions ?? null,
        accessibility_modifications: row.accessibility_modifications ?? null,
        source_hash,
        second_pass,
        ...(row.exceptions && { exceptions: row.exceptions }),
      };
    }),
  };
}

// ── the whole picture ──────────────────────────────────────────────────────

export interface Kit {
  catalogue: CatalogueRow[];
  english: Map<string, CatalogueRow>;
  batches: Batch[];
  glossary: Glossary;
  agreed: string[][];
  results: Map<string, ResultFile>;
}

function parseAgreed(value: unknown, english: Map<string, unknown>) {
  const groups = Array.isArray(value) ? (value as unknown[]) : [null];
  return groups.map((group) => {
    if (
      !Array.isArray(group) ||
      group.length < 2 ||
      !group.every((key) => typeof key === "string")
    )
      throw new KitError(
        "shared-names.json must be a list of lists of English names",
      );
    const unknown = group.find((key) => !english.has(key));
    if (unknown !== undefined)
      throw new KitError(`shared-names.json: no exercise called "${unknown}"`);
    return group as string[];
  });
}

export function loadKit(where: Paths): Kit {
  const at = paths(where);
  const catalogue = readJson(at.catalogue) as CatalogueRow[];
  const english = new Map(catalogue.map((row) => [row.name, row]));
  const files = existsSync(at.results)
    ? readdirSync(at.results).filter((name) => name.endsWith(".json"))
    : [];
  return {
    catalogue,
    english,
    batches: existsSync(at.batches) ? (readJson(at.batches) as Batch[]) : [],
    glossary: readJson(at.glossary) as Glossary,
    agreed: existsSync(at.shared)
      ? parseAgreed(readJson(at.shared), english)
      : [],
    results: new Map(
      files
        .sort()
        .map((name) => parseResultFile(join(at.results, name)))
        .map((file) => [file.batch, file]),
    ),
  };
}

export type RowState =
  /** No German yet. */
  | "missing"
  /** The English has changed since the German was written. */
  | "changed"
  /** A check fails. */
  | "failed"
  /** Shares its German name with the same exercise listed twice in English. */
  | "decision"
  /** Passes, but nobody has compared it with the English yet. */
  | "second-pass"
  | "done";
/** What the rest of an agreed group is called, for a row that must match. */
export interface Shared {
  /** Null if no name used so far passes the checks for the whole group. */
  suggested: string | null;
  others: { key: string; name: string; batch: string }[];
}
export interface RowReport {
  key: string;
  batch: string;
  state: RowState;
  problems: Problem[];
  excused: (Problem & { reason: string })[];
  shared?: Shared;
}
export interface Report {
  rows: RowReport[];
  clashes: Clash[];
  /** Wrong with the files themselves rather than with one translation. */
  structure: string[];
}

/**
 * One name to suggest for each agreed group: the most common of those that pass
 * the checks for every exercise in it, or the first of them if they are level.
 */
function suggestNames(
  { agreed, english, glossary }: Kit,
  german: Map<string, ResultRow>,
): Map<string, { suggested: string | null; keys: string[]; differ: boolean }> {
  const blank = Object.fromEntries(FIELDS.map((f) => [f, null])) as Texts;
  const groups = new Map<
    string,
    { suggested: string | null; keys: string[]; differ: boolean }
  >();
  for (const group of agreed) {
    const keys = group.filter((key) => german.get(key)?.name);
    const count = new Map<string, number>();
    for (const key of keys) {
      const name = german.get(key)!.name!;
      count.set(name, (count.get(name) ?? 0) + 1);
    }
    const fits = (name: string) =>
      group.every(
        (key) =>
          !checkRow(
            { ...blank, name: english.get(key)!.name },
            { ...blank, name },
            glossary,
          ).length,
      );
    const differ = count.size > 1;
    const [best] = [...count]
      .filter(([name]) => !differ || fits(name))
      .sort(([, a], [, b]) => b - a);
    for (const key of group)
      groups.set(key, { suggested: best?.[0] ?? null, keys, differ });
  }
  return groups;
}

/** Rows in a batch's file that have no English any more or no place in it. */
export function strays({ batches, english, results }: Kit, id: string) {
  const keys = new Set(batches.find((batch) => batch.id === id)?.keys);
  return (results.get(id)?.rows ?? []).filter(
    (row) => !english.has(row.key) || !keys.has(row.key),
  );
}

export function assess(kit: Kit): Report {
  const structure: string[] = [];
  const home = new Map<string, string>();
  for (const batch of kit.batches)
    for (const key of batch.keys) {
      if (home.has(key)) structure.push(`"${key}" is in two batches`);
      home.set(key, batch.id);
    }
  const unplanned = kit.catalogue.filter((row) => !home.has(row.name));
  if (unplanned.length)
    structure.push(
      `${unplanned.length} exercises are in no batch: run "batches"`,
    );

  const german = new Map<string, ResultRow>();
  for (const file of kit.results.values())
    for (const row of file.rows) {
      if (!kit.english.has(row.key))
        structure.push(`${file.batch}: no exercise is called "${row.key}"`);
      else if (home.get(row.key) !== file.batch)
        structure.push(`${file.batch}: "${row.key}" belongs to another batch`);
      else if (german.has(row.key))
        structure.push(`${file.batch}: "${row.key}" is there twice`);
      else german.set(row.key, row);
    }

  const clashes = findClashes([...german.values()], kit.agreed);
  const clashOf = new Map(clashes.flatMap((c) => c.keys.map((k) => [k, c])));

  const groups = suggestNames(kit, german);

  const rows = kit.batches.flatMap((batch) =>
    batch.keys
      .filter((key) => kit.english.has(key))
      .map((key): RowReport => {
        const english = kit.english.get(key)!;
        const row = german.get(key);
        const group = groups.get(key);
        const others = (group?.keys ?? [])
          .filter((other) => other !== key)
          .map((other) => ({
            key: other,
            name: german.get(other)!.name!,
            batch: home.get(other)!,
          }));
        const shared = group &&
          others.length > 0 && { suggested: group.suggested, others };
        const report = (
          state: RowState,
          problems: Problem[] = [],
          excused: RowReport["excused"] = [],
        ) => ({
          key,
          batch: batch.id,
          state,
          problems,
          excused,
          ...(shared && { shared }),
        });
        if (!row) return report("missing");
        if (row.source_hash !== sourceHash(english)) return report("changed");
        const problems: Problem[] = [];
        const excused: RowReport["excused"] = [];
        for (const problem of checkRow(
          englishTexts(english),
          row,
          kit.glossary,
        )) {
          const reason = isExcusable(problem.check)
            ? row.exceptions?.[problem.field]?.[problem.check]
            : undefined;
          if (reason) excused.push({ ...problem, reason });
          else problems.push(problem);
        }
        const clash = clashOf.get(key);
        if (clash && !clash.sameExercise)
          problems.push({
            check: "name-clash",
            field: "name",
            message: `"${clash.german}" is also the German for ${clash.keys
              .filter((other) => other !== key)
              .map((other) => `"${other}"`)
              .join(", ")}`,
          });
        if (shared && group.differ && row.name)
          problems.push({
            check: "shared-name",
            field: "name",
            message: `shares one German name with ${others
              .map((other) => `"${other.key}" ("${other.name}")`)
              .join(", ")}. ${
              shared.suggested === null
                ? "None of these names passes the checks for all of them: choose one that does, or give a reason"
                : row.name === shared.suggested
                  ? "It has the suggested name, so leave it out unless you have a better one"
                  : `Suggested: "${shared.suggested}"`
            }`,
          });
        if (problems.length) return report("failed", problems, excused);
        if (clash) return report("decision", [], excused);
        return report(row.second_pass ? "done" : "second-pass", [], excused);
      }),
  );
  return { rows, clashes, structure };
}
