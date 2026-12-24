import {
  type Language,
  currentLanguage,
  parseTypedNumber,
  t,
  translator,
} from "@persistence/i18n";
import { Type, type TSchema } from "@sinclair/typebox";
import { Value } from "@sinclair/typebox/value";
import type { Resolver } from "react-hook-form";
import { schemaResolver, type ServerFieldMap } from "@/shared/form";
import type {
  AnswerValue,
  PhotoAnswer,
  ProgressPoses,
  YesNoAnswer,
} from "@/domain/models/athleteForms";
import type { Question } from "@/domain/models/coachForms";
import {
  PROGRESS_PHOTO_POSES,
  type PendingProgressPhoto,
} from "@/domain/models/progressPhotos";
import { displayLocale, plainNumber } from "@/shared/utils/locale";

/**
 * PER-130 (C4f): an athlete filling in a coach's form, as a react-hook-form
 * with a TypeBox schema (the PER-147 pattern, see `coachFormForms.ts`).
 *
 * The schema is built from the request's own questions and checks what the
 * API's `validateAnswers` refuses (BE-C1 `questions.ts`), on the answers as
 * they will be sent. Fields are `q0`, `q1`… by question index: question ids
 * are the coach's, and an id like `__proto__` must never become a field.
 *
 * "This question needs an answer" is a `refine` rule rather than a required
 * property, so a blank number reports that and not "Enter a number."
 */

export type AnswerValues = Record<string, AnswerValue>;

/** The same limits as the API (`MAX_SHORT_TEXT`, `MAX_LONG_TEXT`, `MAX_DETAILS`). */
export const SHORT_TEXT_MAX = 500;
export const LONG_TEXT_MAX = 5000;
export const DETAILS_MAX = 500;
export const SCALE_MIN = 1;
export const SCALE_MAX = 5;

/** The English of three problems; the screen gets its own language. */
export const REQUIRED_PROBLEM = translator("en")("train:forms.answer.required");
/** New copy (PER-154): a progress-photos question with only some poses. */
export const ALL_POSES_PROBLEM = translator("en")(
  "train:forms.answer.allPoses",
);
export const SERVER_PROBLEM = translator("en")("train:forms.answer.check");

export const fieldOf = (index: number) => `q${index}`;

/** A question's empty answer, as the screen holds it. */
export function emptyAnswer(q: Question): AnswerValue {
  switch (q.type) {
    case "short_text":
    case "long_text":
    case "number":
      return "";
    case "multiple_choice":
      return [];
    case "yes_no":
      return { value: null, details: "" };
    case "photo":
      return isProgressPhotos(q)
        ? { uri: null, mediaId: null, poses: emptyPoses() }
        : { uri: null, mediaId: null };
    default:
      return null;
  }
}

/** PER-154: a photo question that takes progress photos (C4f). */
export function isProgressPhotos(q: Question): boolean {
  return q.type === "photo" && q.prefill === "progress_photos";
}

export function emptyPoses(): ProgressPoses {
  return { front: null, side: null, back: null };
}

/** How many of the three poses a progress-photos answer has. */
export function posesTaken(v: PhotoAnswer): number {
  return PROGRESS_PHOTO_POSES.filter((pose) => v.poses?.[pose]).length;
}

/** Default values for every question, with any saved draft on top. */
export function answerDefaults(
  questions: readonly Question[],
  saved: AnswerValues = {},
): AnswerValues {
  const out: AnswerValues = {};
  questions.forEach((q, i) => {
    const key = fieldOf(i);
    out[key] = Object.hasOwn(saved, key) ? saved[key]! : emptyAnswer(q);
  });
  return out;
}

/**
 * The same answers with each number written for the language on screen
 * (PER-246): "10,000" typed in English is "10000" in German, where it would
 * be read as ten. Text that isn't a number, and every other answer, stays as
 * typed.
 */
export function numbersInCurrentLanguage(
  questions: readonly Question[],
  values: AnswerValues,
  from: Language,
): AnswerValues {
  if (from === currentLanguage()) return values;
  const out = { ...values };
  questions.forEach((q, i) => {
    const raw = values[fieldOf(i)];
    if (q.type !== "number" || typeof raw !== "string") return;
    const n = parseTypedNumber(raw, from);
    if (n !== null) out[fieldOf(i)] = plainNumber(n);
  });
  return out;
}

const fmt = (n: number) => n.toLocaleString(displayLocale("en-GB"));

function isYesNo(v: unknown): v is YesNoAnswer {
  return typeof v === "object" && v !== null && "details" in v;
}

function isPhoto(v: unknown): v is PhotoAnswer {
  return typeof v === "object" && v !== null && "uri" in v;
}

/**
 * The answer as the API takes it, or undefined when it's blank. A photo
 * that's on the phone but not uploaded yet prepares as `"local"`, so the
 * schema counts it as answered; `toApiAnswers` sends only media ids.
 */
export function prepareAnswer(
  q: Question,
  raw: AnswerValue | undefined,
  language: Language = currentLanguage(),
): unknown {
  switch (q.type) {
    case "short_text":
    case "long_text": {
      const text = typeof raw === "string" ? raw.trim() : "";
      return text === "" ? undefined : text;
    }
    case "number": {
      if (typeof raw === "number") return raw;
      const text = typeof raw === "string" ? raw.trim() : "";
      if (text === "") return undefined;
      return parseTypedNumber(text, language) ?? text;
    }
    case "scale":
      return typeof raw === "number" ? raw : undefined;
    case "single_choice":
      return typeof raw === "string" && raw !== "" ? raw : undefined;
    case "multiple_choice":
      return Array.isArray(raw) && raw.length > 0
        ? (q.options ?? []).filter((o) => raw.includes(o))
        : undefined;
    case "yes_no": {
      if (!isYesNo(raw) || raw.value === null) return undefined;
      const details = raw.details.trim();
      return q.detailsIfYes && raw.value && details
        ? { value: true, details }
        : raw.value;
    }
    case "photo":
      if (!isPhoto(raw)) return undefined;
      // PER-154: all three poses or none; the front is the answer.
      if (isProgressPhotos(q) && raw.poses) {
        const taken = posesTaken(raw);
        if (taken === 0) return undefined;
        if (taken < PROGRESS_PHOTO_POSES.length) return "partial";
      }
      if (raw.mediaId) return { mediaId: raw.mediaId };
      return raw.uri ? "local" : undefined;
  }
}

function answerSchema(q: Question): TSchema {
  switch (q.type) {
    case "short_text":
    case "long_text": {
      const max = q.type === "short_text" ? SHORT_TEXT_MAX : LONG_TEXT_MAX;
      return Type.String({
        maxLength: max,
        errorMessage: () => t("train:forms.answer.tooLong", { max: fmt(max) }),
      });
    }
    case "number":
      return Type.Number({
        ...(q.min !== undefined ? { minimum: q.min } : {}),
        ...(q.max !== undefined ? { maximum: q.max } : {}),
        errorMessage: {
          Number: () => t("train:forms.answer.number"),
          NumberMinimum: () =>
            t("train:forms.answer.min", { min: fmt(q.min ?? 0) }),
          NumberMaximum: () =>
            t("train:forms.answer.max", { max: fmt(q.max ?? 0) }),
        },
      });
    case "scale":
      return Type.Integer({
        minimum: SCALE_MIN,
        maximum: SCALE_MAX,
        errorMessage: () =>
          t("train:forms.answer.scale", { min: SCALE_MIN, max: SCALE_MAX }),
      });
    case "single_choice":
      return Type.Union(
        (q.options ?? []).map((o) => Type.Literal(o)),
        { errorMessage: () => t("train:forms.answer.chooseOne") },
      );
    case "multiple_choice":
      return Type.Array(
        Type.Union((q.options ?? []).map((o) => Type.Literal(o))),
        { errorMessage: () => t("train:forms.answer.chooseFrom") },
      );
    case "yes_no":
      return Type.Union(
        [
          Type.Boolean(),
          Type.Object({
            value: Type.Boolean(),
            details: Type.String({ maxLength: DETAILS_MAX }),
          }),
        ],
        {
          errorMessage: () =>
            t("train:forms.answer.detailsTooLong", { max: fmt(DETAILS_MAX) }),
        },
      );
    case "photo":
      return Type.Union(
        [
          Type.Literal("local"),
          Type.Object({ mediaId: Type.String({ minLength: 1 }) }),
        ],
        isProgressPhotos(q)
          ? { errorMessage: () => t("train:forms.answer.allPoses") }
          : {},
      );
  }
}

export type AnswerForm = {
  resolver: Resolver<AnswerValues>;
  /** The values the schema checks (blank answers left out). */
  prepare: (values: AnswerValues) => Record<string, unknown>;
  /** True when question `index` can be left: answered well, or optional and blank. */
  accepts: (values: AnswerValues, index: number) => boolean;
  /** `{ [question id]: answer }` for the API; photos by media id only. */
  toApiAnswers: (
    values: AnswerValues,
    /** The language the numbers were typed in. */
    language?: Language,
  ) => Record<string, unknown>;
  /** 422 `invalid_answers` → the question's field (`errors[].at` is its id). */
  serverMap: ServerFieldMap<AnswerValues>;
};

/** Everything the fill-in screen needs to validate one request's questions. */
export function answerForm(questions: readonly Question[]): AnswerForm {
  const properties: Record<string, TSchema> = {};
  questions.forEach((q, i) => {
    properties[fieldOf(i)] = Type.Optional(answerSchema(q));
  });
  const schema = Type.Object(properties);

  const prepare = (values: AnswerValues) => {
    const out: Record<string, unknown> = {};
    questions.forEach((q, i) => {
      const v = prepareAnswer(q, values[fieldOf(i)]);
      if (v !== undefined) out[fieldOf(i)] = v;
    });
    return out;
  };

  const refine = (prepared: Record<string, unknown>) => {
    const out: Record<string, string> = {};
    questions.forEach((q, i) => {
      if (q.required && !Object.hasOwn(prepared, fieldOf(i))) {
        out[fieldOf(i)] = t("train:forms.answer.required");
      }
    });
    return out;
  };

  const resolver = schemaResolver<AnswerValues>(schema, {
    prepare,
    refine: refine as (prepared: never) => Partial<Record<string, string>>,
  });

  const accepts = (values: AnswerValues, index: number) => {
    const q = questions[index];
    if (!q) return true;
    const v = prepareAnswer(q, values[fieldOf(index)]);
    if (v === undefined) return !q.required;
    return Value.Check(answerSchema(q), v);
  };

  const toApiAnswers = (values: AnswerValues, language?: Language) => {
    const out: Record<string, unknown> = {};
    questions.forEach((q, i) => {
      const v = prepareAnswer(q, values[fieldOf(i)], language);
      if (v === undefined || v === "local" || v === "partial") return;
      // defineProperty: a question id of `__proto__` stays an own key.
      Object.defineProperty(out, q.id, {
        value: v,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    });
    return out;
  };

  const serverMap = Object.create(null) as ServerFieldMap<AnswerValues>;
  questions.forEach((q, i) => {
    serverMap[q.id] = {
      field: fieldOf(i),
      get message() {
        return t("train:forms.answer.check");
      },
    };
  });

  return { resolver, prepare, accepts, toApiAnswers, serverMap };
}

/** Photo answers on the phone that still need uploading, by question index. */
export function photosToUpload(
  questions: readonly Question[],
  values: AnswerValues,
): { index: number; uri: string }[] {
  const out: { index: number; uri: string }[] = [];
  questions.forEach((q, i) => {
    const v = values[fieldOf(i)];
    if (q.type === "photo" && isPhoto(v) && v.uri && !v.mediaId) {
      out.push({ index: i, uri: v.uri });
    }
  });
  return out;
}

/** True when any photo question has a photo (uploaded or not). */
export function hasPhotoAnswer(
  questions: readonly Question[],
  values: AnswerValues,
): boolean {
  return questions.some((q, i) => {
    const v = values[fieldOf(i)];
    return q.type === "photo" && isPhoto(v) && (!!v.uri || !!v.mediaId);
  });
}

/** The index of the first question with an error, if any. */
export function firstErrorIndex(
  questions: readonly Question[],
  errors: Record<string, unknown>,
): number | null {
  for (let i = 0; i < questions.length; i++) {
    if (errors[fieldOf(i)]) return i;
  }
  return null;
}

/**
 * How many questions have an answer, for the one-page form's "3 of 8
 * answered". A progress-photos answer counts once all three poses are in.
 */
export function answeredCount(
  questions: readonly Question[],
  values: AnswerValues,
): number {
  return questions.filter((q, i) => {
    const v = prepareAnswer(q, values[fieldOf(i)]);
    return v !== undefined && v !== "partial";
  }).length;
}

/**
 * PER-154: each answered progress-photos question's three photos, front,
 * side, back, to save to Photos once the form has sent.
 */
export function progressPhotoSets(
  questions: readonly Question[],
  values: AnswerValues,
): PendingProgressPhoto[][] {
  const out: PendingProgressPhoto[][] = [];
  questions.forEach((q, i) => {
    const v = values[fieldOf(i)];
    if (!isProgressPhotos(q) || !isPhoto(v) || !v.poses) return;
    const photos = PROGRESS_PHOTO_POSES.map((pose) => v.poses![pose]);
    if (photos.every((p): p is PendingProgressPhoto => p !== null)) {
      out.push(photos);
    }
  });
  return out;
}
