import Elysia, { t } from "elysia";
import { eq } from "drizzle-orm";
import { chatChannels } from "@persistence/db";
import {
  getAuthUser,
  getUser,
  requireAuth,
} from "@persistence/api-utils/auth/supabaseAuth";
import { getDb } from "@persistence/db/client";
import { getStreamClient } from "../chat/chatChannels";
import {
  queueChatTranslationRemoval,
  sqsChatTranslationQueue,
} from "../chat/chatTranslationQueue";
import { rateLimitExceeded } from "../leads/rateLimit";
import { hasWords } from "./text";
import { consentsOf, saveChoice } from "./translationConsent";
import { translationOn } from "./translationSwitch";

/**
 * A client agreeing to have what they and one coach write to each other
 * translated, health details included (PER-246, canvas H1–H11).
 *
 *   GET  /translation-consents → { data: TranslationConsentView[] }
 *     The caller's coaches and clients who use another language, and where each
 *     stands. Empty while translation is switched off: the apps then show none
 *     of this.
 *
 *   POST /clients/me/relationships/:relationshipId/translation-consent
 *     { choice, version, source } → { data: TranslationConsentView[] }
 *
 * Only the client in the relationship can choose. Errors: 403 `client_only`,
 * 404 `not_found` (also for a relationship of other people), 409
 * `consent_wording_changed`, 429 `rate_limited`, 503
 * `translation_not_available`. 409 and 503 only for
 * `agree`: a no is always taken.
 */
export const CHOICES_PER_MINUTE = 20;
/**
 * Messages translated after agreeing: as many as the apps keep of a chat. The
 * consent sheet states this number (`account:translationConsent.sheet.what`).
 */
export const EARLIER_MESSAGES = 100;

/** Queue the messages already in the chat (H4). Never throws. */
async function translateEarlierMessages(relationshipId: string): Promise<void> {
  try {
    const stream = getStreamClient();
    if (!stream) return;
    const [chat] = await getDb()
      .select({ id: chatChannels.streamChannelId })
      .from(chatChannels)
      .where(eq(chatChannels.relationshipId, relationshipId));
    if (!chat) return;
    const messages = await stream.recentMessages(chat.id, EARLIER_MESSAGES);
    await Promise.all(
      messages
        .filter((m) => !m.deleted && hasWords(m.text))
        .map((m) => sqsChatTranslationQueue.send(m.id)),
    );
  } catch (err) {
    // New messages still are, and these keep their "Try again".
    console.error("[translation-consent] earlier messages not queued", {
      relationshipId,
      error: err instanceof Error ? err.name : "unknown error",
    });
  }
}

async function removeSoon(relationshipId: string): Promise<void> {
  try {
    await queueChatTranslationRemoval(relationshipId);
  } catch (err) {
    // They are marked already: the scheduler removes them within 15 minutes.
    console.warn("[translation-consent] removal not queued", {
      relationshipId,
      error: err instanceof Error ? err.name : "unknown error",
    });
  }
}

export const translationConsentRoutes = new Elysia()
  .derive(async ({ headers }) => ({
    user: await getAuthUser(headers.authorization),
  }))
  .onBeforeHandle(requireAuth)
  .get("/translation-consents", async (ctx) => ({
    data: translationOn() ? await consentsOf(getDb(), getUser(ctx).sub) : [],
  }))
  .post(
    "/clients/me/relationships/:relationshipId/translation-consent",
    async (ctx) => {
      const userId = getUser(ctx).sub;
      const { relationshipId } = ctx.params;
      const { choice, version, source } = ctx.body;
      if (
        rateLimitExceeded(
          `translation-consent:${userId}`,
          CHOICES_PER_MINUTE,
          60_000,
        )
      ) {
        ctx.set.status = 429;
        return {
          code: "rate_limited",
          message: "Too many attempts. Try again later.",
        };
      }
      if (choice === "agree" && !translationOn()) {
        ctx.set.status = 503;
        return {
          code: "translation_not_available",
          message: "Translation isn't available right now.",
        };
      }
      const outcome = await getDb().transaction((tx) =>
        saveChoice(tx, { userId, relationshipId, choice, version, source }),
      );
      switch (outcome) {
        case "not_found":
          ctx.set.status = 404;
          return { code: "not_found", message: "Coach relationship not found" };
        case "client_only":
          ctx.set.status = 403;
          return {
            code: "client_only",
            message: "Only the client can turn on translation.",
          };
        case "wording_changed":
          ctx.set.status = 409;
          return {
            code: "consent_wording_changed",
            message: "The wording has changed. Update the app and try again.",
          };
        case "saved":
          break;
      }
      if (choice === "agree") await translateEarlierMessages(relationshipId);
      else await removeSoon(relationshipId);
      return {
        data: translationOn() ? await consentsOf(getDb(), userId) : [],
      };
    },
    {
      params: t.Object({ relationshipId: t.String({ format: "uuid" }) }),
      body: t.Object({
        choice: t.Union([
          t.Literal("agree"),
          t.Literal("not_now"),
          t.Literal("turn_off"),
        ]),
        version: t.String({ minLength: 1, maxLength: 64 }),
        source: t.Union([
          t.Literal("chat"),
          t.Literal("form"),
          t.Literal("language"),
        ]),
      }),
    },
  );
