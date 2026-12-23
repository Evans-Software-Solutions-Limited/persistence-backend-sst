/** PER-246: the language changes while a form's photos are uploading. */
import { setCurrentLanguage } from "@persistence/i18n";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AthleteFormRequest } from "@/domain/models/athleteForms";
import { answerForm } from "@/ui/forms/formAnswerForms";
import { sendFormNowCommand } from "../athleteForms.command";

const USER = "athlete-1";
const REQUEST = {
  id: "req-1",
  title: "Weekly check-in",
  coach: { id: "ellie", name: "Ellie Hart" },
  trigger: "weekly",
  version: {
    id: "v",
    version: 1,
    questions: [
      { id: "front", type: "photo", prompt: "Front", required: true },
      { id: "steps", type: "number", prompt: "Steps", required: true },
    ],
  },
} as unknown as AthleteFormRequest;

afterEach(() => setCurrentLanguage("en"));

it("sends and keeps the number typed before the language changed", async () => {
  const api = new InMemoryApiAdapter();
  const storage = new InMemoryStorageAdapter();
  let key = 0;
  const { outcome } = await sendFormNowCommand(
    {
      storage,
      userId: USER,
      api,
      readPhoto: async () => {
        setCurrentLanguage("de");
        return { size: 10 } as Blob;
      },
      newKey: () => `key-${++key}`,
    },
    REQUEST,
    { q0: { uri: "file://a.jpg", mediaId: null }, q1: "10,000" },
    [{ field: "q0", uri: "file://a.jpg" }],
    answerForm(REQUEST.version.questions).toApiAnswers,
  );
  expect(outcome).toEqual({ kind: "sent" });
  expect(api.submitFormResponseCalls[0]!.answers).toEqual({
    front: { mediaId: "media-1" },
    steps: 10000,
  });
  const kept = storage.getLocalFormStates(USER)[0]!;
  expect(kept.answers.q1).toBe("10,000");
  expect(kept.language).toBe("en");
});
