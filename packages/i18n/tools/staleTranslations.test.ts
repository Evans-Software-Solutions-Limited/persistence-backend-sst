import { describe, expect, it } from "vitest";
import { OTHER_LANGUAGES } from "../src/languages";
import {
  type Snapshot,
  staleMessages,
  staleTranslations,
} from "./staleTranslations";

type Texts = Record<string, string>;
type Commit = {
  agreed?: Record<string, Record<string, string>>;
} & Record<string, Texts | Record<string, Record<string, string>> | undefined>;

/** One commit: `{ en: { "train:rest": "Rest" }, de: … }` as its files. */
function commit({ agreed, ...languages }: Commit): Snapshot {
  const files: Record<string, Record<string, unknown>> = {};
  for (const [language, texts] of Object.entries(languages))
    for (const [key, text] of Object.entries(texts ?? {})) {
      const [area, name] = key.split(":");
      (files[`catalogues/${language}/${area}.json`] ??= {})[name] = text;
    }
  if (agreed) files["agreed-translations/train.json"] = agreed;
  return {
    files: Object.keys(files),
    read: (file) => JSON.stringify(files[file]),
  };
}
const check = (
  before: Commit,
  after: Commit,
  languages: readonly string[] = OTHER_LANGUAGES,
) => staleTranslations(commit(before), commit(after), languages);

const KEY = "train:rest";
const REWORDED = "Take a rest";
const old = { en: { [KEY]: "Rest" }, de: { [KEY]: "Pause" } };
const enOnly = { ...old, en: { [KEY]: REWORDED } };
const both = { ...enOnly, de: { [KEY]: "Mach Pause" } };
const stale = (...languages: string[]) => [
  {
    key: KEY,
    english: REWORDED,
    languages: languages.map((language) => ({ language })),
  },
];

describe("reworded English", () => {
  it("fails with the old German, and names the key and the new English", () => {
    expect(check(old, enOnly)).toEqual(stale("de"));
  });

  it("passes when the German changes too", () => {
    expect(check(old, both)).toEqual([]);
  });

  it("passes when only the German changes, or nothing does", () => {
    expect(check(old, { ...old, de: both.de })).toEqual([]);
    expect(check(old, old)).toEqual([]);
  });

  it("checks every language it is given", () => {
    const tlh = { [KEY]: "yIleS" };
    const languages = ["de", "tlh"];
    expect(check({ ...old, tlh }, { ...both, tlh }, languages)).toEqual(
      stale("tlh"),
    );
    expect(check({ ...old, tlh }, { ...enOnly, tlh }, languages)).toEqual(
      stale("de", "tlh"),
    );
  });

  it("passes a language that is new in the same change", () => {
    const pl = { [KEY]: "Odpocznij" };
    expect(check(old, { ...both, pl }, ["de", "pl"])).toEqual([]);
  });

  it("names a file that isn't valid JSON", () => {
    const broken = { files: ["catalogues/en/train.json"], read: () => "{" };
    expect(() => staleTranslations(commit(old), broken, ["de"])).toThrow(
      "catalogues/en/train.json",
    );
  });
});

describe("a recorded reason", () => {
  const agreed = { [KEY]: { english: REWORDED, de: "PER-1: still right." } };

  it("passes, for the languages it names", () => {
    expect(check(old, { ...enOnly, agreed })).toEqual([]);
    const tlh = { [KEY]: "yIleS" };
    expect(
      check({ ...old, tlh }, { ...enOnly, tlh, agreed }, ["de", "tlh"]),
    ).toEqual(stale("tlh"));
  });

  it("can't be blank, or be for other English", () => {
    const entries: Record<string, string>[] = [
      { english: REWORDED, de: " " },
      { english: "Rest now", de: "Still right." },
      { de: "Still right." },
    ];
    for (const entry of entries)
      expect(check(old, { ...enOnly, agreed: { [KEY]: entry } })).toEqual(
        stale("de"),
      );
  });

  it("is spent once merged: the same English coming back needs a new one", () => {
    const later = { en: { [KEY]: "Rest now" }, de: { [KEY]: "Ruh dich aus" } };
    const back = { ...later, en: { [KEY]: REWORDED } };
    expect(check({ ...later, agreed }, { ...back, agreed })).toEqual(
      stale("de"),
    );
    const renewed = { [KEY]: { english: REWORDED, de: "PER-2: fits too." } };
    expect(check({ ...later, agreed }, { ...back, agreed: renewed })).toEqual(
      [],
    );
  });
});

describe("counted text", () => {
  const en = { "a:n_one": "{{count}} set", "a:n_other": "{{count}} sets" };
  const reworded = { ...en, "a:n_other": "{{count}} sets done" };

  it("asks only for the form that changed", () => {
    const de = { "a:n_one": "{{count}} Satz", "a:n_other": "{{count}} Sätze" };
    expect(check({ en, de }, { en: reworded, de })).toEqual([
      {
        key: "a:n_other",
        english: "{{count}} sets done",
        languages: [{ language: "de" }],
      },
    ]);
  });

  it("holds forms English doesn't have to the English plural", () => {
    const pl = { "a:n_one": "seria", "a:n_few": "serie", "a:n_other": "serii" };
    const after = { ...pl, "a:n_other": "serii gotowe" };
    expect(check({ en, pl }, { en: reworded, pl: after }, ["pl"])).toEqual([
      {
        key: "a:n_few",
        english: "{{count}} sets done",
        languages: [{ language: "pl" }],
      },
    ]);
  });

  it("follows a text that gets plural forms", () => {
    expect(
      check(
        { en: { "a:n": "{{count}} sets" }, de: { "a:n": "{{count}} Sätze" } },
        {
          en,
          de: { "a:n_one": "{{count}} Satz", "a:n_other": "{{count}} Sätze" },
        },
      ),
    ).toEqual([]);
  });
});

describe("a text that moved", () => {
  const before = { en: { "a:old": "Rest" }, de: { "a:old": "Pause" } };
  const moved = [
    {
      key: "b:new",
      english: REWORDED,
      languages: [{ language: "de", movedFrom: "a:old" }],
    },
  ];

  it("passes with the same words, in a renamed area too", () => {
    expect(
      check(before, { en: { "b:new": "Rest" }, de: { "b:new": "Pause" } }),
    ).toEqual([]);
  });

  it("fails when only the English was reworded on the way", () => {
    const en = { "b:new": REWORDED };
    expect(check(before, { en, de: { "b:new": "Pause" } })).toEqual(moved);
    expect(check(before, { en, de: { "b:new": "Mach Pause" } })).toEqual([]);
  });

  it("follows it onto a key that was there, as in a numbered list", () => {
    expect(
      check(
        {
          en: { "a:1": "Rest", "a:2": "Go" },
          de: { "a:1": "Pause", "a:2": "Los" },
        },
        {
          en: { "a:1": "Go", "a:2": REWORDED },
          de: { "a:1": "Los", "a:2": "Pause" },
        },
      ),
    ).toEqual([
      {
        key: "a:2",
        english: REWORDED,
        languages: [{ language: "de", movedFrom: "a:1" }],
      },
    ]);
  });

  it("follows it when the old key stays, with something else in it", () => {
    expect(
      check(before, {
        en: { "a:old": "Stop", "b:new": REWORDED },
        de: { "a:old": "Stopp", "b:new": "Pause" },
      }),
    ).toEqual(moved);
  });

  it("lets one German text stand for English it already stood for", () => {
    const kept = { en: { "a:z": "Dismiss" }, de: { "a:z": "Schließen" } };
    expect(
      check(
        {
          en: { ...kept.en, "a:x": "Close" },
          de: { ...kept.de, "a:x": "Schließen" },
        },
        {
          en: { ...kept.en, "b:y": "Dismiss" },
          de: { ...kept.de, "b:y": "Schließen" },
        },
      ),
    ).toEqual([]);
  });

  it("isn't confused by a new text that shares a word with one that stayed", () => {
    const en = { "a:x": "Close" };
    const de = { "a:x": "Schließen" };
    expect(
      check(
        { en, de },
        {
          en: { ...en, "a:y": "Dismiss" },
          de: { ...de, "a:y": "Schließen" },
        },
      ),
    ).toEqual([]);
  });

  it("leaves a German correction alone when it reuses a text", () => {
    const en = { "a:x": "Break", "a:y": "Rest" };
    expect(
      check(
        { en, de: { "a:x": "Bruch", "a:y": "Pause" } },
        { en, de: { "a:x": "Pause", "a:y": "Ruhe" } },
      ),
    ).toEqual([]);
  });
});

describe("the message", () => {
  const messages = (before: Commit, after: Commit, languages = ["de"]) =>
    check(before, after, languages).flatMap(staleMessages);

  it("names the new English and every language left behind", () => {
    const tlh = { [KEY]: "yIleS" };
    expect(
      messages({ ...old, tlh }, { ...enOnly, tlh }, ["de", "tlh"]),
    ).toEqual([
      "train:rest now says “Take a rest” in English. A translation of the old English is still there in: de, tlh.",
    ]);
  });

  it("names the old key when unrelated texts share a word, and a reason is enough", () => {
    const before = {
      en: { "a:cancel": "Cancel" },
      de: { "a:cancel": "Abbrechen" },
    };
    const after = { en: { "b:stop": "Stop" }, de: { "b:stop": "Abbrechen" } };
    expect(messages(before, after)).toEqual([
      "b:stop says “Stop” in English, and its de text is the one a:cancel had. If that is right for this English, all it needs is a reason in agreed-translations.",
    ]);
    const agreed = {
      "b:stop": { english: "Stop", de: "PER-1: right for both." },
    };
    expect(messages(before, { ...after, agreed })).toEqual([]);
  });
});
