import { catalogues, NAMESPACES, reviewed } from "./catalogues";
import {
  catalogueProblems,
  flatten,
  reviewStamp,
  waitingForReview,
} from "./checks";

describe("the shipped catalogues", () => {
  it.each(NAMESPACES)("%s: German matches English", (namespace) => {
    expect(
      catalogueProblems(catalogues.en[namespace], catalogues.de[namespace]),
    ).toEqual([]);
  });

  it.each(NAMESPACES)("%s: approvals name real German text", (namespace) => {
    const keys = flatten(catalogues.de[namespace]).map(([key]) => key);
    expect(keys).toEqual(
      expect.arrayContaining(Object.keys(reviewed[namespace])),
    );
  });
});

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
      "gone: not translated",
      "blank: the translation is blank",
      "count: placeholders differ (count / anzahl)",
      "plain: placeholders differ (none / oops)",
      "a_other: missing",
      "b_one: missing",
      "extra: not in the English catalogue",
    ]);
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
