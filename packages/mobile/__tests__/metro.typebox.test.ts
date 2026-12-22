import fs from "node:fs";
import path from "node:path";

/**
 * Staging launch crash (Sentry PERSISTENCE-MOBILE-E): Metro resolved
 * `import … from "@sinclair/typebox"` to TypeBox's ESM build. Its
 * `object.mjs` declares `var Object`, which shadows the global inside the
 * Babel-transformed module, so `Object.defineProperty(exports, …)` threw
 * while modules evaluated and every release build died at launch. Jest
 * resolves the CJS build, so no other suite could see it.
 *
 * These tests pin the Metro rule in `metro.config.js`: every TypeBox
 * specifier the app (or @hookform/resolvers/typebox) imports is resolved as
 * a `require`, which maps to TypeBox's `build/cjs` files.
 */

// Sentry's Metro helper is a Node tool, but Jest resolves packages for React
// Native and gets a build it can't load. The rule under test wraps whatever
// config the helper returns, so a bare one will do.
jest.mock("@sentry/react-native/metro", () => ({
  getSentryExpoConfig: () => ({ resolver: {} }),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const config = require("../metro.config.js") as {
  resolver: {
    resolveRequest: (
      context: Record<string, unknown>,
      moduleName: string,
      platform: string,
    ) => unknown;
  };
};

const mobileRoot = path.resolve(__dirname, "..");

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === "node_modules" ? [] : sourceFiles(full);
    }
    return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
  });
}

/** Every `@sinclair/typebox…` specifier imported by app code and the resolver. */
function typeboxSpecifiers(): string[] {
  const found = new Set<string>();
  const files = [
    ...sourceFiles(path.join(mobileRoot, "src")),
    ...sourceFiles(path.join(mobileRoot, "app")),
  ];
  const resolverDir = path.dirname(
    require.resolve("@hookform/resolvers/typebox", { paths: [mobileRoot] }),
  );
  for (const name of fs.readdirSync(resolverDir)) {
    if (/\.(m?js|cjs)$/.test(name)) files.push(path.join(resolverDir, name));
  }
  for (const file of files) {
    const text = fs.readFileSync(file, "utf8");
    for (const m of text.matchAll(
      /["'](@sinclair\/typebox(?:\/[\w-]+)*)["']/g,
    )) {
      found.add(m[1]);
    }
  }
  return [...found].sort();
}

function stubContext() {
  const resolveRequest = jest.fn(() => ({
    type: "sourceFile",
    filePath: "/resolved.js",
  }));
  return {
    resolveRequest,
    isESMImport: true,
    originModulePath: path.join(mobileRoot, "src/ui/forms/x.ts"),
  };
}

describe("Metro resolves TypeBox to its CommonJS build", () => {
  const specifiers = typeboxSpecifiers();

  it("finds the TypeBox imports the app ships", () => {
    expect(specifiers).toEqual(
      expect.arrayContaining([
        "@sinclair/typebox",
        "@sinclair/typebox/errors",
        "@sinclair/typebox/value",
      ]),
    );
  });

  it.each(specifiers)("resolves %s as a require, not an ESM import", (spec) => {
    const context = stubContext();
    const result = config.resolver.resolveRequest(context, spec, "ios");
    expect(result).toEqual({ type: "sourceFile", filePath: "/resolved.js" });
    expect(context.resolveRequest).toHaveBeenCalledTimes(1);
    expect(context.resolveRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        isESMImport: false,
        originModulePath: context.originModulePath,
      }),
      spec,
      "ios",
    );
  });

  it.each(specifiers)(
    "%s's `require` export is a file in build/cjs",
    (spec) => {
      // `package.json` isn't in TypeBox's exports map; find it from the entry.
      const entry = require.resolve("@sinclair/typebox", {
        paths: [mobileRoot],
      });
      const root = entry.slice(
        0,
        entry.lastIndexOf("@sinclair/typebox") + "@sinclair/typebox".length,
      );
      const pkgPath = path.join(root, "package.json");
      const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8")) as {
        exports: Record<string, { require: { default: string } }>;
      };
      const subpath = "." + spec.slice("@sinclair/typebox".length);
      const target = pkg.exports[subpath]?.require.default;
      expect(target).toMatch(/^\.\/build\/cjs\//);
      expect(fs.existsSync(path.join(path.dirname(pkgPath), target))).toBe(
        true,
      );
    },
  );

  it("leaves every other module's resolution untouched", () => {
    const context = stubContext();
    config.resolver.resolveRequest(context, "react-hook-form", "ios");
    config.resolver.resolveRequest(context, "@sinclair/typeboxy", "ios");
    expect(context.resolveRequest).toHaveBeenNthCalledWith(
      1,
      context,
      "react-hook-form",
      "ios",
    );
    expect(context.resolveRequest).toHaveBeenNthCalledWith(
      2,
      context,
      "@sinclair/typeboxy",
      "ios",
    );
  });
});

describe("Metro bundles keep React Native's fetch", () => {
  it("opts out of Expo's global fetch, which rejects our { uri } photo uploads", () => {
    expect(process.env.EXPO_PUBLIC_USE_RN_FETCH).toBe("1");
  });
});
