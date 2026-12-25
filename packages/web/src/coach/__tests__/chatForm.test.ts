import { describe, expect, it } from "vitest";
import { composerResolver, EMPTY_COMPOSER } from "../chat/chatForm";
import { CHAT_TEXT_MAX } from "../chat/chatModel";
import type { ChatLink } from "../chat/chatLink";

const errorsOf = async (values: typeof EMPTY_COMPOSER) =>
  (
    await composerResolver(values, undefined, {
      fields: {},
      shouldUseNativeValidation: false,
    })
  ).errors;

describe("the message box's rules", () => {
  it("refuses an empty message and one over the limit", async () => {
    expect(
      (await errorsOf({ ...EMPTY_COMPOSER, text: "  " })).text,
    ).toBeTruthy();
    const long = "a".repeat(CHAT_TEXT_MAX + 1);
    expect(
      (await errorsOf({ ...EMPTY_COMPOSER, text: long })).text?.message,
    ).toMatch(/2,?000/);
  });

  it("takes a workout with no text, and keeps what changed in it (PER-262)", async () => {
    const link: ChatLink = {
      kind: "workout",
      id: "w1",
      title: "Upper B",
      changes: [{ kind: "added", exercise: { id: null, name: "Row" } }],
    };
    const result = await composerResolver(
      { ...EMPTY_COMPOSER, link },
      undefined,
      {
        fields: {},
        shouldUseNativeValidation: false,
      },
    );
    expect(result.errors).toEqual({});
    expect(result.values).toMatchObject({ link });
  });
});
