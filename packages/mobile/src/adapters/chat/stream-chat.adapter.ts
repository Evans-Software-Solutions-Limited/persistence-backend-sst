import { StreamChat, type Channel, type Event } from "stream-chat";

import {
  CHAT_CHANNEL_TYPE,
  type ChatMessage,
  type ChatTranslation,
} from "@/domain/models/chat";
import type {
  ChatError,
  ChatEvent,
  ChatSendInput,
  ChatTransportPort,
} from "@/domain/ports/chat.port";
import {
  fromStreamMessage,
  type ThreadSummary,
  type TranslationCheck,
} from "@/domain/services/chat.service";
import { fail, ok, type Result } from "@/shared/errors";
import { translationCheck } from "./translationCheck";

/**
 * `connectUser` doesn't throw an HTTP error: Stream refusing the socket
 * (a bad token, a wrong API key) comes back as an Error whose message is JSON
 * carrying `StatusCode`, or with `StatusCode` set on the error itself. Read
 * it so a refusal isn't mistaken for having no connection.
 */
function wsStatusCode(e: { StatusCode?: unknown; message?: unknown }) {
  if (typeof e.StatusCode === "number") return e.StatusCode;
  if (typeof e.message !== "string" || !e.message.startsWith("{")) return null;
  try {
    const parsed = JSON.parse(e.message) as { StatusCode?: unknown };
    return typeof parsed.StatusCode === "number" ? parsed.StatusCode : null;
  } catch {
    return null;
  }
}

/** A thrown Stream / axios error as our `ChatError`. */
export function toChatError(err: unknown): ChatError {
  const e = (err ?? {}) as {
    status?: unknown;
    StatusCode?: unknown;
    code?: unknown;
    message?: unknown;
    response?: { status?: unknown };
  };
  const status =
    typeof e.status === "number"
      ? e.status
      : typeof e.response?.status === "number"
        ? e.response.status
        : wsStatusCode(e);
  return {
    kind: "chat",
    status,
    code:
      typeof e.code === "number" || typeof e.code === "string" ? e.code : null,
    message: typeof e.message === "string" ? e.message : "Chat request failed",
  };
}

async function attempt<T>(
  run: () => Promise<T>,
): Promise<Result<T, ChatError>> {
  try {
    return ok(await run());
  } catch (err) {
    return fail(toChatError(err));
  }
}

type ReadState = Record<
  string,
  { last_read?: Date | string; unread_messages?: number }
>;

/** Read state of a channel for `userId`: their unread, the other's last read. */
export function summaryOf(
  channel: Channel,
  userId: string,
  check: TranslationCheck | null = null,
): ThreadSummary {
  const channelId = channel.id ?? "";
  const messages = channel.state.latestMessages ?? channel.state.messages ?? [];
  let lastMessage: ChatMessage | null = null;
  for (let i = messages.length - 1; i >= 0 && !lastMessage; i -= 1) {
    lastMessage = fromStreamMessage(messages[i], channelId, check);
  }
  const read = (channel.state.read ?? {}) as ReadState;
  let otherLastReadAt: string | null = null;
  for (const [id, r] of Object.entries(read)) {
    if (id === userId || !r?.last_read) continue;
    const at = new Date(r.last_read);
    if (Number.isNaN(at.getTime())) continue;
    if (!otherLastReadAt || at.toISOString() > otherLastReadAt) {
      otherLastReadAt = at.toISOString();
    }
  }
  const mine = read[userId];
  return {
    channelId,
    lastMessage,
    unread:
      typeof mine?.unread_messages === "number"
        ? mine.unread_messages
        : channel.countUnread(),
    otherLastReadAt,
  };
}

/**
 * The plain `stream-chat` JS client (PER-136). Pure JavaScript: no Stream
 * React Native SDK and no native module, so it runs in the 1.2.0 binary.
 * Stream's own offline storage needs a native module, so it isn't used; the
 * commands keep our SQLite cache and outbox instead.
 */
/** What a connect cancelled by a disconnect (or a newer connect) returns. */
const CHAT_CANCELLED: ChatError = {
  kind: "chat",
  status: null,
  code: null,
  message: "Chat was disconnected",
};

export class StreamChatAdapter implements ChatTransportPort {
  private client: StreamChat | null = null;
  private userId: string | null = null;
  /** PER-246: null while translation is off. */
  private check: TranslationCheck | null = null;
  private translationKey: string | null = null;
  private readonly listeners = new Set<(event: ChatEvent) => void>();
  private unsubscribeClient: (() => void) | null = null;
  private pending: {
    userId: string;
    promise: Promise<Result<void, ChatError>>;
  } | null = null;

  constructor(
    private readonly create: (apiKey: string) => StreamChat = (apiKey) =>
      new StreamChat(apiKey, { timeout: 15_000 }),
  ) {}

  async connect(input: {
    apiKey: string;
    userId: string;
    token: () => Promise<string>;
    translationKey?: string | null;
  }): Promise<Result<void, ChatError>> {
    // A same-user caller during the handshake shares its real result.
    const pending = this.pendingConnect(input.userId);
    if (pending) return pending;
    if (this.client && this.userId === input.userId) return ok(undefined);
    // Register this connect before anything awaits, so a same-user caller
    // that arrives while the old client is still closing shares it instead
    // of building a second client (Inspector Brad, #584).
    const entry: {
      userId: string;
      promise: Promise<Result<void, ChatError>>;
    } = { userId: input.userId, promise: Promise.resolve(ok(undefined)) };
    entry.promise = (async (): Promise<Result<void, ChatError>> => {
      await this.closeClient();
      // A disconnect, or a connect for someone else, replaced this one
      // while the old client closed: don't open a client nobody wants.
      if (this.pending !== entry) return fail(CHAT_CANCELLED);
      const client = this.create(input.apiKey);
      this.client = client;
      this.userId = input.userId;
      this.setTranslationKey(input.translationKey ?? null);
      const sub = client.on((event) => this.emit(event));
      this.unsubscribeClient = () => sub.unsubscribe();
      const result = await attempt(() =>
        client.connectUser({ id: input.userId }, input.token),
      );
      if (this.pending === entry) this.pending = null;
      if (!result.ok) {
        // A newer connect may already have replaced (and closed) this
        // client; only tear down if it is still the current one.
        if (this.client === client) await this.closeClient();
        return result;
      }
      return ok(undefined);
    })();
    this.pending = entry;
    return entry.promise;
  }

  pendingConnect(userId: string): Promise<Result<void, ChatError>> | null {
    return this.pending && this.pending.userId === userId
      ? this.pending.promise
      : null;
  }

  isConnectedAs(userId: string): boolean {
    return this.client !== null && this.userId === userId;
  }

  translates(): boolean {
    return this.check !== null;
  }

  setTranslationKey(key: string | null): void {
    // The same key keeps its check, which remembers what it has proven.
    if (!this.client || key === this.translationKey) return;
    this.translationKey = key;
    this.check = key ? translationCheck(key) : null;
  }

  checkTranslation(
    message: { id: string; text: string },
    raw: unknown,
  ): ChatTranslation | null {
    return this.check?.(message, raw) ?? null;
  }

  async disconnect(): Promise<void> {
    this.pending = null;
    await this.closeClient();
  }

  /** Close the current client without cancelling a connect in progress. */
  private async closeClient(): Promise<void> {
    const client = this.client;
    this.unsubscribeClient?.();
    this.unsubscribeClient = null;
    this.client = null;
    this.userId = null;
    this.check = null;
    this.translationKey = null;
    if (client) {
      try {
        await client.disconnectUser();
      } catch {
        // Already closed: nothing to do.
      }
    }
  }

  private requireClient(): StreamChat {
    if (!this.client) {
      throw Object.assign(new Error("Chat isn't connected"), { status: null });
    }
    return this.client;
  }

  private channel(channelId: string): Channel {
    return this.requireClient().channel(CHAT_CHANNEL_TYPE, channelId);
  }

  async queryThreads(
    userId: string,
  ): Promise<Result<ThreadSummary[], ChatError>> {
    return attempt(async () => {
      const channels = await this.requireClient().queryChannels(
        { type: CHAT_CHANNEL_TYPE, members: { $in: [userId] } },
        [{ last_message_at: -1 }],
        { watch: true, state: true, message_limit: 1, limit: 30 },
      );
      return channels.map((c) => summaryOf(c, userId, this.check));
    });
  }

  async loadMessages(
    channelId: string,
    userId: string,
    limit: number,
  ): Promise<
    Result<{ messages: ChatMessage[]; summary: ThreadSummary }, ChatError>
  > {
    return attempt(async () => {
      const channel = this.channel(channelId);
      const res = await channel.watch({ messages: { limit } });
      const messages = (res.messages ?? [])
        .map((m) => fromStreamMessage(m, channelId, this.check))
        .filter((m): m is ChatMessage => m !== null);
      return { messages, summary: summaryOf(channel, userId, this.check) };
    });
  }

  async sendMessage(
    channelId: string,
    input: ChatSendInput,
  ): Promise<Result<ChatMessage, ChatError>> {
    const result = await attempt(() =>
      this.channel(channelId).sendMessage({
        id: input.id,
        text: input.text,
        attachments: input.attachments,
        ...(input.workoutChangeId
          ? { workout_change_id: input.workoutChangeId }
          : {}),
      }),
    );
    if (!result.ok) return result;
    const message = fromStreamMessage(
      result.value.message,
      channelId,
      this.check,
    );
    if (!message) {
      return fail({
        kind: "chat",
        status: 500,
        code: null,
        message: "Stream returned no message",
      });
    }
    return ok(message);
  }

  async uploadImage(
    channelId: string,
    uri: string,
  ): Promise<Result<string, ChatError>> {
    const name = uri.split("/").pop() || "photo.jpg";
    const result = await attempt(() =>
      this.channel(channelId).sendImage(uri, name, "image/jpeg"),
    );
    if (!result.ok) return result;
    if (!result.value.file) {
      return fail({
        kind: "chat",
        status: 500,
        code: null,
        message: "Stream returned no file",
      });
    }
    return ok(result.value.file);
  }

  async markRead(channelId: string): Promise<Result<void, ChatError>> {
    const result = await attempt(() => this.channel(channelId).markRead());
    return result.ok ? ok(undefined) : result;
  }

  subscribe(listener: (event: ChatEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async removeDevice(token: string): Promise<Result<void, ChatError>> {
    const result = await attempt(() =>
      this.requireClient().removeDevice(token),
    );
    return result.ok ? ok(undefined) : result;
  }

  private emit(event: Event): void {
    const mapped = mapEvent(event, this.check);
    if (!mapped) return;
    for (const l of [...this.listeners]) l(mapped);
  }
}

/** A Stream websocket event as ours (null for the ones we don't use). */
export function mapEvent(
  event: Event,
  check: TranslationCheck | null = null,
): ChatEvent | null {
  const channelId =
    event.channel_id ?? (event.cid ? event.cid.split(":")[1] : undefined);
  switch (event.type) {
    case "message.new":
    case "notification.message_new": {
      if (!channelId) return null;
      const message = fromStreamMessage(event.message, channelId, check);
      return message ? { type: "message", channelId, message } : null;
    }
    case "message.updated": {
      // How a translation arrives. With translation off it is ignored, as it
      // always was.
      if (!channelId || !check) return null;
      const message = fromStreamMessage(event.message, channelId, check);
      return message ? { type: "updated", channelId, message } : null;
    }
    case "message.read":
    case "notification.mark_read": {
      const userId = event.user?.id;
      if (!channelId || !userId) return null;
      const at = event.created_at
        ? new Date(event.created_at).toISOString()
        : new Date().toISOString();
      return { type: "read", channelId, userId, at };
    }
    case "connection.changed":
      return { type: "connection", online: event.online === true };
    default:
      return null;
  }
}
