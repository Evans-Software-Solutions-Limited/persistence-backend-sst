import { setCurrentLanguage } from "@persistence/i18n";
import {
  dayLabel,
  displayLocale,
  fixedNumber,
  formatLitres,
  formatVolume,
  formatWeight,
  itemLabel,
  plainNumber,
  referenceName,
  timeGreeting,
  weightInputToKg,
  weightToInputText,
} from "..";
import { formatHeightInput, parseHeightInput } from "../height-input";
import {
  editTypedNumber,
  parseTypedInteger,
  parseTypedNumber,
} from "../typed-number";

const german = () => setCurrentLanguage("de");
afterEach(() => setCurrentLanguage("en"));

describe("numbers follow the language (PER-246)", () => {
  it("writes English as toFixed and String do", () => {
    expect(fixedNumber(1234.5, 2)).toBe("1234.50");
    expect(plainNumber(1234.5)).toBe("1234.5");
    expect(formatWeight(72.5, "kg")).toBe("72.5 kg");
    expect(formatVolume(850.4, "kg")).toBe("850 kg");
    expect(formatVolume(1000, "lb")).toBe("2,205 lb");
    expect(formatLitres(1.25)).toBe("1.25");
  });

  it("writes German with a comma, and a point between thousands", () => {
    german();
    expect(fixedNumber(1234.5, 2)).toBe("1234,50");
    expect(plainNumber(1234.5)).toBe("1234,5");
    expect(formatWeight(72.5, "kg")).toBe("72,5 kg");
    expect(formatVolume(6400, "kg")).toBe("6,4 t");
    expect(formatVolume(1000, "lb")).toBe("2.205 lb");
    expect(formatLitres(1.25)).toBe("1,25");
    expect(formatLitres(2)).toBe("2,0");
  });

  it("passes on what isn't a number", () => {
    german();
    expect(fixedNumber(Number.NaN, 1)).toBe("NaN");
    expect(plainNumber(Number.POSITIVE_INFINITY)).toBe("Infinity");
  });

  it.each(["en", "de"] as const)(
    "reads back what it puts in a number field (%s)",
    (language) => {
      setCurrentLanguage(language);
      // Three decimals: the text that reads as a thousand in one of the two.
      for (const kg of [45.359, 1.125, 82.5, 100, 0.25])
        expect(weightInputToKg(weightToInputText(kg, "kg"), "kg")).toBe(kg);
      expect(parseHeightInput(formatHeightInput(178.25, "cm"), "cm")).toBe(
        178.25,
      );
    },
  );

  it("reads a thousand the way the language writes one", () => {
    expect(parseTypedNumber("1,000")).toBe(1000);
    german();
    expect(parseTypedNumber("1.000")).toBe(1000);
    expect(parseTypedInteger("1.000")).toBe(1000);
    expect(editTypedNumber("1.000")).toEqual({ text: "1.000", value: 1000 });
    expect(parseTypedNumber("82.5")).toBe(82.5);
  });
});

describe("dates and greetings", () => {
  const day = new Date(2026, 2, 25, 9);

  it("keeps the English", () => {
    expect(dayLabel("2026-03-25", day)).toBe("Today");
    expect(dayLabel("2026-03-23", day)).toBe("MONDAY · MAR 23");
    expect(displayLocale()).toBeUndefined();
    expect(displayLocale("en-GB")).toBe("en-GB");
  });

  it("says them in German", () => {
    german();
    expect(dayLabel("2026-03-25", day)).toBe("Heute");
    expect(dayLabel("2026-03-23", day)).toBe("MONTAG · 23. MÄRZ");
    expect(timeGreeting(day)).toBe("Guten Morgen");
    expect(timeGreeting(new Date(2026, 2, 25, 13))).toBe("Guten Tag");
    expect(timeGreeting(new Date(2026, 2, 25, 20))).toBe("Guten Abend");
    expect(displayLocale("en-GB")).toBe("de-DE");
    expect([itemLabel(1), itemLabel(5)]).toEqual(["1 Gerät", "5 Geräte"]);
  });
});

describe("referenceName", () => {
  it("leaves English as the server wrote it", () => {
    expect(referenceName("equipment", "cable machine")).toBe("cable machine");
  });

  it("translates a known name, and shows an unknown one as it is", () => {
    german();
    expect(referenceName("muscleGroup", "Hip Flexors")).toBe("Hüftbeuger");
    expect(referenceName("equipment", "TRX / Suspension Trainer")).toBe(
      "TRX / Schlingentrainer",
    );
    expect(
      referenceName("goalDescription", "Weight Loss", "Focus on fat loss"),
    ).toBe("Schwerpunkt auf Fettabbau und Körperzusammensetzung");
    expect(referenceName("equipment", "Atlas Stone")).toBe("Atlas Stone");
    expect(referenceName("goal", "…")).toBe("…");
  });
});
