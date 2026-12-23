import { describe, expect, it } from "vitest";
import {
  type NotificationParams,
  type NotificationTemplate,
  notice,
  renderNotification,
} from "../notificationText";

/** Saturday 19 December 2026, 18:30 in London and 19:30 in Berlin. */
const STARTED = "2026-12-19T18:30:00.000Z";
const EXPIRES = "2026-12-21T18:30:00.000Z";
const london = "Europe/London";

type Words = [title: string, message?: string];
type Example<K extends NotificationTemplate> = [
  params: NotificationParams[K],
  english: Words,
  german: Words,
];
const event = (
  kind: string,
  payload: Record<string, unknown>,
  english: Words,
  german: Words,
  client: string | null = "Sam",
): Example<"coachEvent"> => [{ kind, client, payload }, english, german];

/** Every template, and every way it can read. A new one has to be added. */
const EXAMPLES: { [K in NotificationTemplate]: Example<K>[] } = {
  coachMessage: [
    [
      { coach: "Ellie", count: 1 },
      ["Ellie sent you a message", "Tap to read."],
      ["Ellie hat dir eine Nachricht geschickt", "Zum Lesen tippen."],
    ],
    [
      { coach: null, count: 3 },
      ["Your coach sent you a message", "3 new messages. Tap to read."],
      [
        "Dein Coach hat dir eine Nachricht geschickt",
        "3 neue Nachrichten. Zum Lesen tippen.",
      ],
    ],
  ],
  coachEvent: [
    event(
      "message_received",
      {},
      ["Sam sent you a message", "Tap to reply."],
      ["Sam hat dir eine Nachricht geschickt", "Zum Antworten tippen."],
    ),
    event(
      "form_completed",
      { formTitle: "Weekly check-in" },
      ["Sam completed Weekly check-in", "Tap to review their answers."],
      [
        "Sam hat Weekly check-in ausgefüllt",
        "Tippe, um die Antworten anzusehen.",
      ],
    ),
    event(
      "check_in_completed",
      {},
      ["Sam completed a form", "Tap to review their answers."],
      ["Sam hat ein Formular ausgefüllt", "Tippe, um die Antworten anzusehen."],
    ),
    event(
      "workout_completed",
      { workoutName: "Push Day", rating: 4, difficulty: 8, note: "Felt good" },
      ["Sam finished Push Day", 'Rated 4/5 · "Felt good"'],
      ["Sam hat Push Day abgeschlossen", "Bewertung 4/5 · „Felt good“"],
    ),
    event(
      "workout_completed",
      { difficulty: 8 },
      ["Sam finished a workout", "Difficulty 8/10"],
      ["Sam hat ein Workout abgeschlossen", "Schwierigkeit 8/10"],
    ),
    event(
      "record_hit",
      { records: 1 },
      ["Sam hit a new record", ""],
      ["Sam hat einen neuen Rekord aufgestellt", ""],
    ),
    event(
      "record_hit",
      { records: 2 },
      ["Sam hit 2 new records", ""],
      ["Sam hat 2 neue Rekorde aufgestellt", ""],
    ),
    event(
      "form_missed",
      { formTitle: "Weekly check-in" },
      ["Sam missed Weekly check-in", ""],
      ["Sam hat Weekly check-in verpasst", ""],
    ),
    event(
      "form_missed",
      {},
      ["Sam missed a form", ""],
      ["Sam hat ein Formular verpasst", ""],
    ),
    event(
      "client_accepted",
      {},
      ["Your client accepted your invite", ""],
      ["Ein Kunde hat deine Einladung angenommen", ""],
      null,
    ),
    event(
      "invite_expired",
      { displayName: "Lena" },
      ["Lena's invite expired", "You can resend it."],
      ["Die Einladung für Lena ist abgelaufen", "Du kannst sie erneut senden."],
      null,
    ),
    event(
      "invite_expired",
      {},
      ["Your client's invite expired", "You can resend it."],
      [
        "Die Einladung für deinen Kunden ist abgelaufen",
        "Du kannst sie erneut senden.",
      ],
      null,
    ),
    event(
      "programme_ending",
      { programName: "Block 2" },
      ["Sam's programme ends soon", "Block 2"],
      ["Das Programm von Sam endet bald", "Block 2"],
    ),
    event(
      "programme_ending",
      {},
      ["Your client's programme ends soon", ""],
      ["Das Programm deines Kunden endet bald", ""],
      null,
    ),
    event(
      "training_behind",
      { done: 1, target: 3, label: "1 of 3 in the last 7 days" },
      ["Sam is behind on training", "1 of 3 in the last 7 days"],
      ["Sam liegt beim Training zurück", "1 von 3 in den letzten 7 Tagen"],
    ),
    event(
      "client_left",
      {},
      ["Sam left your coaching", ""],
      ["Sam hat dein Coaching verlassen", ""],
    ),
    event(
      "progress_photos_added",
      {},
      ["Sam added progress photos", "Tap to see them."],
      ["Sam hat Fortschrittsfotos hinzugefügt", "Zum Ansehen tippen."],
    ),
    event(
      "meal_plan_not_opened",
      { planName: "Cut" },
      ["Sam hasn't opened Cut", ""],
      ["Sam hat Cut noch nicht geöffnet", ""],
    ),
    event(
      "meal_plan_not_opened",
      {},
      ["Sam hasn't opened their meal plan", ""],
      ["Sam hat den Ernährungsplan noch nicht geöffnet", ""],
    ),
    event(
      "habit_streak_broken",
      { streak: 1 },
      ["Sam's habit streak ended", "It had run for 1 week."],
      ["Die Gewohnheitsserie von Sam ist zu Ende", "Sie lief 1 Woche."],
    ),
    event(
      "habit_streak_broken",
      { streak: 9 },
      ["Your client's habit streak ended", "It had run for 9 weeks."],
      ["Die Gewohnheitsserie deines Kunden ist zu Ende", "Sie lief 9 Wochen."],
      null,
    ),
    event(
      "seat_limit_reached",
      {},
      [
        "Your client list is full",
        "Someone tried to join. Upgrade to add more clients.",
      ],
      [
        "Deine Kundenliste ist voll",
        "Jemand wollte beitreten. Mit einem Upgrade kannst du mehr Kunden hinzufügen.",
      ],
    ),
    event(
      "a_kind_from_later",
      {},
      ["Sam: a new update", ""],
      ["Sam: Es gibt etwas Neues", ""],
    ),
  ],
  coachUpdates: [
    [
      { client: "Sam", count: 3 },
      ["Sam: 3 updates", ""],
      ["Sam: 3 Neuigkeiten", ""],
    ],
    [
      { client: null, count: 2 },
      ["Your client: 2 updates", ""],
      ["Ein Kunde: 2 Neuigkeiten", ""],
    ],
  ],
  coachInvite: [
    [
      { coach: "Ellie", code: "AB23CD" },
      [
        "Ellie invited you to train with them",
        "Open the invite to see what's ready. Your code is AB23CD.",
      ],
      [
        "Ellie hat dich zum Training eingeladen",
        "Öffne die Einladung und sieh dir an, was bereitsteht. Dein Code ist AB23CD.",
      ],
    ],
    [
      { coach: null, code: "AB23CD" },
      [
        "Your coach invited you to train with them",
        "Open the invite to see what's ready. Your code is AB23CD.",
      ],
      [
        "Dein Coach hat dich zum Training eingeladen",
        "Öffne die Einladung und sieh dir an, was bereitsteht. Dein Code ist AB23CD.",
      ],
    ],
  ],
  coachRequestAccepted: [
    [
      { coach: "Alex", physio: false },
      ["Request accepted", "Coach Alex accepted your request"],
      ["Anfrage angenommen", "Coach Alex hat deine Anfrage angenommen"],
    ],
    [
      { coach: "Alex", physio: true },
      ["Request accepted", "Alex accepted your request"],
      ["Anfrage angenommen", "Alex hat deine Anfrage angenommen"],
    ],
    [
      { coach: null, physio: false },
      ["Request accepted", "Your coach accepted your request"],
      ["Anfrage angenommen", "Dein Coach hat deine Anfrage angenommen"],
    ],
  ],
  coachBrief: [
    [
      { coach: "Alex", physio: false },
      ["Brief from Coach Alex"],
      ["Nachricht von Coach Alex"],
    ],
    [
      { coach: null, physio: false },
      ["Brief from your coach"],
      ["Nachricht von deinem Coach"],
    ],
  ],
  coachWelcome: [
    [
      { coach: "Alex", physio: true },
      ["Welcome from Alex"],
      ["Willkommensgruß von Alex"],
    ],
    [
      { coach: null, physio: false },
      ["Welcome from your coach"],
      ["Willkommensgruß von deinem Coach"],
    ],
  ],
  mealPlanAssigned: [
    [
      { coach: "Alex" },
      ["Alex sent you a meal plan"],
      ["Alex hat dir einen Ernährungsplan geschickt"],
    ],
    [
      { coach: null },
      ["Your coach sent you a meal plan"],
      ["Dein Coach hat dir einen Ernährungsplan geschickt"],
    ],
  ],
  friendRequest: [
    [
      {},
      [
        "Training partner request",
        "You have a new training partner request. Review it in Persistence.",
      ],
      [
        "Anfrage als Trainingspartner",
        "Du hast eine neue Anfrage als Trainingspartner. Sieh sie dir in Persistence an.",
      ],
    ],
  ],
  sentWorkoutReceived: [
    [
      {
        sender: "Sam",
        workout: "Push Day",
        startedAt: STARTED,
        timeZone: london,
      },
      [
        "Sam logged a workout with you",
        "Push Day, Sat 18:30. Check your sets and save it to your history.",
      ],
      [
        "Sam hat ein Workout mit dir eingetragen",
        "Push Day, Sa 18:30. Prüfe deine Sätze und speichere es in deinem Verlauf.",
      ],
    ],
    // A zone this runtime doesn't know falls back to London.
    [
      {
        sender: null,
        workout: "Push Day",
        startedAt: STARTED,
        timeZone: "Mars/Base",
      },
      [
        "Your training partner logged a workout with you",
        "Push Day, Sat 18:30. Check your sets and save it to your history.",
      ],
      [
        "Dein Trainingspartner hat ein Workout mit dir eingetragen",
        "Push Day, Sa 18:30. Prüfe deine Sätze und speichere es in deinem Verlauf.",
      ],
    ],
  ],
  sentWorkoutReminder: [
    [
      {
        sender: "Sam",
        workout: "Push Day",
        expiresAt: EXPIRES,
        timeZone: "Europe/Berlin",
      },
      [
        "Sam’s workout is still waiting",
        "Save Push Day to your history. It’s removed Mon at 19:30.",
      ],
      [
        "Das Workout von Sam wartet noch",
        "Speichere Push Day in deinem Verlauf. Es wird Mo um 19:30 entfernt.",
      ],
    ],
    [
      {
        sender: null,
        workout: "Push Day",
        expiresAt: EXPIRES,
        timeZone: london,
      },
      [
        "Your training partner’s workout is still waiting",
        "Save Push Day to your history. It’s removed Mon at 18:30.",
      ],
      [
        "Das Workout von deinem Trainingspartner wartet noch",
        "Speichere Push Day in deinem Verlauf. Es wird Mo um 18:30 entfernt.",
      ],
    ],
  ],
  sentWorkoutLastReminder: [
    [
      {
        sender: "Sam",
        workout: "Push Day",
        expiresAt: EXPIRES,
        timeZone: london,
        now: "2026-12-21T14:00:00.000Z",
      },
      [
        "Last chance to save Sam’s workout",
        "Push Day is removed at 18:30 today unless you save it.",
      ],
      [
        "Letzte Chance, das Workout von Sam zu speichern",
        "Push Day wird heute um 18:30 entfernt, wenn du es nicht speicherst.",
      ],
    ],
    [
      {
        sender: null,
        workout: "Push Day",
        expiresAt: EXPIRES,
        timeZone: london,
        now: "2026-12-20T22:00:00.000Z",
      },
      [
        "Last chance to save Your training partner’s workout",
        "Push Day is removed at 18:30 tomorrow unless you save it.",
      ],
      [
        "Letzte Chance, das Workout von deinem Trainingspartner zu speichern",
        "Push Day wird morgen um 18:30 entfernt, wenn du es nicht speicherst.",
      ],
    ],
  ],
  sentWorkoutNotSaved: [
    [
      { recipient: "Lena" },
      ["Lena didn’t save your workout"],
      ["Lena hat dein Workout nicht gespeichert"],
    ],
    [
      { recipient: null },
      ["Your training partner didn’t save your workout"],
      ["Dein Trainingspartner hat dein Workout nicht gespeichert"],
    ],
  ],
  sentWorkoutExpired: [
    [
      { recipient: "Lena" },
      ["Lena didn’t save your workout in time"],
      ["Lena hat dein Workout nicht rechtzeitig gespeichert"],
    ],
    [
      { recipient: null },
      ["Your training partner didn’t save your workout in time"],
      ["Dein Trainingspartner hat dein Workout nicht rechtzeitig gespeichert"],
    ],
  ],
};

const cases = Object.entries(EXAMPLES).flatMap(([template, examples]) =>
  examples.flatMap(([params, english, german]) => [
    { template, params, language: "en" as const, words: english },
    { template, params, language: "de" as const, words: german },
  ]),
) as {
  template: NotificationTemplate;
  params: never;
  language: "en" | "de";
  words: Words;
}[];

describe("renderNotification", () => {
  it.each(cases)(
    "$template in $language: $words.0",
    ({ template, params, language, words: [title, message] }) => {
      // As it comes back from the database.
      const saved = JSON.parse(JSON.stringify(params)) as never;
      const written = renderNotification(template, saved, language);
      expect(written.title).toBe(title);
      expect(written.message).toBe(message);
    },
  );

  it("shows a name exactly as written, even one that looks like a template", () => {
    const coach = "Sam & <b> {{count}} $t(common:close)";
    for (const language of ["en", "de"] as const)
      expect(
        renderNotification("coachMessage", { coach, count: 1 }, language).title,
      ).toContain(coach);
  });
});

describe("notice", () => {
  it("gives the English and the template to write it again from", () => {
    expect(notice("coachMessage", { coach: "Ellie", count: 2 })).toEqual({
      title: "Ellie sent you a message",
      message: "2 new messages. Tap to read.",
      template: { key: "coachMessage", params: { coach: "Ellie", count: 2 } },
    });
  });

  it("keeps someone's own words out of the saved values", () => {
    const words = "Rest your knee this week.";
    const { message, template } = notice(
      "coachBrief",
      { coach: "Alex", physio: false },
      words,
    );
    expect(message).toBe(words);
    expect(JSON.stringify(template)).not.toContain("knee");
  });
});
