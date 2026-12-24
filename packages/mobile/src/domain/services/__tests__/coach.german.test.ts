import { setCurrentLanguage } from "@persistence/i18n";
import type { CoachPractice } from "@/domain/models/coachPractice";
import type { NutritionPlan } from "@/domain/models/nutritionPlans";
import { quickEditResolver } from "@/ui/forms/quickEditForms";
import { NOTE_MAX, coachNoteResolver } from "@/ui/forms/coachPlanForms";
import {
  calorieFigure,
  dayName,
  notTracked,
  trainingFigure,
} from "../adherence.service";
import {
  KIND_LABEL,
  PILL_LABEL,
  STATUS_LABEL,
  lengthLabel,
  longDay,
  reminderLabel,
  weekTitle,
  weekdaysLabel,
} from "../coachCalendar.service";
import {
  assignedLabel,
  calorieLine,
  clientsPill,
  librarySubline,
  sentAgo,
} from "../coachMealPlans.service";
import {
  CHANNEL_LABELS,
  FEED_TYPES,
  SETTINGS_ROWS,
  TODAY_FILTERS,
  quietSummary,
} from "../coachNotifications.service";
import { quickEditErrorCopy, restNotice } from "../coachQuickEdit.service";
import { monthName, practiceDelta } from "../coachYou.service";

/** PER-246: the coach's words in German, plurals and dates included. */
describe("coach services in German", () => {
  beforeEach(() => setCurrentLanguage("de"));
  afterEach(() => setCurrentLanguage("en"));

  it("writes dates, lengths and lists the German way", () => {
    const wed = new Date(2026, 9, 28);
    expect(longDay(wed)).toBe("Mi, 28. Okt.");
    expect(weekTitle(new Date(2026, 9, 26))).toBe("KW 44 · 26. Okt. – 1. Nov.");
    expect(weekdaysLabel([1])).toBe("Mo");
    expect(weekdaysLabel([1, 4])).toBe("Mo und Do");
    expect(weekdaysLabel([1, 3, 4])).toBe("Mo, Mi und Do");
    expect(lengthLabel(45)).toBe("45 Min.");
    expect(lengthLabel(90)).toBe("1 Std. 30 Min.");
    expect(reminderLabel(60)).toBe("1 Std.");
    expect(monthName("2026-03-01")).toBe("März");
    expect(dayName("2026-10-28")).toBe("Mi");
  });

  it("labels are read when shown, not when the file loads", () => {
    expect(KIND_LABEL.in_person).toBe("Vor Ort");
    expect(STATUS_LABEL.declined).toBe("Abgelehnt");
    expect(PILL_LABEL.next).toBe("Als Nächstes");
    expect(CHANNEL_LABELS.both).toBe("Mitteilung und E-Mail");
    const shown = [...FEED_TYPES, ...TODAY_FILTERS, ...SETTINGS_ROWS].map(
      (row) => row.label,
    );
    setCurrentLanguage("en");
    const english = [...FEED_TYPES, ...TODAY_FILTERS, ...SETTINGS_ROWS].map(
      (row) => row.label,
    );
    const same = shown.filter((label, i) => label === english[i]);
    expect(
      same.filter((label) => !/^(Workouts?|Check-ins?)$/.test(label)),
    ).toEqual([]);
  });

  it("counts take the right form", () => {
    expect(clientsPill(1).text).toBe("Bei 1 Kunden");
    expect(clientsPill(3).text).toBe("Bei 3 Kunden");
    const now = new Date(2026, 9, 28, 12);
    expect(sentAgo(new Date(2026, 9, 27, 9).toISOString(), now)).toMatch(
      /gesendet$/,
    );
    expect(sentAgo(new Date(2026, 9, 23, 9).toISOString(), now)).toBe(
      "Vor 5 Tagen gesendet",
    );
    expect(
      calorieLine({ daysOnTarget: 1, daysCounted: 1, daysNotLogged: 0 }),
    ).toBe("1 von 1 Tag im Ziel");
    expect(
      calorieLine({ daysOnTarget: 5, daysCounted: 7, daysNotLogged: 1 }),
    ).toBe("5 von 7 Tagen im Ziel · 1 nicht eingetragen");
    expect(
      librarySubline({
        meals: [{}],
        totals: { kcal: 1250, proteinG: 74, carbsG: 94, fatG: 18 },
      } as unknown as NutritionPlan),
    ).toBe("1 Mahlzeit · 74E 94K 18F");
    expect(assignedLabel()).not.toBe("Assigned");
  });

  it("a partly saved change says what stayed, for one and for many", () => {
    const said = (
      name: string | null,
      nextKept: boolean,
      keptDifferent: number,
    ) => restNotice(name, { nextKept, keptDifferent });
    expect(said("Sam Patel", false, 1)).toBe(
      "Gespeichert. 1 spätere Einheit im Programm von Sam hat eine andere Version und wurde nicht geändert.",
    );
    expect(said(null, false, 2)).toBe(
      "Gespeichert. 2 spätere Einheiten im Programm haben eine andere Version und wurden nicht geändert.",
    );
    expect(said("Sam Patel", true, 0)).toMatch(
      /^Für den Rest des Programms von Sam/,
    );
    expect(said(null, true, 0)).toMatch(
      /^Für den Rest des Programms gespeichert/,
    );
    expect(said("Sam Patel", true, 1)).toMatch(/1 spätere Einheit hat/);
    expect(said(null, true, 3)).toMatch(/3 spätere Einheiten haben/);
    expect(said("Sam Patel", false, 0)).toBeNull();
    expect(quickEditErrorCopy(undefined)).not.toMatch(/Couldn't|couldn't/);
  });

  it("the practice's change on last month, up and down", () => {
    const delta = (change: number) =>
      practiceDelta({
        month: { previousFrom: "2026-11-01" },
        activeClients: { count: 14, previous: 14 - change },
      } as unknown as CoachPractice).text;
    expect(delta(1)).toBe("+1 Kunde ggü. Nov.");
    expect(delta(2)).toBe("+2 Kunden ggü. Nov.");
    expect(delta(-1)).toBe("−1 Kunde ggü. Nov.");
  });

  it("figures and quiet hours", () => {
    expect(trainingFigure({ done: 3, target: null } as never)).toBe("3");
    expect(calorieFigure({ daysOnTarget: 6, daysCounted: 7 })).toBe("6/7");
    expect(notTracked()).toBe("Nicht erfasst");
    expect(
      quietSummary({ enabled: false, from: null, until: null } as never),
    ).toBe("Aus");
  });

  it("form messages are written in the language of the check", async () => {
    const check = async () =>
      (
        await coachNoteResolver(
          { note: "x".repeat(NOTE_MAX + 1) } as never,
          undefined,
          { fields: {}, shouldUseNativeValidation: false } as never,
        )
      ).errors as { note?: { message?: string } };
    expect((await check()).note?.message).toBe(
      `Die Notiz darf höchstens ${NOTE_MAX} Zeichen haben.`,
    );
    const edited = async (over: object) =>
      JSON.stringify(
        (
          await quickEditResolver(
            {
              exerciseId: "e",
              exerciseName: "",
              reps: [8],
              scope: "rest",
              ...over,
            } as never,
            undefined,
            { fields: {}, shouldUseNativeValidation: false } as never,
          )
        ).errors,
      );
    expect(await edited({ exerciseId: "" })).toContain("Wähle eine Übung");
    expect(await edited({ reps: [0] })).toContain("Wdh.");
    expect(await edited({ reps: [] })).toContain("Sätze");
    setCurrentLanguage("en");
    expect((await check()).note?.message).toBe(
      `Keep the note under ${NOTE_MAX} characters.`,
    );
  });
});
