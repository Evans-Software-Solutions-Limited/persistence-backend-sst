import { setCurrentLanguage } from "@persistence/i18n";
import type {
  ClientForm,
  CoachForm,
  FormResponse,
  FormSchedule,
  Question,
} from "@/domain/models/coachForms";
import type { CoachResource } from "@/domain/models/coachResources";
import type { ProgramSummary } from "@/domain/models/program";
import type { Workout } from "@/domain/models/workout";
import {
  assignedLine,
  singleWorkoutMeta,
  workoutMeta,
  workoutStatus,
} from "../coachClientProgrammes.service";
import {
  DAY_CHIPS,
  PREFILL_LABELS,
  QUESTION_TYPE_LABELS,
  TRIGGER_LABELS,
  WEEKDAYS_LONG,
  WEEKDAYS_SHORT,
  clientRuleSubtitle,
  dailyDayLabel,
  dayMonth,
  formatAnswer,
  groupLibrary,
  historyRows,
  hoursAfterLabel,
  momentLabel,
  optionName,
  questionSubtitle,
  recentDay,
  responseSummary,
  scheduleSubtitle,
  sentToRows,
  shortDate,
} from "../coachForms.service";
import { programmeLine } from "../coachLibrarySearch.service";
import {
  defaultImageTitle,
  formatBytes,
  openedLabel,
  resourceMeta,
  resourcesOffMessage,
  sharedLine,
  sharedWithLine,
} from "../coachResources.service";
import { workoutLibraryLine } from "../coachWorkoutLibrary.service";

const NOW = new Date("2026-10-28T12:00:00"); // Wed 28 Oct 2026, local
const SUNDAY = "2026-10-25T10:00:00";

const question = (over: Partial<Question>): Question => ({
  id: "q",
  type: "number",
  prompt: "Weight",
  required: false,
  ...over,
});

function form(id: string, questions: Question[]): CoachForm {
  return {
    id,
    title: id,
    description: null,
    templateKey: null,
    available: true,
    revision: 1,
    archivedAt: null,
    createdAt: SUNDAY,
    updatedAt: SUNDAY,
    version: { id: `${id}-v`, version: 1, createdAt: SUNDAY, questions },
  };
}

function schedule(
  formId: string,
  trigger: FormSchedule["trigger"],
  over: Partial<FormSchedule> = {},
): FormSchedule {
  return {
    id: `${formId}-${trigger}`,
    formId,
    trigger,
    audience: "all_clients",
    weekday: trigger === "weekly" ? 7 : null,
    timeLocal: trigger === "weekly" ? "09:00" : null,
    dueAfterHours: null,
    reminders: [],
    status: "active",
    revision: 1,
    clients: [],
    createdAt: SUNDAY,
    updatedAt: SUNDAY,
    ...over,
  };
}

function response(over: Partial<FormResponse> = {}): FormResponse {
  return {
    id: "r",
    requestId: "rq",
    formId: "f",
    title: "Check-in",
    trigger: "weekly",
    periodKey: "p",
    sentAt: SUNDAY,
    submittedAt: SUNDAY,
    late: false,
    answers: { energy: 4, sleep: 6.5 },
    reviewedAt: null,
    replyText: null,
    version: {
      id: "v",
      version: 1,
      questions: [
        question({ id: "energy", type: "scale", prompt: "Energie heute" }),
        question({ id: "sleep", prompt: "Schlaf", unit: "Std." }),
      ],
    },
    ...over,
  };
}

const resource: CoachResource = {
  id: "res",
  kind: "file",
  title: "Plan",
  url: null,
  mediaId: "m",
  mime: "image/png",
  bytes: 2.4 * 1024 * 1024,
  revision: 1,
  archivedAt: null,
  createdAt: "2026-10-20T10:00:00",
  updatedAt: "2026-10-20T10:00:00",
};

describe("coach tools text in German", () => {
  beforeEach(() => setCurrentLanguage("de"));
  afterEach(() => setCurrentLanguage("en"));

  it("keeps the exported lists and labels in step with the language", () => {
    expect([...WEEKDAYS_SHORT]).toEqual([
      "Mo",
      "Di",
      "Mi",
      "Do",
      "Fr",
      "Sa",
      "So",
    ]);
    expect(WEEKDAYS_LONG[2]).toBe("Mittwoch");
    expect(DAY_CHIPS.map((d) => d)).toContain("Di");
    expect(TRIGGER_LABELS.weekly).toBe("Wöchentlich");

    setCurrentLanguage("en");

    expect([...WEEKDAYS_SHORT]).toEqual([
      "Mon",
      "Tue",
      "Wed",
      "Thu",
      "Fri",
      "Sat",
      "Sun",
    ]);
    expect(WEEKDAYS_LONG[2]).toBe("Wednesday");
    expect(DAY_CHIPS.map((d) => d)).toContain("Tu");
    expect(TRIGGER_LABELS.weekly).toBe("Weekly");
  });

  it("has a German label for every trigger, question type and prefill", () => {
    const read = () => [
      ...Object.values(TRIGGER_LABELS),
      ...Object.values(QUESTION_TYPE_LABELS),
      ...Object.values(PREFILL_LABELS),
    ];
    const german = read();
    setCurrentLanguage("en");
    const english = read();
    expect(german).toHaveLength(english.length);
    german.forEach((text, i) => expect(text).not.toBe(english[i]));
  });

  it("says where an answer is filled in from", () => {
    const lines = Object.keys(PREFILL_LABELS).map((prefill) =>
      questionSubtitle(question({ prefill: prefill as Question["prefill"] })),
    );
    expect(lines).toHaveLength(5);
    for (const line of lines) expect(line).toMatch(/^Automatisch aus /);
  });

  it("writes dates the German way", () => {
    expect(dayMonth(SUNDAY, NOW)).toBe("25. Okt.");
    expect(dayMonth("2025-03-04T10:00:00", NOW)).toBe("4. März 2025");
    expect(shortDate(SUNDAY, NOW)).toBe("So, 25. Okt.");
    expect(recentDay(NOW.toISOString(), NOW)).toBe("heute");
    expect(recentDay(SUNDAY, NOW)).toBe("So");
  });

  it("counts hours and days in the singular and the plural", () => {
    expect(hoursAfterLabel(1)).toBe("1 Stunde nach dem Senden");
    expect(hoursAfterLabel(27)).toBe("27 Stunden nach dem Senden");
    expect(hoursAfterLabel(24)).toBe("1 Tag nach dem Senden");
    expect(hoursAfterLabel(72)).toBe("3 Tage nach dem Senden");
    expect([0, 1, 3].map(dailyDayLabel)).toEqual([
      "Selber Tag",
      "Folgetag",
      "Nach 3 Tagen",
    ]);
    const weekly = {
      trigger: "weekly",
      weekday: 7,
      timeLocal: "09:00",
    } as const;
    expect(momentLabel(weekly, 27, { long: true })).toBe("Montag 12:00");
  });

  it("groups the library under German headings", () => {
    const one = form("eins", [question({})]);
    const two = form("zwei", [question({}), question({ id: "b" })]);
    const sections = groupLibrary(
      [one, two],
      [schedule("eins", "on_join")],
      null,
      [],
      NOW,
    );
    expect(sections.map((s) => s.title)).toEqual([
      "Startformulare · zu Beginn",
      "Wiederkehrend",
      "Noch nicht gesendet",
    ]);
    expect(sections[0]!.rows[0]!.subtitle).toBe("1 Frage · alle Kunden");
    expect(sections[2]!.rows[0]!.subtitle).toBe("2 Fragen");
    expect(
      scheduleSubtitle(
        one,
        schedule("eins", "once", { status: "paused" }),
        1,
        NOW,
      ),
    ).toBe("Gesendet: So · 1 Kunde · pausiert");
  });

  it("writes answers with a decimal comma and keeps capitals", () => {
    expect(formatAnswer(question({ unit: "kg" }), 82.4)).toBe("82,4 kg");
    expect(formatAnswer(question({ type: "yes_no" }), true)).toBe("Ja");
    expect(formatAnswer(question({ type: "yes_no" }), false)).toBe("Nein");
    expect(formatAnswer(question({ type: "photo" }), "id")).toBe("Foto");
    expect(responseSummary(response(), null)).toBe(
      "Energie 4/5 · Schlaf 6,5 Std.",
    );
    expect(
      responseSummary(
        response({
          answers: { a: "x" },
          version: { id: "v", version: 1, questions: [] },
        }),
        null,
      ),
    ).toBe("1 Antwort");
  });

  it("describes check-ins, sent forms and questions", () => {
    expect(historyRows([response()], NOW)[0]).toMatchObject({
      title: "Wöchentlich · So, 25. Okt.",
      subtitle: "Neu · 2 Antworten",
    });
    expect(
      historyRows([response({ reviewedAt: SUNDAY, replyText: "Top" })], NOW)[0]!
        .subtitle,
    ).toBe("Geprüft · du hast geantwortet");
    const sent: ClientForm = {
      form: { id: "f", title: "Start", archivedAt: null },
      rule: null,
      rules: [],
      lastDoneAt: null,
      lastSentAt: SUNDAY,
      pendingRequestId: null,
      state: "notDoneYet",
    };
    expect(clientRuleSubtitle(sent, NOW)).toBe("Gesendet: So, 25. Okt.");
    expect(
      sentToRows(
        [
          sent,
          { ...sent, state: "paused" },
          { ...sent, state: "done", lastDoneAt: SUNDAY },
        ],
        NOW,
      ).map((r) => r.pill.text),
    ).toEqual(["Noch offen", "Pausiert", "Zuletzt So, 25. Okt."]);
    expect(
      questionSubtitle(
        question({
          type: "single_choice",
          options: ["a", "b", "c"],
        }),
      ),
    ).toContain("3 Optionen");
    expect(optionName(2)).toBe("Option 2");
  });

  it("describes programmes and workouts", () => {
    const p: ProgramSummary = {
      id: "p",
      name: "P",
      description: null,
      durationWeeks: 12,
      daysPerWeek: 1,
      workoutCount: 1,
      activeClientCount: 5,
      createdAt: null,
      updatedAt: null,
    };
    expect(programmeLine(p)).toBe("12 Wo. · 1 Tag · 5 aktiv");
    expect(
      programmeLine({
        ...p,
        durationWeeks: null,
        daysPerWeek: 4,
        activeClientCount: 0,
      }),
    ).toBe("Fortlaufend · 4 Tage · Entwurf");
    expect(assignedLine(2, 1)).toBe("Zugewiesen · 2 Programme, 1 Workout");
    expect(
      workoutMeta({ exerciseCount: 1, estimatedDurationMinutes: 45 }),
    ).toBe("1 Übung · ca. 45 Min.");
    expect(workoutStatus({ state: "next", slot: null })?.text).toBe(
      "Als Nächstes",
    );
    expect(workoutStatus({ state: "done", slot: null })?.text).toBe("Erledigt");
    expect(
      workoutStatus({ state: "done", slot: "s" }, new Set(["s"]))?.text,
    ).toBe("Erledigt · Rekord");
    const single = {
      assignmentId: "a",
      workoutId: "w",
      name: "W",
      estimatedDurationMinutes: null,
      dueDate: "2026-12-03",
      status: "assigned",
      isProgrammeOccurrence: false,
      occurrenceIndex: null,
      isSwapped: false,
    } as const;
    expect(singleWorkoutMeta(single)).toBe(
      "Einzelnes Workout · fällig am 3. Dez.",
    );
    expect(singleWorkoutMeta({ ...single, dueDate: null })).toBe(
      "Einzelnes Workout · jederzeit",
    );
    const workout: Workout = {
      id: "w",
      name: "W",
      description: null,
      createdBy: "c",
      visibility: "private",
      estimatedDurationMinutes: 45,
      showInOwnerLibrary: false,
      exercises: [],
      createdAt: SUNDAY,
      updatedAt: SUNDAY,
    };
    expect(workoutLibraryLine(workout)).toBe(
      "0 Übungen · Nicht in meinen Workouts",
    );
  });

  it("describes resources", () => {
    expect(formatBytes(2.4 * 1024 * 1024)).toBe("2,4 MB");
    expect(resourceMeta(resource)).toBe("Bild · 2,4 MB");
    const assigned = {
      assignmentId: "a",
      clientId: "c",
      resource,
      assignedAt: "2026-10-20T10:00:00",
      openedAt: null,
    };
    expect(sharedLine(assigned)).toBe("Bild · geteilt am 20. Okt.");
    expect(openedLabel(assigned)).toBe("Nicht geöffnet");
    expect(openedLabel({ openedAt: SUNDAY })).toBe("Geöffnet");
    expect(openedLabel({ openedAt: SUNDAY, openCount: 3 })).toBe(
      "3-mal geöffnet",
    );
    expect(resourcesOffMessage("Sam")).toContain("Material ist für Sam");
    expect(resourcesOffMessage(null)).toContain("mindestens einen");
    expect(defaultImageTitle(null, NOW)).toBe("Bild 28. Okt.");
    const names: Record<string, string> = { a: "Sam Lee", b: "Lena Roth" };
    const nameOf = (id: string) => names[id] ?? null;
    expect(sharedWithLine([], nameOf)).toBe("Noch nicht geteilt");
    expect(sharedWithLine(["a", "b"], nameOf)).toBe("Geteilt mit Sam, Lena");
    expect(sharedWithLine(["a", "b", "x"], nameOf)).toBe(
      "Geteilt mit Sam, Lena +1",
    );
    expect(sharedWithLine(["x"], nameOf)).toBe("Geteilt mit 1 Kunden");
  });
});
