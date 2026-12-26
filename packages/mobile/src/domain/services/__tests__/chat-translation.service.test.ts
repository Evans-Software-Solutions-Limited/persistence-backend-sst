import type { ChatMessage, ChatTranslation } from "@/domain/models/chat";
import {
  nextLineIn,
  TRANSLATION_GRACE_MS,
  translationLine,
  type TranslationReader,
} from "../chat-translation.service";

const SENT = Date.UTC(2026, 11, 23, 9);
const german = (over: Partial<ChatMessage> = {}): ChatMessage => ({
  id: "m1",
  channelId: "c",
  userId: "coach",
  text: "Wie geht es dem Knie?",
  createdAt: new Date(SENT).toISOString(),
  attachments: [],
  senderLanguage: "de",
  ...over,
});
const translation = (over: Partial<ChatTranslation> = {}): ChatTranslation => ({
  status: "translated",
  language: "en",
  sourceLanguage: "de",
  text: "How is the knee?",
  ...over,
});
const reader = (over: Partial<TranslationReader> = {}): TranslationReader => ({
  myId: "me",
  language: "en",
  canAsk: true,
  agreed: true,
  agreedAt: null,
  saysNotTranslated: false,
  now: SENT + TRANSLATION_GRACE_MS,
  ...over,
});

describe("translationLine (PER-246)", () => {
  it("shows a translation for the language on screen, and what it is from", () => {
    const m = german({ translation: translation() });
    const line = { kind: "translated", text: "How is the knee?", from: "de" };
    expect(translationLine(m, reader())).toEqual(line);
    // Offline, or with coaching ended: one already here still shows.
    expect(translationLine(m, reader({ canAsk: false }))).toEqual(line);
  });

  it("names no language it has no name for", () => {
    for (const sourceLanguage of ["fr", null]) {
      const m = german({ translation: translation({ sourceLanguage }) });
      expect(translationLine(m, reader())).toMatchObject({ from: null });
    }
    const english = german({
      senderLanguage: "en",
      translation: translation({ language: "de", sourceLanguage: "en" }),
    });
    expect(translationLine(english, reader({ language: "de" }))).toMatchObject({
      from: "en",
    });
  });

  it("has no line when only the original can be shown", () => {
    for (const status of ["not_needed", "too_long"] as const) {
      const m = german({ translation: translation({ status, text: null }) });
      expect(translationLine(m, reader())).toBeNull();
    }
  });

  it("never marks the reader's own messages or system lines", () => {
    const t = translation();
    expect(
      translationLine(german({ userId: "me", translation: t }), reader()),
    ).toBeNull();
    expect(translationLine(german({ userId: "me" }), reader())).toBeNull();
    expect(
      translationLine(german({ system: true, translation: t }), reader()),
    ).toBeNull();
  });

  it("offers Try again once a message has waited long enough", () => {
    const m = german();
    expect(translationLine(m, reader())).toEqual({ kind: "failed" });
    expect(
      translationLine(m, reader({ now: SENT + TRANSLATION_GRACE_MS - 1 })),
    ).toBeNull();
  });

  it("offers it after the reader changed language", () => {
    const m = german({
      senderLanguage: "en",
      text: "How is the knee?",
      translation: translation(),
    });
    expect(translationLine(m, reader({ language: "de" }))).toEqual({
      kind: "failed",
    });
  });

  it.each([
    ["both read the same language", german(), { language: "de" as const }],
    ["asking can't work", german(), { canAsk: false }],
    ["there are no words", german({ text: "👍 https://a.example/x @sam" }), {}],
    ["it is a photo", german({ text: "" }), {}],
    // Read while translation was off, so nobody knows if it needs one.
    [
      "the sender's language isn't known",
      german({ senderLanguage: undefined }),
      {},
    ],
    ["English to English", german({ senderLanguage: "en" }), {}],
  ])("has no line when %s", (_why, m, over) => {
    expect(translationLine(m, reader(over))).toBeNull();
  });
});

describe("nextLineIn", () => {
  it("is the shortest wait left, or null when nothing is waiting", () => {
    const later = german({
      id: "m2",
      createdAt: new Date(SENT + 4000).toISOString(),
    });
    const r = reader({ now: SENT + 5000 });
    expect(nextLineIn([later, german()], r)).toBe(TRANSLATION_GRACE_MS - 5000);
    expect(nextLineIn([german()], reader())).toBeNull();
    expect(nextLineIn([german({ translation: translation() })], r)).toBeNull();
    expect(nextLineIn([german()], { ...r, canAsk: false })).toBeNull();
  });
});
