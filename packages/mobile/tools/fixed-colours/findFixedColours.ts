import {
  type NodePath,
  types,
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
/** Where a fill may go: a prop, key, variable or function that says it's one. */
const FILL_PLACE =
  /fill|background|(?:^|_)bg|Bg(?![a-z])|^(?:colors|stopColor|trackColor|base|bright|depth)$/i;
/** Where words and icons get their colour, so `$bg` should be `$ink`. */
const WORDS_PLACE = /^(?:color|tintColor)$|ink|text|label|^fg$|foreground/i;
/** Names that rule a fill out, whatever they're inside. */
const NOT_FILL = /color$|border|stroke|outline|line/i;
const COLOUR_KEY = /colou?rs?$|^(?:fill|stroke)$/i;

/** `a.b`, and `a?.b`. */
const isMember = (
  node: t.Node | null | undefined,
): node is t.MemberExpression | t.OptionalMemberExpression =>
  node?.type === "MemberExpression" ||
  node?.type === "OptionalMemberExpression";

/** `a!`, `a as B` and `a satisfies B` are all `a`. */
const isTyped = (
  node: t.Node | null | undefined,
): node is t.TSNonNullExpression | t.TSAsExpression | t.TSSatisfiesExpression =>
  node?.type === "TSNonNullExpression" ||
  node?.type === "TSAsExpression" ||
  node?.type === "TSSatisfiesExpression";

const isPick = (callee: t.Node) =>
  (callee.type === "Identifier" && callee.name === "pick") ||
  (isMember(callee) &&
    callee.property.type === "Identifier" &&
    callee.property.name === "pick");

const nameOf = (node: t.Node | null | undefined): string =>
  node?.type === "Identifier"
    ? node.name
    : node?.type === "StringLiteral"
      ? node.value
      : isMember(node)
        ? nameOf(node.property)
        : isTyped(node)
          ? nameOf(node.expression)
          : "";

/** The palette's name for a theme's: `primary` is `$primary`. */
const tokenOf = (name: string) => (name.startsWith("$") ? name : `$${name}`);

/** Tamagui's theme: `useTheme()`, a variable set to it, or one called `theme`. */
function isTheme(node: t.Node | null | undefined, path: NodePath): boolean {
  if (isTyped(node)) return isTheme(node.expression, path);
  if (node?.type === "LogicalExpression")
    return isTheme(node.left, path) || isTheme(node.right, path);
  // Some files import it as `useTamaguiTheme`.
  if (node?.type === "CallExpression")
    return /^use\w*Theme$/.test(nameOf(node.callee));
  const name = nameOf(node);
  if (/theme$/i.test(name)) return !DARK_TABLES.has(name);
  if (node?.type !== "Identifier") return false;
  const set = path.scope.getBinding(name)?.path;
  return Boolean(
    set?.isVariableDeclarator() &&
    set.node.id.type === "Identifier" &&
    set.node.init !== node &&
    isTheme(set.node.init, set),
  );
}

/** The list at the end of `useMemo(…, [a, b])`. */
const isHookDeps = (path: NodePath) =>
  path.isArrayExpression() &&
  path.listKey === "arguments" &&
  Number(path.key) > 0 &&
  path.parent.type === "CallExpression" &&
  /^use[A-Z]/.test(nameOf(path.parent.callee));

/**
 * The names of where this value ends up, nearest first: a prop or style key,
 * then the table, variable or function around it. Null when it isn't drawn: a
 * comparison, a type. Empty when nothing around it has a name.
 */
function placesOf(path: NodePath): string[] | null {
  const places: string[] = [];
  const named = (name: string) => void (name && places.push(name));
  let at: NodePath = path;
  for (let up = path.parentPath; up; at = up, up = up.parentPath) {
    if (
      up.isBinaryExpression() ||
      up.isTSType() ||
      (up.isSwitchCase() && at.key === "test") ||
      ((up.isConditionalExpression() || up.isIfStatement()) &&
        at.key === "test") ||
      up.isUnaryExpression({ operator: "!" }) ||
      isHookDeps(up) ||
      (isMember(up.node) &&
        at.key === "object" &&
        /^(?:includes|indexOf|has)$/.test(nameOf(up.node.property)))
    )
      return null;
    if (up.isJSXAttribute()) {
      const { name } = up.node.name;
      named(typeof name === "string" ? name : name.name);
      return places;
    }
    if (up.isObjectProperty() && at.key === "value") named(nameOf(up.node.key));
    else if (up.isVariableDeclarator()) {
      named(nameOf(up.node.id));
      return places;
    } else if (
      (up.isAssignmentExpression() || up.isAssignmentPattern()) &&
      at.key === "right"
    ) {
      named(nameOf(up.node.left));
      return places;
    } else if (up.isFunctionDeclaration()) {
      named(nameOf(up.node.id));
      return places;
    } else if (up.isExpressionStatement() || up.isJSXElement()) return places;
  }
  return places;
}

const isFill = (places: readonly string[]) => {
  const [nearest = ""] = places;
  if (FILL_PLACE.test(nearest)) return true;
  if (WORDS_PLACE.test(nearest) || NOT_FILL.test(nearest)) return false;
  return places.some((place) => FILL_PLACE.test(place));
};

/** `pick(today's dark value, …)` is how a converted screen keeps an odd one. */
function isPickedDark(path: NodePath): boolean {
  return Boolean(
    path.find((up) => {
      const call = up.parentPath;
      if (up.key !== 0 || up.listKey !== "arguments") return false;
      return call?.isCallExpression() || call?.isOptionalCallExpression()
        ? isPick(call.node.callee)
        : false;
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

  /** A fill, or `$bg`, put to a use that light can't show. */
  const role = (path: NodePath, name: string) => {
    const places = placesOf(path);
    if (places === null || isPickedDark(path)) return;
    const [nearest = ""] = places;
    const misused =
      name === "$bg"
        ? WORDS_PLACE.test(nearest) && !FILL_PLACE.test(nearest)
        : !isFill(places);
    if (misused) add(path.node, nearest ? `${nearest}: ${name}` : name);
  };
  const isRole = (name: string) => FILL.test(name) || name === "$bg";
  const text = (path: NodePath, value: string) => {
    if (isPickedDark(path)) return;
    if (WRITTEN.test(value) || OLD_TOKEN.test(value))
      return void add(path.node, value);
    if (isRole(value)) role(path, value);
    else if (NAMED.test(value) && COLOUR_KEY.test(placesOf(path)?.[0] ?? ""))
      add(path.node, value);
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
    "MemberExpression|OptionalMemberExpression"(path: NodePath) {
      if (!isMember(path.node)) return;
      const { object, property, computed } = path.node;
      if (computed && property.type !== "StringLiteral") return;
      const name = nameOf(property);
      if (isTheme(object, path) && isRole(tokenOf(name)))
        role(path, tokenOf(name));
      // `color["$gold"]` is counted as the text it is.
      else if (!computed && (isRole(name) || (readsTones && name === "base")))
        role(path, name);
    },
    ObjectPattern(path) {
      const { parent } = path;
      const fromTheme =
        parent.type === "VariableDeclarator"
          ? isTheme(parent.init, path)
          : parent.type === "ObjectProperty" && isTheme(parent.key, path);
      for (const property of path.node.properties) {
        if (property.type !== "ObjectProperty") continue;
        const key = nameOf(property.key);
        const name = fromTheme ? tokenOf(key) : key;
        if (!isRole(name) && !(readsTones && name === "base")) continue;
        // One name, or several: `{ primary: { val } }`.
        for (const bound of Object.keys(
          types.getBindingIdentifiers(property.value),
        ))
          for (const use of path.scope.getBinding(bound)?.referencePaths ?? [])
            role(use, name);
      }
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
              isMember(parent?.node) &&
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
