import { globSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it, vi } from "vitest";

/**
 * Every deployed function gets its stage as SST_STAGE. Without it the API
 * can't tell it is production. This runs the real `sst.config.ts` with
 * stand-ins for SST that note each function: like SST 3.19, a function gets
 * only the transforms registered before it is made.
 */
const root = resolve(import.meta.dirname, "../..");
const infra = ["sst.config.ts", ...globSync("infra/**/*.ts", { cwd: root })]
  .map((file) => readFileSync(join(root, file), "utf8"))
  .join("\n");

type Args = { handler: string; environment?: Record<string, unknown> };
const made: Args[] = [];
const transforms: ((args: Args) => void)[] = [];

/** Anything read from, called on or made with it is one too. */
function standIn(): unknown {
  const take = (args: unknown[]) => {
    args.forEach(noteFunctions);
    return standIn();
  };
  return new Proxy(function () {}, {
    get: (_, key) => {
      if (key === "then") return undefined;
      if (key === Symbol.toPrimitive || key === "toString") return () => "x";
      return standIn();
    },
    apply: (_target, _this, args) => take(args),
    construct: (_, args) => take(args) as object,
  });
}

/** SST makes a function from every `{ handler }` a component is given. */
function noteFunctions(value: unknown): void {
  if (typeof value !== "object" || value === null) return;
  if (typeof (value as Args).handler === "string") {
    const args = { ...(value as Args) };
    for (const transform of transforms) transform(args);
    made.push(args);
    return;
  }
  Object.values(value).forEach(noteFunctions);
}

const FUNCTION = standIn();

beforeAll(async () => {
  const aws = new Proxy(
    {},
    {
      get: (_, key) => (key === "Function" ? FUNCTION : standIn()),
    },
  );
  const globals = {
    $app: { stage: "production", name: "persistence-api" },
    $dev: false,
    $config: (config: unknown) => config,
    $output: (value: unknown) => ({
      apply: (change: (v: unknown) => unknown) => change(value),
    }),
    $transform: (type: unknown, change: (args: Args) => void) => {
      if (type === FUNCTION) transforms.push(change);
    },
    $interpolate: () => "x",
    $jsonStringify: () => "{}",
    $resolve: standIn(),
    $concat: () => "x",
    $util: standIn(),
    aws: standIn(),
    sst: new Proxy({}, { get: (_, key) => (key === "aws" ? aws : standIn()) }),
  };
  for (const [name, value] of Object.entries(globals))
    vi.stubGlobal(name, value);
  vi.stubEnv("TOGETHER_ENABLED", "true");
  // Not written inside import(): tsc would then check infra/, whose globals
  // only exist once SST has generated them.
  const path = pathToFileURL(join(root, "sst.config.ts")).href;
  const { default: config } = (await import(/* @vite-ignore */ path)) as {
    default: { run: () => Promise<unknown> };
  };
  await config.run();
});

describe("SST_STAGE", () => {
  it("finds every function in infra/", () => {
    const written = [...infra.matchAll(/handler: "([^"]+)"/g)].map((m) => m[1]);
    expect(written.length).toBeGreaterThanOrEqual(16);
    expect(new Set(made.map((f) => f.handler))).toEqual(new Set(written));
    // Written any other way, the check above wouldn't see it.
    expect(infra).not.toMatch(/\bhandler: [^"]/);
    expect(infra).not.toMatch(/\b(job|function|subscriber): ["'`]/);
    expect(infra).not.toMatch(/\.subscribe\(\s*["'`]/);
    expect(infra).not.toMatch(/\.route\([^,{]+,\s*["'`]/);
    expect(infra).not.toMatch(/aws\.lambda\.(Function|CallbackFunction)\(/);
  });

  it("reaches every one, beside its own settings", () => {
    const missed = made
      .filter((f) => f.environment?.SST_STAGE !== "production")
      .map((f) => f.handler);
    expect(missed).toEqual([]);
    const api = made.find((f) => f.handler.endsWith("core/src/api.handler"))!;
    expect(api.environment).toHaveProperty("SENTRY_DSN");
  });
});
