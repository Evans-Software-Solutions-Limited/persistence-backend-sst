import type {
  AthleteFormHistory,
  FormHistoryItem,
} from "@/domain/models/athleteForms";
import type { Question } from "@/domain/models/coachForms";
import { firstName } from "@/domain/models/myCoaching";
import { dayTime } from "./athleteForms.service";

/**
 * PER-154 — a past response opened from the Coach tab's chevron (C10p): the
 * coach's reply, then each question with the athlete's answer, read from
 * the cached history so it opens offline. Pure.
 */

/** New copy (PER-154): an optional question left blank. */
export const NOT_ANSWERED = "Not answered";

export type PastAnswer = {
  questionId: string;
  prompt: string;
  /** The answer as text; null for a photo. */
  text: string | null;
  /** A photo answer's media id (`GET /users/me/media/:id`). */
  photoMediaId: string | null;
};

export type PastResponseView = {
  title: string;
  /** "Sent Sun 10:14". */
  sentLine: string;
  /** The coach's reply: "Ellie replied" and its text. */
  reply: { heading: string; text: string } | null;
  answers: PastAnswer[];
};

/** A completed item with its response, from the cached history. */
export function findPastResponse(
  history: AthleteFormHistory | null,
  requestId: string,
): FormHistoryItem | null {
  const item = history?.items.find((i) => i.requestId === requestId);
  return item && item.status === "completed" && item.response ? item : null;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** One stored answer as text (the API's normalised shapes, BE-C1). */
export function answerText(q: Question, value: unknown): string | null {
  if (value === undefined || value === null) return null;
  switch (q.type) {
    case "short_text":
    case "long_text":
      return typeof value === "string" && value !== "" ? value : null;
    case "number":
      return typeof value === "number"
        ? `${value.toLocaleString("en-GB")}${q.unit ? ` ${q.unit}` : ""}`
        : null;
    case "scale":
      return typeof value === "number" ? `${value} / 5` : null;
    case "single_choice":
      return typeof value === "string" ? value : null;
    case "multiple_choice":
      return Array.isArray(value) && value.length > 0
        ? value.filter((v) => typeof v === "string").join(", ")
        : null;
    case "yes_no": {
      if (typeof value === "boolean") return value ? "Yes" : "No";
      if (isRecord(value) && typeof value.value === "boolean") {
        const yes = value.value ? "Yes" : "No";
        return typeof value.details === "string" && value.details
          ? `${yes} · ${value.details}`
          : yes;
      }
      return null;
    }
    case "photo":
      return null;
  }
}

function photoId(q: Question, value: unknown): string | null {
  if (q.type !== "photo") return null;
  if (typeof value === "string" && value) return value;
  return isRecord(value) && typeof value.mediaId === "string"
    ? value.mediaId
    : null;
}

export function pastResponseView(
  item: FormHistoryItem,
  now: Date = new Date(),
): PastResponseView | null {
  const response = item.response;
  if (!response) return null;
  const answers = response.answers ?? {};
  const coach = firstName(item.coach.name ?? "") || "Your coach";
  return {
    title: item.title,
    sentLine: `Sent ${dayTime(response.submittedAt, now)}`,
    reply: response.replyText
      ? { heading: `${coach} replied`, text: response.replyText }
      : null,
    answers: response.version.questions.map((q) => {
      // Own keys only: a question id like `constructor` mustn't read the
      // prototype.
      const value = Object.hasOwn(answers, q.id) ? answers[q.id] : undefined;
      const photo = photoId(q, value);
      return {
        questionId: q.id,
        prompt: q.prompt,
        text: photo ? null : (answerText(q, value) ?? NOT_ANSWERED),
        photoMediaId: photo,
      };
    }),
  };
}
