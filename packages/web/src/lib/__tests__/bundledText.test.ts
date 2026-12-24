import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { bundledTextProblems } from "@persistence/i18n/bundled-text";
import { type Plugin, build } from "vite";
import { expect, it } from "vitest";

const src = path.resolve(import.meta.dirname, "../..");
const i18n = path.resolve(src, "../../i18n");

async function built(...plugins: Plugin[]) {
  const result = await build({
    configFile: false,
    root: src,
    logLevel: "silent",
    plugins,
    build: {
      write: false,
      modulePreload: false,
      rolldownOptions: {
        input: path.join(import.meta.dirname, "fixtures/textEntry.ts"),
      },
    },
  });
  if (!("output" in result)) throw new Error("expected one build");
  return result.output.filter((file) => file.type === "chunk");
}
type Built = Awaited<ReturnType<typeof built>>;
const isLanguage = (chunk: Built[number]) =>
  chunk.moduleIds.some((id) => id.includes("/i18n/src/text/"));
const english = (chunks: Built) => chunks.filter((c) => !isLanguage(c));
const size = (chunks: Built) =>
  chunks.reduce((sum, chunk) => sum + Buffer.byteLength(chunk.code), 0);

const words = (language: string, area: string): string[] => {
  const texts = (value: unknown): string[] =>
    typeof value === "string"
      ? [value]
      : Object.values(value as object).flatMap(texts);
  return texts(
    JSON.parse(
      readFileSync(`${i18n}/catalogues/${language}/${area}.json`, "utf8"),
    ),
  );
};

/** A made-up language with a lot of text, added where a real one would be. */
const LONG = "Zzyzx ".repeat(20_000);
const anotherLanguage: Plugin = {
  name: "another-language",
  enforce: "pre",
  resolveId: (id) => {
    const [, app] = /^\.\/text\/(\w+)\.xx$/.exec(id) ?? [];
    return app && `${i18n}/src/text/${app}.xx.ts`;
  },
  load: (id) =>
    id.endsWith(".xx.ts")
      ? `export const common = { close: ${JSON.stringify(id + LONG)} };`
      : null,
  transform(code, id) {
    const add = (from: string, to: string) => {
      if (!code.includes(from)) throw new Error(`${id} has no ${from}`);
      return code.replace(from, to);
    };
    if (id.endsWith("i18n/src/languages.ts"))
      return add('["en", "de"]', '["en", "de", "xx"]');
    const [, app] = /i18n\/src\/(web|webCoach)\.ts$/.exec(id) ?? [];
    return app
      ? add("de: () =>", `xx: () => import("./text/${app}.xx"),\n  de: () =>`)
      : null;
  },
};

it("an English page brings no German, and only its own areas", async () => {
  const chunks = await built();
  expect(bundledTextProblems(chunks)).toEqual([]);
  const code = english(chunks)
    .map((chunk) => chunk.code)
    .join("\n");
  const german = chunks
    .filter(isLanguage)
    .map((chunk) => chunk.code)
    .join("\n");
  // A German word can be part of an English text: "Training" is in the goal
  // "Marathon Training".
  const allEnglish = [
    "common",
    "marketing",
    "webCoach",
    "webCoachTools",
    "errors",
    "reference",
  ].flatMap((area) => words("en", area));
  const onlyGerman = ["common", "webCoach"].flatMap((area) =>
    // Short words could be part of the code.
    words("de", area).filter(
      (w) => w.length > 7 && !allEnglish.some((text) => text.includes(w)),
    ),
  );
  const found = onlyGerman.filter((text) => german.includes(text));
  expect(found.length).toBeGreaterThan(10);
  // The languages' own names are shown in every language.
  expect(found.filter((text) => code.includes(text))).toEqual([]);

  const entry = chunks.find((chunk) => chunk.isEntry)!;
  expect(entry.code).toContain(words("en", "common")[0]);
  // The public pages say some of the same things: "Get a coach plan" is in
  // their "Get a coach plan on the web".
  const site = ["common", "marketing"].flatMap((area) => words("en", area));
  const onlyCoach = words("en", "webCoach").filter(
    (w) => w.length > 15 && !site.some((text) => text.includes(w)),
  );
  expect(onlyCoach.length).toBeGreaterThan(10);
  for (const text of onlyCoach) expect(entry.code).not.toContain(text);
});

it("another language adds only its line in the list to English pages", async () => {
  const [before, after] = [await built(), await built(anotherLanguage)];
  expect(size(after) - size(before)).toBeGreaterThan(LONG.length);
  expect(english(after)).toHaveLength(english(before).length);
  expect(size(english(after)) - size(english(before))).toBeLessThan(300);
});

it("each page uses only text it brings", () => {
  const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter(
    (file) => /\.tsx?$/.test(file) && !file.includes("__tests__"),
  );
  expect(files.length).toBeGreaterThan(100);
  const coachText = /["'`](webCoach|webCoachTools|errors|reference):[a-zA-Z]/;
  const appText =
    /["'`](account|train|fuel|together|coach|coachTools|notifications):[a-zA-Z][\w.]*["'`]/;
  const wrong = files.filter((file) => {
    const code = readFileSync(path.join(src, file), "utf8").replace(
      /^\s*(\/\/|\*|\/\*).*$/gm,
      "",
    );
    return (
      appText.test(code) || (!/^coach\//.test(file) && coachText.test(code))
    );
  });
  expect(wrong).toEqual([]);
});
