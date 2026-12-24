// Finds the copy (words shown to a person) written straight into a source
// file. One definition, used by both the lint rule beside this file and the
// English comparison in ../tools, so they can't disagree. Works on ESTree.

/** Props and object keys that always hold copy. */
const COPY_NAME =
  /^(title|label|placeholder|message|subtitle|hint|description|heading|caption|eyebrow|alt|accessibilityLabel|accessibilityHint|aria-label|aria-description|aria-placeholder|aria-valuetext|aria-roledescription)$/;
/** Names that usually do: `saveLabel`, `emptyTitle`, `body`, `text`. */
const COPY_LIKE_NAME =
  /(^(body|text|copy|cta|detail|error)|(Label|Title|Text|Message|Placeholder|Hint|Copy|Subtitle|Description|Body|Heading|Caption|Detail|Error))$/;
const LETTER = /\p{L}/u;
/** Written as copy is: a capital first, or more than one word. */
const READS_AS_COPY = /^\P{L}*\p{Lu}|\p{L}\s+\S|\S\s+\p{L}/u;

const nameOf = (node) =>
  node?.type === "JSXIdentifier" || node?.type === "Identifier"
    ? node.name
    : typeof node?.value === "string"
      ? node.value
      : "";

/** Every wording an expression can give; anything not written here is `{}`. */
export function wordings(node) {
  switch (node?.type) {
    case "Literal":
      return typeof node.value === "string" ? [node.value] : ["{}"];
    case "TemplateLiteral":
      return node.quasis.reduce(
        (all, quasi, i) =>
          combine(
            combine(all, [quasi.value.cooked ?? quasi.value.raw]),
            node.expressions[i] ? wordings(node.expressions[i]) : [""],
          ),
        [""],
      );
    case "BinaryExpression":
      return node.operator === "+"
        ? combine(wordings(node.left), wordings(node.right))
        : ["{}"];
    case "ConditionalExpression":
      return unique([
        ...wordings(node.consequent),
        ...wordings(node.alternate),
      ]);
    case "LogicalExpression":
      return unique([
        ...(node.operator === "&&" ? [""] : wordings(node.left)),
        ...wordings(node.right),
      ]);
    case "JSXExpressionContainer":
    case "ParenthesizedExpression":
    case "TSAsExpression":
    case "TSSatisfiesExpression":
    case "TSNonNullExpression":
      return wordings(node.expression);
    case "JSXEmptyExpression":
      return [""];
    default:
      return ["{}"];
  }
}

const unique = (texts) => [...new Set(texts)];
/** Capped, so a template of many conditionals can't explode. */
const combine = (heads, tails) =>
  unique(heads.flatMap((h) => tails.map((t) => h + t))).slice(0, 64);

/** A colour or a measure, such as `#F4F4F8` or `0.16em`: letters, not words. */
const NOT_WORDS = /^(#[\da-f]{3,8}|-?[\d.]+(em|rem|px|ms|s|vh|vw|fr|deg))$/i;
const words = (text) => {
  const written = text.replaceAll("{}", "").trim();
  return LETTER.test(written) && !NOT_WORDS.test(written);
};
const reads = (text) => READS_AS_COPY.test(text.replaceAll("{}", "").trim());

/** JSX drops line breaks with the spaces around them, and blank lines. */
const jsxText = (value) =>
  value
    .replace(/\s*\n\s*/g, "\n")
    .replace(/^\n|\n$/g, "")
    .replaceAll("\n", " ");

/**
 * The runs of text directly inside an element: `{n} of {total} sets` is one
 * run, and a nested element ends it.
 */
function runsIn(element) {
  const runs = [];
  let run = null;
  for (const child of element.children) {
    if (child.type === "JSXText") {
      run = combine(run ?? [""], [jsxText(child.value)]);
    } else if (child.type === "JSXExpressionContainer") {
      run = combine(run ?? [""], wordings(child));
    } else {
      if (run) runs.push(run);
      run = null;
    }
  }
  if (run) runs.push(run);
  return runs;
}

const callee = (node) =>
  node.type === "MemberExpression"
    ? `${nameOf(node.object)}.${nameOf(node.property)}`
    : nameOf(node);

/** The node types `copyAt` looks at. */
export const COPY_NODES = [
  "JSXElement",
  "JSXFragment",
  "JSXAttribute",
  "Property",
  "AssignmentPattern",
  "CallExpression",
];

/**
 * The copy a node holds itself, not its descendants': a list of pieces, each
 * the list of wordings it can have.
 *
 * @returns {string[][]}
 */
export function copyAt(node) {
  switch (node.type) {
    case "JSXElement":
    case "JSXFragment":
      return runsIn(node).filter((run) => run.some(words));
    case "JSXAttribute":
      return named(nameOf(node.name), node.value);
    // A default: `function Back({ label = "Back" })`.
    case "AssignmentPattern":
      return named(nameOf(node.left), node.right);
    case "Property":
      return node.computed ? [] : named(nameOf(node.key), node.value);
    case "CallExpression":
      return /^Alert\.(alert|prompt)$|^toast(\.|$)|^showToast$/.test(
        callee(node.callee),
      )
        ? node.arguments
            .map(wordings)
            .filter((texts) => texts.some((t) => words(t) && reads(t)))
        : [];
    default:
      return [];
  }
}

function named(name, value) {
  if (!value) return [];
  const isCopy = COPY_NAME.test(name)
    ? words
    : COPY_LIKE_NAME.test(name)
      ? (text) => words(text) && reads(text)
      : null;
  if (!isCopy) return [];
  const texts = wordings(value);
  return texts.some(isCopy) ? [texts] : [];
}
