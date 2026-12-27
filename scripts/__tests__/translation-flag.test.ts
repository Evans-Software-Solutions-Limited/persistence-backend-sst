import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { translationEnvironment } from "../../infra/translationFlag";

/** PER-246: people's messages are only translated where it is switched on. */
const root = resolve(import.meta.dirname, "../..");
const read = (...path: string[]) => readFileSync(join(root, ...path), "utf8");
const value = (setting?: string) =>
  translationEnvironment(setting).TRANSLATION_ENABLED;

describe("the translation switch", () => {
  it.each([undefined, "", " ", "false", "0", "OFF"])(
    "is off for %j",
    (setting) => expect(value(setting)).toBe(""),
  );
  it.each(["true", "1", " On "])("is on with %j", (setting) =>
    expect(value(setting)).toBe("1"),
  );
  it.each(["deploy-staging.yml", "production-deploy.yml"])(
    "is on unless the variable says otherwise in %s",
    (workflow) =>
      expect(read(".github", "workflows", workflow)).toContain(
        "TRANSLATION_ENABLED: ${{ vars.TRANSLATION_ENABLED || 'true' }}",
      ),
  );
  it("stops the deploy on a typo", () => {
    expect(() => value("ture")).toThrow("TRANSLATION_ENABLED");
  });

  it("is set the same way on the API and the worker, and nowhere else", () => {
    const setters = readdirSync(join(root, "infra")).filter(
      (file) =>
        file.endsWith(".ts") &&
        /translationEnvironment\(process\.env\.TRANSLATION_ENABLED\)/.test(
          read("infra", file),
        ),
    );
    expect(setters).toEqual(["api.ts", "translation.ts"]);
  });

  it("is set on both workers", () => {
    const file = read("infra", "translation.ts");
    expect(file.match(/\.subscribe\(/g)).toHaveLength(2);
    expect(file.match(/translationEnvironment\(process/g)).toHaveLength(2);
  });

  it("gives the workers no way to use Bedrock", () => {
    const worker = read("infra", "translation.ts");
    expect(worker).not.toMatch(/bedrock:|AI_PROVIDER|permissions/);
    expect(worker).toContain("ANTHROPIC_API_KEY: anthropicApiKey.value");
  });
});
