import { describe, expect, it } from "vitest";
import { storedTranslation, translationKeys } from "../messageTranslation";

describe("the signature on a saved translation (PER-246)", () => {
  /**
   * The app and the website check this exact value: `SERVER_SIGNED` in
   * packages/mobile `adapters/chat/__tests__/signedTranslation.ts` and in
   * packages/web `coach/__tests__/chatTranslation.test.tsx`. If this test
   * fails, what we sign has changed, and phones already in people's hands
   * would show every message untranslated.
   */
  it("stays what the app and the website check", () => {
    const keys = translationKeys("test-secret");
    expect(keys.publicKeyText).toBe(
      "qpEjpi5UQkrH7uY6gq3zzpfwXBmu5K7D6nQ8KH2az5g",
    );
    expect(
      storedTranslation(
        "msg-1",
        "Wie geht’s dem Knie? 💪",
        {
          status: "translated",
          language: "en",
          sourceLanguage: "de",
          text: "How’s the knee? 💪",
        },
        keys,
      ),
    ).toEqual({
      status: "translated",
      language: "en",
      sourceLanguage: "de",
      text: "How’s the knee? 💪",
      signature:
        "WzXURa7lIafytGfEPE8UOnQX0K5r13kECiB_CpCqxKSWbSFOOS0Qaq-MslDqhRoL9wntdv4jYjJsLkB-1SN2Bg",
    });
  });
});
