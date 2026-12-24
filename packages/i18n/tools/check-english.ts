/**
 * Fails when moving copy into the catalogue changes the English, when the
 * English changes and another language doesn't, or when a list in
 * ../unconverted names a file that isn't there.
 *
 *   bun run i18n:check-english [base ref, default origin/main]
 *
 * Wording changed on purpose goes in ../agreed-english/<area>.json with the
 * reason. A translation that is still right goes in
 * ../agreed-translations/<area>.json, with a reason for each language.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { OTHER_LANGUAGES } from "../src/languages";
import { agreedEnglish } from "./agreedEnglish";
import { englishChanges } from "./englishChanges";
import { staleTranslations, textsIn } from "./staleTranslations";

const root = path.join(import.meta.dirname, "../../..");
const base = process.argv[2] ?? "origin/main";
const git = (...args: string[]) =>
  execFileSync("git", args, {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 1 << 28,
  });
// Fails here, not as "nothing changed", when the ref isn't in the checkout.
const mergeBase = git("merge-base", base, "HEAD").trim();
const baseFiles = new Set(
  git("ls-tree", "-r", "--name-only", mergeBase, "packages/i18n").split("\n"),
);
const now = (file: string) => readFileSync(path.join(root, file), "utf8");
const then = (file: string) => git("show", `${mergeBase}:${file}`);

const LISTS = "packages/i18n/unconverted";
const isList = (file: string) =>
  file.endsWith(".json") && !file.endsWith("never.json");
const listed = readdirSync(path.join(root, LISTS))
  .filter(isList)
  .flatMap((file) => JSON.parse(now(`${LISTS}/${file}`)) as string[]);
const listedBefore = [...baseFiles]
  .filter((file) => file.startsWith(`${LISTS}/`) && isList(file))
  .flatMap((file) => JSON.parse(then(file)) as string[]);

/** Lists what is there, so an area that was renamed is still read. */
const I18N = "packages/i18n/";
const snapshot = (files: string[], read: (file: string) => string) => ({
  files: files
    .filter((file) => file.startsWith(I18N))
    .map((file) => file.slice(I18N.length)),
  read: (file: string) => read(I18N + file),
});
const before = snapshot([...baseFiles], then);
const after = snapshot(
  ["catalogues", "agreed-translations"].flatMap((folder) =>
    existsSync(path.join(root, I18N, folder))
      ? readdirSync(path.join(root, I18N, folder), { recursive: true }).map(
          (file) => path.posix.join(I18N, folder, String(file)),
        )
      : [],
  ),
  now,
);

/**
 * The server has no list of files to convert: any of its files this change
 * edits may be where the copy came from.
 */
const serverFiles = git(
  "diff",
  "--name-only",
  "--diff-filter=M",
  mergeBase,
  "--",
  "microservices/core/src",
  "scripts",
)
  .split("\n")
  .filter((file) => file.endsWith(".ts") && !file.includes("__tests__"));

const exists = (file: string) => existsSync(path.join(root, file));
const problems = [
  ...[...listed, ...Object.keys(JSON.parse(now(`${LISTS}/never.json`)))]
    .filter((file) => !exists(file))
    .map((file) => ({ text: file, problem: "is listed, and isn't there" })),
  ...listed
    .filter((file, i) => listed.indexOf(file) !== i)
    .map((file) => ({ text: file, problem: "is listed twice" })),
  ...englishChanges({
    converted: listedBefore
      .filter((file) => !listed.includes(file) && exists(file))
      .map((file) => ({ path: file, before: then(file), after: now(file) })),
    sources: serverFiles.map((path) => ({ path, before: then(path) })),
    catalogueBefore: textsIn(before, "en"),
    catalogueAfter: textsIn(after, "en"),
    agreed: agreedEnglish(path.join(root, I18N)),
  }),
];

for (const { text, problem } of problems)
  console.error(`“${text}” ${problem}.`);

const stale = staleTranslations(before, after, OTHER_LANGUAGES);
for (const { key, english, languages } of stale)
  console.error(
    `${key} now says “${english}” in English. A translation of the old English is still there in: ${languages.join(", ")}.`,
  );
if (stale.length > 0)
  console.error(
    "Change every language in the same PR. See “Changing text” in packages/i18n/README.md.",
  );

if (problems.length + stale.length > 0) process.exit(1);
console.log(
  `The English is unchanged since ${base}, or changed on purpose in every language.`,
);
