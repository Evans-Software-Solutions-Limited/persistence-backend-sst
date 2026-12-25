import { StreamChat, type Channel, type Event } from "stream-chat";
import {
  CHAT_CHANNEL_TYPE,
  fromStreamMessage,
  type ChatMessage,
  type ChatTranslation,
  type ThreadSummary,
} from "./chatModel";
import { translationCheck, type TranslationCheck } from "./chatTranslation";

/** A failed Stream call: `status` null when it never reached Stream. */
export interface ChatFailure {
  status: number | null;
  message: string;
}

export type ChatLiveEvent =
  | { type: "message"; channelId: string; message: ChatMessage }
  /** PER-246: a message already sent has changed. Only while translation is on. */
  | { type: "updated"; channelId: string; message: ChatMessage }
  | { type: "read"; channelId: string; userId: string; at: string };

export interface ChatSend {
  id: string;
  text: string;
  attachments: Record<string, unknown>[];
  /** PER-262: the workout change this message tells the client about. */
  workoutChangeId?: string;
}

/**
 * What the web coach needs from Stream (PER-136). The real one uses the
 * plain `stream-chat` JS client over channel type `coaching`; tests hand in
 * a fake. Channels are never created and members never changed here: the
 * server does that (PER-120).
 */
export interface ChatTransport {
  connect(
    apiKey: string,
    userId: string,
    token: () => Promise<string>,
    /** Proves translations are ours (PER-246). None: translation is off. */
    translationKey?: string | null,
  ): Promise<void>;
  isConnectedAs(userId: string): boolean;
  /** PER-246: connected, translation is on, and this browser can check it. */
  translates(): boolean;
  /**
   * The key that came with a newer token, or null once translation has been
   * switched off. Does nothing while disconnected.
   */
  setTranslationKey(key: string | null): Promise<void>;
  /** A translation the server just returned, if it is ours for this message. */
  checkTranslation(
    message: { id: string; text: string },
    raw: unknown,
  ): Promise<ChatTranslation | null>;
  disconnect(): Promise<void>;
  queryThreads(userId: string): Promise<ThreadSummary[]>;
  watch(
    channelId: string,
    userId: string,
  ): Promise<{ messages: ChatMessage[]; summary: ThreadSummary }>;
  send(channelId: string, input: ChatSend): Promise<ChatMessage>;
  uploadImage(channelId: string, file: File): Promise<string>;
  markRead(channelId: string): Promise<void>;
  subscribe(listener: (e: ChatLiveEvent) => void): () => void;
}

/** A thrown `ChatFailure` (Stream refused, or never reached). */
export class ChatTransportError extends Error implements ChatFailure {
  readonly status: number | null;
  constructor(status: number | null, message: string) {
    super(message);
    this.name = "ChatTransportError";
    this.status = status;
  }
}

const notConnected = () => new ChatTransportError(null, "Chat isn't connected");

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

export function toFailure(err: unknown): ChatTransportError {
  if (err instanceof ChatTransportError) return err;
  const e = (err ?? {}) as {
    status?: unknown;
    StatusCode?: unknown;
    message?: unknown;
    response?: { status?: unknown };
  };
  const status =
    typeof e.status === "number"
      ? e.status
      : typeof e.response?.status === "number"
        ? e.response.status
        : wsStatusCode(e);
  return new ChatTransportError(
    status,
    typeof e.message === "string" ? e.message : "Chat request failed",
  );
}

type ReadState = Record<
  string,
  { last_read?: Date | string; unread_messages?: number }
>;

export function summaryOf(channel: Channel, userId: string): ThreadSummary {
  const messages = channel.state.latestMessages ?? [];
  let lastMessage: ChatMessage | null = null;
  for (let i = messages.length - 1; i >= 0 && !lastMessage; i -= 1) {
    lastMessage = fromStreamMessage(messages[i]);
  }
  const read = (channel.state.read ?? {}) as ReadState;
  let otherLastReadAt: string | null = null;
  for (const [id, r] of Object.entries(read)) {
    if (id === userId || !r?.last_read) continue;
    const at = new Date(r.last_read);
    if (Number.isNaN(at.getTime())) continue;
    const iso = at.toISOString();
    if (!otherLastReadAt || iso > otherLastReadAt) otherLastReadAt = iso;
  }
  const mine = read[userId];
  return {
    channelId: channel.id ?? "",
    lastMessage,
    unread:
      typeof mine?.unread_messages === "number"
        ? mine.unread_messages
        : channel.countUnread(),
    otherLastReadAt,
  };
}

/** The message with what translation adds: who reads German, and ours only. */
async function withTranslation(
  message: ChatMessage,
  raw: { user?: unknown; translation?: unknown },
  check: TranslationCheck,
): Promise<ChatMessage> {
  const user = raw.user as { reads_german?: unknown } | null | undefined;
  const translation = await check(message, raw.translation);
  return {
    ...message,
    senderLanguage: user?.reads_german === true ? "de" : "en",
    ...(translation ? { translation } : {}),
  };
}

export function mapEvent(event: Event): ChatLiveEvent | null {
  const channelId =
    event.channel_id ?? (event.cid ? event.cid.split(":")[1] : undefined);
  if (!channelId) return null;
  if (
    event.type === "message.new" ||
    event.type === "notification.message_new"
  ) {
    const message = fromStreamMessage(event.message);
    return message ? { type: "message", channelId, message } : null;
  }
  if (
    event.type === "message.read" ||
    event.type === "notification.mark_read"
  ) {
    const userId = event.user?.id;
    if (!userId) return null;
    return {
      type: "read",
      channelId,
      userId,
      at: new Date(event.created_at ?? Date.now()).toISOString(),
    };
  }
  return null;
}

/**
 * `mapEvent` while translation is on. `message.updated` is how a translation
 * arrives; with translation off it is ignored, as it always was.
 */
async function mapTranslatedEvent(
  event: Event,
  check: TranslationCheck,
): Promise<ChatLiveEvent | null> {
  const updated = event.type === "message.updated";
  const mapped = mapEvent(updated ? { ...event, type: "message.new" } : event);
  if (mapped?.type !== "message") return mapped;
  return {
    ...mapped,
    type: updated ? "updated" : "message",
    message: await withTranslation(mapped.message, event.message ?? {}, check),
  };
}

/** The real transport: `stream-chat` in the browser. */
export class StreamTransport implements ChatTransport {
  private client: StreamChat | null = null;
  private userId: string | null = null;
  private off: (() => void) | null = null;
  /** PER-246: null while translation is off. */
  private check: TranslationCheck | null = null;
  private translationKey: string | null = null;
  private readonly listeners = new Set<(e: ChatLiveEvent) => void>();

  private readonly create: (apiKey: string) => StreamChat;

  constructor(create?: (apiKey: string) => StreamChat) {
    this.create = create ?? ((key) => new StreamChat(key, { timeout: 15_000 }));
  }

  /** The connect in progress, so concurrent callers share one client. */
  private connecting: { userId: string; promise: Promise<void> } | null = null;
  /** Bumped by every disconnect: a connect that finishes after one closes. */
  private generation = 0;

  connect(
    apiKey: string,
    userId: string,
    token: () => Promise<string>,
    translationKey?: string | null,
  ): Promise<void> {
    if (this.client && this.userId === userId) return Promise.resolve();
    if (this.connecting?.userId === userId) return this.connecting.promise;
    const promise = this.open(apiKey, userId, token, translationKey).finally(
      () => {
        if (this.connecting?.promise === promise) this.connecting = null;
      },
    );
    this.connecting = { userId, promise };
    return promise;
  }

  private async open(
    apiKey: string,
    userId: string,
    token: () => Promise<string>,
    translationKey?: string | null,
  ) {
    await this.disconnect();
    const generation = this.generation;
    const check = translationKey
      ? await translationCheck(translationKey)
      : null;
    if (generation !== this.generation) {
      throw new ChatTransportError(null, "Chat was disconnected");
    }
    this.check = check;
    this.translationKey = translationKey ?? null;
    const client = this.create(apiKey);
    const tell = (mapped: ChatLiveEvent | null) => {
      if (mapped) for (const l of [...this.listeners]) l(mapped);
    };
    // Checking a signature takes a moment, so events wait their turn: an older
    // version of a message must never land on top of a newer one.
    let turn = Promise.resolve();
    const sub = client.on((e) => {
      const check = this.check;
      if (!check) {
        tell(mapEvent(e));
        return;
      }
      turn = turn.then(async () => {
        const mapped = await mapTranslatedEvent(e, check);
        if (generation === this.generation) tell(mapped);
      });
    });
    const off = () => sub.unsubscribe();
    this.off = off;
    try {
      await client.connectUser({ id: userId }, token);
    } catch (err) {
      off();
      if (this.off === off) this.off = null;
      throw toFailure(err);
    }
    if (generation !== this.generation) {
      // Disconnected (signed out) while connecting: don't keep it open.
      sub.unsubscribe();
      await client.disconnectUser().catch(() => undefined);
      throw new ChatTransportError(null, "Chat was disconnected");
    }
    this.client = client;
    this.userId = userId;
  }

  isConnectedAs(userId: string) {
    return this.client !== null && this.userId === userId;
  }

  translates() {
    return this.client !== null && this.check !== null;
  }

  async setTranslationKey(key: string | null) {
    if (!this.client || key === this.translationKey) return;
    const generation = this.generation;
    const check = key ? await translationCheck(key) : null;
    if (generation !== this.generation) return;
    this.translationKey = key;
    this.check = check;
  }

  async checkTranslation(message: { id: string; text: string }, raw: unknown) {
    return (await this.check?.(message, raw)) ?? null;
  }

  async disconnect() {
    this.generation += 1;
    // A later connect must start afresh, not get this cancelled one.
    this.connecting = null;
    const client = this.client;
    this.off?.();
    this.off = null;
    this.client = null;
    this.userId = null;
    this.check = null;
    this.translationKey = null;
    await client?.disconnectUser().catch(() => undefined);
  }

  private channel(id: string): Channel {
    if (!this.client) throw notConnected();
    return this.client.channel(CHAT_CHANNEL_TYPE, id);
  }

  private async run<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      throw toFailure(err);
    }
  }

  queryThreads(userId: string) {
    return this.run(async () => {
      if (!this.client) throw notConnected();
      const channels = await this.client.queryChannels(
        { type: CHAT_CHANNEL_TYPE, members: { $in: [userId] } },
        [{ last_message_at: -1 }],
        { watch: true, state: true, message_limit: 1, limit: 30 },
      );
      return channels.map((c) => summaryOf(c, userId));
    });
  }

  watch(channelId: string, userId: string) {
    return this.run(async () => {
      const channel = this.channel(channelId);
      const res = await channel.watch({ messages: { limit: 100 } });
      const check = this.check;
      const messages = await Promise.all(
        (res.messages ?? []).map(async (raw) => {
          const message = fromStreamMessage(raw);
          return message && check
            ? withTranslation(message, raw, check)
            : message;
        }),
      );
      return {
        messages: messages.filter((m): m is ChatMessage => m !== null),
        summary: summaryOf(channel, userId),
      };
    });
  }

  send(channelId: string, input: ChatSend) {
    return this.run(async () => {
      const res = await this.channel(channelId).sendMessage({
        id: input.id,
        text: input.text,
        attachments: input.attachments,
        ...(input.workoutChangeId
          ? { workout_change_id: input.workoutChangeId }
          : {}),
      });
      const message = fromStreamMessage(res.message);
      if (!message)
        throw new ChatTransportError(500, "Stream returned no message");
      return message;
    });
  }

  uploadImage(channelId: string, file: File) {
    return this.run(async () => {
      const res = await this.channel(channelId).sendImage(
        file,
        file.name,
        file.type,
      );
      if (!res.file)
        throw new ChatTransportError(500, "Stream returned no file");
      return res.file;
    });
  }

  markRead(channelId: string) {
    return this.run(async () => {
      await this.channel(channelId).markRead();
    });
  }

  subscribe(listener: (e: ChatLiveEvent) => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}
