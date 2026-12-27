import { type TranslationKeys, translationKeys } from "./messageTranslation";
import { signHs256Jwt } from "@persistence/api-utils/jwt";

/**
 * Stream Chat REST client (PER-120, design E). Server-only: the API secret
 * signs the server token and every user token, and never leaves the Lambda.
 *
 * No Stream server SDK (Brad, 25 Nov): native `fetch` against Stream's REST
 * API and HS256 tokens from `jose`, matching the codebase's outbound-HTTP
 * convention (`leads/resendClient.ts`, `revenuecat/revenueCatClient.ts`).
 *
 * Configuration is OPTIONAL and fail-safe: `StreamApiKey` / `StreamApiSecret`
 * (infra/secrets.ts) default to empty, and an empty value means "chat not
 * configured" — `getStreamConfig()` returns null, the routes answer 503
 * `chat_not_configured`, and every hook (provisioning, offboarding, the
 * scheduler job) is a no-op. Nothing crashes on a stage without the keys.
 */

export const STREAM_API_BASE = "https://chat.stream-io-api.com";
/**
 * Our own channel type (Inspector Brad, #570). Stream's default `messaging`
 * type lets any user with a token create channels and choose their members,
 * so a token would open chat outside a coaching relationship (and an
 * offboarded athlete could start a new channel with the coach). `coaching`
 * grants members only reading and writing in their channel: creating
 * channels and changing members is server-only (`ensureChannelType`).
 */
export const STREAM_CHANNEL_TYPE = "coaching";

/**
 * What a member may do in a `coaching` channel. Nothing else: no
 * `create-channel`, `update-channel`, `update-channel-members`,
 * `delete-channel` or `remove-own-channel-membership`. A frozen channel
 * refuses new messages even with these grants (freezing on offboarding).
 */
export const COACHING_MEMBER_GRANTS = [
  "read-channel",
  "read-channel-members",
  "create-message",
  "update-message-owner",
  "delete-message-owner",
  "create-reaction",
  "delete-reaction-owner",
  "create-attachment",
  "upload-attachment",
  "delete-attachment-owner",
  "create-mention",
  "add-links",
  "flag-message",
  "mute-channel",
  "send-custom-event",
] as const;

/**
 * Grants per role on the `coaching` type. Roles listed here are replaced;
 * `user`, `guest` and `anonymous` get nothing on this type, so a token alone
 * can't create, read or join a coaching channel. Server-side calls are not
 * subject to grants.
 */
export const COACHING_GRANTS: Record<string, readonly string[]> = {
  channel_member: COACHING_MEMBER_GRANTS,
  user: [],
  guest: [],
  anonymous: [],
};

/**
 * Stream's built-in channel types (Inspector Brad, #570 round 2). Their
 * default grants let the `user` role create channels with anyone, so a token
 * holder could still chat outside a coaching relationship on one of them.
 * The app only ever uses `coaching`, so `ensureChannelType` strips every
 * grant from `user`, `guest` and `anonymous` on these types too.
 */
export const BUILT_IN_CHANNEL_TYPES = [
  "messaging",
  "team",
  "livestream",
  "gaming",
  "commerce",
] as const;

export const LOCKED_TYPE_GRANTS: Record<string, readonly string[]> = {
  user: [],
  guest: [],
  anonymous: [],
};

/** Stream user tokens last 24 hours (design E: `POST /chat/token`). */
export const USER_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 8_000;

export interface StreamConfig {
  apiKey: string;
  apiSecret: string;
}

/** The stage's Stream keys, or null when chat is not configured. */
export function getStreamConfig(
  env: NodeJS.ProcessEnv = process.env,
): StreamConfig | null {
  const apiKey = env.STREAM_API_KEY?.trim() ?? "";
  const apiSecret = env.STREAM_API_SECRET?.trim() ?? "";
  if (!apiKey || !apiSecret) return null;
  return { apiKey, apiSecret };
}

/** A failed Stream call. `code` is Stream's own error code when it sent one. */
export class StreamApiError extends Error {
  readonly status: number;
  readonly code: number | null;

  constructor(message: string, status: number, code: number | null = null) {
    super(message);
    this.name = "StreamApiError";
    this.status = status;
    this.code = code;
  }
}

/** Stream's "does not exist" (a channel never created there). */
export function isNotFound(err: unknown): boolean {
  return (
    err instanceof StreamApiError && (err.status === 404 || err.code === 16)
  );
}

/**
 * Stream's "no such device": removing a device the user doesn't have
 * (PER-153). Stream may answer 400 rather than 404 for it.
 */
function isMissingDevice(err: unknown): boolean {
  return (
    err instanceof StreamApiError &&
    err.status === 400 &&
    /(not found|does ?n[o']t exist)/i.test(err.message)
  );
}

/** Push providers the app registers with Stream (PER-153). */
export type ChatPushProvider = "apn" | "firebase";

export interface StreamUser {
  id: string;
  name?: string;
  image?: string;
  /** Only ever set for someone who reads German: picks the push's words. */
  reads_german?: true;
}

/** The parts of a stored message that translating it needs (PER-246). */
export interface StreamMessage {
  id: string;
  /** `regular` and `reply` are written by people. */
  type: string;
  text: string;
  senderId: string;
  channelType: string;
  channelId: string;
  deleted: boolean;
  /** Only its sender sees it (Stream moderation). */
  shadowed: boolean;
  /** Custom data as stored; the sender can write it too. */
  translation: unknown;
}

export type FetchLike = (
  input: string,
  init: RequestInit,
) => Promise<Pick<Response, "ok" | "status" | "text">>;

function readMessage(
  m: Record<string, unknown> | undefined,
): StreamMessage | null {
  const senderId = (m?.user as { id?: unknown } | undefined)?.id;
  const [channelType, channelId] =
    typeof m?.cid === "string" ? m.cid.split(":") : [];
  if (
    typeof m?.id !== "string" ||
    typeof senderId !== "string" ||
    !channelType ||
    !channelId
  ) {
    return null;
  }
  return {
    id: m.id,
    type: typeof m.type === "string" ? m.type : "",
    text: typeof m.text === "string" ? m.text : "",
    senderId,
    channelType,
    channelId,
    deleted: m.type === "deleted" || Boolean(m.deleted_at),
    shadowed: m.shadowed === true,
    translation: m.translation ?? null,
  };
}

/** Whether each role in `wanted` has exactly those grants, in any order. */
function hasGrants(
  type: { grants?: unknown } | undefined,
  wanted: Record<string, readonly string[]>,
): boolean {
  const grants = type?.grants as Record<string, unknown> | null | undefined;
  return Object.entries(wanted).every(([role, list]) => {
    const has = grants?.[role];
    return (
      Array.isArray(has) &&
      has.length === list.length &&
      list.every((grant) => has.includes(grant))
    );
  });
}

export class StreamChatClient {
  private readonly config: StreamConfig;
  private readonly fetchImpl: FetchLike;

  constructor(
    config: StreamConfig,
    fetchImpl: FetchLike = (input, init) => fetch(input, init),
  ) {
    this.config = config;
    this.fetchImpl = fetchImpl;
  }

  get apiKey(): string {
    return this.config.apiKey;
  }

  /** Signs translations saved on messages (`messageTranslation.ts`). */
  get translationKeys(): TranslationKeys {
    return translationKeys(this.config.apiSecret);
  }

  /** A 24-hour token for one Stream user. */
  async createUserToken(
    userId: string,
    now: Date = new Date(),
  ): Promise<{ token: string; expiresAt: Date }> {
    // Whole seconds, so `expiresAt` is exactly the token's `exp`.
    const issuedAt = new Date(Math.floor(now.getTime() / 1000) * 1000);
    const expiresAt = new Date(issuedAt.getTime() + USER_TOKEN_TTL_MS);
    const token = await signHs256Jwt(
      { user_id: userId },
      this.config.apiSecret,
      { issuedAt, expiresAt },
    );
    return { token, expiresAt };
  }

  /**
   * Make sure the `coaching` channel type exists with our grants and the
   * built-in types are locked. The scheduler asks on nearly every tick, so
   * this reads once and writes only when something differs.
   */
  async ensureChannelType(): Promise<void> {
    if (await this.channelTypesAreSet()) return;
    console.info("[chat] setting Stream's channel types");
    try {
      await this.request("POST", "/channeltypes", {
        name: STREAM_CHANNEL_TYPE,
        typing_events: true,
        read_events: true,
        connect_events: true,
        reactions: true,
        replies: true,
        uploads: true,
        url_enrichment: true,
        push_notifications: true,
        mutes: true,
      });
    } catch (err) {
      if (
        !(
          err instanceof StreamApiError &&
          err.status === 400 &&
          /already exists/i.test(err.message)
        )
      ) {
        throw err;
      }
    }
    await this.request("PUT", `/channeltypes/${STREAM_CHANNEL_TYPE}`, {
      grants: COACHING_GRANTS,
    });
    for (const type of BUILT_IN_CHANNEL_TYPES) {
      try {
        await this.request("PUT", `/channeltypes/${type}`, {
          grants: LOCKED_TYPE_GRANTS,
        });
      } catch (err) {
        // A built-in type the app doesn't have can't be used either.
        if (!isNotFound(err)) throw err;
      }
    }
  }

  /** False when unsure: writing the grants again is always safe. */
  private async channelTypesAreSet(): Promise<boolean> {
    const res = (await this.request("GET", "/channeltypes")) as {
      channel_types?: Record<string, { grants?: unknown } | undefined>;
    } | null;
    const types = res?.channel_types;
    if (!types || !hasGrants(types[STREAM_CHANNEL_TYPE], COACHING_GRANTS)) {
      return false;
    }
    // A built-in type the app doesn't have can't be used either.
    return BUILT_IN_CHANNEL_TYPES.every(
      (type) => !types[type] || hasGrants(types[type], LOCKED_TYPE_GRANTS),
    );
  }

  /**
   * The ids of the `coaching` channels a user is a member of (server-side
   * query, so it works after our own rows are gone). Paged until exhausted.
   */
  async coachingChannelsOf(userId: string): Promise<string[]> {
    const ids: string[] = [];
    const limit = 30;
    for (let offset = 0; ; offset += limit) {
      const res = (await this.request("POST", "/channels", {
        filter_conditions: {
          type: STREAM_CHANNEL_TYPE,
          members: { $in: [userId] },
        },
        limit,
        offset,
        state: false,
        watch: false,
        presence: false,
      })) as { channels?: { channel?: { id?: unknown } }[] } | null;
      const page = res?.channels ?? [];
      for (const c of page) {
        if (typeof c.channel?.id === "string") ids.push(c.channel.id);
      }
      if (page.length < limit) return ids;
    }
  }

  /**
   * Erase a user from Stream (account deletion): the user and all their
   * messages are hard-deleted; the other party's own messages stay
   * (`conversations: keep`). Stream runs it as a task, polled `polls` times
   * (the first straight away, then a second apart). A failed task throws; one
   * still running after the polls is reported `pending` (the caller keeps it
   * queued: next time, a user Stream no longer has is `not_found`, i.e. done).
   */
  async deleteUserHard(
    userId: string,
    options: { polls?: number; sleep?: (ms: number) => Promise<void> } = {},
  ): Promise<"deleted" | "pending" | "not_found"> {
    const polls = options.polls ?? 2;
    const sleep =
      options.sleep ??
      ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
    let taskId: string | null;
    try {
      const res = (await this.request("POST", "/users/delete", {
        user_ids: [userId],
        user: "hard",
        messages: "hard",
        conversations: "keep",
      })) as { task_id?: unknown } | null;
      taskId = typeof res?.task_id === "string" ? res.task_id : null;
    } catch (err) {
      if (isNotFound(err)) return "not_found";
      throw err;
    }
    if (!taskId) return "deleted";
    for (let i = 0; i < polls; i++) {
      if (i > 0) await sleep(1000);
      const task = (await this.request(
        "GET",
        `/tasks/${encodeURIComponent(taskId)}`,
      )) as { status?: unknown; error?: { description?: unknown } } | null;
      if (task?.status === "completed") return "deleted";
      if (task?.status === "failed") {
        throw new StreamApiError(
          `Stream user delete task ${taskId} failed: ${typeof task.error?.description === "string" ? task.error.description : "unknown"}`,
          500,
        );
      }
    }
    return "pending";
  }

  /** Create or update users: this replaces everything Stream holds on them. */
  async upsertUsers(users: StreamUser[]): Promise<void> {
    if (users.length === 0) return;
    const body: Record<string, StreamUser> = {};
    for (const u of users) {
      body[u.id] = {
        id: u.id,
        ...(u.name ? { name: u.name } : {}),
        ...(u.image ? { image: u.image } : {}),
        ...(u.reads_german ? { reads_german: true as const } : {}),
      };
    }
    await this.request("POST", "/users", { users: body });
  }

  /**
   * Get or create a channel. Idempotent: the id is deterministic, so a
   * second call returns the existing channel (its members are not changed
   * by this call; see `addMembers`).
   */
  async getOrCreateChannel(
    channelId: string,
    createdById: string,
    members: string[],
  ): Promise<void> {
    await this.request("POST", `${this.channelPath(channelId)}/query`, {
      data: { created_by_id: createdById, members },
      state: false,
      watch: false,
      presence: false,
    });
  }

  /** Add members (members already in the channel are left as they are). */
  async addMembers(channelId: string, userIds: string[]): Promise<void> {
    await this.request("POST", this.channelPath(channelId), {
      add_members: userIds,
    });
  }

  async removeMembers(channelId: string, userIds: string[]): Promise<void> {
    await this.request("POST", this.channelPath(channelId), {
      remove_members: userIds,
    });
  }

  /** Freeze (nobody can send; members can still read) or unfreeze. */
  async setFrozen(channelId: string, frozen: boolean): Promise<void> {
    await this.request("PATCH", this.channelPath(channelId), {
      set: { frozen },
    });
  }

  /**
   * Send a message as `userId` with a fixed id. Idempotent: Stream refuses a
   * second message with the same id, which counts as already sent.
   */
  async sendMessage(
    channelId: string,
    message: { id: string; text: string; userId: string },
  ): Promise<"sent" | "duplicate"> {
    try {
      await this.request("POST", `${this.channelPath(channelId)}/message`, {
        message: {
          id: message.id,
          text: message.text,
          user_id: message.userId,
        },
      });
      return "sent";
    } catch (err) {
      if (
        err instanceof StreamApiError &&
        err.status === 400 &&
        /already exists/i.test(err.message)
      ) {
        return "duplicate";
      }
      throw err;
    }
  }

  /** A message as Stream has it now, or null when it doesn't exist. */
  async getMessage(messageId: string): Promise<StreamMessage | null> {
    let res: unknown;
    try {
      res = await this.request("GET", this.messagePath(messageId));
    } catch (err) {
      if (isNotFound(err)) return null;
      throw err;
    }
    return readMessage(
      (res as { message?: Record<string, unknown> } | null)?.message,
    );
  }

  /** The newest messages in a channel, at most `limit` (Stream allows 300). */
  async recentMessages(
    channelId: string,
    limit: number,
  ): Promise<StreamMessage[]> {
    const res = (await this.request(
      "POST",
      `${this.channelPath(channelId)}/query`,
      { state: true, watch: false, presence: false, messages: { limit } },
    )) as { messages?: Record<string, unknown>[] } | null;
    return (res?.messages ?? []).flatMap((m) => readMessage(m) ?? []);
  }

  /**
   * Save a translation beside a message (PER-246): only the custom field
   * `translation` changes, and nobody gets a push. `refused` is a 400: asking
   * again can't help. The sender can cause it, by filling Stream's 5 KB of
   * custom data on their own message. `user_id`, not `user`: an object would replace the Stream user.
   */
  async saveMessageTranslation(
    messageId: string,
    senderId: string,
    translation: object,
  ): Promise<"saved" | "gone" | "refused"> {
    try {
      await this.request("PUT", this.messagePath(messageId), {
        set: { translation },
        user_id: senderId,
        skip_push: true,
        skip_enrich_url: true,
      });
      return "saved";
    } catch (err) {
      if (isNotFound(err)) return "gone";
      if (err instanceof StreamApiError && err.status === 400) return "refused";
      throw err;
    }
  }

  /** Take a saved translation off a message again; the rest of it stays. */
  async clearMessageTranslation(
    messageId: string,
    senderId: string,
  ): Promise<void> {
    try {
      await this.request("PUT", this.messagePath(messageId), {
        unset: ["translation"],
        user_id: senderId,
        skip_push: true,
        skip_enrich_url: true,
      });
    } catch (err) {
      if (!isNotFound(err)) throw err;
    }
  }

  /**
   * Register a push device for `userId` (PER-153). Server-side only: our
   * server first takes the token off whoever held it (`chatDevices.ts`), and
   * the phone never adds its own devices. The token goes in the body.
   * `providerName` picks the named push configuration Stream sends through.
   */
  async addDevice(
    token: string,
    provider: ChatPushProvider,
    userId: string,
    providerName?: string,
  ): Promise<void> {
    await this.request("POST", "/devices", {
      id: token,
      push_provider: provider,
      user_id: userId,
      ...(providerName === undefined
        ? {}
        : { push_provider_name: providerName }),
    });
  }

  /**
   * Remove a push device from `userId` (PER-153). A device or user Stream
   * doesn't have counts as removed. Stream takes the token as a query
   * parameter, which `request` keeps out of every error message.
   */
  async removeDevice(token: string, userId: string): Promise<void> {
    try {
      await this.request("DELETE", "/devices", undefined, {
        id: token,
        user_id: userId,
      });
    } catch (err) {
      if (isNotFound(err) || isMissingDevice(err)) return;
      throw err;
    }
  }

  /**
   * The app's push version (`v1`/`v2`/`v3`), or null when Stream doesn't
   * say. Push templates per named configuration are a v3 feature.
   */
  async pushVersion(): Promise<string | null> {
    const res = (await this.request("GET", "/app")) as {
      app?: { push_notifications?: { version?: unknown } };
    } | null;
    const version = res?.app?.push_notifications?.version;
    return typeof version === "string" ? version : null;
  }

  /**
   * Set the push template for one event on one push configuration (push v3,
   * `POST /push_templates`). An upsert: running it again with the same
   * template changes nothing. Without `providerName` it sets the
   * configuration Stream uses for devices registered without a name.
   */
  async upsertPushTemplate(input: {
    eventType: string;
    providerType: ChatPushProvider;
    providerName?: string;
    template: string;
  }): Promise<void> {
    await this.request("POST", "/push_templates", {
      event_type: input.eventType,
      push_provider_type: input.providerType,
      ...(input.providerName === undefined
        ? {}
        : { push_provider_name: input.providerName }),
      template: input.template,
      enable_push: true,
    });
  }

  private messagePath(messageId: string): string {
    return `/messages/${encodeURIComponent(messageId)}`;
  }

  private channelPath(channelId: string): string {
    return `/channels/${STREAM_CHANNEL_TYPE}/${encodeURIComponent(channelId)}`;
  }

  /**
   * `query` goes on the URL but never into an error message: it can hold a
   * push token (PER-153), and errors are logged.
   */
  private async request(
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
    path: string,
    body?: unknown,
    query: Record<string, string> = {},
  ): Promise<unknown> {
    const serverToken = await signHs256Jwt(
      { server: true },
      this.config.apiSecret,
    );
    const params = new URLSearchParams({
      api_key: this.config.apiKey,
      ...query,
    });
    const url = `${STREAM_API_BASE}${path}?${params.toString()}`;
    let res: Pick<Response, "ok" | "status" | "text">;
    try {
      res = await this.fetchImpl(url, {
        method,
        headers: {
          Authorization: serverToken,
          "stream-auth-type": "jwt",
          "Content-Type": "application/json",
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      throw new StreamApiError(
        `Stream ${method} ${path} failed: ${err instanceof Error ? err.message : String(err)}`,
        0,
      );
    }
    const text = await res.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (!res.ok) {
      const detail = (json ?? {}) as { message?: unknown; code?: unknown };
      throw new StreamApiError(
        `Stream ${method} ${path} → ${res.status}: ${typeof detail.message === "string" ? detail.message : "error"}`,
        res.status,
        typeof detail.code === "number" ? detail.code : null,
      );
    }
    return json;
  }
}

/** The configured client, or null when chat is not configured. */
export function streamClientFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): StreamChatClient | null {
  const config = getStreamConfig(env);
  return config ? new StreamChatClient(config) : null;
}
