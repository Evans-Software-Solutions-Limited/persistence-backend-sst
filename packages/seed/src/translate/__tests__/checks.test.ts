import { describe, expect, it } from "vitest";
import { checkRow, findClashes, isExcusable, type Check } from "../checks";
import { englishTexts, type Texts } from "../source";
import { catalogue, english, glossary, GOOD } from "./fixtures";

const texts = (over: Partial<Texts>): Texts => ({
  name: "Plank",
  description: null,
  instructions: null,
  accessibility_modifications: null,
  ...over,
});
/** Checks one sentence as if it were an exercise's instructions. */
const instructions = (en: string, de: string) =>
  checkRow(texts({ instructions: en }), texts({ instructions: de }), glossary);
const names = (en: string, de: string) =>
  checkRow(texts({ name: en }), texts({ name: de }), glossary);
const checks = (problems: { check: Check }[]) => problems.map((p) => p.check);

describe("a good translation", () => {
  it.each(Object.keys(GOOD))("passes: %s", (name) => {
    expect(
      checkRow(englishTexts(english(name)), GOOD[name]!, glossary),
    ).toEqual([]);
  });

  it.each([
    ["Hold for 20-30 seconds.", "Halte 20 bis 30 Sekunden."],
    ["Do 8-12 or more reps.", "Mach 8–12 oder mehr Wiederholungen."],
    [
      "Do 30 total reps or sets.",
      "Mach insgesamt 30 Wiederholungen oder Sätze.",
    ],
    ["Lean back 1.5 inches.", "Lehn dich 1,5 Zoll zurück."],
    ["Bend it to a 90-degree angle.", "Beug es auf 90° im rechten Winkel."],
    ["Rest 10 seconds between sets.", "Mach 10 Sekunden Pause pro Satz."],
    ['Cross it into a "4" shape.', "Kreuz es zu einer „4“ übereinander."],
    ["Works the posterior chain.", "Trainiert die Rückseite des Körpers."],
  ])("allows natural German: %s", (en, de) => {
    expect(instructions(en, de)).toEqual([]);
  });
});

describe("blank fields", () => {
  it("fails a field the English has and the German lacks", () => {
    expect(
      checkRow(texts({ description: "A core hold." }), texts({}), glossary),
    ).toMatchObject([{ check: "empty", field: "description" }]);
  });

  it("fails German where the English is blank", () => {
    expect(
      checkRow(
        texts({}),
        texts({ instructions: "Halte die Position." }),
        glossary,
      ),
    ).toMatchObject([{ check: "added", field: "instructions" }]);
  });
});

describe("numbers", () => {
  it.each([
    ["a changed number", "Hold for 30 seconds.", "Halte 20 Sekunden lang."],
    ["a dropped number", "Bend to 90 degrees.", "Beug im rechten Winkel."],
    ["an added number", "Repeat a few times.", "Wiederhol das 10 Mal gleich."],
    ["a lost plus", "Do 12+ reps here.", "Mach hier 12 Wiederholungen."],
    ["a range back to front", "Do 8-12 reps.", "Mach 12–8 Wiederholungen."],
    ["a split range", "Do 8-12 reps.", "Mach 8 oder auch 12 Wiederholungen."],
    ["an English decimal", "Lean 1.5 inches.", "Lehn dich 1.5 Zoll vor."],
  ])("fails %s", (_, en, de) => {
    expect(checks(instructions(en, de))).toContain("numbers");
  });

  it.each([
    ["seconds", "Hold for 30 seconds.", "Halte das 30 Minuten lang."],
    ["reps", "Do 8-12 slow reps.", "Mach 8–12 Sekunden lang weiter."],
    ["inches", "Lift it 6 inches.", "Heb es 6 Zentimeter hoch."],
  ])("fails a number that loses its %s", (_, en, de) => {
    expect(checks(instructions(en, de))).toEqual(["units"]);
  });
});

describe("left and right", () => {
  it("fails a swapped side, both for what is lost and what is new", () => {
    expect(
      instructions("Lift your left leg.", "Heb das rechte Bein hoch."),
    ).toMatchObject([
      { check: "side", message: expect.stringContaining('no "links"') },
      { check: "side", message: expect.stringContaining('says "rechts"') },
    ]);
  });

  it("fails a lost side in a name", () => {
    expect(
      checks(names("Holman Left Reverse Lunge", "Holman Ausfallschritt")),
    ).toEqual(["side"]);
  });
});

describe("glossary", () => {
  it("fails lost equipment in the text and in the name", () => {
    expect(
      checks(instructions("Hold a dumbbell.", "Halte ein Gewicht.")),
    ).toEqual(["equipment"]);
    expect(checks(names("Barbell Squat", "Kniebeuge"))).toEqual(["equipment"]);
  });

  it("fails equipment that was swapped", () => {
    expect(
      checks(instructions("Hold a kettlebell.", "Halte eine Kurzhantel.")),
    ).toEqual(["equipment"]);
  });

  it("fails a movement that isn't the agreed term", () => {
    expect(names("Barbell Deadlift", "Totes Heben mit Langhantel")).toEqual([
      {
        check: "term",
        field: "name",
        message: '"deadlift" is missing. The glossary says "Kreuzheben"',
      },
    ]);
  });

  it("wants Bankdrücken for a bench press, and no Bank with it", () => {
    expect(names("Bench Press", "Bankdrücken")).toEqual([]);
    expect(checks(names("Bench Press", "Drücken"))).toEqual(["term"]);
  });

  it("reads the longest term, so a split squat needs no Kniebeuge", () => {
    expect(names("Split Squat", "Split Squat")).toEqual([]);
  });

  it("fails a series or person's name that was dropped or translated", () => {
    expect(checks(names("MetaBurn Burpee", "Stoffwechsel-Burpee"))).toEqual([
      "kept-name",
    ]);
  });
});

describe("terms that depend on the rest of the name", () => {
  it("wants Obergriff for a reverse-grip curl and Untergriff for the rest", () => {
    const curl = "Reverse Grip Curl";
    expect(names(curl, "Curl im Obergriff")).toEqual([]);
    expect(names(curl, "Curl im Untergriff")).toMatchObject([
      { check: "term", message: expect.stringContaining('"Obergriff"') },
    ]);
    const row = "Reverse-Grip Bent Over Row";
    expect(names(row, "Rudern vorgebeugt im Untergriff")).toEqual([]);
    expect(names(row, "Rudern vorgebeugt im Obergriff")).toMatchObject([
      { check: "term", message: expect.stringContaining('"Untergriff"') },
    ]);
  });

  it("asks every reverse-grip exercise for the grip its own English describes", () => {
    const reverse = catalogue.filter((row) =>
      /reverse[- ]grip/i.test(row.name),
    );
    const asked = (name: string) =>
      names(name, "x")
        .map((p) => p.message.match(/says "(Obergriff|Untergriff)"/)?.[1])
        .filter(Boolean);
    const described = reverse.flatMap((row) => {
      const text = `${row.description} ${row.instructions}`;
      const under = /underhand/i.test(text);
      const over = /overhand|palms? (facing )?down/i.test(text);
      // Some mention both, to compare the grip with the usual one, or neither.
      return under === over
        ? []
        : [{ name: row.name, grip: under ? "Untergriff" : "Obergriff" }];
    });
    expect(new Set(described.map((row) => row.grip)).size).toBe(2);
    expect(described.map(({ name }) => ({ name, grip: asked(name) }))).toEqual(
      described.map(({ name, grip }) => ({ name, grip: [grip] })),
    );
  });

  it.each(["Straight-Arm Pulldown", "Straight-Arm Rope Pull-Down"])(
    "wants Latziehen mit gestreckten Armen, never Überzug: %s",
    (name) => {
      const rope = name.includes("Rope") ? " mit Seil" : "";
      expect(names(name, `Latziehen mit gestreckten Armen${rope}`)).toEqual([]);
      expect(
        checks(names(name, `Überzug mit gestreckten Armen${rope}`)),
      ).toEqual(["term"]);
      expect(checks(names(name, `Latziehen${rope}`))).toEqual(["term"]);
    },
  );

  it("leaves other pulldowns and pull-overs as they were", () => {
    expect(names("Lat Pulldown", "Latzug")).toEqual([]);
    expect(names("Dumbbell Pullover", "Überzug mit Kurzhantel")).toEqual([]);
    expect(
      checks(names("Dumbbell Pullover", "Latziehen mit Kurzhantel")),
    ).toEqual(["term"]);
  });
});

describe("spelling", () => {
  it.each(["Halte den Ellenbogen still.", "Mach ruhig Ellenbogenkreisen."])(
    "fails the form we don't use, in compounds too: %s",
    (de) => {
      expect(instructions("Keep your elbow still.", de)).toContainEqual({
        check: "spelling",
        field: "instructions",
        message: 'write "Ellbogen", not "Ellenbogen"',
      });
    },
  );

  it("takes the agreed form, and has no exceptions", () => {
    expect(
      instructions("Keep your elbow still.", "Halte den Ellbogen still."),
    ).toEqual([]);
    expect(isExcusable("spelling")).toBe(false);
    expect(isExcusable("shared-name")).toBe(false);
  });
});

describe("language", () => {
  it("fails text that is still the English", () => {
    const text = "Hold and breathe, going slow.";
    expect(checks(instructions(text, text))).toEqual(["english"]);
  });

  it("fails a half-translated sentence", () => {
    expect(
      checks(
        instructions(
          "Breathe in and hold with a flat back.",
          "Atme ein and hold with geradem Rücken.",
        ),
      ),
    ).toEqual(["english"]);
  });

  it("fails an English gym word that has agreed German", () => {
    expect(
      checks(names("Seated Biceps Curl", "Seated Bizepscurl im Sitzen")),
    ).toEqual(["english"]);
  });

  it("fails the formal you but not a sentence that starts with sie", () => {
    expect(
      checks(instructions("Hold your position.", "Halten Sie die Position.")),
    ).toEqual(["formal"]);
    expect(
      instructions("It builds balance fast.", "Sie schult dein Gleichgewicht."),
    ).toEqual([]);
  });
});

describe("length", () => {
  it("fails text that lost a sentence or gained several", () => {
    const en =
      "Hold the position and breathe. Then relax and start over again.";
    expect(checks(instructions(en, "Halte die Position."))).toEqual(["length"]);
    expect(
      checks(instructions("Hold still.", "Halte still. ".repeat(6))),
    ).toEqual(["length"]);
  });

  it("fails a name too long for a list", () => {
    expect(
      checks(
        names("Burpee", `Burpee ${"mit viel zu langem Zusatz ".repeat(3)}`),
      ),
    ).toEqual(["length"]);
  });
});

describe("one German name for two exercises", () => {
  const rows = [
    { key: "Goblet Squat", name: "Goblet Squat" },
    { key: "Cup Squat", name: "Goblet-squat" },
    { key: "Glute Ham Raise", name: "GHR" },
    { key: "Glute-Ham Raise", name: "GHR" },
    { key: "Burpee", name: "Burpee" },
    { key: "Not done", name: null },
    { key: "Not done either", name: null },
  ];

  it("lists each clash and says if the English lists one exercise twice", () => {
    expect(findClashes(rows, [])).toEqual([
      {
        german: "Goblet Squat",
        keys: ["Goblet Squat", "Cup Squat"],
        sameExercise: false,
      },
      {
        german: "GHR",
        keys: ["Glute Ham Raise", "Glute-Ham Raise"],
        sameExercise: true,
      },
    ]);
  });

  it("leaves out names Brad has agreed to share, and only those", () => {
    expect(
      findClashes(rows, [["Glute Ham Raise", "Glute-Ham Raise"]]).map(
        (c) => c.german,
      ),
    ).toEqual(["Goblet Squat"]);
    expect(findClashes(rows, [["Goblet Squat", "Burpee"]])).toHaveLength(2);
  });
});

describe("the glossary's list of English words", () => {
  const found = (field: "name" | "description", de: string) =>
    checkRow(
      { ...blank, [field]: "Hold this one position." },
      { ...blank, [field]: de },
      glossary,
    )
      .filter((problem) => problem.check === "english")
      .map((problem) => problem.message);
  const blank = {
    name: null,
    description: null,
    instructions: null,
    accessibility_modifications: null,
  };

  it.each([
    "Halte die Position des Arms.",
    "Fülle die Lunge mit Luft.",
    "Ich handle ruhig.",
    "Schuhe mit mehr Grip helfen.",
    "Das Knie bewegt sich nach lateral.",
    "Fahr mit dem Lift.",
    "Halte den Stretch.",
    "Ein Wall aus Matten.",
  ])("takes real German: %s", (de) => {
    expect(found("description", de)).toEqual([]);
  });

  it("allows every term the glossary itself asks for", () => {
    const terms = [
      ...glossary.equipment,
      ...glossary.movements,
      ...glossary.modifiers,
      ...glossary.muscles,
      ...glossary.phrases,
    ];
    expect(terms.flatMap((term) => found("name", term.de))).toEqual([]);
    expect(found("name", "Renegade Row mit Kurzhanteln")).toEqual([]);
  });

  it("still finds those words elsewhere", () => {
    expect(found("name", "Row am Kabelzug")).toEqual([
      "English words left in: row",
    ]);
    expect(found("description", "Halte die arms und legs still.")).toEqual([
      "English words left in: legs",
    ]);
  });
});
