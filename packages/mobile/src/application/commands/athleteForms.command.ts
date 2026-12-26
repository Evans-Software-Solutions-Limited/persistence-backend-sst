/**
 * PER-130 (APP-C2) — the athlete's coach forms, offline-first (design C D6).
 *
 * - Due requests are cached with their questions (`cached_form_requests`),
 *   so a form can be filled in with no connection.
 * - Each request's draft and what happened when it was sent live in
 *   `form_request_local` ("Saved as you go"; "Waiting to send").
 * - Sending a form without photos queues
 *   `POST /users/me/form-requests/:id/response` (`form_response`); the
 *   queue stamps the `Idempotency-Key`, so a replay returns the stored
 *   response.
 * - A form with a photo needs a connection: the container uploads the photos
 *   and sends it straight away (`recordForm*` record the outcome).
 * - 409 `request_closed` (or 404) → "This check-in is no longer needed";
 *   422 `invalid_answers` → the form goes back to "To fill in" and shows the
 *   server's errors on its questions when it's opened.
 * - Dismissing an overdue or missed form (PER-247) queues
 *   `POST /users/me/form-requests/:id/dismiss` (`form_dismissal`).
 *
 * Entity ids are `<userId>:<requestId>` so the drain knows whose cache to update.
 */
import { type Language, currentLanguage } from "@persistence/i18n";
import type { UploadFile } from "@/domain/models/uploadFile";
import type { StoragePort, SyncQueueEntry } from "@/domain/ports/storage.port";
import { isAutoResolvableSyncEntry } from "@/domain/ports/sync.types";
import type { ApiPort } from "@/domain/ports/api.port";
import { prefilledIds } from "@/domain/services/formPrefill.service";
import type {
  AnswerValue,
  AthleteFormRequest,
  DismissibleForm,
  FormResponseSubmit,
  LocalFormState,
} from "@/domain/models/athleteForms";

export const FORM_RESPONSE_ENTITY = "form_response";

/** PER-247: the athlete took an overdue or missed form off their lists. */
export const FORM_DISMISSAL_ENTITY = "form_dismissal";

export const formResponseEndpoint = (requestId: string) =>
  `/users/me/form-requests/${encodeURIComponent(requestId)}/response`;

export const formDismissalEndpoint = (requestId: string) =>
  `/users/me/form-requests/${encodeURIComponent(requestId)}/dismiss`;

export type AthleteFormsDeps = {
  storage: StoragePort;
  userId: string;
  now?: () => Date;
};

function nowIso(deps: { now?: () => Date }): string {
  return (deps.now?.() ?? new Date()).toISOString();
}

/** The local state for a request, or a fresh one. */
export function localStateFor(
  storage: StoragePort,
  userId: string,
  request: AthleteFormRequest,
  now: string,
): LocalFormState {
  const found = storage
    .getLocalFormStates(userId)
    .find((l) => l.requestId === request.id);
  return (
    found ?? {
      requestId: request.id,
      title: request.title,
      coachId: request.coach.id,
      trigger: request.trigger,
      answers: {},
      step: 0,
      updatedAt: now,
      submittedAt: null,
      sentAt: null,
      closed: false,
      rejected: null,
      submitKey: null,
      uploadKeys: {},
      introSeen: false,
    }
  );
}

function update(
  deps: AthleteFormsDeps,
  request: AthleteFormRequest,
  change: (state: LocalFormState, now: string) => Partial<LocalFormState>,
): LocalFormState {
  const now = nowIso(deps);
  const current = localStateFor(deps.storage, deps.userId, request, now);
  const next: LocalFormState = {
    ...current,
    ...change(current, now),
    // Only a form that's showing gets here: it was sent again since, or the
    // dismissal was refused.
    dismissed: undefined,
    updatedAt: now,
  };
  deps.storage.saveLocalFormState(deps.userId, next);
  // An old dismissal must not go out now and take these answers with it.
  const stale = deps.storage
    .getQueuedEntriesForEntity(
      FORM_DISMISSAL_ENTITY,
      `${deps.userId}:${request.id}`,
    )
    .filter((e) => e.status !== "in_flight");
  if (stale.length > 0) deps.storage.discardEntries(stale.map((e) => e.id));
  return next;
}

/** Record what "Filled for you" put in; nothing to record keeps the old. */
function rememberFilled(
  filled: Record<string, string> | undefined,
): Partial<LocalFormState> {
  return filled && Object.keys(filled).length > 0 ? { prefilled: filled } : {};
}

/** "Saved as you go": the answers so far and the question on screen. */
export function saveFormDraftCommand(
  deps: AthleteFormsDeps,
  request: AthleteFormRequest,
  answers: Record<string, AnswerValue>,
  step: number,
  /** PER-154: the answers "Filled for you" put in (`filledInValues`). */
  prefilled?: Record<string, string>,
  /** The language the number answers are written in. */
  language: Language = currentLanguage(),
): LocalFormState {
  const filled = rememberFilled(prefilled);
  return update(deps, request, (s) => {
    // Editing a send whose queue row died (retries used up) makes it a
    // draft for real: the dead row goes, so a reconnect can't revive and
    // send the old answers (Inspector Brad, #571). An untouched dead send
    // keeps its row and is still revived.
    if (
      s.submittedAt !== null &&
      s.sentAt === null &&
      !s.closed &&
      JSON.stringify(s.answers) !== JSON.stringify(answers) &&
      discardDeadRows(deps.storage, `${deps.userId}:${request.id}`)
    ) {
      return { answers, step, language, submittedAt: null, ...filled };
    }
    return { answers, step, language, ...filled };
  });
}

/**
 * Drop this request's queue rows that can no longer send on their own
 * (retries used up, refused for good). Returns false, dropping nothing,
 * while a live row still exists.
 */
function discardDeadRows(storage: StoragePort, entityId: string): boolean {
  const rows = storage
    .getQueuedEntriesForEntity(FORM_RESPONSE_ENTITY, entityId)
    .filter((e) => e.status !== "completed");
  if (rows.some(isAutoResolvableSyncEntry)) return false;
  if (rows.length > 0) storage.discardEntries(rows.map((e) => e.id));
  return true;
}

/** Keys for a form sent straight away, kept so a retry can't duplicate. */
export function ensureSubmitKeysCommand(
  deps: AthleteFormsDeps,
  request: AthleteFormRequest,
  photoFields: readonly string[],
  newKey: () => string,
): LocalFormState {
  return update(deps, request, (s) => {
    const uploadKeys = { ...s.uploadKeys };
    for (const field of photoFields) uploadKeys[field] ??= newKey();
    return { submitKey: s.submitKey ?? newKey(), uploadKeys };
  });
}

/** C10q "Later" or "Start the first one": don't open the page by itself again. */
export function markJoinIntroSeenCommand(
  deps: AthleteFormsDeps,
  requests: readonly AthleteFormRequest[],
): void {
  for (const r of requests) update(deps, r, () => ({ introSeen: true }));
}

/** Drop a request from the cached list (sent, or closed on the server). */
function removeCachedRequest(
  storage: StoragePort,
  userId: string,
  requestId: string,
): void {
  const cached = storage.getCachedFormRequests(userId);
  if (!cached || !cached.requests.some((r) => r.id === requestId)) return;
  storage.cacheFormRequests(userId, {
    ...cached,
    requests: cached.requests.filter((r) => r.id !== requestId),
  });
}

function liveEntries(storage: StoragePort, entityId: string): SyncQueueEntry[] {
  return storage
    .getQueuedEntriesForEntity(FORM_RESPONSE_ENTITY, entityId)
    .filter(isAutoResolvableSyncEntry);
}

/**
 * Send a form with no photos: it waits on this phone ("Waiting to send")
 * and the queue sends it when there's a connection.
 */
export function queueFormResponseCommand(
  deps: AthleteFormsDeps,
  request: AthleteFormRequest,
  draft: Record<string, AnswerValue>,
  answers: Record<string, unknown>,
  /** PER-154: what "Filled for you" put in (`filledInValues`). */
  filled: Record<string, string> = {},
): LocalFormState {
  // Kept "Filled for you" answers go as `prefilled`, so Body doesn't save a
  // kept weight again; left out when none, like a phone without prefill.
  const prefilled = prefilledIds(request.version.questions, filled, draft);
  const payload = prefilled.length > 0 ? { answers, prefilled } : { answers };
  const state = update(deps, request, (_s, now) => ({
    answers: draft,
    language: currentLanguage(),
    submittedAt: now,
    sentAt: null,
    rejected: null,
    // Recorded with the send too, not only by a draft save: a form sent
    // untouched and sent again after its row died still lists a kept
    // weight (Inspector Brad, #590).
    ...rememberFilled(filled),
  }));
  const entityId = `${deps.userId}:${request.id}`;
  // A dead row from an earlier send (retries used up, refused for good)
  // goes, so a later Retry on it can't send the form a second time.
  const dead = deps.storage
    .getQueuedEntriesForEntity(FORM_RESPONSE_ENTITY, entityId)
    .filter((e) => e.status !== "completed" && !isAutoResolvableSyncEntry(e))
    .map((e) => e.id);
  if (dead.length > 0) deps.storage.discardEntries(dead);
  // Sent again before an earlier send left the phone: one request, newest
  // answers (the same Idempotency-Key).
  const unsent = liveEntries(deps.storage, entityId).find(
    (e) => e.dispatchCount === 0 && e.status !== "in_flight",
  );
  if (unsent) {
    deps.storage.updateMutationPayload(unsent.id, payload);
    return state;
  }
  deps.storage.enqueueMutation({
    entityType: FORM_RESPONSE_ENTITY,
    entityId,
    operation: "create",
    payload,
    endpoint: formResponseEndpoint(request.id),
    method: "POST",
  });
  return state;
}

/**
 * Dismiss an overdue or missed form (PER-247). It leaves the athlete's lists
 * now, offline too, its saved draft is cleared, and the queue tells the
 * server. Only an overdue or missed form can be dismissed: the caller offers
 * it for nothing else, and the server refuses it. A form waiting to send
 * stays; returns false.
 */
export function dismissFormCommand(
  deps: AthleteFormsDeps,
  form: DismissibleForm,
): boolean {
  const { storage, userId } = deps;
  const entityId = `${userId}:${form.requestId}`;
  // A dead send goes with its answers, so a reconnect can't revive it.
  if (!discardDeadRows(storage, entityId)) return false;
  storage.saveLocalFormState(userId, {
    requestId: form.requestId,
    title: form.title,
    coachId: form.coachId,
    trigger: form.trigger,
    answers: {},
    step: 0,
    updatedAt: nowIso(deps),
    submittedAt: null,
    sentAt: null,
    closed: false,
    rejected: null,
    submitKey: null,
    uploadKeys: {},
    introSeen: true,
    dismissed: { sentAt: form.sentAt, synced: false },
  });
  // One already on its way for this send is enough. One for an earlier send
  // goes: the server would refuse it.
  const rows = storage.getQueuedEntriesForEntity(
    FORM_DISMISSAL_ENTITY,
    entityId,
  );
  const same = rows.find(
    (e) => isAutoResolvableSyncEntry(e) && dismissedSend(e) === form.sentAt,
  );
  const old = rows.filter((e) => e !== same && e.status !== "in_flight");
  if (old.length > 0) storage.discardEntries(old.map((e) => e.id));
  if (!same) {
    storage.enqueueMutation({
      entityType: FORM_DISMISSAL_ENTITY,
      entityId,
      operation: "update",
      payload: { sentAt: form.sentAt },
      endpoint: formDismissalEndpoint(form.requestId),
      method: "POST",
    });
  }
  return true;
}

/** A form sent straight away (photos) was accepted. */
export function recordFormSentCommand(
  deps: AthleteFormsDeps,
  request: AthleteFormRequest,
  draft: Record<string, AnswerValue>,
  language: Language = currentLanguage(),
): void {
  update(deps, request, (_s, now) => ({
    answers: draft,
    language,
    submittedAt: now,
    sentAt: now,
    rejected: null,
  }));
  removeCachedRequest(deps.storage, deps.userId, request.id);
}

/** 409 `request_closed` / 404: "This check-in is no longer needed". */
export function recordFormClosedCommand(
  deps: AthleteFormsDeps,
  request: AthleteFormRequest,
): void {
  // A form this phone already sent stays "Sent" (Inspector Brad, #571).
  update(deps, request, (s, now) =>
    s.sentAt !== null
      ? {}
      : { closed: true, submittedAt: s.submittedAt ?? now },
  );
  removeCachedRequest(deps.storage, deps.userId, request.id);
}

/**
 * Requests whose queued response can still reach the server. A row that
 * used up its retries, was refused for good, or was discarded on the
 * sync-failed screen is not here.
 */
export function liveFormResponseIds(
  storage: StoragePort,
  userId: string,
): Set<string> {
  return queuedIds(
    storage,
    userId,
    FORM_RESPONSE_ENTITY,
    isAutoResolvableSyncEntry,
  );
}

/**
 * Requests whose queued dismissal can still reach the server. One that ran out
 * of tries counts: a reconnect revives it, and there are no answers to give
 * back meanwhile, so the form stays away however long the phone is offline.
 */
export function liveFormDismissalIds(
  storage: StoragePort,
  userId: string,
): Set<string> {
  return queuedIds(
    storage,
    userId,
    FORM_DISMISSAL_ENTITY,
    (e) => e.status === "failed" || isAutoResolvableSyncEntry(e),
  );
}

function queuedIds(
  storage: StoragePort,
  userId: string,
  entityType: string,
  isLive: (entry: SyncQueueEntry) => boolean,
): Set<string> {
  const prefix = `${userId}:`;
  const out = new Set<string>();
  for (const e of storage.getUncompletedMutations()) {
    if (
      e.entityType === entityType &&
      e.entityId?.startsWith(prefix) &&
      isLive(e)
    ) {
      out.add(e.entityId.slice(prefix.length));
    }
  }
  return out;
}

// ── Queue replay ─────────────────────────────────────────────────────────────

function parse(text: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(text) as unknown;
    return typeof v === "object" && v !== null && !Array.isArray(v)
      ? (v as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function ids(
  entry: SyncQueueEntry,
): { userId: string; requestId: string } | null {
  const [userId, requestId] = (entry.entityId ?? "").split(":");
  return userId && requestId ? { userId, requestId } : null;
}

function patchLocal(
  storage: StoragePort,
  userId: string,
  requestId: string,
  change: Partial<LocalFormState>,
  at: string,
): void {
  const local = storage
    .getLocalFormStates(userId)
    .find((l) => l.requestId === requestId);
  if (!local) return;
  storage.saveLocalFormState(userId, { ...local, ...change, updatedAt: at });
}

/** A queued response reached the server: "Sent 07:58". */
export function applyFormResponseSynced(
  storage: StoragePort,
  entry: SyncQueueEntry,
  now: Date = new Date(),
): void {
  if (entry.entityType !== FORM_RESPONSE_ENTITY) return;
  const id = ids(entry);
  if (!id) return;
  const at = now.toISOString();
  patchLocal(
    storage,
    id.userId,
    id.requestId,
    { sentAt: at, rejected: null },
    at,
  );
  removeCachedRequest(storage, id.userId, id.requestId);
}

/**
 * A queued response the server refused for good. Returns true when it was
 * handled here (the caller resolves the queue row; it is never retried):
 *
 * - 409 `request_closed`, or 404 (the request is gone): closed;
 * - 422 `invalid_answers`: back to "To fill in", with the server's errors.
 */
export function applyFormResponseRefusal(
  storage: StoragePort,
  entry: SyncQueueEntry,
  status: number,
  bodyText: string,
  now: Date = new Date(),
): boolean {
  if (entry.entityType !== FORM_RESPONSE_ENTITY) return false;
  const id = ids(entry);
  if (!id) return false;
  const body = parse(bodyText);
  const at = now.toISOString();
  if (
    (status === 409 && body?.code === "request_closed") ||
    (status === 404 && body?.code === "request_not_found")
  ) {
    // Never "no longer needed" over a send that reached the server: a form
    // already sent stays sent, and "completed" for this phone's own
    // submission means an earlier send of it landed (Inspector Brad, #571).
    const local = storage
      .getLocalFormStates(id.userId)
      .find((l) => l.requestId === id.requestId);
    if (!local?.sentAt) {
      const ours =
        status === 409 &&
        body?.reason === "completed" &&
        local?.submittedAt != null;
      patchLocal(
        storage,
        id.userId,
        id.requestId,
        ours ? { sentAt: at, rejected: null } : { closed: true },
        at,
      );
    }
    removeCachedRequest(storage, id.userId, id.requestId);
    return true;
  }
  if (status === 422 && body?.code === "invalid_answers") {
    patchLocal(
      storage,
      id.userId,
      id.requestId,
      { submittedAt: null, sentAt: null, rejected: { status, json: body } },
      at,
    );
    return true;
  }
  return false;
}

/** The send a queued dismissal is for. */
const dismissedSend = (entry: SyncQueueEntry) => parse(entry.payload)?.sentAt;

/** A queued dismissal reached the server. */
export function applyFormDismissalSynced(
  storage: StoragePort,
  entry: SyncQueueEntry,
  now: Date = new Date(),
): void {
  const id = entry.entityType === FORM_DISMISSAL_ENTITY ? ids(entry) : null;
  if (!id) return;
  const local = storage
    .getLocalFormStates(id.userId)
    .find((l) => l.requestId === id.requestId);
  if (!local?.dismissed || local.dismissed.sentAt !== dismissedSend(entry)) {
    return;
  }
  storage.saveLocalFormState(id.userId, {
    ...local,
    dismissed: { ...local.dismissed, synced: true },
    updatedAt: now.toISOString(),
  });
}

/**
 * A queued dismissal the server refused for good. Returns true when it was
 * handled here (the queue row is resolved, never retried):
 *
 * - 409 `request_not_overdue` (answered on another phone) or
 *   `request_sent_again` (by the coach): this phone stops hiding it.
 * - 404 `request_not_found`: it's gone, so there's nothing left to hide.
 */
export function applyFormDismissalRefusal(
  storage: StoragePort,
  entry: SyncQueueEntry,
  status: number,
  bodyText: string,
): boolean {
  if (entry.entityType !== FORM_DISMISSAL_ENTITY) return false;
  const id = ids(entry);
  const code = parse(bodyText)?.code;
  if (!id) return false;
  // Only this dismissal goes: a draft, a send or a newer dismissal is kept.
  const forget = () => {
    const local = storage
      .getLocalFormStates(id.userId)
      .find((l) => l.requestId === id.requestId);
    if (local?.dismissed && local.dismissed.sentAt === dismissedSend(entry)) {
      storage.removeLocalFormState(id.userId, id.requestId);
    }
  };
  if (
    status === 409 &&
    (code === "request_not_overdue" || code === "request_sent_again")
  ) {
    forget();
    return true;
  }
  if (status === 404 && code === "request_not_found") {
    forget();
    removeCachedRequest(storage, id.userId, id.requestId);
    return true;
  }
  return false;
}

// ── Housekeeping ─────────────────────────────────────────────────────────────

const KEEP_DONE_MS = 14 * 86_400_000;

/**
 * After a fresh list: forget sent or closed forms after two weeks, and
 * drafts of requests the server no longer has (answered elsewhere, or
 * closed). A form still waiting to send is always kept, and so is a
 * dismissal; one the server has goes after the same two weeks (PER-247).
 */
export function pruneFormLocals(
  storage: StoragePort,
  userId: string,
  requests: readonly AthleteFormRequest[],
  now: Date = new Date(),
): void {
  const open = new Set(requests.map((r) => r.id));
  const live = liveFormResponseIds(storage, userId);
  const dismissals = liveFormDismissalIds(storage, userId);
  for (const local of storage.getLocalFormStates(userId)) {
    if (
      local.dismissed &&
      !local.dismissed.synced &&
      dismissals.has(local.requestId)
    ) {
      continue;
    }
    const done =
      local.closed || local.sentAt !== null || !!local.dismissed?.synced;
    // Waiting only while its queue row can still send (Inspector Brad,
    // #571); a form whose row died counts as an unsent draft.
    const waiting =
      local.submittedAt !== null && !done && live.has(local.requestId);
    if (waiting) continue;
    const stale = done
      ? now.getTime() - new Date(local.updatedAt).getTime() > KEEP_DONE_MS
      : !open.has(local.requestId);
    if (stale) storage.removeLocalFormState(userId, local.requestId);
  }
}

// ── Sending a form with photos (needs a connection) ──────────────────────────

export type SendNowDeps = AthleteFormsDeps & {
  api: ApiPort;
  /** The photo as a JPEG ready to upload (resized on the phone). */
  readPhoto: (uri: string) => Promise<UploadFile>;
  newKey: () => string;
};

export type SendNowOutcome =
  | { kind: "sent" }
  | { kind: "closed" }
  | { kind: "invalid"; error: FormResponseSubmit }
  | { kind: "failed"; reason: "photo" | "network" };

/**
 * Upload each photo not uploaded yet (BE-F1 `form_answer`), then send the
 * response, all with keys kept on the phone so a retry never duplicates.
 * Uploaded media ids go into the draft as they arrive, so a retry after a
 * dropped connection doesn't upload them again. An upload key belongs to
 * one picture (field + file), so a retaken photo is a new upload.
 */
export async function sendFormNowCommand(
  deps: SendNowDeps,
  request: AthleteFormRequest,
  draft: Record<string, AnswerValue>,
  photos: readonly { field: string; uri: string }[],
  toApiAnswers: (
    values: Record<string, AnswerValue>,
    language: Language,
  ) => Record<string, unknown>,
  /** PER-154: what "Filled for you" put in (`filledInValues`). */
  filled: Record<string, string> = {},
): Promise<{ outcome: SendNowOutcome; draft: Record<string, AnswerValue> }> {
  // The draft's language: the app's can change while photos upload.
  const language = currentLanguage();
  const keyFor = (p: { field: string; uri: string }) => `${p.field}|${p.uri}`;
  // One send per form: a queued row for it (dead, or revived on reconnect
  // but not yet sent) goes before this one; one already on its way means
  // try again in a moment (Inspector Brad, #571).
  const queuedRows = deps.storage
    .getQueuedEntriesForEntity(
      FORM_RESPONSE_ENTITY,
      `${deps.userId}:${request.id}`,
    )
    .filter((e) => e.status !== "completed");
  if (queuedRows.some((e) => e.status === "in_flight")) {
    return { outcome: { kind: "failed", reason: "network" }, draft };
  }
  if (queuedRows.length > 0) {
    deps.storage.discardEntries(queuedRows.map((e) => e.id));
  }
  // Kept with the form before anything goes, so a failed send, a 422 or a
  // retry still knows what was filled in (Inspector Brad, #590).
  if (Object.keys(filled).length > 0) {
    update(deps, request, () => rememberFilled(filled));
  }
  const keys = ensureSubmitKeysCommand(
    deps,
    request,
    photos.map(keyFor),
    deps.newKey,
  );
  // Compared before the uploads: the language can change while they run.
  const kept = prefilledIds(request.version.questions, filled, draft);
  let values = { ...draft };
  const failed = (reason: "photo" | "network") => ({
    outcome: { kind: "failed" as const, reason },
    draft: values,
  });
  for (const photo of photos) {
    let blob: UploadFile;
    try {
      blob = await deps.readPhoto(photo.uri);
    } catch {
      return failed("photo");
    }
    const created = await deps.api.createFormAnswerUpload(
      blob.size,
      keys.uploadKeys[keyFor(photo)]!,
    );
    if (!created.ok) return failed("network");
    if (created.value.upload) {
      const put = await deps.api.putPresignedUpload(created.value.upload, blob);
      if (!put.ok) return failed("network");
    }
    // Spread: a progress-photos answer keeps its three poses (PER-154).
    const prior = values[photo.field];
    values = {
      ...values,
      [photo.field]: {
        ...(typeof prior === "object" && prior !== null && "uri" in prior
          ? prior
          : {}),
        uri: photo.uri,
        mediaId: created.value.mediaId,
      },
    };
    saveFormDraftCommand(deps, request, values, keys.step, undefined, language);
  }

  const sent = await deps.api.submitFormResponse(
    request.id,
    toApiAnswers(values, language),
    keys.submitKey!,
    kept,
  );
  if (!sent.ok) return failed("network");
  const { status, json } = sent.value;
  const code =
    typeof json === "object" && json !== null
      ? (json as { code?: unknown }).code
      : undefined;
  if (status >= 200 && status < 300) {
    recordFormSentCommand(deps, request, values, language);
    return { outcome: { kind: "sent" }, draft: values };
  }
  // 409 "completed": this athlete's own response is already on the server
  // (an earlier send landed, e.g. a dead row an edit retired). It's sent,
  // not "no longer needed"; the server keeps that first response, so this
  // send's answers (photos included) aren't saved (Inspector Brad, #571).
  const reason =
    typeof json === "object" && json !== null
      ? (json as { reason?: unknown }).reason
      : undefined;
  if (status === 409 && code === "request_closed" && reason === "completed") {
    recordFormSentCommand(deps, request, values, language);
    return { outcome: { kind: "sent" }, draft: values };
  }
  if (
    (status === 409 && code === "request_closed") ||
    (status === 404 && code === "request_not_found")
  ) {
    recordFormClosedCommand(deps, request);
    return { outcome: { kind: "closed" }, draft: values };
  }
  if (status === 422) {
    return { outcome: { kind: "invalid", error: sent.value }, draft: values };
  }
  return failed("network");
}
