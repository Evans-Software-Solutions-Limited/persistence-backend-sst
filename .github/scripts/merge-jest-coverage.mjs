/**
 * Merges the mobile shards' coverage and applies the package's own Jest
 * `coverageThreshold` to the total (PER-255). Jest can split a run but cannot
 * merge one, and a threshold means nothing on a quarter of the tests.
 *
 * Usage: merge-jest-coverage.mjs <package dir> <reports dir> <shard count>
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const [packageDir, reportsDir, shardCount] = process.argv.slice(2);

const packageFile = path.resolve(packageDir, "package.json");
const threshold = JSON.parse(readFileSync(packageFile, "utf8")).jest
  .coverageThreshold;
const names = Object.keys(threshold);
if (names.length !== 1 || !threshold.global) {
  throw new Error("only a `global` coverageThreshold can be checked here");
}

const reports = readdirSync(reportsDir)
  .map((shard) => path.join(reportsDir, shard, "coverage-final.json"))
  .filter((file) => existsSync(file));
if (reports.length !== Number(shardCount)) {
  throw new Error(`expected ${shardCount} reports, found ${reports.length}`);
}

// The same library Jest reports with, found through Jest itself.
const { createCoverageMap } = [
  "jest",
  "@jest/core",
  "@jest/reporters",
  "istanbul-lib-coverage",
].reduce((from, name, i, chain) => {
  const require = createRequire(from);
  return i === chain.length - 1 ? require(name) : require.resolve(name);
}, packageFile);

const total = createCoverageMap({});
for (const file of reports) {
  total.merge(JSON.parse(readFileSync(file, "utf8")));
}
const summary = total.getCoverageSummary().toJSON();

let failed = false;
for (const [metric, minimum] of Object.entries(threshold.global)) {
  // Jest reads a negative number as "at most this many uncovered".
  if (!(minimum >= 0)) throw new Error(`unsupported ${metric} threshold`);
  const { pct, covered, total: count } = summary[metric];
  const ok = count > 0 && pct >= minimum;
  failed ||= !ok;
  console.log(
    `${ok ? "ok  " : "FAIL"} ${metric}: ${pct}% (${covered}/${count}), threshold ${minimum}%`,
  );
}
console.log(`${total.files().length} files, ${reports.length} shards`);
process.exitCode = failed ? 1 : 0;
