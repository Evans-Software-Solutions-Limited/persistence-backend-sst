import { parse } from "@babel/parser";
import { copyAt, wordings } from "../lint/copy.js";

interface Node {
  type: string;
  [key: string]: unknown;
}

export interface SourceCopy {
  /** Copy the lint rule sees: each piece is the wordings it can have. */
  pieces: string[][];
  /** Every string in the file with a word in it, copy or not. */
  strings: Set<string>;
}

/**
 * Text as it can be compared: `{{count}} sets` and `${n} sets` are both
 * `{} sets`. A tag ends a piece, so a message may hold several.
 */
export function comparable(text: string): string[] {
  return text
    .replace(/\{\{[^}]*\}\}/g, "{}")
    .split(/<\/?\w+\s*\/?>/)
    .map((part) => part.replace(/\s+/g, " ").trim())
    .filter((part) => /\p{L}/u.test(part.replaceAll("{}", "")));
}

/** The copy in one TypeScript or TSX file. */
export function sourceCopy(code: string, filename: string): SourceCopy {
  const pieces: string[][] = [];
  const strings = new Set<string>();
  const collect = (texts: string[]) =>
    texts.flatMap(comparable).forEach((text) => strings.add(text));
  const visit = (node: Node) => {
    // An import path is not a string anyone reads.
    if (/^(Import|Export(All|Named))/.test(node.type) && node.source) return;
    for (const texts of copyAt(node)) {
      pieces.push([...new Set(texts.flatMap(comparable))]);
      collect(texts);
    }
    if (/^(Literal|TemplateLiteral|BinaryExpression)$/.test(node.type))
      collect(wordings(node));
    for (const child of Object.values(node).flat())
      if (child && typeof (child as Node).type === "string")
        visit(child as Node);
  };
  const tree = parse(code, {
    sourceType: "module",
    plugins: [
      "estree",
      "typescript",
      ...(filename.endsWith("x") ? (["jsx"] as const) : []),
    ],
  });
  visit(tree.program as unknown as Node);
  return { pieces: pieces.filter((piece) => piece.length > 0), strings };
}
