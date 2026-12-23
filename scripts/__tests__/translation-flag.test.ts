import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { translationEnvironment } from "../../infra/translationFlag";

/** PER-246: people's messages are only translated where it is switched on. */
const root = resolve(import.meta.dirname, "../..");
const read = (...path: string[]) => readFileSync(join(root, ...path), "utf8");
const value = (stage: string, setting?: string) =>
  translationEnvironment(stage, setting).TRANSLATION_ENABLED;

describe("the translation switch", () => {
  it.each([undefined, "", " ", "false", "0", "OFF"])(
    "is off on staging for %j",
    (setting) => expect(value("staging", setting)).toBe(""),
  );
  it.each(["true", "1", " On "])("is on for staging with %j", (setting) =>
    expect(value("staging", setting)).toBe("1"),
  );
  it.each([undefined, "true", "1", "on"])(
    "is always off in production, even with %j",
    (setting) => expect(value("production", setting)).toBe(""),
  );
  it("stops the deploy on a typo", () => {
    expect(() => value("staging", "ture")).toThrow("TRANSLATION_ENABLED");
  });

  it("is set the same way on the API and the worker, and nowhere else", () => {
    const setters = readdirSync(join(root, "infra")).filter(
      (file) =>
        file.endsWith(".ts") &&
        /translationEnvironment\(\$app\.stage, process\.env\.TRANSLATION_ENABLED\)/.test(
          read("infra", file),
        ),
    );
    expect(setters).toEqual(["api.ts", "translation.ts"]);
  });

  it("is set on both workers", () => {
    const file = read("infra", "translation.ts");
    expect(file.match(/\.subscribe\(/g)).toHaveLength(2);
    expect(file.match(/translationEnvironment\(\$app\.stage/g)).toHaveLength(2);
  });

  it("gives the workers no way to use Bedrock", () => {
    const worker = read("infra", "translation.ts");
    expect(worker).not.toMatch(/bedrock:|AI_PROVIDER|permissions/);
    expect(worker).toContain("ANTHROPIC_API_KEY: anthropicApiKey.value");
  });
});
