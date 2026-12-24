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
  findUnequal,
  isExcusable,
  type Check,
  type Clash,
  type Excusable,
  type Glossary,
  type Problem,
} from "./checks";
import {
  badProperties,
  englishTexts,
  FIELDS,
  isStale,
  type Batch,
  type CatalogueRow,
  type Field,
  type Texts,
  type TranslationEntry,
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
    exceptions: join(de, "exceptions.jsonl"),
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
export interface RowReport {
  key: string;
  batch: string;
  state: RowState;
  problems: Problem[];
  excused: (Problem & { reason: string })[];
}
export interface Report {
  rows: RowReport[];
  clashes: Clash[];
  /** Wrong with the files themselves rather than with one translation. */
  structure: string[];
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

  const groupOf = new Map(
    findUnequal(german, kit.agreed).flatMap((g) => g.map((k) => [k, g])),
  );

  const rows = kit.batches.flatMap((batch) =>
    batch.keys
      .filter((key) => kit.english.has(key))
      .map((key): RowReport => {
        const english = kit.english.get(key)!;
        const row = german.get(key);
        const report = (
          state: RowState,
          problems: Problem[] = [],
          excused: RowReport["excused"] = [],
        ) => ({ key, batch: batch.id, state, problems, excused });
        if (!row) return report("missing");
        if (isStale(row, english)) return report("changed");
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
        const differ = (groupOf.get(key) ?? []).filter((other) => {
          const name = german.get(other)?.name;
          return row.name && name && name !== row.name;
        });
        if (differ.length)
          problems.push({
            check: "shared-name",
            field: "name",
            message: `must have the same German name as ${differ
              .map((other) => `"${other}" ("${german.get(other)!.name}")`)
              .join(", ")}`,
          });
        if (problems.length) return report("failed", problems, excused);
        if (clash) return report("decision", [], excused);
        return report(row.second_pass ? "done" : "second-pass", [], excused);
      }),
  );
  return { rows, clashes, structure };
}

/** What `data/exercises.de.json` is checked for. */
const LIBRARY_CHECKS = [
  "empty",
  "added",
  "numbers",
  "units",
  "equipment",
  "term",
  "spelling",
  "name-clash",
  "shared-name",
] as const satisfies readonly Check[];
type LibraryCheck = (typeof LIBRARY_CHECKS)[number] | "key" | "row" | "changed";
export interface LibraryReport {
  rows: number;
  problems: { check: LibraryCheck; message: string }[];
}

/**
 * The exceptions that were agreed in the batches, one JSON object a line: the
 * key, the German the reason is about, and `exceptions` as in a batch.
 */
function readExceptions(kit: Kit, file: string) {
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .flatMap((line, index) => {
      if (!line.trim()) return [];
      const where = `${basename(file)}, line ${index + 1}`;
      let value: unknown;
      try {
        value = JSON.parse(line);
      } catch {
        throw new KitError(`${where} isn't one JSON object`);
      }
      const row = parseRow(value, where);
      if (!kit.english.has(row.key))
        throw new KitError(`${where}: no exercise is called "${row.key}"`);
      return [row];
    });
}

const LIBRARY_PROPERTIES = ["key", ...FIELD_NAMES, "source_hash", "status"];

/**
 * The merged file, which is corrected by hand once the batches are gone. What
 * the seed would refuse or show in English is a problem here too.
 */
export function assessLibrary(
  kit: Kit,
  file: string,
  exceptionsFile: string,
): LibraryReport {
  const where = basename(file);
  const value = readJson(file);
  if (!Array.isArray(value)) throw new KitError(`${where} is not a list`);
  const rows = value as unknown[];
  const problems: LibraryReport["problems"] = [];
  const german = new Map<
    string,
    { key: string; source_hash: string } & Texts
  >();
  const refused = new Set<string>();
  for (const [index, raw] of rows.entries()) {
    const bad = badProperties(raw);
    if (bad.length) {
      const key = isRecord(raw) ? raw.key : undefined;
      if (typeof key === "string") refused.add(key);
      problems.push({
        check: "row",
        message: `${typeof key === "string" ? key : `row ${index + 1}`} · the seed can't use its ${bad.join(", ")}`,
      });
      continue;
    }
    const { source_hash } = raw as TranslationEntry;
    const extra = Object.keys(raw as object).filter(
      (name) => !LIBRARY_PROPERTIES.includes(name),
    );
    const texts = parseRow(raw, where, ["source_hash", "status", ...extra]);
    if (extra.length)
      problems.push({
        check: "row",
        message: `${texts.key} · unknown ${extra.map((name) => `"${name}"`).join(", ")}`,
      });
    const row = {
      key: texts.key,
      source_hash,
      name: texts.name ?? null,
      description: texts.description ?? null,
      instructions: texts.instructions ?? null,
      accessibility_modifications: texts.accessibility_modifications ?? null,
    };
    if (!kit.english.has(row.key))
      problems.push({
        check: "key",
        message: `no exercise is called "${row.key}"`,
      });
    else if (german.has(row.key))
      problems.push({ check: "key", message: `"${row.key}" is there twice` });
    else german.set(row.key, row);
  }
  const exceptions = readExceptions(kit, exceptionsFile);
  // A reason is about one German text, so it ends when that text changes.
  const accepted = (row: { key: string } & Texts, check: Check, field: Field) =>
    exceptions.some(
      (given) =>
        given.key === row.key &&
        given[field] === row[field] &&
        isExcusable(check) &&
        given.exceptions?.[field]?.[check] !== undefined,
    );
  for (const [key, english] of kit.english) {
    const row = german.get(key);
    if (!row) {
      if (!refused.has(key))
        problems.push({ check: "key", message: `"${key}" is missing` });
      continue;
    }
    if (isStale(row, english))
      problems.push({
        check: "changed",
        message: `${key} · the English has changed since this German was written`,
      });
    for (const { check, field, message } of checkRow(
      englishTexts(english),
      row,
      kit.glossary,
    )) {
      const wanted = LIBRARY_CHECKS.find((name) => name === check);
      if (wanted && !accepted(row, check, field))
        problems.push({
          check: wanted,
          message: `${key} · ${field}: ${message}`,
        });
    }
  }
  const quoted = (keys: string[]) => keys.map((key) => `"${key}"`).join(", ");
  for (const { german: name, keys } of findClashes(
    [...german.values()],
    kit.agreed,
  ))
    problems.push({
      check: "name-clash",
      message: `"${name}" is the German for ${quoted(keys)}`,
    });
  for (const group of findUnequal(german, kit.agreed))
    problems.push({
      check: "shared-name",
      message: `one name is needed for ${group
        .map((key) => `"${key}" (${german.get(key)?.name ?? "none"})`)
        .join(", ")}`,
    });
  return { rows: rows.length, problems };
}
