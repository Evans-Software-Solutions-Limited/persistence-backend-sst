import {
  CHAT_PUSH_PROVIDER_NAMES,
  CHAT_PUSH_STAGE,
  pushProviderNameForStage,
  safeErrorSummary,
} from "./chatDevices";
import { languagesOffered } from "../notifications/text/recipientLanguage";
import { type Language, translator } from "../notifications/text/serverText";
import type { ChatPushProvider, StreamChatClient } from "./streamClient";

/**
 * Message push previews (sender + text).
 *
 * - **Athlete (coach → athlete):** Stream sends the push itself, through the
 *   named push configuration the phone registered under. Stream's default
 *   Firebase template is data-only (Android shows a notification with no
 *   text), so the server sets our own `message.new` template on every
 *   configuration this stage's Stream app has: title = sender's name, body =
 *   the text (truncated), or "Sent a photo". Push v3 only (`POST
 *   /push_templates`); on v1/v2 it logs and changes nothing.
 * - **Coach (athlete → coach):** our own coach-event push. The webhook passes
 *   {@link messagePreview} straight to the push; the text is never stored,
 *   so a push held by quiet hours still says "Tap to reply."
 *
 * The OS's own "hide previews on the lock screen" settings still apply.
 */

/** Longest preview, in characters, before "…". */
export const MESSAGE_PREVIEW_MAX = 150;

/** The Android channel the app creates (`ensureDefaultNotificationChannel`). */
export const ANDROID_CHANNEL_ID = "default";

/**
 * Our words in the template. Once German is offered on this stage they follow
 * the reader's Stream user; before that the template is only the English.
 */
function words(
  key: "newMessage" | "photo" | "message",
  bothLanguages: boolean,
): string {
  const english = translator("en")(`notifications:chatPush.${key}`);
  if (!bothLanguages) return english;
  const german = translator("de")(`notifications:chatPush.${key}`);
  return `{{#if receiver.reads_german}}${german}{{else}}${english}{{/if}}`;
}

/** Stream template: the sender's name (Stream users carry our full name). */
const pushTitle = (both: boolean) =>
  `{{#if sender.name}}{{ sender.name }}{{else}}${words("newMessage", both)}{{/if}}`;

/**
 * Stream template: the text, else "Sent a photo" for a photo (the app puts
 * the image attachment first), else a generic line (a shared workout card).
 *
 * PER-262: a message about a workout says only the generic line, never the
 * workout, the exercise or the comment. The apps put such a link first and
 * mark it `general_push`.
 */
const pushBody = (both: boolean) =>
  `{{#if message.attachments.[0].general_push}}${words("message", both)}{{else}}` +
  `{{#if message.text}}{{ truncate message.text ${MESSAGE_PREVIEW_MAX} }}` +
  `{{else}}{{#if message.attachments.[0].image_url}}${words("photo", both)}` +
  `{{else}}${words("message", both)}{{/if}}{{/if}}{{/if}}`;

/** The template sent while English is the only language on offer. */
export const PUSH_TITLE = pushTitle(false);
export const PUSH_BODY = pushBody(false);

/**
 * What the phone reads to open the thread (`chatRouteFromPush`): Stream's
 * own keys, unchanged from its default templates.
 */
const STREAM_DATA = {
  sender: "stream.chat",
  type: "message.new",
  version: "v2",
  id: "{{ message.id }}",
  channel_type: "{{ channel.type }}",
  channel_id: "{{ channel.id }}",
  cid: "{{ channel.cid }}",
  receiver_id: "{{ receiver.id }}",
};

/** The `message.new` template for one provider type, as Stream takes it. */
export function messageNewTemplate(type: ChatPushProvider): string {
  const both = languagesOffered();
  const alert = { title: pushTitle(both), body: pushBody(both) };
  if (type === "apn") {
    return JSON.stringify({
      aps: {
        alert,
        sound: "default",
        "mutable-content": 1,
        category: "stream.chat",
      },
      stream: STREAM_DATA,
    });
  }
  // A `notification` block, so Android shows the title and text itself
  // (the default template is data-only), on the app's own channel.
  return JSON.stringify({
    notification: alert,
    data: STREAM_DATA,
    android: {
      priority: "high",
      notification: { channel_id: ANDROID_CHANNEL_ID, sound: "default" },
    },
  });
}

/** The named configurations this stage's Stream app has, per type. */
export function pushConfigsForStage(
  stage: string | undefined = CHAT_PUSH_STAGE,
): { type: ChatPushProvider; name: string }[] {
  return (["apn", "firebase"] as const).flatMap((type) =>
    CHAT_PUSH_PROVIDER_NAMES[type]
      .filter((name) => pushProviderNameForStage(name, stage) !== undefined)
      .map((name) => ({ type, name })),
  );
}

export type PushTemplateResult =
  | {
      status: "set";
      set: string[];
      failed: string[];
      /** Unnamed (default) configurations Stream refused, e.g. none exists. */
      defaultsFailed: ChatPushProvider[];
    }
  | { status: "unsupported"; version: string };

/** How an unnamed configuration is listed in `set`. */
export const defaultConfigLabel = (type: ChatPushProvider): string =>
  `${type} (default)`;

/**
 * Set the `message.new` template on every configuration this stage has,
 * then on each type's unnamed (default) configuration: phones from builds
 * that send no `pushProviderName`, or whose name doesn't match the stage,
 * register there. Idempotent (an upsert). One configuration failing (e.g.
 * not created in this Stream app) doesn't stop the others; failures are
 * logged and listed.
 */
export async function ensureMessagePushTemplates(
  client: StreamChatClient,
  stage: string | undefined = CHAT_PUSH_STAGE,
): Promise<PushTemplateResult> {
  const version = await client.pushVersion();
  if (version === "v1" || version === "v2") {
    console.warn(
      `[chat] Stream push is ${version}: message push templates need push v3 (set them in the Stream dashboard)`,
    );
    return { status: "unsupported", version };
  }
  const set: string[] = [];
  const failed: string[] = [];
  for (const { type, name } of pushConfigsForStage(stage)) {
    try {
      await client.upsertPushTemplate({
        eventType: "message.new",
        providerType: type,
        providerName: name,
        template: messageNewTemplate(type),
      });
      set.push(name);
    } catch (err) {
      failed.push(name);
      console.warn(
        `[chat] push template for ${name} not set: ${safeErrorSummary(err)}`,
      );
    }
  }
  const defaultsFailed: ChatPushProvider[] = [];
  for (const type of ["apn", "firebase"] as const) {
    try {
      await client.upsertPushTemplate({
        eventType: "message.new",
        providerType: type,
        template: messageNewTemplate(type),
      });
      set.push(defaultConfigLabel(type));
    } catch (err) {
      defaultsFailed.push(type);
      console.warn(
        `[chat] push template for the default ${type} configuration not set: ${safeErrorSummary(err)}`,
      );
    }
  }
  return { status: "set", set, failed, defaultsFailed };
}

/**
 * Once per Lambda container, on the first device registration. Never
 * throws: a device still registers if Stream refuses. A named configuration
 * that failed is tried again on the next registration; a default one isn't
 * (an app may have no default configuration, and it would retry forever).
 */
let templatesReady: Promise<void> | null = null;
export function ensureMessagePushTemplatesOnce(
  client: StreamChatClient,
): Promise<void> {
  templatesReady ??= ensureMessagePushTemplates(client)
    .then((result) => {
      if (result.status === "set" && result.failed.length > 0) {
        templatesReady = null;
      }
    })
    .catch((err: unknown) => {
      templatesReady = null;
      console.warn(`[chat] push templates not set: ${safeErrorSummary(err)}`);
    });
  return templatesReady;
}

/** Test-only: forget this container's ensure. */
export function resetPushTemplatesForTests(): void {
  templatesReady = null;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * The client asked about a workout or shared one (PER-262). Only their coach
 * reads this push, and a client's app sends no other workout link.
 */
const isAboutWorkout = (a: Record<string, unknown>): boolean =>
  a.type === "persistence_link" && a.link_kind === "workout";

/**
 * Our own push's preview of a Stream message (the coach's push): the text,
 * whitespace collapsed and cut at {@link MESSAGE_PREVIEW_MAX} with "…";
 * "Sent a photo" for a photo with no text; null when there is nothing to
 * show, or it is about a workout (the push keeps its generic line).
 */
export function messagePreview(
  message: unknown,
  language: Language = "en",
): string | null {
  if (!isRecord(message)) return null;
  const attachments = Array.isArray(message.attachments)
    ? message.attachments.filter(isRecord)
    : [];
  if (attachments.some(isAboutWorkout)) return null;
  const text =
    typeof message.text === "string"
      ? message.text.replace(/\s+/g, " ").trim()
      : "";
  if (text) {
    const chars = Array.from(text);
    return chars.length > MESSAGE_PREVIEW_MAX
      ? `${chars
          .slice(0, MESSAGE_PREVIEW_MAX - 1)
          .join("")
          .trimEnd()}…`
      : text;
  }
  if (attachments.some((a) => a.type === "image"))
    return translator(language)("notifications:chatPush.photo");
  return null;
}
