import { setCurrentLanguage } from "@persistence/i18n";
import {
  entryBasis,
  foodSourceLine,
  formatAmount,
  formatGrams,
  formatWeight,
  parseAmount,
} from "../foodView.service";

const ENTRY = {
  servings: 1,
  kcal: 100,
  proteinG: 1,
  carbsG: 2,
  fatG: 3,
};

describe("foodView.service in German", () => {
  afterEach(() => setCurrentLanguage("en"));

  it("writes and reads numbers the German way", () => {
    expect(formatAmount(1.25)).toBe("1.25");
    expect(formatGrams(1.24)).toBe("1.2");
    expect(formatWeight(1234)).toBe("1,234");

    setCurrentLanguage("de");

    expect(formatAmount(1.25)).toBe("1,25");
    expect(parseAmount(formatAmount(1.25))).toBe(1.25);
    expect(formatGrams(1.24)).toBe("1,2");
    expect(formatGrams(5)).toBe("5,0");
    expect(formatWeight(1234)).toBe("1.234");
  });

  it("names a logged portion and its source in German", () => {
    expect(entryBasis(ENTRY).options[0]!.label).toBe("1 portion");

    setCurrentLanguage("de");

    expect(entryBasis(ENTRY).options[0]!.label).toBe("1 Portion");
    expect(
      foodSourceLine({ scanned: true, food: { source: "user" } }).text,
    ).toBe("Gescannt · deine Lebensmittel");
    expect(
      foodSourceLine({ scanned: false, food: { source: "usda" } }).text,
    ).toBe("Quelle: USDA");
    expect(foodSourceLine({ scanned: false, food: { source: "" } }).text).toBe(
      "Aus der Lebensmitteldatenbank",
    );
    expect(foodSourceLine({ scanned: false, food: null }).text).toBe(
      "Schnelleintrag",
    );
  });
});
