import type { ChatMessage } from "@/domain/models/chat";
import type {
  ChatError,
  ChatEvent,
  ChatSendInput,
  ChatTransportPort,
} from "@/domain/ports/chat.port";
import {
  fromStreamMessage,
  type ThreadSummary,
} from "@/domain/services/chat.service";
import { fail, ok, type Result } from "@/shared/errors";
import { translationCheck } from "../translationCheck";

export const OFFLINE: ChatError = {
  kind: "chat",
  status: null,
  code: null,
  message: "Network Error",
};
export const FROZEN: ChatError = {
  kind: "chat",
  status: 403,
  code: 17,
  message: "SendMessage failed: channel coaching:coach-1 is frozen",
};
export const DUPLICATE: ChatError = {
  kind: "chat",
  status: 400,
  code: 4,
  message: "SendMessage failed: a message with ID msg-1 already exists",
};

/**
 * In-memory Stream for tests: a server-side message store per channel that
 * keeps one message per id, so a test can prove a replay never duplicates.
 */
export class FakeChatTransport implements ChatTransportPort {
  connectedAs: string | null = null;
  connectResults: Result<void, ChatError>[] = [];
  connectCalls: { apiKey: string; userId: string }[] = [];
  tokenProvider: (() => Promise<string>) | null = null;
  /** Stream's copy, by channel. */
  server = new Map<string, ChatMessage[]>();
  summaries: ThreadSummary[] = [];
  queryResults: Result<ThreadSummary[], ChatError>[] = [];
  loadResults: Result<
    { messages: ChatMessage[]; summary: ThreadSummary },
    ChatError
  >[] = [];
  /** Answers for `sendMessage`, in order; then it stores the message. */
  sendResults: (ChatError | null)[] = [];
  sendCalls: { channelId: string; input: ChatSendInput }[] = [];
  /** When set, each send waits for it (to hold a flush in flight). */
  sendGate: Promise<void> | null = null;
  uploadResults: Result<string, ChatError>[] = [];
  uploadCalls: { channelId: string; uri: string }[] = [];
  markReadCalls: string[] = [];
  removedDevices: string[] = [];
  disconnects = 0;
  private listeners = new Set<(e: ChatEvent) => void>();

  /** The key `connect` was given; the fake checks with it for real. */
  translationKey: string | null = null;

  translates(): boolean {
    return this.connectedAs !== null && this.translationKey !== null;
  }

  setTranslationKey(key: string | null): void {
    this.translationKey = key;
  }

  checkTranslation(message: { id: string; text: string }, raw: unknown) {
    return this.translationKey
      ? translationCheck(this.translationKey)(message, raw)
      : null;
  }

  async connect(input: {
    apiKey: string;
    userId: string;
    token: () => Promise<string>;
    translationKey?: string | null;
  }): Promise<Result<void, ChatError>> {
    this.translationKey = input.translationKey ?? null;
    this.connectCalls.push({ apiKey: input.apiKey, userId: input.userId });
    this.tokenProvider = input.token;
    const next = this.connectResults.shift();
    if (next && !next.ok) return next;
    await input.token();
    this.connectedAs = input.userId;
    return ok(undefined);
  }

  isConnectedAs(userId: string): boolean {
    return this.connectedAs === userId;
  }

  /** Tests set this to simulate a handshake still in flight. */
  pendingConnect?: (userId: string) => Promise<Result<void, ChatError>> | null;

  async disconnect(): Promise<void> {
    this.disconnects += 1;
    this.connectedAs = null;
  }

  async queryThreads(): Promise<Result<ThreadSummary[], ChatError>> {
    return this.queryResults.shift() ?? ok(this.summaries);
  }

  async loadMessages(
    channelId: string,
  ): Promise<
    Result<{ messages: ChatMessage[]; summary: ThreadSummary }, ChatError>
  > {
    const next = this.loadResults.shift();
    if (next) return next;
    const messages = this.server.get(channelId) ?? [];
    return ok({
      messages,
      summary: {
        channelId,
        lastMessage: messages[messages.length - 1] ?? null,
        unread: 0,
        otherLastReadAt: null,
      },
    });
  }

  async sendMessage(
    channelId: string,
    input: ChatSendInput,
  ): Promise<Result<ChatMessage, ChatError>> {
    this.sendCalls.push({ channelId, input });
    if (this.sendGate) await this.sendGate;
    const scripted = this.sendResults.shift();
    if (scripted) return fail(scripted);
    const list = this.server.get(channelId) ?? [];
    if (list.some((m) => m.id === input.id)) return fail(DUPLICATE);
    const message = fromStreamMessage(
      {
        id: input.id,
        text: input.text,
        user: { id: this.connectedAs },
        created_at: new Date(
          Date.UTC(2026, 10, 29, 12, list.length),
        ).toISOString(),
        attachments: input.attachments,
      },
      channelId,
    )!;
    this.server.set(channelId, [...list, message]);
    return ok(message);
  }

  async uploadImage(
    channelId: string,
    uri: string,
  ): Promise<Result<string, ChatError>> {
    this.uploadCalls.push({ channelId, uri });
    return (
      this.uploadResults.shift() ??
      ok(`https://cdn.stream/${uri.split("/").pop()}`)
    );
  }

  async markRead(channelId: string): Promise<Result<void, ChatError>> {
    this.markReadCalls.push(channelId);
    return ok(undefined);
  }

  subscribe(listener: (event: ChatEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  emit(event: ChatEvent): void {
    for (const l of [...this.listeners]) l(event);
  }

  get listenerCount(): number {
    return this.listeners.size;
  }

  /** Answers for `removeDevice`, in order; then ok. */
  removeResults: Result<void, ChatError>[] = [];

  async removeDevice(token: string): Promise<Result<void, ChatError>> {
    this.removedDevices.push(token);
    return this.removeResults.shift() ?? ok(undefined);
  }
}
