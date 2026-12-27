import type { ChatMessage, ChatTranslation } from "@/domain/models/chat";
import type { ThreadSummary } from "@/domain/services/chat.service";
import type { Result } from "@/shared/errors";

/**
 * A failed Stream call. `status` is the HTTP status when Stream answered
 * (null when the request never got there), so `classifySendError` can tell
 * "offline" from "refused".
 */
export type ChatError = {
  readonly kind: "chat";
  readonly status: number | null;
  readonly code: number | string | null;
  readonly message: string;
};

/** Live events from Stream's websocket, already in our model. */
export type ChatEvent =
  | { type: "message"; channelId: string; message: ChatMessage }
  /** PER-246: a message already sent has changed. Only while translation is on. */
  | { type: "updated"; channelId: string; message: ChatMessage }
  | { type: "read"; channelId: string; userId: string; at: string }
  | { type: "connection"; online: boolean };

export type ChatSendInput = {
  /** Our client-made id: a resend with it is the same message. */
  id: string;
  text: string;
  attachments: Record<string, unknown>[];
  /** PER-262: the workout change this message tells the client about. */
  workoutChangeId?: string;
};

/**
 * Port for Stream chat (PER-136). Implemented with the plain `stream-chat`
 * JS client only — no Stream React Native SDK and no native module — over
 * channel type `coaching` (PER-120). Channels are never created and members
 * never changed from the app: the server does that.
 */
export interface ChatTransportPort {
  /** Open the websocket as `userId`. `token` is called again on expiry. */
  connect(input: {
    apiKey: string;
    userId: string;
    token: () => Promise<string>;
    /** Proves translations are ours (PER-246). None: translation is off. */
    translationKey?: string | null;
  }): Promise<Result<void, ChatError>>;
  /** PER-246: connected, and the server says translation is on. */
  translates(): boolean;
  /**
   * The key that came with a newer token, or null once translation has been
   * switched off. Does nothing while disconnected.
   */
  setTranslationKey(key: string | null): void;
  /** A translation the server just returned, if it is ours for this message. */
  checkTranslation(
    message: { id: string; text: string },
    raw: unknown,
  ): ChatTranslation | null;
  /** True while connected (or connecting) as this user. */
  isConnectedAs(userId: string): boolean;
  /**
   * The handshake still in flight for this user, if any, so a second caller
   * waits for the real result instead of treating "connecting" as connected
   * (Inspector Brad, #584).
   */
  pendingConnect?(userId: string): Promise<Result<void, ChatError>> | null;
  disconnect(): Promise<void>;
  /** Last message, unread and read state for each of the user's channels. */
  queryThreads(userId: string): Promise<Result<ThreadSummary[], ChatError>>;
  /** The latest `limit` messages of a channel, and its read state. */
  loadMessages(
    channelId: string,
    userId: string,
    limit: number,
  ): Promise<
    Result<{ messages: ChatMessage[]; summary: ThreadSummary }, ChatError>
  >;
  sendMessage(
    channelId: string,
    input: ChatSendInput,
  ): Promise<Result<ChatMessage, ChatError>>;
  /** Upload a photo from the phone; resolves to its Stream URL. */
  uploadImage(
    channelId: string,
    uri: string,
  ): Promise<Result<string, ChatError>>;
  markRead(channelId: string): Promise<Result<void, ChatError>>;
  /** Listen to live events. Returns an unsubscribe. */
  subscribe(listener: (event: ChatEvent) => void): () => void;
  /**
   * Stop Stream pushing to this phone (sign-out, or now a coach). A fallback
   * since PER-153: the server removes devices. The phone never ADDS one; it
   * registers through `ApiPort.registerChatDevice`.
   */
  removeDevice(token: string): Promise<Result<void, ChatError>>;
}
