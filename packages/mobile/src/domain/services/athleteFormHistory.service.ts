import { t, translator } from "@persistence/i18n";
import type {
  AthleteFormHistory,
  FormHistoryItem,
} from "@/domain/models/athleteForms";
import type { Question } from "@/domain/models/coachForms";
import { dayTime, repliedLine } from "./athleteForms.service";
import { displayLocale } from "@/shared/utils";
import type { CoachTextPart } from "./coachText.service";

/**
 * PER-154 — a past response opened from the Coach tab's chevron (C10p): the
 * coach's reply, then each question with the athlete's answer, read from
 * the cached history so it opens offline. Pure.
 */

/**
 * New copy (PER-154): an optional question left blank. This is the English;
 * the screen gets it in its own language.
 */
export const NOT_ANSWERED = translator("en")("train:forms.past.notAnswered");

export type PastAnswer = {
  questionId: string;
  prompt: string;
  /** The answer as text; null for a photo. */
  text: string | null;
  /** A photo answer's media id (`GET /users/me/media/:id`). */
  photoMediaId: string | null;
  /**
   * PER-246: only when the question is translated. The choices picked are the
   * coach's words too, so they change with it.
   */
  translated?: { prompt: CoachTextPart; picked: CoachTextPart[] };
};

export type PastResponseView = {
  title: string;
  /** "Sent Sun 10:14". */
  sentLine: string;
  /** The coach's reply: "Ellie replied" and its text. */
  reply: { heading: string; text: string } | null;
  coachName: string | null;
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

const yesNo = (yes: boolean) =>
  yes ? t("train:forms.yes") : t("train:forms.no");

/** One stored answer as text (the API's normalised shapes, BE-C1). */
export function answerText(q: Question, value: unknown): string | null {
  if (value === undefined || value === null) return null;
  switch (q.type) {
    case "short_text":
    case "long_text":
      return typeof value === "string" && value !== "" ? value : null;
    case "number":
      return typeof value === "number"
        ? `${value.toLocaleString(displayLocale("en-GB"))}${q.unit ? ` ${q.unit}` : ""}`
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
      if (typeof value === "boolean") return yesNo(value);
      if (isRecord(value) && typeof value.value === "boolean") {
        const yes = yesNo(value.value);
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

function pickedOptions(q: Question, value: unknown): CoachTextPart[] {
  if (q.type !== "single_choice" && q.type !== "multiple_choice") return [];
  const picked: unknown[] = Array.isArray(value) ? value : [value];
  return picked
    .filter((v): v is string => typeof v === "string")
    .map((original) => {
      const at = q.options?.indexOf(original) ?? -1;
      return { original, translation: q.translations?.options?.[at] };
    });
}

export function pastResponseView(
  item: FormHistoryItem,
  now: Date = new Date(),
): PastResponseView | null {
  const response = item.response;
  if (!response) return null;
  const answers = response.answers ?? {};
  return {
    title: item.title,
    sentLine: t("train:forms.sent", {
      when: dayTime(response.submittedAt, now),
    }),
    reply: response.replyText
      ? { heading: repliedLine(item.coach.name), text: response.replyText }
      : null,
    coachName: item.coach.name,
    answers: response.version.questions.map((q) => {
      // Own keys only: a question id like `constructor` mustn't read the
      // prototype.
      const value = Object.hasOwn(answers, q.id) ? answers[q.id] : undefined;
      const photo = photoId(q, value);
      return {
        questionId: q.id,
        prompt: q.prompt,
        text: photo
          ? null
          : (answerText(q, value) ?? t("train:forms.past.notAnswered")),
        photoMediaId: photo,
        ...(q.translations
          ? {
              translated: {
                prompt: {
                  original: q.prompt,
                  translation: q.translations.prompt,
                },
                picked: pickedOptions(q, value),
              },
            }
          : {}),
      };
    }),
  };
}
