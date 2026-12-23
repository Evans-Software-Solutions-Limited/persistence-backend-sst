import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@persistence/db": `${import.meta.dirname}/../db/src`,
      // One drizzle-orm for the schema and the seed (as in microservices/core).
      "drizzle-orm": `${import.meta.dirname}/../db/node_modules/drizzle-orm`,
    },
  },
  test: {
    globals: true,
    // PGlite builds a whole database per suite; leave it room under CI load.
    testTimeout: 60_000,
    hookTimeout: 60_000,
    fileParallelism: !process.env.CI,
    coverage: {
      provider: "v8",
      include: ["src/demo/**/*.ts", "src/lib/exerciseTranslations.ts"],
      // The CLI entry only wires argv/env to the tested modules.
      exclude: ["**/*.test.ts", "src/demo/cli.ts", "src/demo/__tests__/**"],
      thresholds: { lines: 90, functions: 90, branches: 90, statements: 90 },
    },
  },
});
