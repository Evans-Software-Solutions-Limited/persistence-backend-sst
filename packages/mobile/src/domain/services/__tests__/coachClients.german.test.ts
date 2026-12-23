import { setCurrentLanguage } from "@persistence/i18n";
import {
  COACH_SHARE_ROWS,
  NOT_SHARED,
  notSharedLine,
} from "@/domain/models/coachSharing";
import {
  coachLabel,
  coachMention,
  readyLine,
} from "@/domain/models/myCoaching";
import {
  CLIENT_FILTERS,
  checkInLine,
  seatsEyebrow,
} from "../clientRoster.service";
import { MEASURES, bodyHero } from "../coachClientBody.service";
import { habitTitle } from "../coachClientHabits.service";
import { activeAgo, clientHeaderView } from "../coachClientHeader.service";
import { NOTE_FILTERS, NOTE_PILL } from "../coachClientNotes.service";
import {
  nutritionBars,
  nutritionHeading,
  planLine,
  plansLabel,
  weightView,
} from "../coachClientOverview.service";
import {
  SECTION_TITLE,
  expiresLine,
  firstName,
  formMeta,
  planMeta,
  programmeMeta,
  resourceKind,
  ruleShort,
  ruleSummary,
  type EffectiveRule,
} from "../coachClientProfiles.service";
import {
  changeText as changeLine,
  dayLabel,
  dayMonth,
  minutesText,
  recordValue,
  volumeText,
} from "../coachClientSections.service";
import { coachTabPlanVM } from "../coachTabPlan.service";
import {
  changeText,
  liftedText,
  musclesText,
  prDate,
  recordResult,
  setsText,
  strengthLabel,
  weightText,
  workedLabel,
} from "../coachTrainingReview.service";
import { summaryRange, weeklySummaryView } from "../coachWeeklySummary.service";

/** PER-246: a coach's client pages in German, plurals and dates included. */
describe("coach client services in German", () => {
  beforeEach(() => setCurrentLanguage("de"));
  afterEach(() => setCurrentLanguage("en"));

  const NOW = new Date(2026, 9, 28, 12).getTime();
  const at = (day: number) => new Date(2026, 9, day, 9).toISOString();
  const TREND = [
    { date: "2026-10-01", weightKg: 82.5 },
    { date: "2026-10-20", weightKg: 81.4 },
  ] as unknown as Parameters<typeof weightView>[0];

  it("the Clients list: filters, seats and check-ins", () => {
    expect(CLIENT_FILTERS.map((f) => f.label)).toEqual([
      "Alle",
      "Handlungsbedarf",
      "Zu prüfen",
      "Läuft aus",
    ]);
    expect(seatsEyebrow(14, 20)).toBe("14 VON 20 PLÄTZEN");
    expect(seatsEyebrow(1, 1)).toBe("1 VON 1 PLATZ");
    expect(seatsEyebrow(3, null)).toBe("3 AKTIV");
    expect(checkInLine({ state: "overdue", at: at(25) }, NOW)?.text).toBe(
      "3 T. überfällig",
    );
    expect(checkInLine({ state: "toReview", at: at(26) }, NOW)?.text).toBe(
      "Mo · zu prüfen",
    );
    expect(checkInLine({ state: "reviewed", at: at(1) }, NOW)?.text).toBe(
      "1. Okt. · geprüft",
    );
  });

  it("the client page header", () => {
    const ago = (mins: number) =>
      activeAgo(new Date(NOW - mins * 60_000).toISOString(), new Date(NOW));
    expect([0, 5, 180, 3000, 30_000].map(ago)).toEqual([
      "gerade aktiv",
      "aktiv vor 5 Min.",
      "aktiv vor 3 Std.",
      "aktiv vor 2 T.",
      "aktiv vor 2 Wo.",
    ]);
    const view = clientHeaderView({
      ageYears: 34,
      heightCm: 178.5,
      trend: TREND,
      fallbackWeightKg: null,
      unit: "kg",
      lastSeenAt: null,
      thisWeek: { workoutsCompleted: 2, workoutsPlanned: 4 },
      programme: { week: 3, totalWeeks: 8, name: "Kraft" },
      delivery: "in_person",
      now: new Date(NOW),
    } as unknown as Parameters<typeof clientHeaderView>[0]);
    expect(view.meta).toBe("34 · 178,5 cm · 81,4 kg");
    expect(view.compact).toBe("Kraft · Wo. 3/8 · 81,4 kg");
    expect(view.pills.map((p) => p.text)).toEqual([
      "2 von 4",
      "WO. 3/8",
      "Vor Ort",
    ]);
  });

  it("the Overview: plans, nutrition and weight", () => {
    expect(planLine(null, []).sub).toBe("Noch kein Programm");
    expect(plansLabel(1)).toBe("1 Plan");
    expect(plansLabel(2)).toBe("2 Pläne");
    expect(nutritionHeading({ daysOnTarget: 1, daysCounted: 1 })).toBe(
      "Ernährung · 1 von 1 Tag im Ziel",
    );
    expect(nutritionHeading({ daysOnTarget: 4, daysCounted: 6 })).toBe(
      "Ernährung · 4 von 6 Tagen im Ziel",
    );
    const [bar] = nutritionBars([
      { date: "2026-10-28", kcal: 1850, targetKcal: 2100, result: "under" },
    ] as Parameters<typeof nutritionBars>[0]);
    expect(bar!.label).toBe("Mi, 1.850 von 2.100 kcal, darunter");
    const { heading, spark } = weightView(TREND, 80.5, "kg");
    expect(heading).toBe("Gewicht · 81,4 kg");
    expect(spark!.targetLabel).toBe("Ziel 80,5");
    expect(spark!.label).toBe(
      "Gewicht von 82,5 kg am 1. Okt. bis 81,4 kg am 20. Okt., Ziel 80,5 kg",
    );
  });

  it("the Body tab", () => {
    expect(MEASURES.map((m) => m.label)).toEqual([
      "Gewicht",
      "Körperfett",
      "Taille",
      "Brust",
      "Arm",
      "Oberschenkel",
    ]);
    const hero = bodyHero(TREND, { targetKg: null, targetDate: null }, "kg");
    expect(hero!.weight).toBe("81,4");
    expect(hero!.chart!.label).toBe(
      "Gewicht von 82,5 kg am 1. Okt. bis 81,4 kg am 20. Okt.",
    );
  });

  it("the muscle boards", () => {
    expect(setsText(1)).toBe("1 Satz");
    expect(setsText(2)).toBe("2 Sätze");
    expect(liftedText(0)).toBe("Körpergewicht");
    expect(liftedText(12_400)).toBe("12,4 t");
    expect(liftedText(12_400, "lb")).toBe("27.337 lb");
    expect(weightText(82.5)).toBe("82,5 kg");
    expect(changeText(-1.2)).toBe("−1,2%");
    expect(recordResult("max_reps", 12)).toBe("12 Wdh.");
    expect(prDate("2026-10-28T10:00:00Z", "Europe/London")).toBe(
      "Mi., 28. Okt.",
    );
    // A muscle is a noun, so it keeps its capital inside a sentence.
    expect(musclesText(["quads", "chest"])).toBe("Quadrizeps · Brust");
    type Review = Parameters<typeof workedLabel>[0];
    const review = (worked: object[]) =>
      ({ worked, prsHit: [] }) as unknown as Review;
    expect(workedLabel(review([]))).toBe(
      "In den letzten 7 Tagen keine Muskeln trainiert.",
    );
    expect(
      workedLabel(
        review([
          { muscle: "quads", hardSets: 14 },
          { muscle: "chest", hardSets: 9 },
        ]),
      ),
    ).toBe(
      "Trainierte Muskeln in den letzten 7 Tagen. Am meisten: Quadrizeps 14 Sätze, Brust 9.",
    );
    expect(
      strengthLabel([
        { muscle: "quads", change1RmPct: 2.5, record: true },
        { muscle: "back", change1RmPct: -1.2 },
      ] as unknown as Parameters<typeof strengthLabel>[0]),
    ).toBe("Kraft über 4 Wochen. Quadrizeps +2,5%, Rekord; Rücken −1,2%.");
  });

  it("the AI weekly summary's dates", () => {
    expect(summaryRange("2026-10-28")).toBe("22.–28. Okt.");
    expect(summaryRange("2026-11-03")).toBe("28. Okt.–3. Nov.");
    const view = weeklySummaryView({
      data: {
        state: "ready",
        summary: "Gute Woche.",
        coversDate: "2026-10-28",
        generatedAt: new Date(NOW - 3 * 3_600_000).toISOString(),
      },
      error: null,
      online: true,
      now: NOW,
    } as unknown as Parameters<typeof weeklySummaryView>[0]);
    expect(view).toMatchObject({ updated: "Vor 3 Std. aktualisiert" });
  });

  it("setting up a client", () => {
    const rule = (over: Partial<EffectiveRule>) =>
      ({
        trigger: "weekly",
        weekday: 1,
        timeLocal: "09:00",
        dueAfterHours: 24,
        reminders: [],
        ...over,
      }) as EffectiveRule;
    const reminder = {} as EffectiveRule["reminders"][number];
    expect(ruleSummary(rule({ reminders: [reminder] }))).toBe(
      "Wöchentlich · Mo 09:00 · 1 Erinnerung",
    );
    expect(ruleShort(rule({ reminders: [reminder, reminder] }))).toBe(
      "Mo 09:00 · 2 Erinnerungen",
    );
    expect(formMeta(undefined)).toBe("0 Fragen · ca. 1 Min.");
    expect(
      planMeta({ meals: [{}], totals: { kcal: 2150 } } as Parameters<
        typeof planMeta
      >[0]),
    ).toBe("1 Mahlzeit · ca. 2.150 kcal");
    expect(
      programmeMeta({
        durationWeeks: 8,
        daysPerWeek: 3,
        workoutCount: 12,
      } as Parameters<typeof programmeMeta>[0]),
    ).toBe("8 Wochen · 3 Workouts pro Woche · 12 Workouts");
    expect(resourceKind(undefined)).toBe("Material");
    expect([0, 1, 6].map(expiresLine)).toEqual([
      "läuft heute ab",
      "läuft in 1 Tag ab",
      "läuft in 6 Tagen ab",
    ]);
    expect(SECTION_TITLE.meal_plan).toBe("Ernährungsplan");
    expect(firstName(" ")).toBe("diese Person");
  });

  it("training tab dates, amounts and changes", () => {
    expect(dayMonth("2026-10-24")).toBe("24. Okt.");
    expect(dayLabel("2026-10-28")).toBe("Mi, 28.");
    expect(volumeText(12_400)).toBe("12,4 t");
    expect(minutesText(2700)).toBe("45 Min.");
    expect(recordValue("max_volume", 640)).toBe("640 kg Volumen");
    type Change = Parameters<typeof changeLine>[0];
    const change = (c: object) => changeLine(c as unknown as Change);
    expect(change({ kind: "programme_added", name: null })).toBe(
      "Ein Programm hinzugefügt",
    );
  });

  it("notes, habits and what's shared", () => {
    expect(NOTE_FILTERS.map((f) => f.label)).toEqual([
      "Alle",
      "Privat",
      "Kurznachrichten",
    ]);
    expect(NOTE_PILL.session).toBe("Einheit");
    expect(
      habitTitle({ label: "Wasser", unit: "L", targetValue: 2.5 } as Parameters<
        typeof habitTitle
      >[0]),
    ).toBe("Wasser 2,5 l");
    expect(COACH_SHARE_ROWS.map((r) => r.label)).toEqual([
      "Workouts und Rekorde",
      "Essen und Kalorien",
      "Gewicht und Körper",
      "Fortschrittsfotos",
      "Schlaf- und Herzdaten",
    ]);
    expect(notSharedLine("Sam")).toContain("Nur Sam kann das ändern");
    // The server's own word: compared, never shown.
    expect(NOT_SHARED).toBe("Not shared");
  });

  it("the athlete's coach tab", () => {
    const vm = (over: object) =>
      coachTabPlanVM({
        coachFirstName: "",
        programme: { state: "known", value: null },
        mealPlan: { state: "known", value: null },
        online: true,
        ...over,
      } as Parameters<typeof coachTabPlanVM>[0]).note;
    expect(vm({})).toBe(
      "Noch kein Programm oder Ernährungsplan von deinem Coach.",
    );
    expect(vm({ mealPlan: { state: "unknown", failed: true } })).toBe(
      "Dein Ernährungsplan konnte nicht geladen werden. Zieh nach unten, um es noch einmal zu versuchen.",
    );
    expect(vm({ programme: { state: "unknown" }, online: false })).toBe(
      "Dein Programm erscheint hier, sobald du wieder online bist.",
    );
    expect(coachMention("")).toBe("deinem Coach");
    expect(coachLabel("")).toBe("Dein Coach");
    expect(
      readyLine({
        sections: [
          { section: "programme", label: "", count: 1 },
          { section: "starter_form", label: "", count: 2 },
          { section: "nutrition_target", label: "", count: 1 },
          { section: "meal_plan", label: "", count: 1 },
          { section: "welcome_message", label: "", count: 1 },
        ],
        programmes: [{ name: "Kraft", workouts: 4 }],
        plans: [],
        forms: [],
      }),
    ).toBe(
      [
        "Programm Kraft",
        "2 Formulare",
        "Kalorienziel",
        "1 Ernährungsplan",
        "Willkommensnachricht",
      ].join(" · "),
    );
  });
});
