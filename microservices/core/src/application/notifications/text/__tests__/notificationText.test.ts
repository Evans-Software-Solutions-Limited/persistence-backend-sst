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
  onBehalf: [
    [
      { action: "workoutAssigned", coach: "Ellie" },
      ["New workout from your coach", "Ellie assigned you a workout"],
      [
        "Neues Workout von deinem Coach",
        "Ellie hat dir ein Workout zugewiesen",
      ],
    ],
    [
      { action: "workoutSwapped", coach: "Ellie" },
      ["Your coach swapped a workout", "Ellie swapped one of your workouts"],
      [
        "Dein Coach hat ein Workout getauscht",
        "Ellie hat eins deiner Workouts getauscht",
      ],
    ],
    [
      { action: "programmeChanged", coach: "Ellie" },
      [
        "Your coach updated your programme",
        "Ellie changed a workout in your programme",
      ],
      [
        "Dein Coach hat dein Programm angepasst",
        "Ellie hat ein Workout in deinem Programm geändert",
      ],
    ],
    [
      { action: "goalAssigned", coach: "Ellie" },
      ["New goal from your coach", "Ellie set a new goal for you"],
      [
        "Neues Ziel von deinem Coach",
        "Ellie hat ein neues Ziel für dich gesetzt",
      ],
    ],
    [
      { action: "workoutLogged", coach: "Ellie" },
      ["Workout logged by your coach", "Ellie logged a workout for you"],
      [
        "Workout von deinem Coach eingetragen",
        "Ellie hat ein Workout für dich eingetragen",
      ],
    ],
    [
      { action: "programmeAssigned", coach: "Ellie" },
      ["New programme from your coach", "Ellie assigned you a programme"],
      [
        "Neues Programm von deinem Coach",
        "Ellie hat dir ein Programm zugewiesen",
      ],
    ],
    [
      { action: "nutritionTarget", coach: "Ellie" },
      ["Nutrition target set by your coach", "Ellie set your nutrition target"],
      [
        "Ernährungsziel von deinem Coach gesetzt",
        "Ellie hat dein Ernährungsziel gesetzt",
      ],
    ],
    [
      { action: "measurementLogged", coach: "Ellie" },
      [
        "Measurement logged by your coach",
        "Ellie logged a measurement for you",
      ],
      [
        "Messwert von deinem Coach eingetragen",
        "Ellie hat einen Messwert für dich eingetragen",
      ],
    ],
    [
      { action: "goalAssigned", coach: null },
      ["New goal from your coach", "your coach set a new goal for you"],
      [
        "Neues Ziel von deinem Coach",
        "Dein Coach hat ein neues Ziel für dich gesetzt",
      ],
    ],
  ],
  coachSession: [
    [
      {
        action: "booked",
        coach: "Ellie",
        kind: "in_person",
        startsAt: STARTED,
        timeZone: london,
        location: null,
        occurrences: 1,
      },
      ["Ellie booked a session with you", "In person · Sat 19 Dec, 18:30"],
      [
        "Ellie hat einen Termin mit dir gebucht",
        "Vor Ort · Sa., 19. Dez., 18:30",
      ],
    ],
    [
      {
        action: "booked",
        coach: "Ellie",
        kind: "video",
        startsAt: STARTED,
        timeZone: "Europe/Berlin",
        location: null,
        occurrences: 6,
      },
      [
        "Ellie booked a session with you",
        "Video call · Sat 19 Dec, 19:30 · weekly, 6 sessions",
      ],
      [
        "Ellie hat einen Termin mit dir gebucht",
        "Videoanruf · Sa., 19. Dez., 19:30 · wöchentlich, 6 Termine",
      ],
    ],
    [
      {
        action: "moved",
        coach: null,
        kind: "check_in_call",
        startsAt: STARTED,
        timeZone: london,
        location: null,
        occurrences: null,
      },
      [
        "Your coach moved your session",
        "Check-in call · now Sat 19 Dec, 18:30",
      ],
      [
        "Dein Coach hat deinen Termin verschoben",
        "Check-in-Anruf · jetzt Sa., 19. Dez., 18:30",
      ],
    ],
    [
      {
        action: "cancelled",
        coach: "Ellie",
        kind: "something_new",
        startsAt: STARTED,
        timeZone: london,
        location: null,
        occurrences: null,
      },
      ["Ellie cancelled your session", "Session · Sat 19 Dec, 18:30"],
      ["Ellie hat deinen Termin abgesagt", "Termin · Sa., 19. Dez., 18:30"],
    ],
    [
      {
        action: "reminder",
        coach: "Ellie",
        kind: "in_person",
        startsAt: STARTED,
        timeZone: london,
        location: "The Old Gym",
        occurrences: null,
      },
      [
        "Session with Ellie soon",
        "In person · Sat 19 Dec, 18:30 · The Old Gym",
      ],
      [
        "Bald: Termin mit Ellie",
        "Vor Ort · Sa., 19. Dez., 18:30 · The Old Gym",
      ],
    ],
    [
      {
        action: "reminder",
        coach: null,
        kind: "video",
        startsAt: STARTED,
        timeZone: london,
        location: null,
        occurrences: null,
      },
      ["Session with your coach soon", "Video call · Sat 19 Dec, 18:30"],
      ["Bald: Termin mit deinem Coach", "Videoanruf · Sa., 19. Dez., 18:30"],
    ],
  ],
  formRequest: [
    [
      { coach: "Ellie", form: "Weekly check-in" },
      ["Ellie sent you Weekly check-in", "Open the app to fill it in."],
      [
        "Ellie hat dir Weekly check-in geschickt",
        "Zum Ausfüllen die App öffnen.",
      ],
    ],
    [
      { coach: null, form: "Weekly check-in" },
      ["Your coach sent you Weekly check-in", "Open the app to fill it in."],
      [
        "Dein Coach hat dir Weekly check-in geschickt",
        "Zum Ausfüllen die App öffnen.",
      ],
    ],
  ],
  formReminder: [
    [
      { coach: "Ellie", form: "Weekly check-in" },
      ["Reminder: Weekly check-in", "Ellie is waiting for your answers."],
      ["Erinnerung: Weekly check-in", "Ellie wartet auf deine Antworten."],
    ],
    [
      { coach: null, form: "Weekly check-in" },
      ["Reminder: Weekly check-in", "Your coach is waiting for your answers."],
      ["Erinnerung: Weekly check-in", "Dein Coach wartet auf deine Antworten."],
    ],
  ],
  streakProtected: [
    [
      { periods: 1 },
      [
        "Streak protected",
        "You missed a period, so a freeze token kept your streak alive.",
      ],
      [
        "Serie gerettet",
        "Du hast einen Zeitraum verpasst. Ein Freeze-Token hat deine Serie gerettet.",
      ],
    ],
    [
      { periods: 2 },
      [
        "Streak protected",
        "You missed 2 periods, so 2 freeze tokens kept your streak alive.",
      ],
      [
        "Serie gerettet",
        "Du hast 2 Zeiträume verpasst. 2 Freeze-Tokens haben deine Serie gerettet.",
      ],
    ],
  ],
  streakMilestone: [
    [
      { count: 7, unit: "day" },
      ["Streak milestone!", "You hit a 7-days streak. Keep it going!"],
      ["Meilenstein erreicht!", "Deine Serie: 7 Tage. Weiter so!"],
    ],
    [
      { count: 1, unit: "week" },
      ["Streak milestone!", "You hit a 1-week streak. Keep it going!"],
      ["Meilenstein erreicht!", "Deine Serie: 1 Woche. Weiter so!"],
    ],
    [
      { count: 4, unit: "week" },
      ["Streak milestone!", "You hit a 4-weeks streak. Keep it going!"],
      ["Meilenstein erreicht!", "Deine Serie: 4 Wochen. Weiter so!"],
    ],
  ],
  streakAtRisk: [
    [
      {},
      [
        "Your streak is at risk",
        "You can't hit every habit's target this week with the days left. Spend a freeze token to skip the week.",
      ],
      [
        "Deine Serie ist in Gefahr",
        "In den restlichen Tagen dieser Woche schaffst du nicht mehr alle Gewohnheitsziele. Mit einem Freeze-Token kannst du die Woche überspringen.",
      ],
    ],
  ],
  coachEndedCoaching: [
    [
      { coach: "Ellie" },
      [
        "Coaching ended",
        "Ellie has ended your coaching relationship. Any workouts and programmes they assigned have been removed — your habits and goals stay with you.",
      ],
      [
        "Coaching beendet",
        "Ellie hat das Coaching beendet. Die zugewiesenen Workouts und Programme wurden entfernt. Deine Gewohnheiten und Ziele bleiben dir erhalten.",
      ],
    ],
    [
      { coach: null },
      [
        "Coaching ended",
        "Your coach has ended your coaching relationship. Any workouts and programmes they assigned have been removed — your habits and goals stay with you.",
      ],
      [
        "Coaching beendet",
        "Dein Coach hat das Coaching beendet. Die zugewiesenen Workouts und Programme wurden entfernt. Deine Gewohnheiten und Ziele bleiben dir erhalten.",
      ],
    ],
  ],
  clientLeft: [
    [
      { client: "Sam" },
      ["A client left", "Sam has left your coaching."],
      ["Ein Kunde ist gegangen", "Sam hat dein Coaching verlassen."],
    ],
    [
      { client: null },
      ["A client left", "A client has left your coaching."],
      ["Ein Kunde ist gegangen", "Ein Kunde hat dein Coaching verlassen."],
    ],
  ],
  clientLimitReached: [
    [
      {},
      [
        "A client couldn't join",
        "Someone tried to join your client list, but your plan is full. Upgrade to add more clients.",
      ],
      [
        "Ein Kunde konnte nicht beitreten",
        "Jemand wollte deiner Kundenliste beitreten, aber dein Abo hat keinen freien Platz mehr. Mit einem Upgrade kannst du mehr Kunden hinzufügen.",
      ],
    ],
  ],
  subscriptionMoved: [
    [
      {},
      [
        "Your subscription moved",
        "Your subscription is now active on a different Persistence account. If that wasn't you, tap Restore Purchases on this account to bring it back.",
      ],
      [
        "Dein Abo wurde übertragen",
        "Dein Abo ist jetzt auf einem anderen Persistence-Konto aktiv. Warst du das nicht? Dann tippe in diesem Konto auf „Käufe wiederherstellen“, um es zurückzuholen.",
      ],
    ],
  ],
  inviteCodeRequest: [
    [
      { client: "Sam", physio: false },
      ["New training request", "Sam joined via your invite code"],
      [
        "Neue Trainingsanfrage",
        "Sam ist über deinen Einladungscode beigetreten",
      ],
    ],
    [
      { client: null, physio: true },
      ["New physio request", "A new client joined via your invite code"],
      [
        "Neue Physio-Anfrage",
        "Ein neuer Kunde ist über deinen Einladungscode beigetreten",
      ],
    ],
  ],
  inviteCodeAccepted: [
    [
      { client: "Sam" },
      ["Client accepted", "Sam accepted your invite"],
      ["Einladung angenommen", "Sam hat deine Einladung angenommen"],
    ],
    [
      { client: null },
      ["Client accepted", "A new client accepted your invite"],
      [
        "Einladung angenommen",
        "Ein neuer Kunde hat deine Einladung angenommen",
      ],
    ],
  ],
  aiTrainerReady: [
    [
      {},
      [
        "AI Personal Trainer",
        "Your AI Personal Trainer is ready to help you reach your goals",
      ],
      [
        "KI-Personal-Trainer",
        "Dein KI-Personal-Trainer ist bereit und hilft dir, deine Ziele zu erreichen",
      ],
    ],
  ],
  coachRequest: [
    [
      { coach: "Ellie", role: "physiotherapist" },
      ["Physiotherapist Request", "Ellie wants to be your physiotherapist"],
      [
        "Physiotherapie-Anfrage",
        "Ellie möchte dich physiotherapeutisch betreuen",
      ],
    ],
    [
      { coach: "Ellie", role: "personal_trainer" },
      ["Training Request", "Ellie wants to be your personal trainer"],
      ["Trainingsanfrage", "Ellie möchte dich im Personal Training betreuen"],
    ],
    [
      { coach: "Ellie", role: "user" },
      ["Training Request", "Ellie wants to be your trainer"],
      ["Trainingsanfrage", "Ellie möchte dich trainieren"],
    ],
    [{ coach: null, role: null }, ["Training Request"], ["Trainingsanfrage"]],
  ],
  clientAcceptedRequest: [
    [
      { client: "Sam" },
      ["Client Accepted", "Sam accepted your request"],
      ["Anfrage angenommen", "Sam hat deine Anfrage angenommen"],
    ],
    [{ client: null }, ["Client Accepted"], ["Anfrage angenommen"]],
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
