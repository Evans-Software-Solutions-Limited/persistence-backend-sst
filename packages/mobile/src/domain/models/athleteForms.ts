import { type Language, t } from "@persistence/i18n";
import type { FormTrigger, Question } from "./coachForms";
import type { PendingProgressPhoto, ProgressPhotoPose } from "./progressPhotos";

/**
 * PER-130 (APP-C2): the athlete's side of coach forms (backend design C, D3
 * "Athlete" and D6). Wire shapes mirror the merged BE-C1 routes:
 *
 *   GET  /users/me/form-requests                → AthleteFormRequests
 *   POST /users/me/form-requests/:id/response   → 201 response, or
 *        409 `request_closed` / 422 `invalid_answers` / 404
 *   POST /users/me/media/uploads                → FormAnswerUpload (BE-F1)
 *   GET  /users/me/form-history                 → AthleteFormHistory (PER-154)
 *
 * camelCase on the wire, so the adapter passes payloads straight through.
 */

/** `AthleteRequestDTO`: one form to fill in, with its version's questions. */
export type AthleteFormRequest = {
  id: string;
  formId: string;
  title: string;
  description: string | null;
  coach: { id: string; name: string | null };
  trigger: FormTrigger;
  periodKey: string;
  sentAt: string;
  dueAt: string | null;
  /** A missed request can still be answered until this time (7 days). */
  closesAt: string | null;
  status: "pending" | "missed";
  /** True once it's missed: answering it now is late. */
  late: boolean;
  version: { id: string; version: number; questions: Question[] };
};

/** `GET /users/me/form-requests` (pending and missed, Coach-tab order). */
export type AthleteFormRequests = {
  requests: AthleteFormRequest[];
  asOf: string;
};

/** `POST /users/me/media/uploads` (purpose `form_answer`). */
export type FormAnswerUpload = {
  mediaId: string;
  status: "pending" | "ready";
  /** The presigned PUT; null once the file is there. */
  upload: {
    url: string;
    method: "PUT";
    headers: Record<string, string>;
    expiresAt: string;
  } | null;
};

/** A refused or accepted response submit: the raw status and body. */
export type FormResponseSubmit = { status: number; json: unknown };

/**
 * One answer as the fill-in screen holds it (react-hook-form values). The
 * API shape is made from it when the form is sent (`toApiAnswers`).
 *
 * - text questions and numbers: the typed text;
 * - scale: 1–5, or null;
 * - single choice: the option, or null; multiple choice: the options;
 * - yes/no: the answer and any details;
 * - photo: the picture on this phone and, once uploaded, its media id.
 */
export type AnswerValue =
  | string
  | number
  | null
  | string[]
  | { value: boolean | null; details: string }
  | PhotoAnswer;

/**
 * PER-154 (C4f): a `progress_photos` question takes a front, side and back
 * photo, kept on the phone as progress photos. The front is the answer the
 * coach sees (`uri` / `mediaId`); all three save to Photos when it sends.
 */
export type ProgressPoses = Record<
  ProgressPhotoPose,
  PendingProgressPhoto | null
>;

export type PhotoAnswer = {
  uri: string | null;
  mediaId: string | null;
  poses?: ProgressPoses;
};
export type YesNoAnswer = { value: boolean | null; details: string };

/**
 * What this phone knows about one request beyond the server's list: the
 * draft ("Saved as you go"), and what happened when it was sent. Kept in
 * `form_request_local`, so it survives restarts and offline.
 */
export type LocalFormState = {
  requestId: string;
  /** Copied from the request, so a sent form still shows once the server
   * list no longer has it ("Done and missed"). */
  title: string;
  coachId: string;
  trigger: FormTrigger;
  /** Answers by question index (`q0`, `q1`…), as the form holds them. */
  answers: Record<string, AnswerValue>;
  /** The question last shown, so reopening carries on from there. */
  step: number;
  updatedAt: string;
  /** When Send was pressed; null while it's a draft. */
  submittedAt: string | null;
  /** When the server accepted it; null while it waits to send. */
  sentAt: string | null;
  /** 409 `request_closed` / 404: shown as "This check-in is no longer needed". */
  closed: boolean;
  /** The server refused the answers (422): the body, so the form can show it. */
  rejected: unknown;
  /** Idempotency keys for a form sent straight away (photo forms). */
  submitKey: string | null;
  uploadKeys: Record<string, string>;
  /** C10q "Later" (or starting one): the joining-forms page has been seen. */
  introSeen: boolean;
  /**
   * PER-154 (C4f): the answers "Filled for you" put in, by field, with the
   * value it put there. Kept with the draft so a form resumed days later
   * still knows a kept weight came from Body. Absent on older drafts.
   */
  prefilled?: Record<string, string>;
  /**
   * PER-246: the app's language when `answers` was saved. Number answers are
   * kept as typed, and "10,000" is ten in German. Absent (English) on older
   * drafts.
   */
  language?: Language;
  /**
   * PER-247: dismissed on this phone. `sentAt` is the send it was for, so a
   * form the coach sends again shows again. `synced` once the server has it.
   */
  dismissed?: { sentAt: string; synced: boolean };
};

/** What dismissing a form needs to know about it: a due or a past one. */
export type DismissibleForm = {
  requestId: string;
  title: string;
  coachId: string;
  trigger: FormTrigger;
  sentAt: string;
};

/**
 * C10q health-screening line, approved by Brad on 29 Nov (PER-154), with the
 * coach's first name ("your coach" without one).
 */
export function healthScreeningCopy(coachFirstName: string | null): string {
  const name = coachFirstName?.trim() || t("train:forms.join.yourCoachInline");
  return t("train:forms.join.healthScreening", { name });
}

// ── PER-154: past responses, missed and paused ("Done and missed") ──────────

/** A past response's answers, with the questions it answered and the reply. */
export type PastFormResponse = {
  id: string;
  submittedAt: string;
  /** Sent after it was due. */
  late: boolean;
  /** `{ [question id]: answer }`, as the API stored it. */
  answers: Record<string, unknown>;
  reviewedAt: string | null;
  /** The coach's reply ("Ellie replied"), or null. */
  replyText: string | null;
  version: { id: string; version: number; questions: Question[] };
};

/**
 * One past form (`GET /users/me/form-history` → `items[]`): completed, with
 * its response, or missed (past its due date and the 7-day late window).
 */
export type FormHistoryItem = {
  requestId: string;
  formId: string;
  title: string;
  coach: { id: string; name: string | null };
  trigger: FormTrigger;
  periodKey: string;
  sentAt: string;
  dueAt: string | null;
  status: "completed" | "missed";
  /** Missed, and a later request of the same form came after it. */
  replaced: boolean;
  response: PastFormResponse | null;
};

/** A repeating form a coach has paused for this athlete (C10r). */
export type PausedForm = {
  formId: string;
  title: string;
  coach: { id: string; name: string | null };
  trigger: FormTrigger;
  pausedAt: string;
};

/** `GET /users/me/media/:mediaId`: a 15-minute view link to the athlete's own photo. */
export type MediaView = {
  mediaId: string;
  contentType: string;
  url: string;
  expiresAt: string;
};

/** `GET /users/me/form-history`, cached in `cached_form_history`. */
export type AthleteFormHistory = {
  items: FormHistoryItem[];
  paused: PausedForm[];
  nextCursor: string | null;
  asOf: string;
};
