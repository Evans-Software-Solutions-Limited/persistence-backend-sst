import {
  type NodePath,
  parseSync,
  traverse,
  type types as t,
} from "@babel/core";

export type FixedColour = { line: number; what: string };

/** `#fff`, `rgb(…)`, `hsl(…)`, on their own or inside a longer string. */
const WRITTEN =
  /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![0-9a-z])|\b(?:rgb|hsl)a?\(/i;

/** Colours people reach for by name. `transparent` is the same in any mode. */
const NAMED =
  /^(?:white|black|red|green|blue|yellow|orange|purple|violet|pink|cyan|teal|gold|gr[ae]y|(?:dark|light|dim|slate)gr[ae]y|silver|navy|lime|magenta|maroon|olive|brown)$/i;

/** The old numbered palette: the same in both modes. */
const OLD_TOKEN = /^\$(?:(?:primary|gold)\d{2,3}|neutral\d{1,4}|white|black)$/;

/** Dark-only tables, for screens that haven't been converted. */
const DARK_TABLES = new Set([
  "color",
  "colorPalette",
  "darkColours",
  "lightColours",
  "NEUTRAL_HEX",
  "SCREEN_GLOW_TONES",
  "TONE_HEX",
  "iconBtnForeground",
  "toneHex",
]);
const FROM_THEME = /(?:theme|tokens|colours|tones|foundation|IconBtn)$/;

/** Fills: too bright on white to be words, icons or lines. */
const FILL =
  /^\$(?:primary|accentTrainer|gold|ember|success|warning|error|info)$/;
const INKED =
  /^(?:color|tintColor|stroke|textDecorationColor|placeholderTextColor|border(?:Top|Right|Bottom|Left|Start|End)?Color)$/;
const COLOUR_KEY = /color$|^(?:fill|stroke)$/i;

/** The prop or style key whose value this is, through `a ? b : c` and `??`. */
function keyOf(path: NodePath): string | null {
  let at: NodePath = path;
  for (let up = path.parentPath; up; at = up, up = up.parentPath) {
    if (up.isConditionalExpression() && at.key === "test") return null;
    if (
      up.isConditionalExpression() ||
      up.isLogicalExpression() ||
      up.isTSAsExpression() ||
      up.isTSNonNullExpression() ||
      up.isJSXExpressionContainer()
    )
      continue;
    if (up.isJSXAttribute()) return String(up.node.name.name);
    if (up.isObjectProperty() && at.key === "value") {
      const { key } = up.node;
      return key.type === "Identifier"
        ? key.name
        : key.type === "StringLiteral"
          ? key.value
          : null;
    }
    return null;
  }
  return null;
}

/** `pick(today's dark value, …)` is how a converted screen keeps an odd one. */
function isPickedDark(path: NodePath): boolean {
  return Boolean(
    path.find((up) => {
      const call = up.parentPath;
      if (!call?.isCallExpression() || up.key !== 0) return false;
      const { callee } = call.node;
      return (
        (callee.type === "Identifier" && callee.name === "pick") ||
        (callee.type === "MemberExpression" &&
          callee.property.type === "Identifier" &&
          callee.property.name === "pick")
      );
    }),
  );
}

/**
 * Everything in a file that would look the same, or wrong, in light mode:
 * colours written out, dark-only tables, and an accent's fill used for words
 * or lines.
 */
export function findFixedColours(source: string, file: string): FixedColour[] {
  const ast = parseSync(source, {
    babelrc: false,
    configFile: false,
    filename: file,
    parserOpts: { plugins: ["typescript", "jsx"] },
  });
  const found: FixedColour[] = [];
  const add = (node: t.Node, what: string) =>
    found.push({ line: node.loc?.start.line ?? 0, what });

  const text = (path: NodePath, value: string) => {
    if (isPickedDark(path)) return;
    const key = keyOf(path);
    if (WRITTEN.test(value)) add(path.node, value);
    else if (OLD_TOKEN.test(value)) add(path.node, value);
    else if (key && COLOUR_KEY.test(key) && NAMED.test(value))
      add(path.node, value);
    else if (key && INKED.test(key) && FILL.test(value))
      add(path.node, `${key}: ${value}`);
  };

  traverse(ast!, {
    StringLiteral(path) {
      text(path, path.node.value);
    },
    TemplateElement(path) {
      text(path, path.node.value.raw);
    },
    MemberExpression(path) {
      const { property, computed } = path.node;
      const key = keyOf(path);
      if (
        !computed &&
        property.type === "Identifier" &&
        key &&
        INKED.test(key) &&
        FILL.test(property.name) &&
        !isPickedDark(path)
      )
        add(path.node, `${key}: ${property.name}`);
    },
    ImportSpecifier(path) {
      const { imported, local } = path.node;
      const name =
        imported.type === "Identifier" ? imported.name : imported.value;
      const from = (path.parent as t.ImportDeclaration).source.value;
      if (!DARK_TABLES.has(name) || !FROM_THEME.test(from)) return;
      for (const use of path.scope.getBinding(local.name)?.referencePaths ?? [])
        if (!isPickedDark(use)) add(use.node, name);
    },
  });
  return found.sort((a, b) => a.line - b.line);
}
