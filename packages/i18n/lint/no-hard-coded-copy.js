// Oxlint rule (PER-246): copy belongs in packages/i18n/catalogues, so that it
// can be translated. Used by the mobile and web lint configs.
//
// Files that still have their English written in are listed by area in
// ../unconverted. Converting a file means moving its copy and deleting its
// line there. A file added before its app reads the catalogues goes on the list
// too. `never.json` holds what stays in English for good, and why.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { COPY_NODES, copyAt } from "./copy.js";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../../..");
const lists = join(here, "../unconverted");
const read = (file) => JSON.parse(readFileSync(join(lists, file), "utf8"));

const never = Object.keys(read("never.json"));
const unconverted = new Set(
  readdirSync(lists)
    .filter((file) => file !== "never.json")
    .flatMap(read),
);

export function createRule({ unconverted, never }) {
  return {
    meta: {
      type: "problem",
      messages: {
        copy: "Copy belongs in packages/i18n/catalogues, not in the code: “{{text}}”. If this app doesn't read the catalogues yet, list the file in packages/i18n/unconverted.",
        done: "This file has no copy left in it. Delete its line from packages/i18n/unconverted.",
      },
      schema: [],
    },
    create(context) {
      const file = relative(root, context.filename).split(sep).join("/");
      if (never.some((path) => file === path || file.startsWith(`${path}/`)))
        return {};
      const listed = unconverted.has(file);
      let found = false;
      const check = (node) => {
        for (const texts of copyAt(node)) {
          found = true;
          if (!listed)
            context.report({
              node,
              messageId: "copy",
              data: { text: texts.join(" / ").trim().slice(0, 80) },
            });
        }
      };
      return {
        ...Object.fromEntries(COPY_NODES.map((type) => [type, check])),
        "Program:exit"(node) {
          if (listed && !found) context.report({ node, messageId: "done" });
        },
      };
    },
  };
}

export default {
  meta: { name: "copy" },
  rules: { "no-hard-coded-copy": createRule({ unconverted, never }) },
};
