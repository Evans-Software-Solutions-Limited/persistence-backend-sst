/**
 * Coach–client messages (PER-136, APP-E1; backend design E, PER-120).
 *
 * Wire shapes for our own routes mirror the merged BE-E1b handlers 1:1:
 *
 *   POST /chat/token     → ChatToken (a 24-hour Stream token for the caller)
 *   GET  /chat/channels  → ChatChannel[] (one per coaching relationship)
 *
 * Messages themselves live in Stream (`stream-chat` JS client, channel type
 * `coaching`). The phone keeps its own SQLite copy of each thread and the
 * last 100 messages (`cached_chat_threads`, `cached_chat_messages`) and an
 * outbox of messages written offline (`chat_outbox`), each with a
 * client-made message id, so a replay never duplicates a message.
 */

/** Stream's channel type for coaching (PER-120: never `messaging`). */
export const CHAT_CHANNEL_TYPE = "coaching";

/** Messages kept per thread on the phone (design E). */
export const CHAT_MESSAGE_LIMIT = 100;

/** Longest message text the composer accepts. */
export const CHAT_TEXT_MAX = 2000;

/** `active` threads take messages; `frozen` ones are read-only (C9d). */
export type ChatChannelState = "active" | "frozen";

export type ChatParty = {
  id: string;
  name: string | null;
  avatarUrl: string | null;
};

/** One row of `GET /chat/channels`. */
export type ChatChannel = {
  relationshipId: string;
  /** Stream channel id, `coach-<relationshipId>`. */
  channelId: string;
  otherParty: ChatParty;
  state: ChatChannelState;
};

/** `POST /chat/token`. */
export type ChatToken = {
  apiKey: string;
  userId: string;
  token: string;
  expiresAt: string;
  /**
   * PER-246: the public key that proves a message's translation is ours
   * (Ed25519, base64url). Missing or null: translation is off.
   */
  translationKey?: string | null;
};

/** Items a message can link to (design E). */
export const CHAT_LINK_KINDS = [
  "meal_plan",
  "workout",
  "form",
  "finished_workout",
] as const;
export type ChatLinkKind = (typeof CHAT_LINK_KINDS)[number];

/** An exercise named in a link. The name is the sender's; ids find our own. */
export type ChatExercise = { id: string; name: string };

/** An exercise in a change. Without an id it shows as the coach wrote it. */
export type ChatChangedExercise = { id: string | null; name: string };

/** One thing a coach changed in a workout (PER-262, C15f). */
export type ChatWorkoutChange =
  | { kind: "swapped"; from: ChatChangedExercise; to: ChatChangedExercise }
  | { kind: "added" | "removed" | "edited"; exercise: ChatChangedExercise }
  | { kind: "reordered" };

export type ChatLink = {
  kind: ChatLinkKind;
  /** The meal plan, workout, form or (finished workout) session id. */
  id: string;
  title: string;
  /** PER-262, workouts only: the programme the workout is in. */
  programme?: string;
  /** What the message is about; missing for the whole workout. */
  exercise?: ChatExercise;
  /** What the coach changed, on their reply. Never empty when present. */
  changes?: ChatWorkoutChange[];
  /**
   * The workout this changed one took the place of, when it has another id:
   * the client's earlier card about it then opens this one.
   */
  replaces?: string;
  /**
   * The server's id for that change, only on the way out: with it the
   * client's push for the change is dropped and this message is their one
   * alert (API contract, section 6).
   */
  changeId?: string;
  /** A finished workout's own details. */
  finished?: {
    /** The workout it was started from; null for a quick workout. */
    workoutId: string | null;
    completedAt: string;
    minutes: number;
    sets: number;
  };
};

export type ChatAttachment =
  | { type: "image"; url: string }
  | { type: "link"; link: ChatLink };

/**
 * Our translation of a message for the person reading it (PER-246). Only ever
 * set once its signature has been checked.
 */
export type ChatTranslation = {
  /** `not_needed` and `too_long` have no `text`: only the original shows. */
  status: "translated" | "not_needed" | "too_long";
  /** The language it is for. */
  language: string;
  /** What the message was written in, when known. */
  sourceLanguage: string | null;
  text: string | null;
};

/** `POST /chat/channels/:channelId/messages/:messageId/translation`. */
export type ChatTranslationAnswer = {
  status: ChatTranslation["status"];
  translation: unknown;
};

/** A message as the phone shows and caches it. */
export type ChatMessage = {
  id: string;
  channelId: string;
  /** Sender's user id. */
  userId: string;
  text: string;
  createdAt: string;
  attachments: ChatAttachment[];
  /** Stream system messages (shown as a centred line). */
  system?: boolean;
  /**
   * The sender's app language (PER-246). Missing on a message read while
   * translation was off: nobody knows whether it needs translating.
   */
  senderLanguage?: "de" | "en";
  translation?: ChatTranslation;
};

/** A thread in `cached_chat_threads`: the channel plus what the inbox shows. */
export type ChatThread = ChatChannel & {
  lastMessage: ChatMessage | null;
  /** Messages from the other person not yet read on this account. */
  unread: number;
  /** When the other person last read the thread (ISO), for "read". */
  otherLastReadAt: string | null;
};

/**
 * A message written on this phone and not yet in Stream (`chat_outbox`).
 *
 * `id` is the message id Stream will keep: a resend with the same id is the
 * same message. A photo waits here until it uploads; once uploaded its URL
 * is kept, so a retry never uploads it twice.
 */
export type ChatOutboxItem = {
  id: string;
  channelId: string;
  userId: string;
  text: string;
  link: ChatLink | null;
  /** The photo on the phone, until it uploads. */
  localImageUri: string | null;
  /** The photo's Stream URL once uploaded. */
  uploadedImageUrl: string | null;
  createdAt: string;
  /**
   * `pending` waits for a connection; `sending` is in flight; `failed`
   * was refused (frozen thread, no access) and waits for Retry or Delete.
   */
  status: "pending" | "sending" | "failed";
  error: string | null;
  attempts: number;
};

/** What the composer sends (validated by the react-hook-form schema). */
export type ChatDraft = {
  text: string;
  link: ChatLink | null;
  imageUri: string | null;
};

/**
 * The Stream push configuration this build's phones register under, such as
 * `ios-staging` or `android-production`. Stream only pushes to a device
 * through the configuration it names, so these must match the APN and
 * Firebase configurations in each Stream app's Push Notifications settings
 * (Prod: `*-production`; Dev: `*-staging` and `*-development`). The server
 * accepts only these names. Anything other than production or staging is a
 * development build.
 */
export function pushProviderName(
  provider: "apn" | "firebase",
  variant: unknown,
): string {
  const environment =
    variant === "production" || variant === "staging" ? variant : "development";
  return `${provider === "apn" ? "ios" : "android"}-${environment}`;
}
