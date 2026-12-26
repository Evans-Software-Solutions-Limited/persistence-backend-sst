/**
 * Coach–client messages on the phone (PER-136, APP-E1; design E).
 *
 * Reads are cache-first: `cached_chat_threads` and `cached_chat_messages`
 * (the last 100 per thread) keep every conversation readable offline. A
 * message written on the phone goes into `chat_outbox` first, with a message
 * id made here; `flushChatOutboxCommand` sends it with that same id once
 * connected, so a replay after a dropped connection is the same message to
 * Stream, never a duplicate. Photos wait in the outbox until they upload.
 */
import type { ApiPort } from "@/domain/ports/api.port";
import type {
  ChatError,
  ChatEvent,
  ChatTransportPort,
} from "@/domain/ports/chat.port";
import type { StoragePort } from "@/domain/ports/storage.port";
import {
  CHAT_MESSAGE_LIMIT,
  type ChatDraft,
  type ChatMessage,
  type ChatOutboxItem,
  type ChatThread,
} from "@/domain/models/chat";
import {
  applyIncoming,
  applySummaries,
  classifySendError,
  composerAccess,
  isSendable,
  mergeMessages,
  outboxAsMessage,
  reconcileThreads,
  replaceMessage,
  refusedCopy,
  sendableOutbox,
  toStreamAttachments,
  type ThreadSummary,
} from "@/domain/services/chat.service";
import { newIdempotencyKey } from "@/shared/utils/idempotency";
import { fail, ok, type ApiError, type Result } from "@/shared/errors";

export type ChatDeps = {
  api: ApiPort;
  storage: StoragePort;
  chat: ChatTransportPort;
  now?: () => Date;
  newId?: () => string;
};

/** Why chat can't be used right now. */
export type ChatUnavailable =
  | "offline"
  | "not_configured"
  | "not_available"
  | "error";

// ─── Change notifications ───────────────────────────────────────────────────

const listeners = new Set<() => void>();

/**
 * Re-read chat in every mounted hook, now. The storage change bus is
 * debounced (and missing where the native listener isn't), so a sent
 * message would otherwise appear a beat late.
 */
export function notifyChatChanged(): void {
  for (const l of [...listeners]) l();
}

export function onChatChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const nowOf = (deps: ChatDeps) => (deps.now ? deps.now() : new Date());

export function unavailableFrom(error: ApiError): ChatUnavailable {
  if (error.code === "network" || error.code === "timeout") return "offline";
  if (error.status === 503) return "not_configured";
  if (error.status === 403) return "not_available";
  return "error";
}

// ─── Connecting ─────────────────────────────────────────────────────────────

/**
 * Open the Stream connection with a server-issued token (the secret never
 * leaves the server). Stream asks for a fresh token when one expires.
 *
 * `stillWanted` is asked once the token arrives: when it says no (the user
 * signed out and someone else signed in meanwhile), nothing connects, so the
 * stale connect can't replace the newer user's connection (Inspector Brad,
 * #584). The caller has moved on, so the "error" it gets back isn't shown.
 */
export async function connectChatCommand(
  deps: ChatDeps,
  userId: string,
  stillWanted: () => boolean = () => true,
): Promise<Result<void, ChatUnavailable>> {
  // A handshake still in flight for this user: wait for its real result,
  // so "connecting" is never reported as connected (Inspector Brad, #584).
  const pending = deps.chat.pendingConnect?.(userId);
  if (pending) return connectedResult(await pending);
  if (deps.chat.isConnectedAs(userId)) return ok(undefined);
  const first = await deps.api.getChatToken();
  if (!first.ok) return fail(unavailableFrom(first.error));
  if (first.value.userId !== userId) return fail("error");
  if (!stillWanted()) return fail("error");
  if (!first.value.translationKey) forgetTranslations(deps, userId);
  let initial: string | null = first.value.token;
  const connected = await deps.chat.connect({
    apiKey: first.value.apiKey,
    userId,
    translationKey: first.value.translationKey ?? null,
    token: async () => {
      if (initial) {
        const t = initial;
        initial = null;
        return t;
      }
      const next = await deps.api.getChatToken();
      if (!next.ok) throw new Error(next.error.message);
      // Translation can be switched on or off while the app is open.
      const key = next.value.translationKey ?? null;
      deps.chat.setTranslationKey(key);
      if (!key) forgetTranslations(deps, userId);
      notifyChatChanged();
      return next.value.token;
    },
  });
  return connectedResult(connected);
}

/**
 * PER-246: translation is off, so the phone lets go of the translations it
 * saved. Otherwise they would come back the next time it is offline, when
 * nothing can say that translation is off.
 */
function forgetTranslations(deps: ChatDeps, userId: string): void {
  const plain = (m: ChatMessage): ChatMessage => {
    const { translation: _, senderLanguage: __, ...rest } = m;
    return rest;
  };
  const added = (m: ChatMessage | null) =>
    !!m && (m.translation !== undefined || m.senderLanguage !== undefined);
  const threads = deps.storage.getCachedChatThreads(userId);
  for (const { channelId } of threads) {
    const cached = deps.storage.getCachedChatMessages(userId, channelId);
    if (!cached.some(added)) continue;
    deps.storage.cacheChatMessages(userId, channelId, cached.map(plain));
  }
  if (!threads.some((t) => added(t.lastMessage))) return;
  deps.storage.cacheChatThreads(
    userId,
    threads.map((t) =>
      t.lastMessage ? { ...t, lastMessage: plain(t.lastMessage) } : t,
    ),
  );
}

function connectedResult(
  connected: Result<void, ChatError>,
): Result<void, ChatUnavailable> {
  if (!connected.ok) {
    return fail(connected.error.status === null ? "offline" : "error");
  }
  return ok(undefined);
}

// ─── Threads ────────────────────────────────────────────────────────────────

/**
 * Refresh the thread list from `GET /chat/channels`, then (when connected)
 * last messages and unread counts from Stream. A thread the server no
 * longer lists is forgotten with its messages and outbox: for an athlete,
 * access stops the moment coaching ends.
 */
export async function refreshChatThreadsCommand(
  deps: ChatDeps,
  userId: string,
): Promise<Result<ChatThread[], ChatUnavailable>> {
  const channels = await deps.api.getChatChannels();
  if (!channels.ok) return fail(unavailableFrom(channels.error));
  const { threads, removed } = reconcileThreads(
    deps.storage.getCachedChatThreads(userId),
    channels.value,
  );
  for (const id of removed) deps.storage.removeChatChannel(userId, id);
  deps.storage.cacheChatThreads(userId, threads);
  notifyChatChanged();
  if (!deps.chat.isConnectedAs(userId) || threads.length === 0) {
    return ok(threads);
  }
  const summaries = await deps.chat.queryThreads(userId);
  if (!summaries.ok) return ok(threads);
  const merged = applySummaries(
    deps.storage.getCachedChatThreads(userId),
    summaries.value,
  );
  deps.storage.cacheChatThreads(userId, merged);
  notifyChatChanged();
  return ok(merged);
}

function updateThread(
  deps: ChatDeps,
  userId: string,
  channelId: string,
  change: (t: ChatThread) => ChatThread,
): void {
  const threads = deps.storage.getCachedChatThreads(userId);
  if (!threads.some((t) => t.channelId === channelId)) return;
  deps.storage.cacheChatThreads(
    userId,
    threads.map((t) => (t.channelId === channelId ? change(t) : t)),
  );
}

function applySummary(t: ChatThread, s: ThreadSummary): ChatThread {
  return applySummaries([t], [s])[0]!;
}

/** Load a thread's latest messages from Stream into the cache. */
export async function loadChatThreadCommand(
  deps: ChatDeps,
  userId: string,
  channelId: string,
): Promise<Result<ChatMessage[], ChatUnavailable>> {
  if (!deps.chat.isConnectedAs(userId)) return fail("offline");
  const loaded = await deps.chat.loadMessages(
    channelId,
    userId,
    CHAT_MESSAGE_LIMIT,
  );
  if (!loaded.ok) {
    return fail(loaded.error.status === null ? "offline" : "error");
  }
  const messages = mergeMessages(
    deps.storage.getCachedChatMessages(userId, channelId),
    loaded.value.messages,
  );
  deps.storage.cacheChatMessages(userId, channelId, messages);
  updateThread(deps, userId, channelId, (t) =>
    applySummary(t, loaded.value.summary),
  );
  // Anything in the outbox that Stream already has went through.
  const ids = new Set(messages.map((m) => m.id));
  for (const item of deps.storage.getChatOutbox(userId)) {
    if (item.channelId === channelId && ids.has(item.id)) {
      deps.storage.removeChatOutboxItem(userId, item.id);
    }
  }
  notifyChatChanged();
  return ok(messages);
}

/** Mark a thread read: at once on the phone, and in Stream when connected. */
export async function markChatReadCommand(
  deps: ChatDeps,
  userId: string,
  channelId: string,
): Promise<void> {
  const thread = deps.storage
    .getCachedChatThreads(userId)
    .find((t) => t.channelId === channelId);
  if (thread && thread.unread > 0) {
    updateThread(deps, userId, channelId, (t) => ({ ...t, unread: 0 }));
    notifyChatChanged();
  }
  if (deps.chat.isConnectedAs(userId)) await deps.chat.markRead(channelId);
}

// ─── Sending ────────────────────────────────────────────────────────────────

export type QueueRefusal = "empty" | "read_only";

/**
 * Put a message in the outbox (it shows straight away as "Sending…").
 * Refused for an empty draft or a thread that is read-only.
 */
export function queueChatMessageCommand(
  deps: ChatDeps,
  userId: string,
  channelId: string,
  draft: ChatDraft,
): Result<ChatOutboxItem, QueueRefusal> {
  const thread =
    deps.storage
      .getCachedChatThreads(userId)
      .find((t) => t.channelId === channelId) ?? null;
  if (!composerAccess(thread).canSend) return fail("read_only");
  if (!isSendable(draft)) return fail("empty");
  const item: ChatOutboxItem = {
    id: deps.newId ? deps.newId() : newIdempotencyKey("msg"),
    channelId,
    userId,
    text: draft.text.trim(),
    link: draft.link,
    localImageUri: draft.imageUri,
    uploadedImageUrl: null,
    createdAt: nowOf(deps).toISOString(),
    status: "pending",
    error: null,
    attempts: 0,
  };
  deps.storage.saveChatOutboxItem(userId, item);
  notifyChatChanged();
  return ok(item);
}

export type FlushResult = { sent: number; failed: number; waiting: number };

const inFlight = new Map<string, Promise<FlushResult>>();

/**
 * Send the outbox, oldest first, each with its own message id. One run per
 * user at a time (a second call joins the first), so an item is never sent
 * twice at once. Stops at the first message that can't go for want of a
 * connection, so messages keep their order.
 */
export function flushChatOutboxCommand(
  deps: ChatDeps,
  userId: string,
): Promise<FlushResult> {
  const running = inFlight.get(userId);
  if (running) {
    // A message queued while a run is in flight isn't in that run's
    // snapshot: ask the run to go round once more when it finishes.
    rerun.add(userId);
    return running;
  }
  const run = drain(deps, userId).finally(() => inFlight.delete(userId));
  inFlight.set(userId, run);
  return run;
}

const rerun = new Set<string>();

/**
 * Flush, then again while calls arrived during the pass (Inspector Brad,
 * #584). Bounded: a pass never asks for another itself, and an offline pass
 * (something left waiting) stops; the reconnect flushes the rest.
 */
async function drain(deps: ChatDeps, userId: string): Promise<FlushResult> {
  let result: FlushResult;
  do {
    rerun.delete(userId);
    result = await flush(deps, userId);
  } while (rerun.has(userId) && result.waiting === 0);
  rerun.delete(userId);
  return result;
}

async function flush(deps: ChatDeps, userId: string): Promise<FlushResult> {
  const result: FlushResult = { sent: 0, failed: 0, waiting: 0 };
  const queue = sendableOutbox(deps.storage.getChatOutbox(userId));
  if (!deps.chat.isConnectedAs(userId)) {
    return { ...result, waiting: queue.length };
  }
  for (let i = 0; i < queue.length; i += 1) {
    if (!isQueued(deps, userId, queue[i]!.id)) continue;
    const outcome = await sendOne(deps, userId, queue[i]!);
    if (outcome === "sent") result.sent += 1;
    else if (outcome === "failed") result.failed += 1;
    else {
      result.waiting = queue.length - i;
      break;
    }
  }
  notifyChatChanged();
  return result;
}

/** False once the message was discarded, or its thread went (coaching ended). */
function isQueued(deps: ChatDeps, userId: string, id: string): boolean {
  return deps.storage.getChatOutbox(userId).some((o) => o.id === id);
}

async function sendOne(
  deps: ChatDeps,
  userId: string,
  start: ChatOutboxItem,
): Promise<"sent" | "failed" | "waiting"> {
  let item: ChatOutboxItem = {
    ...start,
    status: "sending",
    attempts: start.attempts + 1,
  };
  deps.storage.saveChatOutboxItem(userId, item);
  notifyChatChanged();

  const settle = (
    kind: ReturnType<typeof classifySendError>,
    message: string,
  ) => {
    if (kind === "duplicate") {
      // An earlier send landed: keep it in the thread as sent until the
      // next load brings Stream's copy (Inspector Brad, #584).
      recordMessage(deps, userId, outboxAsMessage(item), true);
      deps.storage.removeChatOutboxItem(userId, item.id);
      return "sent" as const;
    }
    // Removed while it was sending: a refusal must not bring it back.
    if (!isQueued(deps, userId, item.id)) return "failed" as const;
    if (kind === "refused") {
      deps.storage.saveChatOutboxItem(userId, {
        ...item,
        status: "failed",
        error: refusedCopy(message),
      });
      return "failed" as const;
    }
    deps.storage.saveChatOutboxItem(userId, { ...item, status: "pending" });
    return "waiting" as const;
  };

  if (item.localImageUri && !item.uploadedImageUrl) {
    const uploaded = await deps.chat.uploadImage(
      item.channelId,
      item.localImageUri,
    );
    if (!uploaded.ok) {
      const kind = classifySendError(uploaded.error);
      return settle(
        kind === "duplicate" ? "retry" : kind,
        uploaded.error.message,
      );
    }
    if (!isQueued(deps, userId, item.id)) return "failed";
    item = { ...item, uploadedImageUrl: uploaded.value };
    deps.storage.saveChatOutboxItem(userId, item);
  }

  const sent = await deps.chat.sendMessage(item.channelId, {
    id: item.id,
    text: item.text,
    attachments: toStreamAttachments(item.link, item.uploadedImageUrl),
    ...(item.link?.changeId ? { workoutChangeId: item.link.changeId } : {}),
  });
  if (!sent.ok)
    return settle(classifySendError(sent.error), sent.error.message);

  deps.storage.removeChatOutboxItem(userId, item.id);
  recordMessage(deps, userId, sent.value, true);
  return "sent";
}

/** Retry a message that was refused ("Not sent"). */
export function retryChatMessageCommand(
  deps: ChatDeps,
  userId: string,
  id: string,
): void {
  const item = deps.storage.getChatOutbox(userId).find((o) => o.id === id);
  if (!item) return;
  deps.storage.saveChatOutboxItem(userId, {
    ...item,
    status: "pending",
    error: null,
  });
  notifyChatChanged();
}

/** Delete a message that hasn't been sent. */
export function discardChatMessageCommand(
  deps: ChatDeps,
  userId: string,
  id: string,
): void {
  deps.storage.removeChatOutboxItem(userId, id);
  notifyChatChanged();
}

// ─── Live events ────────────────────────────────────────────────────────────

function recordMessage(
  deps: ChatDeps,
  userId: string,
  message: ChatMessage,
  isOpen: boolean,
): void {
  const cached = deps.storage.getCachedChatMessages(userId, message.channelId);
  deps.storage.cacheChatMessages(
    userId,
    message.channelId,
    mergeMessages(cached, [message]),
  );
  updateThread(deps, userId, message.channelId, (t) =>
    applyIncoming(t, message, userId, isOpen),
  );
}

/** A message that changed after it was sent, in the thread and the inbox. */
function recordChange(
  deps: ChatDeps,
  userId: string,
  changed: ChatMessage,
): void {
  const { channelId } = changed;
  const cached = deps.storage.getCachedChatMessages(userId, channelId);
  if (cached.some((m) => m.id === changed.id)) {
    deps.storage.cacheChatMessages(
      userId,
      channelId,
      replaceMessage(cached, changed),
    );
  }
  updateThread(deps, userId, channelId, (t) =>
    t.lastMessage?.id === changed.id ? { ...t, lastMessage: changed } : t,
  );
  notifyChatChanged();
}

/**
 * "Try again" under a message we couldn't translate (PER-246). The server
 * also saves the result on the Stream message, so it comes back with the next
 * load. True when there is nothing left to retry.
 */
export async function retryChatTranslationCommand(
  deps: ChatDeps,
  userId: string,
  channelId: string,
  messageId: string,
  /** The language on screen, which the answer is for. */
  language: string,
): Promise<boolean> {
  const answer = await deps.api.retryChatTranslation(channelId, messageId);
  if (!answer.ok) return false;
  // Read after the wait: the message may have been edited meanwhile.
  const message = deps.storage
    .getCachedChatMessages(userId, channelId)
    .find((m) => m.id === messageId);
  if (!message) return false;
  const translation =
    answer.value.status === "not_needed"
      ? {
          status: "not_needed" as const,
          language,
          sourceLanguage: null,
          text: null,
        }
      : deps.chat.checkTranslation(message, answer.value.translation);
  if (!translation) return false;
  recordChange(deps, userId, { ...message, translation });
  return true;
}

/**
 * A websocket event into the cache. `openChannelId` is the thread on
 * screen: a message arriving there isn't counted as unread.
 */
export function applyChatEventCommand(
  deps: ChatDeps,
  userId: string,
  event: ChatEvent,
  openChannelId: string | null,
): void {
  if (event.type === "message") {
    recordMessage(
      deps,
      userId,
      event.message,
      openChannelId === event.channelId,
    );
    if (event.message.userId === userId) {
      const waiting = deps.storage
        .getChatOutbox(userId)
        .find((o) => o.id === event.message.id);
      if (waiting) deps.storage.removeChatOutboxItem(userId, waiting.id);
    }
    notifyChatChanged();
    return;
  }
  if (event.type === "updated") {
    recordChange(deps, userId, event.message);
    return;
  }
  if (event.type === "read") {
    updateThread(deps, userId, event.channelId, (t) =>
      event.userId === userId
        ? { ...t, unread: 0 }
        : {
            ...t,
            otherLastReadAt:
              !t.otherLastReadAt || event.at > t.otherLastReadAt
                ? event.at
                : t.otherLastReadAt,
          },
    );
    notifyChatChanged();
  }
}
