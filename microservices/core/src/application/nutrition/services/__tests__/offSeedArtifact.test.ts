import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { LOCALE_OFF_TAG } from "../../mealprint/preferences/vocabulary";
import { mapOffProductToFood } from "../offMapper";

function findFromRoot(relativePath: string): string {
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 12; i++) {
    const candidate = resolve(dir, relativePath);
    if (existsSync(candidate)) return candidate;
    dir = resolve(dir, "..");
  }
  throw new Error(`Could not locate ${relativePath}`);
}

describe("OFF loader trust boundary", () => {
  const script = readFileSync(
    findFromRoot("packages/seed/src/loadOffMarkets.sh"),
    "utf8",
  )
    .split("\n")
    .filter((line) => !/^\s*(#|--)/.test(line))
    .join("\n");

  it("projects kJ, quality signals and every tag column from the Parquet schema", () => {
    expect(script).toContain("'energy-kj_100g'");
    expect(script).toContain("data_quality_info_tags AS data_quality_tags");
    for (const column of [
      "data_quality_errors_tags",
      "data_quality_warnings_tags",
      "allergens_tags",
      "categories_tags",
      "ingredients_analysis_tags",
    ]) {
      expect(script).toMatch(new RegExp(`^\\s+${column},$`, "m"));
    }
  });

  it("can load every market the app supports", () => {
    for (const tag of Object.values(LOCALE_OFF_TAG)) {
      expect(script).toContain(tag);
    }
  });

  // Real rows from the UK dump whose kcal contradicts their kJ.
  it.each([
    ["01851960", 203.3, 2.4000000953674316, 850.5999755859375, 11.3, 29.7, 2.4],
    [
      "5018605966459",
      357.1,
      9.489999771118164,
      1494.300048828125,
      9.4,
      77.5,
      0.2,
    ],
    ["9555387101471", 291.7, 2, 1220.4000244140625, 15, 11, 12],
  ])(
    "corrects and quarantines the audited product %s",
    (code, expectedKcal, kcal, kj, protein, carbs, fat) => {
      expect(
        mapOffProductToFood({
          code,
          product_name: "Audited product",
          nutriments: {
            "energy-kcal_100g": kcal,
            "energy-kj_100g": kj,
            proteins_100g: protein,
            carbohydrates_100g: carbs,
            fat_100g: fat,
          },
        }),
      ).toMatchObject({
        barcode: code,
        kcal: expectedKcal,
        nutritionDataValid: false,
        nutritionDataIssue: "energy_mismatch",
      });
    },
  );
});
