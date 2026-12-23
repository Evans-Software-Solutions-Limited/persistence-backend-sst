/**
 * Guards the reuse of unit test results between CI runs (PER-255).
 *
 * Turbo reuses a result when a task's declared inputs are unchanged. That is
 * only safe if every file a test reads is declared, and tests here do read
 * outside their own package (migrations, infra/, another package's source).
 *
 *   key    print one cache key for the selected test tasks
 *   prune  delete every tracked file that is NOT a declared input, so a test
 *          that reads an undeclared file fails now instead of being reused
 *          wrongly later. CI only: it empties the checkout.
 *
 * Usage: unit-test-inputs.mjs <key|prune> <turbo filters> -- <test args>
 *
 * A failure after `prune` that says a file is missing means: add that path to
 * the package's `inputs` in turbo.json.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, rmSync } from "node:fs";
import path from "node:path";

const [mode, ...turboArgs] = process.argv.slice(2);
if (mode !== "key" && mode !== "prune") {
  throw new Error("first argument must be `key` or `prune`");
}
if (mode === "prune" && !process.env.CI) {
  throw new Error(
    "`prune` deletes files from the checkout; it only runs in CI",
  );
}

const run = (command, args) =>
  execFileSync(command, args, {
    encoding: "utf8",
    maxBuffer: 1 << 28,
    stdio: ["ignore", "pipe", "inherit"],
  });

function plan() {
  const out = run("bunx", [
    "turbo",
    "run",
    "test:unit",
    "--dry=json",
    ...turboArgs,
  ]);
  const { tasks, globalCacheInputs } = JSON.parse(out.slice(out.indexOf("{")));
  const tests = tasks.filter((task) => task.task === "test:unit");
  if (tests.length === 0) throw new Error("no test:unit task was selected");
  const key = createHash("sha256")
    .update(
      tests
        .map((task) => `${task.taskId}:${task.hash}`)
        .sort()
        .join("\n"),
    )
    .digest("hex");
  const inputs = new Set(Object.keys(globalCacheInputs.files));
  for (const task of tasks) {
    for (const file of Object.keys(task.inputs)) {
      inputs.add(path.posix.join(task.directory, file));
    }
  }
  return { key, inputs };
}

const before = plan();

if (mode === "key") {
  console.log(before.key);
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `key=${before.key}\n`);
  }
} else {
  // turbo.json is part of every task hash, but turbo does not list it.
  before.inputs.add("turbo.json");
  const tracked = run("git", ["ls-files", "-z"]).split("\0").filter(Boolean);
  const undeclared = tracked.filter((file) => !before.inputs.has(file));
  for (const file of undeclared) rmSync(file, { force: true });
  console.log(
    `kept ${tracked.length - undeclared.length} declared inputs, removed ${undeclared.length} other files`,
  );
  if (plan().key !== before.key) {
    throw new Error("removing undeclared files changed the cache key");
  }
}
