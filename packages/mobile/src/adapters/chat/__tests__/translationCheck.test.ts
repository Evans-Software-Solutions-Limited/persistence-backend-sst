import { nobleCryptoBackend } from "@/adapters/together/security/cryptoBackend";
import { translationCheck } from "../translationCheck";
import {
  SERVER_SIGNED,
  signedTranslation,
  TEST_TRANSLATION_KEY,
} from "./signedTranslation";

const message = { id: "m1", text: "Wie geht es dem Knie?" };
const check = translationCheck(TEST_TRANSLATION_KEY);

describe("translationCheck (PER-246)", () => {
  it("accepts what the server really signs", () => {
    const { signature, ...translation } = SERVER_SIGNED.translation;
    expect(signature).toHaveLength(86);
    expect(
      translationCheck(SERVER_SIGNED.key)(
        SERVER_SIGNED.message,
        SERVER_SIGNED.translation,
      ),
    ).toEqual(translation);
  });

  it("returns our translation, without its signature", () => {
    expect(check(message, signedTranslation(message))).toEqual({
      status: "translated",
      language: "en",
      sourceLanguage: "de",
      text: "How did your knee feel?",
    });
  });

  it.each([
    ["the sender made it up", { ...signedTranslation(message), text: "Hi" }],
    [
      "it was copied from another message",
      signedTranslation({ ...message, id: "m2" }),
    ],
    [
      "the message was edited since",
      signedTranslation({ ...message, text: "Wie geht es?" }),
    ],
    [
      "its language was changed",
      { ...signedTranslation(message), language: "de" },
    ],
    [
      "its source was changed",
      { ...signedTranslation(message), sourceLanguage: "en" },
    ],
    [
      "its status was changed",
      { ...signedTranslation(message), status: "too_long" },
    ],
    [
      "the signature is junk",
      { ...signedTranslation(message), signature: "*" },
    ],
    ["the status is unknown", { ...signedTranslation(message), status: "ok" }],
    ["there is no signature", { status: "translated", language: "en" }],
    ["it isn't an object", "How did your knee feel?"],
    ["there is none", undefined],
    ["it is null", null],
  ])("refuses it when %s", (_why, raw) => {
    expect(check(message, raw)).toBeNull();
  });

  it("refuses everything when the key can't be read or isn't ours", () => {
    const ours = signedTranslation(message);
    expect(translationCheck("not a key!")(message, ours)).toBeNull();
    expect(translationCheck("AAAA")(message, ours)).toBeNull();
    expect(translationCheck(SERVER_SIGNED.key)(message, ours)).toBeNull();
  });

  it("proves each translation once, however often the thread is opened", () => {
    const verify = jest.spyOn(nobleCryptoBackend, "ed25519Verify");
    const fresh = translationCheck(TEST_TRANSLATION_KEY);
    const ours = signedTranslation(message);
    fresh(message, ours);
    fresh(message, ours);
    expect(verify).toHaveBeenCalledTimes(1);
    // The memory is of this exact text: an edit is checked again, and fails.
    expect(fresh({ ...message, text: "Anders" }, ours)).toBeNull();
    expect(verify).toHaveBeenCalledTimes(2);
    verify.mockRestore();
  });
});
