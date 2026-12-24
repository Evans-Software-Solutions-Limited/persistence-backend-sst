import { shownCoachText } from "../coachText.service";

const tr = (
  id: string,
  text: string,
  sourceLanguage: string | null = "de",
) => ({
  id,
  text,
  sourceLanguage,
});
const none: ReadonlySet<string> = new Set();

describe("shownCoachText", () => {
  it("translates each part it can and leaves the rest as written", () => {
    const parts = [
      { original: "Gut", translation: tr("a", "Good") },
      { original: "RPE 8" },
      { original: "Los", translation: null },
    ];
    expect(shownCoachText(parts, "en", none)).toEqual({
      texts: ["Good", "RPE 8", "Los"],
      line: { ids: ["a"], from: "de", showsOriginal: false },
    });
    expect(shownCoachText(parts, "en", new Set(["a"]))).toMatchObject({
      texts: ["Gut", "RPE 8", "Los"],
      line: { showsOriginal: true },
    });
  });

  it("lists a shared translation once", () => {
    const same = { original: "Gut", translation: tr("a", "Good") };
    expect(shownCoachText([same, same], "en", none).line?.ids).toEqual(["a"]);
  });

  it("names no language it has no name for", () => {
    for (const source of ["fr", null]) {
      const part = { original: "Bien", translation: tr("a", "Good", source) };
      expect(shownCoachText([part], "en", none).line).toMatchObject({
        from: null,
      });
    }
  });
});
