import { expect, it } from "vitest";
import { englishChanges } from "./englishChanges";

const change = (over: Partial<Parameters<typeof englishChanges>[0]>) =>
  englishChanges({
    converted: [
      {
        path: "Sets.tsx",
        before: '<T title="Your sets">{n} set{n === 1 ? "" : "s"}</T>',
        after: '<T title={t("title")}>{t("sets", { count: n })}</T>',
      },
    ],
    catalogueBefore: { "common:ok": "OK" },
    catalogueAfter: {
      "common:ok": "OK",
      "train:title": "Your sets",
      "train:sets_one": "{{count}} set",
      "train:sets_other": "{{count}} sets",
    },
    agreed: new Set(),
    ...over,
  });

it("passes when the words only moved", () => {
  expect(change({})).toEqual([]);
});

it("reports copy that was lost and English that is new", () => {
  const catalogueAfter = {
    "common:ok": "OK",
    "train:title": "My sets",
    "train:sets_one": "{{count}} set",
    "train:sets_other": "{{count}} sets",
  };
  expect(change({ catalogueAfter })).toEqual([
    {
      text: "Your sets",
      problem: "was in Sets.tsx, and isn't in the English catalogue",
    },
    {
      text: "My sets",
      problem: "is new English at train:title, and wasn't in a converted file",
    },
  ]);
  expect(
    change({ catalogueAfter, agreed: new Set(["Your sets", "My sets"]) }),
  ).toEqual([]);
});

it("reports a message reworded in the catalogue later", () => {
  expect(
    change({
      converted: [],
      catalogueBefore: { "common:ok": "OK" },
      catalogueAfter: { "common:ok": "Okay" },
    }).map((c) => c.text),
  ).toEqual(["Okay"]);
});

it("accepts copy still written in the file", () => {
  expect(
    change({
      converted: [
        {
          path: "Brand.tsx",
          before: '<T label="Persistence" />',
          after: 'const NAME = "Persistence"; <T label={NAME} />',
        },
      ],
      catalogueAfter: { "common:ok": "OK" },
    }),
  ).toEqual([]);
});

it("accepts copy that came from a source file, and doesn't check what it kept", () => {
  const catalogueAfter = {
    "common:ok": "OK",
    "notifications:left": "{{name}} left your coaching",
  };
  const sources = [
    {
      path: "left.ts",
      before:
        'const a = `${name} left your coaching`; const b = { title: "Never moved" };',
    },
  ];
  expect(change({ converted: [], sources, catalogueAfter })).toEqual([]);
  expect(change({ converted: [], catalogueAfter })).toHaveLength(1);
});
