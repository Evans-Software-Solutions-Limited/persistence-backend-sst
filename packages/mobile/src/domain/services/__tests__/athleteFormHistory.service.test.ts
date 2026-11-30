import type {
  AthleteFormHistory,
  FormHistoryItem,
} from "@/domain/models/athleteForms";
import type { Question } from "@/domain/models/coachForms";
import {
  NOT_ANSWERED,
  answerText,
  findPastResponse,
  pastResponseView,
} from "../athleteFormHistory.service";

const NOW = new Date(2026, 10, 26, 9, 0);
const at = (d: number, h = 12, m = 0) =>
  new Date(2026, 10, d, h, m).toISOString();

const q = (
  type: Question["type"],
  extra: Partial<Question> = {},
): Question => ({
  id: type,
  type,
  prompt: `Prompt ${type}`,
  required: false,
  ...extra,
});

const QUESTIONS: Question[] = [
  q("short_text"),
  q("long_text"),
  q("number", { unit: "kg" }),
  q("scale"),
  q("single_choice", { options: ["Bad", "Good"] }),
  q("multiple_choice", { options: ["Diet", "Sleep"] }),
  q("yes_no"),
  q("photo"),
];

function item(extra: Partial<FormHistoryItem> = {}): FormHistoryItem {
  return {
    requestId: "r1",
    formId: "f1",
    title: "Weekly check-in",
    coach: { id: "ellie", name: "Ellie Hart" },
    trigger: "weekly",
    periodKey: "2026-W47",
    sentAt: at(22, 9),
    dueAt: at(23),
    status: "completed",
    replaced: false,
    response: {
      id: "resp1",
      submittedAt: at(22, 10, 14),
      late: false,
      answers: {
        short_text: "Squat 142.5 for 3",
        long_text: "Evening meals",
        number: 82.4,
        scale: 4,
        single_choice: "Good",
        multiple_choice: ["Diet", "Sleep"],
        yes_no: { value: true, details: "Left knee" },
        photo: { mediaId: "m1" },
      },
      reviewedAt: at(23),
      replyText: "Great week.",
      version: { id: "v1", version: 1, questions: QUESTIONS },
    },
    ...extra,
  };
}

describe("findPastResponse", () => {
  const history: AthleteFormHistory = {
    items: [
      item(),
      item({ requestId: "missed", status: "missed", response: null }),
    ],
    paused: [],
    nextCursor: null,
    asOf: at(26),
  };

  it("finds a completed response, never a missed one or a missing id", () => {
    expect(findPastResponse(history, "r1")?.requestId).toBe("r1");
    expect(findPastResponse(history, "missed")).toBeNull();
    expect(findPastResponse(history, "nope")).toBeNull();
    expect(findPastResponse(null, "r1")).toBeNull();
  });
});

describe("pastResponseView", () => {
  it("shows the reply and every answer, photos by media id", () => {
    const view = pastResponseView(item(), NOW)!;
    expect(view.title).toBe("Weekly check-in");
    expect(view.sentLine).toBe("Sent Sun 10:14");
    expect(view.reply).toEqual({
      heading: "Ellie replied",
      text: "Great week.",
    });
    expect(view.answers.map((a) => [a.prompt, a.text, a.photoMediaId])).toEqual(
      [
        ["Prompt short_text", "Squat 142.5 for 3", null],
        ["Prompt long_text", "Evening meals", null],
        ["Prompt number", "82.4 kg", null],
        ["Prompt scale", "4 / 5", null],
        ["Prompt single_choice", "Good", null],
        ["Prompt multiple_choice", "Diet, Sleep", null],
        ["Prompt yes_no", "Yes · Left knee", null],
        ["Prompt photo", null, "m1"],
      ],
    );
  });

  it("no reply, blank answers, a coach without a name, and no response", () => {
    const base = item();
    const view = pastResponseView(
      item({
        coach: { id: "c", name: null },
        response: {
          ...base.response!,
          replyText: null,
          answers: { photo: "m2", constructor: "x" },
          version: {
            id: "v",
            version: 1,
            questions: [
              q("photo"),
              q("short_text"),
              q("short_text", { id: "constructor" }),
            ],
          },
        },
      }),
      NOW,
    )!;
    expect(view.reply).toBeNull();
    expect(view.answers[0]!.photoMediaId).toBe("m2");
    expect(view.answers[1]!.text).toBe(NOT_ANSWERED);
    expect(view.answers[2]!.text).toBe("x");
    expect(pastResponseView(item({ response: null }))).toBeNull();
    expect(
      pastResponseView(
        item({
          coach: { id: "c", name: null },
          response: { ...base.response!, replyText: "Nice" },
        }),
      )!.reply!.heading,
    ).toBe("Your coach replied");
  });
});

describe("answerText", () => {
  it("formats each type and refuses wrong shapes", () => {
    expect(answerText(q("number"), 3)).toBe("3");
    expect(answerText(q("number"), "3")).toBeNull();
    expect(answerText(q("short_text"), "")).toBeNull();
    expect(answerText(q("short_text"), 4)).toBeNull();
    expect(answerText(q("scale"), "4")).toBeNull();
    expect(answerText(q("single_choice"), 1)).toBeNull();
    expect(answerText(q("multiple_choice"), [])).toBeNull();
    expect(answerText(q("multiple_choice"), "Diet")).toBeNull();
    expect(answerText(q("yes_no"), false)).toBe("No");
    expect(answerText(q("yes_no"), { value: false })).toBe("No");
    expect(answerText(q("yes_no"), { value: "yes" })).toBeNull();
    expect(answerText(q("yes_no"), "yes")).toBeNull();
    expect(answerText(q("photo"), { mediaId: "m" })).toBeNull();
    expect(answerText(q("short_text"), null)).toBeNull();
    expect(answerText(q("short_text"), undefined)).toBeNull();
  });
});
