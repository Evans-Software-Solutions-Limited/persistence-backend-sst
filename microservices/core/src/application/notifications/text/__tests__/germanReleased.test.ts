import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messageNewTemplate } from "../../../chat/chatPushTemplates";
import { exerciseLanguage } from "../../../exercises/shared/langQuery";
import type { DbOrTx } from "../../../repositories/personalRecordsRepository";
import { recipientLanguage } from "../recipientLanguage";

// Production settings with the real `release.json`: nothing here mocks it.
beforeEach(() => vi.stubEnv("SHOW_UNRELEASED_LANGUAGES", ""));
afterEach(() => vi.unstubAllEnvs());

const germanReader = {
  select: () => ({
    from: () => ({ where: async () => [{ id: "u1", language: "de" }] }),
  }),
} as unknown as DbOrTx;

describe("German in production", () => {
  it("writes to a German reader in German", async () => {
    expect(await recipientLanguage("u1", germanReader)).toBe("de");
  });

  it("answers exercise reads in German", () => {
    expect(exerciseLanguage("de")).toBe("de");
  });

  it("sends a chat push template with German in it", () => {
    expect(messageNewTemplate("apn")).toContain("receiver.reads_german");
  });
});
