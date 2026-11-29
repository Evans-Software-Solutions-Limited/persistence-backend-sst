/**
 * PER-136: where tapping a message push goes — the thread (design E: "tapping
 * a push opens the thread").
 *
 * - **Athlete:** Stream's own push. Its payload names the channel
 *   (`sender: "stream.chat"`, `channel_id`), at the top level (Firebase) or
 *   under `stream` (APNs; sometimes a JSON string).
 * - **Coach:** our coach event push (`kind: "message_received"`), which names
 *   the client, not the channel. The thread screen finds the client's thread
 *   from `client-<clientId>`.
 *
 * Returns null for any other push, which keeps its own deep link.
 */
export const CHAT_ROUTE = "/(app)/chat";

/** The thread route for a channel id (or `client-<id>`). */
export function chatThreadRoute(channelId: string): string {
  return `${CHAT_ROUTE}/${encodeURIComponent(channelId)}`;
}

/** The thread with a coach's client, found by the client's id. */
export const CLIENT_THREAD_PREFIX = "client-";

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function streamPayload(
  data: Record<string, unknown>,
): Record<string, unknown> | null {
  if (data.sender === "stream.chat") return data;
  let nested: unknown = data.stream;
  if (typeof nested === "string") {
    try {
      nested = JSON.parse(nested);
    } catch {
      return null;
    }
  }
  return isRecord(nested) && nested.sender === "stream.chat" ? nested : null;
}

export function chatRouteFromPush(data: unknown): string | null {
  if (!isRecord(data)) return null;
  const stream = streamPayload(data);
  if (stream) {
    const channelId =
      typeof stream.channel_id === "string"
        ? stream.channel_id
        : typeof stream.cid === "string"
          ? stream.cid.split(":")[1]
          : undefined;
    return channelId ? chatThreadRoute(channelId) : null;
  }
  if (data.kind === "message_received" && typeof data.clientId === "string") {
    return chatThreadRoute(`${CLIENT_THREAD_PREFIX}${data.clientId}`);
  }
  return null;
}
