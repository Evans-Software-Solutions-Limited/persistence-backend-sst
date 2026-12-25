import { and, eq, ne } from "drizzle-orm";
import {
  CHAT_PUSH_DEVICE_PROVIDERS,
  chatChannels,
  chatPushDevices,
  type ChatPushDeviceProvider,
} from "@persistence/db";
import { getDb } from "@persistence/db/client";
import { StreamApiError, type StreamChatClient } from "./streamClient";

/**
 * Chat push devices (PER-153). An athlete phone registers its Stream push
 * device through our server, never with Stream directly, so the server always
 * knows which Stream user holds a phone's token (`chat_push_devices`):
 *
 *  - register: the token is first taken off any other user who held it (a
 *    second athlete signing in on the same phone), then added for the caller.
 *  - remove:   the caller removes their own device (signed in, e.g. now a
 *    coach). Another user's device is never touched.
 *  - release:  unauthenticated. The phone signed out while offline (or before
 *    chat connected) and, back online, releases its token from whoever holds
 *    it. Holding the native device token is the proof.
 *
 * Push tokens are secrets of the phone: nothing here logs one. Errors are
 * reported with `safeErrorSummary`, which never includes request data.
 */

export const CHAT_PUSH_TOKEN_MAX = 512;

/**
 * The named Stream push configurations a phone may register under (Stream
 * dashboard → Push Notifications). Stream only pushes to a device through the
 * configuration it names, so the phone sends its build's name. Prod app:
 * `*-production`; Dev app: `*-staging`, `*-development`.
 */
export const CHAT_PUSH_PROVIDER_NAMES = {
  apn: ["ios-production", "ios-staging", "ios-development"],
  firebase: ["android-production", "android-staging", "android-development"],
} as const satisfies Record<ChatPushDeviceProvider, readonly string[]>;

/**
 * The stage chat push acts as: every one, production too, as "not production".
 * So production registers its phones without a name (Stream's default config)
 * and never uses `*-production`. That is how it has always run, because
 * functions were deployed without SST_STAGE until `infra/stage.ts`.
 *
 * Don't read SST_STAGE here before someone has checked in Stream's Prod app
 * that `ios-production` and `android-production` exist and deliver a push.
 * Stream accepts a phone under a configuration with bad credentials, and that
 * phone then gets no messages, with no error for the server to see.
 */
export const CHAT_PUSH_STAGE: string | undefined = undefined;

/**
 * The phone's name if this stage's Stream app has that configuration, else
 * undefined (Stream's default config, as before names existed). Production
 * uses the Prod Stream app (`*-production`); every other stage uses the Dev
 * app (`*-staging`, `*-development`). A phone whose build defaults to
 * production but talks to staging (local `expo start`, a laptop-published
 * OTA) must still register, not fail on a name Stream doesn't have
 * (Inspector Brad, #600).
 */
export function pushProviderNameForStage(
  name: string | undefined,
  stage: string | undefined = CHAT_PUSH_STAGE,
): string | undefined {
  if (name === undefined) return undefined;
  const isProdApp = stage === "production";
  return name.endsWith("-production") === isProdApp ? name : undefined;
}

export type DeviceInput = {
  token: string;
  provider: ChatPushDeviceProvider;
  /** Omitted by phones built before it existed: Stream's default config. */
  pushProviderName?: string;
};

/** A push token from an untrusted body: a non-empty string, bounded. */
export function parseToken(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const token = value.trim();
  if (token.length === 0 || token.length > CHAT_PUSH_TOKEN_MAX) return null;
  return token;
}

/**
 * `{ token, provider, pushProviderName? }` from an untrusted body, or null.
 * A name must be one of the provider's own configurations.
 */
export function parseDeviceInput(body: unknown): DeviceInput | null {
  if (typeof body !== "object" || body === null) return null;
  const { token, provider, pushProviderName } = body as {
    token?: unknown;
    provider?: unknown;
    pushProviderName?: unknown;
  };
  const parsed = parseToken(token);
  if (!parsed) return null;
  if (
    typeof provider !== "string" ||
    !(CHAT_PUSH_DEVICE_PROVIDERS as readonly string[]).includes(provider)
  ) {
    return null;
  }
  const known = provider as ChatPushDeviceProvider;
  if (pushProviderName === undefined) return { token: parsed, provider: known };
  if (
    typeof pushProviderName !== "string" ||
    !(CHAT_PUSH_PROVIDER_NAMES[known] as readonly string[]).includes(
      pushProviderName,
    )
  ) {
    return null;
  }
  return { token: parsed, provider: known, pushProviderName };
}

/**
 * A loggable summary of a failure that never carries request data (a push
 * token can sit in a query's parameters or a URL). Stream errors keep their
 * own message, which is built without the query string.
 */
export function safeErrorSummary(err: unknown): string {
  if (err instanceof StreamApiError) return err.message;
  if (err instanceof Error) {
    const code = (err as { code?: unknown }).code;
    const causeCode = (err.cause as { code?: unknown } | undefined)?.code;
    const pgCode = typeof code === "string" ? code : causeCode;
    return `${err.name}${typeof pgCode === "string" ? ` (${pgCode})` : ""}`;
  }
  return "unknown error";
}

/**
 * Coaches never register a device (Brad, 26 Nov): they get message pushes
 * from coach events, so a Stream push too would arrive twice. The coach
 * side of any chat channel counts.
 */
export async function isChatCoach(userId: string): Promise<boolean> {
  const rows = await getDb()
    .select({ id: chatChannels.relationshipId })
    .from(chatChannels)
    .where(eq(chatChannels.trainerId, userId))
    .limit(1);
  return rows.length > 0;
}

/**
 * Give this phone's token to `userId`. Any other holder loses it first, in
 * Stream and here; a Stream failure there throws before the token is added,
 * so the phone retries on its next connect. Then the holder row is written,
 * and only then is the device added in Stream, so Stream never pushes a
 * token to someone this table doesn't name (Inspector Brad, #587).
 */
export async function registerChatDevice(
  client: StreamChatClient,
  userId: string,
  input: DeviceInput,
  now: Date = new Date(),
): Promise<void> {
  const db = getDb();
  const others = await db
    .select({ userId: chatPushDevices.userId })
    .from(chatPushDevices)
    .where(
      and(
        eq(chatPushDevices.token, input.token),
        ne(chatPushDevices.userId, userId),
      ),
    );
  for (const other of others) {
    await client.removeDevice(input.token, other.userId);
    await db
      .delete(chatPushDevices)
      .where(
        and(
          eq(chatPushDevices.token, input.token),
          eq(chatPushDevices.userId, other.userId),
        ),
      );
  }
  // The holder row first, Stream second: if the add fails (or its answer is
  // lost), a release still finds the row; a stray row only makes that
  // release a harmless no-op in Stream.
  await db
    .insert(chatPushDevices)
    .values({
      token: input.token,
      provider: input.provider,
      userId,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: chatPushDevices.token,
      set: { provider: input.provider, userId, updatedAt: now },
    });
  await client.addDevice(
    input.token,
    input.provider,
    userId,
    pushProviderNameForStage(input.pushProviderName),
  );
}

/**
 * The caller removes their own device. A token another user holds is left
 * alone (`not_yours`). A token nobody holds here is still removed from the
 * caller in Stream, which is harmless if they never had it.
 */
export async function removeChatDevice(
  client: StreamChatClient,
  userId: string,
  token: string,
): Promise<"removed" | "not_yours"> {
  const db = getDb();
  const rows = await db
    .select({ userId: chatPushDevices.userId })
    .from(chatPushDevices)
    .where(eq(chatPushDevices.token, token))
    .limit(1);
  if (rows[0] && rows[0].userId !== userId) return "not_yours";
  await client.removeDevice(token, userId);
  await db
    .delete(chatPushDevices)
    .where(
      and(eq(chatPushDevices.token, token), eq(chatPushDevices.userId, userId)),
    );
  return "removed";
}

/**
 * Release a token from whoever holds it (offline sign-out). An unknown token
 * is a no-op. The row is deleted only if the same user still holds it, so a
 * registration that moved it meanwhile is kept.
 */
export async function releaseChatDevice(
  client: StreamChatClient,
  token: string,
): Promise<void> {
  const db = getDb();
  const rows = await db
    .select({ userId: chatPushDevices.userId })
    .from(chatPushDevices)
    .where(eq(chatPushDevices.token, token))
    .limit(1);
  const holder = rows[0];
  if (!holder) return;
  await client.removeDevice(token, holder.userId);
  await db
    .delete(chatPushDevices)
    .where(
      and(
        eq(chatPushDevices.token, token),
        eq(chatPushDevices.userId, holder.userId),
      ),
    );
}
