import { APP_AREAS } from "../src/areas.ts";

/** What Rollup and Vite say about a built file. */
export interface BuiltChunk {
  fileName: string;
  isEntry: boolean;
  imports: string[];
  moduleIds: string[];
}

const TEXT_FILE = /\/i18n\/(catalogues|reviewed)\/([^/]+)\/([^/.]+)\.json/;
/** The file that holds one language: `src/text/web.de.ts`. */
const LANGUAGE_FILE = /\/i18n\/src\/text\/[^/]+\.([^/.]+)\.ts$/;

/**
 * Text a visitor to the web would download without needing it. The build
 * fails on any of these (see `packages/web/vite.config.ts`).
 */
export function bundledTextProblems(chunks: readonly BuiltChunk[]): string[] {
  const byName = new Map(chunks.map((chunk) => [chunk.fileName, chunk]));
  /** The chunk and all it brings with it. */
  const modules = (chunk: BuiltChunk, seen = new Set<BuiltChunk>()) => {
    seen.add(chunk);
    for (const name of chunk.imports) {
      const next = byName.get(name);
      if (next && !seen.has(next)) modules(next, seen);
    }
    return [...seen].flatMap(({ moduleIds }) => moduleIds);
  };
  const site: readonly string[] = APP_AREAS.web;
  const web: readonly string[] = [...APP_AREAS.web, ...APP_AREAS.webCoach];
  const problems = new Set<string>();
  const bundled = new Set<string>();

  for (const chunk of chunks) {
    const own = chunk.moduleIds
      .map((id) => LANGUAGE_FILE.exec(id)?.[1])
      .find((language) => language !== undefined);
    for (const id of modules(chunk)) {
      const [, kind, language, area] = TEXT_FILE.exec(id) ?? [];
      if (!kind || !language || !area) continue;
      const file = `${kind}/${language}/${area}.json`;
      bundled.add(file);
      if (kind === "reviewed")
        problems.add(`${file} is for the tools, and is in ${chunk.fileName}`);
      else if (!web.includes(area))
        problems.add(`${file} isn't web text, and is in ${chunk.fileName}`);
      else if (language !== "en" && language !== own)
        problems.add(`${file} comes with ${chunk.fileName}`);
      else if (chunk.isEntry && !site.includes(area))
        problems.add(`${file} comes with every page (${chunk.fileName})`);
    }
  }
  for (const area of web)
    if (!bundled.has(`catalogues/en/${area}.json`))
      problems.add(`catalogues/en/${area}.json isn't in any file`);
  return [...problems];
}
