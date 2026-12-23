import {
  isLanguage,
  languageFromLocales,
  localeOf,
  SUPPORTED_LANGUAGES,
} from "./languages";

describe("languages", () => {
  it("maps each language to the locale it is formatted in", () => {
    expect(SUPPORTED_LANGUAGES.map(localeOf)).toEqual(["en-GB", "de-DE"]);
  });

  it.each([
    [["de-DE"], "de"],
    [["de_AT", "en-GB"], "de"],
    [["fr-FR", "de-CH"], "de"],
    [["en-US", "de-DE"], "en"],
    [["fr-FR"], "en"],
    [[], "en"],
  ])("picks the first language we support from %j", (locales, language) => {
    expect(languageFromLocales(locales)).toBe(language);
  });

  it("accepts only the languages we ship", () => {
    expect(isLanguage("de")).toBe(true);
    expect(isLanguage("de-DE")).toBe(false);
    expect(isLanguage(null)).toBe(false);
  });
});
