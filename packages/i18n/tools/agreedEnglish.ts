import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

/**
 * The wording changed on purpose, each with its reason: `agreed-english.json`
 * and every JSON file in `agreed-english/`. One file per area, so two
 * branches moving different areas never edit the same one.
 */
export function agreedEnglish(i18n: string): Set<string> {
  const folder = path.join(i18n, "agreed-english");
  const files = [
    path.join(i18n, "agreed-english.json"),
    ...(existsSync(folder) ? readdirSync(folder) : [])
      .filter((file) => file.endsWith(".json"))
      .map((file) => path.join(folder, file)),
  ];
  return new Set(
    files.flatMap((file) => {
      try {
        return Object.keys(JSON.parse(readFileSync(file, "utf8")) as object);
      } catch (cause) {
        throw new Error(`${path.relative(i18n, file)} can't be read: ${cause}`);
      }
    }),
  );
}
