import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { run } from "../commands";
import { sourceHash, type CatalogueRow, type Texts } from "../source";
import { paths, readJson, writeJson, type ResultFile } from "../store";
import { english, glossary, GOOD, makeKit } from "./fixtures";

const KEYS = Object.keys(GOOD);
let data: string;
const at = () => paths({ data });
const go = (...args: string[]) => run({ data }, args);
const text = (...args: string[]) => go(...args).lines.join("\n");

type Draft = { key: string } & Partial<Texts> & Record<string, unknown>;
const draft = (key: string, over: Partial<Draft> = {}): Draft => ({
  key,
  ...(GOOD[key] ?? {}),
  ...over,
});
function write(name: string, rows: unknown[], notes?: unknown) {
  writeJson(join(at().work, name), { ...(notes ? { notes } : {}), rows });
}
/** Uses one batch of its own, so the pilot split doesn't matter here. */
function plan(...batches: [string, string[]][]) {
  writeJson(
    at().batches,
    batches.map(([id, keys]) => ({ id, keys })),
  );
}
function translate(id: string, rows: Draft[], notes?: unknown) {
  go("todo", id);
  write(`${id}.german.json`, rows, notes);
  return go("save", id);
}
function secondPass(id: string, rows: Draft[]) {
  go("review", id);
  write(`${id}.reviewed.json`, rows);
  return go("save-review", id);
}
const finish = (id: string, keys: string[]) => {
  translate(
    id,
    keys.map((key) => draft(key)),
  );
  return secondPass(
    id,
    keys.map((key) => ({ key, ok: true })),
  );
};
const result = (id: string) =>
  readJson(join(at().results, `${id}.json`)) as ResultFile;
const setCatalogue = (rows: CatalogueRow[]) => writeJson(at().catalogue, rows);

beforeEach(() => {
  data = makeKit(KEYS.map(english));
  plan(["001", KEYS.slice(0, 3)], ["002", KEYS.slice(3)]);
});
afterEach(() => rmSync(data, { recursive: true }));

describe("from start to finish", () => {
  it("hands out, checks, compares and merges every row", () => {
    expect(text("status")).toContain("001: 3 missing");
    expect(go("merge").ok).toBe(false);
    expect(go("todo", "001").ok).toBe(true);
    const handed = readJson(join(at().work, "001.todo.json")) as {
      rows: Record<string, unknown>[];
    };
    expect(handed.rows[0]).toEqual({
      key: KEYS[0],
      source_hash: sourceHash(english(KEYS[0]!)),
      english: {
        name: KEYS[0],
        description: english(KEYS[0]!).description,
        instructions: english(KEYS[0]!).instructions,
      },
      context: {
        category: "strength",
        difficulty: english(KEYS[0]!).difficultyLevel,
        primaryMuscles: english(KEYS[0]!).primaryMuscles,
        secondaryMuscles: english(KEYS[0]!).secondaryMuscles,
        equipment: english(KEYS[0]!).equipmentRequired,
      },
    });

    expect(finish("001", KEYS.slice(0, 3)).ok).toBe(true);
    expect(go("merge").ok).toBe(false);
    expect(existsSync(at().merged)).toBe(false);
    finish("002", KEYS.slice(3));
    expect(text("status")).toContain(`${KEYS.length} done`);
    expect(go("merge").ok).toBe(true);
    expect(readJson(at().merged)).toEqual(
      KEYS.map((key) => ({
        key,
        ...GOOD[key],
        source_hash: sourceHash(english(key)),
        status: "machine",
      })),
    );
    // Nothing left to hand out, and merging again changes nothing.
    const merged = readFileSync(at().merged, "utf8");
    expect(text("todo", "001")).toContain("no row needs translating");
    expect(text("review", "001")).toContain("has had its second pass");
    go("merge");
    expect(readFileSync(at().merged, "utf8")).toBe(merged);
  });

  it("won't merge a row nobody has compared", () => {
    finish("001", KEYS.slice(0, 3));
    translate(
      "002",
      KEYS.slice(3).map((key) => draft(key)),
    );
    expect(go("merge")).toMatchObject({
      ok: false,
      lines: expect.arrayContaining([
        `  ${KEYS[3]} · second-pass`,
        "Nothing was merged.",
      ]),
    });
  });
});

describe("stopping and starting again", () => {
  it("hands out only what is missing and keeps what was saved", () => {
    const saved = translate("001", [draft(KEYS[0]!)]);
    expect(saved.ok).toBe(false);
    expect(saved.lines).toContain(`  ${KEYS[1]} · missing`);
    expect(text("todo", "001")).toContain("2 rows to translate");
    translate("001", [draft(KEYS[2]!), draft(KEYS[1]!)]);
    expect(result("001").rows.map((row) => row.key)).toEqual(KEYS.slice(0, 3));
  });

  it("hands back a failed row with the reasons and the last German", () => {
    translate("001", [
      draft(KEYS[0]!),
      draft(KEYS[1]!, { name: "Seitliche Übung", instructions: "Kurz." }),
      draft(KEYS[2]!),
    ]);
    expect(text("status")).toContain("1 failed, 2 second-pass");
    go("todo", "001");
    expect(readJson(join(at().work, "001.todo.json"))).toMatchObject({
      rows: [
        {
          key: KEYS[1],
          why: [expect.stringContaining("instructions: ")],
          previous: { name: "Seitliche Übung" },
        },
      ],
    });
    expect(go("review", "001").ok).toBe(false);
  });

  it("asks again for a row only when its English has changed", () => {
    finish("001", KEYS.slice(0, 3));
    setCatalogue(
      KEYS.map(english).map((row) =>
        row.name === KEYS[1]
          ? { ...row, description: `${row.description} It is easy to learn.` }
          : { ...row, difficultyLevel: "advanced" },
      ),
    );
    expect(text("status")).toContain("001: 1 changed, 2 done");
    go("todo", "001");
    expect(readJson(join(at().work, "001.todo.json"))).toMatchObject({
      rows: [{ key: KEYS[1], why: [expect.stringContaining("has changed")] }],
    });
  });

  it("marks German as out of date if the English moved while it was written", () => {
    go("todo", "001");
    setCatalogue(
      KEYS.map(english).map((row) =>
        row.name === KEYS[0] ? { ...row, description: "Short text." } : row,
      ),
    );
    write(
      "001.german.json",
      KEYS.slice(0, 3).map((key) => draft(key)),
    );
    expect(go("save", "001").lines).toContain(`  ${KEYS[0]} · changed`);
  });

  it("keeps batches apart, so two agents can't overwrite each other", () => {
    go("todo", "001");
    go("todo", "002");
    write(
      "001.german.json",
      KEYS.slice(0, 3).map((key) => draft(key)),
    );
    write(
      "002.german.json",
      KEYS.slice(3).map((key) => draft(key)),
    );
    go("save", "002");
    go("save", "001");
    expect(result("001").rows).toHaveLength(3);
    expect(result("002").rows).toHaveLength(KEYS.length - 3);
  });

  it("fits the batches to exercises that were added and removed", () => {
    finish("001", KEYS.slice(0, 3));
    setCatalogue([
      ...KEYS.slice(1).map(english),
      { ...english("Burpee"), name: "New Burpee" },
    ]);
    expect(go("check").ok).toBe(false);
    expect(text("check")).toContain("1 exercises are in no batch");
    expect(text("batches")).toContain("Dropped 1 rows");
    expect(text("status")).toContain("003: 1 missing");
    expect(result("001").rows.map((row) => row.key)).toEqual(KEYS.slice(1, 3));
  });
});

describe("keys", () => {
  it.each([
    ["changed by a capital", [draft("side plank")], "was not handed out"],
    ["from another batch", [draft(KEYS[4]!)], "was not handed out"],
    ["repeated", [draft(KEYS[0]!), draft(KEYS[0]!)], "is there twice"],
  ])("refuses a key %s", (_, rows, message) => {
    expect(() => translate("001", rows)).toThrow(message);
    expect(existsSync(join(at().results, "001.json"))).toBe(false);
  });

  it("fails the merge on extra, repeated or misplaced rows in result files", () => {
    finish("001", KEYS.slice(0, 3));
    finish("002", KEYS.slice(3));
    const good = result("001");
    const breakWith = (extra: object) => {
      writeJson(join(at().results, "001.json"), {
        ...good,
        rows: [...good.rows, { ...good.rows[0], ...extra }],
      });
      const outcome = go("merge");
      expect(outcome.ok).toBe(false);
      return outcome.lines.join("\n");
    };
    expect(breakWith({})).toContain(`"${KEYS[0]}" is there twice`);
    expect(breakWith({ key: "No Such Lift" })).toContain(
      "no exercise is called",
    );
    expect(breakWith({ key: KEYS[4] })).toContain("belongs to another batch");
    expect(existsSync(at().merged)).toBe(false);
  });

  it("fails the merge if the split names an exercise twice", () => {
    plan(["001", KEYS], ["002", [KEYS[0]!]]);
    expect(text("merge")).toContain(`"${KEYS[0]}" is in two batches`);
  });
});

describe("exceptions", () => {
  const bad = { name: "Seitliches Brett" };
  const why = "Testing that a reason is enough";
  const odd = { name: "Brettposition", exceptions: { name: { term: why } } };
  const KEY = "Side Plank";
  const alone = () => {
    plan(["001", [KEY]]);
    setCatalogue([english(KEY)]);
  };
  const stored = () => result("001").rows[0]!.exceptions;

  it("lets a word-list check be overruled with a reason, and shows it", () => {
    plan(["001", ["Side Plank"]]);
    setCatalogue([english("Side Plank")]);
    const wrong = { name: "Brettposition" };
    expect(translate("001", [draft("Side Plank", wrong)]).ok).toBe(false);
    translate("001", [
      draft("Side Plank", {
        ...wrong,
        exceptions: { name: { term: why } },
      }),
    ]);
    secondPass("001", [{ key: "Side Plank", ok: true }]);
    expect(text("check")).toContain("Exceptions used: 1, in 1 rows.");
    expect(go("merge").ok).toBe(true);
    go("sheet", "one", "001");
    expect(readFileSync(join(at().results, "one.md"), "utf8")).toContain(
      "Exception (Name, term): ",
    );
  });

  it("excuses only the field the reason is about", () => {
    alone();
    const long = `${GOOD[KEY]!.description} `.repeat(4);
    const outcome = translate("001", [
      draft(KEY, { description: long, exceptions: { name: { length: why } } }),
    ]);
    expect(outcome.ok).toBe(false);
    expect(outcome.lines.join("\n")).toContain("description · length");
  });

  it("drops the reason when the second pass changes that German", () => {
    alone();
    translate("001", [draft(KEY, odd)]);
    const outcome = secondPass("001", [{ key: KEY, name: "Ganz anders" }]);
    expect(outcome.ok).toBe(false);
    expect(outcome.lines.join("\n")).toContain("name · term");
    expect(stored()).toBeUndefined();
  });

  it("keeps it when another field changes, and takes a new one", () => {
    alone();
    translate("001", [draft(KEY, odd)]);
    const description = `${GOOD[KEY]!.description} Gut so.`;
    expect(secondPass("001", [{ key: KEY, description }]).ok).toBe(true);
    expect(stored()).toEqual({ name: { term: why } });

    rmSync(join(at().results, "001.json"));
    translate("001", [draft(KEY, odd)]);
    const next = { name: { term: "A new reason for the new name" } };
    expect(
      secondPass("001", [{ key: KEY, name: "Ganz anders", exceptions: next }])
        .ok,
    ).toBe(true);
    expect(stored()).toEqual(next);
  });

  it("carries it over in a new draft only if German and English are the same", () => {
    alone();
    const short = { instructions: "Kurz." };
    translate("001", [draft(KEY, { ...odd, ...short })]);
    translate("001", [draft(KEY, { name: odd.name, ...short })]);
    expect(stored()).toEqual({ name: { term: why } });
    translate("001", [draft(KEY, { name: "Ganz anders", ...short })]);
    expect(stored()).toBeUndefined();

    translate("001", [draft(KEY, { ...odd, ...short })]);
    setCatalogue([{ ...english(KEY), description: "Hold it." }]);
    translate("001", [draft(KEY, { name: odd.name, ...short })]);
    expect(stored()).toBeUndefined();
  });

  it.each([
    [
      "for numbers",
      { name: { numbers: "Trust me about the number" } },
      "can't have",
    ],
    ["without a reason", { name: { term: "ok" } }, "needs a real reason"],
    ["without a field", { term: "For the whole row" }, "under their field"],
    ["that isn't an object", "term", "is not an object"],
  ])("refuses one %s", (_, exceptions, message) => {
    expect(() =>
      translate("001", [draft("Side Plank", { ...bad, exceptions })]),
    ).toThrow(message);
  });
});

describe("the second pass", () => {
  beforeEach(() => {
    translate(
      "001",
      KEYS.slice(0, 3).map((key) => draft(key)),
    );
  });
  const ok = (key: string) => ({ key, ok: true });

  it("takes corrections, leaves the other fields and checks again", () => {
    const outcome = secondPass("001", [
      { key: KEYS[0]!, name: "Frontheben einarmig am Kabelzug" },
      ok(KEYS[1]!),
      { key: KEYS[2]!, name: "Holman Hampelmann mit Gewicht" },
    ]);
    expect(outcome.ok).toBe(false);
    expect(outcome.lines[0]).toBe("001: compared 3 rows, corrected 2.");
    expect(outcome.lines.join("\n")).toContain(`${KEYS[2]} · name · side`);
    expect(result("001").rows[0]).toMatchObject({
      name: "Frontheben einarmig am Kabelzug",
      description: GOOD[KEYS[0]!]!.description,
      second_pass: true,
    });
  });

  it("can't be undone by saving the first draft again", () => {
    const first = KEYS.slice(0, 3).map((key) => draft(key));
    const fixed = "Frontheben einarmig am Kabelzug";
    // An agent that still has its files from before the second pass.
    const todo = {
      rows: KEYS.slice(0, 3).map((key) => ({
        key,
        source_hash: sourceHash(english(key)),
      })),
    };
    secondPass("001", [
      { key: KEYS[0]!, name: fixed },
      ok(KEYS[1]!),
      ok(KEYS[2]!),
    ]);
    expect(() => go("save", "001")).toThrow('run "todo 001" first');
    writeJson(join(at().work, "001.todo.json"), todo);
    write("001.german.json", first);
    expect(() => go("save", "001")).toThrow("already passes");
    expect(result("001").rows[0]).toMatchObject({
      name: fixed,
      second_pass: true,
    });
    go("todo", "001");
    expect(existsSync(join(at().work, "001.todo.json"))).toBe(false);
  });

  it("clears each work file once it has been taken in", () => {
    const there = (kind: string) =>
      existsSync(join(at().work, `001.${kind}.json`));
    expect([there("todo"), there("german")]).toEqual([false, false]);
    secondPass("001", KEYS.slice(0, 3).map(ok));
    expect([there("review"), there("reviewed")]).toEqual([false, false]);
  });

  it("refuses a row with no answer, or with both answers", () => {
    expect(() => secondPass("001", [ok(KEYS[0]!)])).toThrow("no answer for");
    expect(() => secondPass("001", [{ key: KEYS[0]! }])).toThrow(
      "needs either",
    );
    expect(() => secondPass("001", [{ ...ok(KEYS[0]!), name: "Neu" }])).toThrow(
      "needs either",
    );
    expect(result("001").rows.some((row) => row.second_pass)).toBe(false);
  });

  it("refuses answers about German that has changed since", () => {
    go("review", "001");
    write("001.reviewed.json", KEYS.slice(0, 3).map(ok));
    const file = result("001");
    file.rows[0]!.name = "Einarmiges Frontheben am Kabel";
    writeJson(join(at().results, "001.json"), file);
    expect(() => go("save-review", "001")).toThrow("has changed since");
  });

  it("asks for a new second pass once a row is translated again", () => {
    secondPass("001", KEYS.slice(0, 3).map(ok));
    setCatalogue(
      KEYS.map(english).map((row) =>
        row.name === "Side Plank" ? { ...row, category: "mobility" } : row,
      ),
    );
    expect(text("status")).toContain("001: 3 done");
    const file = result("001");
    file.rows[1]!.source_hash = "old";
    writeJson(join(at().results, "001.json"), file);
    translate("001", [draft("Side Plank")]);
    expect(text("status")).toContain("001: 1 second-pass, 2 done");
  });
});

describe("one German name for two exercises", () => {
  const twins = ["Side Plank", "Side-Plank"];
  beforeEach(() => {
    setCatalogue(twins.map((name) => ({ ...english("Side Plank"), name })));
    plan(["001", twins]);
  });
  const both = () => twins.map((key) => ({ ...GOOD["Side Plank"]!, key }));

  it("holds an exercise listed twice in English until Brad agrees", () => {
    expect(translate("001", both()).ok).toBe(true);
    secondPass(
      "001",
      twins.map((key) => ({ key, ok: true })),
    );
    const refused = text("merge");
    expect(refused).toContain('"Side Plank" and "Side-Plank"');
    expect(refused).toContain("listed twice in English");
    expect(refused).toContain("Nothing was merged.");
    writeJson(at().shared, [twins]);
    expect(go("merge").ok).toBe(true);
  });

  it("sends different exercises back to be told apart", () => {
    const keys = ["Side Plank", "Side Plank Hold"];
    setCatalogue(keys.map((name) => ({ ...english("Side Plank"), name })));
    plan(["001", [keys[0]!]], ["002", [keys[1]!]]);
    translate("001", [draft(keys[0]!)]);
    const second = translate("002", [
      { ...GOOD["Side Plank"]!, key: keys[1]! },
    ]);
    expect(second.ok).toBe(false);
    expect(second.lines.join("\n")).toContain(
      'also the German for "Side Plank"',
    );
    expect(text("status")).toContain("001: 1 failed");
  });

  it.each([
    ["an unknown exercise", [["Side Plank", "Nope"]], "no exercise called"],
    ["one name on its own", [["Side Plank"]], "list of lists"],
    ["something else", {}, "list of lists"],
  ])("refuses an agreed list with %s", (_, value, message) => {
    writeJson(at().shared, value);
    expect(() => go("status")).toThrow(message);
  });
});

describe("a glossary that changes", () => {
  it("hands out only the rows it affects and keeps the finished ones", () => {
    finish("001", KEYS.slice(0, 3));
    const before = result("001");
    writeJson(at().glossary, {
      ...glossary,
      spellings: [
        ...glossary.spellings,
        { not: "Seitstütz", use: "Side Plank" },
      ],
    });
    expect(text("status")).toContain("001: 1 failed, 2 done");
    expect(result("001")).toEqual(before);
    go("todo", "001");
    const handed = readJson(join(at().work, "001.todo.json")) as {
      rows: Record<string, unknown>[];
    };
    expect(handed.rows).toMatchObject([
      {
        key: "Side Plank",
        why: expect.arrayContaining([expect.stringContaining("Side Plank")]),
      },
    ]);
    // The text itself is wrong here, so the whole row is open.
    expect(handed.rows[0]).not.toHaveProperty("only");
  });
});

describe("a group that shares one German name", () => {
  const [A, B, C] = ["Side Plank", "Side Plank Hold", "Side Planks"] as const;
  const row = (key: string, name: string): Draft => ({
    ...GOOD["Side Plank"]!,
    key,
    name,
  });
  /** An agreed group, with each exercise finished in a batch of its own. */
  const group = (...rows: [string, string][]) => {
    setCatalogue(rows.map(([name]) => ({ ...english("Side Plank"), name })));
    plan(...rows.map(([key], i): [string, string[]] => [`00${i + 1}`, [key]]));
    writeJson(at().shared, [rows.map(([key]) => key)]);
    rows.forEach(([key, name], i) => {
      translate(`00${i + 1}`, [row(key, name)]);
      secondPass(`00${i + 1}`, [{ key, ok: true }]);
    });
  };
  const todo = (id: string) => {
    go("todo", id);
    return (
      readJson(join(at().work, `${id}.todo.json`)) as {
        rows: Record<string, unknown>[];
      }
    ).rows[0]!;
  };
  const rename = (id: string, answer: Draft) => {
    go("todo", id);
    write(`${id}.german.json`, [answer]);
    return go("save", id);
  };
  const usual = (): void =>
    group([A, "Seitlicher Plank"], [B, "Seitstütz"], [C, "Seitstütz"]);

  it("refuses the merge until the names match", () => {
    usual();
    expect(go("merge").ok).toBe(false);
    expect(text("merge")).toContain(`${A} · name · shared-name`);
    expect(existsSync(at().merged)).toBe(false);
    expect(rename("001", { key: A, name: "Seitstütz" }).ok).toBe(true);
    expect(go("merge").ok).toBe(true);
  });

  it("hands out the name with the others and the most common one", () => {
    usual();
    expect(todo("001")).toMatchObject({
      key: A,
      only: "name",
      previous: { name: "Seitlicher Plank" },
      sharedName: {
        suggested: "Seitstütz",
        others: [
          { key: B, name: "Seitstütz", batch: "002" },
          { key: C, name: "Seitstütz", batch: "003" },
        ],
      },
    });
    expect(text("todo", "001")).toContain('1 of them say "only": "name"');
  });

  it("reopens only the name: the other text and the second pass stay", () => {
    usual();
    const before = result("001").rows[0]!;
    rename("001", { key: A, name: "Seitstütz" });
    expect(result("001").rows[0]).toEqual({ ...before, name: "Seitstütz" });
    expect(before.second_pass).toBe(true);
    expect(text("status")).toContain("3 done");
  });

  it.each([
    ["changes other text", { instructions: "Kurz." }, "only the name of"],
    [
      "excuses another field",
      { exceptions: { description: { length: "Long, but it reads well" } } },
      "only the name of",
    ],
    ["has no name", { name: undefined }, 'needs a "name"'],
    ["breaks a check", { name: "Brettposition" }, "nothing was saved"],
  ])("refuses an answer that %s", (_, over, message) => {
    usual();
    const before = result("001");
    expect(() => rename("001", { key: A, name: "Seitstütz", ...over })).toThrow(
      message,
    );
    expect(result("001")).toEqual(before);
  });

  it("takes a better name, then asks the rest of the group to match it", () => {
    group([A, "Seitlicher Plank"], [B, "Seitstütz"]);
    const better = "Seitstütz halten";
    expect(rename("001", { key: A, name: better }).ok).toBe(false);
    expect(todo("002")).toMatchObject({
      only: "name",
      sharedName: { others: [{ key: A, name: better, batch: "001" }] },
    });
    expect(rename("002", { key: B, name: better }).ok).toBe(true);
    expect(go("merge").ok).toBe(true);
  });

  it("accepts a name its group has taken since it was handed out", () => {
    group([A, "Seitlicher Plank"], [B, "Seitstütz"]);
    go("todo", "002");
    rename("001", { key: A, name: "Seitstütz" });
    write("002.german.json", [{ key: B, name: "Seitstütz" }]);
    expect(go("save", "002").ok).toBe(true);
  });

  it("suggests nothing if no name passes the checks for all of them", () => {
    group(
      ["Kneeling Cable Crunch", "Crunch kniend am Kabelzug"],
      ["Cable Rope Crunch", "Crunch am Kabelzug mit Seil"],
    );
    const handed = todo("002");
    expect(handed.sharedName).toMatchObject({ suggested: null });
    expect(handed.why).toEqual([
      expect.stringContaining("None of these names passes the checks"),
    ]);
    const name = "Crunch kniend am Kabelzug mit Seil";
    rename("001", { key: "Kneeling Cable Crunch", name });
    expect(todo("002").sharedName).toMatchObject({ suggested: name });
  });

  it("doesn't hold up the second pass of a batch waiting only for a name", () => {
    group([A, "Seitlicher Plank"], [B, "Seitstütz"]);
    const file = result("001");
    file.rows[0]!.second_pass = false;
    writeJson(join(at().results, "001.json"), file);
    expect(go("review", "001").ok).toBe(true);
    expect(readJson(join(at().work, "001.review.json"))).toMatchObject({
      rows: [{ sharedName: { others: [{ key: B }] } }],
    });
  });

  it("hands out the whole row if more than the name is wrong", () => {
    usual();
    const file = result("001");
    file.rows[0]!.instructions = "Kurz.";
    writeJson(join(at().results, "001.json"), file);
    const handed = todo("001");
    expect(handed).not.toHaveProperty("only");
    expect(handed.sharedName).toMatchObject({ suggested: "Seitstütz" });
  });

  it("leaves a group alone while only one of its exercises is translated", () => {
    setCatalogue([A, B].map((name) => ({ ...english("Side Plank"), name })));
    plan(["001", [A]], ["002", [B]]);
    writeJson(at().shared, [[A, B]]);
    expect(finish("001", [A]).ok).toBe(true);
    expect(todo("002")).toMatchObject({
      key: B,
      sharedName: { suggested: "Seitstütz", others: [{ key: A }] },
    });
  });
});

describe("files that aren't right", () => {
  const save = (value: unknown) => {
    go("todo", "001");
    writeJson(join(at().work, "001.german.json"), value);
    return () => go("save", "001");
  };
  it.each([
    ["no rows", {}, 'needs "rows"'],
    ["a row without a key", { rows: [{ name: "x" }] }, 'needs a "key"'],
    [
      "an unknown property",
      { rows: [draft("Side Plank", { title: "x" })] },
      "unknown property",
    ],
    [
      "a field that isn't text",
      { rows: [{ key: "Side Plank", name: 4 }] },
      "is not text",
    ],
    [
      "notes that aren't a list",
      { notes: "x", rows: [] },
      "notes is not a list",
    ],
    [
      "half a note",
      { notes: [{ en: "x" }], rows: [] },
      'needs "en" and "note"',
    ],
  ])("refuses a draft with %s", (_, value, message) => {
    expect(save(value)).toThrow(message);
  });

  it("explains what is missing or broken", () => {
    expect(() => go("save", "001")).toThrow('run "todo 001" first');
    expect(() => go("save-review", "001")).toThrow('run "review 001" first');
    go("todo", "001");
    expect(() => go("save", "001")).toThrow("isn't there yet");
    writeFileSync(join(at().work, "001.german.json"), "{ half");
    expect(() => go("save", "001")).toThrow("can't be read");
    expect(() => go("todo", "999")).toThrow('there is no batch "999"');
  });

  it.each([
    [
      "another batch's id",
      { batch: "002", rows: [] },
      'says it is batch "002"',
    ],
    ["no rows", { batch: "001" }, 'needs "batch" and "rows"'],
    [
      "a row written by hand",
      { batch: "001", rows: [draft("Side Plank")] },
      "not by hand",
    ],
  ])("refuses a result file with %s", (_, value, message) => {
    writeJson(join(at().results, "001.json"), value);
    expect(() => go("merge")).toThrow(message);
  });
});

describe("the sheet and the command line", () => {
  it("puts English beside German with the notes", () => {
    // The same note twice is one note.
    const notes = [{ en: "half jack", note: "No common German name" }];
    translate("001", [draft(KEYS[0]!), draft(KEYS[1]!)], notes);
    translate("001", [draft(KEYS[2]!)], notes);
    expect(result("001").notes).toHaveLength(1);
    expect(go("sheet", "pilot", "001").ok).toBe(true);
    const sheet = readFileSync(join(at().results, "pilot.md"), "utf8");
    expect(sheet).toContain("- **half jack:** No common German name");
    expect(sheet).toContain("| Name | Side Plank | Seitstütz |");
    expect(() => go("sheet", "../x", "001")).toThrow("can only have");
    expect(() => go("sheet", "pilot")).toThrow("which batches");
    expect(() => go("sheet", "pilot", "002")).toThrow("no results yet");
  });

  it("says what to run when stored German has lost its English", () => {
    finish("001", KEYS.slice(0, 3));
    setCatalogue(KEYS.slice(1).map(english));
    for (const args of [
      ["sheet", "pilot", "001"],
      ["review", "001"],
    ])
      expect(() => go(...args)).toThrow(
        `001 has German for "${KEYS[0]}", which isn't in that batch any more: run "batches"`,
      );
    go("batches");
    expect(go("sheet", "pilot", "001").ok).toBe(true);
  });

  it("does the same when the row is in no batch, and keeps its German", () => {
    finish("001", KEYS.slice(0, 3));
    plan(["001", KEYS.slice(1, 3)], ["002", KEYS.slice(3)]);
    expect(() => go("sheet", "pilot", "001")).toThrow('run "batches"');
    expect(text("batches")).toContain("Moved 1 rows");
    expect(go("sheet", "pilot", "001").ok).toBe(true);
    expect(result("003").rows).toMatchObject([
      { key: KEYS[0], second_pass: true },
    ]);
    expect(text("status")).toContain("003: 1 done");
  });

  it("explains itself and refuses wrong arguments", () => {
    expect(go()).toMatchObject({ ok: false });
    expect(text("nonsense")).toContain("Usage:");
    expect(() => go("todo")).toThrow("takes one batch");
    expect(() => go("merge", "001")).toThrow("takes no arguments");
    expect(go("check", "001").ok).toBe(false);
  });

  it("runs from the command line without a database address or a key", () => {
    const cli = fileURLToPath(new URL("../cli.ts", import.meta.url));
    const out = execFileSync("bun", ["run", cli, "status"], {
      env: { PATH: process.env.PATH },
      encoding: "utf8",
    });
    expect(out).toContain("Total: ");
  });
});
