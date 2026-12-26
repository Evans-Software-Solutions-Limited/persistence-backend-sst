import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { modelRequests } from "./modelRequests";

/**
 * PER-246: AI answers in the reader's language. The English requests are
 * compared with the ones recorded before this existed.
 */

const db = vi.hoisted(() => ({ language: "de", reads: 0 }));
vi.mock("@persistence/db/client", () => ({
  getDb: () => ({
    select: () => ({
      from: () => ({
        where: async () => {
          db.reads += 1;
          return [{ id: "reader", language: db.language }];
        },
      }),
    }),
  }),
}));

import { answerLanguageFor } from "../answerLanguage";

// The off state: production while `release.json` has German switched off.
vi.mock("../../../../../../packages/i18n/src/release.json", () => ({
  default: { germanInProduction: false, germanFoodsInProduction: false },
}));

const recorded = JSON.parse(
  readFileSync(
    new URL("./fixtures/englishRequests.json", import.meta.url),
    "utf8",
  ),
) as Record<string, unknown>;

/** Numbers only, or words kept as the person or the web page wrote them. */
const NEVER_TRANSLATED = ["foodMacros", "recipeMacros", "recipeImport"];

/** The words each answer puts in front of a person. */
const READ_BY_A_PERSON: Record<string, string[]> = {
  photoEstimate: ["`name`", "`unit`", "`notes`"],
  textEstimate: ["`name`", "`unit`", "`notes`"],
  recipePhoto: ["`notes`"],
  equipmentScan: ["`label`", "`notes`"],
  loadoutRemap: ["`reason`"],
  mealSuggestion: ["`name`", "`reason`"],
  cheatMeal: ["`name`", "`reason`"],
  eatingOut: ["`name`", "`reason`"],
  dayPlan: ["`name`", "`reason`"],
  dayPlanOwnMeals: ["`name`", "`reason`"],
  mealSwap: ["`name`", "`reason`"],
  coachSummary: ["`headline`", "`text`", "`ask`"],
};

type Block = { type: string; text?: string };
type Request = { messages: Array<{ content: Block[] }> };
const promptOf = (request: unknown) =>
  (request as Request).messages[0].content
    .map((block) => block.text ?? "")
    .join("\n");

/** The request with the lines about the answer's language taken out. */
function withoutLanguage(request: unknown): unknown {
  const copy = structuredClone(request) as Request;
  for (const block of copy.messages[0].content)
    if (block.text)
      block.text = block.text.replace(
        /\n\nANSWER LANGUAGE: [^\n]*\nEverything else stays[^\n]*(?:\n(?:Do not|The title)[^\n]*)?/,
        "",
      );
  return copy;
}

afterEach(() => {
  vi.unstubAllEnvs();
  db.reads = 0;
  db.language = "de";
});

describe("while German is hidden", () => {
  it("a reader who saved German gets exactly the requests sent before, and no profile is read", async () => {
    vi.stubEnv("SHOW_UNRELEASED_LANGUAGES", "");
    const reader = await answerLanguageFor("reader");
    expect(reader).toEqual({});
    expect(await modelRequests(reader)).toEqual(recorded);
    expect(db.reads).toBe(0);
  });
});

describe("with German on offer", () => {
  it("an English reader still gets exactly the same requests", async () => {
    vi.stubEnv("SHOW_UNRELEASED_LANGUAGES", "1");
    db.language = "en";
    const reader = await answerLanguageFor("reader");
    expect(reader).toEqual({});
    expect(await modelRequests(reader)).toEqual(recorded);
    expect(await modelRequests({ language: "en" })).toEqual(recorded);
  });

  it("a German reader's requests ask for German, for the text a person reads, and change nothing else", async () => {
    vi.stubEnv("SHOW_UNRELEASED_LANGUAGES", "1");
    const reader = await answerLanguageFor("reader");
    expect(reader).toEqual({ language: "de" });
    const sent = await modelRequests(reader);

    expect(Object.keys(sent).sort()).toEqual(
      [...Object.keys(READ_BY_A_PERSON), ...NEVER_TRANSLATED].sort(),
    );
    for (const [name, fields] of Object.entries(READ_BY_A_PERSON)) {
      const line = promptOf(sent[name])
        .split("\n")
        .filter((l) => l.startsWith("ANSWER LANGUAGE: German"));
      expect(line, name).toHaveLength(1);
      for (const field of fields) expect(line[0], name).toContain(field);
      expect(withoutLanguage(sent[name]), name).toEqual(recorded[name]);
    }
    for (const name of NEVER_TRANSLATED)
      expect(sent[name], name).toEqual(recorded[name]);
  });
});

it("every file that calls a model is covered above", () => {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const callers = readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".ts") && !file.includes("__tests__"))
    .filter((file) =>
      /\b(?:createWithRetry|createSingleAttempt|messages\.create)\(/.test(
        readFileSync(root + file, "utf8"),
      ),
    )
    .sort();
  // A new one needs a call in `modelRequests.ts` and a line above.
  expect(callers).toEqual([
    "loadout/engine/remapModel.ts",
    "loadout/scan/equipmentScanModel.ts",
    "nutrition/mealprint/ai/planModel.ts",
    "nutrition/mealprint/ai/suggestModel.ts",
    "nutrition/services/aiBedrockClient.ts",
    "nutrition/services/aiEstimation.ts",
    "nutrition/services/recipeExtraction.ts",
    "recipes/services/aiRecipeFromText.ts",
    "trainers/services/clientSummaryAi.ts",
    // Always told which language to write in: see `translationPrompt`.
    "translation/translator.ts",
  ]);
});
