import { setCurrentLanguage } from "@persistence/i18n";
import { buttonHeight, fitWord, wrapRow } from "../fitWord";

afterEach(() => setCurrentLanguage("en"));

describe("fitWord", () => {
  it("leaves every English label as it was", () => {
    for (const label of ["Cancel", "Sign out", "Signing out…"])
      expect(fitWord(label)).toEqual({});
  });

  it("keeps a single German word on one line, getting smaller if needed", () => {
    setCurrentLanguage("de");
    for (const label of ["Abbrechen", " Abmelden ", "Abmelden …"])
      expect(fitWord(label)).toEqual({
        numberOfLines: 1,
        adjustsFontSizeToFit: true,
        minimumFontScale: 0.45,
      });
  });

  it("lets several words wrap, and ignores anything that isn't text", () => {
    setCurrentLanguage("de");
    expect(fitWord("Session beenden")).toEqual({});
    expect(fitWord(undefined)).toEqual({});
    expect(fitWord(["Abbrechen"])).toEqual({});
  });
});

describe("buttonHeight", () => {
  it("is fixed in English, and grows with the label in German", () => {
    expect(buttonHeight(52)).toEqual({ height: 52 });
    setCurrentLanguage("de");
    expect(buttonHeight(52)).toEqual({
      height: "auto",
      minHeight: 52,
      paddingVertical: 2,
    });
  });
});

describe("wrapRow", () => {
  it("keeps a single row in English, and wraps in German", () => {
    expect(wrapRow()).toEqual({});
    setCurrentLanguage("de");
    expect(wrapRow()).toEqual({ flexWrap: "wrap" });
  });
});
