import { setCurrentLanguage } from "@persistence/i18n";

import type { Question } from "@/domain/models/coachForms";
import {
  SHARING_AREA_ROWS,
  sharingSummary,
} from "@/domain/models/sharingAreas";
import { parseTypedNumber } from "@/shared/utils/typed-number";
import { answerText } from "../athleteFormHistory.service";
import {
  dayTime,
  dueLine,
  joinHeadline,
  lateNote,
  offlineLine,
  sizeLine,
} from "../athleteForms.service";
import { prefillAnswers } from "../formPrefill.service";
import { photoDateLabel } from "../progressPhotos.service";

// Thursday 26 Nov 2026, 09:00 local.
const NOW = new Date(2026, 10, 26, 9, 0);
const at = (d: number, h = 12) => new Date(2026, 10, d, h, 0).toISOString();

const q = (
  type: Question["type"],
  extra: Partial<Question> = {},
): Question => ({
  id: type,
  type,
  prompt: type,
  required: false,
  ...extra,
});

afterEach(() => setCurrentLanguage("en"));

describe("athlete form text", () => {
  it("keeps the English weekdays", () => {
    expect(dayTime(at(23), NOW)).toBe("Mon 12:00");
    expect(lateNote({ closesAt: at(29) }, NOW)).toBe(
      "You can still send it until Sunday",
    );
  });

  it("writes German due lines, weekdays and counts", () => {
    setCurrentLanguage("de");
    expect(dueLine({ dueAt: at(27), status: "pending" }, NOW).text).toBe(
      "Morgen fällig 12:00",
    );
    expect(dayTime(at(23), NOW)).toBe("Mo 12:00");
    expect(lateNote({ closesAt: at(29) }, NOW)).toBe(
      "Du kannst es noch bis Sonntag senden",
    );
    expect(sizeLine([q("scale")])).toBe("1 Frage · ca. 1 Min.");
    expect(sizeLine([q("scale"), q("number")])).toBe("2 Fragen · ca. 1 Min.");
    expect(joinHeadline(1)).toBe("Ein Formular zum Start");
    expect(joinHeadline(2)).toBe("Zwei Formulare zum Start");
    expect(offlineLine(["Check-in"])).toContain("Check-in ist auf diesem");
  });

  it("shows a stored answer in German without changing it", () => {
    setCurrentLanguage("de");
    expect(answerText(q("yes_no"), true)).toBe("Ja");
    expect(answerText(q("number", { unit: "kg" }), 82.5)).toBe("82,5 kg");
    // A coach's own choice is never translated.
    expect(answerText(q("single_choice"), "Yes")).toBe("Yes");
  });

  it("fills a number field with a comma that reads back", () => {
    setCurrentLanguage("de");
    const [filled] = prefillAnswers(
      [q("number", { prefill: "weight" })],
      "weekly",
      {
        trainingLogSince: null,
        trainingLog: () => [],
        bodyTrend: [
          { date: "2026-11-25", measuredAt: at(25), weightKg: 82.4 } as never,
        ],
      },
      NOW,
    );
    expect(filled!.value).toBe("82,4");
    expect(parseTypedNumber(filled!.value)).toBe(82.4);
  });

  it("writes photo dates in German order and keeps the English", () => {
    expect(photoDateLabel("2026-09-03", true)).toBe("3 Sep 2026");
    setCurrentLanguage("de");
    expect(photoDateLabel("2026-10-25")).toBe("25. Okt.");
    expect(photoDateLabel("2026-12-16", true)).toBe("16. Dez. 2026");
  });

  it("names sharing areas in the language at the time of reading", () => {
    const areas = {
      workouts: true,
      food: true,
      body: false,
      habits: false,
      photos: false,
      sleep: false,
    };
    expect(sharingSummary(areas)).toBe("Workouts, food");
    setCurrentLanguage("de");
    expect(sharingSummary(areas)).toBe("Workouts, Essen");
    expect(SHARING_AREA_ROWS[1]!.label).toBe("Essen und Kalorien");
  });
});
