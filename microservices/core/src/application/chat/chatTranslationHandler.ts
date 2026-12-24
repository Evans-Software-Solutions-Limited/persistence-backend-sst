import Elysia from "elysia";
import {
  getAuthUser,
  getUser,
  requireAuth,
} from "@persistence/api-utils/auth/supabaseAuth";
import { rateLimitExceeded } from "../leads/rateLimit";
import { getStreamClient } from "./chatChannels";
import { safeTranslationFailure } from "./chatTranslationWorker";
import { translationOn } from "../translation/translationSwitch";
import { reportChatTranslation } from "./reportChatTranslation";
import { translateChatMessage } from "./translateChatMessage";

/**
 * "Try again" on a chat message (PER-246). Only the two people in the chat can
 * ask, and the translation is always into the language of the person the
 * message was sent to.
 *
 *   POST /chat/channels/:channelId/messages/:messageId/translation
 *     → { data: { status, translation } }
 *
 * `status` is `translated`, `not_needed` or `too_long`. It is also saved on
 * the Stream message, so the apps get it from there too.
 *
 * At most 30 asks a minute each, as every ask reads the message from Stream,
 * whose limit is shared by everyone.
 *
 * Errors: 404 `message_not_found` (also for someone else's chat), 409
 * `message_changed`, 429 `rate_limited` or
 * `translation_limit_reached`, 502 `translation_failed`,
 * 503 `translation_not_available`.
 *
 * "Report translation": see `reportChatTranslation.ts` for what is kept.
 *
 *   POST /chat/channels/:channelId/messages/:messageId/translation/report
 *     → 204, also when the same person reports it again
 *
 * At most 30 reports a minute each. Errors: 404 `message_not_found` (also for
 * someone else's chat), 429 `rate_limited`, 502 `report_failed`,
 * 503 `translation_not_available`.
 */
export const TRY_AGAIN_PER_MINUTE = 30;
export const REPORTS_PER_MINUTE = 30;

// Written as whole bodies so `errorTexts.test.ts` checks each has its text.
const ERRORS = {
  not_found: {
    status: 404,
    code: "message_not_found",
    message: "We couldn't find that message.",
  },
  changed: {
    status: 409,
    code: "message_changed",
    message: "That message has just been edited.",
  },
  limit_reached: {
    status: 429,
    code: "translation_limit_reached",
    message:
      "You've reached today's limit for translations. Try again tomorrow.",
  },
  too_fast: {
    status: 429,
    code: "rate_limited",
    message: "Too many attempts. Try again later.",
  },
  unusable: {
    status: 502,
    code: "translation_failed",
    message: "We couldn't translate that message.",
  },
  report_failed: {
    status: 502,
    code: "report_failed",
    message: "We couldn't send that report.",
  },
  not_available: {
    status: 503,
    code: "translation_not_available",
    message: "Translation isn't available right now.",
  },
} as const;

const refuse = (
  set: { status?: number | string },
  kind: keyof typeof ERRORS,
) => {
  const { status, code, message } = ERRORS[kind];
  set.status = status;
  return { code, message };
};

export const chatTranslationRoutes = new Elysia()
  .derive(async ({ headers }) => ({
    user: await getAuthUser(headers.authorization),
  }))
  .onBeforeHandle(requireAuth)
  .post(
    "/chat/channels/:channelId/messages/:messageId/translation",
    async (ctx) => {
      const fail = (kind: keyof typeof ERRORS) => refuse(ctx.set, kind);
      const userId = getUser(ctx).sub;
      if (
        rateLimitExceeded(
          `chat-translation:${userId}`,
          TRY_AGAIN_PER_MINUTE,
          60_000,
        )
      ) {
        return fail("too_fast");
      }
      try {
        const outcome = await translateChatMessage(
          getStreamClient(),
          ctx.params.messageId,
          {
            userId,
            channelId: ctx.params.channelId,
          },
        );
        switch (outcome.status) {
          case "saved":
          case "already":
            return {
              data: {
                status: outcome.translation.status,
                translation: outcome.translation,
              },
            };
          case "not_needed":
            return { data: { status: "not_needed", translation: null } };
          default:
            return fail(outcome.status);
        }
      } catch (err) {
        console.error(
          `[chat-translation] try again failed: ${safeTranslationFailure(err)}`,
        );
        return fail("unusable");
      }
    },
  )
  .post(
    "/chat/channels/:channelId/messages/:messageId/translation/report",
    async (ctx) => {
      const reporterId = getUser(ctx).sub;
      if (
        rateLimitExceeded(
          `chat-translation-report:${reporterId}`,
          REPORTS_PER_MINUTE,
          60_000,
        )
      ) {
        return refuse(ctx.set, "too_fast");
      }
      const stream = getStreamClient();
      if (!stream || !translationOn()) return refuse(ctx.set, "not_available");
      try {
        const outcome = await reportChatTranslation(stream, {
          reporterId,
          channelId: ctx.params.channelId,
          messageId: ctx.params.messageId,
        });
        return outcome === "reported"
          ? new Response(null, { status: 204 })
          : refuse(ctx.set, "not_found");
      } catch (err) {
        console.error(
          `[chat-translation] report failed: ${safeTranslationFailure(err)}`,
        );
        return refuse(ctx.set, "report_failed");
      }
    },
  );
