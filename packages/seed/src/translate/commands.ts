/** The steps of the translation, as INSTRUCTIONS.md calls them. */

import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { checkRow, EXCUSABLE, isExcusable } from "./checks";
import {
  englishTexts,
  FIELDS,
  planBatches,
  sourceHash,
  type Batch,
  type CatalogueRow,
  type Texts,
} from "./source";
import {
  assess,
  KitError,
  loadKit,
  parseNotes,
  parseRow,
  paths,
  readJson,
  strays,
  writeJson,
  writeText,
  type Exceptions,
  type Kit,
  type Note,
  type Paths,
  type Report,
  type ResultRow,
  type RowReport,
  type RowState,
} from "./store";

export interface Outcome {
  ok: boolean;
  lines: string[];
}

function batchOf(kit: Kit, id: string): Batch {
  const batch = kit.batches.find((b) => b.id === id);
  if (!batch) throw new KitError(`there is no batch "${id}"`);
  return batch;
}
const context = (row: CatalogueRow) => ({
  category: row.category,
  difficulty: row.difficultyLevel,
  primaryMuscles: row.primaryMuscles,
  secondaryMuscles: row.secondaryMuscles,
  equipment: row.equipmentRequired,
});
const german = (row: ResultRow) =>
  Object.fromEntries(FIELDS.map((field) => [field, row[field]]));
const english = (row: CatalogueRow) => {
  const texts = englishTexts(row);
  // Leave out a field no exercise uses rather than ask for it 2,281 times.
  return Object.fromEntries(
    FIELDS.filter(
      (field) => field !== "accessibility_modifications" || texts[field],
    ).map((field) => [field, texts[field]]),
  );
};
const describe = (row: RowReport) =>
  row.problems.map(
    (p) => `  ${row.key} · ${p.field} · ${p.check}: ${p.message}`,
  );

function saveBatch(where: Paths, id: string, notes: Note[], rows: ResultRow[]) {
  writeJson(join(paths(where).results, `${id}.json`), {
    batch: id,
    notes,
    rows,
  });
}

/** Creates the split, or fits it to an English file that has changed. */
export function batches(where: Paths): Outcome {
  const kit = loadKit(where);
  const plan = planBatches(kit.catalogue, kit.batches);
  writeJson(paths(where).batches, plan);
  // Rows follow their exercise, so German is never lost to a changed split.
  const home = new Map(plan.flatMap((b) => b.keys.map((key) => [key, b.id])));
  const files = [...kit.results.values()];
  const stray = files.flatMap((file) =>
    file.rows.filter((row) => home.get(row.key) !== file.batch),
  );
  const settled = new Map(
    files.map((file) => [
      file.batch,
      file.rows.filter((row) => home.get(row.key) === file.batch),
    ]),
  );
  let removed = 0;
  let moved = 0;
  for (const row of stray) {
    const id = home.get(row.key);
    const there = id === undefined ? [] : (settled.get(id) ?? []);
    if (id === undefined || there.some((other) => other.key === row.key))
      removed++;
    else {
      settled.set(id, [...there, row]);
      moved++;
    }
  }
  if (stray.length)
    for (const [id, rows] of settled)
      saveBatch(where, id, kit.results.get(id)?.notes ?? [], rows);
  return {
    ok: true,
    lines: [
      `${kit.catalogue.length} exercises in ${plan.length} batches.`,
      ...(moved ? [`Moved ${moved} rows to the batch they belong to.`] : []),
      ...(removed
        ? [`Dropped ${removed} rows no longer in English or already done.`]
        : []),
    ],
  };
}

const STATES: RowState[] = [
  "missing",
  "changed",
  "failed",
  "second-pass",
  "decision",
  "done",
];
export function status(where: Paths): Outcome {
  const kit = loadKit(where);
  const report = assess(kit);
  const count = (rows: RowReport[], state: RowState) =>
    rows.filter((row) => row.state === state).length;
  const lines = kit.batches.flatMap(({ id }) => {
    const rows = report.rows.filter((row) => row.batch === id);
    const parts = STATES.filter((s) => count(rows, s) > 0).map(
      (s) => `${count(rows, s)} ${s}`,
    );
    return [`${id}: ${parts.join(", ")}`];
  });
  return {
    ok: true,
    lines: [
      ...lines,
      "",
      `Total: ${STATES.map((s) => `${count(report.rows, s)} ${s}`).join(", ")}`,
      ...report.structure,
    ],
  };
}

/** The commands that read stored rows can't use one without its English. */
function refuseStrays(kit: Kit, id: string) {
  const [stray] = strays(kit, id);
  if (stray)
    throw new KitError(
      `${id} has German for "${stray.key}", which isn't in that batch any more: run "batches", then try again`,
    );
}
/** Taken in once: a leftover copy could be saved over later corrections. */
function clearWork(where: Paths, id: string, kinds: string[]) {
  for (const kind of kinds)
    rmSync(join(paths(where).work, `${id}.${kind}.json`), { force: true });
}
/** A reason is about one German text, so it goes when that text changes. */
function reasonsFor(
  after: Texts,
  given: Exceptions = {},
  before?: ResultRow,
): { exceptions?: Exceptions } {
  const kept: Exceptions = {};
  for (const field of FIELDS) {
    const reasons =
      given[field] ??
      (before?.[field] === after[field]
        ? before.exceptions?.[field]
        : undefined);
    if (reasons && Object.keys(reasons).length) kept[field] = reasons;
  }
  return Object.keys(kept).length ? { exceptions: kept } : {};
}

const needsGerman = (row: RowReport) =>
  ["missing", "changed", "failed"].includes(row.state);
/** Nothing is wrong but the name, which has to match others in its group. */
const needsOnlyName = (row: RowReport) =>
  row.problems.some((p) => p.check === "shared-name") &&
  row.problems.every(
    (p) => p.check === "shared-name" || p.check === "name-clash",
  );

/** Hands out only the rows of a batch that still need German. */
export function todo(where: Paths, id: string): Outcome {
  const kit = loadKit(where);
  batchOf(kit, id);
  const have = new Map(kit.results.get(id)?.rows.map((row) => [row.key, row]));
  const rows = assess(kit).rows.filter(
    (row) => row.batch === id && needsGerman(row),
  );
  if (!rows.length) {
    clearWork(where, id, ["todo", "german"]);
    return { ok: true, lines: [`${id}: no row needs translating.`] };
  }
  const file = join(paths(where).work, `${id}.todo.json`);
  writeJson(file, {
    batch: id,
    rows: rows.map((report) => {
      const row = kit.english.get(report.key)!;
      const before = have.get(report.key);
      return {
        key: report.key,
        source_hash: sourceHash(row),
        english: english(row),
        context: context(row),
        ...(needsOnlyName(report) && { only: "name" }),
        ...(report.shared && { sharedName: report.shared }),
        ...(before && {
          why:
            report.state === "changed"
              ? ["The English has changed since this German was written"]
              : report.problems.map((p) => `${p.field}: ${p.message}`),
          previous: german(before),
          ...(before.exceptions && { exceptions: before.exceptions }),
        }),
      };
    }),
  });
  const names = rows.filter(needsOnlyName).length;
  return {
    ok: true,
    lines: [
      `${id}: ${rows.length} rows to translate in ${file}`,
      ...(names
        ? [
            `${names} of them say "only": "name". Write just their "key" and "name"; the rest of the row stays as it is. Take the suggested name if there is one, or a better one for the whole group.`,
          ]
        : []),
      `Write them to ${join(paths(where).work, `${id}.german.json`)}, then run "save ${id}".`,
    ],
  };
}

function readDraft(file: string): { notes: Note[]; rows: unknown[] } {
  if (!existsSync(file)) throw new KitError(`${file} isn't there yet`);
  const value = readJson(file) as { notes?: unknown; rows?: unknown };
  if (!Array.isArray(value?.rows)) throw new KitError(`${file} needs "rows"`);
  return { notes: parseNotes(value.notes, file), rows: value.rows };
}
/** Rows by key; a key that is repeated or wasn't handed out is refused. */
function draftRows<T extends { key: string }>(
  rows: T[],
  handedOut: { has(key: string): boolean },
  id: string,
): Map<string, T> {
  const byKey = new Map<string, T>();
  for (const row of rows) {
    if (byKey.has(row.key)) throw new KitError(`"${row.key}" is there twice`);
    if (!handedOut.has(row.key))
      throw new KitError(
        `"${row.key}" was not handed out for ${id}. Copy keys exactly`,
      );
    byKey.set(row.key, row);
  }
  return byKey;
}
function mergeNotes(before: Note[], added: Note[]): Note[] {
  const seen = new Set(before.map((n) => `${n.en}\n${n.note}`));
  return [...before, ...added.filter((n) => !seen.has(`${n.en}\n${n.note}`))];
}
function outcomeOf(where: Paths, id: string, saved: string): Outcome {
  const report = assess(loadKit(where));
  const rows = report.rows.filter((row) => row.batch === id);
  const bad = rows.filter(needsGerman);
  const missing = bad.filter((row) => row.state !== "failed");
  return {
    ok: bad.length === 0,
    lines: [
      saved,
      ...bad.flatMap(describe),
      ...missing.map((row) => `  ${row.key} · ${row.state}`),
      ...rows
        .filter((row) => row.state === "decision")
        .map((row) => `  ${row.key} · listed twice in English, for Brad`),
      bad.length
        ? `${bad.length} rows still need work: run "todo ${id}".`
        : "Every row passes the checks.",
    ],
  };
}

/** A finished row with a new name: its other fields and second pass stay. */
function renamed(
  kit: Kit,
  last: ResultRow | undefined,
  row: ReturnType<typeof parseRow>,
): ResultRow {
  const { key, name, exceptions, ...rest } = row;
  if (!last || !name) throw new KitError(`"${key}" needs a "name"`);
  if (
    FIELDS.some((f) => f !== "name" && f in rest && rest[f] !== last[f]) ||
    Object.keys(exceptions ?? {}).some((field) => field !== "name")
  )
    throw new KitError(
      `only the name of "${key}" is open: leave its other fields out`,
    );
  const texts: Texts = { ...last, name };
  const reasons = reasonsFor(texts, exceptions, last);
  const [wrong] = checkRow(
    englishTexts(kit.english.get(key)!),
    texts,
    kit.glossary,
  ).filter(
    (p) =>
      p.field === "name" &&
      !(isExcusable(p.check) && reasons.exceptions?.name?.[p.check]),
  );
  if (wrong)
    throw new KitError(
      `"${name}" doesn't fit "${key}", so nothing was saved: ${wrong.message}`,
    );
  const { exceptions: _, ...kept } = last;
  return { ...kept, name, ...reasons };
}

/** Takes in a first translation. Rows not in the draft stay as they were. */
export function save(where: Paths, id: string): Outcome {
  const kit = loadKit(where);
  const batch = batchOf(kit, id);
  const at = paths(where);
  const handed = join(at.work, `${id}.todo.json`);
  if (!existsSync(handed)) throw new KitError(`run "todo ${id}" first`);
  // The hash comes from what the translator read, not from what is there now.
  const given = (
    readJson(handed) as {
      rows: { key: string; source_hash: string; only?: string }[];
    }
  ).rows;
  const hashes = new Map(given.map((row) => [row.key, row.source_hash]));
  const onlyName = new Set(
    given.filter((row) => row.only === "name").map((row) => row.key),
  );
  const draft = readDraft(join(at.work, `${id}.german.json`));
  const rows = draftRows(
    draft.rows.map((row) => parseRow(row, id)),
    hashes,
    id,
  );
  refuseStrays(kit, id);
  const before = kit.results.get(id);
  const have = new Map(before?.rows.map((row) => [row.key, row]));
  const settled = assess(kit).rows.find(
    (row) =>
      row.batch === id &&
      rows.has(row.key) &&
      !needsGerman(row) &&
      // The rest of its group may have taken this very name in the meantime.
      !(
        onlyName.has(row.key) &&
        rows.get(row.key)!.name === have.get(row.key)?.name
      ),
  );
  if (settled)
    throw new KitError(
      `"${settled.key}" already passes, so nothing was saved: run "todo ${id}" for the rows that still need German. Corrections go through "review ${id}"`,
    );
  for (const [key, row] of rows) {
    if (onlyName.has(key)) {
      have.set(key, renamed(kit, have.get(key), row));
      continue;
    }
    const source_hash = hashes.get(key)!;
    const last = have.get(key);
    const texts: Texts = {
      name: row.name ?? null,
      description: row.description ?? null,
      instructions: row.instructions ?? null,
      accessibility_modifications: row.accessibility_modifications ?? null,
    };
    have.set(key, {
      key,
      ...texts,
      source_hash,
      second_pass: false,
      ...reasonsFor(
        texts,
        row.exceptions,
        last?.source_hash === source_hash ? last : undefined,
      ),
    });
  }
  saveBatch(
    where,
    id,
    mergeNotes(before?.notes ?? [], draft.notes),
    batch.keys.flatMap((key) => have.get(key) ?? []),
  );
  clearWork(where, id, ["todo", "german"]);
  return outcomeOf(where, id, `${id}: saved ${rows.size} rows.`);
}

/** Lays English and German side by side for a second agent. */
export function review(where: Paths, id: string): Outcome {
  const kit = loadKit(where);
  batchOf(kit, id);
  refuseStrays(kit, id);
  const waiting = assess(kit).rows.filter((row) => row.batch === id);
  // A name can wait for another batch, which mustn't hold up this one.
  if (waiting.some((row) => needsGerman(row) && !needsOnlyName(row)))
    return {
      ok: false,
      lines: [`${id}: some rows still need German. Run "todo ${id}" first.`],
    };
  const rows = (kit.results.get(id)?.rows ?? []).filter((r) => !r.second_pass);
  if (!rows.length)
    return { ok: true, lines: [`${id}: every row has had its second pass.`] };
  const shared = new Map(waiting.map((row) => [row.key, row.shared]));
  const file = join(paths(where).work, `${id}.review.json`);
  writeJson(file, {
    batch: id,
    rows: rows.map((row) => ({
      key: row.key,
      context: context(kit.english.get(row.key)!),
      english: english(kit.english.get(row.key)!),
      german: german(row),
      ...(shared.get(row.key) && { sharedName: shared.get(row.key) }),
      ...(row.exceptions && { exceptions: row.exceptions }),
    })),
  });
  return {
    ok: true,
    lines: [
      `${id}: ${rows.length} rows to compare in ${file}`,
      `Write them to ${join(paths(where).work, `${id}.reviewed.json`)}, then run "save-review ${id}".`,
    ],
  };
}

/**
 * Takes in the second pass. Every row must be answered, with `"ok": true` or
 * with the fields that change, so none can be skipped without it showing.
 */
export function saveReview(where: Paths, id: string): Outcome {
  const kit = loadKit(where);
  batchOf(kit, id);
  const before = kit.results.get(id);
  const waiting = new Map(
    (before?.rows ?? []).filter((r) => !r.second_pass).map((r) => [r.key, r]),
  );
  const handed = join(paths(where).work, `${id}.review.json`);
  if (!before || !existsSync(handed))
    throw new KitError(`run "review ${id}" first`);
  // A row translated again after it was handed out was never compared.
  const compared = new Map(
    (readJson(handed) as { rows: { key: string; german: unknown }[] }).rows.map(
      (row) => [row.key, JSON.stringify(row.german)],
    ),
  );
  for (const [key, row] of waiting)
    if (compared.get(key) !== JSON.stringify(german(row)))
      throw new KitError(
        `"${key}" has changed since: run "review ${id}" again`,
      );
  const draft = readDraft(join(paths(where).work, `${id}.reviewed.json`));
  const answers = draftRows(
    draft.rows.map((raw) => {
      const row = parseRow(raw, id, ["ok"]);
      const changes = Object.keys(row).length > 1;
      const ok = (raw as { ok?: unknown }).ok === true;
      if (ok === changes)
        throw new KitError(
          `"${row.key}" needs either "ok": true or the fields to change`,
        );
      return row;
    }),
    waiting,
    id,
  );
  const skipped = [...waiting.keys()].filter((key) => !answers.has(key));
  if (skipped.length)
    throw new KitError(
      `no answer for: ${skipped.map((key) => `"${key}"`).join(", ")}`,
    );
  saveBatch(
    where,
    id,
    mergeNotes(before.notes, draft.notes),
    before.rows.map((row) => {
      const answer = answers.get(row.key);
      if (!answer) return row;
      const { exceptions: _, ...last } = row;
      const { exceptions: given, ...changes } = answer;
      const next = { ...last, ...changes, second_pass: true };
      return { ...next, ...reasonsFor(next, given, row) };
    }),
  );
  clearWork(where, id, ["review", "reviewed"]);
  const changed = [...answers.values()].filter(
    (row) => Object.keys(row).length > 1,
  ).length;
  return outcomeOf(
    where,
    id,
    `${id}: compared ${answers.size} rows, corrected ${changed}.`,
  );
}

function clashLines(report: Report): string[] {
  return report.clashes.map(
    (clash) =>
      `  "${clash.german}": ${clash.keys.map((k) => `"${k}"`).join(" and ")}${clash.sameExercise ? " (listed twice in English)" : ""}`,
  );
}
function unfinished(report: Report, ids: string[]): Outcome {
  const mine = report.rows.filter((r) => !ids.length || ids.includes(r.batch));
  const open = mine.filter((row) => row.state !== "done");
  const keys = new Set(mine.map((row) => row.key));
  const clashes = clashLines({
    ...report,
    clashes: report.clashes.filter((c) => c.keys.some((k) => keys.has(k))),
  });
  const lines = [
    ...report.structure,
    ...open.flatMap(describe),
    ...open
      .filter((row) => row.state !== "failed" && row.state !== "decision")
      .map((row) => `  ${row.key} · ${row.state}`),
    ...(clashes.length
      ? ["One German name for more than one exercise, for a decision:"]
      : []),
    ...clashes,
  ];
  // One reason can cover two words in a field, and still is one exception.
  const excused = mine.map(
    (row) => new Set(row.excused.map((p) => `${p.field} ${p.check}`)).size,
  );
  const total = excused.reduce((sum, count) => sum + count, 0);
  return {
    ok: !open.length && !report.structure.length,
    lines: [
      ...lines,
      `${mine.length - open.length} of ${mine.length} rows are finished. Exceptions used: ${total}, in ${excused.filter(Boolean).length} rows.`,
    ],
  };
}

/** The same rules as the merge, for some batches or for all of them. */
export function check(where: Paths, ids: string[]): Outcome {
  const kit = loadKit(where);
  for (const id of ids) batchOf(kit, id);
  return unfinished(assess(kit), ids);
}

/** Writes `exercises.de.json`, or nothing at all if any row isn't finished. */
export function merge(where: Paths): Outcome {
  const kit = loadKit(where);
  const outcome = unfinished(assess(kit), []);
  if (!outcome.ok)
    return { ok: false, lines: [...outcome.lines, "Nothing was merged."] };
  const byKey = new Map(
    [...kit.results.values()].flatMap((f) => f.rows).map((r) => [r.key, r]),
  );
  writeJson(
    paths(where).merged,
    kit.catalogue.map(({ name }) => {
      const row = byKey.get(name)!;
      return {
        key: row.key,
        ...german(row),
        source_hash: row.source_hash,
        status: "machine",
      };
    }),
  );
  return {
    ok: true,
    lines: [...outcome.lines, `Wrote ${paths(where).merged}`],
  };
}

const LABELS = {
  name: "Name",
  description: "Description",
  instructions: "Instructions",
  accessibility_modifications: "Accessibility",
} as const;

/** English and German next to each other, for Brad or a German speaker. */
export function sheet(where: Paths, name: string, ids: string[]): Outcome {
  if (!/^[a-z0-9-]+$/.test(name))
    throw new KitError("the sheet's name can only have a-z, 0-9 and -");
  if (!ids.length) throw new KitError("say which batches go on the sheet");
  const kit = loadKit(where);
  const report = assess(kit);
  const files = ids.map((id) => {
    batchOf(kit, id);
    const file = kit.results.get(id);
    if (!file) throw new KitError(`${id} has no results yet`);
    refuseStrays(kit, id);
    return file;
  });
  const cell = (value: string | null) => value?.replace(/\|/g, "\\|") ?? "";
  const notes = files.flatMap((file) => file.notes);
  const lines = [
    `# German exercises: ${ids.join(", ")}`,
    "",
    ...unfinished(report, ids).lines.map((line) =>
      line.startsWith("  ") ? `- ${line.trim()}` : `\n${line}\n`,
    ),
    "",
    ...(notes.length
      ? ["## Notes", "", ...notes.map((n) => `- **${n.en}:** ${n.note}`), ""]
      : []),
    ...files
      .flatMap((file) => file.rows)
      .flatMap((row) => {
        const source = englishTexts(kit.english.get(row.key)!);
        const excused = report.rows.find((r) => r.key === row.key)!.excused;
        return [
          `## ${row.key}`,
          "",
          "| | English | German |",
          "| --- | --- | --- |",
          ...FIELDS.filter((field) => source[field] ?? row[field]).map(
            (field) =>
              `| ${LABELS[field]} | ${cell(source[field])} | ${cell(row[field])} |`,
          ),
          "",
          ...excused.flatMap((p) => [
            `Exception (${LABELS[p.field]}, ${p.check}): ${p.message}. Reason: ${p.reason}`,
            "",
          ]),
        ];
      }),
  ];
  const file = join(paths(where).results, `${name}.md`);
  writeText(
    file,
    `${lines
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim()}\n`,
  );
  return { ok: true, lines: [`Wrote ${file}`] };
}

export const USAGE = `Usage: bun run src/translate/cli.ts <command>

  batches                  fit the batches to data/exercises.json
  status                   what each batch still needs
  todo <batch>             hand out the rows that need German
  save <batch>             take in work/<batch>.german.json and check it
  review <batch>           hand out English and German to compare
  save-review <batch>      take in work/<batch>.reviewed.json and check it
  check [batch...]         run the merge's checks without merging
  sheet <name> <batch...>  write results/<name>.md, English beside German
  merge                    write data/exercises.de.json if every row passes

Checks a row can have an exception to: ${EXCUSABLE.join(", ")}`;

export function run(where: Paths, argv: readonly string[]): Outcome {
  const [command, ...args] = argv;
  const one = () => {
    if (args.length !== 1) throw new KitError(`${command} takes one batch`);
    return args[0]!;
  };
  const none = () => {
    if (args.length) throw new KitError(`${command} takes no arguments`);
  };
  switch (command) {
    case "batches":
      none();
      return batches(where);
    case "status":
      none();
      return status(where);
    case "todo":
      return todo(where, one());
    case "save":
      return save(where, one());
    case "review":
      return review(where, one());
    case "save-review":
      return saveReview(where, one());
    case "check":
      return check(where, args);
    case "sheet":
      return sheet(where, args[0] ?? "", args.slice(1));
    case "merge":
      none();
      return merge(where);
    default:
      return { ok: false, lines: [USAGE] };
  }
}
