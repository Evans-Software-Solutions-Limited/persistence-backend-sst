import { NAMESPACES } from "./areas";
import { catalogues, reviewed } from "./catalogues";
import {
  catalogueProblems,
  flatten,
  reviewStamp,
  waitingForReview,
} from "./checks";
import { OTHER_LANGUAGES } from "./languages";
import { PLURALS } from "./plurals";

describe.each(OTHER_LANGUAGES)("the shipped catalogues: %s", (language) => {
  it.each(NAMESPACES)("%s matches English", (namespace) => {
    expect(
      catalogueProblems(
        catalogues.en[namespace],
        catalogues[language][namespace],
        PLURALS[language].forms,
      ),
    ).toEqual([]);
  });

  it.each(NAMESPACES)("%s: approvals name real text", (namespace) => {
    const keys = flatten(catalogues[language][namespace]).map(([key]) => key);
    expect(keys).toEqual(
      expect.arrayContaining(Object.keys(reviewed[language][namespace])),
    );
  });
});

/**
 * Coaches are "coach" everywhere (PER-242). These may still say "trainer":
 * a job title next to physiotherapist, gym equipment, the public marketing
 * pages, and texts the database writes itself.
 */
const SAYS_TRAINER = new Set([
  "account:page.role.trainer",
  "account:page.areYouTrainer",
  "train:you.role.trainer",
  "coach:trainer.personal",
  "reference:equipment.elliptical",
  "reference:equipment.trx_suspension_trainer",
  "marketing:home.coach.kicker",
  "notifications:relationship.aiTitle",
  "notifications:relationship.aiBody",
  "notifications:relationship.personal_trainer",
  "notifications:relationship.trainer",
  // The coach mode card is being reworded with the profile menu.
  "account:mode.trainer",
]);

it.each(["en", ...OTHER_LANGUAGES] as const)(
  "calls a coach a coach: %s",
  (language) => {
    const found = NAMESPACES.flatMap((namespace) =>
      flatten(catalogues[language][namespace])
        .filter(([, text]) => /trainer/i.test(text))
        .map(([key]) => `${namespace}:${key}`),
    );
    expect(found.filter((key) => !SAYS_TRAINER.has(key))).toEqual([]);
  },
);

it.each(["en", ...OTHER_LANGUAGES] as const)(
  "names every notification switch differently: %s",
  (language) => {
    const names = Object.values(catalogues[language].account.notices.type);
    expect(names).toEqual([...new Set(names)]);
  },
);

describe("catalogueProblems", () => {
  it("passes a complete translation, whatever the placeholder order", () => {
    expect(
      catalogueProblems(
        { a: { b: "{{name}} did {{count}}" }, n_one: "x", n_other: "y" },
        { a: { b: "{{ count }} von {{name}}" }, n_one: "x", n_other: "y" },
      ),
    ).toEqual([]);
  });

  it("names every gap", () => {
    expect(
      catalogueProblems(
        {
          gone: "Gone",
          blank: "Blank",
          count: "{{count}} sets",
          plain: "No values",
          a_one: "one",
          b_other: "many",
        },
        {
          blank: " ",
          count: "{{anzahl}} Sätze",
          plain: "{{oops}}",
          a_one: "eins",
          b_other: "viele",
          extra: "Extra",
        },
      ),
    ).toEqual([
      "a_other: missing from the English",
      "b_one: missing from the English",
      "gone: not translated",
      "blank: the translation is blank",
      "count: placeholders differ (count / anzahl)",
      "plain: placeholders differ (none / oops)",
      "extra: not in the English catalogue",
    ]);
  });
});

describe("counted text in a language with other forms", () => {
  const english = { sets_one: "{{count}} set", sets_other: "{{count}} sets" };
  const polish = ["one", "few", "many", "other"];

  it("asks for each form the language has", () => {
    const all = {
      sets_one: "{{count}} seria",
      sets_few: "{{count}} serie",
      sets_many: "{{count}} serii",
      sets_other: "{{count}} serii",
    };
    expect(catalogueProblems(english, all, polish)).toEqual([]);
    expect(
      catalogueProblems(
        english,
        { sets_one: all.sets_one, sets_other: all.sets_other, sets_few: "x" },
        polish,
      ),
    ).toEqual([
      "sets_few: placeholders differ (count / none)",
      "sets_many: not translated",
    ]);
  });

  it("doesn't ask for a form the language hasn't", () => {
    expect(
      catalogueProblems(english, { sets_other: "{{count}}セット" }, ["other"]),
    ).toEqual([]);
    expect(
      catalogueProblems(english, { ...english, sets_few: "{{count}}" }, [
        "one",
        "other",
      ]),
    ).toEqual(["sets_few: not in the English catalogue"]);
  });
});

describe("waitingForReview", () => {
  const approved = { save: reviewStamp("Save", "Speichern") };

  it("clears a text only while both languages are as approved", () => {
    expect(
      waitingForReview({ save: "Save" }, { save: "Speichern" }, approved),
    ).toEqual([]);
    expect(
      waitingForReview({ save: "Save now" }, { save: "Speichern" }, approved),
    ).toEqual(["save"]);
    expect(
      waitingForReview({ save: "Save" }, { save: "Sichern" }, approved),
    ).toEqual(["save"]);
  });

  it("holds back text nobody has approved", () => {
    expect(waitingForReview({}, { a: { b: "Neu" } }, {})).toEqual(["a.b"]);
  });
});
