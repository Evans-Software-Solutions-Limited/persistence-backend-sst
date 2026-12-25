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

/** Dark-only tables, and ones that only the theme itself may read. */
const DARK_TABLES = new Set([
  "PALETTES",
  "color",
  "colorPalette",
  "darkColours",
  "darkTheme",
  "lightColours",
  "lightTheme",
  "NEUTRAL_HEX",
  "SCREEN_GLOW_TONES",
  "shadow",
  "themes",
  "tokens",
  "TONE_HEX",
  "iconBtnForeground",
  "toneHex",
]);
const FROM_THEME =
  /(?:^|\/)(?:theme|themes|theme\/index|tokens|colours|palette|tones|foundation|IconBtn)$/;

/** Fills: too bright on white to be words, icons or lines. */
const FILL =
  /^\$(?:primary|accentTrainer|gold|ember|success|warning|error|info)$/;
/** Where a fill may go: a prop, key or variable that says it's one. */
const FILL_PLACE =
  /fill|background|(?:^|_)bg|Bg(?![a-z])|^(?:colors|stopColor|base|bright|depth)$/i;
/** Where words and icons get their colour, so `$bg` should be `$ink`. */
const WORDS_PLACE = /^(?:color|tintColor)$|ink|text|label|^fg$|foreground/i;
const COLOUR_KEY = /colou?rs?$|^(?:fill|stroke)$/i;

const isPick = (callee: t.Node) =>
  (callee.type === "Identifier" && callee.name === "pick") ||
  (callee.type === "MemberExpression" &&
    callee.property.type === "Identifier" &&
    callee.property.name === "pick");

/**
 * The prop, style key or variable this value ends up in, through `a ? b : c`,
 * `??`, a list and `pick`. Null when it isn't drawn: a comparison, a type.
 * Empty when it goes somewhere without a name, such as a function call.
 */
function placeOf(path: NodePath): string | null {
  let at: NodePath = path;
  for (let up = path.parentPath; up; at = up, up = up.parentPath) {
    if (
      up.isBinaryExpression() ||
      up.isTSType() ||
      up.isSwitchCase() ||
      (up.isConditionalExpression() && at.key === "test")
    )
      return null;
    if (up.isMemberExpression() && at.key === "property" && up.node.computed)
      continue;
    if (up.isCallExpression() && at.key !== "callee" && isPick(up.node.callee))
      continue;
    if (
      up.isConditionalExpression() ||
      up.isLogicalExpression() ||
      up.isTSAsExpression() ||
      up.isTSSatisfiesExpression() ||
      up.isTSNonNullExpression() ||
      up.isArrayExpression() ||
      up.isJSXExpressionContainer()
    )
      continue;
    if (up.isJSXAttribute()) return String(up.node.name.name);
    if (up.isVariableDeclarator())
      return up.node.id.type === "Identifier" ? up.node.id.name : "";
    if (
      (up.isObjectProperty() || up.isAssignmentPattern()) &&
      (at.key === "value" || at.key === "right")
    ) {
      const key = up.isObjectProperty() ? up.node.key : up.node.left;
      return key.type === "Identifier"
        ? key.name
        : key.type === "StringLiteral"
          ? key.value
          : "";
    }
    return "";
  }
  return "";
}

/** `pick(today's dark value, …)` is how a converted screen keeps an odd one. */
function isPickedDark(path: NodePath): boolean {
  return Boolean(
    path.find((up) => {
      const call = up.parentPath;
      if (!call?.isCallExpression() || up.key !== 0) return false;
      return isPick(call.node.callee);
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

  const role = (path: NodePath, name: string) => {
    const place = placeOf(path);
    if (place === null || isPickedDark(path)) return;
    const misused = FILL.test(name)
      ? !FILL_PLACE.test(place)
      : name === "$bg" && WORDS_PLACE.test(place) && !FILL_PLACE.test(place);
    if (misused) add(path.node, place ? `${place}: ${name}` : name);
  };
  const text = (path: NodePath, value: string) => {
    if (isPickedDark(path)) return;
    if (WRITTEN.test(value) || OLD_TOKEN.test(value))
      return void add(path.node, value);
    const place = placeOf(path);
    if (place && COLOUR_KEY.test(place) && NAMED.test(value))
      add(path.node, value);
    else role(path, value);
  };
  const table = (name: string, uses: readonly NodePath[]) => {
    for (const use of uses) if (!isPickedDark(use)) add(use.node, name);
  };
  /** A tone's `base` is its fill, whatever it's called by then. */
  let readsTones = false;

  traverse(ast!, {
    StringLiteral(path) {
      text(path, path.node.value);
    },
    TemplateElement(path) {
      text(path, path.node.value.raw);
    },
    MemberExpression(path) {
      const { property, computed } = path.node;
      if (computed || property.type !== "Identifier") return;
      role(path, property.name);
      const place = readsTones && property.name === "base" && placeOf(path);
      if (typeof place === "string" && !FILL_PLACE.test(place))
        add(path.node, place ? `${place}: base` : "base");
    },
    ImportDeclaration(path) {
      const { source, specifiers, importKind } = path.node;
      if (!FROM_THEME.test(source.value) || importKind === "type") return;
      for (const specifier of specifiers) {
        const uses =
          path.scope.getBinding(specifier.local.name)?.referencePaths ?? [];
        if (specifier.type === "ImportNamespaceSpecifier") {
          for (const use of uses) {
            const parent = use.parentPath;
            const name =
              parent?.isMemberExpression() &&
              parent.node.property.type === "Identifier"
                ? parent.node.property.name
                : null;
            if (!name || DARK_TABLES.has(name))
              table(name ?? "the whole theme", [use]);
          }
          continue;
        }
        if (specifier.type !== "ImportSpecifier") continue;
        const { imported } = specifier;
        const name =
          imported.type === "Identifier" ? imported.name : imported.value;
        if (/^(?:toneTokens|TONE_TOKENS|useToneColours)$/.test(name))
          readsTones = true;
        if (DARK_TABLES.has(name)) table(name, uses);
      }
    },
    ExportNamedDeclaration(path) {
      const { source, specifiers } = path.node;
      if (!source || !FROM_THEME.test(source.value)) return;
      for (const specifier of specifiers)
        if (
          specifier.type === "ExportSpecifier" &&
          DARK_TABLES.has(specifier.local.name)
        )
          add(specifier, specifier.local.name);
    },
    ExportAllDeclaration(path) {
      if (/theme|tokens|colours|palette/.test(path.node.source.value))
        add(path.node, "the whole theme");
    },
  });
  return found.sort((a, b) => a.line - b.line);
}
