/**
 * Fails on a colour that wouldn't follow light mode, unless its file is on a
 * list in ../../fixed-colours. The lists say how many each unconverted file
 * still has, and only get shorter.
 *
 *   bun run colours:check [base ref, default origin/main]
 *   bun run colours:check --write     lower the lists to what's left
 *   bun run colours:check --show src/ui/presenters/Example.tsx
 *
 * See src/ui/theme/README.md.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { type Counts, type SameInBoth, listProblems } from "./compareLists";
import { findFixedColours } from "./findFixedColours";

const mobile = path.join(import.meta.dirname, "../..");
const LISTS = "fixed-colours";
const SAME = "same-in-both.json";
const args = process.argv.slice(2);

const read = (file: string) => readFileSync(path.join(mobile, file), "utf8");
/** Where the colours themselves are written down. */
const THEME = new Set(
  [
    "ColourMode.tsx",
    "ThemeProvider.tsx",
    "colours.ts",
    "index.ts",
    "palette.ts",
    "themes.ts",
    "tint.ts",
    "tokens.ts",
  ].map((file) => `src/ui/theme/${file}`),
);
const isSource = (file: string) =>
  /\.tsx?$/.test(file) &&
  !/(^|\/)__tests__\/|\.test\.|\.d\.ts$/.test(file) &&
  !THEME.has(file);
const sources = ["src", "app"].flatMap((folder) =>
  readdirSync(path.join(mobile, folder), { recursive: true })
    .map((file) => path.posix.join(folder, String(file)))
    .filter(isSource),
);

if (args[0] === "--show") {
  for (const file of args.slice(1))
    for (const { line, what } of findFixedColours(read(file), file))
      console.log(`${file}:${line}  ${what}`);
  process.exit(0);
}

const found: Record<string, number> = {};
for (const file of sources) {
  const n = findFixedColours(read(file), file).length;
  if (n) found[file] = n;
}
const lists = Object.fromEntries(
  readdirSync(path.join(mobile, LISTS))
    .filter((name) => name.endsWith(".json") && name !== SAME)
    .map((name) => [name, JSON.parse(read(`${LISTS}/${name}`)) as Counts]),
);
const sameInBoth = JSON.parse(read(`${LISTS}/${SAME}`)) as SameInBoth;

if (args[0] === "--write") {
  for (const [name, list] of Object.entries(lists)) {
    const lowered = Object.fromEntries(
      Object.entries(list)
        .map(([file, n]) => [file, Math.min(n, found[file] ?? 0)] as const)
        .filter(([, n]) => n > 0),
    );
    lists[name] = lowered;
    writeFileSync(
      path.join(mobile, LISTS, name),
      `${JSON.stringify(lowered, null, 2)}\n`,
    );
  }
}

const git = (...rest: string[]) =>
  execFileSync("git", rest, {
    cwd: mobile,
    encoding: "utf8",
    maxBuffer: 1 << 28,
  });
const base = args.find((arg) => !arg.startsWith("--")) ?? "origin/main";
// Fails here, not as "nothing changed", when the ref isn't in the checkout.
const mergeBase = git("merge-base", base, "HEAD").trim();
const baseFiles = new Set(
  git("ls-tree", "-r", "--name-only", mergeBase, ".").split("\n"),
);
/** New paths of files that only moved: they aren't new. */
const moved = new Set(
  git(
    "diff",
    "--relative",
    "--find-renames=50%",
    "--name-status",
    "--diff-filter=R",
    mergeBase,
  )
    .split("\n")
    .map((line) => line.split("\t")[2]),
);
const then = (file: string) =>
  JSON.parse(git("show", `${mergeBase}:./${file}`)) as Counts;
const listsThen = [...baseFiles].filter(
  (file) => file.startsWith(`${LISTS}/`) && !file.endsWith(SAME),
);

const problems = [
  ...Object.keys(sameInBoth)
    .filter((file) => !existsSync(path.join(mobile, file)))
    .map((file) => `${file} is in same-in-both.json, and isn't there.`),
  ...listProblems({
    now: lists,
    before: listsThen.length
      ? Object.fromEntries(listsThen.map((file) => [file, then(file)]))
      : null,
    found,
    sameInBoth,
    sameInBothBefore: baseFiles.has(`${LISTS}/${SAME}`)
      ? (then(`${LISTS}/${SAME}`) as unknown as SameInBoth)
      : null,
    wasThere: (file) => baseFiles.has(file) || moved.has(file),
  }),
];
for (const problem of problems) console.error(problem);
if (problems.length) {
  console.error(
    "\nSee a file's fixed colours with `bun run colours:check --show <file>`, and how to change them in packages/mobile/src/ui/theme/README.md.",
  );
  process.exit(1);
}
const left = Object.values(lists).flatMap((list) => Object.values(list));
console.log(
  `No new fixed colours. ${left.reduce((a, b) => a + b, 0)} left in ${left.length} files.`,
);
