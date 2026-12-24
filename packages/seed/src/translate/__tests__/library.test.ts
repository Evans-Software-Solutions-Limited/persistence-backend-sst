import { existsSync, rmSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { run } from "../commands";
import { sourceHash, type CatalogueRow, type Texts } from "../source";
import { paths, writeJson, writeText } from "../store";
import { DATA, english, GOOD, makeKit } from "./fixtures";

/** Two spellings of one exercise, which need one German name. */
const TWINS = ["Cable Pull Through", "Cable Pull-Through"];
const KEYS = Object.keys(GOOD);
type Row = { key: string } & Texts & { source_hash: string; status: string };

let data: string;
let rows: Row[];
const row = (key: string): Row => rows.find((r) => r.key === key)!;
const check = () => {
  writeJson(paths({ data }).merged, rows);
  return run({ data }, ["check-library"]);
};
const twin = (name: string): CatalogueRow => ({
  ...english("Side Plank"),
  name,
});

beforeEach(() => {
  const catalogue = [...KEYS.map(english), ...TWINS.map(twin)];
  data = makeKit(catalogue);
  writeJson(paths({ data }).shared, [TWINS]);
  rows = catalogue.map((source) => ({
    key: source.name,
    ...(GOOD[source.name] ?? {
      ...GOOD["Side Plank"]!,
      name: "Cable Pull Through am Kabelzug",
    }),
    source_hash: sourceHash(source),
    status: "machine",
  }));
});
afterEach(() => rmSync(data, { recursive: true }));

describe("check-library", () => {
  it("passes a file with nothing wrong", () => {
    expect(check()).toEqual({ ok: true, lines: ["8 rows. No problems."] });
  });

  it("still checks every row when one has an unknown property", () => {
    Object.assign(rows[0]!, { note: "x" });
    rows[0]!.source_hash = "0".repeat(64);
    row("Side Plank").description += " Der Ellenbogen bleibt unten.";
    const { ok, lines } = check();
    expect(ok).toBe(false);
    const text = lines.join("\n");
    expect(text).toContain(`row · ${rows[0]!.key} · unknown "note"`);
    expect(text).toContain(`changed · ${rows[0]!.key} ·`);
    expect(text).toContain(`spelling · Side Plank ·`);
  });

  it.each<[string, () => void, string]>([
    [
      "a group with two names",
      () => (row(TWINS[1]!).name = "Pull Through am Kabelzug"),
      `  shared-name · one name is needed for "Cable Pull Through" (Cable Pull Through am Kabelzug), "Cable Pull-Through" (Pull Through am Kabelzug)`,
    ],
    [
      "one name for two exercises",
      () => {
        const name = "Seitstütz Cable Pull Through am Kabelzug";
        for (const key of ["Side Plank", ...TWINS]) row(key).name = name;
      },
      `  name-clash · "Seitstütz Cable Pull Through am Kabelzug" is the German for "Side Plank", "Cable Pull Through", "Cable Pull-Through"`,
    ],
    [
      "a name without its glossary term",
      () =>
        (row("Single-arm cable front raise").name =
          "Einarmiges Heben am Kabelzug"),
      `  term · Single-arm cable front raise · name: "front raise" is missing.`,
    ],
    [
      "a text without its equipment",
      () =>
        (row("Holman Left Arm Weighted Half Jack").instructions = GOOD[
          "Holman Left Arm Weighted Half Jack"
        ]!.instructions!.replaceAll("Kurzhantel", "Last")),
      `  equipment · Holman Left Arm Weighted Half Jack · instructions: "dumbbell" is missing.`,
    ],
    [
      "a spelling the library doesn't use",
      () => (row("Side Plank").description += " Der Ellenbogen bleibt unten."),
      `  spelling · Side Plank · description: write "Ellbogen", not "Ellenbogen"`,
    ],
    [
      "a blank text",
      () => (row("Side Plank").description = " "),
      `  empty · Side Plank · description: the English has text here`,
    ],
    [
      "text where the English is blank",
      () => (row("30 Day Back Barbell Rack Pull").instructions = "Heb an."),
      `  added · 30 Day Back Barbell Rack Pull · instructions: the English is blank`,
    ],
    [
      "a number that was changed",
      () =>
        (row("Dumbbell Bulgarian Split Squat").description = GOOD[
          "Dumbbell Bulgarian Split Squat"
        ]!.description!.replace("8–12", "8–15")),
      `  numbers · Dumbbell Bulgarian Split Squat · description: numbers differ.`,
    ],
    [
      "a number that lost its unit",
      () =>
        (row("Dumbbell Bulgarian Split Squat").instructions = GOOD[
          "Dumbbell Bulgarian Split Squat"
        ]!.instructions!.replace("90-Grad-Winkel", "Winkel von 90")),
      `  units · Dumbbell Bulgarian Split Squat · instructions: `,
    ],
    [
      "German for English that has changed",
      () => (row("Side Plank").source_hash = "0".repeat(64)),
      `  changed · Side Plank · the English has changed`,
    ],
    [
      "a missing hash",
      () => delete (row("Side Plank") as Partial<Row>).source_hash,
      `  row · Side Plank · the seed can't use its source_hash`,
    ],
    [
      "a status the seed doesn't know",
      () => (row("Side Plank").status = "approved"),
      `  row · Side Plank · the seed can't use its status`,
    ],
    [
      "a blank name",
      () => (row("Side Plank").name = " "),
      `  row · Side Plank · the seed can't use its name`,
    ],
    [
      "a property the file doesn't have",
      () => Object.assign(row("Side Plank"), { note: "x", exceptions: "y" }),
      `  row · Side Plank · unknown "note", "exceptions"`,
    ],
    [
      "something that isn't a row",
      () => rows.push(null as unknown as Row),
      `  row · row 9 · the seed can't use its key, name, source_hash, status`,
    ],
    [
      "an exercise that is there twice",
      () => rows.push({ ...row("Side Plank") }),
      `  key · "Side Plank" is there twice`,
    ],
    [
      "an exercise that is missing",
      () => (rows = rows.filter((r) => r.key !== "Side Plank")),
      `  key · "Side Plank" is missing`,
    ],
    [
      "an exercise the English doesn't have",
      () => rows.push({ ...row("Side Plank"), key: "Sideways Plank" }),
      `  key · no exercise is called "Sideways Plank"`,
    ],
  ])("fails %s, and only that", (_name, spoil, message) => {
    spoil();
    const { ok, lines } = check();
    expect(ok).toBe(false);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain(message);
    expect(lines[1]).toContain("Problems: 1 ");
  });

  it("fails an exercise listed twice in English that nobody has agreed on", () => {
    writeJson(paths({ data }).shared, []);
    expect(check().lines[0]).toContain("name-clash");
  });

  it("lists every problem in one go, and counts them by type", () => {
    row(TWINS[1]!).name = "Pull Through am Kabelzug";
    row("Side Plank").description += " Der Ellenbogen bleibt unten.";
    row("Side Plank").instructions += " Der Ellenbogen bleibt unten.";
    rows.push({ ...row("Holman 180 Jump") });
    const { lines } = check();
    expect(lines).toHaveLength(5);
    expect(lines.at(-1)).toBe(
      "9 rows. Problems: 1 key, 2 spelling, 1 shared-name.",
    );
  });

  describe("with an exception", () => {
    const KEY = "Single-arm cable front raise";
    const NAME = "Einarmiges Heben am Kabelzug";
    const line = (over: object = {}) =>
      JSON.stringify({
        key: KEY,
        name: NAME,
        exceptions: { name: { term: "Gyms here call it this." } },
        ...over,
      });
    const allow = (...lines: string[]) =>
      writeText(paths({ data }).exceptions, `${lines.join("\n")}\n`);

    it("accepts that German, and stops when it changes", () => {
      row(KEY).name = NAME;
      expect(check().ok).toBe(false);
      allow(line());
      expect(check().ok).toBe(true);
      row(KEY).name = `${NAME} im Stehen`;
      expect(check().lines[0]).toContain(`term · ${KEY}`);
    });

    it("covers only the check it names", () => {
      row(KEY).name = "Einarmiges Heben";
      allow(line({ name: "Einarmiges Heben" }));
      const { lines } = check();
      expect(lines).toHaveLength(2);
      expect(lines[0]).toContain(`equipment · ${KEY}`);
    });

    it.each([
      [
        "no reason",
        line({ exceptions: { name: { term: "" } } }),
        /real reason/,
      ],
      [
        "a check that has none",
        line({ exceptions: { name: { numbers: "It is right really." } } }),
        /can't have an exception/,
      ],
      ["an unknown exercise", line({ key: "Nope" }), /line 2: no exercise/],
      ["half a line", "{", /isn't one JSON object/],
    ])("refuses %s", (_name, bad, message) => {
      allow(line(), bad);
      expect(check).toThrow(message);
    });
  });

  it("says when there is no file, or it isn't a list", () => {
    expect(() => run({ data }, ["check-library"])).toThrow(/isn't there yet/);
    writeJson(paths({ data }).merged, {});
    expect(() => run({ data }, ["check-library"])).toThrow(/is not a list/);
  });
});

/** The library isn't on every branch yet. Once it is, this has to pass. */
describe.runIf(existsSync(paths({ data: DATA }).merged))(
  "data/exercises.de.json",
  () => {
    it("passes the check", () => {
      const { ok, lines } = run({ data: DATA }, ["check-library"]);
      expect(ok, lines.join("\n")).toBe(true);
    });
  },
);
