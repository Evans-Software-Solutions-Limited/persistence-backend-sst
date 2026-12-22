const { getSentryExpoConfig } = require("@sentry/react-native/metro");
const path = require("path");

// Expo SDK 56+ replaces the global `fetch` with `expo/fetch`. That one throws
// "Unsupported BodyInit type" for the `{ uri }` bodies Android photo uploads
// stream from disk (src/shared/utils/localFile.ts), so keep React Native's.
// Set here because every bundle (EAS build, OTA update, `expo start`) loads
// this file before Metro's workers start and inline `EXPO_PUBLIC_*`.
process.env.EXPO_PUBLIC_USE_RN_FETCH = "1";

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, "../..");

// `getSentryExpoConfig` wraps Expo's default Metro config to emit the
// Debug IDs Sentry needs to match uploaded source maps to stack traces. It's
// a drop-in for `getDefaultConfig` and no-ops for symbolication when Sentry
// isn't configured, so it's safe regardless of whether a DSN is set.
const config = getSentryExpoConfig(projectRoot);

// Watch the monorepo root for shared packages
config.watchFolders = [monorepoRoot];

// Resolve packages from both the mobile package and the monorepo root
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, "node_modules"),
  path.resolve(monorepoRoot, "node_modules"),
];

/**
 * TypeBox must load from its CommonJS build (`build/cjs`), never `build/esm`.
 *
 * With package exports on, Metro picks the `import` condition for an ESM
 * `import` statement, which for TypeBox is `build/esm/*.mjs`. Its
 * `type/object/object.mjs` declares `export var Object = _Object`. Babel's
 * ESM-to-CJS transform puts `Object.defineProperty(exports, "__esModule", …)`
 * at the top of that module, where `Object` is the module's own hoisted
 * `var` (still undefined), not the global. Every release bundle then throws
 * "TypeError: Cannot read property 'defineProperty' of undefined" while
 * evaluating modules, before the root ErrorBoundary exists, and the app dies
 * at launch (Sentry PERSISTENCE-MOBILE-E; staging builds 33/34 and the
 * staging OTA that carried PER-147's forms). Jest never sees it because it
 * resolves the `require` condition (`build/cjs`), whose files don't shadow
 * `Object`.
 *
 * Resolving every `@sinclair/typebox` specifier (the root and subpaths such as
 * `/errors`, `/value`, `/compiler`) as a `require` makes Metro use the
 * `require` condition. It also keeps a single copy of TypeBox in the bundle:
 * `@hookform/resolvers/typebox` already reached the CJS build.
 */
const TYPEBOX = /^@sinclair\/typebox(\/.*)?$/;
const upstreamResolveRequest = config.resolver.resolveRequest;

config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolve = upstreamResolveRequest ?? context.resolveRequest;
  if (TYPEBOX.test(moduleName)) {
    return resolve({ ...context, isESMImport: false }, moduleName, platform);
  }
  return resolve(context, moduleName, platform);
};

module.exports = config;
