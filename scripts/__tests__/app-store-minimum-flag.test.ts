import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { appStoreMinimumEnvironment } from "../../infra/appStoreMinimumFlag";

/** PER-164: only production takes the iPhone minimum from the App Store. */
const root = resolve(import.meta.dirname, "../..");
const read = (file: string) => readFileSync(resolve(root, file), "utf8");

describe("the App Store minimum", () => {
  it("is used in production and nowhere else", () => {
    expect(appStoreMinimumEnvironment("production").APP_STORE_MINIMUM).toBe(
      "1",
    );
    for (const stage of ["staging", "dev", "brad", "production-2"])
      expect(appStoreMinimumEnvironment(stage).APP_STORE_MINIMUM).toBe("");
  });

  it("reaches the API from the stage", () => {
    expect(read("infra/api.ts")).toContain(
      "...appStoreMinimumEnvironment($app.stage),",
    );
  });

  it("leaves the database as the only place a minimum is set", () => {
    for (const file of [
      "infra/api.ts",
      ".github/workflows/deploy-staging.yml",
      ".github/workflows/production-deploy.yml",
    ])
      expect(read(file)).not.toMatch(/APP_MIN_/);
  });
});
