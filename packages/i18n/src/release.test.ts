import { describe, expect, it } from "vitest";
import release from "./release.json";
import {
  languageOnOpen,
  languageToUse,
  offeredLanguages,
  germanFoodsOffered,
} from "./release";

const HIDDEN = offeredLanguages(true, false);
const SHOWN = offeredLanguages(true, true);

describe("while German is hidden in production", () => {
  it("offers English only there, and German on every other stage", () => {
    expect(HIDDEN).toEqual(["en"]);
    expect(offeredLanguages(false, false)).toEqual(["en", "de"]);
  });

  it("uses English for a German phone or account, and saves nothing", () => {
    expect(languageOnOpen(null, ["de-DE"], HIDDEN)).toEqual({
      use: "en",
      save: false,
    });
    expect(languageOnOpen("de", ["de-DE"], HIDDEN)).toEqual({
      use: "en",
      save: false,
    });
    expect(languageToUse("de", HIDDEN)).toBe("en");
  });
});

describe("once German is out", () => {
  it("is out now", () => {
    expect(release.germanInProduction).toBe(true);
    expect(offeredLanguages(true)).toEqual(["en", "de"]);
  });

  it("follows the phone and saves it for an account with no language", () => {
    expect(languageOnOpen(null, ["de-AT", "en-GB"], SHOWN)).toEqual({
      use: "de",
      save: true,
    });
    expect(languageOnOpen(null, ["fr-FR"], SHOWN)).toEqual({
      use: "en",
      save: true,
    });
  });

  it("keeps a saved language, whatever the phone is set to", () => {
    expect(languageOnOpen("en", ["de-DE"], SHOWN)).toEqual({
      use: "en",
      save: false,
    });
    expect(languageToUse("de", SHOWN)).toBe("de");
  });

  it("saves nothing when the server didn't say", () => {
    expect(languageOnOpen(undefined, ["de-DE"], SHOWN).save).toBe(false);
  });

  it("reads anything unknown as English", () => {
    for (const saved of [null, undefined, "fr", 3])
      expect(languageToUse(saved, SHOWN)).toBe("en");
  });
});

describe("Germany as a food market", () => {
  it("is offered in production now", () => {
    expect(release.germanFoodsInProduction).toBe(true);
    expect(germanFoodsOffered(true)).toBe(true);
  });

  it("stays out of production while its own switch is off", () => {
    expect(germanFoodsOffered(true, false)).toBe(false);
    expect(germanFoodsOffered(false, false)).toBe(true);
  });
});
