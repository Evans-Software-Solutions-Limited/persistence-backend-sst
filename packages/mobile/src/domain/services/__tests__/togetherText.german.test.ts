import { setCurrentLanguage } from "@persistence/i18n";
import {
  hostDetailsFrom,
  isHostDetails,
  planRowLabel,
  startedAgo,
} from "@/adapters/together/planDetails";
import type { ChatMessage, ChatParty } from "@/domain/models/chat";
import {
  linkKindLabel,
  listTime,
  messagePrompt,
  previewOf,
  quickTextReplies,
  refusedCopy,
  refusedText,
  toStreamAttachments,
} from "@/domain/services/chat.service";
import {
  editRow,
  startOnePhone,
  toSentWorkout,
} from "@/domain/services/onePhoneSession";
import { omission, omissionText } from "@/domain/services/togetherOmissions";
import { chatComposerResolver } from "@/ui/forms/chatForms";
import { reviewResolver, reviewValues } from "@/ui/forms/onePhoneReviewForms";
import {
  andNames,
  dayAndTime,
  timeLeft,
  workoutWhen,
} from "@/ui/presenters/onePhone/onePhoneCopy";
import {
  at,
  jo,
  mintUuid,
  ownSession,
  SQUAT,
  waitingDetail,
} from "@/ui/presenters/onePhone/__tests__/onePhoneFixtures";
import { hostEndedCopy, leftCopy } from "@/ui/presenters/TogetherLeaveSheet";
import { refusedCopy as sharingRefused } from "@/ui/presenters/togetherSharing";
import { togetherErrorCopy } from "@/ui/presenters/TogetherLobbyPresenter";

const inEach = <T>(read: () => T) => {
  setCurrentLanguage("en");
  const en = read();
  setCurrentLanguage("de");
  return { en, de: read() };
};
afterEach(() => setCurrentLanguage("en"));

describe("what one phone sends another is the same in both languages", () => {
  const session = ownSession();
  const unnamed = {
    ...session,
    exercises: session.exercises.map((e, i) =>
      i === 0 ? { ...e, exerciseName: "  " } : e,
    ),
  };

  it("sends the same plan nearby, and each phone labels it in its own words", () => {
    const { en, de } = inEach(() => hostDetailsFrom(unnamed));
    expect(de).toEqual(en);
    expect(de.plan!.map((row) => row.name)).toContain("Exercise");
    expect(isHostDetails(de as unknown as Record<string, unknown>)).toBe(true);
    const row = { name: "Kniebeuge", sets: 3, reps: null };
    expect(inEach(() => planRowLabel(row))).toEqual({
      en: "3 sets",
      de: "3 Sätze",
    });
  });

  it("sends the same one-phone workout, its stand-in name included", () => {
    let n = 0;
    const uuid = () => `uuid-${n++}`;
    let live = startOnePhone(session, [jo], mintUuid);
    const exercise = live.exercises.find((e) => e.exerciseId === SQUAT)!;
    const row = live.partners[0]!.rows[exercise.planExerciseId]![0]!;
    live = editRow(live, jo.userId, row.setId, { reps: 8, weightKg: 72.5 });
    const times = { startedAt: at(17, 18), completedAt: at(17, 19) };
    const { en, de } = inEach(() => {
      n = 0;
      return toSentWorkout({ ...live, name: " " }, times, uuid);
    });
    expect(de).toEqual(en);
    expect(de!.partners[0]!.body!.plan.name).toBe("Workout");
  });

  it("sends a chat link with its own name and no label", () => {
    const link = { kind: "meal_plan" as const, id: "p1", title: "Cutting" };
    const { en, de } = inEach(() => toStreamAttachments(link, null));
    expect(de).toEqual(en);
    expect(JSON.stringify(de)).not.toContain("Ernährungsplan");
    expect(linkKindLabel("meal_plan")).toBe("Ernährungsplan");
  });
});

describe("what is saved on the phone stays in English and is shown in German", () => {
  it("keeps why a message was refused", () => {
    const { en, de } = inEach(() => refusedCopy("channel is frozen"));
    expect(de).toBe(en);
    expect(refusedText(de)).toBe(
      "Nicht gesendet. Diese Unterhaltung ist beendet.",
    );
    expect(refusedText(refusedCopy(null))).toBe(
      "Nicht gesendet. Tippe, um es noch einmal zu versuchen.",
    );
    expect(refusedText("Something older")).toBe("Something older");
    setCurrentLanguage("en");
    expect(refusedText(de)).toBe("Not sent. This conversation has ended.");
  });

  it("keeps what a review leaves on this device", () => {
    const { en, de } = inEach(() => omission("notes"));
    expect(de).toBe(en);
    expect(de).toBe("Workout and exercise notes stay on this device.");
    expect(omissionText(de)).toBe(
      "Notizen zu Workout und Übungen bleiben auf diesem Gerät.",
    );
    expect(omissionText("RPE")).toBe("RPE");
  });
});

describe("chat, one phone and Together in German", () => {
  beforeEach(() => setCurrentLanguage("de"));

  it("writes inbox times and previews, and leaves the message as written", () => {
    const now = new Date(2026, 10, 29, 12);
    const on = (month: number, day: number) =>
      listTime(new Date(2026, month, day, 9, 5).toISOString(), now);
    expect(on(10, 28)).toBe("Gestern");
    expect(on(10, 24)).toBe("Di");
    expect(on(9, 28)).toBe("28. Okt.");
    const message = {
      userId: "me",
      text: "See you Tuesday",
      attachments: [],
    } as unknown as ChatMessage;
    expect(previewOf(message, "me")).toBe("Du: See you Tuesday");
    expect(previewOf(message, "other")).toBe("See you Tuesday");
    expect(quickTextReplies()).toEqual([
      "Ich hab’s für dich verschoben",
      "Bis dann",
    ]);
    expect(messagePrompt({ name: "Sam Patel" } as ChatParty, "coach")).toBe(
      "Nachricht an Sam",
    );
  });

  it("checks forms in the language used at the time", async () => {
    const options = { fields: {}, shouldUseNativeValidation: false } as never;
    const empty = { text: " ", link: null, imageUri: null };
    const long = { ...empty, text: "a".repeat(2001) };
    const message = async (values: typeof empty) => {
      const out = await chatComposerResolver(values, undefined, options);
      return (out.errors as { text?: { message?: string } }).text?.message;
    };
    expect(await message(empty)).toBe(
      "Schreib eine Nachricht oder füge ein Foto oder einen Link hinzu.",
    );
    expect(await message(long)).toBe(
      "Die Nachricht muss unter 2.000 Zeichen bleiben.",
    );
    setCurrentLanguage("en");
    expect(await message(long)).toBe(
      "Keep the message under 2,000 characters.",
    );
  });

  it("checks a sent workout's numbers in German, decimal comma included", async () => {
    const weight = async (text: string) => {
      const values = reviewValues(waitingDetail().workout, "kg");
      values.exercises[0]!.sets[0]!.weight = text;
      const { errors } = await reviewResolver("kg")(values, undefined, {
        fields: {},
        shouldUseNativeValidation: false,
      });
      return JSON.stringify(errors);
    };
    expect(await weight("7o")).toContain("Gib das Gewicht als Zahl ein.");
    expect(await weight("10000")).toContain("Das ist zu schwer zum Speichern.");
    expect(await weight("72,5")).toBe("{}");
  });

  it("writes one-phone dates, time left and lists of names", () => {
    expect(workoutWhen(at(17, 18, 5), at(17, 18, 57))).toBe(
      "Do. 17. Dez. · 18:05–18:57",
    );
    expect(dayAndTime(at(17, 18, 5))).toBe("Do 18:05");
    const now = Date.parse(at(17, 12));
    expect(timeLeft(at(17, 12, 40), now)).toBe("noch 40 Min.");
    expect(timeLeft(at(18, 16), now)).toBe("noch 1 T. 4 Std.");
    expect(andNames(["Jo", "Sam", "Kemi"])).toBe("Jo, Sam und Kemi");
  });

  it("writes whole sentences with a name, a count or neither", () => {
    expect(leftCopy("Brad", 1)).toBe(
      "Du hast die Session von Brad verlassen. Dein 1 Satz ist hier.",
    );
    expect(leftCopy(undefined, 0)).toBe(
      "Du hast die Session des Hosts verlassen. Dein Workout läuft weiter.",
    );
    expect(hostEndedCopy("Brad")).toBe(
      "Brad hat die Live-Session beendet. Dein Workout läuft weiter.",
    );
    expect(sharingRefused({ key: "numbers", wanted: true } as never)).toBe(
      "Das Zeigen deiner Werte ließ sich nicht einschalten. Die Session hat es nicht angenommen, deshalb ist es wieder aus.",
    );
    const now = Date.parse(at(17, 12));
    expect(startedAgo(Date.parse(at(17, 11, 59)), now)).toBe(
      "vor 1 Minute gestartet",
    );
    expect(startedAgo(Date.parse(at(17, 10)), now)).toBe(
      "vor 2 Stunden gestartet",
    );
    expect(togetherErrorCopy("no-such-code")).toBe(
      "Es kam keine sichere Verbindung zustande. Trainiere allein weiter oder versuche es mit einer neuen Einladung.",
    );
  });
});
