/**
 * German for the exercise library, file by file (PER-246). Reads and writes
 * files under `packages/seed/data` only: no database, no network, no API key.
 * Start with `data/translation/de/INSTRUCTIONS.md`.
 */

import { fileURLToPath } from "node:url";
import { run } from "./commands";
import { KitError } from "./store";

const data = fileURLToPath(new URL("../../data", import.meta.url));
try {
  const outcome = run({ data }, process.argv.slice(2));
  console.log(outcome.lines.join("\n"));
  process.exitCode = outcome.ok ? 0 : 1;
} catch (error) {
  if (!(error instanceof KitError)) throw error;
  console.error(error.message);
  process.exitCode = 2;
}
