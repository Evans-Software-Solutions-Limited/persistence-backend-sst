import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { appStoreMinimumEnvironment } from "../../infra/appStoreMinimumFlag";

/** PER-164: the switch for taking the iPhone minimum from the App Store. */
const root = resolve(import.meta.dirname, "../..");
const read = (file: string) => readFileSync(resolve(root, file), "utf8");
const value = (stage: string, setting?: string) =>
  appStoreMinimumEnvironment(stage, setting).APP_MIN_IOS_FROM_APP_STORE;

describe("the App Store minimum switch", () => {
  it("is on in production unless it is turned off", () => {
    for (const setting of [undefined, "", "true", "1", " ON "])
      expect(value("production", setting)).toBe("1");
    for (const setting of ["false", "0", "Off"])
      expect(value("production", setting)).toBe("");
  });

  it("is never on anywhere else", () => {
    for (const stage of ["staging", "dev", "brad"])
      for (const setting of [undefined, "true"])
        expect(value(stage, setting)).toBe("");
  });

  it("fails the deploy on a typo", () => {
    expect(() => value("production", "flase")).toThrow(
      "APP_MIN_IOS_FROM_APP_STORE",
    );
  });

  it("reaches the API from the production deploy", () => {
    expect(read("infra/api.ts")).toMatch(
      /appStoreMinimumEnvironment\(\s*\$app\.stage,\s*process\.env\.APP_MIN_IOS_FROM_APP_STORE,?\s*\)/,
    );
    expect(read(".github/workflows/production-deploy.yml")).toContain(
      "APP_MIN_IOS_FROM_APP_STORE: ${{ vars.APP_MIN_IOS_FROM_APP_STORE || 'true' }}",
    );
  });
});
