// Proves dark hasn't changed, and draws light. See README.md.
//
//   node tools/screens/screens.mjs [--base=origin/main] [--only=steps,country]
import { execFile, execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import { bundle, page, REPO } from "./bundle.mjs";
import { openChrome } from "./chrome.mjs";
import { colourChanges, darkLeftovers } from "./compare.mjs";

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")),
);
const base = args.base ?? "origin/main";
const only = args.only?.split(",");
const OUT = path.join(tmpdir(), "persistence-screens", path.basename(REPO));
const SIZE = { width: 402, height: 1400 };
const AT_ONCE = 4;

/** The base's source, beside this checkout's node_modules. */
function checkOutBase() {
  const commit = git("merge-base", base, "HEAD");
  const root = path.join(OUT, `base-${commit.slice(0, 12)}`);
  if (existsSync(path.join(root, "done"))) return root;
  rmSync(root, { recursive: true, force: true });
  mkdirSync(root, { recursive: true });
  const tar = execFileSync("git", ["archive", commit, "packages"], {
    cwd: REPO,
    maxBuffer: 1 << 30,
  });
  execFileSync("tar", ["-x", "-C", root], { input: tar });
  for (const name of [
    "mobile",
    "i18n",
    "form-limits",
    "subscription-catalog",
    "training-metrics",
  ]) {
    const from = path.join(REPO, "packages", name, "node_modules");
    if (existsSync(from))
      symlinkSync(from, path.join(root, "packages", name, "node_modules"));
  }
  writeFileSync(path.join(root, "done"), "");
  return root;
}

const git = (...a) =>
  execFileSync("git", a, { cwd: REPO, encoding: "utf8" }).trim();

async function build(name, root) {
  const js = path.join(OUT, `${name}.js`);
  await bundle(root, js);
  const html = path.join(OUT, `${name}.html`);
  writeFileSync(html, page(js));
  return `file://${encodeURI(html)}`;
}

/** What React Native itself would draw in dark, line by line. */
async function recordNative(name, root) {
  const out = path.join(OUT, `${name}.native.txt`);
  rmSync(out, { force: true });
  const mobile = path.join(root, "packages/mobile");
  // The base draws this checkout's scenes, with the same stand-ins for native
  // parts, not whatever it had.
  if (root !== REPO)
    for (const same of ["tools/screens", "__tests__/setup.ts"])
      cpSync(
        path.join(REPO, "packages/mobile", same),
        path.join(mobile, same),
        { recursive: true },
      );
  await promisify(execFile)(
    path.join(REPO, "packages/mobile/node_modules/.bin/jest"),
    ["tools/screens/native"],
    { cwd: mobile, env: { ...process.env, SCREENS_NATIVE_OUT: out } },
  );
  return readFileSync(out, "utf8").split("\n");
}

mkdirSync(OUT, { recursive: true });
const baseRoot = checkOutBase();
const native = Promise.all([
  recordNative("before", baseRoot),
  recordNative("after", REPO),
]);
// It's waited for below; until then a failure isn't unhandled.
native.catch(() => undefined);
const [before, after] = await Promise.all([
  build("before", baseRoot),
  build("after", REPO),
]);

const chrome = await openChrome(SIZE);
const failures = [];
try {
  const tabs = await Promise.all(
    Array.from({ length: AT_ONCE }, () => chrome.newTab()),
  );
  await tabs[0].open(`${after}?scene=language`);
  const queue = (await tabs[0].evaluate("window.__scenes")).filter(
    (n) => !only || only.some((o) => n.startsWith(o)),
  );
  if (!queue.length) throw new Error(`No scene starts with ${args.only}.`);
  const shoot = async (tab, url, scene, mode, file) => {
    await tab.open(`${url}?scene=${scene}&mode=${mode}`);
    const png = await tab.screenshot();
    writeFileSync(path.join(OUT, `${scene}.${file}.png`), png);
    return {
      png,
      colours: await tab.evaluate("window.__colours()"),
      wrongInLight: await tab.evaluate("window.__wrongInLight"),
    };
  };
  const work = async (tab) => {
    for (let scene = queue.shift(); scene; scene = queue.shift()) {
      let was, is, same, changed;
      // Chrome now and then tears a picture. A real change shows every time.
      for (let go = 0; go < 3 && !same; go++) {
        was = await shoot(tab, before, scene, "dark", "before");
        is = await shoot(tab, after, scene, "dark", "after");
        changed = colourChanges(was.colours, is.colours);
        same = was.png.equals(is.png);
        if (changed.length) break;
      }
      const ok = same && changed.length === 0;
      if (!ok) failures.push(scene);
      const light = await shoot(tab, after, scene, "light", "light");
      const left = darkLeftovers(light.colours, light.wrongInLight);
      console.log(
        `${ok ? "same   " : "CHANGED"} ${scene}: ${is.colours.length} elements, pixels ${same ? "identical" : "differ"}, ${left.length} still dark in light`,
      );
      for (const line of changed.slice(0, 20)) console.log(`    ${line}`);
      if (args.leftovers !== undefined)
        for (const line of left) console.log(`    still dark: ${line}`);
    }
  };
  await Promise.all(tabs.map(work));
} finally {
  chrome.close();
}
const [was, is] = await native;
const lines = is.flatMap((line, i) => (line === was[i] ? [] : [i]));
if (lines.length || was.length !== is.length) {
  failures.push("React Native's styles");
  for (const i of lines.slice(0, 20))
    console.log(`    was ${was[i]}\n    is  ${is[i]}`);
} else console.log(`same    React Native: ${is.length} lines of styles`);

console.log(`\nPictures: ${OUT}`);
if (failures.length) {
  console.error(`Dark changed on: ${failures.join(", ")}`);
  process.exitCode = 1;
}
