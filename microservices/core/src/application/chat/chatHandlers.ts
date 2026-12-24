import Elysia from "elysia";
import {
  getAuthUser,
  getUser,
  requireAuth,
} from "@persistence/api-utils/auth/supabaseAuth";
import { eq } from "drizzle-orm";
import { profiles } from "@persistence/db";
import { getDb } from "@persistence/db/client";
import {
  ensureCoachingChannelType,
  getStreamClient,
  listChannelsFor,
  streamUserFor,
} from "./chatChannels";
import {
  isChatCoach,
  parseDeviceInput,
  parseToken,
  registerChatDevice,
  releaseChatDevice,
  removeChatDevice,
  safeErrorSummary,
} from "./chatDevices";
import { chatTranslationRoutes } from "./chatTranslationHandler";
import { ensureMessagePushTemplatesOnce } from "./chatPushTemplates";
import { recipientLanguage } from "../notifications/text/recipientLanguage";
import { accountsLive } from "../translation/accountsLive";
import { translationOn } from "../translation/translationSwitch";
import { rateLimitExceeded } from "../leads/rateLimit";
import {
  RATE_LIMITED_BODY,
  TRUSTED_SOURCE_IP_HEADER,
} from "../coaching/inviteGuessLimit";

/**
 * Coach–client chat routes (PER-120, design E). Both coaches and athletes
 * call these, so they are NOT under `/trainers/me/*` (PER-146's coach
 * subscription guard does not apply). Authorization is explicit: the caller
 * only ever gets a token for their own Stream user, and only their own
 * relationships' channels.
 *
 *   POST /chat/token     → { apiKey, userId, token, expiresAt, translationKey }
 *   GET  /chat/channels  → [{ relationshipId, channelId, otherParty, state }]
 *
 * Error codes: 503 `chat_not_configured` (no Stream keys on this stage),
 * 403 `chat_not_available` (no active or frozen channel of the caller's),
 * 503 `chat_unavailable` (the channel types couldn't be locked down: no
 * token is issued until they are), 502 `chat_unavailable` (Stream refused the
 * user upsert).
 */

export const CHAT_NOT_CONFIGURED = {
  code: "chat_not_configured",
  message: "Messages aren't available yet.",
} as const;

const authed = () =>
  new Elysia()
    .derive(async ({ headers }) => ({
      user: await getAuthUser(headers.authorization),
    }))
    .onBeforeHandle(requireAuth);

export const chatRoutes = new Elysia()
  .use(
    authed().post("/chat/token", async (ctx) => {
      const client = getStreamClient();
      if (!client) {
        ctx.set.status = 503;
        return CHAT_NOT_CONFIGURED;
      }
      // The caller's own Stream user, always: the id comes from the
      // validated JWT and nothing in the request can change it.
      const userId = getUser(ctx).sub;
      const channels = await listChannelsFor(userId);
      if (channels.length === 0) {
        ctx.set.status = 403;
        return {
          code: "chat_not_available",
          message: "You have no coaching conversations.",
        };
      }
      const rows = await getDb()
        .select({
          id: profiles.id,
          fullName: profiles.fullName,
          avatarUrl: profiles.avatarUrl,
        })
        .from(profiles)
        .where(eq(profiles.id, userId))
        .limit(1);
      try {
        // Fail closed: no token until the channel types are locked down (a
        // token on an unlocked type could open a chat with anyone).
        await ensureCoachingChannelType(client);
      } catch (err) {
        console.error("[chat] channel type ensure failed", err);
        ctx.set.status = 503;
        return {
          code: "chat_unavailable",
          message: "Messages are unavailable right now. Try again shortly.",
        };
      }
      try {
        // Design E: upsert the Stream user when a token is requested, so a
        // changed name or avatar reaches Stream by the next token.
        await client.upsertUsers([
          streamUserFor(
            rows[0] ?? { id: userId, fullName: null, avatarUrl: null },
            await recipientLanguage(userId),
          ),
        ]);
      } catch (err) {
        console.error("[chat] user upsert failed", err);
        ctx.set.status = 502;
        return {
          code: "chat_unavailable",
          message: "Messages are unavailable right now. Try again shortly.",
        };
      }
      const { token, expiresAt } = await client.createUserToken(userId);
      return {
        data: {
          apiKey: client.apiKey,
          userId,
          token,
          expiresAt: expiresAt.toISOString(),
          // PER-246: proves a translation on a message is ours. Null while
          // translation is off, or while the caller's account is set for
          // deletion: the apps then show every message as written.
          translationKey:
            translationOn() && (await accountsLive(getDb(), [userId]))
              ? client.translationKeys.publicKeyText
              : null,
        },
      };
    }),
  )
  .use(
    authed().get("/chat/channels", async (ctx) => ({
      data: await listChannelsFor(getUser(ctx).sub),
    })),
  )
  .use(chatDeviceRoutes())
  .use(chatTranslationRoutes);

/**
 * PER-153: Stream push devices go through the server, so a phone that signs
 * out while offline can still stop its old athlete's pushes.
 *
 *   POST /chat/devices          { token, provider } → { data: { registered } }
 *   POST /chat/devices/remove   { token }           → { data: { removed } }
 *   POST /chat/devices/release  { token }           → { data: { released } }
 *
 * Register and remove are authenticated and only ever act for the JWT's user.
 * Release is NOT authenticated: the phone may have nobody signed in. Holding
 * the native token is the proof, and it is rate-limited per caller IP. Tokens
 * travel in bodies, never URLs, and are never logged: bodies are parsed here
 * (no schema validation, whose errors echo the value) and failures are logged
 * with `safeErrorSummary`.
 *
 * Errors: 422 `invalid_device`, 403 `chat_push_coach` (coaches never register),
 * 403 `chat_not_available`, 404 `device_not_found` (another user's device),
 * 429 `rate_limited`, 503 `chat_not_configured`, 502 `chat_unavailable`.
 */
export const CHAT_DEVICE_RELEASE_LIMIT_PER_IP = 60;
export const CHAT_DEVICE_RELEASE_WINDOW_MS = 60 * 60 * 1000;

const INVALID_DEVICE = {
  code: "invalid_device",
  message: "That device can't be used for message notifications.",
} as const;

const CHAT_UNAVAILABLE = {
  code: "chat_unavailable",
  message: "Messages are unavailable right now. Try again shortly.",
} as const;

function chatDeviceRoutes() {
  return new Elysia()
    .use(
      authed().post("/chat/devices", async (ctx) => {
        const input = parseDeviceInput(ctx.body);
        if (!input) {
          ctx.set.status = 422;
          return INVALID_DEVICE;
        }
        const client = getStreamClient();
        if (!client) {
          ctx.set.status = 503;
          return CHAT_NOT_CONFIGURED;
        }
        const userId = getUser(ctx).sub;
        try {
          if (await isChatCoach(userId)) {
            ctx.set.status = 403;
            return {
              code: "chat_push_coach",
              message: "Coaches get message notifications from Persistence.",
            };
          }
          if ((await listChannelsFor(userId)).length === 0) {
            ctx.set.status = 403;
            return {
              code: "chat_not_available",
              message: "You have no coaching conversations.",
            };
          }
          await registerChatDevice(client, userId, input);
        } catch (err) {
          console.error(
            `[chat] device register failed: ${safeErrorSummary(err)}`,
          );
          ctx.set.status = 502;
          return CHAT_UNAVAILABLE;
        }
        // Message pushes show the sender and text: our `message.new` push
        // template on this stage's push configurations, set once per
        // container. Never fails the registration.
        await ensureMessagePushTemplatesOnce(client);
        return { data: { registered: true } };
      }),
    )
    .use(
      authed().post("/chat/devices/remove", async (ctx) => {
        const token = parseToken((ctx.body as { token?: unknown })?.token);
        if (!token) {
          ctx.set.status = 422;
          return INVALID_DEVICE;
        }
        const client = getStreamClient();
        if (!client) {
          ctx.set.status = 503;
          return CHAT_NOT_CONFIGURED;
        }
        try {
          // Only the caller's own device: the user comes from the JWT.
          const result = await removeChatDevice(
            client,
            getUser(ctx).sub,
            token,
          );
          if (result === "not_yours") {
            ctx.set.status = 404;
            return {
              code: "device_not_found",
              message: "That device isn't registered to you.",
            };
          }
        } catch (err) {
          console.error(
            `[chat] device remove failed: ${safeErrorSummary(err)}`,
          );
          ctx.set.status = 502;
          return CHAT_UNAVAILABLE;
        }
        return { data: { removed: true } };
      }),
    )
    .post("/chat/devices/release", async (ctx) => {
      if (
        rateLimitExceeded(
          `chat-device-release:${ctx.headers[TRUSTED_SOURCE_IP_HEADER] ?? "unknown"}`,
          CHAT_DEVICE_RELEASE_LIMIT_PER_IP,
          CHAT_DEVICE_RELEASE_WINDOW_MS,
        )
      ) {
        ctx.set.status = 429;
        return RATE_LIMITED_BODY;
      }
      const token = parseToken((ctx.body as { token?: unknown })?.token);
      if (!token) {
        ctx.set.status = 422;
        return INVALID_DEVICE;
      }
      const client = getStreamClient();
      if (!client) {
        ctx.set.status = 503;
        return CHAT_NOT_CONFIGURED;
      }
      try {
        await releaseChatDevice(client, token);
      } catch (err) {
        console.error(`[chat] device release failed: ${safeErrorSummary(err)}`);
        ctx.set.status = 502;
        return CHAT_UNAVAILABLE;
      }
      // The same answer whether anyone held it: nothing is revealed.
      return { data: { released: true } };
    });
}
